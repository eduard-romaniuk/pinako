import { describe, expect, it } from 'vitest';
import { applyTool, cleanSettings, DEFAULT_SETTINGS, dropGuide, gridLines, imageStyle, isOff, TOOLS_OFF, toolForKey } from './imageTools';

describe('applyTool', () => {
  it('turns simple tools on and off', () => {
    const on = applyTool(TOOLS_OFF, 'grayscale');
    expect(on.grayscale).toBe(true);
    expect(applyTool(on, 'grayscale').grayscale).toBe(false);
  });
  it('lets Silhouette and Edges exclude each other', () => {
    const sil = applyTool(TOOLS_OFF, 'silhouette');
    expect(sil.mode).toBe('silhouette');
    expect(applyTool(sil, 'edges').mode).toBe('edges');
    expect(applyTool(sil, 'silhouette').mode).toBe(null);
  });
  it('turns the light table on and off', () => {
    const on = applyTool(TOOLS_OFF, 'light');
    expect(on.light).toBe(true);
    expect(isOff(on)).toBe(false);
    expect(applyTool(on, 'light')).toEqual(TOOLS_OFF);
  });
  it('resets everything', () => {
    const t = ['flipH', 'blur', 'edges', 'light', 'grid'].reduce((s, k) => applyTool(s, k as never), TOOLS_OFF);
    expect(isOff(t)).toBe(false);
    expect(applyTool(t, 'reset')).toEqual(TOOLS_OFF);
  });
});

describe('toolForKey', () => {
  it('maps the keys', () => {
    expect(toolForKey({ key: 'H', code: 'KeyH', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe('flipH');
    expect(toolForKey({ key: 'r', code: 'KeyR', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe('grid');
    expect(toolForKey({ key: 'T', code: 'KeyT', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe('light');
    expect(toolForKey({ key: '0', code: 'Digit0', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe('reset');
    expect(toolForKey({ key: 'Insert', code: 'Numpad0', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe('reset');
    expect(toolForKey({ key: 'x', code: 'KeyX', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false })).toBe(null);
  });
});

describe('imageStyle', () => {
  it('has nothing when all is off', () => {
    expect(imageStyle(TOOLS_OFF, DEFAULT_SETTINGS, false)).toEqual({ transform: undefined, filter: undefined });
  });
  it('combines the H flip with Auto-flip', () => {
    expect(imageStyle(TOOLS_OFF, DEFAULT_SETTINGS, true).transform).toBe('scale(-1, 1)');
    expect(imageStyle({ ...TOOLS_OFF, flipH: true }, DEFAULT_SETTINGS, true).transform).toBeUndefined();
    expect(imageStyle({ ...TOOLS_OFF, flipV: true }, DEFAULT_SETTINGS, false).transform).toBe('scale(1, -1)');
  });
  it('stacks black and white with blur', () => {
    expect(imageStyle({ ...TOOLS_OFF, grayscale: true, blur: true }, { ...DEFAULT_SETTINGS, blur: 5 }, false).filter).toBe('grayscale(1) blur(5px)');
  });
});

describe('gridLines', () => {
  it('draws thirds', () => {
    expect(gridLines(DEFAULT_SETTINGS).x).toEqual([1 / 3, 2 / 3]);
  });
  it('draws the golden ratio', () => {
    const { y } = gridLines({ ...DEFAULT_SETTINGS, gridKind: 'golden' });
    expect(y[0]).toBeCloseTo(0.382, 3);
    expect(y[1]).toBeCloseTo(0.618, 3);
  });
  it('draws custom columns and rows', () => {
    const g = gridLines({ ...DEFAULT_SETTINGS, gridKind: 'custom', columns: 4, rows: 1 });
    expect(g.x).toEqual([0.25, 0.5, 0.75]);
    expect(g.y).toEqual([]);
  });
});

describe('cleanSettings', () => {
  it('fills in and clamps what was stored', () => {
    expect(cleanSettings(null)).toEqual(DEFAULT_SETTINGS);
    const s = cleanSettings({ blur: 99, columns: 0, gridKind: 'nope', gridOpacity: 3, edgesInvert: true, lightOpacity: 95 });
    expect(s.blur).toBe(30);
    expect(s.columns).toBe(1);
    expect(s.gridKind).toBe('thirds');
    expect(s.gridOpacity).toBe(10);
    expect(s.edgesInvert).toBe(true);
    expect(s.lightOpacity).toBe(90);
  });
});

describe('dropGuide', () => {
  it('keeps guides on the image and removes ones dragged off', () => {
    expect(dropGuide(0.4)).toBe(0.4);
    expect(dropGuide(1.01)).toBe(1);
    expect(dropGuide(-0.2)).toBe(null);
    expect(dropGuide(1.3)).toBe(null);
  });
});
