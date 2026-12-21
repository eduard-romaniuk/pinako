import { readAccountPref, writeAccountPref } from '@/lib/accountPrefs';
import { mediaUrl } from '@/lib/media';
import { boundsOfAll } from './doc';
import { DRAWN_TYPES, drawElement, themeInk } from './drawing';
import { framesFirst } from './frames';
import type { BoardDoc, BoardElement, BoardItem, Rect } from './types';

export type ExportFormat = 'png' | 'jpg' | 'webp';
export type ExportBackground = 'board' | 'transparent' | 'white';
export type ExportWhat = 'board' | 'selection' | 'frame';

export interface ExportOptions {
  format: ExportFormat;
  /** Pixels per board unit. */
  scale: number;
  background: ExportBackground;
}

/** Space left around the content, in board units. */
export const EXPORT_MARGIN = 40;
/** Longest side, in pixels, browsers reliably make a canvas of. */
export const MAX_SIDE = 16000;
export const SCALES = [1, 2, 4] as const;
export const DEFAULT_OPTIONS: ExportOptions = { format: 'png', scale: 2, background: 'board' };

const MIME: Record<ExportFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const QUALITY = 0.92;
const PREFS_KEY = 'board.export';

/** Items, text, strokes, shapes, arrows and frames are drawn; groups are only a way to hold things together. */
export const exportable = (elements: readonly BoardElement[]) => elements.filter((e) => e.type === 'item' || DRAWN_TYPES.has(e.type));

/** The area an export shows: the elements' box with a margin, or null when there is nothing. */
export function exportBounds(elements: readonly BoardElement[], margin = EXPORT_MARGIN): Rect | null {
  const b = boundsOfAll(exportable(elements));
  if (!b) return null;
  return { x: b.x - margin, y: b.y - margin, w: b.w + 2 * margin, h: b.h + 2 * margin };
}

export const pixelSize = (bounds: Pick<Rect, 'w' | 'h'>, scale: number) => ({ w: Math.max(1, Math.ceil(bounds.w * scale)), h: Math.max(1, Math.ceil(bounds.h * scale)) });

const fits = (bounds: Pick<Rect, 'w' | 'h'>, scale: number, max: number) => {
  const p = pixelSize(bounds, scale);
  return p.w <= max && p.h <= max;
};

/**
 * The scale to export at: the one asked for when the image fits, otherwise
 * the largest of 4×, 2× and 1× that does, and below 1× the largest that fits
 * (to two decimals).
 */
export function fitScale(bounds: Pick<Rect, 'w' | 'h'>, wanted: number, max = MAX_SIDE): number {
  if (fits(bounds, wanted, max)) return wanted;
  const step = [...SCALES].reverse().find((s) => s < wanted && fits(bounds, s, max));
  if (step) return step;
  let s = Math.floor((max / Math.max(bounds.w, bounds.h)) * 100) / 100;
  while (s > 0.01 && !fits(bounds, s, max)) s = Math.round((s - 0.01) * 100) / 100;
  return Math.max(0.01, s);
}

/** JPG has no transparency: a transparent background falls back to the board colour. */
export const effectiveBackground = (format: ExportFormat, background: ExportBackground): ExportBackground =>
  format === 'jpg' && background === 'transparent' ? 'board' : background;

/** The file name for an export: the board's name, without characters file systems refuse. */
export function exportFileName(boardName: string, format: ExportFormat): string {
  const base = boardName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[. ]+$/, '').trim() || 'board';
  return `${base}.${format}`;
}

