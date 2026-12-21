import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Spinner } from '@/components/ui';
import { mediaUrl, thumbSrc } from '@/lib/media';
import s from './HoverZoom.module.css';
import type { ListItem } from './useItemSearch';
import { zoomRect, type Rect } from './zoomRect';

export interface HoverZoomProps {
  item: ListItem;
  /** The hovered tile, in window coordinates. */
  tile: Rect;
  onClose: () => void;
}

/**
 * The whole image of an item over a dimmed page. Shows the thumbnail at once
 * and swaps in the full file when it loads. Takes no pointer events, so the
 * cursor stays on the magnifier icon that opened it.
 */
export function HoverZoom({ item, tile, onClose }: HoverZoomProps) {
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState({ width: window.innerWidth, height: window.innerHeight });
  const r = zoomRect(tile, { width: item.canvasWidth, height: item.canvasHeight }, view);

  useEffect(() => {
    const close = () => onClose();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onResize = () => setView({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('wheel', close, { passive: true });
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('wheel', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  return createPortal(
    <div className={s.backdrop} aria-hidden>
      <div className={s.frame} style={{ left: r.x, top: r.y, width: r.w, height: r.h, background: loaded ? 'transparent' : undefined }}>
        {/* hidden once the full image is in, or it shows through its transparent parts */}
        <img className={s.thumb} style={{ visibility: loaded ? 'hidden' : undefined }} src={thumbSrc(item.thumbnailUrl)} alt="" />
        <img className={s.full} style={{ opacity: loaded ? 1 : 0 }} src={mediaUrl(item.previewUrl)} alt="" onLoad={() => setLoaded(true)} />
        {!loaded && (
          <span className={s.spinner}>
            <Spinner />
          </span>
        )}
      </div>
    </div>,
    document.body,
  );
}
