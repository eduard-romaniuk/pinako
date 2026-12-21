import { describe, expect, it } from 'vitest';
import { placeMenu } from './ContextMenu';

describe('placeMenu', () => {
  it('opens at the cursor when it fits', () => {
    expect(placeMenu(100, 100, 200, 150, 1000, 800)).toEqual({ left: 100, top: 100 });
  });
  it('flips left and up near the right and bottom edges', () => {
    expect(placeMenu(950, 750, 200, 150, 1000, 800)).toEqual({ left: 750, top: 600 });
  });
  it('stays inside a window too small to flip into', () => {
    expect(placeMenu(50, 50, 200, 150, 220, 160)).toEqual({ left: 8, top: 8 });
  });
});
