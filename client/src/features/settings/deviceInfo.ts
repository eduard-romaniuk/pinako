import type { UserToken } from '@/api/types';

/** The note the web client gives its sign-ins (api/auth.ts). */
export const WEB_CLIENT_NOTE = 'Pinako web client';
/** The note the browser extension gives its sign-in (extension/src/lib/api.ts). */
export const EXTENSION_NOTE = 'Pinako browser extension';

export type DeviceKind = 'desktop' | 'phone' | 'script' | 'extension';

/** "Firefox on Windows", "Safari on iPhone", ... from a User-Agent; no library needed. */
export function describeAgent(ua: string | null | undefined): { label: string; kind: DeviceKind } {
  if (!ua) return { label: 'Unknown browser', kind: 'desktop' };
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? 'Edge'
    : /OPR\/|Opera/.test(ua)
      ? 'Opera'
      : /Vivaldi\//.test(ua)
        ? 'Vivaldi'
        : /SamsungBrowser\//.test(ua)
          ? 'Samsung Internet'
          : /Firefox\/|FxiOS\//.test(ua)
            ? 'Firefox'
            : /Chrome\/|CriOS\//.test(ua)
              ? 'Chrome'
              : /Safari\//.test(ua) && /Version\//.test(ua)
                ? 'Safari'
                : null;
  const system = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'macOS'
            : /CrOS/.test(ua)
              ? 'ChromeOS'
              : /Linux/.test(ua)
                ? 'Linux'
                : null;
  const kind: DeviceKind = /iPhone|Android.*Mobile|Mobile Safari|iPad|Android/.test(ua) ? 'phone' : 'desktop';
  if (!browser) return { label: system ? `Unknown browser on ${system}` : 'Unknown browser', kind };
  return { label: system ? `${browser} on ${system}` : browser, kind };
}

/** A sign-in the web client or the browser extension made, or a token for a script or app. */
export function describeToken(t: Pick<UserToken, 'note' | 'userAgent'>): { label: string; kind: DeviceKind } {
  if (t.note === EXTENSION_NOTE) {
    const agent = describeAgent(t.userAgent);
    return { label: t.userAgent ? `Browser extension · ${agent.label}` : 'Browser extension', kind: 'extension' };
  }
  if (t.note !== WEB_CLIENT_NOTE) return { label: 'Script or app', kind: 'script' };
  return describeAgent(t.userAgent);
}

/** This device first, then the most recently used. */
export function orderDevices<T extends Pick<UserToken, 'current' | 'lastUsageTime' | 'creationTime'>>(tokens: T[]): T[] {
  const used = (t: T) => new Date(t.lastUsageTime ?? t.creationTime).getTime();
  return [...tokens].sort((a, b) => Number(b.current) - Number(a.current) || used(b) - used(a));
}

/** Used in the last 5 minutes (the server writes uses at most that often). */
export const isActiveNow = (lastUsageTime: string | null, now = Date.now()) => !!lastUsageTime && now - new Date(lastUsageTime).getTime() < 5 * 60_000 + 30_000;
