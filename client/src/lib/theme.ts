import { useSyncExternalStore } from 'react';
import { readAccountPref, subscribeAccountPrefs, writeAccountPref } from './accountPrefs';

export type ThemeChoice = 'dark' | 'light' | 'system';
/**
 * The theme follows the account; this browser also keeps the last one shown,
 * so the sign-in screen (no account yet) looks the same.
 */
const KEY = 'pinako.theme';
const listeners = new Set<() => void>();
const media = window.matchMedia('(prefers-color-scheme: light)');

const valid = (v: unknown): v is ThemeChoice => v === 'dark' || v === 'light' || v === 'system';

export function getTheme(): ThemeChoice {
  const account = readAccountPref('theme');
  if (valid(account)) return account;
  const v = localStorage.getItem(KEY);
  return valid(v) ? v : 'dark';
}

export function applyTheme() {
  const choice = getTheme();
  const resolved = choice === 'system' ? (media.matches ? 'light' : 'dark') : choice;
  document.documentElement.dataset.theme = resolved;
  // Android's status bar over the installed app
  const bar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (bar) bar.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* storage blocked */
  }
}

export function setTheme(choice: ThemeChoice) {
  localStorage.setItem(KEY, choice);
  writeAccountPref('theme', choice);
  applyTheme();
  listeners.forEach((l) => l());
}

/** Re-apply when the account's theme arrives or changes on another device. */
export function followAccountTheme() {
  let last = getTheme();
  subscribeAccountPrefs(() => {
    const now = getTheme();
    if (now === last) return;
    last = now;
    applyTheme();
    listeners.forEach((l) => l());
  });
}

media.addEventListener('change', applyTheme);

export function useTheme(): ThemeChoice {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getTheme,
  );
}
