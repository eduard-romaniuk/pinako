import { expect, it } from 'vitest';
import { normalizeTag } from './TagsField';

it('normalizeTag joins words and keeps type prefixes', () => {
  expect(normalizeTag('  snowy  night ')).toBe('snowy_night');
  expect(normalizeTag('Artist:Some Name')).toBe('artist:Some_Name');
  expect(normalizeTag('char: rem')).toBe('char:rem');
  expect(normalizeTag('source:x')).toBe('source:x');
  expect(normalizeTag('  ')).toBe('');
});
