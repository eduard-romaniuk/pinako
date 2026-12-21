import { describe, expect, it } from 'vitest';
import { areaShares, durationText, rebuildText, timeLeft, type Rebuild } from './api';

const run = (over: Partial<Rebuild> = {}): Rebuild => ({
  total: 8512,
  done: 2140,
  failed: 0,
  cancelled: 0,
  waiting: 6372,
  running: true,
  missingOnly: false,
  startTime: '2026-12-20T10:00:00',
  user: 'owner',
  ...over,
});

describe('rebuildText', () => {
  it('counts while running', () => {
    expect(rebuildText(run())).toBe('Rebuilding: 2,140 of 8,512');
    expect(rebuildText(run({ failed: 3 }))).toBe('Rebuilding: 2,143 of 8,512');
  });
  it('sums up when finished', () => {
    expect(rebuildText(run({ running: false, waiting: 0, done: 8509, failed: 3 }))).toBe('Rebuilt 8,509 thumbnails · 3 failed (see errors below)');
    expect(rebuildText(run({ running: false, waiting: 0, done: 1 }))).toBe('Rebuilt 1 thumbnail');
    expect(rebuildText(run({ running: false, waiting: 0, done: 10, cancelled: 5 }))).toBe('Rebuilt 10 thumbnails · 5 cancelled');
  });
});

describe('timeLeft', () => {
  const start = Date.parse('2026-12-20T10:00:00Z');
  it('extrapolates from the rate so far', () => {
    // 100 done in 100 s, 540 to go: 9 min
    expect(timeLeft(run({ done: 100, waiting: 540 }), start + 100_000)).toBe('about 9 min left');
  });
  it('waits for a rate', () => {
    expect(timeLeft(run({ done: 0 }), start + 100_000)).toBeNull();
    expect(timeLeft(run({ done: 10 }), start + 2_000)).toBeNull();
  });
  it('is empty once stopped', () => {
    expect(timeLeft(run({ running: false }), start + 100_000)).toBeNull();
  });
});

describe('durationText', () => {
  it('rounds to minutes and hours', () => {
    expect(durationText(20)).toBe('less than a minute');
    expect(durationText(540)).toBe('9 min');
    expect(durationText(3600)).toBe('1 hr');
    expect(durationText(7500)).toBe('2 hr 5 min');
  });
});

describe('areaShares', () => {
  it('skips empty areas and keeps tiny ones visible', () => {
    const shares = areaShares({ originals: 1000, thumbnails: 1, previews: 0, practice: 0, other: 0 });
    expect(shares.map((x) => x.id)).toEqual(['originals', 'thumbnails']);
    expect(shares[1]!.percent).toBe(0.5);
  });
  it('is empty with nothing counted', () => {
    expect(areaShares({ originals: 0, thumbnails: 0, previews: 0, practice: 0, other: 0 })).toEqual([]);
  });
});
