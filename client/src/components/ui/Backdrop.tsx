import { createPortal } from 'react-dom';
import { useBackCloses } from '@/lib/backCloses';
import { useIsPhone, useIsTouch } from '@/lib/device';
import s from './ui.module.css';

/** Whether a press landed on a backdrop, which closes on the click that follows. */
export const onBackdrop = (e: Event) => !!(e.target as Element | null)?.closest?.('[data-backdrop]');

/**
 * On touch, an invisible layer under an open menu or panel: a tap outside
 * only closes it, instead of also opening whatever lies there, and so does
 * Back. With a mouse there is no layer. `level` is the panel's z-index.
 */
export function Backdrop({ level, onClose }: { level: number; onClose: () => void }) {
  const touch = useIsTouch();
  const phone = useIsPhone();
  useBackCloses(touch || phone, onClose);
  if (!touch) return null;
  return createPortal(
    <div
      data-backdrop
      className={s.backdrop}
      style={{ zIndex: level - 1 }}
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onContextMenu={(e) => e.stopPropagation()}
    />,
    document.body,
  );
}
