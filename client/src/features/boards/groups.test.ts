import { describe, expect, it } from 'vitest';
import { carried, effectiveFlags, expandSelection, groupElements, layerRows, moveLayers, normalise, setFlag, showAll, ungroupElements, withoutHidden } from './groups';
import type { BoardDoc, BoardElement } from './types';

const el = (id: string, patch: Partial<BoardElement> = {}): BoardElement => ({ id, type: 'shape', x: 0, y: 0, w: 100, h: 100, rotation: 0, ...patch });
const docOf = (...elements: BoardElement[]): BoardDoc => ({ background: 'dots', snap: true, guides: true, elements });
const ids = (...i: string[]) => new Set(i);
const byId = (d: BoardDoc, id: string) => d.elements.find((e) => e.id === id);

describe('groupElements', () => {
  it('needs at least two elements', () => {
    const d = docOf(el('a'), el('b'));
    expect(groupElements(d, ids('a')).group).toBeNull();
  });
  it('makes a marker the members point at, with the box around them', () => {
    const d = docOf(el('a'), el('b', { x: 200, y: 50 }), el('c'));
    const r = groupElements(d, ids('a', 'b'));
    const g = byId(r.doc, r.group!)!;
    expect(g.type).toBe('group');
    expect(byId(r.doc, 'a')!.parent).toBe(g.id);
    expect(byId(r.doc, 'b')!.parent).toBe(g.id);
    expect(byId(r.doc, 'c')!.parent).toBeUndefined();
    expect(g).toMatchObject({ x: 0, y: 0, w: 300, h: 150 });
  });
  it('does nothing for a selection that already is one group', () => {
    const r = groupElements(docOf(el('a'), el('b')), ids('a', 'b'));
    expect(groupElements(r.doc, ids('a', 'b')).group).toBeNull();
  });
  it('keeps the frame its members share', () => {
    const d = docOf(el('f', { type: 'frame', w: 500, h: 500 }), el('a', { parent: 'f' }), el('b', { parent: 'f' }));
    const r = groupElements(d, ids('a', 'b'));
    expect(byId(r.doc, r.group!)!.parent).toBe('f');
  });
  it('lets a member of another group join the new one, dissolving what is left', () => {
    const first = groupElements(docOf(el('a'), el('b'), el('c')), ids('a', 'b'));
    const r = groupElements(first.doc, ids('a', 'c'));
    expect(r.doc.elements.filter((e) => e.type === 'group')).toHaveLength(1);
    expect(byId(r.doc, 'b')!.parent).toBeUndefined();
  });
});

describe('ungroupElements', () => {
  it('frees the members and removes the marker', () => {
    const g = groupElements(docOf(el('a'), el('b')), ids('a', 'b'));
    const r = ungroupElements(g.doc, ids('a'));
    expect(r.doc.elements.map((e) => e.id)).toEqual(['a', 'b']);
    expect(r.freed.sort()).toEqual(['a', 'b']);
    expect(byId(r.doc, 'a')!.parent).toBeUndefined();
  });
  it('hands the members to the frame the group was in', () => {
    const d = docOf(el('f', { type: 'frame' }), el('a', { parent: 'f' }), el('b', { parent: 'f' }));
    const g = groupElements(d, ids('a', 'b'));
    expect(byId(ungroupElements(g.doc, ids('a')).doc, 'b')!.parent).toBe('f');
  });
});

describe('expandSelection', () => {
  const g = groupElements(docOf(el('a'), el('b'), el('c')), ids('a', 'b'));
  it('selects the whole group for one member', () => {
    expect(expandSelection(g.doc, ['a']).sort()).toEqual(['a', 'b']);
  });
  it('selects the members for the group itself', () => {
    expect(expandSelection(g.doc, [g.group!]).sort()).toEqual(['a', 'b']);
  });
  it('leaves loose elements alone', () => {
    expect(expandSelection(g.doc, ['c'])).toEqual(['c']);
  });
});

describe('carried', () => {
  it('adds what is inside a selected frame, down through groups', () => {
    const d = docOf(el('f', { type: 'frame' }), el('a', { parent: 'f' }), el('b', { parent: 'f' }), el('c'));
    const g = groupElements(d, ids('a', 'b'));
    expect([...carried(g.doc, ids('f'))].sort()).toEqual(['a', 'b', 'f', g.group!].sort());
    expect([...carried(g.doc, ids('c'))]).toEqual(['c']);
  });
});

