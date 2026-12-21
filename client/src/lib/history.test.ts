import { describe, expect, it } from 'vitest';
import { canRedo, canUndo, commit, HISTORY_LIMIT, redo, replace, start, undo } from './history';

describe('history', () => {
  it('undoes and redoes steps', () => {
    let h = start('a');
    h = commit(h, 'b');
    h = commit(h, 'c');
    expect(h.present).toBe('c');
    h = undo(h);
    expect(h.present).toBe('b');
    h = undo(h);
    expect(h.present).toBe('a');
    expect(canUndo(h)).toBe(false);
    h = redo(h);
    h = redo(h);
    expect(h.present).toBe('c');
    expect(canRedo(h)).toBe(false);
  });

  it('forgets the redo steps on a new change', () => {
    let h = commit(commit(start('a'), 'b'), 'c');
    h = undo(h);
    h = commit(h, 'd');
    expect(canRedo(h)).toBe(false);
    expect(undo(h).present).toBe('b');
  });

  it('ignores a commit of the same value', () => {
    const h = start({});
    expect(commit(h, h.present)).toBe(h);
  });

  it('replaces without a step', () => {
    const h = replace(commit(start('a'), 'b'), 'c');
    expect(h.present).toBe('c');
    expect(undo(h).present).toBe('a');
  });

  it('keeps a limited number of steps', () => {
    let h = start(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = commit(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
    expect(h.past[0]).toBe(20);
  });

  it('does nothing to undo or redo at the ends', () => {
    const h = start('a');
    expect(undo(h)).toBe(h);
    expect(redo(h)).toBe(h);
  });
});
