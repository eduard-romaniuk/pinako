import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { bindingOf, matches } from './bindings';
import { eventCode } from './keys';

/**
 * F1 (or the key the user picked) shows the keys for the current page. Held longer than PEEK_MS it shows
 * only while the key is down; a quick tap keeps it open until Esc, F1, a
 * click outside or any other key.
 */
export const PEEK_MS = 300;

export type CheatsheetState = 'closed' | 'held' | 'pinned';

let state: CheatsheetState = 'closed';
let downAt = 0;
let hosts = 0;
const listeners = new Set<() => void>();

function set(s: CheatsheetState) {
  if (s === state) return;
  state = s;
  listeners.forEach((l) => l());
}

export const cheatsheetState = () => state;
export const closeCheatsheet = () => set('closed');

export function useCheatsheet(): CheatsheetState {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, cheatsheetState);
}

/** The card counts as shown only while a component draws it (signed in, inside the app). */
export function registerCheatsheetHost(): () => void {
  hosts++;
  return () => {
    hosts--;
    if (!hosts) set('closed');
  };
}

const isF1 = (e: KeyboardEvent) => matches(e, 'anywhere.keys');

/** keydown, first in line: returns true when the event was the cheatsheet's. */
export function cheatsheetKeyDown(e: KeyboardEvent, now: number): boolean {
  if (isF1(e)) {
    // the browser's own help never opens
    e.preventDefault();
    if (!hosts || e.repeat) return true;
    if (state === 'pinned') set('closed');
    else if (state === 'closed') {
      downAt = now;
      set('held');
    }
    return true;
  }
  // the browser's help never opens, whatever key shows the card
  if (e.key === 'F1') e.preventDefault();
  if (state === 'closed') return false;
  if (e.key === 'Escape') {
    e.preventDefault();
    set('closed');
    return true;
  }
  // Any other key closes a pinned card and still does its own thing. The card
  // leaves the page at once, so the page doesn't take it for an open dialog.
  if (state === 'pinned' && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) flushSync(() => set('closed'));
  return false;
}

export function cheatsheetKeyUp(e: KeyboardEvent, now: number) {
  if (state !== 'held' || eventCode(e) !== bindingOf('anywhere.keys')?.code) return;
  set(now - downAt < PEEK_MS ? 'pinned' : 'closed');
}

/** Letting go elsewhere (the window lost focus) ends a peek. */
export function cheatsheetBlur() {
  if (state === 'held') set('closed');
}

let installed = false;
/**
 * Listen before anything else does, so F1 and Esc on the card never reach
 * the page underneath (an item page's Esc goes back to the list).
 */
export function installCheatsheetKeys() {
  if (installed) return;
  installed = true;
  window.addEventListener(
    'keydown',
    (e) => {
      if (cheatsheetKeyDown(e, performance.now())) e.stopImmediatePropagation();
    },
    true,
  );
  window.addEventListener('keyup', (e) => cheatsheetKeyUp(e, performance.now()), true);
  window.addEventListener('blur', cheatsheetBlur);
}

/** For tests. */
export function resetCheatsheet() {
  state = 'closed';
  downAt = 0;
  hosts = 0;
}
