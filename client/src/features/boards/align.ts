import { boundsOf, boundsOfAll, shifted } from './doc';
import { assignFrames } from './frames';
import { carried, normalise } from './groups';
import { GRID } from './snapping';
import type { BoardDoc, BoardElement, Rect } from './types';

/**
 * Align, distribute and tidy up. These work on "units": a loose element, a
 * whole group, or a frame with everything inside it. Something inside a frame
 * that is itself chosen moves with the frame and is not a unit of its own.
 */

export type AlignHow = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';

export interface Unit {
  id: string;
  box: Rect;
}

/** The units among the chosen elements, in drawing order. Locked elements are left out. */
export function unitsOf(doc: BoardDoc, ids: ReadonlySet<string>, locked: ReadonlySet<string> = new Set()): Unit[] {
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const chosenFrame = (e: BoardElement | undefined): boolean => {
    for (let cur = e, depth = 0; cur?.parent !== undefined && depth < 4; depth++) {
      const p = byId.get(cur.parent);
      if (p?.type === 'frame' && ids.has(p.id)) return true;
      cur = p;
    }
    return false;
  };
  const seen = new Set<string>();
  const out: Unit[] = [];
  for (const e of doc.elements) {
    if (!ids.has(e.id) || locked.has(e.id) || chosenFrame(e)) continue;
    const parent = e.parent === undefined ? undefined : byId.get(e.parent);
    const unit = e.type === 'group' ? e : parent?.type === 'group' ? parent : e;
    if (seen.has(unit.id)) continue;
    seen.add(unit.id);
    const box = unit.type === 'group' ? boundsOfAll(doc.elements.filter((m) => m.parent === unit.id)) : boundsOf(unit);
    if (box) out.push({ id: unit.id, box });
  }
  return out;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Move units by the given distances, taking frames' and groups' contents along; elements may change frame. */
export function moveUnits(doc: BoardDoc, moves: ReadonlyMap<string, { dx: number; dy: number }>): BoardDoc {
  const by = new Map<string, { dx: number; dy: number }>();
  for (const [id, m] of moves) {
    if (Math.abs(m.dx) < 0.005 && Math.abs(m.dy) < 0.005) continue;
    for (const i of carried(doc, new Set([id]))) by.set(i, m);
  }
  if (!by.size) return doc;
  const elements = doc.elements.map((e) => {
    const m = by.get(e.id);
    if (!m || e.type === 'group') return e;
    const s = shifted(e, m.dx, m.dy);
    return { ...s, x: round(s.x), y: round(s.y), ...(s.points && e.type === 'arrow' ? { points: s.points.map(round) } : {}) };
  });
  const moved = doc.elements.filter((e) => moves.has(e.id) && e.type !== 'frame').map((e) => e.id);
  return assignFrames(normalise({ ...doc, elements }), new Set(moved));
}

/** Line the units up on one edge or centre of the box around all of them. */
export function alignDoc(doc: BoardDoc, units: readonly Unit[], how: AlignHow): BoardDoc {
  if (units.length < 2) return doc;
  const all = boundsOfRects(units.map((u) => u.box));
  const moves = new Map<string, { dx: number; dy: number }>();
  for (const { id, box: b } of units) {
    let dx = 0;
    let dy = 0;
    if (how === 'left') dx = all.x - b.x;
    else if (how === 'center') dx = all.x + all.w / 2 - (b.x + b.w / 2);
    else if (how === 'right') dx = all.x + all.w - (b.x + b.w);
    else if (how === 'top') dy = all.y - b.y;
    else if (how === 'middle') dy = all.y + all.h / 2 - (b.y + b.h / 2);
    else dy = all.y + all.h - (b.y + b.h);
    moves.set(id, { dx, dy });
  }
  return moveUnits(doc, moves);
}

/** Even gaps between the units along one axis; the first and last stay where they are. */
export function distributeDoc(doc: BoardDoc, units: readonly Unit[], axis: 'x' | 'y'): BoardDoc {
  if (units.length < 3) return doc;
  const pos = (r: Rect) => (axis === 'x' ? r.x : r.y);
  const size = (r: Rect) => (axis === 'x' ? r.w : r.h);
  const sorted = [...units].sort((a, b) => pos(a.box) + size(a.box) / 2 - (pos(b.box) + size(b.box) / 2));
  const first = sorted[0]!.box;
  const last = sorted[sorted.length - 1]!.box;
  const span = pos(last) + size(last) - pos(first);
  const gap = (span - sorted.reduce((sum, u) => sum + size(u.box), 0)) / (sorted.length - 1);
  const moves = new Map<string, { dx: number; dy: number }>();
  let at = pos(first);
  for (const u of sorted) {
    const d = at - pos(u.box);
    moves.set(u.id, axis === 'x' ? { dx: d, dy: 0 } : { dx: 0, dy: d });
    at += size(u.box) + gap;
  }
  return moveUnits(doc, moves);
}

/** The units in reading order: rows from top to bottom, left to right within a row. */
export function readingOrder(units: readonly Unit[]): Unit[] {
  const byTop = [...units].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const rows: Unit[][] = [];
  let rowBottom = -Infinity;
  for (const u of byTop) {
    // a unit starts a new row when its middle is below the row's first unit
    const mid = u.box.y + u.box.h / 2;
    if (!rows.length || mid > rowBottom) {
      rows.push([u]);
      rowBottom = u.box.y + u.box.h;
    } else rows[rows.length - 1]!.push(u);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.box.x - b.box.x));
}

/**
 * Arrange the units in a neat grid, keeping their reading order: about as many
 * columns as rows, each unit centred in its cell, the grid starting where the
 * units' top-left corner was.
 */
export function tidyDoc(doc: BoardDoc, units: readonly Unit[], gap = GRID): BoardDoc {
  if (units.length < 2) return doc;
  const order = readingOrder(units);
  const cols = Math.ceil(Math.sqrt(order.length));
  const rows = Math.ceil(order.length / cols);
  const colW = Array.from({ length: cols }, (_, c) => Math.max(...order.filter((_, i) => i % cols === c).map((u) => u.box.w)));
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(...order.slice(r * cols, r * cols + cols).map((u) => u.box.h)));
  const origin = boundsOfRects(units.map((u) => u.box));
  const moves = new Map<string, { dx: number; dy: number }>();
  order.forEach((u, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const cellX = origin.x + colW.slice(0, c).reduce((s, w) => s + w + gap, 0);
    const cellY = origin.y + rowH.slice(0, r).reduce((s, h) => s + h + gap, 0);
    const x = cellX + (colW[c]! - u.box.w) / 2;
    const y = cellY + (rowH[r]! - u.box.h) / 2;
    moves.set(u.id, { dx: x - u.box.x, dy: y - u.box.y });
  });
  return moveUnits(doc, moves);
}

function boundsOfRects(rects: readonly Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}
