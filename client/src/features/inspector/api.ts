import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { MicroFolder, ItemTag } from '@/api/types';
import { post } from '@/api/client';

export interface ItemsSummary {
  query: string;
  count: number;
  totalSize: number;
}

/** Count and total size of a search. Refreshes with the library (the 'count' key). */
export function useItemsSummary(query: string, enabled = true) {
  return useQuery({
    queryKey: ['count', 'summary', query],
    queryFn: () => post<ItemsSummary>('/items/summary', { body: { query } }),
    enabled,
    staleTime: 30_000,
  });
}

export interface SelectionSummary {
  items: number[];
  count: number;
  totalSize: number;
  /** File type -> how many, most common first. */
  types: Record<string, number>;
  animated: number;
  inbox: number;
  trashed: number;
  firstTime: string | null;
  lastTime: string | null;
  tags: (Pick<ItemTag, 'names' | 'type' | 'category' | 'usages'> & { count: number; unconfirmed: number })[];
  folders: (MicroFolder & { count: number })[];
}

/** What the selected items have in common. Refreshes with the library; keeps the last answer while the selection changes. */
export function useSelectionSummary(ids: number[]) {
  const sorted = [...ids].sort((a, b) => a - b);
  return useQuery({
    queryKey: ['count', 'selection', sorted],
    queryFn: ({ signal }) => post<SelectionSummary>('/items/summary', { body: { items: sorted }, signal }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
