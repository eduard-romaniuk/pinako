import type { CSSProperties } from 'react';
import type { ThumbCrop } from '@/api/types';

export type { ThumbCrop };

/** The smallest crop side, as a fraction of the shorter side (the server's limit). */
export const MIN_CROP = 0.1;

/** A crop square in image pixels. */
export interface CropRect {
  left: number;
  top: number;
  side: number;
}

/** The centre crop: the largest square, in the middle. */
export function centreRect(w: number, h: number): CropRect {
  const side = Math.min(w, h);
  return { left: (w - side) / 2, top: (h - side) / 2, side };
}

/** Keeps a square inside a `w` × `h` image, at least MIN_CROP of the shorter side. */
export function clampRect(r: CropRect, w: number, h: number): CropRect {
  const short = Math.min(w, h);
  const side = Math.min(short, Math.max(short * MIN_CROP, r.side));
  return {
    left: Math.min(w - side, Math.max(0, r.left)),
    top: Math.min(h - side, Math.max(0, r.top)),
    side,
  };
}

/** The crop as a square in pixels of a `w` × `h` image (the centre crop when there is none). */
export function cropToRect(crop: ThumbCrop | null | undefined, w: number, h: number): CropRect {
  if (!crop) return centreRect(w, h);
  const short = Math.min(w, h);
  return clampRect({ left: crop.x * w, top: crop.y * h, side: crop.size * short }, w, h);
}

const round = (v: number) => Math.round(v * 10000) / 10000;

/** The square back as a crop; `null` when it is the centre crop. */
export function rectToCrop(r: CropRect, w: number, h: number): ThumbCrop | null {
  const c = centreRect(w, h);
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  if (near(r.side, c.side) && near(r.left, c.left) && near(r.top, c.top)) return null;
  const short = Math.min(w, h);
  return { x: round(r.left / w), y: round(r.top / h), size: round(r.side / short) };
}

/**
 * How to place a `w` × `h` image in a square box so the box shows exactly
 * the crop. Percentages of the box, so it works at any tile size.
 */
export function cropStyle(crop: ThumbCrop, w: number, h: number): CSSProperties {
  return rectStyle(cropToRect(crop, w, h), w, h);
}

/** Like cropStyle, for a square in image pixels. */
export function rectStyle(r: CropRect, w: number, h: number): CSSProperties {
  const pct = (v: number) => `${(v / r.side) * 100}%`;
  return {
    position: 'absolute',
    maxWidth: 'none',
    objectFit: 'fill',
    width: pct(w),
    height: pct(h),
    left: pct(-r.left),
    top: pct(-r.top),
  };
}

/**
 * The size the whole image is drawn at when a `box` tile shows `crop`, for
 * picking the sharper thumbnail: a zoomed-in crop needs more pixels.
 */
export function zoomedBox(box: { w: number; h: number }, crop: ThumbCrop | null): { w: number; h: number } {
  if (!crop) return box;
  return { w: box.w / crop.size, h: box.h / crop.size };
}

/** A corner of the crop box. */
export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * Resizes the square from one corner while the opposite corner stays put.
 * `px`, `py` is the pointer in image pixels.
 */
export function resizeFrom(corner: Corner, start: CropRect, px: number, py: number, w: number, h: number): CropRect {
  const sx = corner.endsWith('e') ? 1 : -1;
  const sy = corner.startsWith('s') ? 1 : -1;
  const ax = sx > 0 ? start.left : start.left + start.side;
  const ay = sy > 0 ? start.top : start.top + start.side;
  const max = Math.min(sx > 0 ? w - ax : ax, sy > 0 ? h - ay : ay);
  const min = Math.min(w, h) * MIN_CROP;
  const side = Math.min(max, Math.max(min, (px - ax) * sx, (py - ay) * sy));
  return { left: sx > 0 ? ax : ax - side, top: sy > 0 ? ay : ay - side, side };
}
