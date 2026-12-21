import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useCan } from '@/api/queries';
import type { ImportFolderStatus, Job, JobStatus } from '@/api/types';
import { Button, cx, EmptyState, ErrorBox, Spinner } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { autotag, clockText, useJobs } from '@/features/autotag/api';
import { thumbSrc } from '@/lib/media';
import { importFolder, invalidateImports, useImportStatus } from './api';
import a from '@/features/autotag/AutotagPage.module.css';
import { Pager } from '@/components/ui/Pager';
import { JobTabs } from '@/features/autotag/JobTabs';
import s from './ImportPage.module.css';

type Tab = 'imported' | 'waiting' | 'failed';
const TAB_STATUSES: Record<Tab, JobStatus[]> = {
  imported: ['done'],
  waiting: ['queued', 'running'],
  failed: ['failed'],
};
const PAGE = 50;
type Tone = 'run' | 'wait' | 'warn' | 'ok' | 'bad' | 'muted';

const itemLink = (id: number) => <Link to={`/item/${id}`}>#{id}</Link>;

/** What happened to a file, for the Result column. */
export function resultOf(job: Job): { text: ReactNode; tone: Tone } {
  const r = job.result ?? {};
  if (job.status === 'running') return { text: 'Importing', tone: 'run' };
  if (job.status === 'queued') return { text: job.error ? `Waiting to retry: ${job.error}` : 'Queued', tone: 'wait' };
  if (job.status === 'failed') return { text: job.error ?? 'Failed', tone: 'bad' };
  if (job.status === 'cancelled') return { text: r.removed ? 'Removed from failed/' : 'Cancelled', tone: 'muted' };
  if (r.duplicate) return { text: <>Already in library as {itemLink(r.duplicate)}, source removed</>, tone: 'muted' };
  if (r.skipped) return { text: r.skipped, tone: 'muted' };
  if (r.item) {
    const like = r.similar?.[0];
    return like
      ? { text: <>Imported as {itemLink(r.item)} · looks like {itemLink(like.item)}</>, tone: 'warn' }
      : { text: <>Imported as {itemLink(r.item)}</>, tone: 'ok' };
  }
  return { text: 'Done', tone: 'ok' };
}

function headPill(st: ImportFolderStatus): { text: string; tone: 'ok' | 'bad' | 'muted' } {
  if (!st.workerOnline) return { text: 'Worker not running', tone: 'bad' };
  if (st.error === 'disabled') return { text: 'Turned off', tone: 'muted' };
  if (st.error === 'missing') return { text: 'Folder not mounted', tone: 'bad' };
  if (st.error) return { text: "Can't read the folder", tone: 'bad' };
  if (!st.lastScan) return { text: 'Starting', tone: 'muted' };
  return { text: 'Watching', tone: 'ok' };
}

function SetupNotice({ st }: { st: ImportFolderStatus }) {
  if (!st.workerOnline) {
    return (
      <p className={a.notice}>
        Nothing is imported until the <code>worker</code> container runs. Files wait in the folder meanwhile.
      </p>
    );
  }
  if (st.error === 'disabled') {
    return (
      <p className={a.notice}>
        The import folder is off. An administrator can turn it on in <Link to="/settings?section=import">Settings › Import &amp; downloads</Link>.
      </p>
    );
  }
  if (st.error === 'missing') {
    return (
      <p className={a.notice}>
        The worker has no folder at <code>{st.path}</code>. Set <code>MOUNT_IMPORT</code> in your <code>.env</code> to your inbox folder (for example{' '}
        <code>H:/media/art-inbox</code>) and recreate the worker: <code>docker compose up -d worker</code>.
      </p>
    );
  }
  if (st.error) return <p className={a.notice}>The worker can't read the folder: {st.error}</p>;
  return null;
}

function JobRow({ job, canManage }: { job: Job; canManage: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { text, tone } = resultOf(job);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      invalidateImports(qc);
    }
  };
  const file = job.result?.file ?? job.payload?.path ?? '';
  return (
    <div className={cx(a.row, s.row)}>
      {job.item ? (
        <Link to={`/item/${job.item.id}`} className={a.thumb} aria-label={`Item ${job.item.id}`}>
          <img src={thumbSrc(job.item.thumbnailUrl)} alt="" loading="lazy" />
        </Link>
      ) : (
        <span className={a.thumb} />
      )}
      <span className={s.file} title={job.status === 'failed' && job.result?.failed ? `Now at ${job.result.failed}` : file}>
        {file}
      </span>
      <span className={cx(a.status, a[tone])}>{text}</span>
      <span className={a.muted}>{clockText(job.finishTime ?? job.creationTime)}</span>
      <span className={a.rowAction}>
        {canManage && job.status === 'queued' && (
          <Button size="sm" disabled={busy} onClick={() => act(() => autotag.cancel(job.id))}>
            Cancel
          </Button>
        )}
        {canManage && job.status === 'failed' && (
          <Button size="sm" disabled={busy} onClick={() => act(() => autotag.retry(job.id))}>
            Retry
          </Button>
        )}
        {job.status === 'done' && job.item && (
          <Link to={`/item/${job.item.id}`} className={a.open}>
            Open
          </Link>
        )}
      </span>
    </div>
  );
}

function SettlingRow({ file }: { file: string }) {
  return (
    <div className={cx(a.row, s.row)}>
      <span className={a.thumb} />
      <span className={s.file} title={file}>
        {file}
      </span>
      <span className={cx(a.status, a.muted)}>Being copied (waiting for its size to settle)</span>
      <span />
      <span />
    </div>
  );
}

