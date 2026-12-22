import type { Tag } from '@/api/types';

export type Relations = Pick<Tag, 'implications' | 'suggestions'>;

/** How far implications of implications are followed. */
const MAX_DEPTH = 5;

/**
 * What the tags imply, directly or through others, and what they suggest
 * themselves. `lookup` fails for a new tag, which has neither.
 */
export async function relatedTags(names: string[], lookup: (name: string) => Promise<Relations>) {
  const seen = new Set(names.map((n) => n.toLowerCase()));
  const implied: string[] = [];
  const suggested = new Map<string, string>();
  let level = names;
  for (let depth = 0; level.length && depth < MAX_DEPTH; depth++) {
    const found = await Promise.all(level.map((n) => lookup(n).catch(() => null)));
    level = [];
    for (const tag of found) {
      if (!tag) continue;
      if (depth === 0) for (const t of tag.suggestions) suggested.set(t.names[0]!.toLowerCase(), t.names[0]!);
      for (const t of tag.implications) {
        const name = t.names[0]!;
        if (seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        implied.push(name);
        level.push(name);
      }
    }
  }
  return { implied, suggested: [...suggested.values()].filter((n) => !seen.has(n.toLowerCase())) };
}
