import { describe, expect, it } from 'vitest';
import { commit, redo, undo } from '@/lib/history';
import { segmentDistance } from '@/lib/segment';
import {
  addMark,
  atLength,
  cleanRulerStyle,
  moveLabel,
  dashFor,
  DEFAULT_RULER,
  EMPTY_DRAWING,
  protractorLine,
  restyle,
  rulerParts,
  clear,
  constrain,
  defineUnit,
  emptyHistory,
  erases,
  isBlank,
  measureLabel,
  measureTicks,
  removeMark,
  tickAt,
  toolForKey,
  unitNotches,
  unitText,
  type Drawing,
  type Mark,
} from './annotate';

const mark = (id: number, tool: Mark['tool'], points: number[], width = 2): Mark => ({ id, tool, points, colour: '#e5484d', width });
const drawing = (marks: Mark[], unit: number | null = null): Drawing => ({ marks, unit });

describe('history', () => {
  it('undoes and redoes, and a new change drops the redo steps', () => {
    let h = emptyHistory();
    h = commit(h, addMark(h.present, mark(1, 'pencil', [0, 0, 5, 5])));
    h = commit(h, addMark(h.present, mark(2, 'line', [0, 0, 10, 0])));
    expect(h.present.marks.map((m) => m.id)).toEqual([1, 2]);
    h = undo(h);
    expect(h.present.marks.map((m) => m.id)).toEqual([1]);
    h = redo(h);
    expect(h.present.marks.map((m) => m.id)).toEqual([1, 2]);
    h = undo(undo(h));
    expect(h.present.marks).toEqual([]);
    expect(undo(h)).toBe(h);
    h = commit(h, addMark(h.present, mark(3, 'rect', [0, 0, 4, 4])));
    expect(h.future).toEqual([]);
    expect(redo(h)).toBe(h);
  });

  it('makes a run of the same change one undo step', () => {
    let h = commit(emptyHistory(), addMark(EMPTY_DRAWING, mark(1, 'measure', [0, 0, 10, 0])));
    h = commit(h, restyle(h.present, 1, { lineWidth: 3 }), 'w');
    h = commit(h, restyle(h.present, 1, { lineWidth: 4 }), 'w');
    expect(h.present.marks[0]!.style).toEqual({ lineWidth: 4 });
    expect(undo(h).present.marks[0]!.style).toBeUndefined();
    expect(restyle(h.present, 1, null).marks[0]!.style).toBeUndefined();
  });

  it('skips changes that change nothing', () => {
    const h = emptyHistory();
    expect(commit(h, clear(h.present))).toBe(h);
    expect(commit(h, removeMark(h.present, 9))).toBe(h);
  });

  it('undoes a new unit back to the old one', () => {
    let h = commit(emptyHistory(), defineUnit(emptyHistory().present, mark(1, 'unit', [0, 0, 10, 0])));
    h = commit(h, defineUnit(h.present, mark(2, 'unit', [0, 0, 25, 0])));
    expect(h.present.unit).toBe(25);
    expect(undo(h).present.unit).toBe(10);
  });
});

describe('eraser', () => {
  it('takes away the measure lines it crosses', () => {
    const d = drawing([mark(1, 'measure', [0, 0, 100, 0]), mark(2, 'measure', [0, 50, 100, 50]), mark(3, 'pencil', [0, 0, 100, 0])], 20);
    const next = addMark(d, mark(4, 'eraser', [50, -5, 50, 5], 10));
    expect(next.marks.map((m) => m.id)).toEqual([2, 3, 4]);
    expect(next.unit).toBe(20);
  });

  it('measures how close a point is to a line', () => {
    expect(segmentDistance(5, 3, 0, 0, 10, 0)).toBe(3);
    expect(segmentDistance(-4, 3, 0, 0, 10, 0)).toBe(5);
    expect(segmentDistance(3, 4, 0, 0, 0, 0)).toBe(5);
    expect(erases(mark(1, 'eraser', [0, 20], 10), mark(2, 'measure', [0, 0, 10, 0]))).toBe(false);
    expect(erases(mark(1, 'eraser', [0, 5], 10), mark(2, 'measure', [0, 0, 10, 0]))).toBe(true);
  });

  it('only rubbed out marks count as blank', () => {
    expect(isBlank(drawing([]))).toBe(true);
    expect(isBlank(drawing([mark(1, 'eraser', [0, 0])]))).toBe(true);
    expect(isBlank(drawing([mark(1, 'line', [0, 0, 1, 1])]))).toBe(false);
  });
});

