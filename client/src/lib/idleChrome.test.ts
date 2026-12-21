import { describe, expect, it, vi } from 'vitest';

vi.mock('./accountPrefs', () => ({ useAccountPref: () => [true, () => {}] }));
const { onContent } = await import('./idleChrome');

const el = (inContent: boolean) => ({ closest: (sel: string) => (sel === '[data-idle-content]' && inContent ? {} : null) }) as unknown as Element;

describe('onContent', () => {
  it('counts a resting pointer over the images', () => {
    expect(onContent(el(true), 0)).toBe(true);
  });
  it('does not count panels, empty targets or drags', () => {
    expect(onContent(el(false), 0)).toBe(false);
    expect(onContent(null, 0)).toBe(false);
    expect(onContent(el(true), 1)).toBe(false);
  });
});
