import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Backdrop, onBackdrop } from './Backdrop';
import { cx } from './index';
import { Sheet, useSheets, type SheetHeader } from './Sheet';
import s from './ui.module.css';

const GAP = 6;
const MARGIN = 8;

/**
 * A button that opens a small panel below it. Closes on Escape, on a click
 * outside, or when the content calls `close`. The panel is drawn on top of
 * the page (in a portal), so a scrolling parent can't clip it, and it is
 * kept inside the window.
 */
export function Popover({
  trigger,
  children,
  align = 'left',
  open: openProp,
  onOpenChange,
  className,
  matchWidth,
  sheet,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  /** Controlled mode: the parent owns the open state. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Extra class for the wrapper around the trigger (e.g. to let it grow in a row). */
  className?: string;
  /** Let the panel shrink to its content, but not below the trigger's width. */
  matchWidth?: boolean;
  /** For menus: on the phone layout, a sheet from the bottom with this header instead of the panel. */
  sheet?: SheetHeader;
}) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const openRef = useRef(open);
  openRef.current = open;
  const setOpen = (next: boolean | ((o: boolean) => boolean)) => {
    const value = typeof next === 'function' ? next(openRef.current) : next;
    setOpenState(value);
    onOpenChange?.(value);
  };
  const ref = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });

  const sheets = useSheets();
  const asSheet = sheets && !!sheet;

  useEffect(() => {
    if (!open || asSheet) return;
    const onDown = (e: MouseEvent) => {
      // The path is from when the click started, so it still holds the panel
      // when the clicked element is already gone, like a picked suggestion.
      if (onBackdrop(e)) return;
      const path = e.composedPath();
      if (![ref.current, panel.current].some((el) => el && path.includes(el))) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Esc closes only the panel, not what lies under it (a selection, a page).
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, asSheet]);

  useLayoutEffect(() => {
    if (!open || asSheet) {
      setStyle({ visibility: 'hidden' });
      return;
    }
    const place = () => {
      const t = ref.current?.getBoundingClientRect();
      const p = panel.current;
      if (!t || !p) return;
      const w = p.offsetWidth;
      const h = p.offsetHeight;
      let left = align === 'left' ? t.left : t.right - w;
      left = Math.max(MARGIN, Math.min(left, window.innerWidth - w - MARGIN));
      let top = t.bottom + GAP;
      // Not enough room below: open upwards if that fits better.
      if (top + h > window.innerHeight - MARGIN && t.top - GAP - h > MARGIN) top = t.top - GAP - h;
      setStyle({ top, left, ...(matchWidth ? { minWidth: t.width } : {}) });
    };
    place();
    const ro = new ResizeObserver(place);
    if (panel.current) ro.observe(panel.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, asSheet, align, matchWidth]);

  return (
    <span ref={ref} className={cx(s.popoverWrap, className)}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && asSheet && (
        <Sheet header={sheet} onClose={() => setOpen(false)}>
          {children(() => setOpen(false))}
        </Sheet>
      )}
      {open && !asSheet && <Backdrop level={80} onClose={() => setOpen(false)} />}
      {open &&
        !asSheet &&
        createPortal(
          <div ref={panel} role="dialog" className={cx(s.popover)} style={style}>
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </span>
  );
}
