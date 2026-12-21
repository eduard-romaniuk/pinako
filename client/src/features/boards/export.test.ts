import { beforeEach, describe, expect, it } from 'vitest';
import type { BoardElement } from './types';
import { DEFAULT_OPTIONS, effectiveBackground, exportBounds, exportFileName, fitScale, fullSource, pixelSize, readExportOptions, saveExportOptions } from './export';
import { writeAccountPref } from '@/lib/accountPrefs';
import { installTestAccountPrefs } from '@/lib/accountPrefsTesting';

const el = (x: number, y: number, w: number, h: number, extra: Partial<BoardElement> = {}): BoardElement => ({ id: `${x},${y}`, type: 'item', x, y, w, h, rotation: 0, item: 1, ...extra });

describe('exportBounds', () => {
  it('is null for nothing', () => {
    expect(exportBounds([])).toBeNull();
  });
  it('wraps the elements with a 40 unit margin', () => {
    expect(exportBounds([el(0, 0, 100, 50), el(200, 100, 100, 100)])).toEqual({ x: -40, y: -40, w: 380, h: 280 });
  });
  it('uses the turned box of a rotated element', () => {
    const b = exportBounds([el(0, 0, 100, 100, { rotation: 90 })], 0)!;
    expect(b.x).toBeCloseTo(-100);
    expect(b.y).toBeCloseTo(0);
    expect(b.w).toBeCloseTo(100);
    expect(b.h).toBeCloseTo(100);
  });
  it('leaves out kinds that are not drawn yet (frames)', () => {
    expect(exportBounds([el(0, 0, 10, 10), el(500, 500, 10, 10, { type: 'group' })], 0)).toEqual({ x: 0, y: 0, w: 10, h: 10 });
  });
});

describe('pixelSize', () => {
  it('rounds up at the scale', () => {
    expect(pixelSize({ w: 100.2, h: 50 }, 2)).toEqual({ w: 201, h: 100 });
  });
});

describe('fitScale', () => {
  it('keeps the asked scale when it fits', () => {
    expect(fitScale({ w: 1000, h: 800 }, 4)).toBe(4);
  });
  it('steps down to the largest preset that fits', () => {
    expect(fitScale({ w: 5000, h: 1000 }, 4)).toBe(2);
    expect(fitScale({ w: 10000, h: 1000 }, 4)).toBe(1);
  });
  it('goes below 1x when even that is too big', () => {
    const s = fitScale({ w: 40000, h: 1000 }, 2);
    expect(s).toBe(0.4);
    expect(pixelSize({ w: 40000, h: 1000 }, s).w).toBeLessThanOrEqual(16000);
  });
  it('honours a custom limit', () => {
    expect(fitScale({ w: 300, h: 300 }, 4, 1000)).toBe(2);
  });
});

describe('effectiveBackground', () => {
  it('turns transparent into the board colour for JPG only', () => {
    expect(effectiveBackground('jpg', 'transparent')).toBe('board');
    expect(effectiveBackground('png', 'transparent')).toBe('transparent');
    expect(effectiveBackground('webp', 'transparent')).toBe('transparent');
    expect(effectiveBackground('jpg', 'white')).toBe('white');
  });
});

describe('exportFileName', () => {
  it('uses the board name', () => {
    expect(exportFileName('Forest witch refs', 'png')).toBe('Forest witch refs.png');
  });
  it('replaces characters file systems refuse', () => {
    expect(exportFileName('a/b: c?', 'jpg')).toBe('a_b_ c_.jpg');
  });
  it('falls back when nothing is left', () => {
    expect(exportFileName(' . ', 'webp')).toBe('board.webp');
  });
});

describe('fullSource', () => {
  it('prefers the full image, then the thumbnails', () => {
    expect(fullSource({ previewUrl: 'p', largeThumbnailUrl: 'l', thumbnailUrl: 't' })).toBe('p');
    expect(fullSource({ previewUrl: null, largeThumbnailUrl: 'l', thumbnailUrl: 't' })).toBe('l');
    expect(fullSource({ previewUrl: null, largeThumbnailUrl: null, thumbnailUrl: null })).toBeNull();
  });
});

describe('export options', () => {
  beforeEach(() => {
    installTestAccountPrefs();
  });
  it('defaults to PNG at 2x on the board colour', () => {
    expect(readExportOptions()).toEqual(DEFAULT_OPTIONS);
    expect(DEFAULT_OPTIONS).toEqual({ format: 'png', scale: 2, background: 'board' });
  });
  it('remembers the last choice', () => {
    saveExportOptions({ format: 'webp', scale: 4, background: 'transparent' });
    expect(readExportOptions()).toEqual({ format: 'webp', scale: 4, background: 'transparent' });
  });
  it('ignores values it does not know', () => {
    writeAccountPref('board.export', { format: 'gif', scale: 3, background: 'red' });
    expect(readExportOptions()).toEqual(DEFAULT_OPTIONS);
  });
});
