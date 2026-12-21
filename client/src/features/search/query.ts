import type { TagType } from '@/api/types';
import { siteByKey } from '@/features/artists/sites';

/**
 * Filters live in the URL as a list of search tokens (the `q` parameter).
 * This module turns typed search syntax into tokens, and tokens into the
 * chips and panel state the UI shows.
 */

export const SHAPES = {
  landscape: { token: 'ar:1.1..', label: 'Landscape' },
  portrait: { token: 'ar:..0.9', label: 'Portrait' },
  square: { token: 'ar:0.9..1.1', label: 'Square' },
} as const;

export const SIZES = {
  hd: { token: 'area:2073600..', label: 'HD+' },
  '4k': { token: 'area:8294400..', label: '4K+' },
  small: { token: 'area:..1000000', label: 'Small' },
} as const;

export const FLAGS = {
  noTags: { token: 'tag-count:0', label: 'No tags' },
  noArtist: { token: 'artist-count:0', label: 'No artist tag' },
  notes: { token: 'note-count:1..', label: 'Has notes' },
} as const;

/** Shown in the Folder section of the Filters panel. */
export const UNFILED = { token: 'folder-count:0', label: 'Not in any folder' } as const;

/** A filter in the Filters panel is included, excluded or not used. */
export type FilterState = 'inc' | 'exc' | null;

export const tokenState = (tokens: readonly string[], token: string): FilterState =>
  tokens.includes(token) ? 'inc' : tokens.includes('-' + token) ? 'exc' : null;

/** Move a token on: not used → included → excluded → not used. */
export function cycleToken(tokens: string[], token: string): string[] {
  const st = tokenState(tokens, token);
  if (st === null) return mergeTokens(tokens, [token]);
  if (st === 'inc') return mergeTokens(tokens, ['-' + token]);
  return tokens.filter((t) => t !== '-' + token);
}

/** File types offered in the Filters panel; `ext:` values each one covers. */
export const FILE_TYPES = [
  { exts: ['jpg'], label: 'JPG' },
  { exts: ['png'], label: 'PNG' },
  { exts: ['gif'], label: 'GIF' },
  { exts: ['webp'], label: 'WebP' },
  { exts: ['avif'], label: 'AVIF' },
  { exts: ['bmp'], label: 'BMP' },
  { exts: ['heic', 'heif'], label: 'HEIC/HEIF' },
  { exts: ['psd'], label: 'PSD' },
  { exts: ['clip'], label: 'CLIP' },
  { exts: ['kra'], label: 'KRA' },
  { exts: ['ora'], label: 'ORA' },
] as const;

const isExtKey = (k: string) => k === 'ext' || k === 'extension';

/** The extensions an `ext:png,jpg` token lists (`jpeg` reads as `jpg`); null when it isn't one. */
export function parseExtToken(token: string): string[] | null {
  const m = /^-?([a-z]+):(.+)$/i.exec(token);
  if (!m || !isExtKey(m[1]!.toLowerCase())) return null;
  return [...new Set(m[2]!.toLowerCase().split(',').filter(Boolean).map((e) => (e === 'jpeg' ? 'jpg' : e)))];
}

export interface ExtFilters {
  /** Items must have one of these. */
  inc: string[];
  /** Items must have none of these. */
  exc: string[];
}

/** The included and excluded extensions in `tokens`; excluded wins when a type is in both. */
export function extFilters(tokens: readonly string[]): ExtFilters {
  const exc = [...new Set(tokens.filter((t) => t.startsWith('-')).flatMap((t) => parseExtToken(t) ?? []))];
  const inc = [...new Set(tokens.filter((t) => !t.startsWith('-')).flatMap((t) => parseExtToken(t) ?? []))].filter((e) => !exc.includes(e));
  return { inc, exc };
}

/** Put the extensions in `tokens` as one `ext:` and one `-ext:` token (none when empty). */
export function withExtensions(tokens: string[], { inc, exc }: ExtFilters): string[] {
  const rest = tokens.filter((t) => parseExtToken(t) === null);
  return [...rest, ...(inc.length ? [`ext:${inc.join(',')}`] : []), ...(exc.length ? [`-ext:${exc.join(',')}`] : [])];
}

