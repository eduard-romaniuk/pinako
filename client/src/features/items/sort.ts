/**
 * Item sorts are `sort:<field>[,asc|,desc]` tokens; no token is the
 * server's default, newest first. The View menu shows the field and the
 * direction apart, so these split a token and put it back together.
 */
export type SortDir = 'asc' | 'desc';

/** Fields with no direction to flip. */
const UNDIRECTED = new Set(['random', 'color', 'colour']);

/** Fields the server sorts A to Z unless told otherwise (no suffix means ascending). */
const ASCENDING = new Set(['name', 'extension', 'ext']);

const DATE_ALIASES = new Set(['', 'id', 'date', 'creation-date', 'creation-time', 'time']);

/** The field part of a token (date-added sorts become '') and its direction. */
export function splitSort(token: string): { field: string; dir: SortDir } {
  const body = token.startsWith('sort:') ? token.slice(5) : token;
  const [name = '', suffix] = body.split(',');
  const dir: SortDir = suffix === 'asc' || suffix === 'desc' ? suffix : ASCENDING.has(name) ? 'asc' : 'desc';
  if (DATE_ALIASES.has(name)) return { field: '', dir };
  return { field: `sort:${name}`, dir };
}

/** The token for a field and direction ('' for newest first). */
export function joinSort(field: string, dir: SortDir): string {
  if (field === '') return dir === 'asc' ? 'sort:date,asc' : '';
  if (!hasDirection(field) || dir === naturalDir(field)) return field;
  return `${field},${dir}`;
}

/** The direction a field sorts in without a suffix. */
export function naturalDir(field: string): SortDir {
  return ASCENDING.has(field.replace(/^sort:/, '')) ? 'asc' : 'desc';
}

export function hasDirection(field: string): boolean {
  return !UNDIRECTED.has(field.replace(/^sort:/, ''));
}

/** Sorts that only work with their filter, so never become the default. */
const FILTER_SORTS = new Set(['sort:color', 'sort:relevance']);

/**
 * The sort a list starts with: the address's `?sort=`, else the
 * list's own sort (a folder's or Trash's), else the user's default. A colour
 * filter or a text search sorts by closeness unless a sort was picked, so
 * the user's default steps back for them (`autoSort` set).
 */
export function startSort(o: { param: string | null; own: string | undefined; userDefault: string; autoSort: string }): string {
  if (o.param !== null) return o.param;
  if (o.own !== undefined) return o.own;
  return o.autoSort ? '' : o.userDefault;
}

/**
 * What picking sort `v` changes. On a list that follows the default, it
 * becomes the user's default (`pref`); `param` is what `?sort=` becomes
 * (null removes it). Other lists change it for the visit only.
 */
export function sortChange(v: string, o: { follows: boolean; listDefault: string; autoSort: string }): { pref?: string; param: string | null } {
  // no param means the list's default; newest first is spelled out when a closeness sort would win
  const visit = (): string | null => (v === o.listDefault && !(v === '' && o.autoSort) ? null : v === '' ? 'sort:id' : v);
  if (!o.follows || FILTER_SORTS.has(v)) return { param: visit() };
  if (!o.autoSort) return { pref: v, param: null };
  // a closeness sort would win over the default: keep the pick in the address too
  return { pref: v, param: v === '' ? 'sort:id' : v };
}
