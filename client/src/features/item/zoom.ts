/** Fit height, fit width or original size. */
export type FitMode = 'height' | 'width' | 'original';

/** The image fits, as the item page toolbar and Settings show them. */
export const FITS: { value: FitMode; label: string }[] = [
  { value: 'height', label: 'Fit height' },
  { value: 'width', label: 'Fit width' },
  { value: 'original', label: 'Original size' },
];

/** What the mouse wheel does over the image on the item page. */
export type WheelMode = 'zoom' | 'navigate' | 'scroll';

export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 8;
/** Presets in the percentage menu. */
export const ZOOM_PRESETS = [0.1, 0.25, 0.5, 1, 1.5, 2, 4, 8];
/** One step of the − / + buttons and Ctrl + = / Ctrl + −. */
export const ZOOM_STEP = 1.25;

export const clampZoom = (scale: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale));

/**
 * The scale a fit mode shows an image at, never above its own size. `w`/`h`
 * are the image's size as shown (after a quarter turn), `boxW`/`boxH` the
 * viewer's. Fullscreen fits the whole image.
 */
export function fitScale(mode: FitMode | 'full', w: number, h: number, boxW: number, boxH: number): number {
  if (w <= 0 || h <= 0 || boxW <= 0 || boxH <= 0) return 1;
  if (mode === 'original') return 1;
  if (mode === 'width') return Math.min(1, boxW / w);
  if (mode === 'height') return Math.min(1, boxH / h);
  return Math.min(1, boxW / w, boxH / h);
}

/** Pixels a wheel event scrolls, whatever unit it comes in. */
export function wheelPixels(delta: number, deltaMode: number): number {
  if (deltaMode === 1) return delta * 16; // lines
  if (deltaMode === 2) return delta * 400; // pages
  return delta;
}

/** How much one wheel event zooms: about 10% per mouse notch (100 px), less for trackpads. */
export const wheelFactor = (pixels: number) => Math.exp(-Math.max(-300, Math.min(300, pixels)) * 0.001);

/** The next zoom from a − / + step, landing on 100% when it passes it. */
export function stepZoom(scale: number, dir: 1 | -1): number {
  const next = clampZoom(dir > 0 ? scale * ZOOM_STEP : scale / ZOOM_STEP);
  if ((scale < 1 && next > 1) || (scale > 1 && next < 1)) return 1;
  return next;
}

/** Where the image starts in the viewer: centred when smaller than it. */
export const offset = (size: number, box: number) => Math.max(0, (box - size) / 2);

/**
 * Scroll position along one axis that keeps the image point under `at`
 * (relative to the viewer) in place when the image goes from `size` to
 * `next` pixels. The browser clamps the result to the scroll range.
 */
export function anchorScroll(scroll: number, at: number, size: number, next: number, box: number): number {
  const frac = (scroll + at - offset(size, box)) / size;
  return Math.max(0, frac * next + offset(next, box) - at);
}

/** Scroll position along one axis that centres the view on `frac` (0–1) of the image. */
export const centreScroll = (frac: number, size: number, box: number) => Math.max(0, frac * size + offset(size, box) - box / 2);

/** The visible part of the image along one axis, as fractions 0–1: [start, length]. */
export function visibleSpan(scroll: number, size: number, box: number): [number, number] {
  if (size <= 0) return [0, 1];
  const start = Math.max(0, (scroll - offset(size, box)) / size);
  const end = Math.min(1, (scroll + box - offset(size, box)) / size);
  return [start, Math.max(0, end - start)];
}

/** The overview map's size: the image fitted into `maxW` × `maxH`. */
export function mapSize(w: number, h: number, maxW = 176, maxH = 132) {
  const k = Math.min(maxW / w, maxH / h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The slider works on a log scale so 5–100% and 100–800% get fair room. */
export const toSlider = (scale: number) => Math.log(clampZoom(scale));
export const fromSlider = (value: number) => clampZoom(Math.exp(value));

export const percent = (scale: number) => `${Math.round(scale * 100)}%`;
