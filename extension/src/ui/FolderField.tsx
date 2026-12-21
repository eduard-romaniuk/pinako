import { useEffect, useState } from 'react';
import { call, type FolderInfo } from '../lib/api';
import type { Connection } from '../lib/connection';
import { folderOptions, type FolderChoice } from '../lib/folders';
import { getRecent } from '../lib/recent';

/** Folder to save into; empty means the Inbox. Smart folders aren't offered. */
export function FolderField({ connection, value, onChange, up }: { connection: Connection; value: FolderChoice | null; onChange: (v: FolderChoice | null) => void; up?: boolean }) {
  const [folders, setFolders] = useState<FolderInfo[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [recent, setRecent] = useState<number[]>([]);
  const [text, setText] = useState(value?.name ?? '');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);

  useEffect(() => {
    void getRecent().then(setRecent);
    call<{ results: FolderInfo[] }>(connection, 'GET', '/folders')
      .then((r) => setFolders(r.results))
      .catch(() => setOffline(true));
  }, [connection]);

  useEffect(() => setText(value?.name ?? ''), [value]);

  const options = folders ? folderOptions(folders, value && text === value.name ? '' : text, recent) : [];

  const pick = (v: FolderChoice | null) => {
    onChange(v);
    setText(v?.name ?? '');
    setOpen(false);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const n = options.length + 1;
      setHi((h) => (h + (e.key === 'ArrowDown' ? 1 : -1) + n) % n);
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      e.stopPropagation();
      if (hi === 0) pick(text.trim() && !options.length && offline ? { name: text.trim() } : null);
      else pick({ id: options[hi - 1]!.folder.id, name: options[hi - 1]!.path });
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  return (
    <div className="field">
      <label className="label" htmlFor="folder">
        Folder
      </label>
      <input
        id="folder"
        className="input"
        placeholder="Inbox"
        value={text}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          // typed while Pinako is away: the folder is found by name on delivery
          if (offline) onChange(text.trim() ? { name: text.trim() } : null);
          else setText(value?.name ?? '');
        }}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
          setHi(e.target.value.trim() ? 1 : 0);
        }}
        onKeyDown={onKey}
      />
      {open && (
        <div className={'menu' + (up ? ' menu-up' : '')} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          <button type="button" className={'option' + (hi === 0 ? ' on' : '')} onClick={() => pick(null)}>
            Inbox
          </button>
          {offline && <div className="menu-note">Pinako can't be reached. Type a folder name; it's matched when the item is sent.</div>}
          {!offline && !folders && <div className="menu-note">Loading folders…</div>}
          {folders && text.trim() && !options.length && <div className="menu-note">No folders match</div>}
          {options.map((o, i) => (
            <button key={o.folder.id} type="button" className={'option' + (hi === i + 1 ? ' on' : '')} onClick={() => pick({ id: o.folder.id, name: o.path })}>
              {o.folder.name}
              {o.path !== o.folder.name && <span className="option-aside">{o.path.slice(0, -o.folder.name.length - 3)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
