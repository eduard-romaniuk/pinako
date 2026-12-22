import { useEffect, useState } from 'react';
import { ApiError, UnreachableError, signIn, signOut } from '../lib/api';
import { ALL_SITES, getConnection, hasAllSites, setConnection, type Connection } from '../lib/connection';
import type { Request } from '../lib/messages';
import { normalizeAddress, originPattern } from '../lib/url';
import { Logo } from '../ui/Logo';
import { WaitingList, useWaiting } from '../ui/WaitingList';

function Connect({ onConnected }: { onConnected: (c: Connection) => void }) {
  const [address, setAddress] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    let origin: string;
    try {
      origin = normalizeAddress(address);
    } catch (ex) {
      return setError((ex as Error).message);
    }
    setBusy(true);
    // asked straight from the click: the browser only shows its prompt then
    chrome.permissions.request({ origins: [originPattern(origin)] }, (granted) => {
      if (!granted) {
        setBusy(false);
        return setError('The extension needs permission to reach Pinako.');
      }
      signIn(origin, user.trim(), password)
        .then(async (c) => {
          await setConnection(c);
          onConnected(c);
        })
        .catch((ex) => {
          if (ex instanceof UnreachableError) setError("Can't reach Pinako at this address.");
          else if (ex instanceof ApiError) setError(ex.message);
          else setError((ex as Error).message);
        })
        .finally(() => setBusy(false));
    });
  };

  return (
    <form className="card" onSubmit={submit}>
      <div className="head">
        <Logo />
        <span className="head-title">Connect to Pinako</span>
      </div>
      <div className="body">
        <div>
          <label className="label" htmlFor="address">
            Pinako address
          </label>
          <input id="address" className="input" placeholder="https://pinako.example.com" value={address} onChange={(e) => setAddress(e.target.value)} autoFocus required />
          <p className="hint field-hint">The address you open Pinako at. Local addresses over http are fine.</p>
        </div>
        <div>
          <label className="label" htmlFor="user">
            User name
          </label>
          <input id="user" className="input" autoComplete="username" value={user} onChange={(e) => setUser(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <p className="error">{error}</p>}
        <button type="submit" className="btn btn-primary btn-wide" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="hint">
          The browser will ask once to let the extension talk to this address. Your password isn't stored; the extension keeps a sign-in that shows in
          Settings › Account › Signed-in devices.
        </p>
      </div>
    </form>
  );
}

function Connected({ connection, onSignedOut }: { connection: Connection; onSignedOut: () => void }) {
  const [allSites, setAllSites] = useState<boolean | null>(null);
  const asked = location.hash === '#allow';
  const waiting = useWaiting();

  useEffect(() => void hasAllSites().then(setAllSites), []);

  const allow = () => {
    chrome.permissions.request(ALL_SITES, (granted) => {
      setAllSites(granted);
      if (granted && asked) {
        void chrome.runtime.sendMessage({ type: 'retry-pending' } satisfies Request);
        history.replaceState(null, '', location.pathname);
      }
    });
  };

  const turnOff = () => void chrome.permissions.remove(ALL_SITES).then(() => setAllSites(false));

  const out = async () => {
    await signOut(connection);
    await setConnection(null);
    onSignedOut();
  };

  return (
    <div className="card">
      <div className="head">
        <Logo />
        <span className="head-title">Pinako extension</span>
      </div>
      <div className="body rows">
        <div className="row">
          <div>
            <div className="row-title">Connected to {new URL(connection.origin).host}</div>
            <div className="hint">Signed in as {connection.user}</div>
          </div>
          <button type="button" className="btn btn-small" onClick={() => void out()}>
            Sign out
          </button>
        </div>
        <div className={'row' + (asked && !allSites ? ' asked' : '')}>
          <div>
            <div className="row-title">Send images from the browser</div>
            <div className="hint">
              When Pinako can't fetch an image itself (sites that need you signed in), the browser sends it. Pick images also uses this to show images from sites like Pixiv. Needs permission to read images on all sites.
            </div>
          </div>
          {allSites === null ? null : allSites ? (
            <button type="button" className="btn btn-small" onClick={turnOff}>
              Turn off
            </button>
          ) : (
            <button type="button" className={'btn btn-small' + (asked ? ' btn-primary' : '')} onClick={allow} autoFocus={asked}>
              Allow
            </button>
          )}
        </div>
        <div>
          <div className="row-title">Waiting to be sent</div>
          <WaitingList {...waiting} />
        </div>
      </div>
    </div>
  );
}

export function Options() {
  const [connection, setConn] = useState<Connection | null | undefined>(undefined);
  useEffect(() => void getConnection().then(setConn), []);
  if (connection === undefined) return null;
  return (
    <main className="page">
      {connection ? <Connected connection={connection} onSignedOut={() => setConn(null)} /> : <Connect onConnected={setConn} />}
    </main>
  );
}
