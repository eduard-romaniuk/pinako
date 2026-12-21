/** Where Pinako is and the sign-in the extension keeps (never the password). */
export interface Connection {
  origin: string;
  user: string;
  token: string;
  tokenVersion: number;
}

const KEY = 'connection';

export async function getConnection(): Promise<Connection | null> {
  const got = await chrome.storage.local.get(KEY);
  const c = got[KEY] as Connection | undefined;
  return c && c.origin && c.user && c.token ? c : null;
}

export async function setConnection(c: Connection | null): Promise<void> {
  if (c) await chrome.storage.local.set({ [KEY]: c });
  else await chrome.storage.local.remove(KEY);
}

/** Host access to every site: lets the browser download images itself. */
export const ALL_SITES: chrome.permissions.Permissions = { origins: ['<all_urls>'] };

export function hasAllSites(): Promise<boolean> {
  return chrome.permissions.contains(ALL_SITES);
}