describe('measure', () => {
  const body = mark(2, 'measure', [10, 0, 10, 88]);

  it('shows pixels before there is a unit', () => {
    expect(measureLabel(body, drawing([body]))).toBe('88 px');
  });

  const unitLine = (len: number) => mark(9, 'unit', [0, 0, len, 0]);

  it('shows lengths in units once one is defined', () => {
    const d = defineUnit(drawing([body]), unitLine(15));
    expect(measureLabel(body, d)).toBe('5.9 units');
    expect(measureLabel(mark(3, 'measure', [0, 0, 15, 0]), d)).toBe('1 unit');
    expect(unitText(15.4)).toBe('1 unit = 15 px');
  });

  it('keeps the unit line on the image, one at a time', () => {
    let d = defineUnit(drawing([body]), unitLine(15));
    expect(d.marks.map((m) => m.tool)).toEqual(['measure', 'unit']);
    d = defineUnit(d, { ...unitLine(30), id: 10 });
    expect(d.unit).toBe(30);
    expect(d.marks.map((m) => m.id)).toEqual([2, 10]);
  });

  it('clears the unit with its line: by null, removing or erasing the line, or Clear', () => {
    const d = defineUnit(drawing([body]), unitLine(15));
    expect(defineUnit(d, null)).toEqual({ marks: [body], unit: null });
    expect(removeMark(d, 9)).toEqual({ marks: [body], unit: null });
    expect(addMark(d, mark(11, 'eraser', [5, -3, 5, 3], 6)).unit).toBeNull();
    expect(clear(d)).toEqual({ marks: [], unit: null });
    expect(defineUnit(drawing([body]), null).marks).toEqual([body]);
  });

  it('puts the protractor one unit from its start, towards the pointer', () => {
    expect(protractorLine(10, 10, 10, 100, 20)).toEqual([10, 10, 10, 30]);
  });

  it('puts a notch every unit, none on the end', () => {
    expect(unitNotches(88, 15).map((f) => Math.round(f * 88))).toEqual([15, 30, 45, 60, 75]);
    expect(unitNotches(90, 15).map((f) => Math.round(f * 90))).toEqual([15, 30, 45, 60, 75]);
    expect(unitNotches(10, 15)).toEqual([]);
    expect(unitNotches(88, null)).toEqual([]);
    expect(unitNotches(1e6, 1)).toHaveLength(500);
  });

  it('lays out notches by units, by proportions, or none', () => {
    const d = drawing([], 15);
    const ruler = mark(1, 'measure', [0, 0, 88, 0]);
    expect(rulerParts(ruler, d, DEFAULT_RULER, 1, 1).ticks).toHaveLength(2 + 5);
    expect(rulerParts({ ...ruler, style: { graduation: 'none' } }, d, DEFAULT_RULER, 1, 1).ticks).toHaveLength(2);
    const prop = rulerParts({ ...ruler, style: { graduation: 'proportions', quarters: true } }, d, DEFAULT_RULER, 1, 1);
    expect(prop.ticks).toHaveLength(2 + 5);
    expect(prop.marks.map((m) => m.text)).toEqual(['¼', '⅓', '½', '⅔', '¾']);
    expect(rulerParts({ ...ruler, style: { showValue: false } }, d, DEFAULT_RULER, 1, 1).value).toBeNull();
    // the unit line has no notches and reads "1 unit"
    const u = rulerParts(mark(2, 'unit', [0, 0, 15, 0]), d, DEFAULT_RULER, 2, 1);
    expect(u.ticks).toHaveLength(2);
    expect(u.value?.text).toBe('1 unit');
    expect(u.line).toEqual([0, 0, 30, 0]);
  });

  it("makes the unit line's dashes grow with its width", () => {
    expect(dashFor(2)).toEqual([5, 6]);
    expect(dashFor(8)).toEqual([20, 24]);
    expect(rulerParts(mark(2, 'unit', [0, 0, 15, 0], 0), drawing([]), { ...DEFAULT_RULER, lineWidth: 8 }, 1, 1).dash).toEqual([20, 24]);
    expect(rulerParts(mark(1, 'measure', [0, 0, 15, 0]), drawing([]), DEFAULT_RULER, 1, 1).dash).toBeNull();
  });

  it('moves a length label by its offset', () => {
    const d = moveLabel(drawing([mark(1, 'measure', [0, 0, 20, 0])]), 1, [5, -10]);
    expect(rulerParts(d.marks[0]!, d, DEFAULT_RULER, 2, 1).value).toMatchObject({ x: 30, y: -20 });
    expect(moveLabel(d, 99, [1, 1])).toBe(d);
  });

  it('reads ruler settings back safely', () => {
    expect(cleanRulerStyle(undefined)).toEqual(DEFAULT_RULER);
    expect(cleanRulerStyle({ lineWidth: 99, colour: 'red', graduation: 'x', notchSize: 1.26 })).toMatchObject({
      lineWidth: 40,
      colour: DEFAULT_RULER.colour,
      graduation: 'units',
      notchSize: 1.3,
    });
  });

  it('puts the end ticks and notches square to the line', () => {
    expect(measureTicks({ points: [0, 0, 10, 0] }, 5)).toEqual([
      [0, -5, 0, 5],
      [10, -5, 10, 5],
    ]);
    expect(tickAt([0, 0, 0, 10], 0.5, 2)).toEqual([2, 5, -2, 5]);
  });

  it('keeps a ruler at a locked length while it turns', () => {
    expect(atLength(0, 0, 3, 4, 10)).toEqual([6, 8]);
    expect(atLength(5, 5, 5, 5, 10)).toEqual([15, 5]);
  });
});

