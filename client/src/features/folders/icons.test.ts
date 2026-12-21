import { Filter, Folder, FolderOpen, Star } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { FOLDER_ICONS, folderIcon, searchIcons } from './icons';

describe('folder icons', () => {
  it('draws the chosen icon', () => {
    expect(folderIcon({ kind: 'folder', icon: 'star' })).toBe(Star);
  });

  it('opens the default folder icon only', () => {
    expect(folderIcon({ kind: 'folder', icon: null }, true)).toBe(FolderOpen);
    expect(folderIcon({ kind: 'folder', icon: 'star' }, true)).toBe(Star);
    expect(folderIcon({ kind: 'smart', icon: null }, true)).toBe(Filter);
  });

  it('falls back to the default for its kind', () => {
    expect(folderIcon({ kind: 'folder', icon: null })).toBe(Folder);
    expect(folderIcon({ kind: 'folder', icon: 'gone-from-the-set' })).toBe(Folder);
    expect(folderIcon({ kind: 'smart', icon: null })).toBe(Filter);
  });

  it('has names the server accepts', () => {
    for (const name of Object.keys(FOLDER_ICONS)) expect(name).toMatch(/^[a-z0-9-]{1,32}$/);
  });

  it('finds icons by keyword', () => {
    expect(searchIcons('pet')).toContain('cat');
    expect(searchIcons('')).toHaveLength(Object.keys(FOLDER_ICONS).length);
  });
});
