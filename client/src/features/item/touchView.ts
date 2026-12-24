/*
 * The maths of moving an image with the fingers. A view is where the image
 * lies in the box that shows it: its scale and its top left corner in box
 * pixels.
 */

export interface View {
  scale: number;
  x: number;
  y: number;
}

/** The image's size at 100% as shown (after a quarter turn) and the size of the box. */
export interface Frame {
  w: number;
  h: number;
  boxW: number;
  boxH: number;
}

/** Two fingers: the point between them and how far apart they are. */
export interface Pinch {
  x: number;
  y: number;
  d: number;
}

/** How far (px) a finger moves before it is a drag rather than a tap. */
export const SLOP = 8;

/** The positions the image may rest at along one axis: centred when it is smaller than the box, else covering it. */
export const restRange = (size: number, box: number): [number, number] => (size <= box ? [(box - size) / 2, (box - size) / 2] : [box - size, 0]);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The nearest view that leaves no gap beside an image larger than the box. */
export function restView(v: View, f: Frame): View {
  return { scale: v.scale, x: clamp(v.x, ...restRange(f.w * v.scale, f.boxW)), y: clamp(v.y, ...restRange(f.h * v.scale, f.boxH)) };
}

/** Moved by a finger, up to the image's edges. A view that starts beyond them may stay there, so nothing jumps. */
export function panView(start: View, dx: number, dy: number, f: Frame): View {
  const axis = (pos: number, d: number, size: number, box: number) => {
    const [lo, hi] = restRange(size, box);
    return clamp(pos + d, Math.min(lo, pos), Math.max(hi, pos));
  };
  return { scale: start.scale, x: axis(start.x, dx, f.w * start.scale, f.boxW), y: axis(start.y, dy, f.h * start.scale, f.boxH) };
}

/** At another scale, with the image point under (ax, ay) staying there. */
export function scaleView(v: View, scale: number, ax: number, ay: number): View {
  const k = scale / v.scale;
  return { scale, x: ax - (ax - v.x) * k, y: ay - (ay - v.y) * k };
}

/** Past its limits a pinch goes on, but ever more slowly. */
const stretch = (scale: number, min: number, max: number) => (scale < min ? min * (scale / min) ** 0.4 : scale > max ? max * (scale / max) ** 0.3 : scale);

/** Two fingers went from one place to another: the image points under them went along. */
export function pinchView(start: View, from: Pinch, to: Pinch, min: number, max: number): View {
  const scale = stretch((start.scale * to.d) / Math.max(1, from.d), min, max);
  const v = scaleView(start, scale, from.x, from.y);
  return { scale, x: v.x + to.x - from.x, y: v.y + to.y - from.y };
}

/**
 * The scale a double tap goes to: back to the fit, or from it to 100%. An
 * image that is (nearly) at 100% already goes to twice its size instead.
 */
export function doubleTapScale(scale: number, fit: number): number {
  if (Math.abs(scale / fit - 1) > 0.01) return fit;
  return fit < 0.8 ? 1 : fit * 2;
}

/** Where a sideways swipe goes when the finger lifts: the next (1) or previous (-1) item, or nowhere (0). `speed` in px/ms. */
export function swipeStep(dx: number, speed: number, boxW: number, canPrev: boolean, canNext: boolean): -1 | 0 | 1 {
  const flick = Math.abs(speed) > 0.35 && Math.abs(dx) > 24 && Math.sign(speed) === Math.sign(dx);
  // Moved far, but already on its way back.
  const far = Math.abs(dx) > boxW * 0.3 && !(Math.abs(speed) > 0.2 && Math.sign(speed) !== Math.sign(dx));
  if (!flick && !far) return 0;
  if (dx < 0) return canNext ? 1 : 0;
  return canPrev ? -1 : 0;
}