describe('constrain', () => {
  it('snaps lines to 45° steps, keeping their length', () => {
    expect(constrain('line', 0, 0, 10, 1)).toEqual([10.049876, 0]);
    const [x, y] = constrain('arrow', 0, 0, 10, 9);
    expect(x).toBeCloseTo(y);
    expect(Math.hypot(x, y)).toBeCloseTo(Math.hypot(10, 9));
    expect(constrain('measure', 5, 5, 6, -20)).toEqual([5, 5 - Math.hypot(1, 25)].map((v) => Math.round(v * 1e6) / 1e6));
  });

  it('makes boxes square, as big as the longer side', () => {
    expect(constrain('rect', 0, 0, 10, -4)).toEqual([10, -10]);
    expect(constrain('ellipse', 0, 0, -3, 8)).toEqual([-8, 8]);
  });

  it('leaves freehand alone', () => {
    expect(constrain('pencil', 0, 0, 3, 7)).toEqual([3, 7]);
  });
});

it('maps keys to tools', () => {
  const k = (key: string, shiftKey = false) => ({ key, code: `Key${key.toUpperCase()}`, shiftKey, ctrlKey: false, metaKey: false, altKey: false });
  expect(toolForKey(k('p'))).toBe('pencil');
  expect(toolForKey(k('x'))).toBe('eraser');
  expect(toolForKey(k('l'))).toBe('line');
  expect(toolForKey(k('m'))).toBe('measure');
  expect(toolForKey(k('u'))).toBe('unit');
  expect(toolForKey(k('o'))).toBe('protractor');
  expect(toolForKey(k('a'))).toBeNull();
  expect(toolForKey(k('P', true))).toBeNull();
});
