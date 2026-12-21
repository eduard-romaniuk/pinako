import { hexToOklch, oklchToHex } from '@/lib/color';
import { toLocal } from './shapes';
import type { BoardElement, BoardItem, Point } from './types';

/** A palette on a board: a card with an optional name on top and one band per colour below it. */

export const MAX_COLOURS = 10;
export const PALETTE_WIDTH = 160;
export const BAND_HEIGHT = 48;
export const NAME_ROW = 36;
/** The "+ Add colour" row under a selected palette (not part of its box). */
export const ADD_ROW = 30;
/** Where an extracted palette goes, right of its image. */
export const EXTRACT_GAP = 16;
export const PALETTE_RADIUS = 10;

type Palette = Pick<BoardElement, 'colors' | 'name' | 'h'>;
type Patch = Partial<BoardElement>;

export const coloursOf = (e: Pick<BoardElement, 'colors'>) => e.colors ?? [];
export const nameRowOf = (e: Pick<BoardElement, 'name'>) => (e.name ? NAME_ROW : 0);

/** How tall each band is: the bands share what is left under the name evenly. */
export function bandHeight(e: Palette): number {
  return Math.max(1, (e.h - nameRowOf(e)) / Math.max(1, coloursOf(e).length));
}

/** The height of a new palette with `count` colours. */
export const paletteHeight = (count: number, named: boolean) => (named ? NAME_ROW : 0) + count * BAND_HEIGHT;

/** The band under a point given in the palette's own coordinates, or null (the name row, or outside). */
export function bandAtLocal(e: Pick<BoardElement, 'colors' | 'name' | 'w' | 'h'>, p: Point): number | null {
  if (p.x < 0 || p.x > e.w || p.y > e.h) return null;
  const y = p.y - nameRowOf(e);
  if (y < 0) return null;
  const i = Math.floor(y / bandHeight(e));
  return i >= 0 && i < coloursOf(e).length ? i : null;
}

/** The band under a board point, or null. */
export function bandAt(e: BoardElement, p: Point): number | null {
  return bandAtLocal(e, toLocal(e, p));
}

const lower = (hex: string) => hex.toLowerCase();

export function addColour(e: BoardElement, hex: string): Patch | null {
  const colors = coloursOf(e);
  if (colors.length >= MAX_COLOURS) return null;
  return { colors: [...colors, lower(hex)], h: e.h + bandHeight(e) };
}

export function changeColour(e: BoardElement, index: number, hex: string): Patch | null {
  const colors = coloursOf(e);
  if (index < 0 || index >= colors.length) return null;
  return { colors: colors.map((c, i) => (i === index ? lower(hex) : c)) };
}

/** A palette keeps at least one colour. */
export function removeColour(e: BoardElement, index: number): Patch | null {
  const colors = coloursOf(e);
  if (colors.length <= 1 || index < 0 || index >= colors.length) return null;
  return { colors: colors.filter((_, i) => i !== index), h: e.h - bandHeight(e) };
}

export function moveColour(e: BoardElement, index: number, by: -1 | 1): Patch | null {
  const colors = [...coloursOf(e)];
  const to = index + by;
  if (index < 0 || index >= colors.length || to < 0 || to >= colors.length) return null;
  [colors[index], colors[to]] = [colors[to]!, colors[index]!];
  return { colors };
}

/** A new name; an empty one hides the name row, and the card grows or shrinks by it. */
export function renamePalette(e: BoardElement, name: string): Patch | null {
  const next = name.trim();
  if (next === (e.name ?? '')) return null;
  return { name: next || undefined, h: e.h - nameRowOf(e) + (next ? NAME_ROW : 0) };
}

/** A palette element (without an id) with its top-left corner at `at`. */
export function newPalette(at: Point, colors: string[], name?: string): Omit<BoardElement, 'id'> {
  const list = colors.slice(0, MAX_COLOURS).map(lower);
  return { type: 'palette', x: Math.round(at.x), y: Math.round(at.y), w: PALETTE_WIDTH, h: paletteHeight(list.length, !!name), rotation: 0, colors: list, name: name || undefined };
}

/** The palette of an image on the board: its stored colours, to the right of it with the top edges lined up. Null when it has none yet. */
export function extractPalette(el: BoardElement, info: BoardItem | undefined): Omit<BoardElement, 'id'> | null {
  const colors = (info?.colors ?? []).map((c) => c.color).filter((c) => /^#[0-9a-f]{6}$/i.test(c));
  if (!colors.length) return null;
  const name = (info?.name ?? '').trim().slice(0, 128) || undefined;
  return newPalette({ x: el.x + el.w + EXTRACT_GAP, y: el.y }, colors, name);
}

export type Harmony = 'analogous' | 'complementary' | 'split' | 'triadic' | 'monochrome';
export const HARMONIES: Harmony[] = ['analogous', 'complementary', 'split', 'triadic', 'monochrome'];

/** The hue offsets that the colours take in turn, dark to light (analogous spreads them evenly instead). */
const HUES: Record<Exclude<Harmony, 'analogous'>, number[]> = {
  complementary: [0, 180],
  split: [0, 150, 0, 210],
  triadic: [0, 120, 0, 240],
  monochrome: [0],
};
const DARKEST = 0.3;
const LIGHTEST = 0.9;

/**
 * `count` colours that go together (5 by default): a random base hue and
 * harmony, worked out in OKLCH so the steps look even, from dark to light,
 * with moderate chroma. `random` gives numbers from 0 to 1 (Math.random by
 * default; tests pass their own).
 */
export function generateColours(random: () => number = Math.random, count = 5): string[] {
  const n = Math.max(1, Math.min(MAX_COLOURS, Math.round(count)));
  const base = random() * 360;
  const harmony = HARMONIES[Math.min(HARMONIES.length - 1, Math.floor(random() * HARMONIES.length))]!;
  const chroma = 0.08 + random() * 0.07;
  // jitter stays well under the step between two colours, so they stay dark to light
  const step = n > 1 ? (LIGHTEST - DARKEST) / (n - 1) : 0;
  return Array.from({ length: n }, (_, i) => {
    const l = (n > 1 ? DARKEST + i * step : 0.6) + (random() - 0.5) * Math.min(0.04, step * 0.5);
    // the darkest and lightest colours carry less colour, as they would in paint
    const fade = l < 0.62 ? (0.62 - l) * 1.1 : (l - 0.62) * 2;
    const offset = harmony === 'analogous' ? (n > 1 ? -30 + (60 * i) / (n - 1) : 0) : HUES[harmony][i % HUES[harmony].length]!;
    return oklchToHex({ l, c: chroma * Math.max(0.3, 1 - fade), h: (base + offset + 360) % 360 });
  });
}

/** Text that reads on a colour: dark on light colours, light on dark ones. */
export const codeInk = (hex: string) => (hexToOklch(hex).l > 0.68 ? '#1d1e22' : '#f2f3f5');
