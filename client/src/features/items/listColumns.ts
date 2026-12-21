import { artFormat } from '@/lib/artFiles';
import { formatDate } from '@/lib/format';
import { joinSort as joinSortToken, naturalDir, splitSort, type SortDir } from './sort';

/** Columns of the List layout. Name always shows; the rest can be hidden. */
export type ColumnId = 'name' | 'tags' | 'dimensions' | 'type' | 'size' | 'added' | 'folders';

export interface Column {
  id: ColumnId;
  label: string;
  /** The sort field its header sorts by ('' is date added), or null if it can't sort. */
  sort: string | null;
  /** CSS grid track; `min` is its smallest width, for fitting narrow windows. */
  track: string;
  min: number;
  align?: 'right';
}

export const COLUMNS: Column[] = [
  { id: 'name', label: 'Name', sort: 'sort:name', track: 'minmax(200px, 2fr)', min: 200 },
  { id: 'tags', label: 'Tags', sort: null, track: 'minmax(160px, 1.6fr)', min: 160 },
  { id: 'dimensions', label: 'Dimensions', sort: 'sort:area', track: '120px', min: 120 },
  { id: 'type', label: 'Type', sort: 'sort:extension', track: '70px', min: 70 },
  { id: 'size', label: 'Size', sort: 'sort:file-size', track: '90px', min: 90, align: 'right' },
  { id: 'added', label: 'Date added', sort: '', track: '150px', min: 150 },
  { id: 'folders', label: 'Folders', sort: null, track: 'minmax(140px, 1fr)', min: 140 },
];

export const DEFAULT_COLUMNS: ColumnId[] = ['name', 'dimensions', 'type', 'size', 'added'];

/** Space between columns and at the row's ends, in px. */
export const COLUMN_GAP = 12;

/**
 * The columns to draw in `width` px: the chosen ones in table order, Name
 * always, then dropping from the right the ones that don't fit.
 */
export function visibleColumns(chosen: readonly ColumnId[], width: number): Column[] {
  const cols = COLUMNS.filter((c) => c.id === 'name' || chosen.includes(c.id));
  const need = (list: Column[]) => list.reduce((sum, c) => sum + c.min, 0) + COLUMN_GAP * (list.length + 1);
  while (cols.length > 1 && need(cols) > width) cols.pop();
  return cols;
}

/** Shows or hides one column (Name can't be hidden). */
export function toggleColumn(chosen: readonly ColumnId[], id: ColumnId): ColumnId[] {
  if (id === 'name') return [...chosen];
  return chosen.includes(id) ? chosen.filter((c) => c !== id) : COLUMNS.map((c) => c.id).filter((c) => c === id || chosen.includes(c));
}

/** The sort token a header click asks for: the other direction on the sorted column, else the column's natural one. */
export function headerSort(current: string, column: Column): string | null {
  if (column.sort === null) return null;
  const { field, dir } = splitSort(current);
  const next: SortDir = field === column.sort ? (dir === 'asc' ? 'desc' : 'asc') : naturalDir(column.sort);
  return joinSortToken(column.sort, next);
}

/** Which way a header shows its arrow, or null when the list isn't sorted by it. */
export function headerDir(current: string, column: Column): SortDir | null {
  if (column.sort === null) return null;
  const { field, dir } = splitSort(current);
  return field === column.sort ? dir : null;
}

/** The file extension of a MIME type, upper case, e.g. PNG or PSD. */
export function extensionOf(mime: string | null | undefined): string {
  if (!mime) return '';
  const art = artFormat(mime);
  if (art) return art.badge;
  const sub = mime.split('/')[1] ?? '';
  return (sub === 'jpeg' ? 'jpg' : sub).toUpperCase();
}

/** The item's name and extension for the Name column; the download name when it has none. */
export function nameParts(item: { name?: string | null; downloadName?: string; mimeType: string; id: number }): { base: string; ext: string } {
  const ext = extensionOf(item.mimeType).toLowerCase();
  if (item.name) return { base: item.name, ext };
  const file = item.downloadName ?? `${item.id}`;
  const dot = file.lastIndexOf('.');
  return dot > 0 ? { base: file.slice(0, dot), ext: file.slice(dot + 1) } : { base: file, ext };
}

/** "Today, 09:12", "Yesterday, 22:05", then "10 Dec 2026". */
export function formatAdded(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return formatDate(iso);
}
