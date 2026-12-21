import { useQuery, type QueryClient } from '@tanstack/react-query';
import { del, get, post } from '@/api/client';
import type { AutotagStatus, Job, JobKind, JobStatus, Paged, ItemAutotagStatus } from '@/api/types';
import { invalidateLibrary } from '@/features/items/bulk';

export type Step = 'tagger' | 'saucenao';

export const autotagKey = ['autotag'] as const;

/** Server times are UTC without a zone; read them as UTC. */
export const parseTime = (iso: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');

export function useAutotagStatus(enabled = true, poll = 5000) {
  return useQuery({
    queryKey: [...autotagKey, 'status'],
    queryFn: () => get<AutotagStatus>('/autotag'),
    enabled,
    refetchInterval: poll,
    staleTime: 2000,
  });
}

/** The jobs the Auto-tagging page is about. */
export const AUTOTAG_KINDS: JobKind[] = ['autotag', 'saucenao'];

export function useJobs(statuses: JobStatus[], offset: number, limit = 50, kinds: JobKind[] = AUTOTAG_KINDS) {
  return useQuery({
    queryKey: [...autotagKey, 'jobs', kinds.join(','), statuses.join(','), offset],
    queryFn: () => get<Paged<Job>>('/jobs', { query: { status: statuses.join(','), kind: kinds.join(','), offset, limit } }),
    refetchInterval: 5000,
    placeholderData: (prev) => prev,
  });
}

export function useItemAutotag(id: number, enabled: boolean) {
  return useQuery({
    queryKey: [...autotagKey, 'item', id],
    queryFn: () => get<ItemAutotagStatus>(`/item/${id}/autotag`),
    enabled,
    refetchInterval: enabled ? 3000 : false,
  });
}

export const autotag = {
  item: (id: number, steps?: Step[]) => post<ItemAutotagStatus>(`/item/${id}/autotag`, { body: steps ? { steps } : {} }),
  items: (ids: number[], steps?: Step[]) =>
    post<{ items: number; jobs: number }>('/items/autotag', { body: steps ? { ids, steps } : { ids } }),
  retry: (id: number) => post<Job>(`/job/${id}/retry`),
  cancel: (id: number) => del<Job>(`/job/${id}`),
  retryFailed: (kinds: JobKind[] = AUTOTAG_KINDS) => post<{ retried: number }>('/jobs/retry-failed', { query: { kind: kinds.join(',') } }),
};

export function invalidateAutotag(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: autotagKey });
  invalidateLibrary(qc);
}

/** "in 3 h 28 min", "in 40 s", from now to a server time. */
export function untilText(iso: string | null, now = Date.now()) {
  if (!iso) return '';
  const secs = Math.max(0, Math.round((parseTime(iso).getTime() - now) / 1000));
  if (secs < 60) return `in ${secs} sec`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `in ${mins} min`;
  return `in ${Math.floor(mins / 60)} hr ${mins % 60} min`;
}

export const clockText = (iso: string) => parseTime(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
