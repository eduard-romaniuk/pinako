import { beforeEach, describe, expect, it, vi } from 'vitest';
import { itemIdsIn, linksText, storeElements, storedElements } from './clipboard';

const el = (item: number) => ({ type: 'item' as const, item, x: 1, y: 2, w: 3, h: 4, rotation: 0 });

describe('board clipboard', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) });
  });

  it('writes one item link per distinct item', () => {
    expect(linksText([el(5), el(7), el(5)], 'http://pin.test/board/1')).toBe('http://pin.test/item/5\nhttp://pin.test/item/7');
  });

  it('reads item links from pasted text', () => {
    expect(itemIdsIn('http://pin.test/item/5\nhttp://pin.test/item/7/', 'http://pin.test')).toEqual([5, 7]);
  });

  it.each(['', 'hello', 'http://other.test/item/5', 'http://pin.test/item/5 and more', 'http://pin.test/post/5'])('ignores %j', (text) => {
    expect(itemIdsIn(text, 'http://pin.test')).toEqual([]);
  });

  it('returns the stored elements only while the clipboard text still matches', () => {
    storeElements([el(1)], 'http://pin.test/item/1');
    expect(storedElements('http://pin.test/item/1\n')).toHaveLength(1);
    expect(storedElements('something else')).toEqual([]);
    expect(storedElements(null)).toHaveLength(1);
  });

  it('survives a broken store', () => {
    localStorage.setItem('pinako.board.clipboard', '{nope');
    expect(storedElements(null)).toEqual([]);
  });
});
