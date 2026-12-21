import { useEffect, useState } from 'react';
import type { Request } from '../lib/messages';
import { SAVES_KEY, chromeStore, progressShare, progressText, visibleSaves, type SaveRecord } from '../lib/saves';

export function useSaves(): SaveRecord[] {
  const [list, setList] = useState<SaveRecord[]>([]);
  useEffect(() => {
    void chromeStore.get().then((l) => setList(visibleSaves(l)));
    const on = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[SAVES_KEY]) setList(visibleSaves((changes[SAVES_KEY].newValue as SaveRecord[] | undefined) ?? []));
    };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, []);
  return list;
}

const ask = (msg: Request) => void chrome.runtime.sendMessage(msg).catch(() => undefined);

function Row({ r }: { r: SaveRecord }) {
  const [stopping, setStopping] = useState(false);
  const share = progressShare(r);
  const running = r.state === 'running';
  return (
    <li className={`save-row save-${r.tone ?? 'ok'}`}>
      <span className="save-text">
        <span className="save-title" title={r.title}>
          {r.title}
        </span>
        <span className="save-detail">
          {running ? (stopping ? 'Stopping after the image being saved…' : progressText(r)) : r.summary}
        </span>
        {running && (
          <span className="save-bar" aria-hidden>
            <span className={share === null ? 'save-bar-fill save-bar-wait' : 'save-bar-fill'} style={share === null ? undefined : { width: `${share * 100}%` }} />
          </span>
        )}
      </span>
      {running && !stopping && (
        <button
          type="button"
          className="btn btn-small"
          onClick={() => {
            setStopping(true);
            ask({ type: 'save-stop', id: r.id });
          }}
        >
          Stop
        </button>
      )}
      {!running && r.next !== undefined && (
        <button type="button" className="btn btn-small" onClick={() => ask({ type: 'save-more', id: r.id })}>
          Save 200 more
        </button>
      )}
    </li>
  );
}

/** Saves running in the background, and those finished in the last day. */
export function SavesList({ list }: { list: SaveRecord[] }) {
  if (!list.length) return null;
  const finished = list.some((r) => r.state !== 'running');
  return (
    <section className="saves" aria-label="Saving">
      <div className="saves-head">
        <span>{list.some((r) => r.state === 'running') ? 'Saving' : 'Recent saves'}</span>
        {finished && (
          <button type="button" className="link saves-clear" onClick={() => ask({ type: 'saves-clear' })}>
            Clear finished
          </button>
        )}
      </div>
      <ul className="saves-list">
        {list.map((r) => (
          <Row key={r.id} r={r} />
        ))}
      </ul>
    </section>
  );
}
