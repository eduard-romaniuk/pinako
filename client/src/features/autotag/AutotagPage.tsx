import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { useCan } from '@/api/queries';
import type { AutotagStatus, Job, JobStatus, TaggerStatus } from '@/api/types';
import { Button, cx, EmptyState, ErrorBox, Spinner } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { formatBytes } from '@/lib/format';
import { thumbSrc } from '@/lib/media';
import { autotag, clockText, invalidateAutotag, untilText, useAutotagStatus, useJobs } from './api';
import { Pager } from '@/components/ui/Pager';
import { JobTabs } from './JobTabs';
import s from './AutotagPage.module.css';

type Tab = 'waiting' | 'failed' | 'done';
const TAB_STATUSES: Record<Tab, JobStatus[]> = {
  waiting: ['queued', 'running'],
  failed: ['failed'],
  done: ['done'],
};
const STEP: Record<string, string> = { autotag: 'Tagger', saucenao: 'SauceNAO', colors: 'Colours', import: 'Import' };

const count = (st: AutotagStatus | undefined, kind: 'autotag' | 'saucenao', ...statuses: JobStatus[]) =>
  statuses.reduce((n, x) => n + (st?.counts[kind]?.[x] ?? 0), 0);

function taggerText(t: TaggerStatus | null | undefined) {
  if (!t) return 'Tagger: starting';
  const model = t.model?.split('/').pop() ?? 'WD tagger';
  switch (t.state) {
    case 'ready':
      return `Tagger: ${model}, CPU`;
    case 'downloading':
      return `Downloading ${model}: ${t.total ? `${formatBytes(t.done ?? 0)} of ${formatBytes(t.total)}` : formatBytes(t.done ?? 0)}`;
    case 'loading':
      return `Loading ${model}`;
    case 'error':
      return `Tagger error: ${t.error ?? 'unknown'}`;
    default:
      return `Tagger: ${t.state}`;
  }
}

function statusText(job: Job): { text: string; tone: 'run' | 'wait' | 'warn' | 'ok' | 'bad' | 'muted' } {
  const r = job.result ?? {};
  if (job.status === 'running') return { text: 'Running', tone: 'run' };
  if (job.status === 'queued') {
    if (job.runAfter && new Date(job.runAfter).getTime() > Date.now()) {
      const why = r.waiting === 'rate limit' ? 'Waiting a few seconds (rate limit)' : r.waiting ? `Waiting for ${r.waiting}` : 'Retrying';
      return { text: `${why}, ${clockText(job.runAfter)}`, tone: 'warn' };
    }
    return { text: job.error ? `Waiting to retry: ${job.error}` : 'Waiting', tone: 'wait' };
  }
  if (job.status === 'failed') return { text: job.error ?? 'Failed', tone: 'bad' };
  if (job.status === 'cancelled') return { text: 'Cancelled', tone: 'muted' };
  if (r.skipped) return { text: r.skipped, tone: 'muted' };
  if (job.kind === 'saucenao' && !r.match) {
    return { text: `No match above the threshold${r.bestSimilarity ? ` (best ${Math.round(r.bestSimilarity)}%)` : ''}`, tone: 'muted' };
  }
  const added = (r.added?.length ?? 0) + (r.confirmed?.length ?? 0);
  const review = r.unconfirmed?.length ?? 0;
  const parts = [];
  if (job.kind === 'saucenao') parts.push(`${r.match} ${Math.round(r.similarity ?? 0)}%`);
  parts.push(added || review ? `${added} tags${review ? `, ${review} to review` : ''}` : 'no new tags');
  return { text: parts.join(': '), tone: 'ok' };
}

