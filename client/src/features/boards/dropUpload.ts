import { post, postWithProgress } from '@/api/client';
import type { Item, MicroItem } from '@/api/types';
import { isAccepted } from '@/features/upload/store';

interface Search {
  exactItem: MicroItem | null;
}

export interface UploadOutcome {
  /** Item ids in the order of the files, for those that worked. */
  ids: number[];
  /** Files that were not images, or failed. */
  failed: { name: string; reason: string }[];
  /** How many of the ids were already in the library. */
  existing: number;
}

/**
 * Put image files in the library's Inbox. A file that is already in the
 * library gives that item instead of a second copy.
 */
export async function uploadToInbox(files: File[], progress?: (done: number, total: number) => void): Promise<UploadOutcome> {
  const out: UploadOutcome = { ids: [], failed: [], existing: 0 };
  let done = 0;
  for (const file of files) {
    const name = file.name || 'Pasted image';
    if (!isAccepted(file)) {
      out.failed.push({ name, reason: 'Not an image Pinako can store' });
    } else {
      try {
        const { token } = await postWithProgress<{ token: string }>('/uploads', { content: file }, undefined, () => {});
        const found = await post<Search>('/items/reverse-search', { body: { contentToken: token } });
        if (found.exactItem) {
          out.ids.push(found.exactItem.id);
          out.existing++;
        } else {
          const created = await post<Item>('/items/', { body: { tags: [], ...(file.name ? { name: file.name } : {}), contentToken: token } });
          out.ids.push(created.id);
        }
      } catch (e) {
        out.failed.push({ name, reason: e instanceof Error ? e.message : String(e) });
      }
    }
    progress?.(++done, files.length);
  }
  return out;
}
