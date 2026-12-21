import type { QueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/Toast';
import { plural } from '@/lib/format';
import { bulk, invalidateLibrary } from './bulk';

/** The toast after items went to the Trash. */
export function trashedText(n: number) {
  return n === 1 ? 'Moved to Trash' : `${plural(n, 'item')} moved to Trash`;
}

/**
 * Move items to the Trash and show "Moved to Trash · Undo"; Undo restores
 * the ones that went. Returns how many failed.
 */
export async function moveToTrash(qc: QueryClient, ids: number[]): Promise<number> {
  const moved: number[] = [];
  const failed = await bulk.trash(ids, false, (id) => moved.push(id));
  invalidateLibrary(qc);
  if (moved.length)
    toast(trashedText(moved.length), 'ok', {
      label: 'Undo',
      run: async () => {
        const notBack = await bulk.restore(moved);
        invalidateLibrary(qc);
        if (notBack) toast(`${plural(notBack, 'item')} could not be restored.`, 'error');
      },
    });
  return failed;
}

/** Ask before deleting items for good. */
export function confirmDeleteForever(n: number) {
  return window.confirm(n === 1 ? 'Delete this item for good? This can’t be undone.' : `Delete ${plural(n, 'item')} for good? This can’t be undone.`);
}

/** Delete items for good (ask first with `confirmDeleteForever`). Returns how many failed. */
export async function deleteForever(qc: QueryClient, ids: number[]): Promise<number> {
  const failed = await bulk.trash(ids, true);
  invalidateLibrary(qc);
  const gone = ids.length - failed;
  if (gone) toast(gone === 1 ? 'Deleted for good' : `${plural(gone, 'item')} deleted for good`);
  return failed;
}
