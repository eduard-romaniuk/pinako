import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '@/components/ui';
import { Viewer, type ViewerHandle } from '@/features/item/Viewer';
import { SwipeArea } from '@/features/item/SwipeArea';
import { percent } from '@/features/item/zoom';
import { setDragOut } from '@/features/share/share';
import { useBackCloses } from '@/lib/backCloses';
import { useIsTouch } from '@/lib/device';
import { byFinger } from '@/lib/longPress';
import { mediaUrl, thumbSrc } from '@/lib/media';
import { usePrefWheel } from '@/lib/prefs';
import { NoPreview } from './NoPreview';
import { lightboxNeedsMore, lightboxPosition, lightboxStep } from './lightboxNav';
import s from './Lightbox.module.css';
import type { ListItem } from './useItemSearch';
import { matches, useShortcutContext } from '@/lib/shortcuts';

export interface LightboxProps {
  items: ListItem[];
  /** The item shown first. */
  startId: number;
  total?: number;
  hasMore: boolean;
  onLoadMore: () => void;
  /** Closed on the item that was showing. */
  onClose: (id: number) => void;
  /** Open the item page for this item. */
  onOpen: (item: ListItem) => void;
  onContextMenu: (e: React.MouseEvent, item: ListItem) => void;
}

/**
 * One item at a time over the dimmed list, fit to the window. Arrows walk the
 * list, Space or Esc closes. Zoom, panning, the wheel and fingers work as on the item page.
 */
export function Lightbox({ items, startId, total, hasMore, onLoadMore, onClose, onOpen, onContextMenu }: LightboxProps) {
  useShortcutContext('lightbox');
  const [id, setId] = useState(startId);
  const found = items.findIndex((p) => p.id === id);
  const index = Math.max(0, found);
  const item = items[index];
  const root = useRef<HTMLDivElement>(null);
  const viewer = useRef<ViewerHandle>(null);
  const [wheel] = usePrefWheel();
  const [scale, setScale] = useState({ scale: 1, zoomed: false });
  const onScaleChange = useCallback((value: number, zoomed: boolean) => setScale({ scale: value, zoomed }), []);
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set());
  const src = item?.previewUrl ? mediaUrl(item.previewUrl) : '';

  const go = (dir: 1 | -1) => {
    const next = lightboxStep(index, dir, items.length);
    if (next !== null) setId(items[next]!.id);
  };

  // The full file loads over the thumbnail; the neighbours' files ahead of time.
  useEffect(() => {
    for (const n of [items[index], items[index + 1], items[index - 1]]) {
      if (!n?.previewUrl) continue;
      const url = mediaUrl(n.previewUrl);
      const img = new Image();
      img.onload = () => setLoaded((now) => (now.has(url) ? now : new Set(now).add(url)));
      img.src = url;
    }
  }, [items, index]);

  useEffect(() => {
    if (lightboxNeedsMore(index, items.length, hasMore)) onLoadMore();
  }, [index, items.length, hasMore, onLoadMore]);

  const close = () => item && onClose(item.id);
  useBackCloses(useIsTouch(), close);
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    // The list underneath must not react to keys meant for the lightbox.
    const t = e.target as HTMLElement | null;
    // Another dialog on top (the item menu aside) gets the keys; the lightbox itself is a dialog too.
    const other = [...document.querySelectorAll('[role="dialog"]')].some((d) => d !== root.current);
    if (t?.closest('input, textarea, select, [contenteditable]') || other || e.altKey) return;
    e.stopPropagation();
    // the key that opened it (Space unless the user picked another) closes it
    if (matches(e, 'itemList.lightbox')) {
      e.preventDefault();
      close();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      const v = viewer.current;
      if (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd') v?.zoomStep(1);
      else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') v?.zoomStep(-1);
      else if (e.key === '0' || e.code === 'Numpad0') v?.fit();
      else if (e.key === '1' || e.code === 'Numpad1') v?.zoomTo(1);
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && item) onOpen(item);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);

  // A click on the dark area closes; a drag that pans the image does not.
  const down = useRef<{ x: number; y: number } | null>(null);

  if (!item) return null;
  return createPortal(
    <div
      ref={root}
      className={s.root}
      role="dialog"
      aria-modal="true"
      aria-label="Item preview"
      onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
      onClick={(e) => {
        const d = down.current;
        if ((e.target as HTMLElement).closest('img, button')) return;
        if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (byFinger() ? 12 : 4)) return;
        close();
      }}
      // A double tap zooms.
      onDoubleClick={(e) => !byFinger() && (e.target as HTMLElement).closest('img') && onOpen(item)}
    >
      {src && !loaded.has(src) && item.thumbnailUrl && <img className={s.thumb} src={thumbSrc(item.thumbnailUrl)} alt="" />}
      <div className={s.stage}>
        {src ? (
          <Viewer
            ref={viewer}
            src={src}
            width={item.canvasWidth}
            height={item.canvasHeight}
            fit="full"
            wheel={wheel}
            alt={`Item ${item.id}`}
            onNavigate={go}
            canPrev={index > 0}
            canNext={index < items.length - 1}
            onScaleChange={onScaleChange}
            onDragOut={(e) => {
              setDragOut(e.dataTransfer, item);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onContextMenu={(e) => onContextMenu(e, item)}
          />
        ) : (
          <SwipeArea key={item.id} canPrev={index > 0} canNext={index < items.length - 1} onNavigate={go}>
            <NoPreview mimeType={item.mimeType} full />
          </SwipeArea>
        )}
      </div>
      <IconButton label="Close (Space)" className={s.close} onClick={close}>
        <X size={16} aria-hidden />
      </IconButton>
      <span className={`${s.chip} ${s.scale}`}>{scale.zoomed ? percent(scale.scale) : `Fit · ${percent(scale.scale)}`}</span>
      <div className={s.pill}>
        <IconButton label="Previous item (←)" size="sm" bare disabled={index === 0} onClick={() => go(-1)}>
          <ChevronLeft size={15} aria-hidden />
        </IconButton>
        <span>{lightboxPosition(index, items.length, total)}</span>
        <IconButton label="Next item (→)" size="sm" bare disabled={index >= items.length - 1} onClick={() => go(1)}>
          <ChevronRight size={15} aria-hidden />
        </IconButton>
      </div>
    </div>,
    document.body,
  );
}
