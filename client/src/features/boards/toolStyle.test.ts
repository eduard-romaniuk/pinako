import { beforeEach, describe, expect, it } from 'vitest';
import { writeAccountPref } from '@/lib/accountPrefs';
import { installTestAccountPrefs } from '@/lib/accountPrefsTesting';
import { boardColours } from './styleMenu';
import { DEFAULT_STYLE, readToolStyle, saveToolStyle } from './toolStyle';
import type { BoardItem } from './types';

describe('tool style', () => {
  beforeEach(() => {
    installTestAccountPrefs();
  });
  it('starts with the defaults', () => {
    expect(readToolStyle()).toEqual(DEFAULT_STYLE);
  });
  it('remembers what was saved', () => {
    saveToolStyle({ ...DEFAULT_STYLE, pen: { color: '#e5484d', thickness: 9, opacity: 0.5 } });
    expect(readToolStyle().pen).toEqual({ color: '#e5484d', thickness: 9, opacity: 0.5 });
  });
  it('ignores values of the wrong kind', () => {
    writeAccountPref('board.toolStyle', { pen: { color: 5, thickness: 'thick' }, arrow: { heads: 'both' }, nonsense: 1 });
    const s = readToolStyle();
    expect(s.pen).toEqual(DEFAULT_STYLE.pen);
    expect(s.arrow.heads).toBe('both');
  });
  it('survives a value of the wrong kind', () => {
    writeAccountPref('board.toolStyle', 'nope');
    expect(readToolStyle()).toEqual(DEFAULT_STYLE);
  });
});

describe('boardColours', () => {
  const item = (id: number, color: string): [number, BoardItem] => [id, { id, colors: [{ color, ratio: 0.5, primary: true }] } as unknown as BoardItem];
  it('lists the main colours of the items on the board, the most common first', () => {
    const items = new Map([item(1, '#aa0000'), item(2, '#00aa00'), item(3, '#AA0000')]);
    const elements = [1, 2, 3, 1].map((n, i) => ({ id: String(i), type: 'item' as const, item: n, x: 0, y: 0, w: 1, h: 1, rotation: 0 }));
    expect(boardColours({ elements }, items)).toEqual(['#aa0000', '#00aa00']);
  });
  it('counts palette colours too', () => {
    const items = new Map([item(1, '#aa0000')]);
    const elements = [
      { id: 'i', type: 'item' as const, item: 1, x: 0, y: 0, w: 1, h: 1, rotation: 0 },
      { id: 'p', type: 'palette' as const, colors: ['#123456', '#aa0000'], x: 0, y: 0, w: 1, h: 1, rotation: 0 },
    ];
    expect(boardColours({ elements }, items)).toEqual(['#aa0000', '#123456']);
  });
  it('is empty without items', () => {
    expect(boardColours({ elements: [] }, new Map())).toEqual([]);
  });
});
