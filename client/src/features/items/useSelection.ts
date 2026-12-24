import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isTouch } from '@/lib/device';
import { arrowSelect, clickSelect, EMPTY, restore, type Mods, type Remembered, type SelectionState } from './selection';

const SAVED = 'pinako.selection';
const LAST_VIEWED = 'pinako.lastViewed';

function readJson<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Names a list: the page it is on and its full search query. */
export const listKey = (pathname: string, query: string) => `${pathname}|${query}`;

/**
 * Remember the item open on the item page and the list it came from, so the
 * list selects it on the way back.
 */
export function rememberViewed(listKey: string, id: number) {
  try {
    sessionStorage.setItem(LAST_VIEWED, JSON.stringify({ key: listKey, id }));
  } catch {
    // storage off: the list just won't follow the item page
  }
}

/**
 * Selection over an ordered list of items. `key` names the list (page,
 * search, filters and sort): the selection survives a visit to the item
 * page and back, and starts empty for any other list. On touch it always starts
 * empty: there a selection means the list is in selection mode.
 */
export function useSelection(order: number[], key: string) {
  const [start] = useState(() => {
    const viewed = readJson<{ key: string; id: number }>(LAST_VIEWED);
    if (isTouch()) return { state: EMPTY, returned: viewed?.key === key ? viewed.id : null };
    const state = restore(readJson<Remembered>(SAVED), key, viewed);
    return { state, returned: state.anchor };
  });
  const [state, setState] = useState<SelectionState>(start.state);
  // Used up: a later visit to this list keeps its own selection.
  useEffect(() => {
    try {
      sessionStorage.removeItem(LAST_VIEWED);
    } catch {
      // storage off
    }
  }, []);
  const lastKey = useRef(key);

  // Another list (search, filters, sort): start over.
  useEffect(() => {
    if (lastKey.current === key) return;
    lastKey.current = key;
    setState(EMPTY);
  }, [key]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SAVED, JSON.stringify({ key, ...state } satisfies Remembered));
    } catch {
      // storage off: the selection lasts while the list is open
    }
  }, [key, state]);

  const set = useMemo(() => new Set(state.ids), [state.ids]);
  const click = useCallback((id: number, mods: Mods) => setState((s) => clickSelect(s, order, id, mods)), [order]);
  const moveTo = useCallback((id: number, extend: boolean) => setState((s) => arrowSelect(s, id, extend)), []);

  return {
    ids: state.ids,
    anchor: state.anchor,
    /** The item last open from this list: scroll to it once. */
    returned: start.returned,
    set,
    click,
    moveTo,
    replace: (next: number[], additive = false) =>
      setState((s) => {
        const ids = additive ? [...new Set([...s.ids, ...next])] : next;
        return { ids, anchor: next.length ? next[next.length - 1]! : s.anchor };
      }),
    clear: () => setState(EMPTY),
    selectAll: () => setState((s) => ({ ids: order, anchor: s.anchor ?? order[0] ?? null })),
  };
}
