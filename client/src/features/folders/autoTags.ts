import { useSyncExternalStore } from 'react';
import type { Folder } from '@/api/types';

/** Which folder's Auto-tags dialog is open, if any. One per app. */
const listeners = new Set<() => void>();
let openId: number | null = null;

function set(id: number | null) {
  if (id === openId) return;
  openId = id;
  listeners.forEach((l) => l());
}

export const openAutoTags = (folderId: number) => set(folderId);
export const closeAutoTags = () => set(null);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useAutoTagsFolderId = () => useSyncExternalStore(subscribe, () => openId);

const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** Tag names the folder gives on its own, as the dialog edits them. */
export const ownAutoTagNames = (folder: Folder) => folder.autoTags.map((t) => t.names[0]!);

/** Names in `next` that weren't in `before` (case-insensitive). */
export function addedNames(before: string[], next: string[]): string[] {
  const had = new Set(before.map((n) => n.toLowerCase()));
  return next.filter((n) => !had.has(n.toLowerCase()));
}

/** The dialog's note on what saving does to the items already in the folder. */
export function saveNote(itemCount: number, added: number): string {
  const keep = "Removing a tag doesn't take it off any item.";
  if (!itemCount) return `Items you file here get these tags. ${keep}`;
  const items = itemCount === 1 ? 'the 1 item' : `the ${itemCount.toLocaleString('en-US')} items`;
  return added
    ? `Saving adds the new tags to ${items} already here. ${keep}`
    : `New tags are added to ${items} already here. ${keep}`;
}

/** What the toast says after saving. */
export const savedText = (tagged: number) => (tagged ? `Tagged ${plural(tagged, 'item')}` : 'Auto-tags saved');

/** The sidebar mark's tooltip, or null when the folder has no auto-tags of its own. */
export function autoTagsLabel(folder: Pick<Folder, 'autoTags'>): string | null {
  if (!folder.autoTags?.length) return null;
  return `Auto-tags: ${folder.autoTags.map((t) => t.names[0]).join(', ')}`;
}
