import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { ApiError } from '@/api/client';
import type { Item } from '@/api/types';
import { itemKey, updateItem, type ItemChanges } from './api';

/**
 * Saves changes to one item, one after another, each with the version the
 * last save returned. When the item changed elsewhere, it reloads the item
 * and fails with a short message, so the field can say "try again".
 */
export function useSaveItem(item: Item) {
  const qc = useQueryClient();
  const latest = useRef(item);
  if (item.id !== latest.current.id || item.version >= latest.current.version) latest.current = item;
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  return (changes: ItemChanges | ((current: Item) => ItemChanges)): Promise<Item> => {
    const run = async () => {
      const current = latest.current;
      try {
        const next = await updateItem(qc, current, typeof changes === 'function' ? changes(current) : changes);
        if (next.id === latest.current.id) latest.current = next;
        return next;
      } catch (e) {
        if (e instanceof ApiError && e.name === 'IntegrityError') {
          await qc.invalidateQueries({ queryKey: itemKey(current.id) });
          throw new Error('This item changed in the meantime. It has been reloaded, try again.');
        }
        throw e;
      }
    };
    const p = queue.current.then(run, run);
    queue.current = p.catch(() => undefined);
    return p;
  };
}
