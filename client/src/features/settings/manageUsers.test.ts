import { describe, expect, it } from 'vitest';
import { canManage, deleteConfirmed, generatePassword } from './manageUsers';

describe('generatePassword', () => {
  it('makes 16 characters with no look-alikes', () => {
    const p = generatePassword();
    expect(p).toHaveLength(16);
    expect(p).not.toMatch(/[0O1lI]/);
  });
  it('uses the given randomness', () => {
    expect(generatePassword(3, () => new Uint32Array([0, 1, 2]))).toBe('ABC');
  });
});

describe('deleteConfirmed', () => {
  it('needs the exact name', () => {
    expect(deleteConfirmed('ann', 'ann')).toBe(true);
    expect(deleteConfirmed(' ann ', 'ann')).toBe(true);
    expect(deleteConfirmed('Ann', 'ann')).toBe(false);
    expect(deleteConfirmed('', 'ann')).toBe(false);
  });
});

describe('canManage', () => {
  it('skips yourself and people ranked above you', () => {
    const mod = { name: 'mod', rank: 'moderator' as const };
    expect(canManage(mod, { name: 'ann', rank: 'regular' })).toBe(true);
    expect(canManage(mod, { name: 'dashboard', rank: 'stats' })).toBe(true);
    expect(canManage(mod, { name: 'mod2', rank: 'moderator' })).toBe(true);
    expect(canManage(mod, { name: 'boss', rank: 'administrator' })).toBe(false);
    expect(canManage(mod, mod)).toBe(false);
    expect(canManage(undefined, mod)).toBe(false);
  });
});
