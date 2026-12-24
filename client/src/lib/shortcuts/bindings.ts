import { useSyncExternalStore } from 'react';
import { readAccountPref, subscribeAccountPrefs, writeAccountPref } from '@/lib/accountPrefs';
import { isTouch } from '@/lib/device';
import { EDITABLE, overlaps, shortcutById, type ShortcutAction, type ShortcutContext } from './actions';
import {
  browserKey,
  bindingKeys,
  bindingString,
  keyboardLayoutVersion,
  matchesBinding,
  parseBinding,
  refusal,
  subscribeKeyboardLayout,
  type Binding,
  type KeyLike,
} from './keys';

/**
 * The user's keys. The account preference `shortcuts` holds only the actions
 * the user changed: `{ "item.grayscale": "Shift+KeyG", "item.notes": null }`,
 * null meaning no key. Everything else keeps its default.
 *
 * When a default would land on a key the user gave to another action that
 * works at the same time, the user's choice wins and the default action is
 * left without a key.
 */
export const SHORTCUTS_PREF = 'shortcuts';

export type Overrides = Record<string, string | null>;

/** Keys a context keeps for something that isn't editable. */
const RESERVED: Partial<Record<ShortcutContext, string[]>> = {
  board: ['Space'],
  practice: ['Space'],
  annotate: ['Space'],
};

export function validOverrides(v: unknown): Overrides {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Overrides = {};
  for (const [id, key] of Object.entries(v as Record<string, unknown>)) {
    if (!shortcutById.get(id)?.bind) continue;
    if (key === null) out[id] = null;
    else if (typeof key === 'string' && parseBinding(key)) out[id] = bindingString(parseBinding(key)!);
  }
  return out;
}

/** Each editable action's key (null: none), with the user's changes applied. */
export function resolve(overrides: Overrides): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const a of EDITABLE) if (a.id in overrides) out.set(a.id, overrides[a.id] ?? null);
  for (const a of EDITABLE) {
    if (a.id in overrides) continue;
    const taken = EDITABLE.some((o) => o.id !== a.id && o.id in overrides && overrides[o.id] === a.bind && overlaps(o.context, a.context));
    out.set(a.id, taken ? null : a.bind!);
  }
  return out;
}

let cachedFrom: unknown = Symbol('none');
let cached = resolve({});
function current(): Map<string, string | null> {
  const raw = readAccountPref(SHORTCUTS_PREF);
  if (raw !== cachedFrom) {
    cachedFrom = raw;
    cached = resolve(validOverrides(raw));
  }
  return cached;
}

export const overrides = (): Overrides => validOverrides(readAccountPref(SHORTCUTS_PREF));

/** The key of an editable action right now, or null. */
export function bindingOf(id: string): Binding | null {
  const s = current().get(id);
  return s ? parseBinding(s) : null;
}

/** While Settings records a new key, no shortcut fires. */
let recording = false;
export const setRecordingKeys = (on: boolean) => {
  recording = on;
};

/** Whether a key press is `id`'s key. */
export const matches = (e: KeyLike, id: string) => !recording && matchesBinding(e, bindingOf(id));

/** The keys to show for an action: its editable key (if set), a linked action's key, then its fixed ways. */
export function shownKeys(a: ShortcutAction): string[][] {
  const out: string[][] = [];
  for (const id of [a.bind ? a.id : null, a.linked ?? null]) {
    const bd = id ? bindingOf(id) : null;
    if (bd) out.push(bindingKeys(bd));
  }
  return [...out, ...a.keys];
}

/** The key's label for a hint, e.g. "Shift + R", or '' without a key and on touch screens, which don't mention keys. */
export function keyHint(id: string): string {
  if (isTouch()) return '';
  const bd = bindingOf(id);
  return bd ? bindingKeys(bd).join(' + ') : '';
}

let version = 0;
let lastRaw: unknown = Symbol('none');
const subscribe = (l: () => void) => {
  const a = subscribeAccountPrefs(l);
  const b = subscribeKeyboardLayout(l);
  return () => {
    a();
    b();
  };
};
const snapshot = () => {
  const raw = readAccountPref(SHORTCUTS_PREF);
  if (raw !== lastRaw) {
    lastRaw = raw;
    version++;
  }
  return `${version}:${keyboardLayoutVersion()}`;
};

/** Re-render when the user's keys (or the keyboard's names for them) change. */
export function useShortcutKeys() {
  useSyncExternalStore(subscribe, snapshot);
}

/** `keyHint(id)` that follows changes. */
export function useKeyHint(id: string): string {
  useShortcutKeys();
  return keyHint(id);
}

/** The key as a menu shows it ("Ctrl Shift ]"), or undefined without a key. */
export function menuKey(id: string): string | undefined {
  if (isTouch()) return undefined;
  const bd = bindingOf(id);
  return bd ? bindingKeys(bd).join(' ') : undefined;
}

/** Tooltip text with the action's key in brackets: "Grayscale (G)". */
export function withKey(label: string, id: string): string {
  const k = keyHint(id);
  return k ? `${label} (${k})` : label;
}

/* ---------- changing keys ---------- */

/** Actions that already use `key` where `id` works (the fixed keys of the context count too). */
export function clashes(id: string, key: Binding): { actions: string[]; reserved: boolean } {
  const a = shortcutById.get(id)!;
  const s = bindingString(key);
  const map = current();
  const actions = EDITABLE.filter((o) => o.id !== id && map.get(o.id) === s && overlaps(o.context, a.context)).map((o) => o.id);
  const reserved = Object.entries(RESERVED).some(([c, keys]) => overlaps(c as ShortcutContext, a.context) && keys!.includes(s));
  return { actions, reserved };
}

export type KeyCheck =
  | { refused: string }
  | { refused?: undefined; same: boolean; takes: string[]; browser: string | null };

/** What picking `key` for `id` would mean: refused, or which actions lose it and which browser key it replaces. */
export function checkKey(id: string, key: Binding): KeyCheck {
  const why = refusal(key);
  if (why) return { refused: why };
  const { actions, reserved } = clashes(id, key);
  if (reserved) return { refused: `${bindingKeys(key).join(' + ')} has a fixed job here.` };
  return { same: bindingOf(id) !== null && bindingString(bindingOf(id)!) === bindingString(key), takes: actions, browser: browserKey(key) };
}

function save(next: Overrides) {
  // keep only real changes
  const out: Overrides = {};
  for (const [id, key] of Object.entries(next)) if (shortcutById.get(id)?.bind !== key) out[id] = key;
  writeAccountPref(SHORTCUTS_PREF, Object.keys(out).length ? out : null);
}

/** Give `id` this key; actions that used it where `id` works lose theirs. */
export function setShortcut(id: string, key: Binding | null) {
  const next = { ...overrides() };
  if (key) for (const other of clashes(id, key).actions) next[other] = null;
  next[id] = key ? bindingString(key) : null;
  save(next);
}

export function resetShortcut(id: string) {
  const next = { ...overrides() };
  delete next[id];
  save(next);
}

export const resetAllShortcuts = () => save({});

/** Whether the user changed this action's key (or its default was pushed off). */
export const isChanged = (id: string) => current().get(id) !== shortcutById.get(id)?.bind;
