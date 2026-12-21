import { describe, expect, it } from 'vitest';
import { shortcutById } from '@/lib/shortcuts';
import { matchesFind } from './Shortcuts';

const grayscale = shortcutById.get('item.grayscale')!;

describe('the find field', () => {
  it('matches the action name', () => {
    expect(matchesFind(grayscale, 'G', 'gray')).toBe(true);
    expect(matchesFind(grayscale, 'G', 'flip')).toBe(false);
  });

  it('matches a key by its name', () => {
    expect(matchesFind(grayscale, 'G', 'g')).toBe(true);
    expect(matchesFind(grayscale, 'B', 'b')).toBe(true);
    // one letter looks at keys only, not every name with that letter
    expect(matchesFind(grayscale, 'B', 'g')).toBe(false);
    expect(matchesFind(shortcutById.get('item.rotateBack')!, 'Shift + R', 'r')).toBe(true);
    expect(matchesFind(shortcutById.get('anywhere.goto')!, 'Ctrl + J', 'ctrl')).toBe(true);
    expect(matchesFind(shortcutById.get('anywhere.goto')!, 'Ctrl + J', 'ctrl + j')).toBe(true);
  });

  it('shows everything when empty', () => {
    expect(matchesFind(grayscale, 'G', '  ')).toBe(true);
  });
});
