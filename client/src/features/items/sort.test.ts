import { describe, expect, it } from 'vitest';
import { hasDirection, joinSort, sortChange, splitSort, startSort } from './sort';

describe('splitSort', () => {
  it('treats the default and date sorts as one field', () => {
    expect(splitSort('')).toEqual({ field: '', dir: 'desc' });
    expect(splitSort('sort:id')).toEqual({ field: '', dir: 'desc' });
    expect(splitSort('sort:date,asc')).toEqual({ field: '', dir: 'asc' });
  });

  it('splits other fields', () => {
    expect(splitSort('sort:area')).toEqual({ field: 'sort:area', dir: 'desc' });
    expect(splitSort('sort:file-size,asc')).toEqual({ field: 'sort:file-size', dir: 'asc' });
  });
});

describe('joinSort', () => {
  it('round-trips', () => {
    for (const t of ['', 'sort:date,asc', 'sort:area', 'sort:area,asc', 'sort:trashed-date,asc']) {
      const { field, dir } = splitSort(t);
      expect(joinSort(field, dir)).toBe(t);
    }
  });

  it('knows fields that sort A to Z by default', () => {
    expect(splitSort('sort:name')).toEqual({ field: 'sort:name', dir: 'asc' });
    expect(splitSort('sort:extension,desc')).toEqual({ field: 'sort:extension', dir: 'desc' });
    expect(joinSort('sort:name', 'asc')).toBe('sort:name');
    expect(joinSort('sort:name', 'desc')).toBe('sort:name,desc');
  });

  it('ignores the direction where there is none', () => {
    expect(joinSort('sort:random', 'asc')).toBe('sort:random');
    expect(joinSort('sort:color', 'asc')).toBe('sort:color');
    expect(hasDirection('sort:random')).toBe(false);
    expect(hasDirection('sort:area')).toBe(true);
  });
});

describe('startSort', () => {
  const base = { param: null, own: undefined, userDefault: 'sort:name', autoSort: '' };
  it('takes the address first, then the list’s own sort, then the user default', () => {
    expect(startSort({ ...base, param: 'sort:area' })).toBe('sort:area');
    expect(startSort({ ...base, own: 'sort:trashed-date' })).toBe('sort:trashed-date');
    expect(startSort({ ...base, own: '' })).toBe('');
    expect(startSort(base)).toBe('sort:name');
    expect(startSort({ ...base, userDefault: '' })).toBe('');
  });
  it('lets a colour filter or text search sort by closeness over the user default', () => {
    expect(startSort({ ...base, autoSort: 'sort:color' })).toBe('');
    expect(startSort({ ...base, autoSort: 'sort:color', own: 'sort:name' })).toBe('sort:name');
  });
});

describe('sortChange', () => {
  it('saves the pick as the default on lists that follow it', () => {
    expect(sortChange('sort:area', { follows: true, listDefault: '', autoSort: '' })).toEqual({ pref: 'sort:area', param: null });
    expect(sortChange('', { follows: true, listDefault: 'sort:area', autoSort: '' })).toEqual({ pref: '', param: null });
  });
  it('keeps the pick in the address too while a closeness sort would win', () => {
    expect(sortChange('sort:name', { follows: true, listDefault: '', autoSort: 'sort:color' })).toEqual({ pref: 'sort:name', param: 'sort:name' });
    expect(sortChange('', { follows: true, listDefault: '', autoSort: 'sort:color' })).toEqual({ pref: '', param: 'sort:id' });
  });
  it('never saves a closeness sort', () => {
    expect(sortChange('sort:color', { follows: true, listDefault: '', autoSort: 'sort:color' })).toEqual({ param: 'sort:color' });
  });
  it('changes lists with their own sort for the visit only', () => {
    expect(sortChange('sort:name', { follows: false, listDefault: 'sort:trashed-date', autoSort: '' })).toEqual({ param: 'sort:name' });
    expect(sortChange('sort:trashed-date', { follows: false, listDefault: 'sort:trashed-date', autoSort: '' })).toEqual({ param: null });
    expect(sortChange('', { follows: false, listDefault: 'sort:name', autoSort: '' })).toEqual({ param: 'sort:id' });
  });
});
