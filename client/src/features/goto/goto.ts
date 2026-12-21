import type { Folder } from '@/api/types';
import { fuzzyFilter } from '@/lib/fuzzy';
import { buildTree, folderPath, visibleNodes } from '@/shell/folderTree';

export type GoToTab = 'folders' | 'tags' | 'items';

export const TABS: { id: GoToTab; label: string; privilege: string; placeholder: string; none: string; noMatch: string }[] = [
  { id: 'folders', label: 'Folders', privilege: 'folders:list', placeholder: 'Go to folder…', none: 'No folders yet', noMatch: 'No folders match' },
  { id: 'tags', label: 'Tags', privilege: 'tags:list', placeholder: 'Find a tag…', none: 'No tags yet', noMatch: 'No tags match' },
  { id: 'items', label: 'Items', privilege: 'items:list', placeholder: 'Find an item by name…', none: 'No items yet', noMatch: 'No items match' },
];

export interface FolderRow {
  folder: Folder;
  /** Indent level; 0 for every row in a search result. */
  depth: number;
  positions?: number[];
  /** Parent folders, "Anime / Frieren", in search results only; empty in the tree and at the top level. */
  path: string;
}

/**
 * Folders tab: the same tree as the sidebar, smart folders included (empty
 * text), or a flat ranked list of regular and smart folders together. Only the
 * flat list carries the parent path; the tree already shows where a folder sits.
 */
export function folderRows(folders: readonly Folder[], text: string): FolderRow[] {
  const needle = text.trim();
  if (!needle) return visibleNodes(buildTree([...folders]), new Set()).map((n) => ({ folder: n.folder, depth: n.depth, path: '' }));
  const byId = new Map(folders.map((f) => [f.id, f]));
  return fuzzyFilter([...folders], needle, (f) => f.name).map(({ item, match }) => ({
    folder: item,
    depth: 0,
    positions: match.positions,
    path: folderPath(item, byId).join(' / '),
  }));
}

/** The next usable tab after `current` (dir 1) or before it (dir -1), wrapping. */
export function stepTab(tabs: readonly GoToTab[], current: GoToTab, dir: 1 | -1): GoToTab {
  if (!tabs.length) return current;
  const i = tabs.indexOf(current);
  return tabs[(i + dir + tabs.length) % tabs.length]!;
}

/** Move the highlight by `by`, wrapping at both ends. */
export function stepIndex(index: number, by: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + by) % count) + count) % count;
}

/** `name:` search for items whose name contains the text, words in order. */
export function itemNameQuery(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/([*\\:\-.,])/g, '\\$1'));
  return words.length ? `name:${words.join('*')}` : '';
}
