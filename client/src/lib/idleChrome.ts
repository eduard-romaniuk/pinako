import { useEffect } from 'react';
import { useAccountPref } from './accountPrefs';

/**
 * Idle chrome (Darkroom): once the pointer has rested over the content (the
 * grid, the viewer, a board) for a few seconds, the panels around it
 * (`data-chrome`) dim, so the images carry the screen. Moving to a panel,
 * focusing into one, a drag, or a menu or dialog brings them back at once.
 * The look is in base.css, keyed on `data-chrome-idle` on <html>.
 */
export const IDLE_MS = 3000;
export const DIM_IDLE_KEY = 'pref.dimIdle';

export function useDimIdlePref() {
  return useAccountPref<boolean>(DIM_IDLE_KEY, true, (v) => typeof v === 'boolean');
}

/** Whether a pointer at `target` (with `buttons` held) counts as resting on the content. */
export function onContent(target: EventTarget | null, buttons: number): boolean {
  if (buttons !== 0) return false;
  const el = target as Element | null;
  return !!el && typeof el.closest === 'function' && el.closest('[data-idle-content]') !== null;
}

/** A menu, dialog or popover is open: the panels stay lit while it is. */
const somethingOpen = () => document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]') !== null;

export function useIdleChrome() {
  const [on] = useDimIdlePref();
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      delete root.dataset.chromeIdle;
    };
    const move = (e: PointerEvent) => {
      if (!onContent(e.target, e.buttons)) return wake();
      if (timer !== undefined || root.dataset.chromeIdle !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (!somethingOpen()) root.dataset.chromeIdle = '';
      }, IDLE_MS);
    };
    const down = (e: PointerEvent) => {
      if (!onContent(e.target, 0)) wake();
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerdown', down, true);
    document.documentElement.addEventListener('pointerleave', wake);
    window.addEventListener('blur', wake);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerdown', down, true);
      document.documentElement.removeEventListener('pointerleave', wake);
      window.removeEventListener('blur', wake);
      wake();
    };
  }, [on]);
}
