import { describe, expect, it } from 'vitest';
import { blockBrowserMenu } from './contextMenu';

describe('blockBrowserMenu', () => {
  it('cancels every contextmenu event until removed', () => {
    const target = new EventTarget();
    const stop = blockBrowserMenu(target);
    const fire = () => target.dispatchEvent(new Event('contextmenu', { cancelable: true }));
    expect(fire()).toBe(false);
    stop();
    expect(fire()).toBe(true);
  });
});
