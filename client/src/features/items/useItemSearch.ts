import { useInfiniteQuery } from '@tanstack/react-query';
import { get } from '@/api/client';
import type { Paged, Item } from '@/api/types';

export const PAGE_SIZE = 60;
export const LIST_FIELDS = 'id,thumbnailUrl,largeThumbnailUrl,thumbnailCrop,contentUrl,previewUrl,canvasWidth,canvasHeight,type,inbox,mimeType,downloadName,checksumMD5,dominantColor';

/** What the List layout shows on top. */
export const LIST_LAYOUT_FIELDS = 'name,fileSize,creationTime,tags,folders';

export type ListItem = Pick<Item, 'id' | 'thumbnailUrl' | 'largeThumbnailUrl' | 'thumbnailCrop' | 'contentUrl' | 'previewUrl' | 'canvasWidth' | 'canvasHeight' | 'type' | 'inbox' | 'mimeType' | 'downloadName' | 'checksumMD5' | 'dominantColor'> &
  Partial<Pick<Item, 'name' | 'fileSize' | 'creationTime' | 'tags' | 'folders'>>;

export const itemSearchKey = (query: string) => ['items', query] as const;

/** `details` also loads what the List layout shows. */
export function useItemSearch(query: string, { enabled = true, details = false }: { enabled?: boolean; details?: boolean } = {}) {
  return useInfiniteQuery({
    queryKey: details ? [...itemSearchKey(query), 'details'] : itemSearchKey(query),
    enabled,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      get<Paged<ListItem>>('/items/', {
        query: { query, offset: pageParam, limit: PAGE_SIZE, fields: details ? `${LIST_FIELDS},${LIST_LAYOUT_FIELDS}` : LIST_FIELDS },
        signal,
      }),
    getNextPageParam: (last) => {
      const next = last.offset + last.results.length;
      return next < last.total && last.results.length > 0 ? next : undefined;
    },
    staleTime: 60_000,
  });
}
