import { mediaUrl } from '@/lib/media';
import { boundsOfAll } from './doc';
import { DRAWN_TYPES, drawElement, themeInk } from './drawing';
import { framesFirst } from './frames';
import { withoutHidden } from './groups';
import { pickSource } from './source';
import type { BoardDoc, BoardItem } from './types';

export const PREVIEW_W = 640;
export const PREVIEW_H = 400;
/** Most items drawn into a preview; the rest are left out. */
const MAX_DRAWN = 300;

function load(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** Where a board of this size sits in the preview: scaled to fit, centred. */
export function previewTransform(bounds: { x: number; y: number; w: number; h: number }, width = PREVIEW_W, height = PREVIEW_H, padding = 16) {
  const scale = Math.min((width - 2 * padding) / bounds.w, (height - 2 * padding) / bounds.h);
  return { scale, x: width / 2 - (bounds.x + bounds.w / 2) * scale, y: height / 2 - (bounds.y + bounds.h / 2) * scale };
}

/** A small WebP picture of the board for its card, or null for an empty board. */
export async function renderPreview(doc: BoardDoc, items: ReadonlyMap<number, BoardItem>): Promise<Blob | null> {
  const drawn = framesFirst(withoutHidden(doc).elements.filter((e) => (e.type === 'item' && e.item !== undefined && items.has(e.item)) || DRAWN_TYPES.has(e.type)).slice(-MAX_DRAWN));
  const bounds = boundsOfAll(drawn);
  if (!bounds || bounds.w <= 0 || bounds.h <= 0) return null;
  const t = previewTransform(bounds);
  const canvas = document.createElement('canvas');
  canvas.width = PREVIEW_W;
  canvas.height = PREVIEW_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg-bar').trim() || '#17181c';
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
  const images = await Promise.all(
    drawn.map((e) => {
      if (e.type !== 'item') return Promise.resolve(null);
      const info = items.get(e.item!)!;
      const url = pickSource(info, Math.max(e.w, e.h) * t.scale);
      return url ? load(mediaUrl(url)) : Promise.resolve(null);
    }),
  );
  const ink = themeInk();
  drawn.forEach((e, i) => {
    const img = images[i];
    if (e.type === 'item' && !img) return;
    ctx.save();
    ctx.globalAlpha = e.opacity ?? 1;
    if (e.type === 'arrow') {
      ctx.setTransform(t.scale, 0, 0, t.scale, t.x, t.y);
      drawElement(ctx, e, ink);
    } else {
      ctx.translate(e.x * t.scale + t.x, e.y * t.scale + t.y);
      ctx.rotate((e.rotation * Math.PI) / 180);
      if (img) ctx.drawImage(img, 0, 0, e.w * t.scale, e.h * t.scale);
      else {
        ctx.scale(t.scale, t.scale);
        drawElement(ctx, e, ink);
      }
    }
    ctx.restore();
  });
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b && b.type === 'image/webp' ? b : null), 'image/webp', 0.8));
}
