import { TYPE_PREFIXES } from '@/features/tags/tagMeta';
import { tagToken } from './query';

/** The search-bar word under the caret, when it can be a tag. */
export interface TagWord {
  start: number;
  end: number;
  /** "-" for an excluded tag, kept when completing. */
  negate: string;
  /** A type prefix as typed, e.g. "artist:", kept when completing. */
  prefix: string;
  /** What to send for suggestions: prefix plus the typed name. */
  q: string;
}

/**
 * Find the word around `caret`. Words that are other filters (ext:png,
 * sort:name), wildcards or empty give null.
 */
export function tagWordAt(value: string, caret: number): TagWord | null {
  let start = caret;
  while (start > 0 && !/\s/.test(value[start - 1]!)) start--;
  let end = caret;
  while (end < value.length && !/\s/.test(value[end]!)) end++;
  let word = value.slice(start, end);
  const negate = word.startsWith('-') ? '-' : '';
  word = word.slice(negate.length);
  let prefix = '';
  const colon = word.search(/(?<!\\):/);
  if (colon >= 0) {
    if (!TYPE_PREFIXES[word.slice(0, colon).toLowerCase()]) return null;
    prefix = word.slice(0, colon + 1);
    word = word.slice(colon + 1);
  }
  if (word.includes('*')) return null;
  const name = word.replace(/\\(.)/g, '$1');
  if (!name) return null;
  return { start, end, negate, prefix, q: prefix + name };
}

/** The filter token for picking `name` in place of the word; the type prefix only narrowed the suggestions. */
export const pickedTagToken = (word: TagWord, name: string) => word.negate + tagToken(name);

/** Take the word out of the box, leaving one space between its neighbours; returns the new value and caret. */
export function removeTagWord(value: string, word: TagWord): { value: string; caret: number } {
  const before = value.slice(0, word.start);
  let after = value.slice(word.end);
  if (!before.trim()) after = after.trimStart();
  else if (/\s$/.test(before) && /^\s/.test(after)) after = after.slice(1);
  const head = before.trim() ? before : '';
  return { value: head + after, caret: head.length };
}
