import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import { folderRows, itemNameQuery, stepIndex, stepTab } from './goto';

const folder = (id: number, name: string, parent: number | null = null, kind: Folder['kind'] = 'folder', position = id): Folder => ({
  version: 1, id, parent, kind, name, description: null, position, query: null, sort: null, icon: null, color: null, itemCount: 0, treeItemCount: 0,
}) as Folder;

const FOLDERS = [
  folder(1, 'Anime'),
  folder(2, 'Frieren', 1),
  folder(3, 'Fern', 2),
  folder(4, 'References'),
  folder(5, 'Mockup iPhone', 4),
  folder(6, 'Big PNGs', null, 'smart'),
  folder(7, 'Untagged', null, 'smart'),
  folder(8, 'Warm', 2, 'smart'),
];

describe('folderRows', () => {
  it('lists the same tree as the sidebar, smart folders included, without paths, when the text is empty', () => {
    const rows = folderRows(FOLDERS, '  ');
    expect(rows.map((r) => [r.folder.name, r.depth, r.path])).toEqual([
      ['Anime', 0, ''],
      ['Frieren', 1, ''],
      ['Fern', 2, ''],
      ['Warm', 2, ''],
      ['References', 0, ''],
      ['Mockup iPhone', 1, ''],
      ['Big PNGs', 0, ''],
      ['Untagged', 0, ''],
    ]);
  });

  it('ranks fuzzy matches flat, with highlights and parent path', () => {
    const rows = folderRows(FOLDERS, 'frn');
    expect(rows.map((r) => r.folder.name)).toContain('Frieren');
    const frieren = rows.find((r) => r.folder.name === 'Frieren')!;
    expect(frieren.depth).toBe(0);
    expect(frieren.path).toBe('Anime');
    expect(frieren.positions).toEqual([0, 1, 6]);
    expect(folderRows(FOLDERS, 'frie')[0]!.folder.name).toBe('Frieren');
    expect(folderRows(FOLDERS, 'mki')[0]!.folder.name).toBe('Mockup iPhone');
  });

  it('finds typos', () => {
    expect(folderRows(FOLDERS, 'freiren').map((r) => r.folder.name)).toContain('Frieren');
  });

  it('searches regular and smart folders together', () => {
    expect(folderRows(FOLDERS, 'png').map((r) => r.folder.name)).toEqual(['Big PNGs']);
    const warm = folderRows(FOLDERS, 'warm')[0]!;
    expect([warm.folder.name, warm.path]).toEqual(['Warm', 'Anime / Frieren']);
  });
});

describe('stepTab', () => {
  it('wraps both ways and skips missing tabs', () => {
    expect(stepTab(['folders', 'tags', 'items'], 'items', 1)).toBe('folders');
    expect(stepTab(['folders', 'tags', 'items'], 'folders', -1)).toBe('items');
    expect(stepTab(['folders', 'items'], 'folders', 1)).toBe('items');
  });
});

describe('stepIndex', () => {
  it('wraps', () => {
    expect(stepIndex(4, 1, 5)).toBe(0);
    expect(stepIndex(0, -1, 5)).toBe(4);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});

describe('itemNameQuery', () => {
  it('joins words with wildcards and escapes search syntax', () => {
    expect(itemNameQuery('')).toBe('');
    expect(itemNameQuery('frieren  field')).toBe('name:frieren*field');
    expect(itemNameQuery('a:b-c*1.2')).toBe('name:a\\:b\\-c\\*1\\.2');
  });
});
