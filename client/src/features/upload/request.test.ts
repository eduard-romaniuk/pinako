import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';

const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
vi.stubGlobal('document', doc);
const { guarded, isCutOff, reasonOf } = await import('./request');
const comeBack = () => doc.dispatchEvent(new Event('visibilitychange'));

/** A request that never answers by itself. */
const silent = (signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

describe('guarded', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('gives up a request that stays silent after coming back', async () => {
    const result = guarded(silent, 1000).catch((e) => e);
    comeBack();
    await vi.advanceTimersByTimeAsync(1000);
    expect(isCutOff(await result)).toBe(true);
  });

  it('leaves slow requests alone while the page was never hidden, or while they move', async () => {
    let ended = 0;
    let moves = () => {};
    void guarded(silent, 1000).catch(() => ended++);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ended).toBe(0);
    void guarded((signal, alive) => {
      moves = alive;
      return silent(signal);
    }, 1000).catch(() => (ended += 10));
    comeBack();
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(600);
      moves();
    }
    expect(ended).toBe(1);
  });
});

describe('reasonOf', () => {
  it('tells a lost connection from a refusal', () => {
    expect(reasonOf(new ApiError(0, 'NetworkError', '', ''))).toContain('connection was lost');
    expect(reasonOf(new TypeError('Failed to fetch'))).toContain('connection was lost');
    expect(reasonOf(new ApiError(400, 'X', '', 'Too large.'))).toBe('Too large.');
  });
});
