import { describe, expect, it } from 'vitest';
import { badge, versionTitle, type UpdateStatus } from './api';

const status = (over: Partial<UpdateStatus> = {}): UpdateStatus => ({
  enabled: true,
  version: '1.2.0',
  releaseTime: null,
  latest: '1.2.0',
  missing: [],
  checkedAt: '2026-12-22T09:00:00',
  triedAt: '2026-12-22T09:00:00',
  error: null,
  ...over,
});
const release = (version: string) => ({ version, time: '2026-12-22T09:00:00Z', changes: [], upgradeNotes: [] });

describe('badge', () => {
  it('names the newest missing version', () => {
    expect(badge(status({ latest: '2.0.0', missing: [release('2.0.0'), release('1.3.0')] }))).toEqual({ kind: 'update', text: '2.0.0 is available' });
  });
  it('says when nothing is missing', () => {
    expect(badge(status())).toEqual({ kind: 'ok', text: 'Up to date' });
  });
  it('claims nothing without an answer, a version or with checks off', () => {
    expect(badge(status({ latest: null }))).toBeNull();
    expect(badge(status({ version: null }))).toBeNull();
    expect(badge(status({ enabled: false }))).toBeNull();
  });
});

describe('versionTitle', () => {
  it('names the version or a development build', () => {
    expect(versionTitle('1.2.0')).toBe('Pinako 1.2.0');
    expect(versionTitle(null)).toBe('Development build');
  });
});
