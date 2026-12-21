import type { Folder } from '@/api/types';

/** Folder names match ignoring case and surrounding spaces. */
const norm = (name: string) => name.trim().toLocaleLowerCase();

/** The folder called `name` directly under `parent` (null: top level), if any. */
export function childNamed(folders: Folder[], parent: number | null, name: string): Folder | undefined {
  const want = norm(name);
  return folders.find((f) => f.parent === parent && norm(f.name) === want);
}

/** The first of "Name (2)", "Name (3)", … not taken under `parent`. */
export function freeName(folders: Folder[], parent: number | null, base: string): string {
  const taken = new Set(folders.filter((f) => f.parent === parent).map((f) => norm(f.name)));
  for (let n = 2; ; n++) {
    const name = `${base.trim()} (${n})`;
    if (!taken.has(norm(name))) return name;
  }
}

export interface Clash {
  folder: Folder;
  /** Smart folders can't hold items, so only "new folder" is offered. */
  canMerge: boolean;
}

/** An existing folder with the dropped folder's name at the place it would land. */
export function clashFor(folders: Folder[], parent: number | null, name: string): Clash | null {
  const folder = childNamed(folders, parent, name);
  return folder ? { folder, canMerge: folder.kind === 'folder' } : null;
}

/** Split a relative path ("Refs/Anatomy/hand.png") into its folders, dropping the file name. */
export function dirsOf(relativePath: string): string[] {
  return relativePath.split('/').filter(Boolean).slice(0, -1);
}

/** Hidden files and folders ("." names) are skipped, like non-images. */
export const isHidden = (name: string) => name.startsWith('.');
