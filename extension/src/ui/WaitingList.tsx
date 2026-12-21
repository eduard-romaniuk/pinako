import { useCallback, useEffect, useState } from 'react';
import type { Request } from '../lib/messages';
import { idbQueue, type Waiting } from '../lib/queue';
import { shortUrl } from '../lib/url';

export function useWaiting() {
  const [list, setList] = useState<Waiting[]>([]);
  const refresh = useCallback(() => void idbQueue.list().then(setList), []);
  useEffect(() => {
    refresh();
    const on = (msg: Request) => {
      if (msg.type === 'queue-changed') refresh();
    };
    chrome.runtime.onMessage.addListener(on);
    return () => chrome.runtime.onMessage.removeListener(on);
  }, [refresh]);
  return { list, refresh };
}

function ago(t: number): string {
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Thumb({ w }: { w: Waiting }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!w.blob) return;
    const u = URL.createObjectURL(w.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [w.blob]);
  const src = url ?? (w.target.image && /^https?:/.test(w.target.image) ? w.target.image : null);
  return src ? <img className="wait-thumb" src={src} alt="" /> : <span className="wait-thumb" />;
}

/** Sends kept while Pinako was away, with ✕ to drop one and Send now. */
export function WaitingList({ list, refresh }: { list: Waiting[]; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const drop = async (id: string) => {
    await idbQueue.remove(id);
    refresh();
    void chrome.runtime.sendMessage({ type: 'queue-changed' } satisfies Request);
  };
  const sendNow = async () => {
    setBusy(true);
    await chrome.runtime.sendMessage({ type: 'deliver-now' } satisfies Request).catch(() => undefined);
    setBusy(false);
    refresh();
  };
  if (!list.length) return <p className="hint">Nothing waiting.</p>;
  return (
    <div className="wait">
      <ul className="wait-list">
        {list.map((w) => (
          <li key={w.id} className="wait-row">
            <Thumb w={w} />
            <span className="wait-text">
              <span className="wait-title">{w.target.title || shortUrl(w.target.page)}</span>
              <span className="hint">
                {ago(w.addedAt)} · {w.target.folderName || 'Inbox'}
                {w.target.tags?.length ? ` · ${w.target.tags.length} tag${w.target.tags.length === 1 ? '' : 's'}` : ''}
              </span>
              {w.error && <span className="error">{w.error}</span>}
            </span>
            <button type="button" className="link wait-drop" aria-label="Drop" title="Drop" onClick={() => void drop(w.id)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn btn-small" disabled={busy} onClick={() => void sendNow()}>
        {busy ? 'Sending…' : 'Send now'}
      </button>
    </div>
  );
}
