import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCan } from '@/api/queries';
import type { Item } from '@/api/types';
import { Button, cx, EmptyState, ErrorBox, Segmented, Spinner } from '@/components/ui';
import { Page, PageHeader, PageMeta } from '@/components/ui/PageHeader';
import { formatBytes } from '@/lib/format';
import { invalidateLibrary } from '@/features/items/bulk';
import { thumbSrc } from '@/lib/media';
import { useAccountPref } from '@/lib/accountPrefs';
import { alike, area, duplicates, duplicatesKey, useDuplicates, type DuplicatePair, type Level } from './api';
import { Pager } from '@/components/ui/Pager';
import s from './DuplicatesPage.module.css';

const PAGE = 20;

const LEVELS: { value: Level; label: string }[] = [
  { value: 'strict', label: 'Strict' },
  { value: 'normal', label: 'Normal' },
  { value: 'loose', label: 'Loose' },
];

const LEVEL_HINT: Record<Level, string> = {
  strict: 'Re-saved and resized copies.',
  normal: 'Also small edits and slight crops.',
  loose: 'Also bigger crops and variants. Expect some false matches.',
};

const pairKey = (p: DuplicatePair) => `${p.items[0].id}-${p.items[1].id}`;

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

function note(distance: number, a: Item, b: Item) {
  if (a.canvasWidth === b.canvasWidth && a.canvasHeight === b.canvasHeight) {
    return distance < 0.05 ? 'Same image, same size' : 'Same size, small differences';
  }
  const ratio = (p: Item) => p.canvasWidth / p.canvasHeight;
  if (Math.abs(ratio(a) - ratio(b)) < 0.01) return distance < 0.15 ? 'Same image, different size' : 'Different size, small differences';
  return 'Different shape: probably a crop or an edit';
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const format = (mime: string) => mime.replace(/^image\//, '').toUpperCase();

function Side({
  item,
  larger,
  canKeep,
  busy,
  onKeep,
}: {
  item: Item;
  larger: boolean;
  canKeep: boolean;
  busy: boolean;
  onKeep: () => void;
}) {
  const where = item.folders?.length ? `in ${item.folders.map((f) => f.name).join(', ')}` : item.inbox ? 'Inbox' : 'no folder';
  return (
    <div className={s.side}>
      <Link to={`/item/${item.id}`} className={s.image} aria-label={`Open item ${item.id}`}>
        <img className="tile-edge" src={thumbSrc(item.thumbnailUrl)} alt="" loading="lazy" />
      </Link>
      <div className={s.line}>
        <Link to={`/item/${item.id}`} className={s.id}>
          #{item.id}
        </Link>
        <span className={larger ? undefined : s.muted}>
          {item.canvasWidth} × {item.canvasHeight}
        </span>
        <span className={s.muted}>
          {format(item.mimeType)}
          {item.fileSize ? ` · ${formatBytes(item.fileSize)}` : ''}
        </span>
        {larger && <span className={s.larger}>Larger</span>}
      </div>
      <span className={s.meta}>
        Added {shortDate(item.creationTime)} · {item.tagCount} tag{item.tagCount === 1 ? '' : 's'} · {where}
      </span>
      {canKeep && (
        <Button size="sm" variant="primary" className={s.keep} disabled={busy} onClick={onKeep}>
          Keep this one
        </Button>
      )}
    </div>
  );
}

function PairCard({
  pair,
  keepLarger,
  setKeepLarger,
  onDone,
}: {
  pair: DuplicatePair;
  keepLarger: boolean;
  setKeepLarger: (v: boolean) => void;
  onDone: (message: string, goneIds: number[]) => void;
}) {
  const can = useCan();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [a, b] = pair.items;
  const pct = alike(pair.distance);
  const largerId = area(a) === area(b) ? null : area(a) > area(b) ? a.id : b.id;

  const act = async (fn: () => Promise<unknown>, message: string, goneIds: number[] = []) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      onDone(message, goneIds);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const keep = (kept: Item, other: Item) =>
    act(
      () => duplicates.keep(kept, other, keepLarger && area(other) > area(kept)),
      keepLarger && area(other) > area(kept)
        ? `Kept #${kept.id} with the larger image, merged #${other.id} into it`
        : `Kept #${kept.id}, merged #${other.id} into it`,
      [other.id],
    );

  const canMerge = can('items:merge');
  return (
    <section className={s.pair} aria-label={`Items ${a.id} and ${b.id}, ${pct}% alike`}>
      <div className={s.pairHead}>
        <span className={cx(s.badge, pct >= 85 ? s.badgeHigh : pct >= 70 ? s.badgeMid : undefined)}>{pct}% alike</span>
        <span className={s.muted}>{note(pair.distance, a, b)}</span>
      </div>
      <div className={s.sides}>
        <Side item={a} larger={largerId === a.id} canKeep={canMerge} busy={busy} onKeep={() => keep(a, b)} />
        <Side item={b} larger={largerId === b.id} canKeep={canMerge} busy={busy} onKeep={() => keep(b, a)} />
      </div>
      <div className={s.pairFoot}>
        {can('items:duplicates:dismiss') && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() => act(() => duplicates.dismiss(a, b), `Marked #${a.id} and #${b.id} as not duplicates`)}
          >
            Not duplicates
          </Button>
        )}
        {busy && <Spinner label="Working" />}
        {error && <span className={s.bad}>{error}</span>}
        <span className={s.grow} />
        {canMerge && (
          <label className={s.check}>
            <input type="checkbox" checked={keepLarger} onChange={(e) => setKeepLarger(e.target.checked)} />
            Keep the larger file
          </label>
        )}
      </div>
    </section>
  );
}

