import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import { blockedGroups, folderResolver, planGroup, type UploadGroup } from './store';
import { clashFor, dirsOf, freeName } from './tree';

const folder = (id: number, name: string, parent: number | null, kind: 'folder' | 'smart' = 'folder') =>
  ({ id, name, parent, kind }) as Folder;

const folders = [
  folder(1, 'Art', null),
  folder(2, 'Refs', 1),
  folder(3, 'Refs (2)', 1),
  folder(4, 'Anatomy', 2),
  folder(5, 'Favourites', null, 'smart'),
];

const group = (name: string, changes: Partial<UploadGroup> = {}): UploadGroup => ({
  id: 'g1',
  name,
  choice: null,
  newName: null,
  collapsed: false,
  flat: false,
  ...changes,
});

describe('freeName', () => {
  it('picks the first free numbered name', () => {
    expect(freeName(folders, 1, 'Refs')).toBe('Refs (3)');
    expect(freeName(folders, null, 'Art')).toBe('Art (2)');
  });
});

describe('clashFor', () => {
  it('matches names ignoring case and spaces, at that level only', () => {
    expect(clashFor(folders, 1, ' refs ')?.folder.id).toBe(2);
    expect(clashFor(folders, null, 'Refs')).toBeNull();
  });
  it('does not offer merging into a smart folder', () => {
    expect(clashFor(folders, null, 'favourites')).toMatchObject({ canMerge: false });
  });
});

describe('dirsOf', () => {
  it('drops the file name', () => {
    expect(dirsOf('Refs/Anatomy/hand.png')).toEqual(['Refs', 'Anatomy']);
    expect(dirsOf('hand.png')).toEqual([]);
  });
});

describe('planGroup', () => {
  it('needs an answer on a clash', () => {
    const plan = planGroup(group('Refs'), folders, 1);
    expect(plan).toMatchObject({ blocked: true, choice: null, suggested: 'Refs (3)' });
    expect(blockedGroups([group('Refs')], folders, 1)).toHaveLength(1);
  });
  it('lands without asking when nothing clashes', () => {
    expect(planGroup(group('Sketches'), folders, 1)).toMatchObject({ blocked: false, rootName: 'Sketches' });
  });
  it('uses the suggested or typed name for a new folder', () => {
    expect(planGroup(group('Refs', { choice: 'new' }), folders, 1).rootName).toBe('Refs (3)');
    expect(planGroup(group('Refs', { choice: 'new', newName: 'Poses' }), folders, 1).rootName).toBe('Poses');
    expect(planGroup(group('Refs', { choice: 'new', newName: '  ' }), folders, 1).blocked).toBe(true);
  });
  it('only offers a new folder next to a smart folder', () => {
    expect(planGroup(group('Favourites'), folders, null)).toMatchObject({ choice: 'new', blocked: false, rootName: 'Favourites (2)' });
  });
  it('ignores clashes for a flattened group', () => {
    expect(planGroup(group('Refs', { flat: true }), folders, 1).blocked).toBe(false);
  });
});

describe('folderResolver', () => {
  const run = (g: UploadGroup, parent: number | null) => {
    const created: [string, number | null][] = [];
    let next = 100;
    const resolve = folderResolver(folders, parent, async (name, at) => {
      created.push([name, at]);
      return next++;
    });
    return { created, resolve: (dir: string[]) => resolve(g, dir) };
  };

  it('merges into the existing folder and its same-named subfolders', async () => {
    const { created, resolve } = run(group('Refs', { choice: 'merge' }), 1);
    expect(await resolve([])).toBe(2);
    expect(await resolve(['Anatomy'])).toBe(4);
    expect(await resolve(['anatomy', 'Hands'])).toBe(100);
    expect(created).toEqual([['Hands', 4]]);
  });

  it('creates the tree once, even with parallel requests', async () => {
    const { created, resolve } = run(group('Refs', { choice: 'new' }), 1);
    const ids = await Promise.all([resolve(['Anatomy']), resolve(['Anatomy']), resolve([])]);
    expect(ids).toEqual([101, 101, 100]);
    expect(created).toEqual([
      ['Refs (3)', 1],
      ['Anatomy', 100],
    ]);
  });

  it('creates at the top level for the Inbox', async () => {
    const { created, resolve } = run(group('Sketches'), null);
    await resolve([]);
    expect(created).toEqual([['Sketches', null]]);
  });
});
