/**
 * The server's data_url defaults to the relative "data/", which would
 * resolve against the current route (/item/12/data/...). Make it absolute.
 */
export function mediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^(https?:)?\/\//.test(url) || url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:')) return url;
  return '/' + url;
}

/** What small thumbnails show for an item with no image. */
export const NO_PREVIEW_SRC =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#8d909a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect width="100%" height="100%" fill="#202126" stroke="none"/><g transform="translate(6 6) scale(.5)"><path d="M3 3l18 18M10.6 5H19a2 2 0 0 1 2 2v8.4M19 19H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2"/><circle cx="9" cy="9" r="2"/></g></svg>',
  );

/** A thumbnail's address, or a placeholder where the item has none. */
export const thumbSrc = (url: string | null | undefined): string => (url ? mediaUrl(url) : NO_PREVIEW_SRC);
