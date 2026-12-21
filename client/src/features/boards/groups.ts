import { boundsOf, boundsOfAll, newId } from './doc';
import type { BoardDoc, BoardElement } from './types';

/**
 * Groups and the tree of a board. An element may name a `parent`: a frame or
 * a group. A group is a marker element (not drawn) whose members point at it;
 * a group may sit inside a frame, a frame never sits inside anything.
 */

export const isContainer = (e: Pick<BoardElement, 'type'>) => e.type === 'frame' || e.type === 'group';

/** Ids of the elements directly inside each frame or group, in drawing order. */
export function childMap(doc: Pick<BoardDoc, 'elements'>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const e of doc.elements) {
    if (e.parent === undefined) continue;
    const list = out.get(e.parent);
    if (list) list.push(e.id);
    else out.set(e.parent, [e.id]);
  }
  return out;
}

/** Everything inside a frame or group, however deep (not the container itself). */
export function descendantIds(doc: Pick<BoardDoc, 'elements'>, id: string, children = childMap(doc)): Set<string> {
  const out = new Set<string>();
  const walk = (i: string) => {
    for (const c of children.get(i) ?? []) {
      if (out.has(c)) continue;
      out.add(c);
      walk(c);
    }
  };
  walk(id);
  return out;
}

/** The elements that move along when these are dragged: themselves and what is inside their frames and groups. */
export function carried(doc: Pick<BoardDoc, 'elements'>, ids: ReadonlySet<string>): Set<string> {
  const children = childMap(doc);
  const out = new Set(ids);
  for (const e of doc.elements) {
    if (ids.has(e.id) && isContainer(e)) for (const d of descendantIds(doc, e.id, children)) out.add(d);
  }
  return out;
}

/**
 * Clicking one member of a group selects the whole group: the ids with every
 * group member they imply. A group's own id stands for all its members.
 */
export function expandSelection(doc: Pick<BoardDoc, 'elements'>, ids: readonly string[]): string[] {
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const children = childMap(doc);
  const out = new Set<string>();
  const addGroup = (g: string) => {
    for (const c of children.get(g) ?? []) out.add(c);
  };
  for (const id of ids) {
    const e = byId.get(id);
    if (!e) continue;
    if (e.type === 'group') addGroup(e.id);
    else if (e.parent !== undefined && byId.get(e.parent)?.type === 'group') addGroup(e.parent);
    else out.add(id);
  }
  return [...out];
}

/** Does this element belong to a group? */
export const groupOf = (doc: Pick<BoardDoc, 'elements'>, e: BoardElement): BoardElement | undefined => {
  if (e.parent === undefined) return undefined;
  const p = doc.elements.find((x) => x.id === e.parent);
  return p?.type === 'group' ? p : undefined;
};

export interface Flags {
  hidden: Set<string>;
  locked: Set<string>;
}

/** The elements that are hidden or locked, counting what they inherit from their frame or group. */
export function effectiveFlags(doc: Pick<BoardDoc, 'elements'>): Flags {
  const out: Flags = { hidden: new Set(), locked: new Set() };
  if (!doc.elements.some((e) => e.hidden || e.locked)) return out;
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  for (const e of doc.elements) {
    let cur: BoardElement | undefined = e;
    for (let depth = 0; cur && depth < 4; depth++) {
      if (cur.hidden) out.hidden.add(e.id);
      if (cur.locked) out.locked.add(e.id);
      cur = cur.parent === undefined ? undefined : byId.get(cur.parent);
    }
  }
  return out;
}

/** The board without its hidden elements: what is drawn, exported and previewed. */
export function withoutHidden(doc: BoardDoc): BoardDoc {
  const { hidden } = effectiveFlags(doc);
  if (!hidden.size) return doc;
  return { ...doc, elements: doc.elements.filter((e) => !hidden.has(e.id)) };
}

/**
 * Tidy the tree after any change: parents that are gone or not allowed are
 * dropped, groups with fewer than two members dissolve, and each group's box
 * is the box around its members. Returns the same document when nothing changed.
 */
