import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import type { Paged, Tag, TagType } from '@/api/types';
import { fuzzyMatch } from '@/lib/fuzzy';
import { TYPE_PREFIXES } from './tagMeta';

/** A tag from /tag-suggestions with the name or alias that matched. */
export type Suggested<T> = T & { matchedName: string };

/** Split an "artist:" style prefix off (unless `literal`) and normalise like the server does. */
export function parseTagNeedle(text: string, literal = false): { type?: TagType; needle: string } {
  let raw = text.trim();
  let type: TagType | undefined;
  const colon = raw.indexOf(':');
  if (colon > 0 && !literal) {
    type = TYPE_PREFIXES[raw.slice(0, colon).toLowerCase()];
    if (type) raw = raw.slice(colon + 1);
  }
  return { type, needle: raw.trim().toLowerCase().split(/\s+/).filter(Boolean).join('_') };
}

export function fetchTagSuggestions<T extends Partial<Tag>>(
  q: string,
  opts: { type?: TagType; offset?: number; limit?: number; fields: string; literal?: boolean },
) {
  return get<Paged<Suggested<T>>>('/tag-suggestions/', {
    query: { q, type: opts.type ?? '', literal: opts.literal ? 1 : undefined, offset: opts.offset ?? 0, limit: opts.limit ?? 100, fields: opts.fields },
  });
}

/** A short ranked list for autocomplete menus. */
export function useTagSuggestions<T extends Partial<Tag>>(q: string, opts: { type?: TagType; limit?: number; fields: string; enabled?: boolean; literal?: boolean }) {
  return useQuery({
    queryKey: ['tagSuggest', q, opts.type ?? '', opts.limit ?? 8, opts.fields, !!opts.literal],
    enabled: (opts.enabled ?? true) && parseTagNeedle(q, opts.literal).needle.length > 0,
    queryFn: () => fetchTagSuggestions<T>(q, { type: opts.type, limit: opts.limit ?? 8, fields: opts.fields, literal: opts.literal }).then((r) => r.results),
    // Keep the last list while the next one loads, so the menu doesn't flicker.
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

/** The whole ranked list, paged, for find boxes. */
export function useInfiniteTagSuggestions<T extends Partial<Tag>>(q: string, opts: { type?: TagType; pageSize?: number; fields: string; enabled?: boolean }) {
  const pageSize = opts.pageSize ?? 100;
  return useInfiniteQuery({
    queryKey: ['tagSuggest', 'list', q, opts.type ?? '', pageSize, opts.fields],
    enabled: opts.enabled ?? true,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchTagSuggestions<T>(q, { type: opts.type, offset: pageParam, limit: pageSize, fields: opts.fields }),
    getNextPageParam: (last) => (last.offset + last.results.length < last.total ? last.offset + last.results.length : undefined),
    staleTime: 30_000,
  });
}

/** Highlight positions of the typed text in a name, if any. */
export function matchPositions(q: string, name: string, literal = false): number[] {
  const { needle } = parseTagNeedle(q, literal);
  return fuzzyMatch(needle, name)?.positions ?? [];
}
