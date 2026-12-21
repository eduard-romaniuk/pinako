import type { Folder } from '@/api/types';
import type { BoardSummary } from '@/features/boards/types';
import { plural } from '@/lib/format';

/** What a folder holds besides items: subfolders and smart folders in tree order, then boards by name. */
export interface FolderContents {
  folders: Folder[];
  boards: BoardSummary[];
}

export function folderContents(folderId: number, folders: readonly Folder[], boards: readonly BoardSummary[] = []): FolderContents {
  return {
    folders: folders.filter((f) => f.parent === folderId).sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)),
    boards: boards.filter((b) => b.folders.some((f) => f.id === folderId)).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** The folder header's counts, each kind on its own: "20 items · 2 folders · 1 smart folder · 2 boards". Zeros (but items) are left out. */
export function folderCountsLabel(items: number, contents: FolderContents): string {
  const sub = contents.folders.filter((f) => f.kind === 'folder').length;
  const smart = contents.folders.length - sub;
  return [
    plural(items, 'item'),
    sub > 0 && plural(sub, 'folder'),
    smart > 0 && plural(smart, 'smart folder'),
    contents.boards.length > 0 && plural(contents.boards.length, 'board'),
  ]
    .filter(Boolean)
    .join(' · ');
}
