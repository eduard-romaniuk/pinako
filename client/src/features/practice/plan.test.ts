import { describe, expect, it } from 'vitest';
import { buildSlots, cleanSteps, DEFAULT_SETTINGS, moveStep, sameSteps, summarize, withDefaults, type PracticeSettings } from './plan';

const settings = (over: Partial<PracticeSettings>): PracticeSettings => ({ ...DEFAULT_SETTINGS, ...over });

describe('buildSlots', () => {
  it('makes Classic poses', () => {
    const slots = buildSlots(settings({ classic: { seconds: 60, count: 3 } }), 100);
    expect(slots).toEqual([
      { kind: 'pose', seconds: 60, pose: 0, step: undefined },
      { kind: 'pose', seconds: 60, pose: 1, step: undefined },
      { kind: 'pose', seconds: 60, pose: 2, step: undefined },
    ]);
  });

  it('takes All as the whole source', () => {
    expect(buildSlots(settings({ classic: { seconds: 30, count: 'all' } }), 7)).toHaveLength(7);
    expect(buildSlots(settings({ type: 'relax', relax: { count: 'all' } }), 4).every((s) => s.kind === 'pose' && s.seconds === null)).toBe(true);
  });

  it('lists Custom steps and numbers pose steps', () => {
    const slots = buildSlots(
      settings({
        type: 'custom',
        custom: {
          planId: null,
          steps: [
            { type: 'poses', count: 2, seconds: 30 },
            { type: 'break', seconds: 120 },
            { type: 'poses', count: 1, seconds: 300 },
            { type: 'break', seconds: 60 },
          ],
        },
      }),
      10,
    );
    expect(slots.map((s) => s.kind)).toEqual(['pose', 'pose', 'break', 'pose']);
    expect(slots[3]).toEqual({ kind: 'pose', seconds: 300, pose: 2, step: { number: 2, count: 1, seconds: 300 } });
  });

  it('caps a session at 1000 poses', () => {
    expect(buildSlots(settings({ classic: { seconds: 30, count: 'all' } }), 5000)).toHaveLength(1000);
  });
});

describe('summarize', () => {
  it('adds up poses, breaks and time', () => {
    const slots = buildSlots(settings({ type: 'custom', custom: { planId: null, steps: DEFAULT_SETTINGS.custom.steps } }), 50);
    expect(summarize(slots)).toEqual({ poses: 19, breaks: 1, seconds: 42 * 60 });
  });
  it('has no total time without a timer', () => {
    expect(summarize(buildSlots(settings({ type: 'relax', relax: { count: 5 } }), 50)).seconds).toBeNull();
  });
});

describe('editing steps', () => {
  it('moves a step', () => {
    expect(moveStep(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveStep(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });
  it('cleans steps for the server', () => {
    expect(cleanSteps([{ type: 'poses', count: 0, seconds: 29.6 }, { type: 'break', seconds: 0 }])).toEqual([
      { type: 'poses', count: 1, seconds: 30 },
      { type: 'break', seconds: 1 },
    ]);
    expect(sameSteps([{ type: 'break', seconds: 60 }], [{ type: 'break', seconds: 60 }])).toBe(true);
  });
});

describe('memory plan', () => {
  const memory = (over: Partial<PracticeSettings['memory']>) => settings({ type: 'memory', memory: { ...DEFAULT_SETTINGS.memory, ...over } });

  it('makes memory poses with their study time', () => {
    const slots = buildSlots(memory({ study: 20, draw: 90, count: 2, compare: false }), 100);
    expect(slots).toEqual([
      { kind: 'pose', seconds: 90, pose: 0, memory: { mode: 'flash', study: 20, compare: false } },
      { kind: 'pose', seconds: 90, pose: 1, memory: { mode: 'flash', study: 20, compare: false } },
    ]);
  });

  it('adds study and drawing time up, with no total when drawing has no limit', () => {
    expect(summarize(buildSlots(memory({ study: 30, draw: 120, count: 10 }), 100))).toEqual({ poses: 10, breaks: 0, seconds: 25 * 60 });
    expect(summarize(buildSlots(memory({ draw: null, count: 3 }), 100)).seconds).toBeNull();
  });

  it('fills in memory settings missing from older stored settings', () => {
    const { memory: _, ...old } = DEFAULT_SETTINGS;
    expect(withDefaults(old as PracticeSettings).memory).toEqual(DEFAULT_SETTINGS.memory);
  });
});
