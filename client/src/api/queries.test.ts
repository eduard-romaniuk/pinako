import { describe, expect, it } from 'vitest';
import { camelKey, hasPrivilege } from './queries';
import type { Info } from './types';

const info = {
  config: { privileges: { 'items:list': 'restricted', 'userTokens:create:self': 'regular', 'items:bulk-edit:tags': 'power' } },
} as unknown as Info;

describe('privileges', () => {
  it('converts keys like the server', () => {
    expect(camelKey('user_tokens:create:self')).toBe('userTokens:create:self');
    expect(camelKey('items:bulk-edit:tags')).toBe('items:bulk-edit:tags');
  });
  it('compares ranks', () => {
    expect(hasPrivilege(info, 'restricted', 'items:list')).toBe(true);
    expect(hasPrivilege(info, 'stats', 'items:list')).toBe(false);
    expect(hasPrivilege(info, undefined, 'items:list')).toBe(false);
    expect(hasPrivilege(info, 'restricted', 'user_tokens:create:self')).toBe(false);
    expect(hasPrivilege(info, 'regular', 'user_tokens:create:self')).toBe(true);
    expect(hasPrivilege(info, 'regular', 'items:bulk-edit:tags')).toBe(false);
    expect(hasPrivilege(info, 'administrator', 'unknown:thing')).toBe(false);
  });
});
