import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { del, get, post, put, seg } from '@/api/client';
import type { Paged, Tag, TagCategory, TagType } from '@/api/types';
import { TAG_TYPES } from '@/api/types';

export const tagKey = (name: string) => ['tag', name.toLowerCase()] as const;

export function useTag(name: string | null) {
  return useQuery({
    queryKey: tagKey(name ?? ''),
    queryFn: () => get<Tag>(`/tag/${seg(name!)}`),
    enabled: !!name,
  });
}

/** How many tags there are of each type (and in all). */
export function useTagTypeCounts() {
  const all: (TagType | 'all')[] = ['all', ...TAG_TYPES];
  const results = useQueries({
    queries: all.map((t) => ({
      queryKey: ['tagCount', t],
      queryFn: () =>
        get<Paged<unknown>>('/tags/', { query: { query: t === 'all' ? '' : `type:${t}`, limit: 1, fields: 'names' } }).then((r) => r.total),
      staleTime: 60_000,
    })),
  });
  return Object.fromEntries(all.map((t, i) => [t, results[i]?.data])) as Record<TagType | 'all', number | undefined>;
}

export interface TagChanges {
  names?: string[];
  type?: TagType;
  category?: string;
  description?: string | null;
  links?: string[];
  implications?: string[];
  suggestions?: string[];
}

export function useTagActions() {
  const qc = useQueryClient();
  const refresh = () => {
    for (const key of ['tag', 'tags', 'tagCount', 'tagCategories', 'item', 'tagSuggest', 'tagList']) qc.invalidateQueries({ queryKey: [key] });
  };
  return {
    create: async (changes: TagChanges & { names: string[] }) => {
      const t = await post<Tag>('/tags', { body: changes });
      refresh();
      return t;
    },
    update: async (tag: Tag, changes: TagChanges) => {
      const t = await put<Tag>(`/tag/${seg(tag.names[0]!)}`, { body: { version: tag.version, ...changes } });
      refresh();
      return t;
    },
    remove: async (tag: Tag) => {
      await del(`/tag/${seg(tag.names[0]!)}`, { body: { version: tag.version } });
      refresh();
    },
    merge: async (tag: Tag, into: string) => {
      const target = await get<Tag>(`/tag/${seg(into)}`, { query: { fields: 'version,names' } });
      const t = await post<Tag>('/tag-merge/', {
        body: { remove: tag.names[0], removeVersion: tag.version, mergeTo: target.names[0], mergeToVersion: target.version },
      });
      refresh();
      return t;
    },
  };
}

export function useCategoryActions() {
  const qc = useQueryClient();
  const refresh = () => {
    for (const key of ['tagCategories', 'tags', 'tag', 'item']) qc.invalidateQueries({ queryKey: [key] });
  };
  return {
    create: (name: string, order: number) =>
      post<TagCategory>('/tag-categories', { body: { name, color: '#82b1ff', order } }).then(refresh),
    update: (c: TagCategory, changes: Partial<Pick<TagCategory, 'name' | 'order'>>) =>
      put<TagCategory>(`/tag-category/${seg(c.name)}`, { body: { version: c.version, ...changes } }).then(refresh),
    remove: (c: TagCategory) => del(`/tag-category/${seg(c.name)}`, { body: { version: c.version } }).then(refresh),
    setDefault: (c: TagCategory) => put(`/tag-category/${seg(c.name)}/default`, { body: {} }).then(refresh),
  };
}
