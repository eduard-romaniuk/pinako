/**
 * A key a shortcut is bound to, written as its modifiers and the physical
 * key's `KeyboardEvent.code`: `KeyG`, `Shift+KeyR`, `Ctrl+Shift+BracketRight`.
 * Matching the physical key keeps shortcuts working whatever keyboard layout
 * is switched on. `Ctrl` also means Cmd on a Mac.
 */

export interface Binding {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  code: string;
}

export type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { code?: string };

const MODIFIER_CODES = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Fn',
  'FnLock',
  'ContextMenu',
]);
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'CapsLock', 'NumLock', 'Fn']);

export function parseBinding(s: string): Binding | null {
  const parts = s.split('+');
  const code = parts.pop();
  if (!code) return null;
  const b: Binding = { ctrl: false, alt: false, shift: false, code };
  for (const p of parts) {
    if (p === 'Ctrl') b.ctrl = true;
    else if (p === 'Alt') b.alt = true;
    else if (p === 'Shift') b.shift = true;
    else return null;
  }
  return b;
}

export const bindingString = (b: Binding) => [b.ctrl && 'Ctrl', b.alt && 'Alt', b.shift && 'Shift', b.code].filter(Boolean).join('+');

/** Codes for events that carry none (some virtual keyboards, tests): from the typed character. */
const PUNCTUATION: Record<string, string> = {
  '/': 'Slash',
  '?': 'Slash',
  '[': 'BracketLeft',
  '{': 'BracketLeft',
  ']': 'BracketRight',
  '}': 'BracketRight',
  '\\': 'Backslash',
  ';': 'Semicolon',
  "'": 'Quote',
  ',': 'Comma',
  '.': 'Period',
  '`': 'Backquote',
  '-': 'Minus',
  '=': 'Equal',
  ' ': 'Space',
  '!': 'Digit1',
  '@': 'Digit2',
};
function codeFromKey(key: string): string {
  if (/^[a-z]$/i.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return PUNCTUATION[key] ?? key;
}

/** The physical key of an event; the number pad's digits count as the row of digits. */
export function eventCode(e: { key: string; code?: string }): string {
  const code = e.code || codeFromKey(e.key);
  const pad = /^Numpad([0-9])$/.exec(code);
  return pad ? `Digit${pad[1]}` : code;
}

export const isModifierOnly = (e: { key: string; code?: string }) => MODIFIER_KEYS.has(e.key) || MODIFIER_CODES.has(e.code ?? '');

/** The binding a key press makes, or null for a modifier on its own. */
export function bindingFromEvent(e: KeyLike): Binding | null {
  if (isModifierOnly(e)) return null;
  return { ctrl: e.ctrlKey || e.metaKey, alt: e.altKey, shift: e.shiftKey, code: eventCode(e) };
}

export function matchesBinding(e: KeyLike, b: Binding | null): boolean {
  if (!b) return false;
  return eventCode(e) === b.code && (e.ctrlKey || e.metaKey) === b.ctrl && e.altKey === b.alt && e.shiftKey === b.shift;
}

/* ---------- names ---------- */

const NAMES: Record<string, string> = {
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  IntlBackslash: '\\',
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  Escape: 'Esc',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  NumpadEnter: 'Num Enter',
  Pause: 'Pause',
  PrintScreen: 'PrtSc',
};

/** What this keyboard's layout prints on a key, where the browser tells (Chrome, Edge). */
let layout: Map<string, string> | null = null;
const layoutListeners = new Set<() => void>();
let layoutVersion = 0;

export function loadKeyboardLayout() {
  const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
  if (!kb?.getLayoutMap) return;
  kb.getLayoutMap()
    .then((m) => {
      layout = new Map(m);
      layoutVersion++;
      layoutListeners.forEach((l) => l());
    })
    .catch(() => {});
}
export const subscribeKeyboardLayout = (l: () => void) => {
  layoutListeners.add(l);
  return () => {
    layoutListeners.delete(l);
  };
};
export const keyboardLayoutVersion = () => layoutVersion;
/** For tests. */
export const setKeyboardLayout = (m: Map<string, string> | null) => {
  layout = m;
  layoutVersion++;
};

export function keyName(code: string): string {
  const printed = layout?.get(code);
  if (printed && printed.trim() && /^(Key|Digit)|^(Slash|Backslash|Bracket|Semicolon|Quote|Comma|Period|Backquote|Minus|Equal|IntlBackslash)/.test(code))
    return printed.toUpperCase();
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return NAMES[code] ?? code;
}

/** The keys to show for a binding, e.g. ['Ctrl', 'Shift', 'G']. */
export const bindingKeys = (b: Binding): string[] => [b.ctrl && 'Ctrl', b.alt && 'Alt', b.shift && 'Shift', keyName(b.code)].filter((x): x is string => !!x);

export const formatBinding = (b: Binding) => bindingKeys(b).join(' + ');

/* ---------- keys that can't be picked ---------- */

/**
 * Keys the app keeps for itself (every page relies on them: moving, opening,
 * closing, deleting, the usual Ctrl keys and the zoom keys), and keys the
 * browser never hands to a page.
 */
const KEPT = new Set(['Escape', 'Enter', 'NumpadEnter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Delete', 'Backspace']);
const KEPT_CTRL = new Set(['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY', 'KeyS', 'Equal', 'Minus', 'Digit0', 'Digit1', 'NumpadAdd', 'NumpadSubtract']);
const BROWSER_ONLY = new Set(['Ctrl+KeyW', 'Ctrl+KeyT', 'Ctrl+KeyN', 'Ctrl+Tab', 'Ctrl+Shift+Tab', 'Ctrl+Shift+KeyT', 'Ctrl+Shift+KeyN', 'Ctrl+Shift+KeyW', 'Alt+F4', 'Ctrl+F4']);

/** Browser keys a shortcut takes over: allowed, after a warning. */
const BROWSER_KEYS: Record<string, string> = {
  F5: 'Reload',
  'Ctrl+KeyR': 'Reload',
  'Ctrl+Shift+KeyR': 'Reload',
  'Ctrl+KeyF': 'Find',
  'Ctrl+KeyL': 'the address bar',
  'Ctrl+KeyP': 'Print',
  'Ctrl+KeyH': 'History',
  'Ctrl+KeyD': 'Bookmark',
  'Ctrl+KeyJ': 'Downloads',
  'Ctrl+KeyU': 'View source',
  'Ctrl+Shift+KeyI': 'Developer tools',
  F11: 'Full screen',
  F12: 'Developer tools',
};

/** Why a key can't be used, or null when it can. */
export function refusal(b: Binding): string | null {
  const s = bindingString(b);
  if (BROWSER_ONLY.has(s)) return 'The browser keeps this key for itself.';
  if (KEPT.has(b.code)) return `${keyName(b.code)} keeps its usual job on every page.`;
  if (b.ctrl && !b.alt && KEPT_CTRL.has(b.code)) return `${formatBinding({ ...b, shift: false })} keeps its usual job.`;
  if (b.code === 'Space' && (b.ctrl || b.alt)) return 'Pick Space on its own or another key.';
  return null;
}

/** The browser action a key replaces, if any. */
export const browserKey = (b: Binding): string | null => BROWSER_KEYS[bindingString(b)] ?? null;
