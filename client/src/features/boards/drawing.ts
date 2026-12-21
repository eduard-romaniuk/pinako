import { frameColours, withAlpha } from './frames';
import { arrowParts, tracePath } from './shapes';
import { bandHeight, codeInk, coloursOf, nameRowOf, PALETTE_RADIUS } from './palette';
import { contrastInk, FONT_FAMILY, fontCss, fontSize, layoutText, LINE_HEIGHT, paddingOf } from './text';
import type { BoardElement } from './types';

/** The colour of text and lines that have none chosen: the theme's text colour. */
export function themeInk(): string {
  if (typeof document === 'undefined') return '#f2f3f5';
  return getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#f2f3f5';
}

/** Kinds drawn with canvas calls in exports and previews (items are pictures; groups are not drawn at all). */
export const DRAWN_TYPES = new Set(['text', 'path', 'shape', 'arrow', 'frame', 'palette']);

/** The card behind a palette: the theme's surface, or a light card when the ink is dark (a white export). */
export function cardColour(ink: string): string {
  if (contrastInk(ink) === '#f2f3f5') return '#f4f5f7';
  if (typeof document === 'undefined') return '#202126';
  return getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() || '#202126';
}

const PALETTE_NAME_FONT = "'Space Grotesk', 'Inter Variable', system-ui, sans-serif";

/** A palette: a rounded card, the name on top, then a band per colour with its code. */
export function drawPalette(ctx: CanvasRenderingContext2D, e: BoardElement, ink: string, shadow = false): void {
  const colors = coloursOf(e);
  const top = nameRowOf(e);
  const band = bandHeight(e);
  ctx.save();
  roundRect(ctx, 0, 0, e.w, e.h, Math.min(PALETTE_RADIUS, e.w / 2, e.h / 2));
  ctx.fillStyle = cardColour(ink);
  if (shadow) {
    // in screen pixels: a small shadow at any zoom
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
    ctx.fill();
    ctx.restore();
  } else ctx.fill();
  ctx.clip();
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    // a hair of overlap so no seam shows between bands
    ctx.fillRect(0, top + i * band, e.w, band + (i < colors.length - 1 ? 0.5 : 0));
  });
  const pad = Math.min(14, e.w * 0.08);
  if (e.name) {
    ctx.fillStyle = ink;
    ctx.font = `600 ${Math.min(15, top * 0.45)}px ${PALETTE_NAME_FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ellipsize(ctx, e.name, e.w - 2 * pad), pad, top / 2);
  }
  if (e.codes !== false) {
    const size = Math.max(4, Math.min(12, band * 0.3, e.w / 9));
    ctx.font = `500 ${size}px ${FONT_FAMILY.mono}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    colors.forEach((c, i) => {
      ctx.fillStyle = codeInk(c);
      ctx.fillText(ellipsize(ctx, c, e.w - 2 * pad), pad, top + (i + 1) * band - Math.min(10, band * 0.22));
    });
  }
  ctx.restore();
}

/** Height of a frame's name above it, in board units (on screen it keeps a steady size instead). */
export const FRAME_LABEL = 14;

/**
 * Draw a text, stroke, shape or arrow. The context is already at the
 * element's corner, turned and mirrored, except for arrows, which are
 * drawn in board coordinates (pass the context translated back by -x, -y).
 */
export function drawElement(ctx: CanvasRenderingContext2D, e: BoardElement, ink: string): void {
  const color = e.color ?? ink;
  if (e.type === 'text') {
    const l = layoutText(e);
    const lineHeight = fontSize(e) * LINE_HEIGHT;
    const pad = paddingOf(e);
    if (e.background) {
      ctx.fillStyle = e.background;
      roundRect(ctx, 0, 0, e.w, e.h, 6);
      ctx.fill();
    }
    ctx.font = fontCss(e);
    ctx.fillStyle = e.color ?? (e.background ? contrastInk(e.background) : ink);
    ctx.textBaseline = 'middle';
    const inner = e.w - 2 * pad;
    const align = e.align ?? 'left';
    ctx.textAlign = align;
    const x = pad + (align === 'left' ? 0 : align === 'center' ? inner / 2 : inner);
    l.lines.forEach((line, i) => ctx.fillText(line, x, pad + (i + 0.5) * lineHeight));
  } else if (e.type === 'path') {
    ctx.strokeStyle = color;
    ctx.lineWidth = e.thickness ?? 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    tracePath(ctx, e.points ?? []);
    ctx.stroke();
  } else if (e.type === 'shape') {
    ctx.beginPath();
    if (e.shape === 'ellipse') ctx.ellipse(e.w / 2, e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2);
    else ctx.rect(0, 0, e.w, e.h);
    if (e.fill) {
      ctx.fillStyle = e.fill;
      ctx.fill();
    }
    if ((e.thickness ?? 3) > 0) {
      ctx.strokeStyle = color;
      ctx.lineWidth = e.thickness ?? 3;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  } else if (e.type === 'frame') {
    const c = frameColours(e, ink);
    ctx.fillStyle = c.fill;
    ctx.fillRect(0, 0, e.w, e.h);
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, 0, e.w, e.h);
    if (e.name) {
      ctx.font = `500 ${FRAME_LABEL}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = withAlpha(e.fill ?? ink, 0.8);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(e.name, 0, -FRAME_LABEL * 0.45, e.w);
    }
  } else if (e.type === 'palette') {
    drawPalette(ctx, e, ink);
  } else if (e.type === 'arrow') {
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = e.points ?? [];
    const parts = arrowParts({ x: x1, y: y1 }, { x: x2, y: y2 }, e.thickness ?? 4, e.heads ?? 'end');
    ctx.strokeStyle = color;
    ctx.lineWidth = e.thickness ?? 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(parts.line[0]!, parts.line[1]!);
    ctx.lineTo(parts.line[2]!, parts.line[3]!);
    for (const h of parts.heads) {
      ctx.moveTo(h[0]!, h[1]!);
      ctx.lineTo(h[2]!, h[3]!);
      ctx.lineTo(h[4]!, h[5]!);
    }
    ctx.stroke();
  }
}

/** `text` cut to fit `width` in the context's font, ending with "…" when it was cut. */
export function ellipsize(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, width: number): string {
  if (width <= 0) return '';
  if (ctx.measureText(text).width <= width) return text;
  // the longest start that fits with the ellipsis after it
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid).trimEnd() + '…').width <= width) lo = mid;
    else hi = mid - 1;
  }
  return lo ? text.slice(0, lo).trimEnd() + '…' : '';
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
