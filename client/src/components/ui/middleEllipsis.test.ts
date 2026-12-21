import { describe, expect, it } from 'vitest';
import { splitMiddle } from './index';

describe('splitMiddle', () => {
  it('keeps short text whole', () => {
    expect(splitMiddle('Red cloak study')).toEqual(['Red cloak study', '']);
    expect(splitMiddle('a'.repeat(16))).toEqual(['a'.repeat(16), '']);
  });

  it('keeps the last eight characters of a long text apart', () => {
    expect(splitMiddle('IMG_2024_red_cloak_study_03')).toEqual(['IMG_2024_red_cloak_', 'study_03']);
  });
});