function Meter({ label, used, limit, tone }: { label: string; used: number; limit: number; tone: 'warn' | 'accent' }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className={s.meter}>
      <span className={s.meterHead}>
        <span>{label}</span>
        <span className={s.muted}>
          {used} of {limit} used
        </span>
      </span>
      <span className={s.bar} role="meter" aria-label={label} aria-valuenow={used} aria-valuemin={0} aria-valuemax={limit}>
        <span className={cx(s.fill, tone === 'warn' && pct >= 80 ? s.fillWarn : s.fillAccent)} style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function SauceNaoCard({ st }: { st: AutotagStatus }) {
  const sn = st.saucenao;
  if (!sn.enabled) {
    return (
      <section className={s.card}>
        <span className={s.cardTitle}>SauceNAO</span>
        <span className={s.muted}>
          Turned off. Turn it on in <Link to="/settings?section=autotag">Settings › Auto-tagging</Link>.
        </span>
      </section>
    );
  }
  const reset = sn.blockedUntil ?? (sn.dailyUsed >= sn.dailyLimit ? sn.nextSlot : null);
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <span className={s.cardTitle}>SauceNAO quota</span>
        <span className={s.muted}>On</span>
        <span className={s.right}>
          {reset
            ? `Next lookup at ${clockText(reset)} (${untilText(reset)})`
            : sn.nextSlot
              ? `Oldest of today's lookups frees up at ${clockText(sn.nextSlot)}`
              : 'No lookups in the last 24 hours'}
        </span>
      </div>
      <div className={s.meters}>
        <Meter label="Last 24 hours" used={sn.dailyUsed} limit={sn.dailyLimit} tone="warn" />
        <Meter label={`Last ${sn.shortWindow} seconds`} used={sn.shortUsed} limit={sn.shortLimit} tone="accent" />
      </div>
      {sn.lastError && <span className={s.bad}>Last error: {sn.lastError}</span>}
      <span className={s.muted}>
        The limits follow what SauceNAO reports. When the day's quota runs out, the rest waits and goes newest first.
      </span>
    </section>
  );
}

function JobRow({ job, canManage }: { job: Job; canManage: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { text, tone } = statusText(job);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      invalidateAutotag(qc);
    }
  };
  const pending = job.status === 'queued' || job.status === 'running';
  const time = job.finishTime ?? job.creationTime;
  return (
    <div className={s.row}>
      {job.item ? (
        <Link to={`/item/${job.item.id}`} className={s.thumb} aria-label={`Item ${job.item.id}`}>
          <img src={thumbSrc(job.item.thumbnailUrl)} alt="" loading="lazy" />
        </Link>
      ) : (
        <span className={s.thumb} />
      )}
      <span>{job.item ? <Link to={`/item/${job.item.id}`}>#{job.item.id}</Link> : <span className={s.muted}>gone</span>}</span>
      <span>{STEP[job.kind] ?? job.kind}</span>
      <span className={cx(s.status, s[tone])}>{text}</span>
      <span className={s.muted}>{clockText(time)}</span>
      <span className={s.rowAction}>
        {canManage && job.status === 'queued' && (
          <Button size="sm" disabled={busy} onClick={() => act(() => autotag.cancel(job.id))}>
            Cancel
          </Button>
        )}
        {canManage && (job.status === 'failed' || job.status === 'cancelled') && (
          <Button size="sm" disabled={busy} onClick={() => act(() => autotag.retry(job.id))}>
            Retry
          </Button>
        )}
        {!pending && job.status === 'done' && job.item && (
          <Link to={`/item/${job.item.id}`} className={s.open}>
            Open
          </Link>
        )}
      </span>
    </div>
  );
}

const PAGE = 50;

