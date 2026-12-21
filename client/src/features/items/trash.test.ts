import { describe, expect, it } from 'vitest';
import { dropFlash } from '@/features/folders/useItemDrop';
import { trashedText } from './trash';

describe('trash and drop messages', () => {
  it('says how many went to the Trash', () => {
    expect(trashedText(1)).toBe('Moved to Trash');
    expect(trashedText(3)).toBe('3 items moved to Trash');
  });
  it('flashes only what a drop added', () => {
    expect(dropFlash(2)).toBe('+2');
    expect(dropFlash(0)).toBe('Already there');
  });
});
