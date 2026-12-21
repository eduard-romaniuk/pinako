import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};
const ann = { user: 'ann', token: 'a', tokenVersion: 1 };
const reply = (status: number, name: string) => () => Promise.resolve(new Response(JSON.stringify({ name }), { status }));

describe('session', () => {
  const reload = vi.fn();
  let session: typeof import('./session');
  let client: typeof import('./client');

  beforeEach(async () => {
    vi.resetModules();
    reload.mockClear();
    vi.stubGlobal('localStorage', store());
    vi.stubGlobal('sessionStorage', store());
    vi.stubGlobal('window', { addEventListener: () => {}, location: { origin: 'http://host', reload } });
    session = await import('./session');
    client = await import('./client');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('ends when the server says nobody is signed in', async () => {
    session.setSession(ann);
    vi.stubGlobal('fetch', reply(401, 'NotSignedInError'));
    await expect(client.get('/items/')).rejects.toThrow();
    expect(session.getSession()).toBeNull();
  });

  it('survives a permission error', async () => {
    session.setSession(ann);
    vi.stubGlobal('fetch', reply(403, 'AuthError'));
    await expect(client.get('/snapshots/')).rejects.toThrow();
    expect(session.getSession()).toEqual(ann);
  });

  it('survives a late answer to the sign-in before it', async () => {
    session.setSession({ ...ann, token: 'old' });
    vi.stubGlobal('fetch', () => {
      session.setSession(ann);
      return reply(401, 'NotSignedInError')();
    });
    await expect(client.get('/items/')).rejects.toThrow();
    expect(session.getSession()).toEqual(ann);
  });

  it('ends with a sign-out in another tab', () => {
    session.setSession(ann);
    localStorage.removeItem('pinako.session');
    session.onStorageChange({ key: 'pinako.session' });
    expect(session.getSession()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads when another tab switched to another user', () => {
    session.setSession(ann);
    localStorage.setItem('pinako.session', JSON.stringify({ user: 'bob', token: 'b', tokenVersion: 1 }));
    session.onStorageChange({ key: 'pinako.session' });
    expect(reload).toHaveBeenCalled();
  });

  it('keeps a session that is only for this tab', () => {
    session.setSession(ann, false);
    expect(session.isRemembered()).toBe(false);
    session.onStorageChange({ key: 'pinako.session' });
    expect(session.getSession()).toEqual(ann);
  });
});
