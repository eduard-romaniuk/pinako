import { describe, expect, it } from 'vitest';
import { togglesRail } from './rail';

const key = (key: string, mods: Partial<Record<'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => ({
  key,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});

describe('togglesRail', () => {
  it('is Tab alone', () => {
    expect(togglesRail(key('Tab'))).toBe(true);
  });

  it('leaves Shift + Tab and other modifiers to the browser', () => {
    expect(togglesRail(key('Tab', { shiftKey: true }))).toBe(false);
    expect(togglesRail(key('Tab', { ctrlKey: true }))).toBe(false);
    expect(togglesRail(key('Tab', { altKey: true }))).toBe(false);
    expect(togglesRail(key('Tab', { metaKey: true }))).toBe(false);
  });

  it('ignores other keys', () => {
    expect(togglesRail(key('t'))).toBe(false);
  });
});
