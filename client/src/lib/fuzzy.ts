/**
 * Fuzzy matching for find boxes. Mirrors the server's tag suggestion tiers
 * (server/pinako/func/tag_suggestions.py) so highlights agree with ranking.
 *
 * Tiers, best first: 1 exact, 2 prefix, 3 start of a word, 4 anywhere,
 * 5 letters in order (2+ characters), 6 typo by trigram similarity
 * (3+ characters, no highlight).
 */

export type FuzzyTier = 1 | 2 | 3 | 4 | 5 | 6;

export interface FuzzyMatch {
  tier: FuzzyTier;
  /** Higher is better, only meaningful inside a tier. */
  score: number;
  /** Indexes of matched characters in the text, for highlighting. */
  positions: number[];
}

const SEPARATORS = new Set([' ', '_', '-', '(', '/', '.']);
const TYPO_SIMILARITY = 0.3;
const TYPO_WORD_SIMILARITY = 0.5;

const range = (start: number, length: number) => Array.from({ length }, (_, i) => start + i);
const isWordStart = (text: string, i: number) => i === 0 || SEPARATORS.has(text[i - 1]!);

const greedyFits = (needle: string, text: string, from: number) => {
  for (const ch of needle) {
    const at = text.indexOf(ch, from);
    if (at < 0) return false;
    from = at + 1;
  }
  return true;
};

/**
 * Letters in order. Each letter takes its first hit, unless that hit is in
 * the middle of a word and not next to the previous letter while a later
 * word start still leaves room for the rest ("mki" → Mockup iPhone).
 */
function inOrder(needle: string, text: string): number[] | null {
  if (!greedyFits(needle, text, 0)) return null;
  const positions: number[] = [];
  let from = 0;
  for (let n = 0; n < needle.length; n++) {
    const ch = needle[n]!;
    const rest = needle.slice(n + 1);
    let at = text.indexOf(ch, from);
    const prev = positions[positions.length - 1];
    if (!isWordStart(text, at) && !(prev !== undefined && at === prev + 1)) {
      for (let i = text.indexOf(ch, at + 1); i >= 0; i = text.indexOf(ch, i + 1)) {
        if (isWordStart(text, i) && greedyFits(rest, text, i + 1)) {
          at = i;
          break;
        }
      }
    }
    positions.push(at);
    from = at + 1;
  }
  return positions;
}

function trigrams(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of text.split(/[^\p{L}\p{N}]+/u)) {
    if (!word) continue;
    const padded = `  ${word} `;
    for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  }
  return out;
}

/** Trigram similarity like pg_trgm's similarity(): shared / all trigrams. */
export function similarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (!ta.size || !tb.size) return 0;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  return shared / (ta.size + tb.size - shared);
}

/** Like pg_trgm's word_similarity(): share of the needle's trigrams found in the best word. */
export function wordSimilarity(needle: string, text: string): number {
  const tn = trigrams(needle);
  if (!tn.size) return 0;
  let best = 0;
  for (const word of text.split(/[^\p{L}\p{N}]+/u)) {
    if (!word) continue;
    const tw = trigrams(word);
    let shared = 0;
    for (const t of tn) if (tw.has(t)) shared++;
    best = Math.max(best, shared / tn.size);
  }
  return best;
}

export function fuzzyMatch(rawNeedle: string, rawText: string): FuzzyMatch | null {
  const needle = rawNeedle.toLowerCase();
  const text = rawText.toLowerCase();
  if (!needle) return null;
  if (text === needle) return { tier: 1, score: 0, positions: range(0, needle.length) };
  if (text.startsWith(needle)) return { tier: 2, score: -text.length, positions: range(0, needle.length) };
  const at = text.indexOf(needle);
  if (at >= 0) {
    for (let i = at; i >= 0; i = text.indexOf(needle, i + 1)) {
      if (isWordStart(text, i)) return { tier: 3, score: -i, positions: range(i, needle.length) };
    }
    return { tier: 4, score: -at, positions: range(at, needle.length) };
  }
  if (needle.length >= 2) {
    const positions = inOrder(needle, text);
    if (positions) {
      let score = 0;
      positions.forEach((p, i) => {
        if (isWordStart(text, p)) score += 2;
        if (i && p === positions[i - 1]! + 1) score += 1;
      });
      score -= (positions[positions.length - 1]! - positions[0]!) / text.length;
      return { tier: 5, score, positions };
    }
  }
  if (needle.length >= 3) {
    const whole = similarity(needle, text);
    const word = wordSimilarity(needle, text);
    if (whole >= TYPO_SIMILARITY || word >= TYPO_WORD_SIMILARITY) {
      return { tier: 6, score: Math.max(whole, word), positions: [] };
    }
  }
  return null;
}

/** Items that match, best first; ties keep the given order. */
export function fuzzyFilter<T>(items: readonly T[], needle: string, text: (item: T) => string): { item: T; match: FuzzyMatch }[] {
  const out: { item: T; match: FuzzyMatch; i: number }[] = [];
  items.forEach((item, i) => {
    const match = fuzzyMatch(needle, text(item));
    if (match) out.push({ item, match, i });
  });
  out.sort((a, b) => a.match.tier - b.match.tier || b.match.score - a.match.score || a.i - b.i);
  return out.map(({ item, match }) => ({ item, match }));
}
