import type { BoardElement, FontKind } from './types';

/** Text on boards: fonts, wrapping and measuring. Drawn the same way on screen, in exports and in previews. */

export const FONT_FAMILY: Record<FontKind, string> = {
  sans: "'Inter Variable', Inter, system-ui, sans-serif",
  serif: "'Playfair Display', Georgia, serif",
  hand: "'Caveat', 'Comic Sans MS', cursive",
  mono: "'JetBrains Mono', ui-monospace, Consolas, monospace",
  display: "'Bebas Neue', Impact, 'Arial Narrow', sans-serif",
};
export const FONT_LABEL: Record<FontKind, string> = { sans: 'Inter', serif: 'Playfair', hand: 'Caveat', mono: 'JetBrains Mono', display: 'Bebas Neue' };
export const LINE_HEIGHT = 1.25;
export const TEXT_SIZE = 24;
/** Room between a text's words and the edge of its background. */
export const TEXT_PADDING = 12;
/** The narrowest a text box can be. */
export const MIN_TEXT_WIDTH = 24;

type TextFields = Pick<BoardElement, 'text' | 'font' | 'size' | 'bold' | 'italic'>;

/** Room around the words: some when there is a background, none otherwise. */
export const paddingOf = (e: Pick<BoardElement, 'background'>) => (e.background ? TEXT_PADDING : 0);

/** Dark or light text for a background colour ("#rrggbb"). */
export function contrastInk(background: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(background);
  if (!m) return '#1d1e22';
  const n = parseInt(m[1]!, 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? '#1d1e22' : '#f2f3f5';
}

export const fontSize = (e: Pick<BoardElement, 'size'>) => e.size ?? TEXT_SIZE;

/** The largest font size a text can have. */
export const MAX_TEXT_SIZE = 400;

/**
 * The board size for new text: the Text tool's size is what it should look
 * like on screen, so below 100% zoom it grows to make up for the zoom.
 */
export const newTextSize = (size: number, scale: number) => (scale >= 1 ? size : Math.min(MAX_TEXT_SIZE, Math.round(size / scale)));

/** A CSS font for canvas drawing. */
export function fontCss(e: Pick<BoardElement, 'font' | 'bold' | 'italic' | 'size'>): string {
  return `${e.italic ? 'italic ' : ''}${e.bold ? '700' : '400'} ${fontSize(e)}px ${FONT_FAMILY[e.font ?? 'sans']}`;
}

/** Konva's name for the weight and slant. */
export const konvaFontStyle = (e: Pick<BoardElement, 'bold' | 'italic'>) => (e.bold && e.italic ? 'italic bold' : e.bold ? 'bold' : e.italic ? 'italic' : 'normal');

export type Measure = (text: string) => number;

/** Break text into lines no wider than `width` (null: only at line breaks). A word longer than a line is cut. */
export function wrapLines(text: string, width: number | null, measure: Measure): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (width === null || measure(paragraph) <= width) {
      out.push(paragraph);
      continue;
    }
    let line = '';
    const push = (word: string) => {
      const test = line ? `${line} ${word}` : word;
      if (measure(test) <= width) {
        line = test;
        return;
      }
      if (line) out.push(line);
      line = '';
      if (measure(word) <= width) {
        line = word;
        return;
      }
      // a word wider than the box: cut it where it no longer fits
      let piece = '';
      for (const ch of word) {
        if (piece && measure(piece + ch) > width) {
          out.push(piece);
          piece = '';
        }
        piece += ch;
      }
      line = piece;
    };
    for (const word of paragraph.split(' ')) push(word);
    out.push(line);
  }
  return out;
}

let shared: CanvasRenderingContext2D | null | undefined;
function context(): CanvasRenderingContext2D | null {
  if (shared === undefined) shared = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  return shared;
}

/** A measuring function for the element's font (a rough one where there is no canvas). */
export function measurer(e: TextFields): Measure {
  const ctx = context();
  if (!ctx) return (t) => t.length * fontSize(e) * 0.55;
  ctx.font = fontCss(e);
  return (t) => ctx.measureText(t).width;
}

export interface TextLayout {
  lines: string[];
  /** The box: the given width (or the widest line for auto-width text) and all the lines. */
  w: number;
  h: number;
}

const cache = new Map<string, TextLayout>();

/**
 * The lines of a text and the size they take. A text with `auto` set is as
 * wide as its longest line; otherwise it wraps at its width (less the room
 * around the words when it has a background).
 */
export function layoutText(e: TextFields & Pick<BoardElement, 'auto' | 'w' | 'background'>, measure?: Measure): TextLayout {
  const size = fontSize(e);
  const lineHeight = size * LINE_HEIGHT;
  const auto = !!e.auto;
  const pad = paddingOf(e);
  const width = Math.max(MIN_TEXT_WIDTH, e.w - 2 * pad);
  const key = measure ? '' : `${fontCss(e)}|${auto ? 'auto' : width}|${pad}|${e.text ?? ''}`;
  const hit = key ? cache.get(key) : undefined;
  if (hit) return hit;
  const m = measure ?? measurer(e);
  const lines = wrapLines(e.text ?? '', auto ? null : width, m);
  const widest = Math.max(...lines.map((l) => m(l)), 0);
  const layout: TextLayout = { lines, w: auto ? Math.max(MIN_TEXT_WIDTH, Math.ceil(widest) + 2) + 2 * pad : width + 2 * pad, h: Math.max(1, lines.length) * lineHeight + 2 * pad };
  if (key) {
    if (cache.size > 500) cache.clear();
    cache.set(key, layout);
  }
  return layout;
}

/** The fields to store after a text changes (its words, font, size or width): the box that fits. */
export function fitText(e: BoardElement, change: Partial<BoardElement> = {}, measure?: Measure): Partial<BoardElement> {
  const l = layoutText({ ...e, ...change }, measure);
  return { ...change, w: l.w, h: l.h };
}
