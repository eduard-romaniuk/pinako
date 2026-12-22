/** Pinako's address as typed ("pinako.example.com:8080/") → its origin ("http://pinako.example.com:8080"). */
export function normalizeAddress(text: string): string {
  let raw = text.trim();
  if (!raw) throw new Error('Enter the address you open Pinako at.');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) raw = 'http://' + raw;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('This is not a web address.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Use an http:// or https:// address.');
  return url.origin;
}

/** The pattern a host permission needs for an origin. */
export function originPattern(origin: string): string {
  return origin + '/*';
}

export function isWebUrl(text: string | undefined | null): text is string {
  return !!text && /^https?:\/\//i.test(text);
}

/** "https://www.example.com/a/b?x" → "example.com/a/b?x", for short labels. */
export function shortUrl(text: string): string {
  try {
    const url = new URL(text);
    const host = url.host.replace(/^www\./, '');
    return host + (url.pathname === '/' ? '' : url.pathname) + url.search;
  } catch {
    return text;
  }
}

const IMAGE_EXT = /\.(avif|bmp|gif|heic|heif|jpe?g|jfif|png|webp)(?:[?#]|$)/i;

/** A link that points straight at an image file. */
export function isImageLink(text: string): boolean {
  try {
    return IMAGE_EXT.test(new URL(text).pathname);
  } catch {
    return false;
  }
}

/** Whether a page is on the given origin (Pinako's own pages). */
export function sameOrigin(url: string, origin: string): boolean {
  try {
    return new URL(url).origin === new URL(origin).origin;
  } catch {
    return false;
  }
}
