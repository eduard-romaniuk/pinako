import { describe, expect, it } from 'vitest';
import { centreRect, clampRect, cropStyle, cropToRect, rectToCrop, resizeFrom, zoomedBox } from './thumbCrop';

describe('thumbnail crop', () => {
  it('starts from the centre crop', () => {
    expect(centreRect(400, 800)).toEqual({ left: 0, top: 200, side: 400 });
    expect(cropToRect(null, 800, 400)).toEqual({ left: 200, top: 0, side: 400 });
  });

  it('keeps the square inside the image and not too small', () => {
    expect(clampRect({ left: -10, top: 700, side: 300 }, 400, 800)).toEqual({ left: 0, top: 500, side: 300 });
    expect(clampRect({ left: 0, top: 0, side: 900 }, 400, 800).side).toBe(400);
    expect(clampRect({ left: 0, top: 0, side: 1 }, 400, 800).side).toBe(40);
  });

  it('turns a square into a crop and back', () => {
    const crop = rectToCrop({ left: 100, top: 200, side: 200 }, 400, 800);
    expect(crop).toEqual({ x: 0.25, y: 0.25, size: 0.5 });
    expect(cropToRect(crop, 400, 800)).toEqual({ left: 100, top: 200, side: 200 });
  });

  it('saves the centre crop as no crop', () => {
    expect(rectToCrop(centreRect(400, 800), 400, 800)).toBeNull();
  });

  it('places the image so the box shows the crop', () => {
    const style = cropStyle({ x: 0.25, y: 0.25, size: 0.5 }, 400, 800);
    expect(style).toMatchObject({ width: '200%', height: '400%', left: '-50%', top: '-100%' });
  });

  it('clamps a crop that no longer fits the image', () => {
    // A custom thumbnail with another shape than the crop was made for.
    const style = cropStyle({ x: 0.9, y: 0, size: 1 }, 800, 400);
    expect(style).toMatchObject({ left: '-100%', top: '0%' });
  });
});

describe('zoomedBox', () => {
  it('grows with the zoom of the crop', () => {
    expect(zoomedBox({ w: 200, h: 200 }, null)).toEqual({ w: 200, h: 200 });
    expect(zoomedBox({ w: 200, h: 200 }, { x: 0, y: 0, size: 0.5 })).toEqual({ w: 400, h: 400 });
  });
});

describe('resizeFrom', () => {
  const start = { left: 100, top: 200, side: 200 };
  it('keeps the opposite corner in place', () => {
    expect(resizeFrom('se', start, 350, 420, 400, 800)).toEqual({ left: 100, top: 200, side: 250 });
    expect(resizeFrom('nw', start, 250, 350, 400, 800)).toEqual({ left: 250, top: 350, side: 50 });
  });
  it('stays inside the image and above the smallest size', () => {
    expect(resizeFrom('se', start, 900, 900, 400, 800).side).toBe(300);
    expect(resizeFrom('nw', start, 299, 399, 400, 800).side).toBe(40);
  });
});
