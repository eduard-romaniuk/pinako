import { describe, expect, it } from 'vitest';
import { addPending, settlePending } from './pendingFilters';

describe('pending filter changes', () => {
  it('records a change that alters the search', () => {
    expect(addPending(null, '/', ['-dress'], '-dress', 'dress')).toEqual({ path: '/', tokens: ['-dress'], qs: ['-dress'] });
  });

  it('ignores a change that leaves the search as it is', () => {
    expect(addPending(null, '/', ['dress'], 'dress', 'dress')).toBeNull();
  });

  it('builds a second click on the first one before the address catches up', () => {
    const first = addPending(null, '/', ['-dress'], '-dress', 'dress');
    const second = addPending(first, '/', ['-dress', 'ar:..0.9'], '-dress ar:..0.9', 'dress');
    expect(second?.tokens).toEqual(['-dress', 'ar:..0.9']);
    expect(second?.qs).toEqual(['-dress', '-dress ar:..0.9']);
  });

  it('keeps the pending state while earlier changes arrive', () => {
    const p = { path: '/', tokens: ['-dress', 'ar:..0.9'], qs: ['-dress', '-dress ar:..0.9'] };
    expect(settlePending(p, '-dress')).toBe(p);
  });

  it('drops it once the last change arrived', () => {
    const p = { path: '/', tokens: ['-dress', 'ar:..0.9'], qs: ['-dress', '-dress ar:..0.9'] };
    expect(settlePending(p, '-dress ar:..0.9')).toBeNull();
  });

  it('drops it when the address moves elsewhere', () => {
    const p = { path: '/', tokens: ['-dress'], qs: ['-dress'] };
    expect(settlePending(p, 'cat')).toBeNull();
  });
});