/** The state of a file type covering `exts`. */
export function fileTypeState(f: ExtFilters, exts: readonly string[]): FilterState {
  return exts.every((e) => f.exc.includes(e)) ? 'exc' : exts.every((e) => f.inc.includes(e)) ? 'inc' : null;
}

/** Move a file type on: not used → included → excluded → not used. */
export function cycleFileType(tokens: string[], exts: readonly string[]): string[] {
  const f = extFilters(tokens);
  const st = fileTypeState(f, exts);
  const inc = f.inc.filter((e) => !exts.includes(e));
  const exc = f.exc.filter((e) => !exts.includes(e));
  if (st === null) inc.push(...exts);
  else if (st === 'inc') exc.push(...exts);
  return withExtensions(tokens, { inc, exc });
}

/** "Has a source" / "No source" in the Filters panel: on/off, picking one turns the other off. */
export const SOURCE_FLAGS = {
  any: { token: 'source-count:1..', label: 'Has a source' },
  none: { token: 'source-count:0', label: 'No source' },
} as const;

/** Turn a source flag on (replacing the other one) or off. */
export function toggleSourceFlag(tokens: string[], token: string): string[] {
  return tokens.includes(token) ? tokens.filter((t) => t !== token) : mergeTokens(tokens, [token]);
}

/** The site key for sources that aren't links. */
export const OTHER_SITE = 'other';

/** The site keys a `site:pixiv,x` token lists; null when it isn't one. */
export function parseSiteToken(token: string): string[] | null {
  const m = /^-?site:(.+)$/i.exec(token);
  return m ? [...new Set(m[1]!.toLowerCase().split(',').filter(Boolean))] : null;
}

/** The included sites (items from any of them) and excluded sites; excluded wins. */
export function siteFilters(tokens: readonly string[]): ExtFilters {
  const exc = [...new Set(tokens.filter((t) => t.startsWith('-')).flatMap((t) => parseSiteToken(t) ?? []))];
  const inc = [...new Set(tokens.filter((t) => !t.startsWith('-')).flatMap((t) => parseSiteToken(t) ?? []))].filter((k) => !exc.includes(k));
  return { inc, exc };
}

/** Put the sites in `tokens` as one `site:` and one `-site:` token (none when empty). */
export function withSites(tokens: string[], { inc, exc }: ExtFilters): string[] {
  const rest = tokens.filter((t) => parseSiteToken(t) === null);
  return [...rest, ...(inc.length ? [`site:${inc.join(',')}`] : []), ...(exc.length ? [`-site:${exc.join(',')}`] : [])];
}

export function siteState(f: ExtFilters, key: string): FilterState {
  return f.exc.includes(key) ? 'exc' : f.inc.includes(key) ? 'inc' : null;
}

/** Move a site on: not used → included → excluded → not used. */
export function cycleSite(tokens: string[], key: string): string[] {
  const f = siteFilters(tokens);
  const st = siteState(f, key);
  const inc = f.inc.filter((k) => k !== key);
  const exc = f.exc.filter((k) => k !== key);
  if (st === null) inc.push(key);
  else if (st === 'inc') exc.push(key);
  return withSites(tokens, { inc, exc });
}

/** What to call a site key: a known site's name, "Other" for text sources, else the host. */
export function siteLabel(key: string): string {
  if (key === OTHER_SITE) return 'Other';
  return siteByKey(key)?.name ?? key;
}

/** Colour filter: `color:3b6fe0` or `color:3b6fe0~30` (tolerance, CIE delta E). */
export const DEFAULT_TOLERANCE = 20;

/** Swatches offered in the Filters panel. */
export const SWATCHES = [
  { hex: '#d32f2f', label: 'Red' },
  { hex: '#f57c00', label: 'Orange' },
  { hex: '#fbc02d', label: 'Yellow' },
  { hex: '#388e3c', label: 'Green' },
  { hex: '#00897b', label: 'Teal' },
  { hex: '#1e64c8', label: 'Blue' },
  { hex: '#7b1fa2', label: 'Purple' },
  { hex: '#ec6fa6', label: 'Pink' },
  { hex: '#795548', label: 'Brown' },
  { hex: '#f5f5f5', label: 'White' },
  { hex: '#808080', label: 'Grey' },
  { hex: '#111111', label: 'Black' },
] as const;

