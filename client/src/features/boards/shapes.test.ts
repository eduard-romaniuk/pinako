import { describe, expect, it } from 'vitest';
import { emptyDoc, duplicate, flipPatches, pasteElements } from './doc';
import { arrowFields, arrowParts, centreOf, cornerBox, edgePoint, elementAt, liveArrows, moveArrow, pathHit, pathsAt, resolveArrow, scalePoints, simplify, strokeBox, syncArrows, toLocal, toWorld } from './shapes';
import type { BoardDoc, BoardElement } from './types';

const el = (id: string, x: number, y: number, w: number, h: number, extra: Partial<BoardElement> = {}): BoardElement => ({ id, type: 'item', x, y, w, h, rotation: 0, item: 1, ...extra });
const arrow = (id: string, points: number[], extra: Partial<BoardElement> = {}): BoardElement => ({ id, type: 'arrow', ...arrowFields({ x: points[0]!, y: points[1]! }, { x: points[2]!, y: points[3]! }), ...extra });
const doc = (...elements: BoardElement[]): BoardDoc => ({ ...emptyDoc(), elements });

describe('toLocal and toWorld', () => {
  it('are inverses for a turned element', () => {
    const e = { x: 100, y: 50, rotation: 90 };
    const w = toWorld(e, { x: 10, y: 0 });
    expect(w.x).toBeCloseTo(100);
    expect(w.y).toBeCloseTo(60);
    const l = toLocal(e, w);
    expect(l.x).toBeCloseTo(10);
    expect(l.y).toBeCloseTo(0);
  });
});

describe('elementAt', () => {
  const a = el('a', 0, 0, 100, 100);
  const b = el('b', 50, 50, 100, 100);
  it('finds the front-most element', () => {
    expect(elementAt([a, b], { x: 75, y: 75 })).toBe('b');
    expect(elementAt([a, b], { x: 10, y: 10 })).toBe('a');
  });
  it('is null on empty space and skips strokes and arrows', () => {
    expect(elementAt([a, b], { x: 500, y: 500 })).toBeNull();
    expect(elementAt([a, el('p', 0, 0, 100, 100, { type: 'path' }), arrow('r', [0, 0, 100, 100])], { x: 10, y: 10 })).toBe('a');
  });
  it('can leave one out', () => {
    expect(elementAt([a, b], { x: 75, y: 75 }, 'b')).toBe('a');
  });
  it('follows a turned element', () => {
    const t = el('t', 100, 0, 100, 20, { rotation: 90 });
    expect(elementAt([t], { x: 90, y: 50 })).toBe('t');
    expect(elementAt([t], { x: 150, y: 10 })).toBeNull();
  });
});

describe('edgePoint', () => {
  const box = { x: 0, y: 0, w: 100, h: 50, rotation: 0 };
  it('leaves the box towards the target, with a gap', () => {
    const p = edgePoint(box, { x: 500, y: 25 }, 6);
    expect(p.x).toBeCloseTo(106);
    expect(p.y).toBeCloseTo(25);
  });
  it('goes through a corner for a diagonal', () => {
    const p = edgePoint(box, { x: 150, y: 75 }, 0);
    expect(p.x).toBeCloseTo(100);
    expect(p.y).toBeCloseTo(50);
  });
  it('is the centre when the target is inside', () => {
    expect(edgePoint(box, { x: 60, y: 20 })).toEqual(centreOf(box));
  });
  it('works for a turned box', () => {
    const p = edgePoint({ x: 0, y: 0, w: 100, h: 50, rotation: 90 }, { x: -500, y: 25 }, 0);
    // turned 90°: the box covers x -50..0, y 0..100; its centre is (-25, 50)
    expect(p.x).toBeCloseTo(-50);
  });
});

