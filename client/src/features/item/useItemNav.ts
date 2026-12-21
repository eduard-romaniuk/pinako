import { usePrefLayout } from '@/lib/prefs';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { get } from '@/api/client';
import type { MicroItem } from '@/api/types';
import { useItemSearch } from '@/features/items/useItemSearch';

export interface ItemNav {
  prev: number | null;
  next: number | null;
  /** 1-based position and total, when the list is known. */
  position?: number;
  total?: number;
}

const stripSort = (q: string) =>
  q
    .split(/\s+/)
    .filter((t) => t && !t.startsWith('sort:'))
    .join(' ');

/**
 * Previous and next item in the list the user came from. Uses the list the
 * list page already loaded (so it follows its sort) and loads more of it near
 * the end. Opened directly, it falls back to the server's `/around`, which
 * orders by id.
 */
export function useItemNav(id: number, q: string | null): ItemNav {
  // The list page's own query: the List layout loads more fields under its own key.
  const [layout] = usePrefLayout();
  const search = useItemSearch(q ?? '', { enabled: false, details: layout === 'list' });
  const flat = q === null ? [] : search.data?.pages.flatMap((p) => p.results) ?? [];
  const index = flat.findIndex((p) => p.id === id);
  const inList = index >= 0;
  const nearEnd = inList && index >= flat.length - 2 && search.hasNextPage;

  useEffect(() => {
    if (nearEnd && !search.isFetchingNextPage) search.fetchNextPage();
  }, [nearEnd, search]);

  const around = useQuery({
    queryKey: ['around', id, q === null ? '' : stripSort(q)],
    enabled: id > 0 && !inList,
    queryFn: () =>
      get<{ prev: MicroItem | null; next: MicroItem | null }>(`/item/${id}/around`, {
        query: { query: q === null ? '' : stripSort(q), fields: 'id' },
      }),
    staleTime: 60_000,
  });

  if (inList) {
    return {
      prev: flat[index - 1]?.id ?? null,
      next: flat[index + 1]?.id ?? null,
      position: index + 1,
      total: search.data?.pages[0]?.total,
    };
  }
  return { prev: around.data?.prev?.id ?? null, next: around.data?.next?.id ?? null };
}
