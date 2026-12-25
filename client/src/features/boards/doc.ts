import type { Pinch } from '@/features/item/touchView';
import { inElement } from './shapes';
import type { BoardDoc, BoardElement, Rect, View } from './types';

export const PLACED_SIZE = 400;
export const PLACED_GAP = 40;
export const PLACED_ROW_WIDTH = 2400;
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 8;

export const emptyDoc = (): BoardDoc => ({ background: 'dots', snap: true, guides: true, elements: [] });

let counter = 0;
/** A fresh element id (unique enough within a board and across tabs). */
export function newId(): string {
  counter++;
  return Math.random().toString(36).slice(2, 8) + counter.toString(36);
}

/** The size an item gets on the board: 400 units on its long side. */
export function placedSize(width: number | null | undefined, height: number | null | undefined): { w: number; h: number } {
  const w = width && width > 0 ? width : PLACED_SIZE;
  const h = height && height > 0 ? height : PLACED_SIZE;
  const scale = PLACED_SIZE / Math.max(w, h);
  return { w: Math.round(w * scale), h: Math.round(h * scale) };
}

export interface NewItem {
  item: number;
  w: number;
  h: number;
}

/** Positions for items laid out in rows from `origin` (the top-left of the first). */
export function layoutRow(sizes: { w: number; h: number }[], origin: { x: number; y: number }): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  let x = origin.x;
  let y = origin.y;
  let rowHeight = 0;
  for (const size of sizes) {
    if (x > origin.x && x + size.w > origin.x + PLACED_ROW_WIDTH) {
      x = origin.x;
      y += rowHeight + PLACED_GAP;
      rowHeight = 0;
    }
    out.push({ x, y });
    x += size.w + PLACED_GAP;
    rowHeight = Math.max(rowHeight, size.h);
  }
  return out;
}

/** Where a row of items must start so its first line is centred on `center`. */
export function centredOrigin(sizes: { w: number; h: number }[], center: { x: number; y: number }): { x: number; y: number } {
  const first = layoutRow(sizes, { x: 0, y: 0 });
  let right = 0;
  let bottom = 0;
  sizes.forEach((s, i) => {
    right = Math.max(right, first[i]!.x + s.w);
    bottom = Math.max(bottom, first[i]!.y + s.h);
  });
  return { x: Math.round(center.x - right / 2), y: Math.round(center.y - bottom / 2) };
}

/** Add items, skipping none: an item can be on a board more than once. */
export function addItems(doc: BoardDoc, items: NewItem[], origin: { x: number; y: number }): { doc: BoardDoc; added: string[] } {
  if (!items.length) return { doc, added: [] };
  const spots = layoutRow(items, origin);
  const created: BoardElement[] = items.map((it, i) => ({
    id: newId(),
    type: 'item',
    item: it.item,
    x: spots[i]!.x,
    y: spots[i]!.y,
    w: it.w,
    h: it.h,
    rotation: 0,
  }));
  return { doc: { ...doc, elements: [...doc.elements, ...created] }, added: created.map((e) => e.id) };
}

export function updateElements(doc: BoardDoc, patches: ReadonlyMap<string, Partial<BoardElement>>): BoardDoc {
  if (!patches.size) return doc;
  return { ...doc, elements: doc.elements.map((e) => (patches.has(e.id) ? { ...e, ...patches.get(e.id) } : e)) };
}

export function removeElements(doc: BoardDoc, ids: ReadonlySet<string>): BoardDoc {
  if (!ids.size) return doc;
  return { ...doc, elements: doc.elements.filter((e) => !ids.has(e.id)) };
}

export type Arrange = 'front' | 'forward' | 'backward' | 'back';

/** Move the elements in the drawing order, keeping their order among themselves. */
export function arrange(doc: BoardDoc, ids: ReadonlySet<string>, how: Arrange): BoardDoc {
  const els = doc.elements;
  const picked = els.filter((e) => ids.has(e.id));
  if (!picked.length || picked.length === els.length) return doc;
  let next: BoardElement[];
  if (how === 'front') next = [...els.filter((e) => !ids.has(e.id)), ...picked];
  else if (how === 'back') next = [...picked, ...els.filter((e) => !ids.has(e.id))];
  else {
    next = [...els];
    if (how === 'forward') {
      for (let i = next.length - 2; i >= 0; i--) {
        if (ids.has(next[i]!.id) && !ids.has(next[i + 1]!.id)) [next[i], next[i + 1]] = [next[i + 1]!, next[i]!];
      }
    } else {
      for (let i = 1; i < next.length; i++) {
        if (ids.has(next[i]!.id) && !ids.has(next[i - 1]!.id)) [next[i], next[i - 1]] = [next[i - 1]!, next[i]!];
      }
    }
  }
  return next.every((e, i) => e === els[i]) ? doc : { ...doc, elements: next };
}

