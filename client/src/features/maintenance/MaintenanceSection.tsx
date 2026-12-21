import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Job } from '@/api/types';
import { Button, cx, EmptyState, ErrorBox, Spinner } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { autotag, clockText, parseTime, useJobs } from '@/features/autotag/api';
import { Dialog } from '@/features/settings/Dialog';
import { formatAgo, formatBytes } from '@/lib/format';
import { thumbSrc } from '@/lib/media';
import {
  AREAS,
  areaShares,
  durationText,
  estimateSeconds,
  invalidateMaintenance,
  KIND_LABEL,
  maintenance,
  rebuildText,
  timeLeft,
  useMaintenance,
  type MaintenanceStatus,
  type Rebuild,
} from './api';
import s from './Maintenance.module.css';

const PAGE = 20;
const n = (x: number) => x.toLocaleString('en-US');

/** Runs an action, shows its error, and refreshes the section. */
function useAct() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setBusy(false);
      invalidateMaintenance(qc);
    }
  };
  return { busy, act };
}

/** Disk space, thumbnail rebuilds and worker errors for admins. */
export function MaintenanceSection() {
  const status = useMaintenance();
  if (status.isPending) return <Spinner />;
  if (status.isError) return <ErrorBox error={status.error} />;
  const st = status.data;
  return (
    <>
      <WorkerStrip st={st} />
      <DiskSpace st={st} />
      <Thumbnails st={st} />
      <Errors st={st} />
    </>
  );
}

function WorkerStrip({ st }: { st: MaintenanceStatus }) {
  const w = st.worker;
  const tagger = w.tagger?.state === 'ready' ? 'tagger ready' : w.tagger?.state === 'error' ? 'tagger failed' : `tagger ${w.tagger?.state ?? 'starting'}`;
  return (
    <section className={s.section}>
      <div className={s.head}>
        <h2 className={s.title}>Worker</h2>
        <span className={cx(s.pill, w.online ? s.pillOk : s.pillBad)}>
          <span className={s.dot} />
          {w.online ? 'Running' : 'Not running'}
        </span>
        <span className={s.meta}>
          {n(w.items)} items · {n(w.waiting)} jobs waiting{w.online && ` · ${tagger}`}
        </span>
      </div>
      <p className={s.hint}>Runs imports, auto-tagging, SauceNAO lookups and thumbnail rebuilds in the background.</p>
      {!w.online && (
        <p className={s.note}>
          The worker isn't running{w.lastSeen && ` (last seen ${formatAgo(parseTime(w.lastSeen).toISOString())})`}. Recount and Rebuild still queue, but nothing below moves until it runs again.
        </p>
      )}
    </section>
  );
}

function DiskSpace({ st }: { st: MaintenanceStatus }) {
  const { busy, act } = useAct();
  const d = st.disk;
  const counted = d.countedAt ? `Counted ${formatAgo(parseTime(d.countedAt).toISOString())}` : 'Not counted yet';
  return (
    <section className={s.section}>
      <div className={s.head}>
        <h2 className={s.title}>Disk space</h2>
        <span className={s.meta}>{d.counting ? 'Counting…' : counted}</span>
        <Button size="sm" disabled={busy || d.counting} onClick={() => act(maintenance.recount)}>
          {d.counting ? 'Counting…' : 'Recount'}
        </Button>
      </div>
      {d.error && <p className={s.error}>Couldn't count: {d.error}{d.total != null && ' The numbers below are from the last good count.'}</p>}
      {d.total != null && d.areas ? (
        <>
          <p className={s.total}>
            <strong>{formatBytes(d.total)}</strong>
            <span className={s.hint}>
              used by Pinako{d.free != null && ` · ${formatBytes(d.free)} free on this disk`}
            </span>
          </p>
          <div className={s.bar} role="img" aria-label="Disk space by area">
            {areaShares(d.areas).map((a) => (
              <span key={a.id} className={s[`area_${a.id}`]} style={{ width: `${a.percent}%` }} />
            ))}
          </div>
          <ul className={s.legend}>
            {AREAS.map((a) => (
              <li key={a.id}>
                <span className={cx(s.swatch, s[`area_${a.id}`])} />
                <span>{a.label}</span>
                <span className={s.size}>{formatBytes(d.areas![a.id])}</span>
              </li>
            ))}
            <li className={s.hint}>
              Trash holds {n(d.trash.items)} item{d.trash.items === 1 ? '' : 's'}
              {d.trash.items > 0 && ` · ${formatBytes(d.trash.size)}`}
            </li>
          </ul>
        </>
      ) : (
        !d.error && d.counting && <p className={s.hint}>The worker is counting the data folder. This can take a while.</p>
      )}
    </section>
  );
}

function Thumbnails({ st }: { st: MaintenanceStatus }) {
  const { busy, act } = useAct();
  const [confirm, setConfirm] = useState(false);
  const r = st.thumbnails;
  const items = st.worker.items;
  return (
    <section className={s.section}>
      <div className={s.head}>
        <h2 className={s.title}>Thumbnails</h2>
        {r?.running ? (
          <Button size="sm" disabled={busy} onClick={() => act(maintenance.cancelRebuild)}>
            Cancel
          </Button>
        ) : (
          <>
            <Button variant="ghost" size="sm" disabled={busy || !items} onClick={() => act(() => maintenance.rebuild(true))}>
              Fix missing
            </Button>
            <Button size="sm" disabled={busy || !items} onClick={() => setConfirm(true)}>
              Rebuild thumbnails
            </Button>
          </>
        )}
      </div>
      <p className={s.hint}>
        {items
          ? 'Makes the small and large thumbnails of every item again, e.g. after changing the thumbnail size. Custom thumbnails and chosen crops stay. Fix missing only redoes items whose thumbnail file is missing or empty.'
          : 'No items yet.'}
      </p>
      {r && <RebuildProgress r={r} />}
      {confirm && (
        <Dialog
          title={`Rebuild thumbnails for ${n(items)} items?`}
          onClose={() => setConfirm(false)}
          onSubmit={() => {
            setConfirm(false);
            void act(() => maintenance.rebuild());
          }}
          actions={
            <>
              <Button onClick={() => setConfirm(false)}>Cancel</Button>
              <Button type="submit" variant="primary" autoFocus>
                Rebuild
              </Button>
            </>
          }
        >
          <p className={s.hint}>
            This runs in the background and takes about {durationText(estimateSeconds(items))}. Items in the Trash are included. Uploads and auto-tagging still go first.
          </p>
        </Dialog>
      )}
    </section>
  );
}

function RebuildProgress({ r }: { r: Rebuild }) {
  const left = timeLeft(r);
  const percent = r.total ? ((r.done + r.failed + r.cancelled) / r.total) * 100 : 0;
  const side = [left, r.running && r.failed ? `${n(r.failed)} failed` : null].filter(Boolean).join(' · ');
  return (
    <div className={s.progress}>
      <div className={s.progressHead}>
        <strong>{rebuildText(r)}</strong>
        {side && <span className={s.meta}>{side}</span>}
      </div>
      {r.running && (
        <div className={s.progressBar} role="progressbar" aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.done + r.failed}>
          <span style={{ width: `${percent}%` }} />
        </div>
      )}
      <p className={s.hint}>
        {r.missingOnly ? 'Missing thumbnails, started' : 'Started'}
        {r.user && ` by ${r.user}`} at {clockText(r.startTime)}
        {r.running && '. You can leave this page; it keeps going.'}
      </p>
    </div>
  );
}

