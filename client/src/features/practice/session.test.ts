import { describe, expect, it } from 'vitest';
import type { Slot } from './plan';
import { SLEEP_GAP_MS, clockAction, isDrawn, remaining, sessionReducer, sessionResult, startSession, type SessionAction, type SessionState } from './session';

const pose = (n: number, seconds: number | null = 60): Slot => ({ kind: 'pose', seconds, pose: n });
const pause = (seconds: number): Slot => ({ kind: 'break', seconds });

function run(slots: Slot[], ...actions: SessionAction[]): SessionState {
  const reduce = sessionReducer(slots);
  return actions.reduce(reduce, startSession(slots));
}
const tick = (s: number): SessionAction => ({ type: 'tick', ms: s * 1000 });

describe('session', () => {
  const slots = [pose(0, 60), pause(30), pose(1, 60)];

  it('moves on when the time is up', () => {
    const s = run(slots, tick(59));
    expect(s.index).toBe(0);
    expect(remaining(s, slots)).toBe(1000);
    expect(run(slots, tick(60)).index).toBe(1);
  });

  it('carries a long tick over several slots', () => {
    const s = run(slots, tick(100));
    expect(s.index).toBe(2);
    expect(s.elapsed).toBe(10_000);
    expect(s.shown).toEqual([60_000, 30_000, 10_000]);
  });

  it('pauses over a sleep instead of counting it', () => {
    // a tab in the background ticks about once a minute: that still counts
    expect(clockAction(61_000)).toEqual({ type: 'tick', ms: 61_000 });
    // the lid was closed for an hour
    const s = run(slots, tick(10), clockAction(60 * 60 * 1000), clockAction(100));
    expect(s.paused).toBe(true);
    expect(s.index).toBe(0);
    expect(s.shown).toEqual([10_000, 0, 0]);
    expect(clockAction(SLEEP_GAP_MS).type).toBe('tick');
  });

  it("doesn't count time while paused", () => {
    const s = run(slots, tick(10), { type: 'pause' }, tick(100));
    expect(s.paused).toBe(true);
    expect(s.elapsed).toBe(10_000);
  });

  it('goes back over breaks and restarts that pose', () => {
    const s = run(slots, tick(60), tick(30), tick(5), { type: 'prev' });
    expect(s.index).toBe(0);
    expect(s.elapsed).toBe(0);
    // the first pose keeps the time it was shown before
    expect(s.shown[0]).toBe(60_000);
  });

  it('stays on the first pose when going back from it', () => {
    expect(run(slots, tick(5), { type: 'prev' })).toMatchObject({ index: 0, elapsed: 0 });
  });

  it('skips a pose whose image is missing, also when going back', () => {
    const s = run(slots, { type: 'missing' });
    expect(s.index).toBe(1);
    expect(run(slots, { type: 'missing' }, { type: 'next' }, { type: 'prev' }).index).toBe(2);
  });

  it('keeps Relax poses until next', () => {
    const relax = [pose(0, null), pose(1, null)];
    const s = run(relax, tick(500));
    expect(s.index).toBe(0);
    expect(remaining(s, relax)).toBeNull();
    expect(run(relax, { type: 'next' }).index).toBe(1);
  });

  it('is over after the last slot', () => {
    const s = run([pose(0, 10)], tick(10));
    expect(s.index).toBe(1);
    expect(run([pose(0, 10)], tick(10), tick(5))).toEqual(s);
  });
});

describe('drawn poses', () => {
  it('counts a pose shown at least half its time', () => {
    expect(isDrawn(pose(0, 60), 29_999)).toBe(false);
    expect(isDrawn(pose(0, 60), 30_000)).toBe(true);
    expect(isDrawn(pose(0, null), 9_000)).toBe(false);
    expect(isDrawn(pose(0, null), 10_000)).toBe(true);
    expect(isDrawn(pause(60), 60_000)).toBe(false);
  });

  it('adds up drawn and skipped poses', () => {
    const slots = [pose(0, 60), pose(1, 60), pause(30), pose(2, 60), pose(3, 60)];
    // pose 0 drawn, pose 1 skipped after 5 s, break, pose 2 drawn, stopped on pose 3
    const s = run(slots, tick(60), tick(5), { type: 'next' }, tick(30), tick(40), { type: 'next' }, tick(2));
    const r = sessionResult(s, slots);
    expect(r.drawn.map((d) => d.pose)).toEqual([0, 2]);
    expect(r.seconds).toBe(100);
    expect(r.skipped).toBe(1);
  });
});

