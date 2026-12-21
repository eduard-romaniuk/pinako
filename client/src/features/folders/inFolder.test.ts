import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import type { BoardSummary } from '@/features/boards/types';
import { folderContents, folderCountsLabel } from './inFolder';

const f = (id: number, parent: number | null, position: number, kind: Folder['kind'] = 'folder', name = `f${id}`) => ({ id, parent, position, kind, name }) as Folder;
const b = (id: number, name: string, folderIds: number[]) => ({ id, name, folders: folderIds.map((id) => ({ id })) }) as BoardSummary;

describe('folderContents', () => {
  const folders = [f(1, null, 0), f(2, 1, 1), f(3, 1, 0, 'smart'), f(4, 2, 0)];
  const boards = [b(1, 'Zebra', [1]), b(2, 'Cloak', [1, 2]), b(3, 'Elsewhere', [])];
  it('lists direct subfolders and smart folders in tree order, then boards by name', () => {
    const c = folderContents(1, folders, boards);
    expect(c.folders.map((x) => x.id)).toEqual([3, 2]);
    expect(c.boards.map((x) => x.name)).toEqual(['Cloak', 'Zebra']);
  });
  it('counts each kind separately and leaves out zeros', () => {
    expect(folderCountsLabel(20, folderContents(1, folders, boards))).toBe('20 items · 1 folder · 1 smart folder · 2 boards');
    expect(folderCountsLabel(1, folderContents(4, folders, boards))).toBe('1 item');
    expect(folderCountsLabel(0, folderContents(2, folders, boards))).toBe('0 items · 1 folder · 1 board');
  });
});
