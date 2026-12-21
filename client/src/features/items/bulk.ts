import type { QueryClient } from '@tanstack/react-query';
import { del, get, post, put } from '@/api/client';
import type { Folder, Item } from '@/api/types';

/**
 * Run `fn` over the values, a few at a time. Returns how many failed;
 * `done` hears each value that went through.
 */
async function each<T>(list: T[], fn: (value: T) => Promise<unknown>, concurrency = 4, done?: (value: T) => void): Promise<number> {
  let failed = 0;
  let i = 0;
  const worker = async () => {
    while (i < list.length) {
      const value = list[i++]!;
      try {
        await fn(value);
        done?.(value);
      } catch {
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, worker));
  return failed;
}

const fetchItem = (id: number, fields: string) => get<Item>(`/item/${id}`, { query: { fields } });

export const bulk = {
  addToFolder: (folderId: number, ids: number[]) => post(`/folder/${folderId}/items`, { body: { items: ids } }).then(() => 0),
  /** File items into a folder, as a drop does. Returns how many were not in it yet. */
  fileInto: async (folderId: number, ids: number[]) => {
    const before = await get<Folder>(`/folder/${folderId}`, { query: { fields: 'itemCount' } });
    const after = await post<Folder>(`/folder/${folderId}/items`, { body: { items: ids } });
    return (after.itemCount ?? 0) - (before.itemCount ?? 0);
  },
  /** Take items out of one folder. Returns how many were in it. */
  removeFromFolder: async (folderId: number, ids: number[]) => {
    const before = await get<Folder>(`/folder/${folderId}`, { query: { fields: 'itemCount' } });
    const after = await del<Folder>(`/folder/${folderId}/items`, { body: { items: ids } });
    return (before.itemCount ?? 0) - (after.itemCount ?? 0);
  },
  /** Add and remove tags on all the items in one request. */
  editTags: (ids: number[], add: string[], remove: string[]) =>
    post<{ changed: number[] }>('/items/bulk', { body: { items: ids, addTags: add, removeTags: remove } }).then(() => 0),
  markFiled: (ids: number[]) =>
    each(ids, async (id) => {
      const p = await fetchItem(id, 'version');
      await put(`/item/${id}`, { body: { version: p.version, inbox: false } });
    }),
  /** `done` hears each item that went to the Trash (or was deleted). */
  trash: (ids: number[], permanent = false, done?: (id: number) => void) =>
    each(
      ids,
      async (id) => {
        const p = await fetchItem(id, 'version');
        await del(`/item/${id}`, { body: { version: p.version, permanent } });
      },
      4,
      done,
    ),
  restore: (ids: number[]) =>
    each(ids, async (id) => {
      const p = await fetchItem(id, 'version');
      await post(`/item/${id}/restore`, { body: { version: p.version } });
    }),
  emptyTrash: () => del<{ deleted: number }>('/trash'),
};

/** Refresh everything a bulk change can touch. */
export function invalidateLibrary(qc: QueryClient) {
  for (const key of ['items', 'item', 'count', 'folders']) qc.invalidateQueries({ queryKey: [key] });
}