describe('arrows', () => {
  const a = el('a', 0, 0, 100, 100);
  const b = el('b', 300, 0, 100, 100);
  it('resolve to the edges of what they stick to', () => {
    const r = resolveArrow(arrow('r', [10, 10, 10, 10], { start: 'a', end: 'b' }), (id) => ({ a, b })[id as 'a' | 'b']);
    expect(r.a.x).toBeCloseTo(106);
    expect(r.b.x).toBeCloseTo(294);
    expect(r.start).toBe('a');
  });
  it('keep a loose end where it is', () => {
    const r = resolveArrow(arrow('r', [10, 10, 700, 50], { start: 'a' }), (id) => (id === 'a' ? a : undefined));
    expect(r.b).toEqual({ x: 700, y: 50 });
    expect(r.end).toBeUndefined();
  });
  it('follow an element that moved when the board syncs', () => {
    const d = doc(a, b, arrow('r', [106, 50, 294, 50], { start: 'a', end: 'b' }));
    const moved = { ...d, elements: d.elements.map((e) => (e.id === 'b' ? { ...e, y: 200 } : e)) };
    const next = syncArrows(moved);
    expect(next).not.toBe(moved);
    const r = next.elements[2]!;
    expect(r.points![3]).toBeGreaterThan(50);
    expect(r.end).toBe('b');
  });
  it('stay where they were when the element is deleted', () => {
    const d = doc(a, arrow('r', [106, 50, 294, 50], { start: 'a', end: 'b' }));
    const next = syncArrows(d);
    const r = next.elements[1]!;
    expect(r.end).toBeUndefined();
    expect(r.start).toBe('a');
    expect(r.points![2]).toBe(294);
  });
  it('return the same document when nothing changed', () => {
    const d = syncArrows(doc(a, b, arrow('r', [10, 10, 10, 10], { start: 'a', end: 'b' })));
    expect(syncArrows(d)).toBe(d);
    expect(syncArrows(doc(a))).toBeTruthy();
  });
  it('show live ends while elements are dragged', () => {
    const els = [a, b, arrow('r', [106, 50, 294, 50], { start: 'a', end: 'b' })];
    const live = liveArrows(els, new Map([['b', { x: 0, y: 100 }]]));
    expect(live.get('r')!.points![3]).toBeGreaterThan(50);
    // an arrow dragged itself is left alone
    expect(liveArrows(els, new Map([['r', { x: 5, y: 5 }]])).size).toBe(0);
  });
  it('come loose from elements that stay when dragged away', () => {
    const r = arrow('r', [106, 50, 294, 50], { start: 'a', end: 'b' });
    const lookup = (id: string) => ({ a, b })[id as 'a' | 'b'];
    const patch = moveArrow(r, { x: 10, y: 20 }, new Set(['r', 'a']), lookup);
    expect(patch.start).toBe('a');
    expect(patch.end).toBeUndefined();
    expect(patch.points![3]).toBeCloseTo(70);
  });
  it('have heads at the chosen ends', () => {
    expect(arrowParts({ x: 0, y: 0 }, { x: 100, y: 0 }, 4, 'none').heads).toHaveLength(0);
    expect(arrowParts({ x: 0, y: 0 }, { x: 100, y: 0 }, 4, 'end').heads).toHaveLength(1);
    const both = arrowParts({ x: 0, y: 0 }, { x: 100, y: 0 }, 4, 'both');
    expect(both.heads).toHaveLength(2);
    expect(both.heads[0]![2]).toBe(100);
    expect(both.heads[1]![2]).toBe(0);
  });
});

describe('simplify', () => {
  it('keeps the ends and straightens a line of points', () => {
    const pts = [0, 0, 5, 0.1, 10, 0, 15, -0.1, 20, 0];
    expect(simplify(pts, 1)).toEqual([0, 0, 20, 0]);
  });
  it('keeps a real corner', () => {
    expect(simplify([0, 0, 10, 0, 10, 10], 1)).toEqual([0, 0, 10, 0, 10, 10]);
  });
  it('leaves short strokes alone', () => {
    expect(simplify([1, 1, 2, 2], 5)).toEqual([1, 1, 2, 2]);
  });
  it('thins a long wobbly stroke a lot', () => {
    const pts: number[] = [];
    for (let i = 0; i < 1000; i++) pts.push(i, Math.sin(i / 3) * 0.2);
    expect(simplify(pts, 1).length).toBeLessThan(10);
  });
});

