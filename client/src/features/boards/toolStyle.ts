import { readAccountPref, writeAccountPref } from '@/lib/accountPrefs';
import type { ArrowHeads, FontKind, ShapeKind, TextAlign } from './types';

/** What the drawing tools make: the look of the next text, stroke, shape or arrow. */
export interface ToolStyle {
  text: { font: FontKind; size: number; bold: boolean; italic: boolean; align: TextAlign; color: string | null; background: string | null; opacity: number };
  pen: { color: string | null; thickness: number; opacity: number };
  highlighter: { color: string; thickness: number; opacity: number };
  shape: { shape: ShapeKind; fill: string | null; color: string | null; thickness: number; opacity: number };
  arrow: { heads: ArrowHeads; color: string | null; thickness: number; opacity: number };
}

export const DEFAULT_STYLE: ToolStyle = {
  text: { font: 'sans', size: 24, bold: false, italic: false, align: 'left', color: null, background: null, opacity: 1 },
  pen: { color: null, thickness: 4, opacity: 1 },
  highlighter: { color: '#f5d90a', thickness: 20, opacity: 0.4 },
  shape: { shape: 'rect', fill: null, color: null, thickness: 3, opacity: 1 },
  arrow: { heads: 'end', color: null, thickness: 4, opacity: 1 },
};

/** The six colours every swatch row offers; null is the theme's text colour. */
export const FIXED_COLOURS: { value: string | null; title: string }[] = [
  { value: null, title: 'Automatic (the theme’s text colour)' },
  { value: '#e5484d', title: 'Red' },
  { value: '#f5d90a', title: 'Yellow' },
  { value: '#46a758', title: 'Green' },
  { value: '#3b6fe0', title: 'Blue' },
  { value: '#8e4ec6', title: 'Purple' },
];

/** Colours offered for the card behind a text (the first is none). */
export const BACKGROUND_COLOURS: { value: string | null; title: string; mark?: 'none' }[] = [
  { value: null, title: 'No background', mark: 'none' },
  { value: '#ecd97a', title: 'Yellow' },
  { value: '#e8a98f', title: 'Peach' },
  { value: '#a8d5a2', title: 'Green' },
  { value: '#9ec5e8', title: 'Blue' },
  { value: '#c9b0e6', title: 'Purple' },
  { value: '#d9d9dd', title: 'Grey' },
  { value: '#1d1e22', title: 'Black' },
];

const KEY = 'board.toolStyle';

type Json = Record<string, unknown>;
const merge = <T extends object>(base: T, raw: unknown): T => {
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base } as Json;
  for (const [k, v] of Object.entries(raw as Json)) {
    if (!(k in base)) continue;
    const was = (base as Json)[k];
    // a colour is a string or null (automatic); everything else keeps its type
    if (was === null ? v === null || typeof v === 'string' : typeof v === typeof was) out[k] = v;
  }
  return out as T;
};

export function readToolStyle(): ToolStyle {
  try {
    const raw = (readAccountPref(KEY) ?? null) as Json | null;
    if (!raw) return DEFAULT_STYLE;
    return {
      text: merge(DEFAULT_STYLE.text, raw.text),
      pen: merge(DEFAULT_STYLE.pen, raw.pen),
      highlighter: merge(DEFAULT_STYLE.highlighter, raw.highlighter),
      shape: merge(DEFAULT_STYLE.shape, raw.shape),
      arrow: merge(DEFAULT_STYLE.arrow, raw.arrow),
    };
  } catch {
    return DEFAULT_STYLE;
  }
}

/** Tool styles follow the account. */
export const saveToolStyle = (style: ToolStyle) => writeAccountPref(KEY, style);
