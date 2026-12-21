import { describe, expect, it } from 'vitest';
import { nameHint } from './accountName';

describe('nameHint', () => {
  it('says the default rule in words', () => {
    expect(nameHint('^[a-zA-Z0-9_-]{1,32}$')).toBe('Letters, digits, - and _.');
    expect(nameHint(undefined)).toBe('Letters, digits, - and _.');
  });
  it('shows a custom rule as it is', () => {
    expect(nameHint('^[a-z]+$')).toBe('It must match ^[a-z]+$.');
  });
});
