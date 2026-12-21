import { describe, expect, it } from 'vitest';
import { addSkipTags, cleanSkipTag, insertPart, nameFormatProblem } from './importSettings';

describe('nameFormatProblem', () => {
  it('accepts known parts and separators', () => {
    expect(nameFormatProblem('{artist}_{character}_{id}')).toBeNull();
    expect(nameFormatProblem('img {id} ({series})')).toBeNull();
    expect(nameFormatProblem('')).toBeNull();
  });
  it('names unknown parts and characters files can’t hold', () => {
    expect(nameFormatProblem('{artist}/{title}')).toBe("{title} isn't a known part. / can't be in a file name.");
    expect(nameFormatProblem('{id}?')).toBe("? can't be in a file name.");
  });
  it('wants braces in pairs', () => {
    expect(nameFormatProblem('{artist')).toMatch(/pairs/);
    expect(nameFormatProblem('artist}')).toMatch(/pairs/);
  });
});

describe('insertPart', () => {
  it('puts the part at the cursor, replacing a selection', () => {
    expect(insertPart('a_b', 2, 2, 'id')).toEqual({ text: 'a_{id}b', cursor: 6 });
    expect(insertPart('a_XX', 2, 4, 'meta')).toEqual({ text: 'a_{meta}', cursor: 8 });
  });
});

describe('skip tags', () => {
  it('cleans entries and drops duplicates', () => {
    expect(cleanSkipTag('  Bad ID ')).toBe('bad_id');
    expect(addSkipTags(['tagme'], 'Bad ID, tagme, ,*_request')).toEqual(['tagme', 'bad_id', '*_request']);
  });
});
