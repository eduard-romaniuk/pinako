import { useQuery } from '@tanstack/react-query';
import { get, post } from '@/api/client';
import { useCan } from '@/api/queries';

export const RELEASES_PAGE = 'https://github.com/eduard-romaniuk/pinako/releases';
export const UPDATE_GUIDE = 'https://github.com/eduard-romaniuk/pinako/blob/master/doc/INSTALL.md#updating';
export const UPDATE_COMMANDS = ['git pull', 'docker compose pull', 'docker compose up -d'];

export interface Release {
  version: string;
  time: string;
  changes: string[];
  upgradeNotes: string[];
}

export interface UpdateStatus {
  enabled: boolean;
  /** null for a development build */
  version: string | null;
  releaseTime: string | null;
  latest: string | null;
  /** Releases newer than this version, newest first. */
  missing: Release[];
  checkedAt: string | null;
  triedAt: string | null;
  error: string | null;
}

export const updatesKey = ['updates'] as const;

/** The server looks once a day, so asking it every hour is plenty. */
export function useUpdates() {
  const allowed = useCan()('updates:view');
  return useQuery({
    queryKey: updatesKey,
    queryFn: () => get<UpdateStatus>('/updates'),
    enabled: allowed,
    staleTime: 5 * 60_000,
    refetchInterval: 60 * 60_000,
  });
}

/** Whether to show the "Update" mark; only ever true for those who can see updates. */
export const useUpdateAvailable = () => (useUpdates().data?.missing.length ?? 0) > 0;

export const checkForUpdates = () => post<UpdateStatus>('/updates/check');

/** "Pinako 1.2.0", or that this isn't a released version. */
export const versionTitle = (version: string | null | undefined) => (version ? `Pinako ${version}` : 'Development build');

export type Badge = { kind: 'ok' | 'update'; text: string } | null;

/** The pill next to the version. Nothing when there is no answer to go by. */
export function badge(st: UpdateStatus): Badge {
  if (!st.enabled || !st.version || !st.latest) return null;
  if (st.missing[0]) return { kind: 'update', text: `${st.missing[0].version} is available` };
  return { kind: 'ok', text: 'Up to date' };
}
