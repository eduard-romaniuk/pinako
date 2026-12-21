import { describe, expect, it } from 'vitest';
import { hexToOklch } from '@/lib/color';
import { addColour, BAND_HEIGHT, bandAt, bandHeight, changeColour, extractPalette, generateColours, MAX_COLOURS, moveColour, NAME_ROW, newPalette, PALETTE_WIDTH, removeColour, renamePalette } from './palette';
import type { BoardElement, BoardItem } from './types';

const palette = (colors: string[], extra: Partial<BoardElement> = {}): BoardElement => ({ id: 'p', ...newPalette({ x: 0, y: 0 }, colors, 'Study'), ...extra }) as BoardElement;

/** A repeatable stand-in for Math.random. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('palette', () => {
  it('makes a new palette with a name row and one band per colour', () => {
    const p = newPalette({ x: 10.4, y: 20.6 }, ['#AABBCC', '#112233'], 'Sunset');
    expect(p).toMatchObject({ type: 'palette', x: 10, y: 21, w: PALETTE_WIDTH, h: NAME_ROW + 2 * BAND_HEIGHT, colors: ['#aabbcc', '#112233'], name: 'Sunset' });
    expect(newPalette({ x: 0, y: 0 }, ['#000000']).h).toBe(BAND_HEIGHT);
    expect(newPalette({ x: 0, y: 0 }, Array(12).fill('#000000')).colors).toHaveLength(MAX_COLOURS);
  });

  it('finds the band under a point', () => {
    const p = palette(['#000000', '#ffffff']);
    expect(bandAt(p, { x: 5, y: 10 })).toBeNull(); // the name row
    expect(bandAt(p, { x: 5, y: NAME_ROW + 1 })).toBe(0);
    expect(bandAt(p, { x: 5, y: NAME_ROW + BAND_HEIGHT + 1 })).toBe(1);
    expect(bandAt(p, { x: 5, y: p.h + 5 })).toBeNull();
    expect(bandAt({ ...p, x: 100 }, { x: 5, y: NAME_ROW + 1 })).toBeNull();
  });

  it('shares a resized height between the bands', () => {
    const p = palette(['#000000', '#ffffff'], { h: NAME_ROW + 200 });
    expect(bandHeight(p)).toBe(100);
    expect(addColour(p, '#FF0000')).toEqual({ colors: ['#000000', '#ffffff', '#ff0000'], h: NAME_ROW + 300 });
  });

  it('adds up to ten colours', () => {
    expect(addColour(palette(Array(MAX_COLOURS).fill('#000000')), '#ffffff')).toBeNull();
  });

  it('changes, moves and removes colours', () => {
    const p = palette(['#111111', '#222222', '#333333']);
    expect(changeColour(p, 1, '#ABCDEF')).toEqual({ colors: ['#111111', '#abcdef', '#333333'] });
    expect(changeColour(p, 5, '#ffffff')).toBeNull();
    expect(moveColour(p, 0, 1)).toEqual({ colors: ['#222222', '#111111', '#333333'] });
    expect(moveColour(p, 0, -1)).toBeNull();
    expect(moveColour(p, 2, 1)).toBeNull();
    expect(removeColour(p, 1)).toEqual({ colors: ['#111111', '#333333'], h: NAME_ROW + 2 * BAND_HEIGHT });
  });

  it('keeps the last colour', () => {
    expect(removeColour(palette(['#111111']), 0)).toBeNull();
  });

  it('grows and shrinks by the name row when renamed', () => {
    const p = palette(['#111111']);
    expect(renamePalette(p, '  ')).toEqual({ name: undefined, h: BAND_HEIGHT });
    expect(renamePalette(p, 'Study')).toBeNull();
    expect(renamePalette({ ...p, name: undefined, h: BAND_HEIGHT }, 'New')).toEqual({ name: 'New', h: NAME_ROW + BAND_HEIGHT });
    expect(renamePalette(p, 'Other')).toEqual({ name: 'Other', h: p.h });
  });

  it('extracts an image palette to the right of it', () => {
    const img = { id: 'i', type: 'item', x: 100, y: 50, w: 300, h: 200, rotation: 0, item: 1 } as BoardElement;
    const info = { id: 1, name: 'Dusk', colors: [{ color: '#1D2B4A', ratio: 0.5, primary: true }, { color: '#e0a46a', ratio: 0.5, primary: false }] } as unknown as BoardItem;
    expect(extractPalette(img, info)).toMatchObject({ type: 'palette', x: 416, y: 50, name: 'Dusk', colors: ['#1d2b4a', '#e0a46a'] });
    expect(extractPalette(img, { ...info, colors: [] })).toBeNull();
    expect(extractPalette(img, undefined)).toBeNull();
    expect(extractPalette(img, { ...info, name: null } as unknown as BoardItem)?.name).toBeUndefined();
  });

  it('generates five colours from dark to light', () => {
    for (let seed = 1; seed < 40; seed++) {
      const colours = generateColours(seeded(seed));
      expect(colours).toHaveLength(5);
      colours.forEach((c) => expect(c).toMatch(/^#[0-9a-f]{6}$/));
      const l = colours.map((c) => hexToOklch(c).l);
      for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]!);
      // moderate chroma: no pure neon
      colours.forEach((c) => expect(hexToOklch(c).c).toBeLessThan(0.17));
    }
  });

  it('generates any number of colours from dark to light', () => {
    for (const count of [1, 2, 3, 8, 10]) {
      for (let seed = 1; seed < 20; seed++) {
        const colours = generateColours(seeded(seed), count);
        expect(colours).toHaveLength(count);
        const l = colours.map((c) => hexToOklch(c).l);
        for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]!);
      }
    }
  });

  it('generates the same colours from the same random numbers', () => {
    expect(generateColours(seeded(7))).toEqual(generateColours(seeded(7)));
    expect(generateColours(seeded(7))).not.toEqual(generateColours(seeded(8)));
  });
});