/** The server's colour names, so `color:red` chips can show a swatch. */
const NAMED_COLORS: Record<string, string> = {
  red: '#d32f2f',
  orange: '#f57c00',
  yellow: '#fbc02d',
  green: '#388e3c',
  teal: '#00897b',
  cyan: '#00acc1',
  blue: '#1e64c8',
  purple: '#7b1fa2',
  pink: '#ec6fa6',
  brown: '#795548',
  beige: '#e3cfa8',
  black: '#111111',
  gray: '#808080',
  grey: '#808080',
  white: '#f5f5f5',
};

export interface ColorFilter {
  /** `#rrggbb` */
  hex: string;
  tolerance: number;
  /** The colour name when typed as one, e.g. `red`. */
  name: string | null;
}

/** Read a `color:` token; null when it isn't one (or lists several colours). */
export function parseColorToken(token: string): ColorFilter | null {
  const m = /^colou?r:([^,]+)$/i.exec(token.replace(/^-/, ''));
  if (!m) return null;
  const [value, tol] = m[1]!.replace(/\\/g, '').toLowerCase().split('~');
  const tolerance = tol === undefined ? DEFAULT_TOLERANCE : Number(tol);
  if (!Number.isFinite(tolerance)) return null;
  const named = NAMED_COLORS[value!];
  if (named) return { hex: named, tolerance, name: value! };
  const hex = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/.exec(value!)?.[1];
  if (!hex) return null;
  return { hex: '#' + (hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex), tolerance, name: null };
}

/** A `color:` token for a hex colour, leaving out the default tolerance. */
export function colorToken(hex: string, tolerance = DEFAULT_TOLERANCE): string {
  const t = Math.round(tolerance);
  return `color:${hex.replace(/^#/, '').toLowerCase()}${t === DEFAULT_TOLERANCE ? '' : '~' + t}`;
}

export const isColorToken = (t: string) => /^-?colou?r:/i.test(t);

export interface ColorFilters {
  /** The included colour, if any (the first one when several were typed). */
  inc: ColorFilter | null;
  exc: ColorFilter[];
}

export function colorFilters(tokens: readonly string[]): ColorFilters {
  const inc = tokens.filter((t) => !t.startsWith('-')).map(parseColorToken).find(Boolean) ?? null;
  const exc = tokens.filter((t) => t.startsWith('-')).map(parseColorToken).filter((c): c is ColorFilter => c !== null);
  return { inc, exc };
}

const isExcludedColor = (t: string, hex: string) => t.startsWith('-') && parseColorToken(t)?.hex === hex;

/** Set the included colour (null removes it); the same colour stops being excluded. */
export function withIncludedColor(tokens: string[], hex: string | null, tolerance = DEFAULT_TOLERANCE): string[] {
  const rest = tokens.filter((t) => !isColorToken(t) || (t.startsWith('-') && !(hex && isExcludedColor(t, hex))));
  return hex ? [...rest, colorToken(hex, tolerance)] : rest;
}

export function colorState(f: ColorFilters, hex: string): FilterState {
  return f.inc?.hex === hex ? 'inc' : f.exc.some((c) => c.hex === hex) ? 'exc' : null;
}

/** Move a colour on: not used → included → excluded → not used. */
export function cycleColor(tokens: string[], hex: string, tolerance = DEFAULT_TOLERANCE): string[] {
  const st = colorState(colorFilters(tokens), hex);
  if (st === null) return withIncludedColor(tokens, hex, tolerance);
  if (st === 'inc') return [...withIncludedColor(tokens, null), '-' + colorToken(hex, tolerance)];
  return tokens.filter((t) => !isExcludedColor(t, hex));
}