describe('strokeBox and scalePoints', () => {
  it('puts the box at the stroke and the points relative to it', () => {
    const b = strokeBox([10, 20, 30, 60]);
    expect(b).toMatchObject({ x: 10, y: 20, w: 20, h: 40, points: [0, 0, 20, 40] });
  });
  it('gives a dot a box of at least one unit', () => {
    expect(strokeBox([5, 5])).toMatchObject({ w: 1, h: 1, points: [0, 0] });
  });
  it('scales points with the box', () => {
    expect(scalePoints([0, 0, 10, 20], 2, 0.5)).toEqual([0, 0, 20, 10]);
  });
});

describe('eraser hit testing', () => {
  const stroke = (extra: Partial<BoardElement> = {}): BoardElement => ({ id: 's', type: 'path', x: 100, y: 100, w: 100, h: 0, rotation: 0, points: [0, 0, 100, 0], thickness: 10, ...extra });
  it('hits within half the width plus the tolerance', () => {
    expect(pathHit(stroke(), { x: 150, y: 104 }, 0)).toBe(true);
    expect(pathHit(stroke(), { x: 150, y: 108 }, 0)).toBe(false);
    expect(pathHit(stroke(), { x: 150, y: 108 }, 4)).toBe(true);
  });
  it('misses past the ends', () => {
    expect(pathHit(stroke(), { x: 300, y: 100 }, 2)).toBe(false);
  });
  it('treats a single point as a dot', () => {
    expect(pathHit(stroke({ points: [0, 0] }), { x: 103, y: 100 }, 0)).toBe(true);
  });
  it('finds only strokes', () => {
    expect(pathsAt([stroke(), el('i', 100, 100, 100, 100)], { x: 150, y: 100 }, 1)).toEqual(['s']);
  });
  it('follows a mirrored stroke', () => {
    const s = stroke({ points: [0, 0, 100, 40], h: 40, flipY: true });
    expect(pathHit(s, { x: 100, y: 140 }, 1)).toBe(true);
    expect(pathHit(s, { x: 200, y: 140 }, 1)).toBe(false);
  });
});

describe('cornerBox', () => {
  it('orders the corners', () => {
    expect(cornerBox({ x: 100, y: 100 }, { x: 40, y: 160 }, false)).toEqual({ x: 40, y: 100, w: 60, h: 60 });
  });
  it('makes a square with Shift', () => {
    expect(cornerBox({ x: 0, y: 0 }, { x: 100, y: -40 }, true)).toEqual({ x: 0, y: -100, w: 100, h: 100 });
  });
});

describe('copying elements with arrows', () => {
  const a = el('a', 0, 0, 100, 100);
  const r = arrow('r', [106, 50, 300, 50], { start: 'a' });
  it('shifts an arrow with the copy and keeps it on the copied element', () => {
    const out = duplicate(doc(a, r), new Set(['a', 'r']), 40);
    const [copyA, copyR] = out.doc.elements.slice(2);
    expect(copyR!.points).toEqual([146, 90, 340, 90]);
    expect(copyR!.start).toBe(copyA!.id);
  });
  it('sets a copied arrow loose when its element is not copied', () => {
    const out = duplicate(doc(a, r), new Set(['r']), 40);
    expect(out.doc.elements[2]!.start).toBeUndefined();
  });
  it('pastes arrows shifted and loose', () => {
    const { id: _id, ...snippet } = r;
    const out = pasteElements(doc(), [snippet], { x: 1000, y: 1000 });
    const pasted = out.doc.elements[0]!;
    expect(pasted.start).toBeUndefined();
    expect(pasted.points![0]).toBeGreaterThan(800);
  });
  it('does not flip arrows', () => {
    expect(flipPatches([r], 'x').size).toBe(0);
    expect(flipPatches([a, r], 'x').size).toBe(1);
  });
});
