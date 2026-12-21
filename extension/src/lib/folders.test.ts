import { expect, it } from 'vitest';
import type { FolderInfo } from './api';
import { folderOptions } from './folders';
import { pushRecent } from './recent';

const f = (id: number, name: string, parent: number | null = null, kind: 'folder' | 'smart' = 'folder'): FolderInfo => ({ id, name, parent, kind, position: id });
const all = [f(1, 'Characters'), f(2, 'Winter', 1), f(3, 'Landscapes'), f(4, 'Recent smart', null, 'smart')];

it('lists recent folders first, then the rest by path, never smart folders', () => {
  const opts = folderOptions(all, '', [3, 4, 99]);
  expect(opts.map((o) => o.path)).toEqual(['Landscapes', 'Characters', 'Characters / Winter']);
});

it('matches typed text fuzzily and gives the path', () => {
  const opts = folderOptions(all, 'wntr', []);
  expect(opts[0]).toMatchObject({ folder: { id: 2 }, path: 'Characters / Winter' });
});

it('pushRecent keeps five, newest first, no repeats', () => {
  expect(pushRecent([1, 2, 3, 4, 5], 3)).toEqual([3, 1, 2, 4, 5]);
  expect(pushRecent([1, 2, 3, 4, 5], 6)).toEqual([6, 1, 2, 3, 4]);
});
