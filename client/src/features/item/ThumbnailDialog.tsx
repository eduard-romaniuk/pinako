import { useQueryClient } from '@tanstack/react-query';
import { ImageUp, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '@/api/client';
import type { Item } from '@/api/types';
import { Button, cx, IconButton } from '@/components/ui';
import { NoPreview } from '@/features/items/NoPreview';
import { clampRect, cropToRect, rectStyle, rectToCrop, resizeFrom, type Corner, type CropRect } from '@/features/items/thumbCrop';
import { mediaUrl } from '@/lib/media';
import { itemKey, setItemThumbnail, updateItem } from './api';
import s from './ThumbnailDialog.module.css';

const CORNERS: Corner[] = ['nw', 'ne', 'sw', 'se'];

/** Where a drag started: the pointer and the square, both in image pixels. */
interface Drag {
  kind: 'move' | Corner;
  x: number;
  y: number;
  rect: CropRect;
}

/**
 * Picks the square of the thumbnail that grid tiles show, or a custom
 * thumbnail image. Masonry and rows keep showing the whole image.
 */
export function ThumbnailDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const qc = useQueryClient();
  const img = useRef<HTMLImageElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState(item.largeThumbnailUrl);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [shown, setShown] = useState(0);
  const [rect, setRect] = useState<CropRect | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // A new thumbnail (after an upload) starts again from its own crop.
  useEffect(() => {
    setSrc(item.largeThumbnailUrl);
    setNatural(null);
    setRect(null);
  }, [item.largeThumbnailUrl]);

  // The image's drawn width, to turn pointer moves into image pixels.
  useLayoutEffect(() => {
    const el = img.current;
    if (!el || !natural) return;
    const update = () => setShown(el.getBoundingClientRect().width);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [natural]);

  // Keys never reach the page's own shortcuts (arrows go to the next item,
  // Esc back to the list) while the dialog is open; Esc closes it.
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (!dialog.current?.contains(e.target as Node)) {
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const scale = natural && shown ? natural.w / shown : 1;

  const startDrag = (kind: Drag['kind']) => (e: ReactPointerEvent) => {
    if (!rect || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    setDrag({ kind, x: e.clientX, y: e.clientY, rect });
  };
  const onMove = (e: ReactPointerEvent) => {
    if (!drag || !natural) return;
    const dx = (e.clientX - drag.x) * scale;
    const dy = (e.clientY - drag.y) * scale;
    const r = drag.rect;
    if (drag.kind === 'move') {
      setRect(clampRect({ ...r, left: r.left + dx, top: r.top + dy }, natural.w, natural.h));
    } else {
      // The dragged corner's start position plus the pointer's move.
      const cx0 = drag.kind.endsWith('e') ? r.left + r.side : r.left;
      const cy0 = drag.kind.startsWith('s') ? r.top + r.side : r.top;
      setRect(resizeFrom(drag.kind, r, cx0 + dx, cy0 + dy, natural.w, natural.h));
    }
  };

  const run = async (fn: () => Promise<unknown>, close: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      if (close) onClose();
    } catch (e) {
      if (e instanceof ApiError && e.name === 'IntegrityError') {
        await qc.invalidateQueries({ queryKey: itemKey(item.id) });
        setError(new Error('This item changed in the meantime. It has been reloaded, try again.'));
      } else setError(e);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!rect || !natural) return;
    const crop = rectToCrop(rect, natural.w, natural.h);
    const same = JSON.stringify(crop) === JSON.stringify(item.thumbnailCrop ?? null);
    if (same) return onClose();
    run(() => updateItem(qc, item, { thumbnailCrop: crop }), true);
  };
  const reset = () => {
    if (item.hasCustomThumbnail) run(() => setItemThumbnail(qc, item, null), true);
    else if (item.thumbnailCrop) run(() => updateItem(qc, item, { thumbnailCrop: null }), true);
    else onClose();
  };
  const upload = (f: File | undefined) => {
    if (f) run(() => setItemThumbnail(qc, item, f), false);
  };

  const isDefault = !item.hasCustomThumbnail && !item.thumbnailCrop;

  return createPortal(
    <div className={s.backdrop} onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Thumbnail"
        className={s.dialog}
        onMouseDown={(e) => e.stopPropagation()}
        ref={dialog}
        tabIndex={-1}
        onKeyDown={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className={s.head}>
          <h2 className={s.title}>Grid layout thumbnail</h2>
          <IconButton label="Close" bare onClick={onClose}>
            <X size={16} aria-hidden />
          </IconButton>
        </div>
        <div className={s.body}>
          <div className={s.stage}>
            <div className={s.frame} onPointerMove={onMove} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
              {src ? (
                <img
                  ref={img}
                  className={s.image}
                  src={mediaUrl(src)}
                  alt=""
                  draggable={false}
                  onLoad={(e) => {
                    const el = e.currentTarget;
                    const n = { w: el.naturalWidth, h: el.naturalHeight };
                    setNatural(n);
                    setRect(cropToRect(item.thumbnailCrop, n.w, n.h));
                  }}
                  // An item without the large thumbnail yet uses the small one.
                  onError={() => src !== item.thumbnailUrl && setSrc(item.thumbnailUrl)}
                />
              ) : (
                <NoPreview mimeType={item.mimeType} full />
              )}
              {rect && natural && shown > 0 && (
                  <div
                    className={cx(s.box, drag?.kind === 'move' && s.moving)}
                    style={{ left: rect.left / scale, top: rect.top / scale, width: rect.side / scale, height: rect.side / scale }}
                    onPointerDown={startDrag('move')}
                    aria-label="Crop box"
                  >
                    {CORNERS.map((c) => (
                      <span key={c} className={cx(s.handle, s[c])} onPointerDown={startDrag(c)} />
                    ))}
                  </div>
              )}
            </div>
          </div>
          <div className={s.side}>
            <div className={s.label}>Preview</div>
            <div className={s.preview}>
              {rect && natural && <img src={mediaUrl(src)} alt="" draggable={false} style={rectStyle(rect, natural.w, natural.h)} />}
            </div>
            <div className={s.label}>Custom image</div>
            <div>
              <Button icon={<ImageUp size={15} aria-hidden />} disabled={busy} onClick={() => file.current?.click()}>
                Upload image…
              </Button>
              <input
                ref={file}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
          </div>
        </div>
        <div className={s.foot}>
          <Button variant="ghost" disabled={busy || isDefault} onClick={reset}>
            Reset to default
          </Button>
          {error != null && (
            <span className={s.error} role="alert">
              {error instanceof Error ? error.message : String(error)}
            </span>
          )}
          <span className={s.grow} />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !rect} onClick={save}>
            Save
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
