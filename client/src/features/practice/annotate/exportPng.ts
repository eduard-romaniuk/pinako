import { saveBlob } from '@/features/palette/palette';
import { gridLines, type ToolSettings, type ToolState } from '../tools/imageTools';
import { edges, edgeStrength, fitWithin, luminance, silhouette } from '../tools/pixels';
import { drawMarks, drawMeasures, type Drawing, type RulerStyle } from './annotate';
import type { AnnotateFrame } from './useAnnotate';

const GRID_COLOURS = { white: '#ffffff', black: '#000000', accent: '#d9a441' } as const;

/** Silhouette or Edges of the image, worked out at most 2048 px like on screen. */
function modeCanvas(img: HTMLImageElement, mode: NonNullable<ToolState['mode']>, settings: ToolSettings): HTMLCanvasElement | null {
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, width, height);
  const lum = luminance(ctx.getImageData(0, 0, width, height).data);
  const out = ctx.createImageData(width, height);
  if (mode === 'silhouette') silhouette(lum, settings.threshold, settings.silhouetteInvert, out.data);
  else edges(edgeStrength(lum, width, height), settings.intensity, settings.edgesInvert, out.data);
  ctx.putImageData(out, 0, 0);
  return c;
}

/**
 * The pose as shown, at the image's full size, with the drawing on top:
 * flips, black and white, blur, Silhouette or Edges and the grid as on
 * screen, then the light table (when on), the marks and the measure lines.
 */
export async function annotatedPng(opts: {
  frame: AnnotateFrame;
  tools: ToolState;
  settings: ToolSettings;
  autoFlip: boolean;
  drawing: Drawing;
  rulerDefaults: RulerStyle;
}): Promise<Blob> {
  const { frame, tools, settings, autoFlip, drawing, rulerDefaults } = opts;
  const { width, height } = frame.natural;
  /** Image pixels per screen pixel: blur, grid lines and labels keep their size on screen. */
  const k = width / frame.shown.width;
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('No canvas');

  ctx.save();
  const flipH = tools.flipH !== autoFlip;
  if (flipH || tools.flipV) {
    ctx.translate(flipH ? width : 0, tools.flipV ? height : 0);
    ctx.scale(flipH ? -1 : 1, tools.flipV ? -1 : 1);
  }
  const filters: string[] = [];
  if (tools.grayscale && !tools.mode) filters.push('grayscale(1)');
  if (tools.blur) filters.push(`blur(${settings.blur * k}px)`);
  if (filters.length) ctx.filter = filters.join(' ');
  const source = tools.mode ? modeCanvas(frame.img, tools.mode, settings) : frame.img;
  if (source) ctx.drawImage(source, 0, 0, width, height);
  ctx.restore();

  if (tools.grid) {
    const lines = gridLines(settings);
    ctx.save();
    ctx.strokeStyle = GRID_COLOURS[settings.gridColour];
    ctx.globalAlpha = settings.gridOpacity / 100;
    ctx.lineWidth = k;
    ctx.beginPath();
    for (const f of lines.x) {
      ctx.moveTo(f * width, 0);
      ctx.lineTo(f * width, height);
    }
    for (const f of lines.y) {
      ctx.moveTo(0, f * height);
      ctx.lineTo(width, f * height);
    }
    ctx.stroke();
    ctx.restore();
  }

  if (tools.light) {
    ctx.fillStyle = `rgba(255, 255, 255, ${settings.lightOpacity / 100})`;
    ctx.fillRect(0, 0, width, height);
  }

  // the marks on a layer of their own, so the eraser rubs out only them
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const lctx = layer.getContext('2d');
  if (lctx) {
    drawMarks(lctx, drawing.marks);
    ctx.drawImage(layer, 0, 0);
  }
  drawMeasures(ctx, drawing, k, rulerDefaults);

  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the PNG'))), 'image/png'));
}

export async function exportAnnotated(opts: Parameters<typeof annotatedPng>[0] & { filename: string }): Promise<void> {
  saveBlob(await annotatedPng(opts), opts.filename);
}
