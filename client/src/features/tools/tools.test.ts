import { describe, expect, it } from 'vitest';
import type { AutotagStatus, ImportFolderStatus } from '@/api/types';
import { importShown, visibleTools, waitingJobs } from './tools';

const imp = (error: ImportFolderStatus['error'], failed = 0) =>
  ({ error, counts: { queued: 0, running: 0, failed, doneToday: 0, duplicatesToday: 0 } }) as ImportFolderStatus;
const tag = { counts: { autotag: { queued: 2, running: 1, failed: 5 }, saucenao: { queued: 3 } } } as unknown as AutotagStatus;

describe('waitingJobs', () => {
  it('adds queued and running jobs of both kinds', () => {
    expect(waitingJobs(tag)).toBe(6);
    expect(waitingJobs(undefined)).toBeUndefined();
  });
});

describe('importShown', () => {
  it('shows a set-up folder, or a turned-off one with failed files', () => {
    expect(importShown(undefined)).toBe(false);
    expect(importShown(imp('disabled'))).toBe(false);
    expect(importShown(imp('disabled', 2))).toBe(true);
    expect(importShown(imp(null))).toBe(true);
    expect(importShown(imp('missing'))).toBe(true);
  });
});

describe('visibleTools', () => {
  it('lists every tool the user can open, in order, with counts', () => {
    const list = visibleTools({ canJobs: true, canDuplicates: true, autotag: tag, importFolder: imp(null, 2) });
    expect(list.map((t) => t.id)).toEqual(['autotag', 'import', 'duplicates']);
    expect(list[0]?.count).toBe(6);
    expect(list[1]).toMatchObject({ count: 2, danger: true });
  });
  it('leaves out what the user may not see', () => {
    expect(visibleTools({ canJobs: false, canDuplicates: true, importFolder: imp(null) }).map((t) => t.id)).toEqual(['duplicates']);
    expect(visibleTools({ canJobs: true, canDuplicates: false, importFolder: imp('disabled') }).map((t) => t.id)).toEqual(['autotag']);
    expect(visibleTools({ canJobs: false, canDuplicates: false })).toEqual([]);
  });
});