export function normalise(doc: BoardDoc): BoardDoc {
  const els = doc.elements;
  if (!els.some((e) => e.parent !== undefined || e.type === 'group')) return doc;
  let changed = false;
  const byId = new Map(els.map((e) => [e.id, e]));
  let next = els.map((e) => {
    if (e.parent === undefined) return e;
    const p = byId.get(e.parent);
    const allowed = !!p && p.id !== e.id && ((p.type === 'frame' && e.type !== 'frame') || (p.type === 'group' && e.type !== 'frame' && e.type !== 'group'));
    if (allowed) return e;
    changed = true;
    const { parent: _parent, ...rest } = e;
    return rest as BoardElement;
  });

  // dissolve groups with fewer than two members
  const counts = new Map<string, number>();
  for (const e of next) if (e.parent !== undefined) counts.set(e.parent, (counts.get(e.parent) ?? 0) + 1);
  const dissolved = new Map(next.filter((e) => e.type === 'group' && (counts.get(e.id) ?? 0) < 2).map((e) => [e.id, e]));
  if (dissolved.size) {
    changed = true;
    next = next
      .filter((e) => !dissolved.has(e.id))
      .map((e) => {
        const g = e.parent === undefined ? undefined : dissolved.get(e.parent);
        if (!g) return e;
        const { parent: _parent, ...rest } = e;
        return (g.parent === undefined ? rest : { ...rest, parent: g.parent }) as BoardElement;
      });
  }

  // each group's box follows its members
  const members = new Map<string, BoardElement[]>();
  for (const e of next) if (e.parent !== undefined) (members.get(e.parent) ?? members.set(e.parent, []).get(e.parent)!).push(e);
  next = next.map((e) => {
    if (e.type !== 'group') return e;
    const b = boundsOfAll(members.get(e.id) ?? []);
    if (!b) return e;
    const box = { x: Math.round(b.x * 100) / 100, y: Math.round(b.y * 100) / 100, w: Math.round(b.w * 100) / 100, h: Math.round(b.h * 100) / 100 };
    if (e.x === box.x && e.y === box.y && e.w === box.w && e.h === box.h && e.rotation === 0) return e;
    changed = true;
    return { ...e, ...box, rotation: 0 };
  });

  return changed ? { ...doc, elements: next } : doc;
}

/** Make the selected elements one group. Returns the group's id, or null when there is nothing to group. */
export function groupElements(doc: BoardDoc, ids: ReadonlySet<string>): { doc: BoardDoc; group: string | null } {
  const picked = doc.elements.filter((e) => ids.has(e.id) && !isContainer(e));
  if (picked.length < 2) return { doc, group: null };
  const parents = new Set(picked.map((e) => e.parent));
  // already exactly one group: nothing to do
  if (parents.size === 1 && picked[0]!.parent !== undefined && doc.elements.find((e) => e.id === picked[0]!.parent)?.type === 'group') {
    const g = picked[0]!.parent!;
    if (doc.elements.filter((e) => e.parent === g).length === picked.length) return { doc, group: null };
  }
  const id = newId();
  const lastAt = Math.max(...picked.map((e) => doc.elements.indexOf(e)));
  // the new group sits in the frame its members share, if they share one
  const frames = new Set(picked.map((e) => (e.parent !== undefined && doc.elements.find((x) => x.id === e.parent)?.type === 'frame' ? e.parent : undefined)));
  const frame = frames.size === 1 ? [...frames][0] : undefined;
  const box = boundsOfAll(picked)!;
  const marker: BoardElement = { id, type: 'group', x: box.x, y: box.y, w: box.w, h: box.h, rotation: 0, name: 'Group', ...(frame ? { parent: frame } : {}) };
  const elements = doc.elements.map((e) => (ids.has(e.id) && !isContainer(e) ? { ...e, parent: id } : e));
  elements.splice(lastAt + 1, 0, marker);
  return { doc: normalise({ ...doc, elements }), group: id };
}

/** Break up the groups the selected elements belong to. */
export function ungroupElements(doc: BoardDoc, ids: ReadonlySet<string>): { doc: BoardDoc; freed: string[] } {
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const markers = new Set<string>();
  for (const id of ids) {
    const e = byId.get(id);
    if (!e) continue;
    if (e.type === 'group') markers.add(e.id);
    else if (e.parent !== undefined && byId.get(e.parent)?.type === 'group') markers.add(e.parent);
  }
  if (!markers.size) return { doc, freed: [] };
  const freed: string[] = [];
  const elements: BoardElement[] = [];
  for (const e of doc.elements) {
    if (markers.has(e.id)) continue;
    if (e.parent !== undefined && markers.has(e.parent)) {
      const g = byId.get(e.parent)!;
      const { parent: _parent, ...rest } = e;
      elements.push((g.parent === undefined ? rest : { ...rest, parent: g.parent }) as BoardElement);
      freed.push(e.id);
    } else elements.push(e);
  }
  return { doc: normalise({ ...doc, elements }), freed };
}

/** Lock, unlock, hide or show elements. A false value removes the field. */
export function setFlag(doc: BoardDoc, ids: ReadonlySet<string>, key: 'locked' | 'hidden', value: boolean): BoardDoc {
  let changed = false;
  const elements = doc.elements.map((e) => {
    if (!ids.has(e.id) || !!e[key] === value) return e;
    changed = true;
    if (value) return { ...e, [key]: true };
    const { [key]: _gone, ...rest } = e;
    return rest as BoardElement;
  });
  return changed ? { ...doc, elements } : doc;
}

/** Show every hidden element again. */
export const showAll = (doc: BoardDoc): BoardDoc =>
  setFlag(
    doc,
    new Set(doc.elements.filter((e) => e.hidden).map((e) => e.id)),
    'hidden',
    false,
  );

/** Where a dragged row lands in the Layers panel. */
export type LayerDrop = 'above' | 'below' | 'into';

