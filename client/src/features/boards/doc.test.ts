import { describe, expect, it } from 'vitest';
import {
  addItems,
  arrange,
  boundsOf,
  boundsOfAll,
  centreOn,
  centredOrigin,
  copyElements,
  flipPatches,
  minimapLayout,
  pasteElements,
  sharedOpacity,
  clampScale,
  duplicate,
  elementsIn,
  emptyDoc,
  fitView,
  itemAt,
  pinchBoard,
  layoutRow,
  placedSize,
  removeElements,
  stepZoom,
  keepCentre,
  toBoard,
  updateElements,
  zoomAt,
} from './doc';
import type { BoardDoc, BoardElement } from './types';

const el = (id: string, x = 0, y = 0, w = 100, h = 100, rotation = 0): BoardElement => ({ id, type: 'item', item: 1, x, y, w, h, rotation });
const docOf = (...elements: BoardElement[]): BoardDoc => ({ ...emptyDoc(), elements });
const ids = (d: BoardDoc) => d.elements.map((e) => e.id);

describe('placedSize', () => {
  it('gives the long side 400 units', () => {
    expect(placedSize(800, 400)).toEqual({ w: 400, h: 200 });
    expect(placedSize(300, 1200)).toEqual({ w: 100, h: 400 });
  });
  it('falls back to a square without dimensions', () => {
    expect(placedSize(null, undefined)).toEqual({ w: 400, h: 400 });
  });
});

describe('layoutRow', () => {
  it('lines items up with a gap', () => {
    expect(layoutRow([{ w: 400, h: 200 }, { w: 100, h: 400 }], { x: 10, y: 20 })).toEqual([
      { x: 10, y: 20 },
      { x: 450, y: 20 },
    ]);
  });
  it('wraps to the next row under the tallest item', () => {
    const sizes = Array.from({ length: 8 }, () => ({ w: 400, h: 300 }));
    const ys = new Set(layoutRow(sizes, { x: 0, y: 0 }).map((p) => p.y));
    expect([...ys]).toEqual([0, 340]);
  });
  it('centres the first row', () => {
    expect(centredOrigin([{ w: 400, h: 200 }, { w: 400, h: 200 }], { x: 0, y: 0 })).toEqual({ x: -420, y: -100 });
  });
});

describe('editing', () => {
  it('adds items in front, even ones that are on the board', () => {
    const { doc, added } = addItems(docOf(el('a')), [{ item: 1, w: 10, h: 10 }, { item: 2, w: 10, h: 10 }], { x: 5, y: 5 });
    expect(doc.elements).toHaveLength(3);
    expect(ids(doc).slice(1)).toEqual(added);
    expect(new Set(ids(doc)).size).toBe(3);
    expect(doc.elements[1]).toMatchObject({ type: 'item', item: 1, x: 5, y: 5 });
  });

  it('returns the same document when nothing changes', () => {
    const d = docOf(el('a'));
    expect(addItems(d, [], { x: 0, y: 0 }).doc).toBe(d);
    expect(updateElements(d, new Map())).toBe(d);
    expect(removeElements(d, new Set())).toBe(d);
  });

  it('updates and removes elements', () => {
    const d = docOf(el('a'), el('b'));
    const moved = updateElements(d, new Map([['b', { x: 50 }]]));
    expect(moved.elements[1]!.x).toBe(50);
    expect(moved.elements[0]).toBe(d.elements[0]);
    expect(ids(removeElements(moved, new Set(['a'])))).toEqual(['b']);
  });

  it('copies a frame with its contents and a whole group as a group', () => {
    const part = (id: string, patch: Partial<BoardElement>): BoardElement => ({ ...el(id), ...patch });
    const d = docOf(part('f', { type: 'frame' }), part('a', { parent: 'f' }), part('g', { type: 'group', parent: 'f' }), part('b', { parent: 'g' }), part('c', { parent: 'g' }), part('x', { parent: 'f' }));
    const r = duplicate(d, new Set(['f']));
    const byId = new Map(r.doc.elements.map((e) => [e.id, e]));
    const copy = r.added.map((i) => byId.get(i)!);
    expect(copy.map((e) => e.type)).toEqual(['frame', 'item', 'group', 'item', 'item', 'item']);
    // the copies point at each other, not at the originals
    const frame = copy[0]!;
    expect(copy[1]!.parent).toBe(frame.id);
    expect(copy[3]!.parent).toBe(copy[2]!.id);
    // a lone member is copied without its frame or group
    const lone = duplicate(d, new Set(['b']));
    expect(lone.doc.elements.find((e) => e.id === lone.added[0])!.parent).toBeUndefined();
  });

  it('pastes without the frame or group it was copied from', () => {
    const d = docOf({ ...el('a'), parent: 'f' });
    const r = pasteElements(d, copyElements(d, new Set(['a'])), { x: 0, y: 0 });
    expect(r.doc.elements[1]!.parent).toBeUndefined();
  });

  it('duplicates with an offset and keeps the originals', () => {
    const d = docOf(el('a', 10, 10), el('b'));
    const { doc, added } = duplicate(d, new Set(['a']));
    expect(doc.elements).toHaveLength(3);
    expect(doc.elements[2]).toMatchObject({ x: 50, y: 50, item: 1 });
    expect(added).toEqual([doc.elements[2]!.id]);
  });
});

