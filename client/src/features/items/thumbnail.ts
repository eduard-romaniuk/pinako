import { useEffect, useState } from 'react';

/**
 * Whether a tile drawn at `box` (CSS px) needs the large thumbnail: the
 * shorter side of the drawn image, in screen pixels, is bigger than the
 * small thumbnail's shorter side, and the original is bigger than that too
 * (a small original's thumbnail is already full size).
 */
export function needsLarge(box: { w: number; h: number }, canvas: { width: number; height: number }, dpr: number, smallSize: number): boolean {
  const drawn = Math.min(box.w, box.h) * dpr;
  const source = Math.min(canvas.width, canvas.height);
  return drawn > smallSize && source > smallSize;
}

/** window.devicePixelRatio, updated when it changes (e.g. moving to another screen). */
export function useDevicePixelRatio() {
  const [dpr, setDpr] = useState(() => window.devicePixelRatio || 1);
  useEffect(() => {
    const m = matchMedia(`(resolution: ${dpr}dppx)`);
    const on = () => setDpr(window.devicePixelRatio || 1);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [dpr]);
  return dpr;
}
