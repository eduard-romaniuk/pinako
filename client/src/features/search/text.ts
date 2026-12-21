/**
 * Plain text search: words typed in the search bar find items by name
 * (allowing typos), description and note text. Each word is sent as its
 * own `text:` token, so every word must match.
 */

export const isTextToken = (t: string) => /^text:/i.test(t);

/** The words typed in the main search bar: all plain text, syntax included (`-cat`, `artist:x`). */
export const boxWords = (value: string) => value.split(/\s+/).filter(Boolean);

/** A `text:` token for one word. */
export const textToken = (word: string) => 'text:' + word.replace(/\\/g, '\\\\');

/** The words of the included `text:` tokens. */
export function textWords(tokens: readonly string[]): string[] {
  return tokens.filter(isTextToken).flatMap((t) => t.slice(5).replace(/\\(.)/g, '$1').split(/\s+/).filter(Boolean));
}

/** The tokens other than the included `text:` ones (excluded ones stay filters). */
export const filterTokens = (tokens: readonly string[]) => tokens.filter((t) => !isTextToken(t));

/** `tokens` with their text replaced by `words`; text goes last. */
export function withText(tokens: readonly string[], words: readonly string[]): string[] {
  return [...filterTokens(tokens), ...words.map(textToken)];
}

export const sameWords = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((w, i) => w.toLowerCase() === b[i]!.toLowerCase());
