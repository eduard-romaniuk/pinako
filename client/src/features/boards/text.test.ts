import { describe, expect, it } from 'vitest';
import { fitText, layoutText, newTextSize, wrapLines } from './text';
import type { BoardElement } from './types';

// every character is 10 wide
const m = (t: string) => t.length * 10;

describe('wrapLines', () => {
  it('keeps short lines and explicit breaks', () => {
    expect(wrapLines('hello\nworld', 200, m)).toEqual(['hello', 'world']);
  });
  it('wraps at spaces', () => {
    expect(wrapLines('one two three four', 90, m)).toEqual(['one two', 'three', 'four']);
  });
  it('does not wrap without a width', () => {
    expect(wrapLines('one two three four', null, m)).toEqual(['one two three four']);
  });
  it('cuts a word wider than the box', () => {
    expect(wrapLines('abcdefghij', 40, m)).toEqual(['abcd', 'efgh', 'ij']);
  });
  it('keeps empty lines', () => {
    expect(wrapLines('a\n\nb', 100, m)).toEqual(['a', '', 'b']);
  });
  it('wraps each paragraph on its own', () => {
    expect(wrapLines('aa bb\ncc dd', 25, m)).toEqual(['aa', 'bb', 'cc', 'dd']);
  });
});

const text = (extra: Partial<BoardElement> = {}): BoardElement => ({ id: 't', type: 'text', x: 0, y: 0, w: 100, h: 0, rotation: 0, text: 'one two three', size: 20, ...extra });

describe('layoutText', () => {
  it('wraps at the element width and takes 1.25 lines of the font size per line', () => {
    const l = layoutText(text({ w: 60 }), m);
    expect(l.lines).toEqual(['one', 'two', 'three']);
    expect(l.h).toBe(3 * 25);
    expect(l.w).toBe(60);
  });
  it('is as wide as its longest line when auto-width', () => {
    const l = layoutText(text({ auto: true, text: 'ab\nabcd' }), m);
    expect(l.lines).toEqual(['ab', 'abcd']);
    expect(l.w).toBe(42);
  });
  it('leaves room around the words when there is a background', () => {
    const l = layoutText(text({ w: 100, background: '#ecd97a' }), m);
    // 100 - 2 * 12 = 76 wide: "one two" is 70
    expect(l.lines).toEqual(['one two', 'three']);
    expect(l.w).toBe(100);
    expect(l.h).toBe(2 * 25 + 24);
  });
  it('is padded on every side when auto-width with a background', () => {
    const l = layoutText(text({ auto: true, text: 'abcd', background: '#fff' }), m);
    expect(l.w).toBe(42 + 24);
  });
  it('is one line high when empty', () => {
    expect(layoutText(text({ text: '' }), m).h).toBe(25);
  });
});

describe('fitText', () => {
  it('sets the height of a text from its lines', () => {
    const p = fitText(text({ w: 60 }), { size: 10 }, m);
    expect(p.size).toBe(10);
    expect(p.h).toBe(3 * 12.5);
  });
  it('lets an auto-width text follow its words', () => {
    expect(fitText(text({ auto: true }), { text: 'abcdefghij' }, m).w).toBe(102);
  });
  it('adds the room for a background to the box', () => {
    const p = fitText(text({ w: 60, background: '#fff' }), { text: 'one' }, m);
    expect(p.h).toBe(25 + 24);
  });
});

describe('newTextSize', () => {
  it('keeps the size at 100% and closer', () => {
    expect(newTextSize(24, 1)).toBe(24);
    expect(newTextSize(24, 2)).toBe(24);
  });
  it('makes up for zooming out, so the text shows at the chosen size', () => {
    expect(newTextSize(24, 0.3)).toBe(80);
    expect(newTextSize(24, 0.5)).toBe(48);
  });
  it('stops at the largest size', () => {
    expect(newTextSize(200, 0.1)).toBe(400);
  });
});
