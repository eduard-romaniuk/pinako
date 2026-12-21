import { describe, expect, it } from 'vitest';
import type { Folder } from '@/api/types';
import { deleteExtra } from './FolderMenu';

const f = (id: number, parent: number | null, kind: Folder['kind'] = 'folder') => ({ id, parent, kind, name: `f${id}` }) as Folder;

describe('deleteExtra', () => {
  it('names the subfolders and smart folders that go too, and what stays', () => {
    const folders = [f(1, null), f(2, 1), f(3, 1, 'smart'), f(4, 2, 'smart')];
    expect(deleteExtra(folders, new Set([1, 2, 3, 4]), 1)).toBe(
      ' This also deletes its subfolder and the 2 smart folders inside. Items and boards filed there stay in your library.',
    );
    expect(deleteExtra(folders, new Set([2, 4]), 2)).toBe(' This also deletes the smart folder inside. Items and boards filed there stay in your library.');
    expect(deleteExtra(folders, new Set([3]), 3)).toBe(' The items stay in your library.');
  });
});
