import { describe, expect, it } from 'vitest';
import { columnsFor, gridLayout, LIST_ROW, listLayout, layout, masonryLayout, phoneColumns, rowsLayout, SIZE_MAX, SIZE_MIN, stepSize } from './layout';
import { mediaUrl } from '@/lib/media';

const sq = { width: 100, height: 100 };
const wide = { width: 200, height: 100 };

describe('layouts', () => {
  it('grid fits whole columns', () => {
    const l = gridLayout([sq, sq, sq, sq, sq], 430, 100, 10);
    expect(l.boxes[4]).toMatchObject({ x: 0, y: 110, w: 100, h: 100 });
    expect(l.height).toBe(210);
  });
  it('masonry fills the shortest column', () => {
    const l = masonryLayout([wide, sq, sq], 210, 100, 10);
    expect(l.boxes[0]).toMatchObject({ x: 0, y: 0, h: 50 });
    expect(l.boxes[1]).toMatchObject({ x: 110, y: 0 });
    expect(l.boxes[2]).toMatchObject({ x: 0, y: 60 });
  });
  it('rows fill the width', () => {
    const l = rowsLayout([sq, wide, sq, sq], 410, 100, 10);
    const first = l.boxes.slice(0, 3);
    const right = first[2]!.x + first[2]!.w;
    expect(Math.round(right)).toBe(410);
    expect(first.every((b) => b.y === 0)).toBe(true);
    expect(l.boxes[3]!.h).toBe(100); // last row keeps the target height
  });
});

describe('stepSize', () => {
  const W = 1208; // 1208 + 8 gap = 1216, divisible by 2..8
  it('adds or removes one column per step', () => {
    expect(columnsFor(W, 220, 8)).toBe(5);
    expect(columnsFor(W, stepSize('grid', W, 220, 1), 8)).toBe(4);
    expect(columnsFor(W, stepSize('masonry', W, 220, -1), 8)).toBe(6);
  });
  it('stops at 2 and 15 columns', () => {
    const two = Math.floor(1216 / 2 - 8);
    expect(stepSize('grid', W, two, 1)).toBe(two);
    const wide = 2400;
    const fifteen = Math.floor((wide + 8) / 15 - 8);
    expect(columnsFor(wide, fifteen, 8)).toBe(15);
    expect(stepSize('grid', wide, fifteen, -1)).toBe(fifteen);
  });
  it('stays within the slider range', () => {
    expect(stepSize('grid', 3000, 500, 1)).toBe(SIZE_MAX);
    expect(stepSize('grid', 1000, SIZE_MIN, -1)).toBe(SIZE_MIN);
  });
  it('rows step by one slider step', () => {
    expect(stepSize('rows', W, 220, 1)).toBe(230);
    expect(stepSize('rows', W, 220, -1)).toBe(210);
    expect(stepSize('rows', W, SIZE_MAX, 1)).toBe(SIZE_MAX);
  });
});

describe('mediaUrl', () => {
  it('makes data paths absolute', () => {
    expect(mediaUrl('data/items/1.jpg')).toBe('/data/items/1.jpg');
    expect(mediaUrl('/data/x.png')).toBe('/data/x.png');
    expect(mediaUrl('https://a.b/c')).toBe('https://a.b/c');
  });
});

describe('listLayout', () => {
  it('stacks full-width rows', () => {
    const l = listLayout([{ width: 10, height: 20 }, { width: 30, height: 5 }], 800);
    expect(l.boxes).toEqual([
      { x: 0, y: 0, w: 800, h: LIST_ROW },
      { x: 0, y: LIST_ROW, w: 800, h: LIST_ROW },
    ]);
    expect(l.height).toBe(2 * LIST_ROW);
  });
});

describe('phone layout', () => {
  const items = Array.from({ length: 7 }, (_, i) => ({ width: i % 2 ? 2000 : 700, height: 1000 }));
  it('shows 2 columns upright and 3 sideways by default', () => {
    expect(phoneColumns(2, false)).toBe(2);
    expect(phoneColumns(2, true)).toBe(3);
    expect([1, 3, 4].map((n) => phoneColumns(n, true))).toEqual([2, 5, 6]);
  });
  it('puts that many tiles across in every tile layout, filling the width', () => {
    for (const kind of ['grid', 'rows', 'masonry'] as const) {
      const { boxes } = layout(kind, items, 382, 220, 4, 2);
      expect(boxes.filter((b) => b.y === 0), kind).toHaveLength(2);
      expect(boxes[1]!.x + boxes[1]!.w, kind).toBeCloseTo(382);
    }
  });
});