/** An element moved by (dx, dy); an arrow's points are on the board, so they move too. */
export function shifted<T extends Pick<BoardElement, 'x' | 'y' | 'type' | 'points'>>(e: T, dx: number, dy: number): T {
  const moved = { ...e, x: e.x + dx, y: e.y + dy };
  return e.type === 'arrow' && e.points ? { ...moved, points: e.points.map((v, i) => v + (i % 2 === 0 ? dx : dy)) } : moved;
}

/**
 * Copies of the elements, offset, placed in front. Returns the new ids. A
 * frame is copied with what is inside it, and a group whose members are all
 * copied is copied as a group; other copies start outside any frame or group.
 */
export function duplicate(doc: BoardDoc, ids: ReadonlySet<string>, offset = 40): { doc: BoardDoc; added: string[] } {
  const inside = new Map<string, string[]>();
  for (const e of doc.elements) if (e.parent !== undefined) (inside.get(e.parent) ?? inside.set(e.parent, []).get(e.parent)!).push(e.id);
  const wanted = new Set(ids);
  const addInside = (id: string) => {
    for (const c of inside.get(id) ?? []) {
      if (wanted.has(c)) continue;
      wanted.add(c);
      addInside(c);
    }
  };
  for (const e of doc.elements) if (ids.has(e.id) && e.type === 'frame') addInside(e.id);
  for (const e of doc.elements) {
    const kids = inside.get(e.id) ?? [];
    if (e.type === 'group' && kids.length && kids.every((k) => wanted.has(k))) wanted.add(e.id);
  }
  const picked = doc.elements.filter((e) => wanted.has(e.id));
  const fresh = new Map(picked.map((e) => [e.id, newId()]));
  const copies = picked.map((e) => {
    const { start, end, parent, ...rest } = shifted(e, offset, offset);
    // an arrow copied with the element it sticks to sticks to the copy; otherwise it comes loose
    return {
      ...rest,
      id: fresh.get(e.id)!,
      ...(start && fresh.has(start) ? { start: fresh.get(start) } : {}),
      ...(end && fresh.has(end) ? { end: fresh.get(end) } : {}),
      ...(parent && fresh.has(parent) ? { parent: fresh.get(parent) } : {}),
    };
  });
  if (!copies.length) return { doc, added: [] };
  return { doc: { ...doc, elements: [...doc.elements, ...copies] }, added: copies.map((e) => e.id) };
}