export function AutotagPage() {
  const qc = useQueryClient();
  const can = useCan();
  const status = useAutotagStatus();
  const [tab, setTab] = useState<Tab>('waiting');
  const [offset, setOffset] = useState(0);
  const list = useJobs(TAB_STATUSES[tab], offset, PAGE);
  const st = status.data;
  const canManage = can('jobs:manage');

  if (status.error) return <ErrorBox error={status.error} />;
  if (!st) return <Spinner />;

  const taggerWaiting = count(st, 'autotag', 'queued', 'running');
  const sauceWaiting = count(st, 'saucenao', 'queued', 'running');
  const failed = count(st, 'autotag', 'failed') + count(st, 'saucenao', 'failed');
  const sauceLeft = Math.max(0, st.saucenao.dailyLimit - st.saucenao.dailyUsed);
  const tabs: { id: Tab; label: string }[] = [
    { id: 'waiting', label: `Waiting (${taggerWaiting + sauceWaiting})` },
    { id: 'failed', label: `Failed (${failed})` },
    { id: 'done', label: `Done today (${st.doneToday})` },
  ];
  const tagger = st.worker.tagger;

  return (
    <Page width="column" as="div">
      <PageHeader
        title="Auto-tagging"
        meta={
          <>
            <span className={cx(s.pill, st.worker.online ? s.pillOk : s.pillBad)}>
              <span className={s.dot} />
              {st.worker.online ? 'Worker running' : 'Worker not running'}
            </span>
            {st.worker.online && <span className={cx(s.pill, tagger?.state === 'error' && s.pillBad)}>{taggerText(tagger)}</span>}
          </>
        }
        actions={
          can('server_settings:edit') && (
            <Link to="/settings?section=autotag" className={s.settingsLink}>
              Settings
            </Link>
          )
        }
      />
      {!st.worker.online && (
        <p className={s.notice}>
          Nothing is processed until the <code>worker</code> container runs. Jobs stay queued meanwhile.
          {st.worker.lastSeen && ` Last seen ${clockText(st.worker.lastSeen)}.`}
        </p>
      )}

      <div className={s.stats}>
        <div className={s.stat}>
          <span className={s.muted}>Waiting for tagger</span>
          <span className={s.big}>{taggerWaiting}</span>
          <span className={s.muted}>{tagger?.state === 'ready' || !taggerWaiting ? 'a few seconds each' : 'starts when the model is ready'}</span>
        </div>
        <div className={s.stat}>
          <span className={s.muted}>Waiting for SauceNAO</span>
          <span className={s.big}>{sauceWaiting}</span>
          <span className={s.muted}>
            {!st.saucenao.enabled ? 'turned off' : sauceWaiting > sauceLeft ? `${sauceLeft} left today, rest later` : `${sauceLeft} lookups left`}
          </span>
        </div>
        <Link to="/review" className={cx(s.stat, s.statLink)}>
          <span className={s.muted}>Needs review</span>
          <span className={cx(s.big, s.warnText)}>
            {st.needsReview} item{st.needsReview === 1 ? '' : 's'}
          </span>
          <span className={s.link}>Open in library</span>
        </Link>
        <div className={s.stat}>
          <span className={s.muted}>Failed</span>
          <span className={cx(s.big, failed > 0 && s.badText)}>{failed}</span>
          <span className={s.muted}>after 3 tries</span>
        </div>
      </div>

      <SauceNaoCard st={st} />

      <section className={s.jobs}>
        <JobTabs
          label="Jobs"
          tabs={tabs}
          tab={tab}
          onTab={(t) => {
            setTab(t);
            setOffset(0);
          }}
        >
          {tab === 'failed' && canManage && failed > 0 && (
            <Button
              size="sm"
              onClick={async () => {
                await autotag.retryFailed();
                invalidateAutotag(qc);
              }}
            >
              Retry all
            </Button>
          )}
        </JobTabs>
        <div className={cx(s.row, s.rowHead)}>
          <span />
          <span>Item</span>
          <span>Step</span>
          <span>Status</span>
          <span>{tab === 'waiting' ? 'Queued' : 'Finished'}</span>
          <span />
        </div>
        {list.data?.results.map((job) => <JobRow key={job.id} job={job} canManage={canManage} />)}
        {list.data && list.data.results.length === 0 && (
          <div className={s.empty}>
            <EmptyState title={tab === 'waiting' ? 'Nothing waiting' : tab === 'failed' ? 'No failed jobs' : 'Nothing finished in the last day'} />
          </div>
        )}
        {list.data && <Pager framed offset={offset} page={PAGE} total={list.data.total} onOffset={setOffset} />}
      </section>
    </Page>
  );
}
