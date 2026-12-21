import { expect, it } from 'vitest';
import { pickerKey } from './messages';

it('reads the picker key from the address', () => {
  expect(pickerKey('#3f2a')).toBe('3f2a');
  // framed by a site without a key: nothing to show or save
  expect(pickerKey('')).toBe('');
});
