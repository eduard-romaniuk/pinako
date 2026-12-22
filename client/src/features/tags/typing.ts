import { TYPE_PREFIXES } from './tagMeta';

/**
 * Text typed in a tag field, with a space becoming an underscore. Spaces at
 * the start or, unless `literal`, after an "artist:" style prefix are dropped,
 * and a space after an underscore doesn't add a second one.
 */
export function spacesToUnderscores(text: string, literal = false): string {
  let raw = text.replace(/^\s+/, '');
  const colon = literal ? -1 : raw.indexOf(':');
  let prefix = '';
  if (colon > 0 && TYPE_PREFIXES[raw.slice(0, colon).toLowerCase()]) {
    prefix = raw.slice(0, colon + 1);
    raw = raw.slice(colon + 1).replace(/^\s+/, '');
  }
  return prefix + raw.replace(/_?\s+/g, '_');
}

/** The name in the typed text, without the underscore a space after the last word left. */
export const typedName = (text: string, literal = false) => spacesToUnderscores(text.trimEnd(), literal).replace(/(?<=[^_:])_+$/, '');

/** Several names in one text: commas and lines separate them, spaces are part of a name. */
export const splitNames = (text: string, literal = false) =>
  text
    .split(/[,\t\r\n]+/)
    .map((n) => typedName(n, literal))
    .filter(Boolean);

/** The new value of a tag field after an edit. Keeps the caret where it was. */
export function typedValue(el: HTMLInputElement, composing: boolean, literal = false): string {
  const next = spacesToUnderscores(el.value, literal);
  // An input method is still writing: changing the text would break it off.
  if (composing || next === el.value) return el.value;
  const caret = spacesToUnderscores(el.value.slice(0, el.selectionStart ?? el.value.length), literal).length;
  el.value = next;
  el.setSelectionRange(caret, caret);
  return next;
}
