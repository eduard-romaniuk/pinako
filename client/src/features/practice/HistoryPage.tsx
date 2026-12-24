import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Loader2, Play, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useCan } from '@/api/queries';
import { Button, cx, EmptyState, ErrorBox, IconButton, Segmented, Spinner } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { toast } from '@/components/ui/Toast';
import { thumbSrc } from '@/lib/media';
import { useAccountPref } from '@/lib/accountPrefs';
import { deleteSession, getPracticeSession, loadItemImages, practiceKeys, useSessions, useStats, type PracticeSessionSummary } from './api';
import { drawingsText, splitDrawings } from './drawings';
import { formatTotal } from './duration';
import { EndScreen, peeksText, SessionSummary } from './EndScreen';
import { Heatmap, type DayTotal } from './Heatmap';
import { daysText, isCurrent, periodLabel, periodRange, sessionTime, shiftPeriod, toDay, type Period } from './history';
import { PracticeTabs } from './PracticeTabs';
import { runFromSession } from './run';
import { SessionScreen } from './SessionScreen';
import { unlockAudio } from './sound';
import { useSessionRunner } from './useSessionRunner';
import p from './Practice.module.css';
import s from './History.module.css';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'year', label: 'Year' },
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
];

const posesText = (n: number) => (n === 1 ? '1 pose' : `${n.toLocaleString('en-US')} poses`);

