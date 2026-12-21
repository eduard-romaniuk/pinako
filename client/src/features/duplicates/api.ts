import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { del, get, post } from '@/api/client';
import type { Item } from '@/api/types';

export type Level = 'strict' | 'normal' | 'loose';

export interface DuplicatePair {
  distance: number;
  items: [Item, Item];
}

export interface DuplicatesResult {
  level: Level;
  levels: Record<Level, number>;
  scanned: number;
  dismissed: number;
  offset: number;
  limit: number;
  total: number;
  results: DuplicatePair[];
}

export const duplicatesKey = ['duplicates'] as const;

const FIELDS = [
  'id',
  'version',
  'thumbnailUrl',
  'canvasWidth',
  'canvasHeight',
  'fileSize',
  'mimeType',
  'creationTime',
  'tagCount',
  'folders',
  'inbox',
].join(',');

export function useDuplicates(level: Level, offset: number, limit: number) {
  return useQuery({
    queryKey: [...duplicatesKey, level, offset, limit],
    queryFn: () => get<DuplicatesResult>('/duplicates', { query: { level, offset, limit, fields: FIELDS } }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export const duplicates = {
  /** Merge `remove` into `keep`: tags and folders move over, `remove` is deleted. */
  keep: (keep: Item, remove: Item, replaceContent: boolean) =>
    post<Item>('/item-merge', {
      body: {
        remove: remove.id,
        removeVersion: remove.version,
        mergeTo: keep.id,
        mergeToVersion: keep.version,
        replaceContent,
      },
    }),
  dismiss: (a: Item, b: Item) => post<object>('/duplicates/dismiss', { body: { ids: [a.id, b.id] } }),
  /** The server caches a scan until the next change; this scans again (and caches that). */
  rescan: (level: Level) => get<DuplicatesResult>('/duplicates', { query: { level, limit: 1, fields: 'id', rescan: 'true' } }),
  clearDismissed: () => del<{ cleared: number }>('/duplicates/dismissed'),
};

export const area = (p: Item) => p.canvasWidth * p.canvasHeight;

/** Distance 0..1 as "97% alike". */
export const alike = (distance: number) => Math.max(0, Math.round((1 - distance) * 100));
