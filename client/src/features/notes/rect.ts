import type { Note } from '@/api/types';

/** A note's box in image fractions (0–1), from its top left corner. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** A box smaller than this on screen (px, either side) is taken as a click, not a note. */
export const MIN_PX = 6;

/** The most characters a note's text may have (the server checks it too). */
export const NOTE_MAX = 1000;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The box around a note's polygon. Notes are drawn as boxes even if stored as another shape. */
export function polygonRect(polygon: Note['polygon']): Rect {
  const xs = polygon.map((p) => clamp01(p[0]));
  const ys = polygon.map((p) => clamp01(p[1]));
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The four corners, clockwise from the top left. */
export function rectPolygon(r: Rect): Note['polygon'] {
  const x2 = clamp01(r.x + r.w);
  const y2 = clamp01(r.y + r.h);
  return [
    [r.x, r.y],
    [x2, r.y],
    [x2, y2],
    [r.x, y2],
  ];
}

/** The box between two points, kept inside the image. */
export function rectFromPoints(ax: number, ay: number, bx: number, by: number): Rect {
  const x1 = clamp01(Math.min(ax, bx));
  const y1 = clamp01(Math.min(ay, by));
  return {
    x: x1,
    y: y1,
    w: clamp01(Math.max(ax, bx)) - x1,
    h: clamp01(Math.max(ay, by)) - y1,
  };
}

/** Moves a box by a fraction of the image, stopping at the edges. */
export function moveRect(r: Rect, dx: number, dy: number): Rect {
  return {
    ...r,
    x: Math.min(1 - r.w, Math.max(0, r.x + dx)),
    y: Math.min(1 - r.h, Math.max(0, r.y + dy)),
  };
}

/**
 * Drags one handle of a box. The opposite side stays put, the box keeps at
 * least `minW` × `minH` and stays inside the image.
 */
export function resizeRect(r: Rect, handle: Handle, dx: number, dy: number, minW = 0, minH = 0): Rect {
  let left = r.x;
  let top = r.y;
  let right = r.x + r.w;
  let bottom = r.y + r.h;
  if (handle.includes('w')) left = Math.min(right - minW, Math.max(0, left + dx));
  if (handle.includes('e')) right = Math.max(left + minW, Math.min(1, right + dx));
  if (handle.includes('n')) top = Math.min(bottom - minH, Math.max(0, top + dy));
  if (handle.includes('s')) bottom = Math.max(top + minH, Math.min(1, bottom + dy));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** Where a pointer is on the image, as fractions of its box on screen. */
export function pointIn(box: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number) {
  return {
    x: clamp01((clientX - box.left) / box.width),
    y: clamp01((clientY - box.top) / box.height),
  };
}

/** The CSS for a box inside the image. */
export const rectStyle = (r: Rect) => ({
  left: `${r.x * 100}%`,
  top: `${r.y * 100}%`,
  width: `${r.w * 100}%`,
  height: `${r.h * 100}%`,
});
