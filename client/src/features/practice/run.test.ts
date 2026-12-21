import { describe, expect, it } from 'vitest';
import type { PracticeImage, PracticeSessionFull, SessionPose } from './api';
import { DEFAULT_SETTINGS } from './plan';
import { newSession, runFromSession, sessionTitle } from './run';
import type { SessionRun } from './SessionScreen';

const image = (id: number): PracticeImage => ({ id, previewUrl: `p${id}`, thumbnailUrl: `t${id}`, mimeType: 'image/png', canvasWidth: 10, canvasHeight: 10 });
const pose = (position: number, itemId: number | null, flipped = false): SessionPose => ({ position, itemId, thumbnailUrl: null, seconds: 60, flipped });
const saved = (poses: SessionPose[], settings = DEFAULT_SETTINGS): PracticeSessionFull => ({
  id: 1,
  startedAt: '2026-12-09T08:00:00Z',
  utcOffset: 0,
  day: '2026-12-09',
  type: settings.type,
  title: 'Classic · 1 min',
  drawnSeconds: 60 * poses.length,
  drawings: [],
  poseCount: poses.length,
  peeks: 0,
  poses,
  settings,
});
const images = (...ids: number[]) => new Map(ids.map((id) => [id, image(id)]));

describe('practice again', () => {
  it('plays the same images in the same order, flipped the same way', () => {
    const run = runFromSession(saved([pose(0, 3, true), pose(1, 1), pose(2, 2, true)]), images(1, 2, 3))!;
    expect(run.images.map((i) => i.id)).toEqual([3, 1, 2]);
    expect(run.flips).toEqual([true, false, true]);
    expect(run.title).toBe('Classic · 1 min');
    // the count is what was drawn, with the same time per pose
    const poses = run.slots.filter((s) => s.kind === 'pose');
    expect(poses).toHaveLength(3);
    expect(poses.every((s) => s.seconds === 60)).toBe(true);
  });

  it('skips items that were deleted', () => {
    const run = runFromSession(saved([pose(0, 1), pose(1, null), pose(2, 2), pose(3, 9)]), images(1, 2))!;
    expect(run.images.map((i) => i.id)).toEqual([1, 2]);
    expect(run.slots.filter((s) => s.kind === 'pose')).toHaveLength(2);
  });

  it('has nothing to play when every item is gone', () => {
    expect(runFromSession(saved([pose(0, null), pose(1, 5)]), images(1))).toBeNull();
  });

  it('plays a Custom plan as planned, in order', () => {
    const settings = { ...DEFAULT_SETTINGS, type: 'custom' as const, custom: { planId: null, steps: [{ type: 'poses' as const, count: 2, seconds: 30 }, { type: 'break' as const, seconds: 20 }, { type: 'poses' as const, count: 1, seconds: 60 }] } };
    const run = runFromSession(saved([pose(0, 1), pose(1, 2), pose(2, 3)], settings), images(1, 2, 3))!;
    expect(run.slots.map((s) => s.kind)).toEqual(['pose', 'pose', 'break', 'pose']);
    expect(run.images.map((i) => i.id)).toEqual([1, 2, 3]);
    expect(run.settings.random).toBe(false);
  });

  it('plays a memory session with its study and drawing times', () => {
    const settings = { ...DEFAULT_SETTINGS, type: 'memory' as const, memory: { ...DEFAULT_SETTINGS.memory, mode: 'progressive' as const, study: 20, draw: null, count: 10 } };
    const run = runFromSession(saved([pose(0, 1), pose(1, 2)], settings), images(1, 2))!;
    expect(run.slots).toHaveLength(2);
    expect(run.slots[0]).toMatchObject({ seconds: null, memory: { mode: 'progressive', study: 20, compare: true } });
  });
});

describe('session titles', () => {
  it('names memory sessions by mode and study time', () => {
    expect(sessionTitle({ ...DEFAULT_SETTINGS, type: 'memory' }, undefined)).toBe('Memory · Flash 30 sec');
    expect(sessionTitle({ ...DEFAULT_SETTINGS, type: 'memory', memory: { ...DEFAULT_SETTINGS.memory, mode: 'progressive', study: 60 } }, undefined)).toBe('Memory · Progressive 1 min');
  });
});

describe('saving a session', () => {
  it('keeps the drawn poses with their image and flip', () => {
    const run: SessionRun = {
      slots: [],
      images: [image(7), image(8), image(9)],
      flips: [false, true, false],
      title: 'Relax',
      settings: { ...DEFAULT_SETTINGS, type: 'relax' },
      startedAt: '2026-12-09T08:00:00.000Z',
    };
    const body = newSession(run, { drawn: [{ slot: 0, pose: 0, seconds: 30 }, { slot: 2, pose: 1, seconds: 45 }], seconds: 75, skipped: 1, peeks: 2 }, 120);
    expect(body).toMatchObject({ startedAt: '2026-12-09T08:00:00.000Z', utcOffset: 120, type: 'relax', title: 'Relax', peeks: 2 });
    expect(body.poses).toEqual([
      { itemId: 7, seconds: 30, flipped: false },
      { itemId: 8, seconds: 45, flipped: true },
    ]);
  });
});
