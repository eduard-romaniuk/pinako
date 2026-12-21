/** Helpers for Settings → Auto-tagging. */

export interface Limits {
  min: number;
  confirm: number;
}

export interface Thresholds {
  general: Limits;
  character: Limits;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  general: { min: 0.35, confirm: 0.6 },
  character: { min: 0.75, confirm: 0.9 },
};

/** 0.35 → 35; the tagger stores 0–1, the page shows percent. */
export const toPercent = (v: number) => Math.round(v * 1000) / 10;
export const fromPercent = (v: number) => Math.round(v * 10) / 1000;

/** Reads "35", "35 %" or "35%" as a number, or null. */
export function parsePercent(text: string): number | null {
  const t = text.replace('%', '').trim();
  if (!t) return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Why a Drop/Confirm pair (in percent) can't be saved, or null. */
export function limitsProblem(min: number | null, confirm: number | null, low = 'Drop under'): string | null {
  if (min == null || confirm == null) return 'Enter a number.';
  if (min < 0 || min > 100 || confirm < 0 || confirm > 100) return 'Use 0 to 100 %.';
  if (confirm < min) return `Confirm from can't be lower than ${low}.`;
  return null;
}

/** Widths in percent of the Dropped / To review / Added parts of the bar. */
export function bandShares(l: Limits) {
  const drop = toPercent(l.min);
  const review = Math.max(0, toPercent(l.confirm) - drop);
  return { dropped: drop, review, added: Math.max(0, 100 - drop - review) };
}

const lower = (s: string) => s.toLowerCase();

/** Is this allow/block entry a whole category (by name, any case)? */
export const isCategory = (name: string, categories: string[]) => categories.map(lower).includes(lower(name));

/** Entries in both lists; block wins, so they get a warning. */
export function inBoth(allow: string[], block: string[]): Set<string> {
  const blocked = new Set(block.map(lower));
  return new Set(allow.filter((x) => blocked.has(lower(x))).map(lower));
}

/** Tag names as the tagger writes them: lower case, _ for spaces. */
export const normalizeTag = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '_');

/** Adds an entry to an allow/block list once; categories keep their case. */
export function addEntry(list: string[], raw: string, categories: string[]): string[] {
  const name = raw.trim();
  if (!name) return list;
  const entry = isCategory(name, categories) ? categories.find((c) => lower(c) === lower(name))! : normalizeTag(name);
  return list.some((x) => lower(x) === lower(entry)) ? list : [...list, entry];
}

/** Why a rename can't be saved, or null. */
export function aliasProblem(from: string, to: string, tagNameRegex: string): string | null {
  if (!normalizeTag(from) || !normalizeTag(to)) return 'Fill in both names.';
  try {
    if (tagNameRegex && !new RegExp(tagNameRegex).test(normalizeTag(to))) return `${normalizeTag(to)} isn't a valid tag name.`;
  } catch {
    // the server checks it
  }
  return null;
}

/** "Key set · checked 20 Dec, 87 searches left today". */
export function keyStatusText(set: boolean, check: { checkedAt: string; dailyRemaining: number | null } | null, formatDate: (iso: string) => string): string {
  if (!set) return 'No key';
  if (!check) return 'Key set';
  const left = check.dailyRemaining == null ? '' : `, ${check.dailyRemaining} searches left today`;
  return `Key set · checked ${formatDate(check.checkedAt)}${left}`;
}
