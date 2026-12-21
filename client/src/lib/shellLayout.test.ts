import { describe, expect, it } from 'vitest';
import { INSPECTOR, MIN_PAGE_W, SIDEBAR, clampWidth, inspectorDocks, isFocusPage } from './shellLayout';

describe('shell layout', () => {
  it('keeps panel widths inside their limits', () => {
    expect(clampWidth(100, SIDEBAR)).toBe(SIDEBAR.min);
    expect(clampWidth(999, SIDEBAR)).toBe(SIDEBAR.max);
    expect(clampWidth(300.4, INSPECTOR)).toBe(300);
  });
  it('starts the sidebar collapsed on the item page and the board editor only', () => {
    expect(isFocusPage('/item/12')).toBe(true);
    expect(isFocusPage('/board/3')).toBe(true);
    expect(isFocusPage('/boards')).toBe(false);
    expect(isFocusPage('/')).toBe(false);
    expect(isFocusPage('/folder/2')).toBe(false);
  });
  it('docks the inspector while the page keeps enough room', () => {
    expect(inspectorDocks(1600, 240, 320)).toBe(true);
    expect(inspectorDocks(1100, 240, 320)).toBe(false);
    expect(inspectorDocks(1100, 52, 320)).toBe(true);
    expect(inspectorDocks(240 + 320 + MIN_PAGE_W, 240, 320)).toBe(true);
    expect(inspectorDocks(240 + 320 + MIN_PAGE_W - 1, 240, 320)).toBe(false);
  });
});
