import { mediaUrl, thumbSrc } from '@/lib/media';
import { extOf, fileName, type ShareItem } from './share';

/*
 * Handing original files to Android's share sheet. Two rules of the browser
 * shape this file:
 * - it opens the share sheet only within about five seconds of a tap, and
 *   large originals take longer to load, so the sheet may need a second tap;
 * - Chrome takes at most 10 files and 50 MB at a time, and only file types it
 *   knows (chromium: blink/renderer/modules/webshare), so a larger share goes
 *   out in parts.
 */

/** What sharing needs to know about an item, and what the sheet shows of it. */
export type ShareOutItem = ShareItem & { thumbnailUrl?: string | null; canvasWidth?: number; canvasHeight?: number };

/** The most items one share takes; above it there is the zip. */
export const MAX_SHARED = 20;
export const PART_FILES = 10;
export const PART_BYTES = 50 * 1024 * 1024;

/** The image types of Pinako that Chrome agrees to share. */
const SHAREABLE = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/avif']);

let supported: boolean | undefined;
/** Whether this browser can share files: Chrome on Android over HTTPS can, plain HTTP can't. */
export function canShareFiles() {
  supported ??=
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    !!navigator.canShare?.({ files: [new File([''], 'image.png', { type: 'image/png' })] });
  return supported;
}

/** The top of a sheet about one item: its name, format, size and thumbnail. */
export function itemHeader(item: ShareOutItem) {
  const size = item.canvasWidth && item.canvasHeight ? ` · ${item.canvasWidth} × ${item.canvasHeight}` : '';
  return { title: fileName(item).replace(/\.[^.]+$/, ''), detail: `${extOf(item.mimeType).toUpperCase()}${size}`, image: item.thumbnailUrl ? thumbSrc(item.thumbnailUrl) : undefined };
}

export interface ShareSource {
  url: string;
  name: string;
  type: string;
  /** The image inside a drawing program's file, which can't be shared itself. */
  preview: boolean;
}

/** The file to share for an item, or null if the browser would refuse it. */
export function shareSource(item: ShareItem): ShareSource | null {
  if (SHAREABLE.has(item.mimeType)) return { url: mediaUrl(item.contentUrl), name: fileName(item), type: item.mimeType, preview: false };
  if (item.previewUrl && item.previewUrl !== item.contentUrl)
    return { url: mediaUrl(item.previewUrl), name: `${fileName(item).replace(/\.[^.]+$/, '')}.png`, type: 'image/png', preview: true };
  return null;
}

/** Splits files, in order, into parts the browser takes in one go. */
export function shareParts<T extends { size: number }>(files: T[], maxFiles = PART_FILES, maxBytes = PART_BYTES): T[][] {
  const parts: T[][] = [];
  let bytes = 0;
  for (const file of files) {
    const part = parts.at(-1);
    if (part && part.length < maxFiles && bytes + file.size <= maxBytes) {
      part.push(file);
      bytes += file.size;
    } else {
      parts.push([file]);
      bytes = file.size;
    }
  }
  return parts;
}

/** The file is larger than the browser shares. */
export class TooLargeError extends Error {}

/** Loads a file, reporting how much of it is here (0 to 1). */
export async function loadShareFile(source: ShareSource, signal: AbortSignal, onProgress: (done: number) => void): Promise<File> {
  const res = await fetch(source.url, { signal });
  if (!res.ok || !res.body) throw new Error(`Could not load the file (${res.status})`);
  const size = Number(res.headers.get('Content-Length')) || 0;
  let loaded = 0;
  const counted = res.body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      start() {
        if (size > PART_BYTES) throw new TooLargeError();
      },
      transform(chunk, out) {
        loaded += chunk.byteLength;
        if (loaded > PART_BYTES) throw new TooLargeError();
        if (size) onProgress(Math.min(1, loaded / size));
        out.enqueue(chunk);
      },
    }),
  );
  const blob = await new Response(counted).blob();
  onProgress(1);
  return new File([blob], source.name, { type: source.type });
}

export type ShareResult = 'shared' | 'cancelled' | 'refused' | 'failed';

/** Opens Android's share sheet. "refused" is mostly a tap that is too long ago. */
export async function openShareSheet(files: File[]): Promise<ShareResult> {
  try {
    await navigator.share({ files });
    return 'shared';
  } catch (e) {
    const { name, message } = e as DOMException;
    if (name === 'NotAllowedError') return 'refused';
    // Chrome calls its own failures an AbortError too.
    return name === 'AbortError' && !/fail|error/i.test(message) ? 'cancelled' : 'failed';
  }
}

let request: ShareOutItem[] | null = null;
const listeners = new Set<() => void>();
function setRequest(next: ShareOutItem[] | null) {
  request = next;
  listeners.forEach((l) => l());
}
export const shareRequest = {
  get: () => request,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  clear: () => setRequest(null),
};

/** Share the items' files. `ShareOut`, in the app shell, does the rest. */
export const shareItems = (items: ShareOutItem[]) => setRequest([...items]);
