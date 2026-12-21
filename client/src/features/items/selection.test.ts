import { describe, expect, it } from 'vitest';
import { arrowSelect, clickSelect, EMPTY, neighbour, restore, type Box } from './selection';

const none = { shiftKey: false, ctrlKey: false, metaKey: false };
const order = [1, 2, 3, 4, 5];

describe('clickSelect', () => {
  it('selects only the clicked item', () => {
    expect(clickSelect({ ids: [1, 2], anchor: 2 }, order, 4, none)).toEqual({ ids: [4], anchor: 4 });
  });
  it('toggles with Ctrl', () => {
    const s = clickSelect({ ids: [1], anchor: 1 }, order, 3, { ...none, ctrlKey: true });
    expect(s).toEqual({ ids: [1, 3], anchor: 3 });
    expect(clickSelect(s, order, 1, { ...none, metaKey: true }).ids).toEqual([3]);
  });
  it('selects a range with Shift, keeping the anchor', () => {
    expect(clickSelect({ ids: [2], anchor: 2 }, order, 4, { ...none, shiftKey: true })).toEqual({ ids: [2, 3, 4], anchor: 2 });
    expect(clickSelect({ ids: [5], anchor: 4 }, order, 2, { ...none, shiftKey: true }).ids).toEqual([2, 3, 4]);
  });
  it('adds the range to the selection with Ctrl+Shift', () => {
    expect(clickSelect({ ids: [5, 1], anchor: 1 }, order, 2, { ...none, shiftKey: true, ctrlKey: true }).ids).toEqual([5, 1, 2]);
  });
  it('treats Shift without an anchor as a toggle', () => {
    expect(clickSelect(EMPTY, order, 3, { ...none, shiftKey: true })).toEqual({ ids: [3], anchor: 3 });
  });
});

describe('neighbour', () => {
  // 3 per row, 100 px tiles, 10 px gaps
  const grid: Box[] = Array.from({ length: 7 }, (_, i) => ({ x: (i % 3) * 110, y: Math.floor(i / 3) * 110, w: 100, h: 100 }));
  it('moves through the order with left and right', () => {
    expect(neighbour(grid, 2, 'right')).toBe(3);
    expect(neighbour(grid, 0, 'left')).toBe(0);
    expect(neighbour(grid, 6, 'right')).toBe(6);
  });
  it('moves by row with up and down', () => {
    expect(neighbour(grid, 1, 'down')).toBe(4);
    expect(neighbour(grid, 4, 'up')).toBe(1);
    expect(neighbour(grid, 5, 'down')).toBe(6); // last row is short: nearest column
    expect(neighbour(grid, 6, 'down')).toBe(6);
    expect(neighbour(grid, 0, 'up')).toBe(0);
  });
  it('picks the nearest tile below in masonry columns', () => {
    const masonry: Box[] = [
      { x: 0, y: 0, w: 100, h: 150 },
      { x: 110, y: 0, w: 100, h: 80 },
      { x: 110, y: 90, w: 100, h: 120 },
      { x: 0, y: 160, w: 100, h: 100 },
    ];
    expect(neighbour(masonry, 1, 'down')).toBe(2);
    expect(neighbour(masonry, 0, 'down')).toBe(3);
  });
});

describe('arrowSelect', () => {
  it('moves or extends', () => {
    expect(arrowSelect({ ids: [1], anchor: 1 }, 2, false)).toEqual({ ids: [2], anchor: 2 });
    expect(arrowSelect({ ids: [1], anchor: 1 }, 2, true)).toEqual({ ids: [1, 2], anchor: 2 });
  });
});

describe('restore', () => {
  const saved = { key: 'a', ids: [1, 2], anchor: 2 };
  it('keeps the selection of the same list only', () => {
    expect(restore(saved, 'a', null)).toEqual({ ids: [1, 2], anchor: 2 });
    expect(restore(saved, 'b', null)).toEqual(EMPTY);
  });
  it('selects the item left open after prev/next', () => {
    expect(restore(saved, 'a', { key: 'a', id: 7 })).toEqual({ ids: [7], anchor: 7 });
    expect(restore(saved, 'a', { key: 'a', id: 2 })).toEqual({ ids: [1, 2], anchor: 2 });
    expect(restore(null, 'a', { key: 'b', id: 7 })).toEqual(EMPTY);
  });
});
