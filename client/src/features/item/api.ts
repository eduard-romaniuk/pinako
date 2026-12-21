import { useQuery, type QueryClient } from '@tanstack/react-query';
import { get, put } from '@/api/client';
import type { Item, Note, ThumbCrop } from '@/api/types';
import { invalidateLibrary } from '@/features/items/bulk';

export const itemKey = (id: number) => ['item', id] as const;

/** The item; refreshed every few seconds while auto-tagging runs on it. */
export function useItem(id: number) {
  return useQuery({
    queryKey: itemKey(id),
    queryFn: ({ signal }) => get<Item>(`/item/${id}`, { signal }),
    enabled: id > 0,
    refetchInterval: (q) => ((q.state.data?.autotag?.length ?? 0) > 0 ? 3000 : false),
  });
}

export type ItemChanges = Partial<{
  name: string;
  tags: string[];
  sources: string[];
  description: string | null;
  folders: number[];
  inbox: boolean;
  confirmTags: string[];
  thumbnailCrop: ThumbCrop | null;
  primaryColors: string[];
  notes: Note[];
}>;

/** PUT the item with its current version, then refresh the lists it shows up in. */
export async function updateItem(qc: QueryClient, item: Item, changes: ItemChanges) {
  const next = await put<Item>(`/item/${item.id}`, { body: { version: item.version, ...changes } });
  qc.setQueryData(itemKey(item.id), next);
  invalidateLibrary(qc);
  return next;
}

/**
 * Sets a custom thumbnail image, or with `null` goes back to the generated
 * one. Either way the crop is cleared.
 */
export async function setItemThumbnail(qc: QueryClient, item: Item, image: Blob | null) {
  const next = await put<Item>(`/item/${item.id}`, {
    body: { version: item.version },
    files: { thumbnail: image ?? new Blob([]) },
  });
  qc.setQueryData(itemKey(item.id), next);
  invalidateLibrary(qc);
  return next;
}

