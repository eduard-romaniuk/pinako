import type { TagType } from '@/api/types';

/** The types in the order of the dropdown in front of the tag field. */
export const NEW_TAG_TYPES: TagType[] = ['artist', 'character', 'series', 'general', 'meta'];

/** The typed text as a tag name, exactly as typed, or null when a tag with that name or alias is already known. */
export function newTagName(text: string, known: { names: string[] }[]): string | null {
  const name = text.trim();
  if (!name) return null;
  const low = name.toLowerCase();
  return known.some((t) => t.names.some((n) => n.toLowerCase() === low)) ? null : name;
}

/**
 * What to create before adding a tag that isn't known to exist. Null for a
 * General tag without a category: the server makes those when the item is
 * saved.
 */
export function newTagBody(name: string, type: TagType, category?: string): { names: string[]; type: TagType; category?: string } | null {
  if (type === 'general') return category ? { names: [name], type, category } : null;
  return { names: [name], type };
}