describe('arrange', () => {
  const d = docOf(el('a'), el('b'), el('c'), el('d'));
  it('brings to the front and sends to the back', () => {
    expect(ids(arrange(d, new Set(['b']), 'front'))).toEqual(['a', 'c', 'd', 'b']);
    expect(ids(arrange(d, new Set(['c']), 'back'))).toEqual(['c', 'a', 'b', 'd']);
  });
  it('moves one step', () => {
    expect(ids(arrange(d, new Set(['b']), 'forward'))).toEqual(['a', 'c', 'b', 'd']);
    expect(ids(arrange(d, new Set(['c']), 'backward'))).toEqual(['a', 'c', 'b', 'd']);
  });
  it('moves a group of elements together', () => {
    expect(ids(arrange(d, new Set(['a', 'b']), 'forward'))).toEqual(['c', 'a', 'b', 'd']);
    expect(ids(arrange(d, new Set(['c', 'd']), 'backward'))).toEqual(['a', 'c', 'd', 'b']);
  });
  it('leaves things alone at the ends', () => {
    expect(arrange(d, new Set(['d']), 'front')).toBe(d);
    expect(arrange(d, new Set(['a']), 'backward')).toBe(d);
    expect(arrange(d, new Set(['a', 'b', 'c', 'd']), 'front')).toBe(d);
  });
});

describe('bounds', () => {
  it('is the element itself when not turned', () => {
    expect(boundsOf(el('a', 10, 20, 100, 50))).toEqual({ x: 10, y: 20, w: 100, h: 50 });
  });
  it('grows around a turned element', () => {
    const b = boundsOf(el('a', 0, 0, 100, 50, 90));
    expect(b.x).toBeCloseTo(-50);
    expect(b.y).toBeCloseTo(0);
    expect(b.w).toBeCloseTo(50);
    expect(b.h).toBeCloseTo(100);
  });
  it('covers all elements', () => {
    expect(boundsOfAll([el('a', 0, 0, 10, 10), el('b', 100, 50, 10, 10)])).toEqual({ x: 0, y: 0, w: 110, h: 60 });
    expect(boundsOfAll([])).toBeNull();
  });
  it('finds the elements a box touches', () => {
    const d = docOf(el('a', 0, 0), el('b', 200, 0), el('c', 90, 90));
    expect(elementsIn(d, { x: 50, y: 50, w: 100, h: 100 })).toEqual(['a', 'c']);
  });
});