export function readExportOptions(): ExportOptions {
  try {
    const raw = (readAccountPref(PREFS_KEY) ?? null) as Partial<ExportOptions> | null;
    if (!raw) return DEFAULT_OPTIONS;
    return {
      format: raw.format && raw.format in MIME ? raw.format : DEFAULT_OPTIONS.format,
      scale: SCALES.includes(raw.scale as (typeof SCALES)[number]) ? raw.scale! : DEFAULT_OPTIONS.scale,
      background: raw.background === 'board' || raw.background === 'transparent' || raw.background === 'white' ? raw.background : DEFAULT_OPTIONS.background,
    };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

/** Export options follow the account. */
export const saveExportOptions = (o: ExportOptions) => writeAccountPref(PREFS_KEY, o);

/** The full image for an item; animations and drawing files give their (flattened) preview. */
export const fullSource = (item: Pick<BoardItem, 'previewUrl' | 'largeThumbnailUrl' | 'thumbnailUrl'>) => item.previewUrl ?? item.largeThumbnailUrl ?? item.thumbnailUrl ?? null;

function load(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Load the images a few at a time, reporting how many are done. */
async function loadAll(urls: (string | null)[], onProgress?: (done: number, total: number) => void, signal?: AbortSignal): Promise<(HTMLImageElement | null)[]> {
  const out: (HTMLImageElement | null)[] = new Array(urls.length).fill(null);
  const unique = [...new Set(urls.filter((u): u is string => !!u))];
  const cache = new Map<string, HTMLImageElement | null>();
  let done = 0;
  let next = 0;
  onProgress?.(0, unique.length);
  const worker = async () => {
    while (next < unique.length) {
      if (signal?.aborted) return;
      const url = unique[next++]!;
      cache.set(url, await load(mediaUrl(url)));
      onProgress?.(++done, unique.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, unique.length) }, worker));
  if (signal?.aborted) throw new DOMException('Export cancelled', 'AbortError');
  urls.forEach((u, i) => (out[i] = u ? (cache.get(u) ?? null) : null));
  return out;
}

const boardColour = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#141518';

/**
 * Draw the elements at the given scale. The dot grid and selection are never
 * part of it. Elements outside `bounds` are skipped.
 */
export async function renderExport(
  doc: Pick<BoardDoc, 'elements'>,
  elements: readonly BoardElement[],
  items: ReadonlyMap<number, BoardItem>,
  bounds: Rect,
  options: ExportOptions,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Blob> {
  const wanted = new Set(exportable(elements).map((e) => e.id));
  // Drawing order is the board's, back to front.
  const drawn = framesFirst(doc.elements.filter((e) => wanted.has(e.id)));
  const infos = drawn.map((e) => (e.item === undefined ? undefined : items.get(e.item)));
  const images = await loadAll(
    infos.map((i) => (i ? fullSource(i) : null)),
    onProgress,
    signal,
  );

  const size = pixelSize(bounds, options.scale);
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser could not make an image this big.');
  const bg = effectiveBackground(options.format, options.background);
  if (bg !== 'transparent') {
    ctx.fillStyle = bg === 'white' ? '#ffffff' : boardColour();
    ctx.fillRect(0, 0, size.w, size.h);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(options.scale, options.scale);
  ctx.translate(-bounds.x, -bounds.y);

  // Text and lines have no colour of their own on a white export: the theme's light ink would vanish.
  const ink = bg === 'white' ? '#141518' : themeInk();
  drawn.forEach((e, i) => {
    ctx.save();
    if (e.type === 'arrow') {
      // arrows are stored in board coordinates
      ctx.globalAlpha = e.opacity ?? 1;
      drawElement(ctx, e, ink);
      ctx.restore();
      return;
    }
    ctx.translate(e.x, e.y);
    ctx.rotate((e.rotation * Math.PI) / 180);
    ctx.globalAlpha = e.opacity ?? 1;
    // Mirrored around the element's own centre line, as on the board.
    if (e.flipX) {
      ctx.translate(e.w, 0);
      ctx.scale(-1, 1);
    }
    if (e.flipY) {
      ctx.translate(0, e.h);
      ctx.scale(1, -1);
    }
    const img = images[i];
    if (e.type !== 'item') drawElement(ctx, e, ink);
    else if (img) ctx.drawImage(img, 0, 0, e.w, e.h);
    else {
      ctx.restore();
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate((e.rotation * Math.PI) / 180);
      drawPlaceholder(ctx, e, infos[i] ? 'No preview' : 'Item deleted');
    }
    ctx.restore();
  });

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, MIME[options.format], options.format === 'png' ? undefined : QUALITY));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('The browser could not make an image this big. Try a smaller size.');
  return blob;
}

/** The grey card the board shows for an item it can't draw. */
function drawPlaceholder(ctx: CanvasRenderingContext2D, e: BoardElement, text: string) {
  ctx.fillStyle = '#202126';
  ctx.fillRect(0, 0, e.w, e.h);
  ctx.strokeStyle = '#3a3c44';
  ctx.lineWidth = 1;
  if (text === 'Item deleted') ctx.setLineDash([8, 6]);
  ctx.strokeRect(0.5, 0.5, e.w - 1, e.h - 1);
  ctx.setLineDash([]);
  ctx.fillStyle = '#8d909a';
  ctx.font = '14px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, e.w / 2, e.h / 2);
}
