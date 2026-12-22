import type { FoundImage } from '../lib/messages';

export const MAX_IMAGES = 300;
/** Smaller than this on both sides is hidden in Pick images until asked for. */
export const SMALL = 200;

const IMAGE_FILE = /\.(avif|bmp|gif|jpe?g|jfif|png|webp)(?:[?#]|$)/i;

export function absolute(url: string, base: string): string | null {
  try {
    const u = new URL(url.trim(), base);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
    if (u.protocol === 'data:' && /^data:image\/(png|jpe?g|webp|gif|avif)/i.test(u.href)) return u.href;
    return null;
  } catch {
    return null;
  }
}

/** The biggest candidate of a srcset: widest "w", else highest "x". */
export function largestFromSrcset(srcset: string, base: string): string | null {
  let best: { url: string; size: number } | null = null;
  for (const part of srcset.split(/,\s+(?=\S)/)) {
    const [raw, descriptor = '1x'] = part.trim().split(/\s+/);
    if (!raw) continue;
    const url = absolute(raw, base);
    if (!url) continue;
    const n = parseFloat(descriptor);
    const size = descriptor.endsWith('w') ? n : (Number.isFinite(n) ? n : 1) * 1e-3; // any "w" beats any "x"
    if (!best || size > best.size) best = { url, size };
  }
  return best?.url ?? null;
}

export function isImageFile(url: string): boolean {
  try {
    const u = new URL(url);
    return !u.pathname.toLowerCase().endsWith('.svg') && IMAGE_FILE.test(u.pathname);
  } catch {
    return false;
  }
}

/** One entry per address, in page order, keeping the biggest known size and the first link. */
export function mergeFound(list: readonly FoundImage[]): FoundImage[] {
  const byUrl = new Map<string, FoundImage>();
  for (const f of list) {
    const had = byUrl.get(f.url);
    if (!had) byUrl.set(f.url, { ...f });
    else {
      const bigger = f.width * f.height > had.width * had.height;
      byUrl.set(f.url, { ...had, ...(bigger ? { width: f.width, height: f.height } : {}), link: had.link ?? f.link });
    }
  }
  return [...byUrl.values()];
}

/** The link an image sits in (a thumbnail's post), unless it leads back to the page or is the image itself. */
export function linkAround(el: Element, image: string, doc: Document): string | undefined {
  const a = el.closest('a[href]') as HTMLAnchorElement | null;
  const url = a && absolute(a.href, doc.baseURI);
  if (!url || url.startsWith('data:')) return undefined;
  const bare = (u: string) => u.split('#')[0];
  if (bare(url) === bare(doc.URL) || url === image) return undefined;
  return url;
}

export function isSmall(f: FoundImage): boolean {
  return f.width > 0 && f.height > 0 && f.width < SMALL && f.height < SMALL;
}

/** Highest resolution first; the same resolution stays in page order, and unknown sizes go last. */
export function byResolution(list: readonly FoundImage[]): FoundImage[] {
  return [...list].sort((a, b) => b.width * b.height - a.width * a.height);
}

const CSS_URL = /url\(\s*(['"]?)(.*?)\1\s*\)/g;

/** Every image on the page: img (biggest srcset entry), picture sources, links to image files and CSS backgrounds. */
export function collectFrom(doc: Document): FoundImage[] {
  const base = doc.baseURI;
  const out: FoundImage[] = [];
  for (const img of Array.from(doc.images)) {
    const best = (img.srcset && largestFromSrcset(img.srcset, base)) || absolute(img.currentSrc || img.src, base);
    if (!best || best.toLowerCase().includes('.svg')) continue;
    // with a srcset, naturalWidth is scaled by the chosen candidate's density: measure the file instead
    const known = !img.srcset && best === absolute(img.currentSrc || img.src, base);
    out.push({ url: best, link: linkAround(img, best, doc), width: known ? img.naturalWidth : 0, height: known ? img.naturalHeight : 0 });
  }
  for (const source of Array.from(doc.querySelectorAll<HTMLSourceElement>('picture source[srcset]'))) {
    const best = largestFromSrcset(source.srcset, base);
    if (best && !/^image\/svg/i.test(source.type)) out.push({ url: best, link: linkAround(source, best, doc), width: 0, height: 0 });
  }
  for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
    const url = absolute(a.href, base);
    if (url && isImageFile(url)) out.push({ url, width: 0, height: 0 });
  }
  const view = doc.defaultView;
  if (view) {
    const all = doc.body ? doc.body.getElementsByTagName('*') : [];
    for (let i = 0; i < all.length && i < 5000; i++) {
      const bg = view.getComputedStyle(all[i]!).backgroundImage;
      if (!bg || bg === 'none') continue;
      for (const m of bg.matchAll(CSS_URL)) {
        const url = m[2] && absolute(m[2], base);
        if (url && !url.toLowerCase().includes('.svg')) out.push({ url, width: 0, height: 0 });
      }
    }
  }
  return mergeFound(out).slice(0, MAX_IMAGES);
}

/** Load the images whose size isn't known, to learn it (3 s each at most). */
export async function measure(list: FoundImage[]): Promise<FoundImage[]> {
  return Promise.all(
    list.map((f) =>
      f.width && f.height
        ? f
        : new Promise<FoundImage>((resolve) => {
            const img = new Image();
            const done = () => resolve({ ...f, width: img.naturalWidth, height: img.naturalHeight });
            const timer = setTimeout(done, 3000);
            img.onload = img.onerror = () => {
              clearTimeout(timer);
              done();
            };
            img.referrerPolicy = 'no-referrer-when-downgrade';
            img.src = f.url;
          }),
    ),
  );
}
