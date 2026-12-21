import { useSyncExternalStore } from 'react';

/** The signed-in user's name and API token, kept in browser storage. */
export interface Session {
  user: string;
  token: string;
  tokenVersion: number;
}

const KEY = 'pinako.session';
let current: Session | null = read();
const listeners = new Set<() => void>();

function read(): Session | null {
  try {
    const raw = localStorage.getItem(KEY) ?? sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function getSession(): Session | null {
  return current;
}

/** Whether the session outlives the browser ("Stay signed in"). */
export function isRemembered(): boolean {
  return localStorage.getItem(KEY) !== null;
}

/**
 * Follow signing in and out in other tabs. Only remembered sessions are
 * shared between tabs.
 */
export function onStorageChange(e: Pick<StorageEvent, 'key'>) {
  // a null key means the whole storage was cleared
  if (e.key !== null && e.key !== KEY) return;
  if (sessionStorage.getItem(KEY)) return;
  const before = current;
  current = read();
  if (before?.token === current?.token) return;
  // Someone else's library state must not stay on screen.
  if (before && current && before.user !== current.user) window.location.reload();
  else listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') window.addEventListener('storage', onStorageChange);

export function setSession(session: Session | null, remember = true) {
  current = session;
  localStorage.removeItem(KEY);
  sessionStorage.removeItem(KEY);
  if (session) (remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(session));
  listeners.forEach((l) => l());
}

/** Keep the sign-in after a rename: the token stays, the name in it changes. */
export function renameSession(user: string) {
  if (!current) return;
  setSession({ ...current, user }, isRemembered());
}

/** Called after every sign-in or sign-out, in this tab or another. */
export function subscribeSession(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSession(): Session | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}
