import type { CSSProperties } from 'react';

export type Rotation = 0 | 90 | 180 | 270;

/**
 * How an image is shown, never what is stored. Flips are in screen space and
 * applied after the rotation: the view is `flip · rotate(rotate)`.
 */
export interface ViewTransform {
  grayscale: boolean;
  flipH: boolean;
  flipV: boolean;
  rotate: Rotation;
}

export const IDENTITY: ViewTransform = { grayscale: false, flipH: false, flipV: false, rotate: 0 };

const norm = (deg: number) => (((deg % 360) + 360) % 360) as Rotation;

/** Whether the view is mirrored (exactly one flip). */
export const isMirrored = (t: ViewTransform) => t.flipH !== t.flipV;

/**
 * Turn the view 90° on screen: clockwise for dir 1, counter-clockwise for -1.
 * A mirrored view turns the other way inside the flip, so the picture on
 * screen always turns the way the button says and the flip buttons stay put.
 */
export function rotateBy(t: ViewTransform, dir: 1 | -1): ViewTransform {
  return { ...t, rotate: norm(t.rotate + dir * 90 * (isMirrored(t) ? -1 : 1)) };
}

/** How far the view is turned clockwise, as people read it (mirror first, then turn). */
export const shownAngle = (t: ViewTransform): Rotation => (isMirrored(t) ? norm(-t.rotate) : t.rotate);

/** Whether the width and height swap on screen. */
export const isQuarterTurn = (t: ViewTransform) => t.rotate % 180 !== 0;

/** True when nothing changes the image. */
export const isIdentity = (t: ViewTransform) => !t.grayscale && !t.flipH && !t.flipV && t.rotate === 0;

/** The CSS transform for the flips and rotation, or undefined when there is none. */
export function transformCss(t: ViewTransform): string | undefined {
  const parts: string[] = [];
  if (t.flipH || t.flipV) parts.push(`scale(${t.flipH ? -1 : 1}, ${t.flipV ? -1 : 1})`);
  if (t.rotate) parts.push(`rotate(${t.rotate}deg)`);
  return parts.length ? parts.join(' ') : undefined;
}

/** Style for the image element (grayscale is a filter, so animated images keep playing). */
export function imageStyle(t: ViewTransform): CSSProperties {
  return { transform: transformCss(t), filter: t.grayscale ? 'grayscale(1)' : undefined };
}
