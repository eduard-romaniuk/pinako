import { describe, expect, it } from 'vitest';
import { IDENTITY, imageStyle, isIdentity, rotateBy, shownAngle, transformCss, type ViewTransform } from './viewTransform';

const t = (p: Partial<ViewTransform>): ViewTransform => ({ ...IDENTITY, ...p });

describe('rotateBy', () => {
  it('turns clockwise and wraps', () => {
    let v = IDENTITY;
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) seen.push((v = rotateBy(v, 1)).rotate);
    expect(seen).toEqual([90, 180, 270, 0]);
  });
  it('turns counter-clockwise from 0 to 270', () => {
    expect(rotateBy(IDENTITY, -1).rotate).toBe(270);
  });
  it('keeps the on-screen direction when mirrored', () => {
    const v = rotateBy(t({ flipH: true }), 1);
    expect(v.flipH).toBe(true);
    expect(v.rotate).toBe(270);
    expect(shownAngle(v)).toBe(90);
  });
  it('treats both flips as no mirror', () => {
    expect(rotateBy(t({ flipH: true, flipV: true }), 1).rotate).toBe(90);
  });
});

describe('css', () => {
  it('has no transform or filter for the identity', () => {
    expect(isIdentity(IDENTITY)).toBe(true);
    expect(imageStyle(IDENTITY)).toEqual({ transform: undefined, filter: undefined });
  });
  it('puts the flip after the rotation on screen', () => {
    expect(transformCss(t({ flipH: true, rotate: 90 }))).toBe('scale(-1, 1) rotate(90deg)');
  });
  it('uses a grayscale filter', () => {
    expect(imageStyle(t({ grayscale: true })).filter).toBe('grayscale(1)');
    expect(isIdentity(t({ grayscale: true }))).toBe(false);
  });
});
