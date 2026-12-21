import { describe, expect, it } from 'vitest';
import { folderWarning, health, runSummary, slotsText, stepText, whenText, type BackupStatus } from './api';

const base: BackupStatus = {
  enabled: true,
  next: null,
  retrying: false,
  running: null,
  lastRun: null,
  lastSuccess: null,
  failingSince: null,
  folder: { hostPath: 'E:/PinakoBackup', reachable: true },
  copies: [],
  workerOnline: true,
};

describe('backups', () => {
  it('names days around today', () => {
    const now = new Date(2026, 11, 21, 12, 0);
    const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString();
    expect(whenText(at(21, 3), now)).toMatch(/^Today, /);
    expect(whenText(at(20, 3), now)).toMatch(/^Yesterday, /);
    expect(whenText(at(22, 3), now)).toMatch(/^Tomorrow, /);
    expect(whenText(at(14, 3), now)).not.toMatch(/Today|Yesterday|Tomorrow/);
  });

  it('sums up a run', () => {
    const run = { start: '2026-12-21T03:00:00', end: '2026-12-21T03:04:10', manual: false, user: null, outcome: 'ok' as const, databaseSize: 182_000_000, filesCopied: 214, bytesCopied: 1_900_000_000 };
    expect(runSummary(run)).toMatch(/^took 4 min · database .+ · 214 new image files \(.+\) copied$/);
    expect(runSummary({ ...run, filesCopied: 0 })).toMatch(/no new image files$/);
    expect(runSummary({ ...run, end: '2026-12-21T03:00:20' })).toMatch(/^took less than a minute/);
    expect(runSummary({ ...run, outcome: 'cancelled', user: 'owner' })).toBe('cancelled by owner');
  });

  it('describes the step', () => {
    const r = { queued: false, step: 'files' as const, done: 1320, total: 2140, startTime: null, manual: true, user: null, cancelling: false };
    expect(stepText(r)).toBe('Copying images: 1,320 of 2,140');
    expect(stepText({ ...r, queued: true })).toBe('Waiting for the worker…');
    expect(stepText({ ...r, cancelling: true })).toBe('Cancelling…');
    expect(stepText({ ...r, step: 'database' })).toBe('Exporting the database…');
    expect(stepText({ ...r, total: 0 })).toBe('Looking for new images…');
  });

  it('labels slots and health', () => {
    expect(slotsText(['daily', 'weekly'])).toBe('daily · weekly');
    expect(slotsText([])).toBe('newest');
    expect(health(base)).toBe('none');
    expect(health({ ...base, lastSuccess: 'x' })).toBe('ok');
    expect(health({ ...base, lastSuccess: 'x', failingSince: 'y' })).toBe('failing');
  });

  it('warns about the folder', () => {
    expect(folderWarning(base)).toBeNull();
    expect(folderWarning({ ...base, folder: { hostPath: './backups', reachable: true, defaultPath: true } })).toMatch(/next to Pinako/);
    expect(folderWarning({ ...base, folder: { hostPath: '/mnt/b', reachable: true, sameDisk: true } })).toMatch(/same disk/);
    expect(folderWarning({ ...base, folder: { hostPath: '/mnt/b', reachable: false } })).toMatch(/can't be reached/);
  });
});
