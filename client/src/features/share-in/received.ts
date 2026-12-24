import { linksIn } from '@/features/upload/store';

/*
 * What other apps share to the installed Pinako. The browser sends it to
 * public/share-worker.js, which puts it aside in the browser's cache storage
 * and opens /share?id=...
 */

/** The name share-worker.js uses too. */
const SHARES = 'pinako.shares';

export interface Received {
  files: File[];
  links: string[];
}

/** Lets this browser receive shares. Without HTTPS there are no workers, and nothing to do. */
export function registerShareWorker() {
  navigator.serviceWorker?.register('/share-worker.js', { updateViaCache: 'none' }).catch(() => {});
}

const addressOf = (id: string) => `/share?id=${encodeURIComponent(id)}`;

/** The share with this id, or null when it was saved, cancelled or never arrived. */
export async function readShare(id: string): Promise<Received | null> {
  try {
    const found = await (await caches.open(SHARES)).match(addressOf(id));
    return found ? readForm(await found.formData()) : null;
  } catch {
    return null;
  }
}

export async function forgetShare(id: string) {
  try {
    await (await caches.open(SHARES)).delete(addressOf(id));
  } catch {
    /* no storage, nothing kept */
  }
}

/** Android has no field for links: apps put them into the text, or the title. */
export function readForm(form: FormData): Received {
  const files = form.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
  const text = ['url', 'text', 'title'].map((name) => form.get(name)).filter((v) => typeof v === 'string');
  return { files: files.map(withKnownType), links: linksIn(text.join('\n')) };
}

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  heif: 'image/heif',
};

/** Some apps give a type of their own making, such as image/jpg or image/*: the name knows better. */
function withKnownType(file: File): File {
  const type = file.type === 'image/jpg' ? 'image/jpeg' : TYPES[file.name.split('.').at(-1)!.toLowerCase()];
  return type && type !== file.type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}
