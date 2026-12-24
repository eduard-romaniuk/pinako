import { Download, RotateCw, Share2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/Toast';
import { useZipDownload } from '@/features/downloads/useZipDownload';
import { artFormat } from '@/lib/artFiles';
import { formatBytes, plural } from '@/lib/format';
import { downloadItem } from './actions';
import { itemHeader, loadShareFile, MAX_SHARED, openShareSheet, PART_BYTES, shareParts, shareRequest, shareSource, TooLargeError, type ShareOutItem } from './shareOut';
import s from './ShareOut.module.css';

/** Files loading at the same time. */
const LANES = 3;
/** A share that is ready sooner opens Android's sheet without showing ours first. */
const SHOW_AFTER_MS = 300;

const ICON = { size: 20, strokeWidth: 1.8, 'aria-hidden': true } as const;

/** Mounted once in the app shell: runs what `shareItems` asks for. */
export function ShareOut() {
  const items = useSyncExternalStore(shareRequest.subscribe, shareRequest.get);
  const [run, setRun] = useState({ items, id: 0 });
  // Each request starts from nothing, also one for the same items.
  if (run.items !== items) setRun({ items, id: run.id + 1 });
  return items && items.length > 0 ? <ShareRun key={run.id} items={items} /> : null;
}

type Problem = 'large' | 'type' | 'failed';

function ShareRun({ items }: { items: ShareOutItem[] }) {
  const single = items.length === 1 ? items[0]! : null;
  const tooMany = items.length > MAX_SHARED;
  const zip = useZipDownload();

  /** What has loaded so far; trying again only loads the rest. */
  const files = useRef(new Map<number, File>());
  const [problems, setProblems] = useState<ReadonlyMap<number, Problem>>(new Map());
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(!tooMany);
  const [part, setPart] = useState(0);
  const [shown, setShown] = useState(tooMany);
  const [refused, setRefused] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const parts = useMemo(() => (loading ? [] : shareParts(items.flatMap((i) => files.current.get(i.id) ?? []))), [loading, items]);

  /** `direct`: right after loading, still within the time the first tap allows. */
  const share = async (list: File[], direct: boolean) => {
    const last = direct || part + 1 >= parts.length;
    // With nothing left to do here, ours makes room: Chrome doesn't always say when Android's closes.
    if (last) setShown(false);
    const result = await openShareSheet(list);
    if (!alive.current) return;
    if (result === 'refused') {
      setRefused(!direct);
      setShown(true);
    } else if (result === 'failed') {
      toast('The share menu could not be opened', 'error');
      setShown(true);
    } else if (last) shareRequest.clear();
    else if (result === 'shared') setPart(part + 1);
  };

  useEffect(() => {
    if (tooMany) return;
    const stop = new AbortController();
    const show = window.setTimeout(() => setShown(true), SHOW_AFTER_MS);
    const found = new Map<number, Problem>();
    const done = new Map<number, number>();
    const report = (id: number, n: number) => {
      done.set(id, n);
      if (!stop.signal.aborted) setProgress([...done.values()].reduce((a, b) => a + b, 0) / items.length);
    };
    let preview = false;
    const queue = [...items];
    const lane = async () => {
      for (let item = queue.shift(); item && !stop.signal.aborted; item = queue.shift()) {
        const { id } = item;
        const source = shareSource(item);
        if (source?.preview) preview = true;
        if (!source) found.set(id, 'type');
        else if (!files.current.has(id)) {
          try {
            files.current.set(id, await loadShareFile(source, stop.signal, (n) => report(id, n)));
          } catch (e) {
            found.set(id, e instanceof TooLargeError ? 'large' : 'failed');
          }
        }
        report(id, 1);
      }
    };
    void Promise.all(Array.from({ length: LANES }, lane)).then(() => {
      if (stop.signal.aborted) return;
      window.clearTimeout(show);
      setProblems(found);
      setLoading(false);
      const ready = shareParts(items.flatMap((i) => files.current.get(i.id) ?? []));
      if (ready.length === 1 && found.size === 0 && !preview && navigator.userActivation?.isActive) void share(ready[0]!, true);
      else setShown(true);
    });
    return () => {
      stop.abort();
      window.clearTimeout(show);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a run has one list of items; only another try loads again
  }, [attempt]);

  if (!shown) return null;

  const close = shareRequest.clear;
  const header = single ? itemHeader(single) : { title: `Share ${plural(items.length, 'item')}` };
  const save = () => {
    close();
    if (single) downloadItem(single);
    else void zip.download({ items: items.map((i) => i.id), name: `pinako-${items.length}-items` });
  };
  const saveButton = (primary: boolean) => (
    <Button variant={primary ? 'primary' : 'secondary'} className={s.button} icon={<Download {...ICON} />} onClick={save}>
      {single ? 'Save to device' : `Save all ${items.length} to device (zip)`}
    </Button>
  );

  if (tooMany)
    return (
      <Sheet header={header} onClose={close}>
        <div className={s.body}>
          <p>Share sends up to {MAX_SHARED} files at once. Select fewer, or save all of them to this device as one zip.</p>
          {saveButton(true)}
        </div>
      </Sheet>
    );

  if (loading)
    return (
      <Sheet header={header} onClose={close}>
        <div className={s.body}>
          <div className={s.bar} role="progressbar" aria-label="Getting the files ready" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <span style={{ width: `${progress * 100}%` }} />
          </div>
          <p>{single ? 'Getting the file ready…' : 'Getting the files ready…'}</p>
          <Button className={s.button} onClick={close}>
            Cancel
          </Button>
        </div>
      </Sheet>
    );

  const count = (kind: Problem) => [...problems.values()].filter((p) => p === kind).length;
  const large = count('large');
  const type = count('type');
  const failed = count('failed');
  const previews = items.filter((i) => files.current.has(i.id) && shareSource(i)?.preview);
  const badge = single && artFormat(single.mimeType)?.badge;
  const notes = [
    refused && 'Chrome refused to share this. You can save it to the device and share it from there.',
    failed > 0 && (single ? 'The file could not be loaded. Check the connection and try again.' : `${plural(failed, 'file')} could not be loaded. Check the connection and try again.`),
    large > 0 && `${single ? 'This file is' : `${plural(large, 'file')} ${large === 1 ? 'is' : 'are'}`} over ${formatBytes(PART_BYTES).replace('.0', '')}, the most Chrome can share.`,
    type > 0 && (single ? `Chrome can’t share ${badge ?? 'this kind of'} files.` : `${plural(type, 'file')} ${type === 1 ? 'is' : 'are'} of a kind Chrome can’t share.`),
    previews.length > 0 &&
      (single ? `Chrome can’t share ${badge ?? 'this kind of'} files, so this sends the image inside it as a PNG.` : `${plural(previews.length, 'drawing file')} will be sent as PNG images, because Chrome can’t share the originals.`),
  ].filter((n) => n !== false);

  const current = parts[part];
  const start = parts.slice(0, part).reduce((n, p) => n + p.length, 0);
  const total = parts.reduce((n, p) => n + p.length, 0);
  return (
    <Sheet header={header} onClose={close}>
      <div className={s.body}>
        {parts.length > 1 && (
          <p>
            Chrome shares up to 10 files and 50 MB at a time, so these go in {parts.length} parts. Pick the same app each time.
          </p>
        )}
        {notes.map((n) => (
          <p key={n}>{n}</p>
        ))}
        {current && !refused && (
          <Button variant="primary" className={s.button} icon={<Share2 {...ICON} />} onClick={() => void share(current, false)}>
            {parts.length === 1
              ? total === 1
                ? 'Share'
                : `Share ${total} files`
              : current.length === 1
                ? `Share file ${start + 1} of ${total}`
                : `Share files ${start + 1}–${start + current.length} of ${total}`}
          </Button>
        )}
        {failed > 0 && (
          <Button
            variant={current ? 'secondary' : 'primary'}
            className={s.button}
            icon={<RotateCw {...ICON} />}
            onClick={() => {
              setPart(0);
              setProgress(0);
              setLoading(true);
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        )}
        {(refused || large > 0 || type > 0 || previews.length > 0) && saveButton(refused || (!current && failed === 0))}
      </div>
    </Sheet>
  );
}
