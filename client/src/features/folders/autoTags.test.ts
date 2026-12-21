import { describe, expect, it } from 'vitest';
import type { Folder, MicroTag } from '@/api/types';
import { addedNames, autoTagsLabel, ownAutoTagNames, savedText, saveNote } from './autoTags';

const tag = (name: string): MicroTag => ({ names: [name, `${name}_alias`], type: 'general', category: null, usages: 1 });

describe('auto-tags helpers', () => {
  it('reads the first name of each own tag', () => {
    expect(ownAutoTagNames({ autoTags: [tag('cat'), tag('cute')] } as Folder)).toEqual(['cat', 'cute']);
  });

  it('finds added names, ignoring case', () => {
    expect(addedNames(['cat'], ['Cat', 'dog'])).toEqual(['dog']);
    expect(addedNames(['cat', 'dog'], ['cat'])).toEqual([]);
  });

  it('explains what saving does', () => {
    expect(saveNote(0, 1)).toBe("Items you file here get these tags. Removing a tag doesn't take it off any item.");
    expect(saveNote(1, 1)).toBe("Saving adds the new tags to the 1 item already here. Removing a tag doesn't take it off any item.");
    expect(saveNote(1280, 1)).toContain('the 1,280 items already here');
    expect(saveNote(5, 0)).toMatch(/^New tags are added to the 5 items/);
  });

  it('words the toast', () => {
    expect(savedText(0)).toBe('Auto-tags saved');
    expect(savedText(1)).toBe('Tagged 1 item');
    expect(savedText(128)).toBe('Tagged 128 items');
  });

  it('labels the sidebar mark', () => {
    expect(autoTagsLabel({ autoTags: [] })).toBeNull();
    expect(autoTagsLabel({ autoTags: [tag('cat'), tag('cute')] })).toBe('Auto-tags: cat, cute');
  });
});
