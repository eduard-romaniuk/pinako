import { describe, expect, it } from 'vitest';
import { describeAgent, describeToken, EXTENSION_NOTE, isActiveNow, orderDevices, WEB_CLIENT_NOTE } from './deviceInfo';

const UA = {
  firefoxWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

describe('describeAgent', () => {
  it('names the browser and system', () => {
    expect(describeAgent(UA.firefoxWin)).toEqual({ label: 'Firefox on Windows', kind: 'desktop' });
    expect(describeAgent(UA.chromeMac)).toEqual({ label: 'Chrome on macOS', kind: 'desktop' });
    expect(describeAgent(UA.safariIphone)).toEqual({ label: 'Safari on iPhone', kind: 'phone' });
    expect(describeAgent(UA.edgeWin).label).toBe('Edge on Windows');
    expect(describeAgent(UA.chromeAndroid)).toEqual({ label: 'Chrome on Android', kind: 'phone' });
    expect(describeAgent(UA.firefoxLinux).label).toBe('Firefox on Linux');
  });
  it('says so when it can’t tell', () => {
    expect(describeAgent(null).label).toBe('Unknown browser');
    expect(describeAgent('curl/8.0').label).toBe('Unknown browser');
  });
});

describe('describeToken', () => {
  it('shows tokens made for scripts as Script or app', () => {
    expect(describeToken({ note: 'backup script', userAgent: 'python-requests/2.31' })).toEqual({ label: 'Script or app', kind: 'script' });
    expect(describeToken({ note: null, userAgent: null }).kind).toBe('script');
    expect(describeToken({ note: WEB_CLIENT_NOTE, userAgent: UA.firefoxWin }).label).toBe('Firefox on Windows');
  });

  it('names the browser extension with its browser', () => {
    expect(describeToken({ note: EXTENSION_NOTE, userAgent: UA.edgeWin })).toEqual({ label: 'Browser extension · Edge on Windows', kind: 'extension' });
    expect(describeToken({ note: EXTENSION_NOTE, userAgent: null })).toEqual({ label: 'Browser extension', kind: 'extension' });
  });
});

describe('orderDevices', () => {
  it('puts this device first, then newest use', () => {
    const t = (id: string, current: boolean, lastUsageTime: string | null) => ({ id, current, lastUsageTime, creationTime: '2026-12-01T00:00:00Z' });
    const out = orderDevices([t('a', false, '2026-12-10T00:00:00Z'), t('b', false, '2026-12-19T00:00:00Z'), t('c', true, '2026-12-01T00:00:00Z'), t('d', false, null)]);
    expect(out.map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('isActiveNow', () => {
  it('counts the last five minutes', () => {
    const now = Date.parse('2026-12-20T10:00:00Z');
    expect(isActiveNow('2026-12-20T09:57:00Z', now)).toBe(true);
    expect(isActiveNow('2026-12-20T09:50:00Z', now)).toBe(false);
    expect(isActiveNow(null, now)).toBe(false);
  });
});
