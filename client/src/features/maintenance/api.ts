import { useQuery, type QueryClient } from '@tanstack/react-query';
import { del, get, post } from '@/api/client';
import type { JobKind, TaggerStatus } from '@/api/types';
import { autotagKey, parseTime } from '@/features/autotag/api';

export type Area = 'originals' | 'thumbnails' | 'previews' | 'practice' | 'other';

export interface Rebuild {
  total: number;
  done: number;
  failed: number;
  cancelled: number;
  waiting: number;
  running: boolean;
  missingOnly: boolean;
  startTime: string;
  user: string | null;
}

export interface Notice {
  kind: 'worker' | 'tagger' | 'import_folder' | 'backup';
  message: string;
  since: string | null;
}

export interface MaintenanceStatus {
  worker: { online: boolean; lastSeen: string | null; tagger: TaggerStatus | null; items: number; waiting: number };
  disk: {
    total: number | null;
    free: number | null;
    areas: Record<Area, number> | null;
    countedAt: string | null;
    counting: boolean;
    error: string | null;
    trash: { items: number; size: number };
  };
  thumbnails: Rebuild | null;
  notices: Notice[];
}

export const maintenanceKey = ['maintenance'] as const;

/** Polls fast while a rebuild or a recount runs, slowly otherwise. */
export function useMaintenance() {
  return useQuery({
    queryKey: maintenanceKey,
    queryFn: () => get<MaintenanceStatus>('/maintenance'),
    refetchInterval: (q) => (busy(q.state.data) ? 3000 : 30000),
  });
}

export const busy = (st: MaintenanceStatus | undefined) => !!st && (st.disk.counting || !!st.thumbnails?.running);

export const maintenance = {
  recount: () => post<MaintenanceStatus>('/maintenance/disk-usage'),
  rebuild: (missingOnly = false) => post<MaintenanceStatus>('/maintenance/thumbnails', { body: { missingOnly } }),
  cancelRebuild: () => del<MaintenanceStatus>('/maintenance/thumbnails'),
  retryAll: () => post<{ retried: number }>('/jobs/retry-failed'),
  clear: () => del<{ cleared: number }>('/jobs/failed'),
};

export function invalidateMaintenance(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: maintenanceKey });
  qc.invalidateQueries({ queryKey: autotagKey });
  qc.invalidateQueries({ queryKey: ['info'] });
}

export const AREAS: { id: Area; label: string }[] = [
  { id: 'originals', label: 'Originals' },
  { id: 'thumbnails', label: 'Thumbnails' },
  { id: 'previews', label: 'Art file previews' },
  { id: 'practice', label: 'Practice drawings' },
  { id: 'other', label: 'Other' },
];

export const KIND_LABEL: Record<JobKind, string> = {
  import: 'Import',
  autotag: 'Auto-tag',
  saucenao: 'SauceNAO',
  thumbnail: 'Thumbnail',
  colors: 'Colours',
  disk_usage: 'Disk count',
  backup: 'Backup',
};

/** Each area's share of the bar, in percent; tiny areas still show a sliver. */
export function areaShares(areas: Record<Area, number>): { id: Area; percent: number }[] {
  const total = AREAS.reduce((sum, a) => sum + areas[a.id], 0);
  if (!total) return [];
  return AREAS.filter((a) => areas[a.id] > 0).map((a) => ({ id: a.id, percent: Math.max(0.5, (areas[a.id] / total) * 100) }));
}

/** How many jobs of a rebuild are finished (done, failed or cancelled). */
export const finished = (r: Rebuild) => r.done + r.failed + r.cancelled;

/** "Rebuilding: 2,140 of 8,512" while it runs, the outcome when it stopped. */
export function rebuildText(r: Rebuild): string {
  const n = (x: number) => x.toLocaleString('en-US');
  if (r.running) return `Rebuilding: ${n(r.done + r.failed)} of ${n(r.total)}`;
  const parts = [`Rebuilt ${n(r.done)} thumbnail${r.done === 1 ? '' : 's'}`];
  if (r.failed) parts.push(`${n(r.failed)} failed (see errors below)`);
  if (r.cancelled) parts.push(`${n(r.cancelled)} cancelled`);
  return parts.join(' · ');
}

/** "about 9 min left", from the rate so far; null until there's a rate. */
export function timeLeft(r: Rebuild, now = Date.now()): string | null {
  const doneSoFar = r.done + r.failed;
  const elapsed = (now - parseTime(r.startTime).getTime()) / 1000;
  if (!r.running || doneSoFar < 1 || elapsed < 5) return null;
  const secs = (r.waiting * elapsed) / doneSoFar;
  return `about ${durationText(secs)} left`;
}

/** A rough length of time: "less than a minute", "9 min", "2 hr 5 min". */
export function durationText(secs: number): string {
  if (secs < 60) return 'less than a minute';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min`;
  const rest = mins % 60;
  return `${Math.floor(mins / 60)} hr${rest ? ` ${rest} min` : ''}`;
}

/** The confirm dialog's rough estimate: about a quarter second per item. */
export const estimateSeconds = (items: number) => items / 4;
