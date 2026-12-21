import { expect, it } from 'vitest';
import { MAX_BYTES, MAX_WAITING, deliverySummary, hasRoom } from './queue';

it('hasRoom stops at 200 items or 300 MB of kept files', () => {
  const blob = (size: number) => ({ size }) as Blob;
  expect(hasRoom([], 0)).toBe(true);
  expect(hasRoom(Array.from({ length: MAX_WAITING }, () => ({ blob: null })), 0)).toBe(false);
  expect(hasRoom([{ blob: blob(MAX_BYTES - 10) }], 10)).toBe(true);
  expect(hasRoom([{ blob: blob(MAX_BYTES - 10) }], 11)).toBe(false);
});

it('deliverySummary', () => {
  expect(deliverySummary(2, 0, 0)).toBe('2 items saved');
  expect(deliverySummary(1, 0, 0)).toBe('1 item saved');
  expect(deliverySummary(1, 1, 0)).toBe('1 saved, 1 already in your library');
  expect(deliverySummary(0, 0, 2)).toBe("2 couldn't be saved");
});
