import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Box } from './layout';

/**
 * Turning a phone lays the grid out again in another number of columns, so
 * the same scroll offset would show other items. This keeps the item at the
 * top of the view where it was.
 */
export function useKeepPlace(ref: RefObject<HTMLElement | null>, boxes: Box[], width: number, on: boolean) {
  const place = useRef<{ index: number; part: number } | null>(null);
  // The window's width this layout is for. While they differ, scrolling is
  // the browser's own doing during the turn, not the user's.
  const laidOutFor = useRef(0);
  const latest = useRef(boxes);
  latest.current = boxes;

  useEffect(() => {
    if (!on) return;
    const onScroll = () => {
      const el = ref.current;
      if (!el || window.innerWidth !== laidOutFor.current) return;
      const top = -el.getBoundingClientRect().top;
      const index = top <= 0 ? -1 : latest.current.findIndex((b) => b.y + b.h > top);
      const b = latest.current[index];
      place.current = b ? { index, part: (top - b.y) / b.h } : null;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [on, ref]);

  useLayoutEffect(() => {
    if (!on || !width) return;
    const turned = laidOutFor.current !== 0 && laidOutFor.current !== window.innerWidth;
    laidOutFor.current = window.innerWidth;
    const b = place.current && latest.current[place.current.index];
    if (!turned || !b || !ref.current) return;
    window.scrollTo(0, ref.current.getBoundingClientRect().top + window.scrollY + b.y + place.current!.part * b.h);
  }, [on, width, ref]);
}
