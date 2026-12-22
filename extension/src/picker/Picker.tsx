import { useEffect, useMemo, useRef, useState } from 'react';
import { byResolution, isSmall } from '../content/collect';
import { ALL_SITES, hasAllSites, type Connection } from '../lib/connection';
import type { FolderChoice } from '../lib/folders';
import { pickerKey, type FoundImage, type Request } from '../lib/messages';
import { addRecent } from '../lib/recent';
import { FolderField } from '../ui/FolderField';
import { TagsField } from '../ui/TagsField';

const close = () => void chrome.runtime.sendMessage({ type: 'picker-close' } satisfies Request);

/** Pick images: every image on the page, tick the ones to save. */
export function Picker({ connection }: { connection: Connection }) {
  const [images, setImages] = useState<FoundImage[] | null>(null);
  const [saved, setSaved] = useState<Record<string, number>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showSmall, setShowSmall] = useState(false);
  const [folder, setFolder] = useState<FolderChoice | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [allSites, setAllSites] = useState(true);
  const drag = useRef<boolean | null>(null);

  useEffect(() => void hasAllSites().then(setAllSites), []);

  useEffect(() => {
    void chrome.runtime.sendMessage({ type: 'picker-images', key: pickerKey(location.hash) } satisfies Request).then(async (r: { images: FoundImage[] }) => {
      setImages(r.images);
      // an image counts as saved when its own address or its post is a source
      const web = [...new Set(r.images.flatMap((i) => [i.url, i.link ?? '']).filter((u) => /^https?:/.test(u)))];
      const known = (await chrome.runtime.sendMessage({ type: 'picker-saved', urls: web } satisfies Request)) as Record<string, number>;
      const byImage: Record<string, number> = {};
      for (const i of r.images) {
        const id = known?.[i.url] ?? (i.link ? known?.[i.link] : undefined);
        if (id !== undefined) byImage[i.url] = id;
      }
      setSaved(byImage);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const stop = () => (drag.current = null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', stop);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', stop);
    };
  }, []);

  const visible = useMemo(() => byResolution(images ?? []).filter((i) => showSmall || !isSmall(i)), [images, showSmall]);
  const hidden = (images?.length ?? 0) - visible.length;
  const count = visible.filter((i) => picked.has(i.url)).length;

  const set = (url: string, on: boolean) =>
    setPicked((p) => {
      if (p.has(url) === on) return p;
      const next = new Set(p);
      if (on) next.add(url);
      else next.delete(url);
      return next;
    });

  // asked straight from the click: the browser only shows its prompt then
  const allow = () =>
    chrome.permissions.request(ALL_SITES, (granted) => {
      if (!granted) return;
      setAllSites(true);
      setFailed(new Set()); // load them again
    });

  const allOn = visible.length > 0 && visible.every((i) => picked.has(i.url));
  const selectAll = () => setPicked(allOn ? new Set() : new Set(visible.map((i) => i.url)));

  const save = async () => {
    // saved in page order, so the pages of one work stay in order
    const shown = new Set(visible);
    const chosen = (images ?? []).filter((i) => shown.has(i) && picked.has(i.url)).map((i) => ({ url: i.url, link: i.link }));
    if (!chosen.length) return;
    if (folder?.id !== undefined) await addRecent(folder.id);
    await chrome.runtime.sendMessage({ type: 'picker-save', key: pickerKey(location.hash), images: chosen, folderId: folder?.id, folderName: folder?.name, tags } satisfies Request);
  };

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="panel" role="dialog" aria-label="Pick images">
        <div className="bar">
          <h1>Pick images</h1>
          <span className="hint">
            {images === null ? 'Looking for images…' : `${images.length} image${images.length === 1 ? '' : 's'} on this page · ${count} picked`}
            {images && images.length >= 300 ? ' · showing the first 300' : ''}
          </span>
          <label className="switch">
            <input type="checkbox" checked={!showSmall} onChange={(e) => setShowSmall(!e.target.checked)} />
            <span className="track" />
            Hide small images{hidden > 0 && !showSmall ? ` (${hidden})` : ''}
          </label>
          <button type="button" className="btn btn-small" onClick={selectAll} disabled={!visible.length}>
            {allOn ? 'Select none' : 'Select all'}
          </button>
          <button type="button" className="link x" aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        {!allSites && visible.some((i) => failed.has(i.url)) && (
          <div className="note">
            <span>Some images couldn't load here. Allow the extension to read images on all sites, and it loads them as the page does.</span>
            <button type="button" className="btn btn-small" onClick={allow}>
              Allow
            </button>
          </div>
        )}
        <div className="grid">
          {images !== null && !visible.length && <p className="hint empty">{images.length ? 'Only small images on this page.' : 'No images on this page.'}</p>}
          {visible.map((img) => {
            const on = picked.has(img.url);
            const inLibrary = saved[img.url] !== undefined;
            return (
              <button
                key={img.url}
                type="button"
                className={'tile' + (on ? ' on' : '')}
                aria-pressed={on}
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  drag.current = !on;
                  set(img.url, !on);
                }}
                onMouseEnter={() => drag.current !== null && set(img.url, drag.current)}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    set(img.url, !on);
                  }
                }}
              >
                {failed.has(img.url) ? (
                  <span className="no-preview">No preview</span>
                ) : (
                  <img src={img.url} alt="" loading="lazy" draggable={false} onError={() => setFailed((f) => new Set(f).add(img.url))} />
                )}
                <span className="tick">{on ? '✓' : ''}</span>
                {img.width > 0 && (
                  <span className="size">
                    {img.width}×{img.height}
                  </span>
                )}
                {inLibrary && <span className="saved">In library</span>}
              </button>
            );
          })}
        </div>
        <div className="foot">
          <div className="foot-field">
            <FolderField connection={connection} value={folder} onChange={setFolder} up />
          </div>
          <div className="foot-field wide">
            <TagsField connection={connection} tags={tags} onChange={setTags} up />
          </div>
          <span className="grow" />
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!count} onClick={() => void save()}>
            Save {count || ''} image{count === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
}