export function ImportPage() {
  const qc = useQueryClient();
  const can = useCan();
  const status = useImportStatus();
  const [tab, setTab] = useState<Tab>('imported');
  const [offset, setOffset] = useState(0);
  const [asked, setAsked] = useState(false);
  const list = useJobs(TAB_STATUSES[tab], offset, PAGE, ['import']);
  const canManage = can('jobs:manage');
  const canEditSettings = can('server_settings:edit');
  const st = status.data;

  if (status.error) return <ErrorBox error={status.error} />;
  if (!st) return <Spinner />;

  const c = st.counts;
  const waiting = c.queued + c.running + st.settlingCount;
  const pill = headPill(st);
  const cfg = st.settings;
  const tabs: { id: Tab; label: string }[] = [
    { id: 'imported', label: `Imported (${c.doneToday + c.duplicatesToday} today)` },
    { id: 'waiting', label: `Waiting (${waiting})` },
    { id: 'failed', label: `Failed (${c.failed})` },
  ];
  const settling = tab === 'waiting' && offset === 0 ? st.settling : [];
  const empty = list.data && list.data.results.length === 0 && settling.length === 0;

  return (
    <Page width="column" as="div">
      <PageHeader
        title="Import folder"
        meta={
          <>
            <span className={cx(a.pill, pill.tone === 'ok' && a.pillOk, pill.tone === 'bad' && a.pillBad)}>
              <span className={a.dot} />
              {pill.text}
            </span>
            {st.lastScan && (
              <span className={a.muted}>
                Last checked {clockText(st.lastScan)} · every {cfg.pollSeconds} s
              </span>
            )}
          </>
        }
        actions={
          canManage && (
            <Button
              size="sm"
              disabled={asked || !st.workerOnline || !!st.error}
              onClick={async () => {
                setAsked(true);
                try {
                  await importFolder.scan();
                } finally {
                  window.setTimeout(() => {
                    setAsked(false);
                    invalidateImports(qc);
                  }, 3000);
                }
              }}
            >
              {asked ? 'Checking…' : 'Check now'}
            </Button>
          )
        }
      />
      <SetupNotice st={st} />

      <div className={a.stats}>
        <Link to="/inbox" className={cx(a.stat, a.statLink)}>
          <span className={a.muted}>Imported today</span>
          <span className={a.big}>{c.doneToday}</span>
          <span className={a.link}>Open the Inbox</span>
        </Link>
        <div className={a.stat}>
          <span className={a.muted}>Waiting</span>
          <span className={a.big}>{waiting}</span>
          <span className={a.muted}>{st.settlingCount ? `${st.settlingCount} still being copied` : 'files found, not yet imported'}</span>
        </div>
        <div className={a.stat}>
          <span className={a.muted}>Already in library</span>
          <span className={a.big}>{c.duplicatesToday}</span>
          <span className={a.muted}>today, source removed</span>
        </div>
        <div className={a.stat}>
          <span className={a.muted}>Failed</span>
          <span className={cx(a.big, c.failed > 0 && a.badText)}>{c.failed}</span>
          <span className={a.muted}>moved to {cfg.failedDir}/</span>
        </div>
      </div>

      <section className={a.card}>
        <div className={a.cardHead}>
          <span className={a.cardTitle}>How it works</span>
          <span className={a.right}>{canEditSettings ? <Link to="/settings?section=import">Change in Settings</Link> : 'Set by an administrator'}</span>
        </div>
        <dl className={s.settings}>
          <dt>Folder</dt>
          <dd>
            <code>{st.path}</code> in the worker (<code>MOUNT_IMPORT</code>), subfolders included
          </dd>
          <dt>New items go to</dt>
          <dd>
            Inbox{cfg.user ? `, added by ${cfg.user}` : ''}
            {cfg.userFallback && ' (the chosen user is gone or can’t upload, so the first administrator adds them)'}
          </dd>
          <dt>After import</dt>
          <dd>The stored file is checked, then the source is deleted</dd>
          <dt>Exact duplicate</dt>
          <dd>Source deleted, nothing imported (kept in {cfg.failedDir}/ if the match is in the Trash)</dd>
          <dt>Similar image</dt>
          <dd>{cfg.similar === 'fail' ? `Not imported, moved to ${cfg.failedDir}/` : 'Imported, with a "looks like" note here'}</dd>
          <dt>Auto-tag</dt>
          <dd>{cfg.autotag ? (cfg.saucenao ? 'Tagger and SauceNAO' : 'Tagger only') : 'Off'}</dd>
        </dl>
      </section>

      <section className={a.jobs}>
        <JobTabs
          label="Imports"
          tabs={tabs}
          tab={tab}
          onTab={(t) => {
            setTab(t);
            setOffset(0);
          }}
        >
          {tab === 'failed' && canManage && c.failed > 0 && (
            <Button
              size="sm"
              onClick={async () => {
                await autotag.retryFailed(['import']);
                invalidateImports(qc);
              }}
            >
              Retry all
            </Button>
          )}
        </JobTabs>
        <div className={cx(a.row, a.rowHead, s.row)}>
          <span />
          <span>File</span>
          <span>Result</span>
          <span>Time</span>
          <span />
        </div>
        {settling.map((f) => (
          <SettlingRow key={f} file={f} />
        ))}
        {list.data?.results.map((job) => <JobRow key={job.id} job={job} canManage={canManage} />)}
        {empty && (
          <div className={a.empty}>
            <EmptyState title={tab === 'imported' ? 'Nothing imported yet' : tab === 'waiting' ? 'Nothing waiting' : 'No failed files'}>
              {tab === 'imported' && 'Drop images into your import folder; they show up here and in the Inbox.'}
            </EmptyState>
          </div>
        )}
        {list.data && <Pager framed offset={offset} page={PAGE} total={list.data.total} onOffset={setOffset} />}
      </section>
    </Page>
  );
}
