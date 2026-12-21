import { useQuery, type QueryClient } from '@tanstack/react-query';
import { del, get, post } from '@/api/client';
import { parseTime } from '@/features/autotag/api';
import { formatBytes } from '@/lib/format';

export type Slot = 'daily' | 'weekly' | 'monthly';
export type Step = 'database' | 'files' | 'config' | 'cleanup';

export interface BackupRun {
  start: string;
  end: string;
  manual: boolean;
  user: string | null;
  outcome: 'ok' | 'failed' | 'cancelled';
  error?: string;
  databaseSize?: number;
  filesCopied?: number;
  bytesCopied?: number;
}

export interface BackupStatus {
  enabled: boolean;
  next: string | null;
  retrying: boolean;
  running: {
    queued: boolean;
    step: Step | null;
    done: number;
    total: number;
    startTime: string | null;
    manual: boolean;
    user: string | null;
    cancelling: boolean;
  } | null;
  lastRun: BackupRun | null;
  lastSuccess: string | null;
  failingSince: string | null;
  folder: {
    hostPath: string;
    defaultPath?: boolean;
    reachable: boolean | null;
    free?: number | null;
    used?: number | null;
    sameDisk?: boolean;
    checkedAt?: string;
  };
  copies: { name: string; time: string; size: number; slots: Slot[] }[];
  workerOnline: boolean;
}

/** backup.schedule */
export interface Schedule {
  every: 'day' | 'week';
  weekday: number;
  time: string;
  time_zone: string;
}

/** backup.keep */
export interface Keep {
  daily: number;
  weekly: number;
  monthly: number;
}

export const backupsKey = ['backups'] as const;

/** Polls fast while a backup waits or runs, slowly otherwise. */
export function useBackups() {
  return useQuery({
    queryKey: backupsKey,
    queryFn: () => get<BackupStatus>('/backups'),
    refetchInterval: (q) => (q.state.data?.running ? 2000 : 30000),
  });
}

export const backups = {
  now: () => post<BackupStatus>('/backups'),
  cancel: () => del<BackupStatus>('/backups/running'),
};

export function invalidateBackups(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: backupsKey });
  qc.invalidateQueries({ queryKey: ['maintenance'] });
}

export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const n = (x: number) => x.toLocaleString('en-US');

/** "Today, 03:00", "Yesterday, 03:00", "19 Dec, 03:00", "Tomorrow, 03:00". */
export function whenText(iso: string, now = new Date()): string {
  const t = parseTime(iso);
  const clock = t.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toDateString();
  const d = t.toDateString();
  if (d === day(0)) return `Today, ${clock}`;
  if (d === day(-1)) return `Yesterday, ${clock}`;
  if (d === day(1)) return `Tomorrow, ${clock}`;
  const sameYear = t.getFullYear() === now.getFullYear();
  return `${t.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })}, ${clock}`;
}

/** "took 4 min · database 182 MB · 214 new images (1.9 GB) copied". */
export function runSummary(run: BackupRun): string {
  const secs = Math.max(0, (parseTime(run.end).getTime() - parseTime(run.start).getTime()) / 1000);
  const took = secs < 60 ? 'took less than a minute' : `took ${durationShort(secs)}`;
  if (run.outcome === 'cancelled') return `cancelled${run.user ? ` by ${run.user}` : ''}`;
  if (run.outcome === 'failed') return '';
  const parts = [took];
  if (run.databaseSize != null) parts.push(`database ${formatBytes(run.databaseSize)}`);
  if (run.filesCopied != null) {
    parts.push(run.filesCopied ? `${n(run.filesCopied)} new image file${run.filesCopied === 1 ? '' : 's'} (${formatBytes(run.bytesCopied ?? 0)}) copied` : 'no new image files');
  }
  return parts.join(' · ');
}

function durationShort(secs: number): string {
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min`;
  const rest = mins % 60;
  return `${Math.floor(mins / 60)} hr${rest ? ` ${rest} min` : ''}`;
}

/** What a running backup is doing. */
export function stepText(r: NonNullable<BackupStatus['running']>): string {
  if (r.queued) return 'Waiting for the worker…';
  if (r.cancelling) return 'Cancelling…';
  switch (r.step) {
    case 'files':
      return r.total ? `Copying images: ${n(r.done)} of ${n(r.total)}` : 'Looking for new images…';
    case 'config':
      return 'Copying the config files…';
    case 'cleanup':
      return 'Deleting old copies…';
    default:
      return 'Exporting the database…';
  }
}

/** "daily · weekly" for a copy's badge; the newest copy no slot keeps reads "newest". */
export const slotsText = (slots: Slot[]) => (slots.length ? slots.join(' · ') : 'newest');

/** The "Back up" pill: OK, Failing, or nothing yet. */
export function health(st: BackupStatus): 'ok' | 'failing' | 'none' {
  if (st.failingSince) return 'failing';
  return st.lastSuccess ? 'ok' : 'none';
}

/** A check the folder line warns about, or null. */
export function folderWarning(st: BackupStatus): string | null {
  const f = st.folder;
  if (f.reachable === false) return `The backup folder ${f.hostPath} can't be reached.`;
  if (f.defaultPath) return `Backups go to ${f.hostPath} next to Pinako, on the same disk as the library, so a broken disk loses both. Set MOUNT_BACKUP in .env to a folder on another disk.`;
  if (f.sameDisk) return `The backup folder ${f.hostPath} is on the same disk as the library, so a broken disk loses both. Set MOUNT_BACKUP in .env to a folder on another disk.`;
  return null;
}

export const RESTORE_GUIDE = 'https://github.com/eduard-romaniuk/pinako/blob/master/doc/INSTALL.md#restoring-from-an-automatic-backup';
