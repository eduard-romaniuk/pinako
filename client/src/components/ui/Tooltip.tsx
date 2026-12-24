import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { byFinger } from '@/lib/longPress';
import s from './ui.module.css';

/**
 * A label that appears after hovering for `delay` ms (2 s by default), or at
 * once on keyboard focus. Wrap an icon-only control that has its own
 * aria-label. It renders over the page (not inside scrolling panels, which
 * would cut it off) and stays inside the window. Not shown on touch.
 */
export function Tooltip({ label, delay = 2000, align = 'center', children }: { label: string; delay?: number; align?: 'center' | 'right' | 'side'; children: ReactElement }) {
  const [show, setShow] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const id = useId();
  const wrap = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!show) return setPos(null);
    const anchor = wrap.current?.getBoundingClientRect();
    const box = tip.current;
    if (!anchor || !box) return;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const margin = 8;
    if (align === 'side') {
      // To the right of the control, for a column of icons on the left edge.
      const top = Math.max(margin, Math.min(anchor.top + anchor.height / 2 - h / 2, window.innerHeight - h - margin));
      return setPos({ left: anchor.right + 8, top });
    }
    let left = align === 'right' ? anchor.right - w : anchor.left + anchor.width / 2 - w / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - w - margin));
    let top = anchor.bottom + 6;
    if (top + h > window.innerHeight - margin) top = anchor.top - h - 6;
    setPos({ left, top });
  }, [show, align]);
  const cancel = () => {
    window.clearTimeout(timer.current);
    setShow(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <span
      ref={wrap}
      className={s.tipWrap}
      onMouseEnter={() => {
        if (byFinger()) return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setShow(true), delay);
      }}
      onMouseLeave={cancel}
      onMouseDown={cancel}
      onFocus={(e) => {
        if (!byFinger() && e.target instanceof HTMLElement && e.target.matches(':focus-visible')) setShow(true);
      }}
      onBlur={cancel}
      onKeyDown={(e) => e.key === 'Escape' && cancel()}
    >
      {children}
      {show &&
        createPortal(
          <span ref={tip} role="tooltip" id={id} className={s.tip} style={pos ?? { left: 0, top: 0, visibility: 'hidden' }}>
            {label}
          </span>,
          document.body,
        )}
    </span>
  );
}
