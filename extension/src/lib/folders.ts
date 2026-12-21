import { fuzzyFilter } from '@/lib/fuzzy';
import type { FolderInfo } from './api';

export interface FolderChoice {
  id?: number;
  name: string;
}

export interface FolderOption {
  folder: FolderInfo;
  /** "Characters / Winter" */
  path: string;
}

export function folderPath(f: FolderInfo, byId: Map<number, FolderInfo>): string {
  const parts = [f.name];
  let parent = f.parent;
  for (let guard = 0; parent !== null && guard < 50; guard++) {
    const p = byId.get(parent);
    if (!p) break;
    parts.unshift(p.name);
    parent = p.parent;
  }
  return parts.join(' / ');
}

/** Regular folders to offer: recent ones first when nothing is typed, else a fuzzy ranked list. */
export function folderOptions(all: readonly FolderInfo[], text: string, recent: readonly number[], limit = 30): FolderOption[] {
  const regular = all.filter((f) => f.kind === 'folder');
  const byId = new Map(all.map((f) => [f.id, f]));
  const needle = text.trim();
  if (!needle) {
    const rank = new Map(recent.map((id, i) => [id, i]));
    const first = recent.map((id) => byId.get(id)).filter((f): f is FolderInfo => !!f && f.kind === 'folder');
    const rest = regular.filter((f) => !rank.has(f.id)).sort((a, b) => folderPath(a, byId).localeCompare(folderPath(b, byId)));
    return [...first, ...rest].slice(0, limit).map((folder) => ({ folder, path: folderPath(folder, byId) }));
  }
  return fuzzyFilter([...regular], needle, (f) => f.name)
    .slice(0, limit)
    .map(({ item }) => ({ folder: item, path: folderPath(item, byId) }));
}
