import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useBackCloses } from '@/lib/backCloses';
import { useVisibleArea } from '@/lib/visibleArea';
import { cx } from './index';
import s from './PullSheet.module.css';

/** How far (px) a finger moves before the sheet follows it. */
const SLOP = 6;
/** A flick this fast (px/ms) opens or closes it, however short. */
const FLICK = 0.4;
/** Else it has to be moved this far (px). */
const FAR = 80;

/** Whether something between the touched element and the sheet's body scrolls up and down by itself. */
function scrollsInside(from: Element, body: Element) {
  for (let el: Element | null = from; el && el !== body; el = el.parentElement)
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  return false;
}

/**
 * A panel at the bottom of a phone page that is always there: short, showing
 * only `head`, or pulled up, showing its contents too. It goes in a page as
 * tall as the window (`position: relative`), as its last child, and keeps the
 * short sheet's height free there.
 *
 * Which finger does what: on the head, and on the contents while they are at
 * their top and the finger goes down, it moves the sheet; else it scrolls the
 * contents. A tap on the head's empty parts, Back and Escape work too.
 */
export function PullSheet({
  label,
  open,
  onOpenChange,
  head,
  children,
}: {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The short state: a title and the main actions. */
  head: ReactNode;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState(0);
  const area = useVisibleArea();
  // A keyboard is up: not just Chrome's address bar moving.
  const typing = open && !!area && area.bottom > 120;
  const state = useRef({ open, onOpenChange });
  state.current = { open, onOpenChange };
  useBackCloses(open, () => onOpenChange(false));

  useLayoutEffect(() => {
    const el = top.current!;
    const measure = () => setPeek(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Typing, the sheet takes all the room above the keyboard, and the field and what drops down from it come first.
  useEffect(() => {
    const field = document.activeElement;
    if (typing && body.current?.contains(field)) field?.scrollIntoView({ block: 'start' });
  }, [typing]);

  // Pulled up again, it starts at the top.
  useEffect(() => {
    if (!open) body.current?.scrollTo(0, 0);
  }, [open]);

  // Touch events rather than pointer events: only they can take a finger from
  // the browser's scrolling. Listened to on the element itself, so sheets and
  // menus opened from here (portals) are left alone.
  useEffect(() => {
    const el = sheet.current!;
    let drag: { x: number; y: number; at: number; moving: boolean; trail: { y: number; t: number }[] } | null = null;
    const closedAt = () => el.offsetHeight - top.current!.offsetHeight;

    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t) {
        end(false);
        return;
      }
      const target = e.target as Element;
      if (state.current.open && !top.current!.contains(target) && scrollsInside(target, body.current!)) return;
      if (target.closest('input, textarea, select, [contenteditable]')) return;
      drag = { x: t.clientX, y: t.clientY, at: state.current.open ? 0 : closedAt(), moving: false, trail: [{ y: t.clientY, t: e.timeStamp }] };
    };
    const onMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!drag || !t) return;
      const dy = t.clientY - drag.y;
      if (!drag.moving) {
        const dx = t.clientX - drag.x;
        if (Math.hypot(dx, dy) < SLOP) return;
        const onHead = !state.current.open || top.current!.contains(e.target as Element);
        if (Math.abs(dx) > Math.abs(dy) || !(onHead || (dy > 0 && body.current!.scrollTop <= 0)) || !e.cancelable) {
          drag = null;
          return;
        }
        drag.moving = true;
        drag.y = t.clientY;
        el.dataset.dragging = '';
      }
      e.preventDefault();
      drag.trail.push({ y: t.clientY, t: e.timeStamp });
      if (drag.trail.length > 20) drag.trail.shift();
      el.style.transform = `translateY(${Math.min(closedAt(), Math.max(0, drag.at + t.clientY - drag.y))}px)`;
    };
    const end = (keep: boolean, now = 0) => {
      const d = drag;
      drag = null;
      if (!d?.moving) return;
      const recent = d.trail.filter((p) => now - p.t < 100);
      const a = recent[0];
      const b = recent.at(-1);
      const speed = a && b && b.t - a.t > 8 ? (b.y - a.y) / (b.t - a.t) : 0;
      const moved = d.trail.at(-1)!.y - d.y;
      const way = Math.abs(speed) > FLICK ? speed : Math.abs(moved) > FAR ? moved : 0;
      const next = !keep || !way ? state.current.open : way < 0;
      delete el.dataset.dragging;
      // From where the finger left it, the class takes over with its transition.
      void el.offsetHeight;
      el.style.transform = '';
      if (next !== state.current.open) state.current.onOpenChange(next);
    };
    const onEnd = (e: TouchEvent) => end(true, e.timeStamp);
    const onCancel = () => end(false);
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onCancel);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onCancel);
    };
  }, []);

  return (
    <>
      <div className={s.room} style={{ height: peek }} />
      {/* What stays visible of the page: a tap there puts the sheet away. */}
      {open && <div className={s.behind} onClick={() => onOpenChange(false)} />}
      <section ref={sheet} aria-label={label} className={cx(s.sheet, open && s.open)} style={{ '--peek': `${peek}px`, ...(typing && { bottom: area.bottom, height: area.height - 8 }) } as CSSProperties} data-pull-sheet data-typing={typing || undefined}>
        <div
          ref={top}
          className={s.head}
          onClick={(e) => {
            // Not for what is drawn elsewhere (a menu opened from here).
            if (!open && e.currentTarget.contains(e.target as Node) && !(e.target as Element).closest('button, a, input')) onOpenChange(true);
          }}
        >
          <button type="button" className={s.handle} aria-expanded={open} aria-label={label} onClick={() => onOpenChange(!open)} />
          {head}
        </div>
        <div ref={body} className={s.body} inert={!open}>
          {children}
        </div>
      </section>
    </>
  );
}
