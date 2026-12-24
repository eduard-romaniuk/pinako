import { useEffect } from 'react';

let locks = 0;

/** Keeps the page from scrolling while something covers it. */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    locks++;
    document.documentElement.toggleAttribute('data-scroll-locked', true);
    return () => {
      locks--;
      document.documentElement.toggleAttribute('data-scroll-locked', locks > 0);
    };
  }, [active]);
}
