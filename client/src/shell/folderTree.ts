import type { Folder } from '@/api/types';

export interface FolderNode {
  folder: Folder;
  children: FolderNode[];
  depth: number;
}

/** Build the folder tree from the flat list /folders returns. */
export function buildTree(folders: Folder[]): FolderNode[] {
  const byParent = new Map<number | null, Folder[]>();
  for (const f of folders) {
    const list = byParent.get(f.parent) ?? [];
    list.push(f);
    byParent.set(f.parent, list);
  }
  const known = new Set(folders.map((f) => f.id));
  const make = (parent: number | null, depth: number): FolderNode[] =>
    (byParent.get(parent) ?? [])
      .slice()
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
      .map((folder) => ({ folder, depth, children: make(folder.id, depth + 1) }));
  // Folders whose parent is missing are shown at the top level.
  const orphans = folders.filter((f) => f.parent !== null && !known.has(f.parent));
  return [...make(null, 0), ...orphans.map((folder) => ({ folder, depth: 0, children: make(folder.id, 1) }))];
}

/** Depth-first list of the nodes that are visible given the collapsed set. */
export function visibleNodes(tree: FolderNode[], collapsed: Set<number>): FolderNode[] {
  const out: FolderNode[] = [];
  const walk = (nodes: FolderNode[]) => {
    for (const n of nodes) {
      out.push(n);
      if (!collapsed.has(n.folder.id)) walk(n.children);
    }
  };
  walk(tree);
  return out;
}

/** The folder and every folder below it: where it can't be moved to. */
export function subtreeIds(folders: Folder[], id: number): Set<number> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parent !== null && out.has(f.parent) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

export interface FolderPlacement {
  folder: Folder;
  parent?: number | null;
  position: number;
}

/**
 * The updates that put folder `id` (regular or smart: they share one order)
 * under `parent` at `index` among its new
 * siblings (default: last). Siblings are renumbered 0, 1, 2…; only folders
 * whose parent or position changes are returned.
 */
export function placeFolder(folders: Folder[], id: number, parent: number | null, index?: number): FolderPlacement[] {
  const moving = folders.find((f) => f.id === id);
  if (!moving) return [];
  const siblings = folders
    .filter((f) => f.parent === parent && f.id !== id)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  const at = index === undefined ? siblings.length : Math.max(0, Math.min(index, siblings.length));
  siblings.splice(at, 0, moving);
  const out: FolderPlacement[] = [];
  siblings.forEach((folder, position) => {
    const moved = folder.id === id && folder.parent !== parent;
    if (moved) out.push({ folder, parent, position });
    else if (folder.position !== position) out.push({ folder, position });
  });
  return out;
}

/** Names of a folder's ancestors, top level first. */
export function folderPath(folder: Folder, byId: ReadonlyMap<number, Folder>): string[] {
  const path: string[] = [];
  const seen = new Set<number>([folder.id]);
  for (let p = folder.parent; p !== null; ) {
    const parent = byId.get(p);
    if (!parent || seen.has(p)) break;
    seen.add(p);
    path.unshift(parent.name);
    p = parent.parent;
  }
  return path;
}
