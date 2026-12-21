export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Space (px) kept between the preview and the window edges. */
export const ZOOM_MARGIN = 24;

/**
 * Where the hover zoom preview goes: the whole image at the largest size that
 * fits the window (never past its natural size), centred on the tile and then
 * moved so it stays inside the window.
 */
export function zoomRect(tile: Rect, image: { width: number; height: number }, view: { width: number; height: number }, margin = ZOOM_MARGIN): Rect {
  const maxW = Math.max(1, view.width - 2 * margin);
  const maxH = Math.max(1, view.height - 2 * margin);
  const iw = Math.max(1, image.width);
  const ih = Math.max(1, image.height);
  const scale = Math.min(maxW / iw, maxH / ih, 1);
  const w = Math.round(iw * scale);
  const h = Math.round(ih * scale);
  const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
  const x = clamp(Math.round(tile.x + tile.w / 2 - w / 2), margin, view.width - margin - w);
  const y = clamp(Math.round(tile.y + tile.h / 2 - h / 2), margin, view.height - margin - h);
  return { x, y, w, h };
}