/** Give every colour filter the same tolerance, keeping colour names as typed. */
export function withColorTolerance(tokens: string[], tolerance: number): string[] {
  const t = Math.round(tolerance);
  return tokens.map((tok) => {
    const c = parseColorToken(tok);
    if (!c) return tok;
    const neg = tok.startsWith('-') ? '-' : '';
    return `${neg}color:${c.name ?? c.hex.slice(1)}${t === DEFAULT_TOLERANCE ? '' : '~' + t}`;
  });
}

/**
 * Filters with a list of values, kept as one included and one excluded token,
 * e.g. `folder-tree:3,8 -folder-tree:5`: included values match any of them,
 * excluded ones remove their items.
 */
export type ListKey = 'folder-tree' | 'uploader';

const LIST_ALIASES: Record<string, ListKey> = { 'folder-tree': 'folder-tree', uploader: 'uploader', upload: 'uploader', submit: 'uploader' };

/** The values of a `folder-tree:` or `uploader:` token (lower case); null when it isn't one. */
export function parseListToken(token: string, key: ListKey): string[] | null {
  const m = /^-?([a-z][a-z-]*):(.+)$/i.exec(token);
  if (!m || LIST_ALIASES[m[1]!.toLowerCase()] !== key) return null;
  return [...new Set(m[2]!.toLowerCase().split(/(?<!\\),/).filter(Boolean))];
}

export interface ListFilters {
  inc: string[];
  exc: string[];
}

/** The included and excluded values of `key`; excluded wins when a value is in both. */
export function listFilters(tokens: readonly string[], key: ListKey): ListFilters {
  const exc = [...new Set(tokens.filter((t) => t.startsWith('-')).flatMap((t) => parseListToken(t, key) ?? []))];
  const inc = [...new Set(tokens.filter((t) => !t.startsWith('-')).flatMap((t) => parseListToken(t, key) ?? []))].filter((v) => !exc.includes(v));
  return { inc, exc };
}

/** Put the values of `key` in `tokens` as one included and one excluded token (none when empty). */
export function withList(tokens: string[], key: ListKey, { inc, exc }: ListFilters): string[] {
  const rest = tokens.filter((t) => parseListToken(t, key) === null);
  return [...rest, ...(inc.length ? [`${key}:${inc.join(',')}`] : []), ...(exc.length ? [`-${key}:${exc.join(',')}`] : [])];
}

export function listState(f: ListFilters, value: string): FilterState {
  const v = value.toLowerCase();
  return f.inc.includes(v) ? 'inc' : f.exc.includes(v) ? 'exc' : null;
}

/** Move a value on: not used → included → excluded → not used. */
export function cycleList(tokens: string[], key: ListKey, value: string): string[] {
  const v = value.toLowerCase();
  const f = listFilters(tokens, key);
  const st = listState(f, v);
  const inc = f.inc.filter((x) => x !== v);
  const exc = f.exc.filter((x) => x !== v);
  if (st === null) inc.push(v);
  else if (st === 'inc') exc.push(v);
  return withList(tokens, key, { inc, exc });
}

/** Take a value out of the filter, whatever its state. */
export function removeFromList(tokens: string[], key: ListKey, value: string): string[] {
  const v = value.toLowerCase();
  const f = listFilters(tokens, key);
  return withList(tokens, key, { inc: f.inc.filter((x) => x !== v), exc: f.exc.filter((x) => x !== v) });
}

/** Names that chip labels can show in place of ids. */
export interface ChipNames {
  /** Folder names by id. */
  folders?: ReadonlyMap<number, string>;
}

/** Date added presets offered in the Filters panel: `date:` values that move with time. */
export const DATE_PRESETS = [
  { value: 'today', label: 'Today', chip: 'Added today' },
  { value: '7d', label: 'Last 7 days', chip: 'Added in the last 7 days' },
  { value: '30d', label: 'Last 30 days', chip: 'Added in the last 30 days' },
  { value: 'this-year', label: 'This year', chip: 'Added this year' },
] as const;

/** A date added filter: a preset, or a range of days (`YYYY-MM-DD`, either end open). */
export type DateFilter = { preset: string } | { from: string | null; to: string | null };

