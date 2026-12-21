import { describe, expect, it } from 'vitest';
import { moveRect, pointIn, polygonRect, rectFromPoints, rectPolygon, resizeRect } from './rect';

const close = (a: object, b: object) => {
  for (const [k, v] of Object.entries(b)) expect((a as Record<string, number>)[k]).toBeCloseTo(v as number);
};

describe('note boxes', () => {
  it('turns a box into four corners and back', () => {
    const r = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const p = rectPolygon(r);
    expect(p).toHaveLength(4);
    close(polygonRect(p), r);
  });

  it('draws any polygon as the box around it', () => {
    close(
      polygonRect([
        [0.5, 0.1],
        [0.9, 0.5],
        [0.2, 0.7],
      ]),
      { x: 0.2, y: 0.1, w: 0.7, h: 0.6 },
    );
  });

  it('draws a box between two points in any direction, inside the image', () => {
    close(rectFromPoints(0.6, 0.8, 0.2, 0.1), {
      x: 0.2,
      y: 0.1,
      w: 0.4,
      h: 0.7,
    });
    close(rectFromPoints(0.5, 0.5, 1.4, -0.2), {
      x: 0.5,
      y: 0,
      w: 0.5,
      h: 0.5,
    });
  });

  it('moves a box but stops at the edges', () => {
    const r = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
    close(moveRect(r, 0.1, 0.2), { x: 0.2, y: 0.3, w: 0.2, h: 0.2 });
    close(moveRect(r, -0.5, 0.95), { x: 0, y: 0.8, w: 0.2, h: 0.2 });
  });

  it('resizes from a handle, keeping the opposite side', () => {
    const r = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
    close(resizeRect(r, 'se', 0.1, 0.1), { x: 0.2, y: 0.2, w: 0.5, h: 0.5 });
    close(resizeRect(r, 'nw', -0.1, 0.1), { x: 0.1, y: 0.3, w: 0.5, h: 0.3 });
    close(resizeRect(r, 'n', 0.3, -0.1), { x: 0.2, y: 0.1, w: 0.4, h: 0.5 });
    close(resizeRect(r, 'w', 0, 0.3), { x: 0.2, y: 0.2, w: 0.4, h: 0.4 });
  });

  it('keeps a resized box above its smallest size and inside the image', () => {
    const r = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
    close(resizeRect(r, 'e', -0.5, 0, 0.05, 0.05), { x: 0.2, w: 0.05 });
    close(resizeRect(r, 'sw', -0.5, 0.9), { x: 0, y: 0.2, w: 0.6, h: 0.8 });
  });

  it('maps a pointer to image fractions', () => {
    const box = { left: 100, top: 50, width: 200, height: 100 };
    expect(pointIn(box, 150, 75)).toEqual({ x: 0.25, y: 0.25 });
    expect(pointIn(box, 0, 500)).toEqual({ x: 0, y: 1 });
  });
});
