import { API_BASE, post } from '@/api/client';
import type { Folder } from '@/api/types';

export interface ZipExport {
  token: string;
  /** The zip's file name, e.g. "Comic.zip". */
  name: string;
  count: number;
  /** Total size of the items' files, in bytes. */
  size: number;
}

export type ZipSource =
  | { items: number[]; name: string }
  | { query: string; name: string };

/** Ask before downloading more than this many bytes. */
export const CONFIRM_BYTES = 1024 ** 3;

/** The items in a folder, in its default sort. */
/** A folder's items; `subfolders` adds the items in its subfolders. */
export function folderZipSource(folder: Folder, subfolders = false): ZipSource {
  if (folder.kind === 'smart') return { query: folder.query ?? '', name: folder.name };
  const filter = `${subfolders ? 'folder-tree' : 'folder'}:${folder.id}`;
  return { query: `${filter}${folder.sort ? ` sort:${folder.sort}` : ''}`, name: folder.name };
}

/** Prepare a zip on the server; nothing is downloaded yet. */
export const prepareZip = (source: ZipSource) => post<ZipExport>('/items/zip', { body: source });

export const zipUrl = (token: string) => `${API_BASE}/items/zip/${encodeURIComponent(token)}`;

/**
 * Start the browser's own download of a prepared zip. It streams to disk,
 * so even a large folder never sits in memory.
 */
export function startZipDownload(zip: ZipExport) {
  const a = document.createElement('a');
  a.href = zipUrl(zip.token);
  a.download = zip.name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
