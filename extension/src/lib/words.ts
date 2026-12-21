/** The phrases a save's result is told in, shared by the page message, the saves list and notifications. */

const images = (n: number) => `${n} image${n === 1 ? '' : 's'}`;

/** "Saved 3 images to Inbox", "Stopped after saving 1 image". */
export function savedTitle(n: number, opts: { where?: string; stopped?: boolean } = {}): string {
  if (opts.stopped) return `Stopped after saving ${images(n)}`;
  return opts.where ? `Saved ${images(n)} to ${opts.where}` : `Saved ${images(n)}`;
}

/** What didn't become a new item: "2 already in your library", "1 couldn't be saved". */
export function notSaved(already: number, failed: number): string[] {
  const parts: string[] = [];
  if (already) parts.push(`${already} already in your library`);
  if (failed) parts.push(`${failed} couldn't be saved`);
  return parts;
}
