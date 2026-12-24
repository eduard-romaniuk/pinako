import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackCloses } from '@/lib/backCloses';
import { useIsPhone, useIsTouch } from '@/lib/device';
import { useScrollLock } from '@/lib/scrollLock';
import s from './Sheet.module.css';

/** What a sheet acts on, shown at its top. */
export interface SheetHeader {
  title: string;
  /** A muted line under the title, e.g. "JPG · 1000 × 1800". */
  detail?: string;
  /** A thumbnail beside them. */
  image?: string;
}

/** Whether menus are sheets: on the phone layout, unless it is only a narrow window with a mouse. */
export function useSheets() {
  const phone = useIsPhone();
  return useIsTouch() && phone;
}

/** The part of the window the on-screen keyboard leaves free: it covers the page instead of making it shorter. */
function useVisibleArea() {
  const [area, setArea] = useState<{ bottom: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const measure = () => setArea({ bottom: Math.max(0, document.documentElement.clientHeight - v.height - v.offsetTop), height: v.height });
    measure();
    v.addEventListener('resize', measure);
    v.addEventListener('scroll', measure);
    return () => {
      v.removeEventListener('resize', measure);
      v.removeEventListener('scroll', measure);
    };
  }, []);
  return area;
}

/**
 * A panel from the bottom edge over the dimmed page: what menus and small
 * pickers are on the phone layout. Closes on a tap outside, Escape and Back.
 */
export function Sheet({ header, onClose, children }: { header: SheetHeader; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const area = useVisibleArea();
  const close = useRef(onClose);
  close.current = onClose;
  useBackCloses(true, onClose);
  useScrollLock(true);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    // A field in the sheet may have taken the focus already.
    if (!box.current?.contains(before)) box.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close.current();
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (before?.isConnected && document.activeElement === document.body) before.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    // Whatever opened the sheet is its parent for React, but must not react to taps in it.
    <div onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <div className={s.dim} onClick={onClose} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={header.title}
        tabIndex={-1}
        className={s.sheet}
        style={area ? ({ '--sheet-bottom': `${area.bottom}px`, '--sheet-room': `${area.height}px` } as CSSProperties) : undefined}
      >
        <div className={s.head}>
          {header.image && <img src={header.image} alt="" className={s.image} />}
          <div className={s.text}>
            <div className={s.title}>{header.title}</div>
            {header.detail && <div className={s.detail}>{header.detail}</div>}
          </div>
        </div>
        <div className={s.body}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
