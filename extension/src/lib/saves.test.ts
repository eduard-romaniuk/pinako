import { describe, expect, it } from 'vitest';
import { progressText, savesStore, visibleSaves, type SaveRecord } from './saves';

const rec = (id: string, extra: Partial<SaveRecord> = {}): SaveRecord => ({
  id,
  title: 'fangda',
  target: { page: 'https://danbooru.donmai.us/posts?tags=fangda' },
  count: 1,
  state: 'running',
  found: 0,
  checked: 0,
  saved: 0,
  already: 0,
  failed: 0,
  startedAt: 1000,
  ...extra,
});

function memory() {
  let data: SaveRecord[] = [];
  return { get: async () => data, set: async (l: SaveRecord[]) => void (data = l) };
}

describe('saves', () => {
  it('keeps updates made at the same time', async () => {
    const s = savesStore(memory());
    await s.put(rec('a'));
    await s.put(rec('b'));
    await Promise.all([s.update('a', { checked: 5 }), s.update('b', { checked: 7 }), s.update('a', { found: 20 })]);
    const list = await s.list();
    expect(list.map((r) => [r.id, r.found, r.checked])).toEqual([
      ['b', 0, 7],
      ['a', 20, 5],
    ]);
  });

  it('lists running saves first and hides old finished ones', () => {
    const now = 10 * 24 * 3600 * 1000;
    const list = [
      rec('old', { state: 'done', endedAt: now - 2 * 24 * 3600 * 1000 }),
      rec('done', { state: 'done', endedAt: now - 1000 }),
      rec('run'),
    ];
    expect(visibleSaves(list, now).map((r) => r.id)).toEqual(['run', 'done']);
  });

  it('words the progress', () => {
    expect(progressText(rec('a'))).toBe('Looking for images…');
    expect(progressText(rec('a', { found: 200, checked: 120 }))).toBe('Saved 120 of 200 so far');
    expect(progressText(rec('a', { count: 12, checked: 3 }))).toBe('3 of 12 sent');
  });
});