describe('memory session', () => {
  const mem = (n: number, draw: number | null = 60, compare = true): Slot => ({ kind: 'pose', seconds: draw, pose: n, memory: { mode: 'flash', study: 10, compare } });
  const slots = [mem(0), mem(1)];

  it('studies, draws, then stops the clock to compare', () => {
    let s = run(slots, tick(9));
    expect(s.phase).toBe('study');
    expect(remaining(s, slots)).toBe(1000);
    s = run(slots, tick(10));
    expect(s.phase).toBe('draw');
    expect(remaining(s, slots)).toBe(60_000);
    s = run(slots, tick(70), tick(100));
    expect(s.index).toBe(0);
    expect(s.phase).toBe('compare');
    expect(remaining(s, slots)).toBeNull();
    expect(s.shown[0]).toBe(60_000);
    expect(s.finished[0]).toBe(true);
    s = run(slots, tick(70), { type: 'next' });
    expect(s.index).toBe(1);
    expect(s.phase).toBe('study');
  });

  it('skips comparing when it is off', () => {
    const off = [mem(0, 60, false), mem(1, 60, false)];
    const s = run(off, tick(75));
    expect(s.index).toBe(1);
    expect(s.phase).toBe('study');
    expect(s.elapsed).toBe(5000);
  });

  it('moves on a phase at a time and counts a pose drawn once its drawing is left', () => {
    let s = run(slots, { type: 'next' });
    expect(s.phase).toBe('draw');
    s = run(slots, { type: 'next' }, tick(12), { type: 'next' });
    expect(s.phase).toBe('compare');
    expect(isDrawn(slots[0]!, 12_000, s.finished[0])).toBe(true);
    expect(isDrawn(slots[0]!, 12_000, false)).toBe(false);
    // moved on too soon: not drawn
    expect(run(slots, { type: 'next' }, tick(3), { type: 'next' }).finished[0]).toBe(false);
  });

  it("has no timer for drawing with no limit", () => {
    const open = [mem(0, null)];
    const s = run(open, tick(10), tick(500));
    expect(s.phase).toBe('draw');
    expect(remaining(s, open)).toBeNull();
    expect(s.shown[0]).toBe(500_000);
  });

  it('counts peeks only while drawing', () => {
    const s = run(slots, { type: 'peek' }, tick(10), { type: 'peek' }, { type: 'peek' }, tick(60), { type: 'peek' });
    expect(s.peeks).toBe(2);
    expect(run([pose(0)], { type: 'peek' }).peeks).toBe(0);
  });

  it('keeps the peeks in the result', () => {
    expect(sessionResult(run(slots, tick(10), { type: 'peek' }), slots).peeks).toBe(1);
  });

  it('goes back to the previous pose study', () => {
    const s = run(slots, tick(70), { type: 'next' }, tick(12), { type: 'prev' });
    expect(s.index).toBe(0);
    expect(s.phase).toBe('study');
    expect(s.finished[0]).toBe(true);
  });

  it("doesn't count study time, and counts poses studied but not drawn as skipped", () => {
    const s = run(slots, tick(40), { type: 'next' }, { type: 'next' }, { type: 'next' }, { type: 'next' }, { type: 'next' });
    expect(s.index).toBe(2);
    const r = sessionResult(s, slots);
    expect(r.drawn).toEqual([{ slot: 0, pose: 0, seconds: 30 }]);
    expect(r.seconds).toBe(30);
    expect(r.skipped).toBe(1);
  });
});
