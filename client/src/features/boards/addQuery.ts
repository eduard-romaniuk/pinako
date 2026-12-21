import { mergeTokens, parseInput } from '@/features/search/query';
import { textToken } from '@/features/search/text';

/**
 * The Add items panel's search field: typed syntax is read as filters
 * (`artist:x`, `-cat`, `sort:name`), bare words are plain text (names,
 * descriptions, notes).
 */
export function readField(text: string, categories?: string[]) {
  const parsed = parseInput(text, categories, { plainText: true });
  return { tokens: parsed.sort ? [...parsed.tokens, parsed.sort] : parsed.tokens, words: parsed.text };
}

/** The query for the panel: the folder, the chips and what is in the field. */
export function addItemsQuery(folder: number | null, chips: readonly string[], text: string, categories?: string[]): string {
  const field = readField(text, categories);
  return [folder ? `folder:${folder}` : '', ...mergeTokens([...chips], field.tokens), ...field.words.map(textToken)].filter(Boolean).join(' ');
}

/** Enter: typed syntax leaves the field as chips, plain text stays. */
export function commitField(chips: readonly string[], text: string, categories?: string[]): { chips: string[]; text: string } {
  const field = readField(text, categories);
  return { chips: mergeTokens([...chips], field.tokens), text: field.words.join(' ') };
}
