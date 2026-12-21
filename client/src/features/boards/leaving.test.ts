import { describe, expect, it } from 'vitest';
import { savedAfterLeaving, saveOnLeaving } from './leaving';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('saves after leaving a board', () => {
  it('has nothing to wait for on a board that was not left', async () => {
    let done = false;
    void savedAfterLeaving(1).then(() => (done = true));
    await tick();
    expect(done).toBe(true);
  });

  it('holds a reopen until the save has landed', async () => {
    let land!: () => void;
    saveOnLeaving(2, new Promise<void>((r) => (land = r)));
    let done = false;
    void savedAfterLeaving(2).then(() => (done = true));
    await tick();
    expect(done).toBe(false);
    land();
    await tick();
    expect(done).toBe(true);
  });

  it('waits for every save when the board was left twice', async () => {
    let first!: () => void;
    let second!: () => void;
    saveOnLeaving(3, new Promise<void>((r) => (first = r)));
    saveOnLeaving(3, new Promise<void>((r) => (second = r)));
    let done = false;
    void savedAfterLeaving(3).then(() => (done = true));
    second();
    await tick();
    expect(done).toBe(false);
    first();
    await tick();
    expect(done).toBe(true);
  });

  it('does not hold the board back when the save failed', async () => {
    saveOnLeaving(4, Promise.reject(new Error('offline')));
    await savedAfterLeaving(4);
    await tick();
    let done = false;
    void savedAfterLeaving(4).then(() => (done = true));
    await tick();
    expect(done).toBe(true);
  });
});