/** The box around an element, which may be turned around its top-left corner. */
export function boundsOf(e: Pick<BoardElement, 'x' | 'y' | 'w' | 'h' | 'rotation'>): Rect {
  const a = (e.rotation * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const xs = [0, e.w * cos, e.w * cos - e.h * sin, -e.h * sin];
  const ys = [0, e.w * sin, e.w * sin + e.h * cos, e.h * cos];
  const x = e.x + Math.min(...xs);
  const y = e.y + Math.min(...ys);
  return { x, y, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

export function boundsOfAll(elements: readonly BoardElement[]): Rect | null {
  if (!elements.length) return null;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const e of elements) {
    const b = boundsOf(e);
    left = Math.min(left, b.x);
    top = Math.min(top, b.y);
    right = Math.max(right, b.x + b.w);
    bottom = Math.max(bottom, b.y + b.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Elements whose box touches the rectangle (board units). */
export function elementsIn(doc: BoardDoc, area: Rect): string[] {
  return doc.elements.filter((e) => intersects(boundsOf(e), area)).map((e) => e.id);
}

export const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** The view that shows `area` in a viewport, with some room around it. */
export function fitView(area: Rect | null, viewport: { w: number; h: number }, padding = 80, maxScale = 1.5): View {
  if (!area || area.w <= 0 || area.h <= 0) return { x: viewport.w / 2, y: viewport.h / 2, scale: 1 };
  const scale = clampScale(Math.min(maxScale, (viewport.w - 2 * padding) / area.w, (viewport.h - 2 * padding) / area.h));
  return {
    scale,
    x: viewport.w / 2 - (area.x + area.w / 2) * scale,
    y: viewport.h / 2 - (area.y + area.h / 2) * scale,
  };
}

/** Zoom so the board point under `at` (screen px) stays under it. */
export function zoomAt(view: View, at: { x: number; y: number }, scale: number): View {
  const next = clampScale(scale);
  const wx = (at.x - view.x) / view.scale;
  const wy = (at.y - view.y) / view.scale;
  return { scale: next, x: at.x - wx * next, y: at.y - wy * next };
}

/** Two fingers went from one place to another: the board points under them went along. */
export function pinchBoard(start: View, from: Pinch, to: Pinch): View {
  const v = zoomAt(start, from, (start.scale * to.d) / Math.max(1, from.d));
  return { ...v, x: v.x + to.x - from.x, y: v.y + to.y - from.y };
}

/** The front-most item at a board point, unless a text or palette covers it there. Locked ones count. */
export function itemAt(elements: readonly BoardElement[], hidden: ReadonlySet<string>, p: { x: number; y: number }): BoardElement | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const e = elements[i]!;
    if (hidden.has(e.id) || (e.type !== 'item' && e.type !== 'text' && e.type !== 'palette') || !inElement(e, p)) continue;
    return e.type === 'item' ? e : null;
  }
  return null;
}

export const toBoard = (view: View, p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale });

/** Zoom levels the + and − buttons step through. */
export const ZOOM_STEPS = [0.05, 0.1, 0.15, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

export function stepZoom(scale: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((s) => s > scale * 1.001) ?? MAX_SCALE;
  return [...ZOOM_STEPS].reverse().find((s) => s < scale / 1.001) ?? MIN_SCALE;
}

/** What Ctrl C keeps: the chosen elements in drawing order, without their ids. */
export type Snippet = Omit<BoardElement, 'id'>;

export function copyElements(doc: BoardDoc, ids: ReadonlySet<string>): Snippet[] {
  return doc.elements.filter((e) => ids.has(e.id)).map(({ id: _id, ...rest }) => rest);
}

/** Paste copied elements with fresh ids, their box centred on `center`, in front. */
export function pasteElements(doc: BoardDoc, snippets: readonly Snippet[], center: { x: number; y: number }): { doc: BoardDoc; added: string[] } {
  if (!snippets.length) return { doc, added: [] };
  const box = boundsOfAll(snippets.map((s, i) => ({ ...s, id: String(i) })))!;
  const dx = Math.round(center.x - (box.x + box.w / 2));
  const dy = Math.round(center.y - (box.y + box.h / 2));
  // pasted arrows come loose: the elements they stuck to may not be here; nothing is pasted into the group it was copied from
  const created: BoardElement[] = snippets.map((s) => {
    const { start: _start, end: _end, parent: _parent, ...rest } = shifted(s, dx, dy);
    return { ...rest, id: newId() };
  });
  return { doc: { ...doc, elements: [...doc.elements, ...created] }, added: created.map((e) => e.id) };
}

/**
 * Mirror the elements. When they are all already mirrored the same way this
 * un-mirrors them, so the menu entry works as a toggle.
 */
export function flipPatches(all: readonly BoardElement[], axis: 'x' | 'y'): Map<string, Partial<BoardElement>> {
  // an arrow has no sides to swap, and frames and groups are not drawn mirrored
  const elements = all.filter((e) => e.type !== 'arrow' && e.type !== 'frame' && e.type !== 'group');
  const key = axis === 'x' ? 'flipX' : 'flipY';
  const value = !elements.every((e) => e[key]);
  return new Map(elements.map((e) => [e.id, { [key]: value }]));
}

/** The opacity shared by the elements, or null when they differ. */
export function sharedOpacity(elements: readonly BoardElement[]): number | null {
  const first = elements[0]?.opacity ?? 1;
  return elements.every((e) => (e.opacity ?? 1) === first) ? first : null;
}

export interface MinimapLayout {
  /** Board units to minimap pixels. */
  scale: number;
  /** The board point at the minimap's top-left. */
  origin: { x: number; y: number };
}

/**
 * How a minimap of `size` pixels shows the board's content and the visible
 * area together, so the viewport box never leaves the map.
 */
export function minimapLayout(content: Rect | null, visible: Rect, size: { w: number; h: number }, padding = 6): MinimapLayout {
  const all = content ? union(content, visible) : visible;
  const scale = Math.min((size.w - 2 * padding) / all.w, (size.h - 2 * padding) / all.h);
  return {
    scale,
    origin: { x: all.x - (size.w / scale - all.w) / 2, y: all.y - (size.h / scale - all.h) / 2 },
  };
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** The view that puts board point `p` in the middle of a viewport, keeping the zoom. */
/** The same view in a viewport of a new size, with the point in its middle left in the middle. */
export function keepCentre(view: View, from: { w: number; h: number }, to: { w: number; h: number }): View {
  return { ...view, x: view.x + (to.w - from.w) / 2, y: view.y + (to.h - from.h) / 2 };
}

export function centreOn(view: View, p: { x: number; y: number }, viewport: { w: number; h: number }): View {
  return { ...view, x: viewport.w / 2 - p.x * view.scale, y: viewport.h / 2 - p.y * view.scale };
}