export function DuplicatesPage() {
  const qc = useQueryClient();
  const can = useCan();
  const [level, setLevel] = useAccountPref<Level>('duplicates.level', 'normal');
  const [keepLarger, setKeepLarger] = useAccountPref('duplicates.keepLarger', true);
  const [offset, setOffset] = useState(0);
  const [done, setDone] = useState<{ message: string; hidden: Set<string>; gone: Set<number> }>({
    message: '',
    hidden: new Set(),
    gone: new Set(),
  });
  const [scanning, setScanning] = useState(false);
  const list = useDuplicates(level, offset, PAGE);

  if (list.error) return <ErrorBox error={list.error} />;
  const data = list.data;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: duplicatesKey });
    invalidateLibrary(qc);
  };

  const onDone = (pair: DuplicatePair) => (message: string, goneIds: number[]) => {
    setDone((d) => ({
      message,
      hidden: new Set(d.hidden).add(pairKey(pair)),
      gone: new Set([...d.gone, ...goneIds]),
    }));
    refresh();
  };

  const pairs = (data?.results ?? []).filter(
    (p) => !done.hidden.has(pairKey(p)) && !done.gone.has(p.items[0].id) && !done.gone.has(p.items[1].id),
  );
  const total = data ? Math.max(0, data.total - (data.results.length - pairs.length)) : 0;

  const rescan = async () => {
    setScanning(true);
    try {
      await duplicates.rescan(level);
      setDone({ message: '', hidden: new Set(), gone: new Set() });
      setOffset(0);
      refresh();
    } finally {
      setScanning(false);
    }
  };

  return (
    <Page width="column" as="div">
      <PageHeader
        title="Duplicates"
        meta={data && <PageMeta>{total === 1 ? '1 pair' : `${total.toLocaleString('en-US')} pairs`}</PageMeta>}
        actions={
          <>
            <span className={s.muted}>Match</span>
            <Segmented
              label="Match"
              options={LEVELS}
              value={level}
              onChange={(v) => {
                setLevel(v);
                setOffset(0);
              }}
            />
            <Button onClick={rescan} disabled={scanning}>
              {scanning ? 'Scanning…' : 'Rescan'}
            </Button>
          </>
        }
      />
      <p className={s.intro}>
        {LEVEL_HINT[level]}
        {data && ` Compared ${data.scanned.toLocaleString()} items.`} Trashed items and pairs marked as not duplicates are
        left out.
      </p>

      {done.message && (
        <div className={s.toast} role="status">
          {done.message}
        </div>
      )}

      {!data && <Spinner label="Scanning the library" />}
      {data && pairs.length === 0 && (
        <div className={s.empty}>
          <EmptyState title="No lookalikes at this match level">
            {level !== 'loose' ? 'Try Loose to also see bigger crops and variants.' : 'Nothing in the library looks alike.'}
          </EmptyState>
        </div>
      )}
      {pairs.map((pair) => (
        <PairCard key={pairKey(pair)} pair={pair} keepLarger={keepLarger} setKeepLarger={setKeepLarger} onDone={onDone(pair)} />
      ))}

      {data && <Pager offset={offset} page={PAGE} total={data.total} onOffset={setOffset} back="Closer" forward="Further" />}

      {data && data.dismissed > 0 && can('items:duplicates:dismiss') && (
        <p className={s.footer}>
          {data.dismissed} pair{data.dismissed === 1 ? ' is' : 's are'} marked as not duplicates.{' '}
          <button
            type="button"
            className={s.linkButton}
            onClick={async () => {
              if (!window.confirm('Show every pair marked as not duplicates again?')) return;
              await duplicates.clearDismissed();
              setDone({ message: '', hidden: new Set(), gone: new Set() });
              refresh();
            }}
          >
            Show them again
          </button>
        </p>
      )}
    </Page>
  );
}
