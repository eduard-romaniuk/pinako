/** Parts a download file name can hold (server: items.DOWNLOAD_NAME_FIELDS). */
export const NAME_PARTS = ['artist', 'character', 'series', 'meta', 'id'] as const;
export const DEFAULT_NAME_FORMAT = '{artist}_{character}_{id}';

/** What's wrong with a download name format, as the server would say it; null when fine. */
export function nameFormatProblem(format: string): string | null {
  const problems: string[] = [];
  const literal: string[] = [];
  let i = 0;
  while (i < format.length) {
    const ch = format.charAt(i);
    if (ch === '{' && format[i + 1] === '{') {
      literal.push('{');
      i += 2;
    } else if (ch === '}' && format[i + 1] === '}') {
      literal.push('}');
      i += 2;
    } else if (ch === '{') {
      const end = format.indexOf('}', i);
      if (end < 0) return 'Braces must come in pairs, like {artist}.';
      const field = format.slice(i + 1, end);
      if (!(NAME_PARTS as readonly string[]).includes(field)) problems.push(`{${field}} isn't a known part.`);
      i = end + 1;
    } else if (ch === '}') {
      return 'Braces must come in pairs, like {artist}.';
    } else {
      literal.push(ch);
      i++;
    }
  }
  const bad = [...new Set(literal.filter((c) => '/\\:*?"<>|'.includes(c)))].sort();
  if (bad.length) problems.push(`${bad.join(' ')} can't be in a file name.`);
  return problems.length ? problems.join(' ') : null;
}

/** Put `{part}` into the text at the cursor; returns the new text and cursor. */
export function insertPart(text: string, start: number, end: number, part: string): { text: string; cursor: number } {
  const token = `{${part}}`;
  return { text: text.slice(0, start) + token + text.slice(end), cursor: start + token.length };
}

/** A skip list entry as the server keeps it: lower case, trimmed, spaces as _. */
export const cleanSkipTag = (tag: string) => tag.trim().toLowerCase().replace(/\s+/g, '_');

/** Add tags to a skip list, dropping empty ones and duplicates. */
export function addSkipTags(list: string[], input: string): string[] {
  const out = [...list];
  for (const raw of input.split(',')) {
    const t = cleanSkipTag(raw);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}
