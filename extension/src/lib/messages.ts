import type { Target } from './send';

/** A picture found on a page, for Pick images. */
export interface FoundImage {
  url: string;
  /** The link around the image, such as the post a thumbnail in a list leads to. */
  link?: string;
  width: number;
  height: number;
}

/**
 * The picker's page can be framed by any site, so it only works with the
 * one-time key the extension opened it with: the key is the part of its
 * address after "#".
 */
export const pickerKey = (hash: string) => hash.replace(/^#/, '');

/** What the extension's pages and the content script ask the service worker. */
export type Request =
  | { type: 'send'; target: Target; tabId?: number }
  | { type: 'pick'; tabId: number }
  | { type: 'picker-images'; key: string }
  | { type: 'picker-saved'; urls: string[] }
  | { type: 'picker-save'; key: string; images: { url: string; link?: string }[]; folderId?: number; folderName?: string; tags: string[] }
  | { type: 'picker-close' }
  | { type: 'toast-action'; action: ToastAction['action']; sendId: string; itemId?: number }
  | { type: 'retry-pending' }
  | { type: 'deliver-now' }
  | { type: 'queue-changed' }
  | { type: 'save-stop'; id: string }
  | { type: 'save-more'; id: string }
  | { type: 'saves-clear' };

/** What the service worker tells the content script. */
export type ContentRequest =
  | { type: 'toast'; toast: Toast }
  | { type: 'collect' }
  | { type: 'open-picker'; url: string }
  | { type: 'close-picker' };

export interface ToastAction {
  label: string;
  action: 'open' | 'save-anyway' | 'save-rest' | 'stop' | 'allow' | 'connect' | 'restore';
  itemId?: number;
}

export interface Toast {
  /** One send's messages replace each other. */
  id: string;
  title: string;
  detail?: string;
  tone: 'busy' | 'ok' | 'warn' | 'bad';
  /** A data: URL of the item's thumbnail. */
  thumbnail?: string;
  actions?: ToastAction[];
  /** Stays until closed (errors), else fades after 5 s. */
  sticky?: boolean;
}