function Errors({ st }: { st: MaintenanceStatus }) {
  const { busy, act } = useAct();
  const [shown, setShown] = useState(PAGE);
  const list = useJobs(['failed'], 0, shown, []);
  const jobs = list.data?.results ?? [];
  const total = list.data?.total ?? 0;
  return (
    <section className={s.section}>
      <div className={s.head}>
        <h2 className={s.title}>Recent worker errors</h2>
        {total > 0 && (
          <>
            <Button size="sm" disabled={busy} onClick={() => act(maintenance.retryAll)}>
              Retry all
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => act(maintenance.clear)}>
              Clear
            </Button>
          </>
        )}
      </div>
      <p className={s.hint}>Jobs that failed after 3 tries, newest first, and problems with the worker itself.</p>
      {st.notices.map((x) => (
        <p key={x.kind} className={s.notice}>
          <span>⚠ {x.message}</span>
          {x.since && <span>since {sinceText(x.since)}</span>}
        </p>
      ))}
      {list.isError ? (
        <ErrorBox error={list.error} />
      ) : list.isPending ? (
        <Spinner />
      ) : jobs.length === 0 ? (
        <EmptyState title="No errors." />
      ) : (
        <ul className={s.errors}>
          {jobs.map((job) => (
            <ErrorRow key={job.id} job={job} />
          ))}
        </ul>
      )}
      {jobs.length < total && shown < 100 && (
        <Button variant="ghost" size="sm" className={s.more} onClick={() => setShown((x) => Math.min(100, x + PAGE))}>
          Show more
        </Button>
      )}
    </section>
  );
}

/** "18:05" today, else "16 Dec 18:05". */
function sinceText(iso: string) {
  const t = parseTime(iso);
  return t.toDateString() === new Date().toDateString() ? clockText(iso) : `${t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${clockText(iso)}`;
}

function dayText(iso: string) {
  const t = parseTime(iso);
  const today = new Date();
  if (t.toDateString() === today.toDateString()) return clockText(iso);
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (t.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function ErrorRow({ job }: { job: Job }) {
  const { busy, act } = useAct();
  const [open, setOpen] = useState(false);
  const error = job.error ?? 'Failed';
  const first = error.split('\n')[0];
  const path = job.payload?.path ?? job.payload?.source;
  return (
    <li className={s.errorRow}>
      <span className={s.meta}>{dayText(job.finishTime ?? job.creationTime)}</span>
      <span className={s.kind}>{KIND_LABEL[job.kind] ?? job.kind}</span>
      {job.item ? (
        <Link to={`/item/${job.item.id}`} className={s.thumb} aria-label={`Open item ${job.item.id}`}>
          {job.item.thumbnailUrl && <img src={thumbSrc(job.item.thumbnailUrl)} alt="" loading="lazy" />}
        </Link>
      ) : (
        <span className={cx(s.thumb, s.thumbNone)}>?</span>
      )}
      <button type="button" className={s.errorText} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span className={s.errorTitle}>{job.item ? `Item ${job.item.id}` : (path ?? 'Gone')}</span>
        <span className={cx(s.errorLine, open && s.errorOpen)}>{open ? error : first}</span>
      </button>
      <Button size="sm" disabled={busy} onClick={() => act(() => autotag.retry(job.id))}>
        Retry
      </Button>
    </li>
  );
}