describe('normalise', () => {
  it('drops a parent that is gone or not a container', () => {
    const d = normalise(docOf(el('a', { parent: 'zzz' }), el('b'), el('c', { parent: 'b' })));
    expect(byId(d, 'a')!.parent).toBeUndefined();
    expect(byId(d, 'c')!.parent).toBeUndefined();
  });
  it('never nests a frame', () => {
    const d = normalise(docOf(el('f', { type: 'frame' }), el('g', { type: 'frame', parent: 'f' })));
    expect(byId(d, 'g')!.parent).toBeUndefined();
  });
  it('dissolves a group left with one member', () => {
    const g = groupElements(docOf(el('a'), el('b')), ids('a', 'b'));
    const d = normalise({ ...g.doc, elements: g.doc.elements.filter((e) => e.id !== 'b') });
    expect(d.elements.map((e) => e.id)).toEqual(['a']);
  });
  it('keeps a group box around its members when they move', () => {
    const g = groupElements(docOf(el('a'), el('b')), ids('a', 'b'));
    const d = normalise({ ...g.doc, elements: g.doc.elements.map((e) => (e.id === 'b' ? { ...e, x: 400 } : e)) });
    expect(byId(d, g.group!)!.w).toBe(500);
  });
  it('returns the same document when nothing changes', () => {
    const d = docOf(el('a'), el('b'));
    expect(normalise(d)).toBe(d);
    const g = groupElements(d, ids('a', 'b')).doc;
    expect(normalise(g)).toBe(g);
  });
});

describe('hide and lock', () => {
  it('passes down from a frame or group to what is inside', () => {
    const d = docOf(el('f', { type: 'frame', hidden: true }), el('a', { parent: 'f' }), el('b', { locked: true }), el('c'));
    const flags = effectiveFlags(d);
    expect([...flags.hidden].sort()).toEqual(['a', 'f']);
    expect([...flags.locked]).toEqual(['b']);
  });
  it('leaves hidden elements out of the drawn board', () => {
    const d = docOf(el('a', { hidden: true }), el('b'));
    expect(withoutHidden(d).elements.map((e) => e.id)).toEqual(['b']);
    const plain = docOf(el('a'));
    expect(withoutHidden(plain)).toBe(plain);
  });
  it('sets and clears a flag, and shows everything again', () => {
    const d = setFlag(docOf(el('a'), el('b')), ids('a'), 'hidden', true);
    expect(byId(d, 'a')!.hidden).toBe(true);
    expect(showAll(d).elements.every((e) => !e.hidden)).toBe(true);
    expect('hidden' in byId(showAll(d), 'a')!).toBe(false);
    expect(setFlag(d, ids('b'), 'hidden', false)).toBe(d);
  });
});

describe('moveLayers', () => {
  const order = (d: BoardDoc) => d.elements.map((e) => e.id).join('');
  it('puts an element in front of the target', () => {
    const d = docOf(el('a'), el('b'), el('c'));
    expect(order(moveLayers(d, ['a'], 'c', 'above'))).toBe('bca');
  });
  it('puts an element behind the target', () => {
    const d = docOf(el('a'), el('b'), el('c'));
    expect(order(moveLayers(d, ['c'], 'a', 'below'))).toBe('cab');
  });
  it('moves an element into a frame', () => {
    const d = docOf(el('a'), el('f', { type: 'frame' }));
    const r = moveLayers(d, ['a'], 'f', 'into');
    expect(byId(r, 'a')!.parent).toBe('f');
    expect(order(r)).toBe('fa');
  });
  it('takes an element out of its frame when dropped beside a loose one', () => {
    const d = docOf(el('f', { type: 'frame' }), el('a', { parent: 'f' }), el('b'));
    expect(byId(moveLayers(d, ['a'], 'b', 'above'), 'a')!.parent).toBeUndefined();
  });
  it('moves a frame with its contents', () => {
    const d = docOf(el('f', { type: 'frame' }), el('a', { parent: 'f' }), el('b'));
    expect(order(moveLayers(d, ['f'], 'b', 'above'))).toBe('bfa');
  });
  it('refuses to nest a frame or drop something into itself', () => {
    const d = docOf(el('f', { type: 'frame' }), el('g', { type: 'frame' }), el('a', { parent: 'f' }));
    expect(moveLayers(d, ['g'], 'f', 'into')).toBe(d);
    expect(moveLayers(d, ['g'], 'a', 'above')).toBe(d);
    expect(moveLayers(d, ['f'], 'a', 'above')).toBe(d);
  });
});

describe('layerRows', () => {
  const d = docOf(el('a'), el('f', { type: 'frame', name: 'Palette' }), el('b', { parent: 'f', text: 'blue' }), el('c', { parent: 'f' }), el('d'));
  const nameOf = (e: BoardElement) => e.name ?? e.text ?? e.id;
  it('lists front first, with the inside of frames indented', () => {
    const rows = layerRows(d, { closed: new Set(), query: '', nameOf });
    expect(rows.map((r) => `${r.el.id}:${r.depth}`)).toEqual(['d:0', 'f:0', 'c:1', 'b:1', 'a:0']);
    expect(rows.find((r) => r.el.id === 'f')).toMatchObject({ expandable: true, open: true });
  });
  it('hides the inside of a closed frame', () => {
    const rows = layerRows(d, { closed: new Set(['f']), query: '', nameOf });
    expect(rows.map((r) => r.el.id)).toEqual(['d', 'f', 'a']);
  });
  it('searches by name, keeping the frame around a match', () => {
    const rows = layerRows(d, { closed: new Set(['f']), query: 'BLU', nameOf });
    expect(rows.map((r) => r.el.id)).toEqual(['f', 'b']);
  });
});
