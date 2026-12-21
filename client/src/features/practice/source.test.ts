import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import { practiceHref, sourceFromParams, sourceLabel, sourceQuery, sourceToParams, withoutSort, type Source } from './source';

const folder = (over: Partial<Folder>): Folder =>
  ({ version: 1, id: 4, parent: null, kind: 'folder', name: 'Figures', description: null, position: 0, query: null, sort: null, icon: null, color: null, itemCount: 0, treeItemCount: 0, coverItem: null, autoTags: [], inheritedAutoTags: [], creationTime: '', ...over }) as Folder;

describe('source in the address', () => {
  const round = (s: Source) => sourceFromParams(new URLSearchParams(sourceToParams(s).toString()));
  it.each<Source>([
    { kind: 'all' },
    { kind: 'folder', id: 4, subfolders: true },
    { kind: 'folder', id: 4, subfolders: false },
    { kind: 'search', query: 'artist:someone width:>1000', label: 'Inbox' },
    { kind: 'search', query: 'cat' },
    { kind: 'items', ids: [3, 1, 2] },
  ])('keeps %j', (s) => expect(round(s)).toEqual(s));

  it('reads nothing from an empty address', () => {
    expect(sourceFromParams(new URLSearchParams(''))).toBeNull();
    expect(sourceFromParams(new URLSearchParams('items=x,y'))).toBeNull();
  });

  it('makes links', () => {
    expect(practiceHref({ kind: 'folder', id: 4, subfolders: true })).toBe('/practice?folder=4&subfolders=1');
  });
});

describe('sourceQuery', () => {
  const folders = [folder({}), folder({ id: 5, sort: 'file-size' }), folder({ id: 6, kind: 'smart', query: 'tag:pose sort:random' })];
  it('lists a folder, with subfolders and its sort', () => {
    expect(sourceQuery({ kind: 'folder', id: 4, subfolders: false }, folders)).toBe('folder:4');
    expect(sourceQuery({ kind: 'folder', id: 4, subfolders: true }, folders)).toBe('folder-tree:4');
    expect(sourceQuery({ kind: 'folder', id: 5, subfolders: false }, folders)).toBe('folder:5 sort:file-size');
  });
  it("uses a smart folder's search", () => {
    expect(sourceQuery({ kind: 'folder', id: 6, subfolders: true }, folders)).toBe('tag:pose sort:random');
  });
  it('waits for unknown folders', () => {
    expect(sourceQuery({ kind: 'folder', id: 99, subfolders: false }, folders)).toBeNull();
  });
  it('lists selected items and searches', () => {
    expect(sourceQuery({ kind: 'items', ids: [1, 2] }, folders)).toBe('id:1,2');
    expect(sourceQuery({ kind: 'search', query: 'cat' }, folders)).toBe('cat');
    expect(sourceQuery({ kind: 'all' }, folders)).toBe('');
  });
});

describe('labels', () => {
  it('names the source', () => {
    expect(sourceLabel({ kind: 'folder', id: 4, subfolders: true }, [folder({})])).toEqual({ kind: 'Folder', name: 'Figures', detail: 'incl. subfolders' });
    expect(sourceLabel({ kind: 'search', query: 'special:inbox', label: 'Inbox' }, [])).toEqual({ kind: 'Search', name: 'Inbox', detail: 'special:inbox' });
  });
});

it('drops sort tokens', () => {
  expect(withoutSort('folder:4 sort:file-size -sort:id cat')).toBe('folder:4 cat');
});
