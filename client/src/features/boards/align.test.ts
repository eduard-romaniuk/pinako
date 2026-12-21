import { describe, expect, it } from 'vitest';
import { alignDoc, distributeDoc, readingOrder, tidyDoc, unitsOf } from './align';
import { groupElements } from './groups';
import type { BoardDoc, BoardElement } from './types';

const el = (id: string, patch: Partial<BoardElement> = {}): BoardElement => ({ id, type: 'shape', x: 0, y: 0, w: 100, h: 100, rotation: 0, ...patch });
const docOf = (...elements: BoardElement[]): BoardDoc => ({ background: 'dots', snap: true, guides: true, elements });
const ids = (...i: string[]) => new Set(i);
const at = (d: BoardDoc, id: string) => {
  const e = d.elements.find((x) => x.id === id)!;
  return { x: e.x, y: e.y };
};

describe('unitsOf', () => {
  it('counts a group once and leaves out locked elements', () => {
    const g = groupElements(docOf(el('a'), el('b', { x: 200 }), el('c', { x: 500 }), el('d', { locked: true })), ids('a', 'b'));
    const units = unitsOf(g.doc, ids('a', 'b', 'c', 'd'), ids('d'));
    expect(units.map((u) => u.id)).toEqual([g.group, 'c']);
    expect(units[0]!.box).toEqual({ x: 0, y: 0, w: 300, h: 100 });
  });
  it('leaves out what is inside a chosen frame', () => {
    const d = docOf(el('f', { type: 'frame', w: 500, h: 500 }), el('a', { parent: 'f' }), el('b', { x: 900 }));
    expect(unitsOf(d, ids('f', 'a', 'b')).map((u) => u.id)).toEqual(['f', 'b']);
  });
});

describe('alignDoc', () => {
  const d = docOf(el('a', { x: 0, y: 0, w: 100 }), el('b', { x: 300, y: 50, w: 50, h: 50 }));
  const units = unitsOf(d, ids('a', 'b'));
  it('aligns left, centre and right edges', () => {
    expect(at(alignDoc(d, units, 'left'), 'b').x).toBe(0);
    expect(at(alignDoc(d, units, 'right'), 'a').x).toBe(250);
    const c = alignDoc(d, units, 'center');
    expect(at(c, 'a').x).toBe(125);
    expect(at(c, 'b').x).toBe(150);
  });
  it('aligns top, middle and bottom', () => {
    expect(at(alignDoc(d, units, 'top'), 'b').y).toBe(0);
    expect(at(alignDoc(d, units, 'bottom'), 'a').y).toBe(0);
    expect(at(alignDoc(d, units, 'middle'), 'b').y).toBe(25);
  });
  it('moves a frame with its contents', () => {
    const f = docOf(el('f', { type: 'frame', x: 100, w: 200, h: 200 }), el('a', { x: 120, y: 20, w: 20, h: 20, parent: 'f' }), el('b', { x: 0, y: 0 }));
    const r = alignDoc(f, unitsOf(f, ids('f', 'b')), 'left');
    expect(at(r, 'f').x).toBe(0);
    expect(at(r, 'a').x).toBe(20);
    expect(r.elements.find((e) => e.id === 'a')!.parent).toBe('f');
  });
  it('moves arrow points along', () => {
    const f = docOf(el('a', { x: 100 }), el('r', { type: 'arrow', x: 300, y: 0, w: 100, h: 0, points: [300, 0, 400, 0] }));
    const r = alignDoc(f, unitsOf(f, ids('a', 'r')), 'left');
    expect(r.elements.find((e) => e.id === 'r')!.points).toEqual([100, 0, 200, 0]);
  });
});

describe('distributeDoc', () => {
  it('evens out gaps, keeping the ends', () => {
    const d = docOf(el('a', { x: 0 }), el('b', { x: 130, w: 50 }), el('c', { x: 400 }));
    const r = distributeDoc(d, unitsOf(d, ids('a', 'b', 'c')), 'x');
    expect(at(r, 'a').x).toBe(0);
    expect(at(r, 'c').x).toBe(400);
    expect(at(r, 'b').x).toBe(225); // gaps of 125
  });
  it('needs three', () => {
    const d = docOf(el('a'), el('b', { x: 300 }));
    expect(distributeDoc(d, unitsOf(d, ids('a', 'b')), 'y')).toBe(d);
  });
});

describe('tidyDoc', () => {
  it('keeps reading order', () => {
    const units = [
      { id: 'c', box: { x: 0, y: 300, w: 10, h: 10 } },
      { id: 'b', box: { x: 500, y: 5, w: 10, h: 10 } },
      { id: 'a', box: { x: 0, y: 0, w: 10, h: 10 } },
    ];
    expect(readingOrder(units).map((u) => u.id)).toEqual(['a', 'b', 'c']);
  });
  it('lays the units out in a grid from the top-left corner', () => {
    const d = docOf(el('a', { x: 10, y: 10 }), el('b', { x: 700, y: 30, w: 50, h: 50 }), el('c', { x: 40, y: 600 }), el('d', { x: 900, y: 650 }));
    const r = tidyDoc(d, unitsOf(d, ids('a', 'b', 'c', 'd')), 20);
    expect(at(r, 'a')).toEqual({ x: 10, y: 10 });
    expect(at(r, 'b')).toEqual({ x: 155, y: 35 }); // centred in a 100 x 100 cell
    expect(at(r, 'c')).toEqual({ x: 10, y: 130 });
    expect(at(r, 'd')).toEqual({ x: 130, y: 130 });
  });
});
