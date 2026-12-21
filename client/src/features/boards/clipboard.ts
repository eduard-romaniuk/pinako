import type { Snippet } from './doc';

const KEY = 'pinako.board.clipboard';

interface Stored {
  /** The text that went to the system clipboard with the elements, to tell our copy from a later one. */
  text: string;
  elements: Snippet[];
}

/** Links to the items among copied elements, one per line: what other apps get from Ctrl C. */
export function linksText(elements: readonly Snippet[], base: string): string {
  const ids = [...new Set(elements.flatMap((e) => (e.item !== undefined ? [e.item] : [])))];
  return ids.map((id) => new URL(`/item/${id}`, base).href).join('\n');
}

/** Item ids in pasted text: links to this Pinako's item pages (a link per line, or separated by spaces). */
export function itemIdsIn(text: string, origin: string): number[] {
  const ids: number[] = [];
  for (const word of text.split(/\s+/)) {
    let url: URL;
    try {
      url = new URL(word);
    } catch {
      return [];
    }
    const m = /^\/item\/(\d+)\/?$/.exec(url.pathname);
    if (url.origin !== origin || !m) return [];
    ids.push(Number(m[1]));
  }
  return ids;
}

export function storeElements(elements: Snippet[], text: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ text, elements } satisfies Stored));
  } catch {
    /* storage full or blocked: copy still reaches the system clipboard */
  }
}

/** The copied elements, if the system clipboard still holds the text that came with them (or `text` is null: don't check). */
export function storedElements(text: string | null): Snippet[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null;
    if (!v || !Array.isArray(v.elements)) return [];
    if (text !== null && text.trim() !== v.text.trim()) return [];
    return v.elements.filter((e) => e && typeof e === 'object' && Number.isFinite(e.x) && Number.isFinite(e.y));
  } catch {
    return [];
  }
}