const DATE_KEYS = ['date', 'time', 'creation-date', 'creation-time'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const isDateToken = (t: string) => {
  const m = /^-?([a-z-]+):/i.exec(t);
  return !!m && DATE_KEYS.includes(m[1]!.toLowerCase());
};

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Read a date added token; null when it isn't one or the panel can't show it (lists, `yesterday`). */
export function parseDateToken(token: string): DateFilter | null {
  if (!isDateToken(token)) return null;
  const value = token.slice(token.indexOf(':') + 1).toLowerCase();
  if (DATE_PRESETS.some((p) => p.value === value)) return { preset: value };
  const range = /^([^.]*)\.\.([^.]*)$/.exec(value);
  if (range) {
    const from = range[1] ? periodOf(range[1]) : null;
    const to = range[2] ? periodOf(range[2]) : null;
    if ((range[1] && !from) || (range[2] && !to) || (!from && !to)) return null;
    return { from: from?.[0] ?? null, to: to?.[1] ?? null };
  }
  const p = periodOf(value);
  return p ? { from: p[0], to: p[1] } : null;
}

/** First and last day of `YYYY`, `YYYY-M` or `YYYY-M-D`. */
function periodOf(v: string): [string, string] | null {
  const m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(v);
  if (!m) return null;
  const y = Number(m[1]);
  if (!m[2]) return [`${y}-01-01`, `${y}-12-31`];
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  if (!m[3]) return [`${y}-${pad(mo)}-01`, `${y}-${pad(mo)}-${lastDay(y, mo)}`];
  const d = Number(m[3]);
  if (d < 1 || d > lastDay(y, mo)) return null;
  const day = `${y}-${pad(mo)}-${pad(d)}`;
  return [day, day];
}

/** The `date:` token for a filter; null when a range has no ends. A reversed range is swapped. */
export function dateToken(f: DateFilter): string | null {
  if ('preset' in f) return `date:${f.preset}`;
  let { from, to } = f;
  if (from && !DAY.test(from)) from = null;
  if (to && !DAY.test(to)) to = null;
  if (from && to && from > to) [from, to] = [to, from];
  if (!from && !to) return null;
  if (from === to) return `date:${from}`;
  return `date:${from ?? ''}..${to ?? ''}`;
}

/** The included date added filter in `tokens`, if the panel can show it. */
export function dateFilter(tokens: readonly string[]): DateFilter | null {
  const t = tokens.find((x) => !x.startsWith('-') && isDateToken(x));
  return t ? parseDateToken(t) : null;
}

/** Set the date added filter (null removes it), replacing any included one. */
export function withDate(tokens: string[], f: DateFilter | null): string[] {
  const rest = tokens.filter((t) => t.startsWith('-') || !isDateToken(t));
  const t = f && dateToken(f);
  return t ? [...rest, t] : rest;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayParts = (d: string) => d.split('-').map(Number) as [number, number, number];
/** `2026-03-01` → `1 Mar 2026` (without the year when `noYear`). */
function formatDay(d: string, noYear = false): string {
  const [y, m, day] = dayParts(d);
  return `${day} ${MONTHS[m - 1]}` + (noYear ? '' : ` ${y}`);
}

/** How a date added token reads on a chip, e.g. "Added in the last 7 days". */
function dateLabel(value: string): string {
  const v = value.toLowerCase();
  const preset = DATE_PRESETS.find((p) => p.value === v);
  if (preset) return preset.chip;
  if (v === 'yesterday') return 'Added yesterday';
  if (/^\d+d$/.test(v)) return `Added in the last ${parseInt(v)} days`;
  if (/^\d{4}$/.test(v)) return `Added in ${v}`;
  const month = /^(\d{4})-(\d{1,2})$/.exec(v);
  if (month && MONTHS[Number(month[2]) - 1]) return `Added in ${MONTHS[Number(month[2]) - 1]} ${month[1]}`;
  const f = parseDateToken('date:' + v);
  if (!f || 'preset' in f) return `Added: ${value}`;
  const { from, to } = f;
  if (from && to) {
    if (from === to) return `Added on ${formatDay(from)}`;
    return `Added ${formatDay(from, from.slice(0, 4) === to.slice(0, 4))} – ${formatDay(to)}`;
  }
  return from ? `Added since ${formatDay(from)}` : `Added until ${formatDay(to!)}`;
}

/** A date added filter as the Filters panel's Date added line shows it, e.g. "Last 30 days" or "Since 3 Dec 2026". */
export function dateSummary(f: DateFilter | null): string {
  if (!f) return '';
  if ('preset' in f) return DATE_PRESETS.find((p) => p.value === f.preset)?.label ?? f.preset;
  const token = dateToken(f);
  if (!token) return '';
  const label = dateLabel(token.slice(token.indexOf(':') + 1)).replace(/^Added:? /, '');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** What a Filters panel line shows for its values in use: "PNG, −GIF" (excluded ones marked with a minus). */
export function summarize(parts: readonly { label: string; state: FilterState }[]): string {
  return parts
    .filter((p) => p.state)
    .map((p) => (p.state === 'exc' ? '\u2212' + p.label : p.label))
    .join(', ');
}

const TYPE_PREFIXES: Record<string, TagType> = {
  artist: 'artist',
  series: 'series',
  character: 'character',
  char: 'character',
  general: 'general',
  meta: 'meta',
};

/** Split on whitespace, keeping backslash-escaped characters. */
export function tokenize(text: string): string[] {
  return text.split(/(?<!\\)\s+/).map((t) => t.trim()).filter(Boolean);
}

export interface Parsed {
  /** Filter tokens, normalised. */
  tokens: string[];
  /** Plain words, searched as text (see text.ts). */
  text: string[];
  /** A `sort:` token if one was typed (the list keeps sort separately). */
  sort: string | null;
}

/**
 * Split typed search text into filters and plain words. `clothing:scarf`
 * (a custom category name as prefix) and `tag:scarf` become the plain tag
 * `scarf`, since the server only knows the built-in type prefixes.
 *
 * With `plainText` (the main search bar), plain words are text to search
 * for and `-word` still excludes the tag `word`; otherwise, as in saved
 * smart folder queries, plain words are tags.
 */
export function parseInput(text: string, categories: string[] = [], { plainText = false } = {}): Parsed {
  const cats = new Set(categories.map((c) => c.toLowerCase()));
  let sort: string | null = null;
  const tokens: string[] = [];
  const words: string[] = [];
  for (const raw of tokenize(text)) {
    // A filter still being typed (`-`, `artist:`) is neither text nor a filter yet.
    if (plainText && /^-?([a-z][a-z-]*:)?$/i.test(raw)) continue;
    const neg = raw.startsWith('-') ? '-' : '';
    const body = neg ? raw.slice(1) : raw;
    const m = /^([a-z][a-z-]*):(.+)$/i.exec(body);
    if (m) {
      const key = m[1]!.toLowerCase();
      const value = m[2]!;
      if (key === 'sort') {
        sort = `sort:${value}`;
        continue;
      }
      if (key === 'tag' || (cats.has(key) && !(key in TYPE_PREFIXES))) {
        tokens.push(neg + value);
        continue;
      }
      tokens.push(neg + key + ':' + value);
      continue;
    }
    if (neg || !plainText) tokens.push(raw);
    else words.push(...raw.replace(/\\(.)/g, '$1').split(/\s+/).filter(Boolean));
  }
  return { tokens, text: words, sort };
}

/** Merge new tokens into existing ones; single-valued filters replace. */
export function mergeTokens(existing: string[], added: string[]): string[] {
  const single = (t: string) => {
    const k = t.replace(/^-/, '').split(':')[0]!;
    // One included colour, shape, size and date; excluded ones stack.
    if (k === 'color' || k === 'colour') return t.startsWith('-') ? null : 'color';
    if (isExtKey(k)) return t.startsWith('-') ? '-ext' : 'ext';
    const list = LIST_ALIASES[k];
    if (list) return t.startsWith('-') ? '-' + list : list;
    if (k === 'site') return t.startsWith('-') ? '-site' : 'site';
    if (k === 'source-count' && !t.startsWith('-')) return 'source-count';
    if (DATE_KEYS.includes(k)) return t.startsWith('-') ? null : 'date';
    if (t === SHAPES.landscape.token || t === SHAPES.portrait.token || t === SHAPES.square.token) return 'shape';
    if (Object.values(SIZES).some((s) => s.token === t)) return 'size';
    return null;
  };
  let out = [...existing];
  for (const t of added) {
    const k = single(t);
    const plain = t.replace(/^-/, '');
    out = out.filter((e) => e.replace(/^-/, '') !== plain && (k === null || single(e) !== k));
    out.push(t);
  }
  return out;
}

export interface Chip {
  token: string;
  label: string;
  /** CSS colour for the chip text. */
  color: string;
  negated: boolean;
  /** For colour filters: the colour, shown as a swatch. */
  swatch?: string;
  /** An icon shown before the label. */
  icon?: 'folder' | 'user';
}

export const TAG_COLOR: Record<TagType, string> = {
  artist: 'var(--tag-artist)',
  series: 'var(--tag-series)',
  character: 'var(--tag-character)',
  general: 'var(--tag-general)',
  meta: 'var(--tag-meta)',
};

/** How a token reads as a chip; a negated one shows the same label, marked by its red border. `tagTypes` colours known tag names. */
export function chipFor(token: string, tagTypes: ReadonlyMap<string, TagType> = new Map(), names: ChipNames = {}): Chip {
  const negated = token.startsWith('-');
  const body = negated ? token.slice(1) : token;
  const find = <T extends Record<string, { token: string; label: string }>>(o: T) => Object.values(o).find((v) => v.token === body);
  const known = find(SHAPES) ?? find(SIZES) ?? find(FLAGS) ?? find(SOURCE_FLAGS) ?? (UNFILED.token === body ? UNFILED : undefined);
  if (known) return { token, label: known.label, color: 'var(--text-2)', negated };
  const m = /^([a-z][a-z-]*):(.+)$/i.exec(body);
  if (m) {
    const key = m[1]!.toLowerCase();
    const value = m[2]!.replace(/\\(.)/g, '$1');
    if (key === 'color' || key === 'colour') {
      const c = parseColorToken(body);
      if (c) {
        const tol = c.tolerance === DEFAULT_TOLERANCE ? '' : ` ±${c.tolerance}`;
        return { token, label: (c.name ?? c.hex) + tol, color: 'var(--text-2)', negated, swatch: c.hex };
      }
      return { token, label: `colour: ${value}`, color: 'var(--text-2)', negated };
    }
    if (DATE_KEYS.includes(key)) return { token, label: dateLabel(value), color: 'var(--text-2)', negated };
    if (isExtKey(key)) {
      const label = parseExtToken(body)!.map((e) => FILE_TYPES.find((f) => f.exts.length === 1 && f.exts[0] === e)?.label ?? e.toUpperCase());
      return { token, label: label.join(', ') + ' files', color: 'var(--text-2)', negated };
    }
    const folders = parseListToken(body, 'folder-tree');
    if (folders) {
      const label = folders.map((id) => names.folders?.get(Number(id)) ?? (names.folders ? 'Deleted folder' : `Folder ${id}`));
      return { token, label: label.join(', '), color: 'var(--text-2)', negated, icon: 'folder' };
    }
    const users = parseListToken(body, 'uploader');
    if (users) return { token, label: `Uploaded by ${users.join(', ')}`, color: 'var(--text-2)', negated, icon: 'user' };
    if (key === 'site') return { token, label: `Source: ${parseSiteToken(body)!.map(siteLabel).join(', ')}`, color: 'var(--text-2)', negated };
    const type = TYPE_PREFIXES[key];
    if (type) return { token, label: value, color: TAG_COLOR[type], negated };
    return { token, label: `${key}: ${value}`, color: 'var(--text-2)', negated };
  }
  const name = body.replace(/\\(.)/g, '$1');
  const type = tagTypes.get(name.toLowerCase());
  return { token, label: name, color: type ? TAG_COLOR[type] : 'var(--text-2)', negated };
}

/** Escape a tag name for use as a search token. */
export function tagToken(name: string): string {
  return name.replace(/([:\-\\*,])/g, '\\$1').replace(/^\\-/, '\\-');
}
