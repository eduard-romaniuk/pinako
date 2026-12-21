import { describe, expect, it } from 'vitest';
import { changedTooltip, describeValue } from './serverSettings';

describe('describeValue', () => {
  it('reads empty values as none', () => {
    expect(describeValue(null)).toBe('none');
    expect(describeValue('')).toBe('none');
    expect(describeValue([])).toBe('none');
  });
  it('reads booleans, lists and secrets', () => {
    expect(describeValue(true)).toBe('on');
    expect(describeValue(false)).toBe('off');
    expect(describeValue(['a', 'b'])).toBe('a, b');
    expect(describeValue({ set: true })).toBe('set');
    expect(describeValue({ set: false })).toBe('not set');
  });
  it('uses the given format for values that are there', () => {
    expect(describeValue(0.35, (v: number) => `${Math.round(v * 100)}%`)).toBe('35%');
    expect(describeValue(null, (v: number) => `${v}%`)).toBe('none');
  });
});

describe('changedTooltip', () => {
  it('names who changed it', () => {
    expect(changedTooltip({ updatedBy: 'eduard', updateTime: null })).toBe('Changed by eduard');
    expect(changedTooltip({ updatedBy: null, updateTime: null })).toBe('Changed in the app');
    expect(changedTooltip({ updatedBy: 'eduard', updateTime: '2026-12-20T10:00:00Z' })).toMatch(/^Changed by eduard on /);
  });
});
