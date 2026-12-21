/** Only web addresses open when clicked; anything else is plain text. */
export const isLink = (source: string) => /^https?:\/\/\S+$/i.test(source);

const ADDRESS = /^(?:[a-z\d-]+\.)+([a-z]{2,})(?::\d+)?([/?#]\S*)?$/i;
const FILE_EXTENSION = /^(png|jpe?g|gif|webp|avif|heic|bmp|tiff?|svg|psd|psb|clip|kra|xcf|pdf|epub|cbz|cbr|zip|txt)$/i;

/** Whether the text is a web address without its https://, and not a file name. */
const isBareAddress = (text: string) => {
  const m = ADDRESS.exec(text);
  return !!m && (!!m[2] || !FILE_EXTENSION.test(m[1]!));
};

/** One source as it is saved: single spaces, and https:// in front of a bare address. */
export const normalizeSource = (text: string) => {
  const t = text.trim().replace(/\s+/g, ' ');
  return isBareAddress(t) ? `https://${t}` : t;
};

/** The sources in typed or pasted text: one per line, and each link of a line made only of links. */
export function splitSources(text: string): string[] {
  const found = text.split(/\r?\n/).flatMap((line) => {
    const words = line.split(/\s+/).filter(Boolean);
    return words.every((w) => isLink(w) || isBareAddress(w)) ? words : [line];
  });
  return [...new Set(found.map(normalizeSource).filter(Boolean))];
}

/** A link without its scheme, www. and closing slash; other text as it is. */
export const sourceLabel = (source: string) =>
  isLink(source) ? source.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') : source;

/** The list with one source replaced by others, leaving out the ones it already has. */
export function replaceSource(sources: string[], old: string, next: string[]): string[] {
  const at = sources.indexOf(old);
  if (at < 0) return [...new Set([...sources, ...next])];
  const others = sources.filter((x) => x !== old);
  const fresh = next.filter((x) => !others.includes(x));
  return [...others.slice(0, at), ...fresh, ...others.slice(at)];
}
