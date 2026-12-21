import { useEffect, useState } from 'react';
import type { Connection } from '../lib/connection';
import type { FolderChoice } from '../lib/folders';
import type { Request } from '../lib/messages';
import { addRecent } from '../lib/recent';
import type { Target } from '../lib/send';
import { isWebUrl, sameOrigin, shortUrl } from '../lib/url';
import { FolderField } from '../ui/FolderField';
import { Logo } from '../ui/Logo';
import { TagsField } from '../ui/TagsField';
import { SavesList, useSaves } from '../ui/SavesList';
import { WaitingList, useWaiting } from '../ui/WaitingList';

interface Opened {
  target: Target;
  tabId?: number;
  favicon?: string;
}

/** What the popup saves: the image picked from the right-click menu, else the current tab's page. */
async function whatToSave(): Promise<Opened | null> {
  const got = await chrome.storage.session.get('pendingTarget');
  const pending = got.pendingTarget as { target: Target; tabId?: number } | undefined;
  if (pending) {
    await chrome.storage.session.remove('pendingTarget');
    return pending;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) return null;
  return { target: { page: tab.url, title: tab.title }, tabId: tab.id, favicon: tab.favIconUrl };
}

export function Popup({ connection }: { connection: Connection }) {
  const [opened, setOpened] = useState<Opened | null | undefined>(undefined);
  const [folder, setFolder] = useState<FolderChoice | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [view, setView] = useState<'save' | 'waiting'>('save');
  const waiting = useWaiting();
  const saves = useSaves();

  useEffect(() => void whatToSave().then(setOpened), []);

  const target = opened?.target;
  // Pinako's own pages: nothing to save there
  const onPinako = !!target && sameOrigin(target.page, connection.origin);
  const canSave = !!target && isWebUrl(target.page) && !onPinako;
  const what = target?.image ? 'image' : 'page';
  const where = folder?.name || 'Inbox';

  const save = async () => {
    if (!opened || !canSave) return;
    const t: Target = { ...opened.target, folderId: folder?.id, folderName: folder?.name, tags };
    if (folder?.id !== undefined) await addRecent(folder.id);
    await chrome.runtime.sendMessage({ type: 'send', target: t, tabId: opened.tabId } satisfies Request);
    window.close();
  };

  const pick = async () => {
    if (opened?.tabId === undefined) return;
    await chrome.runtime.sendMessage({ type: 'pick', tabId: opened.tabId } satisfies Request);
    window.close();
  };

  const host = new URL(connection.origin).host;

  if (view === 'waiting') {
    return (
      <div className="popup">
        <div className="head">
          <button type="button" className="link" onClick={() => setView('save')}>
            Back
          </button>
          <span className="head-title">Waiting to be sent</span>
        </div>
        <div className="body">
          <WaitingList {...waiting} />
        </div>
      </div>
    );
  }

  return (
    <form
      className="popup"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="head">
        <Logo />
        <span className="head-title">Pinako</span>
        <span className="head-aside">{host}</span>
      </div>
      <div className="body">
        {opened === undefined ? null : !canSave ? (
          <p className="hint">
            {onPinako ? 'This is your Pinako. Open a page on another site to save from it.' : "Pinako can't save from this page. Open a web page with art on it."}
          </p>
        ) : (
          <>
            <div className="target">
              {target!.image ? (
                <img className="target-thumb" src={target!.image} alt="" />
              ) : opened?.favicon ? (
                <img className="target-icon" src={opened.favicon} alt="" />
              ) : (
                <span className="target-icon" />
              )}
              <span className="target-text">
                <b>{target!.title || shortUrl(target!.page)}</b>
                <span>{shortUrl(target!.image && isWebUrl(target!.image) ? target!.image : target!.page)}</span>
              </span>
            </div>
            <FolderField connection={connection} value={folder} onChange={setFolder} />
            <TagsField connection={connection} tags={tags} onChange={setTags} />
            <button type="submit" className="btn btn-primary btn-wide" autoFocus>
              Save {what} to {where}
            </button>
            {what === 'page' && opened?.tabId !== undefined && (
              <button type="button" className="link pick" onClick={() => void pick()}>
                Pick images from this page…
              </button>
            )}
          </>
        )}
      </div>
      <SavesList list={saves} />
      {waiting.list.length > 0 && (
        <div className="queue">
          <span className="dot" />
          {waiting.list.length} waiting to be sent ·{' '}
          <button type="button" className="link queue-link" onClick={() => setView('waiting')}>
            Show
          </button>
        </div>
      )}
    </form>
  );
}
