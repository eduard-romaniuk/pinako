import type { Item } from '@/api/types';
import { artFormat } from '@/lib/artFiles';
import { mediaUrl } from '@/lib/media';

/** What copying and dragging out need to know about an item. */
export type ShareItem = Pick<Item, 'id' | 'contentUrl' | 'mimeType' | 'type'> & { downloadName?: string; checksumMD5?: string; previewUrl?: string | null };

export const extOf = (mime: string) => artFormat(mime)?.ext.slice(1) ?? (mime.split('/')[1] ?? 'bin').replace('jpeg', 'jpg');

/** The file name for downloads and drag out, e.g. hiro_sato_rem_123.png. */
export const fileName = (item: ShareItem) => item.downloadName ?? `pinako_${item.id}.${extOf(item.mimeType)}`;

/** A full URL (other apps can't resolve paths relative to Pinako). */
export const absoluteUrl = (url: string, base = window.location.href) => new URL(mediaUrl(url), base).href;

/**
 * Reverse image search sites that fetch the image from its URL, so they only
 * work when Pinako is reachable from outside.
 */
export const SEARCH_SITES = [
  { label: 'Google Lens', address: 'https://lens.google.com/uploadbyurl?url=' },
  { label: 'Bing', address: 'https://www.bing.com/images/search?view=detailv2&iss=sbi&q=imgurl:' },
  { label: 'TinEye', address: 'https://tineye.com/search?url=' },
  { label: 'SauceNAO', address: 'https://saucenao.com/search.php?url=' },
  { label: 'IQDB', address: 'https://iqdb.org/?url=' },
] as const;

export type SearchSite = (typeof SEARCH_SITES)[number];

/** The address that searches a site for the image at `url`. */
export const searchHref = (site: SearchSite, url: string, base?: string) => site.address + encodeURIComponent(absoluteUrl(url, base));

/** Danbooru looks the file up by its checksum, so it needs no access to it. */
export const danbooruHref = (checksumMD5: string) => `https://danbooru.donmai.us/posts?tags=md5:${checksumMD5}`;

/** The item page's address, without the list it was opened from. */
export const itemLink = (id: number, base = window.location.href) => new URL(`/item/${id}`, base).href;

/**
 * Chromium's DownloadURL drag type, "mime:name:url": dropping it into
 * another app (Explorer, Krita, a chat) hands over the file itself.
 * The name can't hold a colon, which ends the name part.
 */
export const downloadUrlData = (mime: string, name: string, url: string) => `${mime}:${name.replace(/:/g, '_')}:${url}`;

/**
 * Let a drag carry the item's original file to other apps. Chromium
 * browsers drop the file; others pass the URL, which some apps accept.
 */
export function setDragOut(dt: DataTransfer, item: ShareItem) {
  const url = absoluteUrl(item.contentUrl);
  dt.setData('DownloadURL', downloadUrlData(item.mimeType, fileName(item), url));
  dt.setData('text/uri-list', url);
  dt.setData('text/plain', url);
}

/** Copying images needs the async clipboard, which only https or localhost has. */
export const canCopyImage = () =>
  typeof window !== 'undefined' && window.isSecureContext && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;

/** Whether this item's image can be copied: the clipboard works and it has an image. */
export const canCopy = (item: Pick<ShareItem, 'previewUrl'>) => canCopyImage() && item.previewUrl !== null;

export const copyImageUnavailable = 'Copying images needs Pinako on https or localhost';

export const copyImageLabel = (item: Pick<ShareItem, 'type'>) => (item.type === 'animation' ? 'Copy image (first frame)' : 'Copy image');

/**
 * The image as PNG, the one image type browsers can put on the clipboard.
 * Animated images give their first frame.
 */
async function pngOf(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load the image (${res.status})`);
  const blob = await res.blob();
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not convert the image to PNG'))), 'image/png'),
    );
  } finally {
    bitmap.close();
  }
}

/**
 * Put the item's image on the clipboard. The PNG is handed over as a
 * promise, so the click that started the copy still counts while a large
 * image loads and converts.
 */
export async function copyImage(item: ShareItem) {
  if (!canCopyImage()) throw new Error(copyImageUnavailable);
  if (item.previewUrl === null) throw new Error('This item has no image to copy');
  const url = mediaUrl(item.previewUrl ?? item.contentUrl);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngOf(url) })]);
}

export async function copyText(text: string) {
  if (!navigator.clipboard?.writeText) throw new Error('Copying needs Pinako on https or localhost');
  await navigator.clipboard.writeText(text);
}
