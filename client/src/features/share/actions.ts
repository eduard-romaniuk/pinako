import { post } from '@/api/client';
import { toast } from '@/components/ui/Toast';
import { mediaUrl } from '@/lib/media';
import { copyImage, copyText, fileName, itemLink, searchHref, type SearchSite, type ShareItem } from './share';

/** Copy the item's image, with toasts for progress and the result. */
export async function copyImageWithToast(item: ShareItem) {
  toast('Copying image…', 'info');
  try {
    await copyImage(item);
    toast(item.type === 'animation' ? 'First frame copied' : 'Image copied');
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}

export async function copyLinkWithToast(id: number) {
  try {
    await copyText(itemLink(id));
    toast('Link copied');
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}

/**
 * Search a site for the item's image. Files open only for people who are
 * signed in, so the site gets a link that works for a minute.
 */
export async function searchByImage(id: number, site: SearchSite) {
  // opened right away: browsers block tabs opened after waiting
  const tab = window.open('', '_blank');
  try {
    const { url } = await post<{ url: string }>(`/item/${id}/search-link`);
    if (!tab) throw new Error('The browser blocked the new tab');
    tab.opener = null;
    tab.location.href = searchHref(site, url);
  } catch (e) {
    tab?.close();
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}

/** Download the original file under its readable name. */
export function downloadItem(item: ShareItem) {
  const a = document.createElement('a');
  a.href = mediaUrl(item.contentUrl);
  a.download = fileName(item);
  document.body.appendChild(a);
  a.click();
  a.remove();
}