/**
 * Move elements (with what is inside them) in the layers: `above` puts them
 * just in front of the target, next to it, `below` just behind it; `into`
 * puts them inside a frame or group. Returns the same document when the move isn't allowed.
 */
export function moveLayers(doc: BoardDoc, ids: readonly string[], target: string, how: LayerDrop): BoardDoc {
  const byId = new Map(doc.elements.map((e) => [e.id, e]));
  const t = byId.get(target);
  if (!t) return doc;
  const children = childMap(doc);
  // what moves: the elements, and whatever is inside them
  const units = ids.map((i) => byId.get(i)).filter((e): e is BoardElement => !!e);
  const moving = new Set<string>();
  for (const u of units) {
    moving.add(u.id);
    for (const d of descendantIds(doc, u.id, children)) moving.add(d);
  }
  // a unit inside another moving unit travels with it
  const unitIds = new Set(units.map((u) => u.id));
  const tops = units.filter((u) => u.parent === undefined || !unitIds.has(u.parent));
  if (!tops.length || moving.has(target)) return doc;

  const newParent = how === 'into' ? (isContainer(t) ? t.id : undefined) : t.parent;
  if (how === 'into' && newParent === undefined) return doc;
  const parentEl = newParent === undefined ? undefined : byId.get(newParent);
  for (const u of tops) {
    if (u.type === 'frame' && parentEl) return doc;
    if (u.type === 'group' && parentEl?.type === 'group') return doc;
  }

  const rest = doc.elements.filter((e) => !moving.has(e.id));
  const block = doc.elements.filter((e) => moving.has(e.id));
  // in front of the target and everything inside it
  const around = new Set([target, ...descendantIds(doc, target, children)]);
  let at = -1;
  if (how === 'below') {
    // behind the target: just before its first element
    const first = rest.findIndex((e) => around.has(e.id));
    at = first - 1;
    if (first < 0) return doc;
  } else {
    rest.forEach((e, i) => {
      if (around.has(e.id)) at = i;
    });
    if (at < 0) return doc;
  }
  const topIds = new Set(tops.map((u) => u.id));
  const placed = block.map((e) => {
    if (!topIds.has(e.id)) return e;
    if (newParent === undefined) {
      const { parent: _parent, ...r } = e;
      return r as BoardElement;
    }
    return { ...e, parent: newParent };
  });
  const elements = [...rest.slice(0, at + 1), ...placed, ...rest.slice(at + 1)];
  return normalise({ ...doc, elements });
}

/** The centre of an element or group, for deciding which frame it is in. */
export function centreOf(doc: Pick<BoardDoc, 'elements'>, e: BoardElement): { x: number; y: number } {
  const b = e.type === 'group' ? (boundsOfAll(doc.elements.filter((x) => x.parent === e.id)) ?? boundsOf(e)) : boundsOf(e);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** What a layer is called in the panel. */
export function layerName(e: BoardElement, itemName?: string | null): string {
  switch (e.type) {
    case 'frame':
      return e.name || 'Frame';
    case 'group':
      return e.name || 'Group';
    case 'item':
      return itemName || 'Item';
    case 'text': {
      const words = (e.text ?? '').replace(/\s+/g, ' ').trim();
      return words ? (words.length > 40 ? words.slice(0, 40) + '…' : words) : 'Text';
    }
    case 'shape':
      return e.shape === 'ellipse' ? 'Ellipse' : 'Rectangle';
    case 'path':
      return e.highlighter ? 'Highlighter' : 'Drawing';
    case 'arrow':
      return 'Arrow';
    case 'palette':
      return e.name || 'Palette';
  }
}

export interface LayerRow {
  el: BoardElement;
  depth: number;
  /** Frames and groups with something inside. */
  expandable: boolean;
  open: boolean;
}

/**
 * The rows of the Layers panel, front first: every element once, with frames
 * and groups opened or closed. A search keeps the rows whose name matches,
 * and the frames and groups around them.
 */
export function layerRows(doc: BoardDoc, opts: { closed: ReadonlySet<string>; query: string; nameOf: (e: BoardElement) => string }): LayerRow[] {
  const children = new Map<string | undefined, BoardElement[]>();
  const ids = new Set(doc.elements.map((e) => e.id));
  for (const e of doc.elements) {
    const key = e.parent !== undefined && ids.has(e.parent) ? e.parent : undefined;
    (children.get(key) ?? children.set(key, []).get(key)!).push(e);
  }
  const q = opts.query.trim().toLowerCase();
  const matches = (e: BoardElement): boolean => opts.nameOf(e).toLowerCase().includes(q) || (children.get(e.id) ?? []).some(matches);
  const out: LayerRow[] = [];
  const walk = (parent: string | undefined, depth: number) => {
    const list = children.get(parent) ?? [];
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i]!;
      if (q && !matches(e)) continue;
      const kids = children.get(e.id) ?? [];
      const open = q ? true : !opts.closed.has(e.id);
      out.push({ el: e, depth, expandable: isContainer(e) && kids.length > 0, open });
      if (isContainer(e) && open) walk(e.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}