describe('view', () => {
  it('fits an area in the middle of the viewport', () => {
    const v = fitView({ x: 0, y: 0, w: 1000, h: 500 }, { w: 1160, h: 660 }, 80);
    expect(v.scale).toBe(1);
    expect(v.x).toBeCloseTo(80);
    expect(v.y).toBeCloseTo(80);
  });
  it('shrinks to fit and never zooms in past the limit', () => {
    expect(fitView({ x: 0, y: 0, w: 4000, h: 100 }, { w: 1000, h: 800 }, 0).scale).toBeCloseTo(0.25);
    expect(fitView({ x: 0, y: 0, w: 10, h: 10 }, { w: 1000, h: 800 }).scale).toBe(1.5);
  });
  it('centres an empty board', () => {
    expect(fitView(null, { w: 400, h: 200 })).toEqual({ x: 200, y: 100, scale: 1 });
  });
  it('keeps the point under the cursor while zooming', () => {
    const view = { x: 30, y: -10, scale: 1 };
    const at = { x: 200, y: 120 };
    const before = toBoard(view, at);
    const next = zoomAt(view, at, 2.5);
    expect(next.scale).toBe(2.5);
    const after = toBoard(next, at);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
  it('limits the zoom', () => {
    expect(clampScale(100)).toBe(8);
    expect(clampScale(0)).toBe(0.05);
  });
  it('steps through the zoom levels', () => {
    expect(stepZoom(1, 1)).toBe(1.25);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.8, 1)).toBe(1);
    expect(stepZoom(8, 1)).toBe(8);
    expect(stepZoom(0.05, -1)).toBe(0.05);
  });
});

describe('copy and paste', () => {
  const base = (): BoardDoc => ({
    ...emptyDoc(),
    elements: [
      { id: 'a', type: 'item', item: 1, x: 0, y: 0, w: 100, h: 50, rotation: 0 },
      { id: 'b', type: 'item', item: 2, x: 200, y: 100, w: 100, h: 100, rotation: 0, flipX: true },
      { id: 'c', type: 'item', item: 3, x: 900, y: 900, w: 10, h: 10, rotation: 0 },
    ],
  });

  it('copies the chosen elements in drawing order without ids', () => {
    const copied = copyElements(base(), new Set(['b', 'a']));
    expect(copied.map((c) => c.item)).toEqual([1, 2]);
    expect(copied.every((c) => !('id' in c))).toBe(true);
    expect(copied[1]!.flipX).toBe(true);
  });

  it('pastes with new ids, centred, in front', () => {
    const doc = base();
    const r = pasteElements(doc, copyElements(doc, new Set(['a', 'b'])), { x: 1000, y: 1000 });
    expect(r.added).toHaveLength(2);
    expect(r.doc.elements).toHaveLength(5);
    expect(r.doc.elements.slice(-2).map((e) => e.id)).toEqual(r.added);
    expect(doc.elements.map((e) => e.id)).not.toContain(r.added[0]);
    const box = boundsOfAll(r.doc.elements.slice(-2))!;
    expect(box.x + box.w / 2).toBeCloseTo(1000, 0);
    expect(box.y + box.h / 2).toBeCloseTo(1000, 0);
    // the layout between the pasted elements is kept
    const [p, q] = r.doc.elements.slice(-2);
    expect(q!.x - p!.x).toBe(200);
    expect(q!.y - p!.y).toBe(100);
  });

  it('pastes nothing when nothing was copied', () => {
    const doc = base();
    expect(pasteElements(doc, [], { x: 0, y: 0 })).toEqual({ doc, added: [] });
  });
});

