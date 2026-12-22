import { describe, expect, it } from 'vitest';
import { spacesToUnderscores, splitNames, typedName } from './typing';

describe('spacesToUnderscores', () => {
  it('turns a space into an underscore as it is typed', () => {
    expect(spacesToUnderscores('drake ')).toBe('drake_');
    expect(spacesToUnderscores('drake and guard')).toBe('drake_and_guard');
  });

  it('adds nothing at the start or after an underscore', () => {
    expect(spacesToUnderscores(' ')).toBe('');
    expect(spacesToUnderscores('drake_ ')).toBe('drake_');
    expect(spacesToUnderscores('a__b')).toBe('a__b');
  });

  it('drops a space after a type prefix, unless the text is literal', () => {
    expect(spacesToUnderscores('artist: some name')).toBe('artist:some_name');
    expect(spacesToUnderscores('artist: some', true)).toBe('artist:_some');
    expect(spacesToUnderscores('re: zero')).toBe('re:_zero');
  });
});

describe('typedName', () => {
  it('leaves out the underscore from a space after the last word', () => {
    expect(typedName('drake_')).toBe('drake');
    expect(typedName('drake and ')).toBe('drake_and');
    expect(typedName('^_^')).toBe('^_^');
    expect(typedName('_')).toBe('_');
  });
});

describe('splitNames', () => {
  it('separates at commas and lines, not at spaces', () => {
    expect(splitNames('blue sky, red hair\nartist: some name,')).toEqual(['blue_sky', 'red_hair', 'artist:some_name']);
    expect(splitNames('blue sky')).toEqual(['blue_sky']);
  });
});
