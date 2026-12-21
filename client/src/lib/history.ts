/** Undo and redo over whole snapshots; the documents are immutable. */
export interface History<T> {
  present: T;
  past: T[];
  future: T[];
  /** What the last change was, so a run of the same change (a slider) is one undo step. */
  last?: string;
}

export const HISTORY_LIMIT = 100;

export const start = <T>(present: T): History<T> => ({ present, past: [], future: [] });

/**
 * A new state you can undo back from. Changes with the same `key` one after
 * another (dragging a slider) make a single undo step.
 */
export function commit<T>(h: History<T>, next: T, key?: string): History<T> {
  if (next === h.present) return h;
  if (key && h.last === key) return { ...h, present: next, future: [] };
  return { present: next, past: [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present], future: [], last: key };
}

/** A new state that isn't a step of its own (e.g. a view change). */
export function replace<T>(h: History<T>, next: T): History<T> {
  return next === h.present ? h : { ...h, present: next };
}

export function undo<T>(h: History<T>): History<T> {
  const previous = h.past[h.past.length - 1];
  if (previous === undefined) return h;
  return { present: previous, past: h.past.slice(0, -1), future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  const next = h.future[0];
  if (next === undefined) return h;
  return { present: next, past: [...h.past, h.present], future: h.future.slice(1) };
}

export const canUndo = <T>(h: History<T>) => h.past.length > 0;
export const canRedo = <T>(h: History<T>) => h.future.length > 0;