describe('flip and opacity', () => {
  const el = (id: string, extra = {}): BoardElement => ({ id, type: 'item', item: 1, x: 0, y: 0, w: 1, h: 1, rotation: 0, ...extra });

  it('flips all, or un-flips when all are flipped already', () => {
    expect(flipPatches([el('a'), el('b', { flipX: true })], 'x').get('a')).toEqual({ flipX: true });
    expect(flipPatches([el('a', { flipX: true }), el('b', { flipX: true })], 'x').get('b')).toEqual({ flipX: false });
    expect(flipPatches([el('a')], 'y').get('a')).toEqual({ flipY: true });
  });

  it('reports a shared opacity', () => {
    expect(sharedOpacity([el('a'), el('b', { opacity: 1 })])).toBe(1);
    expect(sharedOpacity([el('a', { opacity: 0.5 }), el('b', { opacity: 0.5 })])).toBe(0.5);
    expect(sharedOpacity([el('a'), el('b', { opacity: 0.5 })])).toBeNull();
  });
});

describe('minimap', () => {
  const size = { w: 200, h: 100 };

  it('fits the content and the visible area', () => {
    const l = minimapLayout({ x: 0, y: 0, w: 1000, h: 500 }, { x: 0, y: 0, w: 500, h: 250 }, size, 0);
    expect(l.scale).toBeCloseTo(0.2);
    expect(l.origin).toEqual({ x: 0, y: 0 });
  });

  it('grows to hold a viewport that sticks out of the content', () => {
    const l = minimapLayout({ x: 0, y: 0, w: 100, h: 100 }, { x: -400, y: 0, w: 500, h: 100 }, size, 0);
    expect(l.origin.x).toBeCloseTo(-400);
    expect(l.scale).toBeCloseTo(200 / 500);
  });

  it('centres the content on the shorter axis', () => {
    const l = minimapLayout({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 100, h: 100 }, size, 0);
    expect(l.scale).toBeCloseTo(1);
    expect(l.origin.x).toBeCloseTo(-50);
  });

  it('moves the view so a point is in the middle', () => {
    expect(centreOn({ x: 0, y: 0, scale: 2 }, { x: 100, y: 50 }, { w: 400, h: 200 })).toEqual({ x: 0, y: 0, scale: 2 });
  });
});

describe('keepCentre', () => {
  it('keeps the board point in the middle of the viewport when it changes size', () => {
    const v = { x: 40, y: -20, scale: 0.5 };
    const from = { w: 1000, h: 600 };
    const to = { w: 700, h: 640 };
    const middle = toBoard(v, { x: from.w / 2, y: from.h / 2 });
    const next = keepCentre(v, from, to);
    expect(toBoard(next, { x: to.w / 2, y: to.h / 2 })).toEqual(middle);
    expect(next.scale).toBe(0.5);
  });
});

describe('pinchBoard', () => {
  const start = { x: 100, y: 50, scale: 1 };
  it('keeps the board points under the fingers', () => {
    const v = pinchBoard(start, { x: 200, y: 200, d: 100 }, { x: 230, y: 180, d: 200 });
    expect(v.scale).toBe(2);
    expect(toBoard(v, { x: 230, y: 180 })).toEqual(toBoard(start, { x: 200, y: 200 }));
  });
  it('stops at the largest and smallest zoom, still moving along', () => {
    const v = pinchBoard(start, { x: 0, y: 0, d: 10 }, { x: 5, y: 0, d: 1000 });
    expect(v.scale).toBe(8);
    expect(toBoard(v, { x: 5, y: 0 })).toEqual(toBoard(start, { x: 0, y: 0 }));
  });
});

describe('itemAt', () => {
  const at = (id: string, type: BoardElement['type'], x: number): BoardElement => ({ id, type, x, y: 0, w: 100, h: 100, rotation: 0 });
  const all = [at('back', 'item', 0), at('front', 'item', 50), at('words', 'text', 120), at('frame', 'frame', 0)];
  it('finds the front-most item and looks through frames', () => {
    expect(itemAt(all, new Set(), { x: 75, y: 50 })?.id).toBe('front');
    expect(itemAt(all, new Set(['front']), { x: 75, y: 50 })?.id).toBe('back');
  });
  it('finds nothing under a text or beside everything', () => {
    expect(itemAt(all, new Set(), { x: 130, y: 50 })).toBeNull();
    expect(itemAt(all, new Set(), { x: 400, y: 50 })).toBeNull();
  });
});
