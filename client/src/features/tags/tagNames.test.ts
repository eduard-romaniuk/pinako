import { describe, expect, it } from 'vitest';
import { draftNames } from './tagNames';

const d = (name: string, aliases: string[], keepOld = false) => ({ name, aliases, keepOld });

describe('draftNames', () => {
  it('puts the name first', () => {
    expect(draftNames(d('cat', ['kitty', 'feline']), 'cat')).toEqual(['cat', 'kitty', 'feline']);
  });
  it('renames without keeping the old name', () => {
    expect(draftNames(d('housecat', ['kitty']), 'cat')).toEqual(['housecat', 'kitty']);
  });
  it('keeps the old name as an alias when asked', () => {
    expect(draftNames(d('housecat', ['kitty'], true), 'cat')).toEqual(['housecat', 'kitty', 'cat']);
  });
  it('swaps when an alias is typed as the name', () => {
    expect(draftNames(d('Feline', ['kitty', 'feline']), 'cat')).toEqual(['Feline', 'kitty', 'cat']);
  });
  it('drops aliases equal to the name and duplicates', () => {
    expect(draftNames(d(' cat ', ['CAT', 'kitty', 'Kitty']), 'cat')).toEqual(['cat', 'kitty']);
  });
  it('keeps a case-only rename', () => {
    expect(draftNames(d('Cat', ['kitty'], true), 'cat')).toEqual(['Cat', 'kitty']);
  });
  it('needs a name', () => {
    expect(draftNames(d('  ', ['kitty']), null)).toEqual([]);
  });
  it('makes a new tag from the name and aliases', () => {
    expect(draftNames(d('cat', ['kitty']), null)).toEqual(['cat', 'kitty']);
  });
});