/** The History tab: drawing time per day, totals and streaks, and the past sessions. */
export function HistoryPage() {
  const can = useCan();
  const qc = useQueryClient();
  const runner = useSessionRunner();
  const [period, setPeriod] = useAccountPref<Period>('practice.history.period', 'year');
  const [anchor, setAnchor] = useState(() => new Date());
  const [openId, setOpenId] = useState<number | null>(null);
  const [starting, setStarting] = useState<number | null>(null);
  const today = useMemo(() => new Date(), []);

  const { first, last } = periodRange(period, anchor);
  const stats = useStats(toDay(first), toDay(last), toDay(today));
  const sessions = useSessions(toDay(first), toDay(last));
  const days = useMemo(() => new Map<string, DayTotal>((stats.data?.days ?? []).map((d) => [d.day, d])), [stats.data]);
  const list = sessions.data?.pages.flatMap((page) => page.results) ?? [];

  if (!can('practice:use')) return <EmptyState title="Drawing practice isn't available">Your account can't use drawing practice. Ask an administrator.</EmptyState>;

  /** Plays a past session again: its images in the same order, flipped the same way. */
  const again = async (id: number) => {
    if (starting !== null) return;
    unlockAudio();
    setStarting(id);
    try {
      const session = await qc.fetchQuery({ queryKey: practiceKeys.session(id), queryFn: () => getPracticeSession(id) });
      const images = await loadItemImages(session.poses.flatMap((x) => (x.itemId === null ? [] : [x.itemId])));
      const run = runFromSession(session, images);
      if (!run) return void toast('None of this session’s items are left in the library.', 'error');
      setOpenId(null);
      runner.start(run);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setStarting(null);
    }
  };

  const remove = async (id: number) => {
    if (!window.confirm('Delete this session and its drawings from your history? Its time no longer counts in the totals.')) return;
    try {
      await deleteSession(id);
      setOpenId(null);
      void qc.invalidateQueries({ queryKey: practiceKeys.history });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  const data = stats.data;
  const nothingYet = data !== undefined && data.longestStreak === 0 && data.sessions === 0;
  const tiles: [string, string][] = data
    ? [
        [data.poses.toLocaleString('en-US'), 'poses drawn'],
        [formatTotal(data.seconds), 'drawing time'],
        [data.sessions.toLocaleString('en-US'), data.sessions === 1 ? 'session' : 'sessions'],
        [daysText(data.currentStreak), 'current streak'],
        [daysText(data.longestStreak), 'longest streak'],
      ]
    : [];

  return (
    <Page width="column" as="div">
      <PageHeader title="Practice" tabs={<PracticeTabs />} />
      <div className={s.body}>
        <div className={s.controls}>
          <Segmented label="Period" options={PERIODS} value={period} onChange={(v) => setPeriod(v)} />
          <div className={s.nav}>
            <IconButton label={`Previous ${period}`} onClick={() => setAnchor(shiftPeriod(period, anchor, -1))}>
              <ChevronLeft size={16} aria-hidden />
            </IconButton>
            <span className={s.navLabel}>{periodLabel(period, anchor)}</span>
            <IconButton label={`Next ${period}`} disabled={isCurrent(period, anchor, today)} onClick={() => setAnchor(shiftPeriod(period, anchor, 1))}>
              <ChevronRight size={16} aria-hidden />
            </IconButton>
          </div>
        </div>

        {stats.error ? (
          <ErrorBox error={stats.error} />
        ) : (
          <>
            <div className={s.stats}>
              {tiles.map(([value, label]) => (
                <div key={label} className={s.stat}>
                  <b>{value}</b>
                  <span>{label}</span>
                </div>
              ))}
            </div>
            <Heatmap period={period} anchor={anchor} days={days} today={today} />
          </>
        )}

        <section>
          <h2 className={s.heading}>Sessions</h2>
          {sessions.error ? (
            <ErrorBox error={sessions.error} />
          ) : sessions.isPending ? (
            <Spinner />
          ) : list.length === 0 ? (
            <p className={s.empty}>{nothingYet ? 'Your first session will show up here.' : 'No sessions in this period.'}</p>
          ) : (
            <>
              <ul className={s.list}>
                {list.map((x) => (
                  <SessionRow key={x.id} session={x} today={today} starting={starting === x.id} onOpen={() => setOpenId(x.id)} onAgain={() => void again(x.id)} />
                ))}
              </ul>
              {sessions.hasNextPage && (
                <Button className={s.more} onClick={() => void sessions.fetchNextPage()} disabled={sessions.isFetchingNextPage}>
                  Show more
                </Button>
              )}
            </>
          )}
        </section>
      </div>

      {openId !== null && !runner.run && <SessionDetail id={openId} today={today} starting={starting === openId} onClose={() => setOpenId(null)} onAgain={() => void again(openId)} onDelete={() => void remove(openId)} />}
      {runner.run && <SessionScreen run={runner.run} onEnd={runner.end} onLeave={runner.leave} />}
      {runner.done && (
        <EndScreen run={runner.done.run} result={runner.done.result} sessionId={runner.done.sessionId} againLabel="Again" onDone={runner.closeDone} onAgain={() => runner.start({ ...runner.done!.run, startedAt: new Date().toISOString() })} />
      )}
    </Page>
  );
}

function SessionRow({ session, today, starting, onOpen, onAgain }: { session: PracticeSessionSummary; today: Date; starting: boolean; onOpen: () => void; onAgain: () => void }) {
  const drawings = drawingsText(session.drawingCount, session.pageCount);
  return (
    <li className={s.session}>
      <button type="button" className={s.open} onClick={onOpen} title="Show the poses">
        <span className={s.when}>{sessionTime(session.startedAt, session.utcOffset, today)}</span>
        <span className={s.what}>
          {session.title}
          {session.peeks > 0 && <span className={s.peeks}> · {peeksText(session.peeks)}</span>}
          {drawings && <span className={s.peeks}> · {drawings}</span>}
        </span>
        <span className={s.count}>{posesText(session.poseCount)}</span>
        <span className={s.time}>{formatTotal(session.drawnSeconds)}</span>
        <span className={s.minis}>
          {session.poses.map((pose) => (pose.thumbnailUrl ? <img key={pose.position} className={cx(s.mini, 'tile-edge')} src={thumbSrc(pose.thumbnailUrl)} alt="" loading="lazy" style={pose.flipped ? { transform: 'scaleX(-1)' } : undefined} /> : <i key={pose.position} className={s.miniGone} />))}
        </span>
      </button>
      <button type="button" className={p.link} onClick={onAgain} disabled={starting}>
        {starting ? <Loader2 size={14} className={p.spin} aria-label="Loading" /> : 'Practice again'}
      </button>
    </li>
  );
}

/** A past session's end screen again, with the way to draw it once more or delete it. */
function SessionDetail({ id, today, starting, onClose, onAgain, onDelete }: { id: number; today: Date; starting: boolean; onClose: () => void; onAgain: () => void; onDelete: () => void }) {
  const session = useQuery({ queryKey: practiceKeys.session(id), queryFn: () => getPracticeSession(id) });
  if (!session.data) {
    return (
      <SessionSummary heading="" sub="" tiles={[]} hint="">
        {session.error ? <ErrorBox error={session.error} /> : <Spinner />}
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      </SessionSummary>
    );
  }
  const x = session.data;
  const { byPose, pages } = splitDrawings(x.drawings);
  const gone = x.poses.filter((pose) => pose.itemId === null).length;
  return (
    <SessionSummary
      heading={`${posesText(x.poseCount)} in ${formatTotal(x.drawnSeconds)}`}
      sub={[sessionTime(x.startedAt, x.utcOffset, today), x.title, x.peeks > 0 ? peeksText(x.peeks) : null, gone ? `${gone} deleted` : null, drawingsText(byPose.size, pages.length)].filter(Boolean).join(' · ')}
      tiles={x.poses.map((pose) => ({ position: pose.position, itemId: pose.itemId, thumbnailUrl: pose.thumbnailUrl, flipped: pose.flipped, label: `Pose ${pose.position + 1}` }))}
      hint="Deleted items are skipped when you practice again."
      session={x}
    >
      <Button variant="ghost" onClick={onClose}>
        Close
      </Button>
      <Button variant="ghost" icon={<Trash2 size={14} aria-hidden />} onClick={onDelete}>
        Delete
      </Button>
      <Button variant="primary" icon={<Play size={14} fill="currentColor" aria-hidden />} onClick={onAgain} disabled={starting || gone === x.poseCount} autoFocus>
        Practice these again
      </Button>
    </SessionSummary>
  );
}
