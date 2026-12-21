/** Pure selection rules for item lists: clicks, arrow keys, the remembered selection. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Mods {
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export interface SelectionState {
  ids: number[];
  /** Where Shift ranges start; also the item Enter opens and arrows move from. */
  anchor: number | null;
}

export const EMPTY: SelectionState = { ids: [], anchor: null };

/**
 * A click on a tile: plain selects only it, Ctrl/Cmd toggles it, Shift adds
 * the range from the anchor (the anchor stays put).
 */
export function clickSelect(state: SelectionState, order: number[], id: number, mods: Mods): SelectionState {
  if (mods.shiftKey && state.anchor !== null) {
    const a = order.indexOf(state.anchor);
    const b = order.indexOf(id);
    if (a >= 0 && b >= 0) {
      const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
      const base = mods.ctrlKey || mods.metaKey ? state.ids : [];
      return { ids: [...new Set([...base, ...range])], anchor: state.anchor };
    }
  }
  if (mods.ctrlKey || mods.metaKey || mods.shiftKey) {
    const on = state.ids.includes(id);
    return { ids: on ? state.ids.filter((x) => x !== id) : [...state.ids, id], anchor: id };
  }
  return { ids: [id], anchor: id };
}

export type Direction = 'left' | 'right' | 'up' | 'down';

/**
 * The tile an arrow key moves to from `index`: left/right go through the list
 * order, up/down to the nearest tile in the row above/below (by centre).
 * Returns `index` when there is nowhere to go.
 */
export function neighbour(boxes: Box[], index: number, dir: Direction): number {
  if (dir === 'left') return Math.max(0, index - 1);
  if (dir === 'right') return Math.min(boxes.length - 1, index + 1);
  const from = boxes[index];
  if (!from) return index;
  const cx = from.x + from.w / 2;
  const cy = from.y + from.h / 2;
  let best = index;
  let bestScore = Infinity;
  boxes.forEach((b, i) => {
    if (i === index) return;
    const by = b.y + b.h / 2;
    const below = by > cy + 1 && b.y >= from.y + from.h - 1;
    const above = by < cy - 1 && b.y + b.h <= from.y + 1;
    if (dir === 'down' ? !below : !above) return;
    // the nearest row first, then the closest column in it
    const score = Math.abs(by - cy) * 10000 + Math.abs(b.x + b.w / 2 - cx);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** One arrow step: plain moves the selection, Shift extends it. */
export function arrowSelect(state: SelectionState, target: number, extend: boolean): SelectionState {
  if (!extend) return { ids: [target], anchor: target };
  const ids = state.ids.includes(target) ? state.ids : [...state.ids, target];
  return { ids, anchor: target };
}

/** The selection remembered for a list, and the item last open from it. */
export interface Remembered {
  key: string;
  ids: number[];
  anchor: number | null;
}

/**
 * The selection to start a list with. It is only kept for the same list
 * (same page, search, filters and sort). An item opened from it and left on
 * another item (via prev/next) becomes the selection.
 */
export function restore(saved: Remembered | null, key: string, lastViewed: { key: string; id: number } | null): SelectionState {
  const kept = saved && saved.key === key ? { ids: saved.ids, anchor: saved.anchor } : EMPTY;
  if (lastViewed && lastViewed.key === key && !kept.ids.includes(lastViewed.id)) return { ids: [lastViewed.id], anchor: lastViewed.id };
  return kept;
}
