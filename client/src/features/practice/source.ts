/**
 * Where a session's images come from. Kept in the Practice page's address
 * (?folder=4&subfolders=1, ?q=…&label=…, ?items=1,2,3; none means all items),
 * so "Start drawing practice…" elsewhere in the app is just a link.
 */
import type { Folder } from '@/api/types';

export type Source =
  | { kind: 'all' }
  | { kind: 'folder'; id: number; subfolders: boolean }
  /** `label` names where the search came from, e.g. "Inbox". */
  | { kind: 'search'; query: string; label?: string }
  | { kind: 'items'; ids: number[] };

export const ALL: Source = { kind: 'all' };

/** The source in a Practice address, or null when it names none. */
export function sourceFromParams(params: URLSearchParams): Source | null {
  const folder = params.get('folder');
  if (folder && /^\d+$/.test(folder)) return { kind: 'folder', id: Number(folder), subfolders: params.get('subfolders') === '1' };
  const items = params.get('items');
  if (items) {
    const ids = [...new Set(items.split(',').filter((x) => /^\d+$/.test(x)).map(Number))];
    if (ids.length) return { kind: 'items', ids };
  }
  const q = params.get('q');
  if (q !== null && q.trim()) return { kind: 'search', query: q.trim(), label: params.get('label') || undefined };
  if (params.get('all') === '1') return ALL;
  return null;
}

export function sourceToParams(source: Source): URLSearchParams {
  const p = new URLSearchParams();
  if (source.kind === 'folder') {
    p.set('folder', String(source.id));
    if (source.subfolders) p.set('subfolders', '1');
  } else if (source.kind === 'items') p.set('items', source.ids.join(','));
  else if (source.kind === 'search') {
    p.set('q', source.query);
    if (source.label) p.set('label', source.label);
  } else p.set('all', '1');
  return p;
}

/** The address of the Practice page with this source filled in. */
export const practiceHref = (source: Source) => `/practice?${sourceToParams(source)}`;

/**
 * The item search that lists the source's images, or null while its folder
 * is unknown. A folder keeps its own sort; a smart folder is its saved search.
 */
export function sourceQuery(source: Source, folders: Folder[] | undefined): string | null {
  switch (source.kind) {
    case 'all':
      return '';
    case 'search':
      return source.query;
    case 'items':
      return `id:${source.ids.join(',')}`;
    case 'folder': {
      const folder = folders?.find((f) => f.id === source.id);
      if (!folder) return null;
      if (folder.kind === 'smart') return folder.query ?? '';
      const filter = `${source.subfolders ? 'folder-tree' : 'folder'}:${folder.id}`;
      return folder.sort ? `${filter} sort:${folder.sort}` : filter;
    }
  }
}

export interface SourceLabel {
  /** "Folder", "Search", "Selection" or "All items". */
  kind: string;
  name?: string;
  detail?: string;
}

export function sourceLabel(source: Source, folders: Folder[] | undefined): SourceLabel {
  switch (source.kind) {
    case 'all':
      return { kind: 'All items' };
    case 'items':
      return { kind: 'Selection' };
    case 'search':
      return source.label ? { kind: 'Search', name: source.label, detail: source.query } : { kind: 'Search', name: source.query };
    case 'folder': {
      const folder = folders?.find((f) => f.id === source.id);
      const smart = folder?.kind === 'smart';
      return {
        kind: smart ? 'Smart folder' : 'Folder',
        name: folder?.name ?? 'Missing folder',
        detail: source.subfolders && !smart ? 'incl. subfolders' : undefined,
      };
    }
  }
}

/** What the empty source is called in "No images in this …". */
export function emptyText(source: Source): string {
  switch (source.kind) {
    case 'all':
      return 'No images in the library';
    case 'items':
      return 'None of the selected items has an image';
    case 'search':
      return 'No images match this search';
    case 'folder':
      return 'No images in this folder';
  }
}

/** A query without its sort, for picking images at random. */
export const withoutSort = (query: string) =>
  query
    .split(/\s+/)
    .filter((t) => t && !/^-?sort:/.test(t))
    .join(' ');
