import { typedName } from './typing';

/** Tag names compare without case, as on the server. */
export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The name as typed, tidied up unless it is still the saved one. */
export const draftName = (text: string, old: string | null) => (text.trim() === old ? old : typedName(text, true));

/**
 * The names to save: the name first, then the aliases. `old` is the saved
 * name (null for a new tag): typing one of the aliases as the name swaps the
 * two, and `keepOld` keeps it as an alias after a rename.
 */
export function draftNames(draft: { name: string; aliases: string[]; keepOld: boolean }, old: string | null): string[] {
  const name = draftName(draft.name, old);
  if (!name) return [];
  let aliases = [...draft.aliases];
  if (old !== null && !sameName(name, old)) {
    if (aliases.some((a) => sameName(a, name))) aliases = aliases.map((a) => (sameName(a, name) ? old : a));
    else if (draft.keepOld) aliases.push(old);
  }
  aliases = aliases.filter((a, i) => !sameName(a, name) && aliases.findIndex((b) => sameName(a, b)) === i);
  return [name, ...aliases];
}
