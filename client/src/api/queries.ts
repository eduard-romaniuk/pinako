import { useQuery } from '@tanstack/react-query';
import { openFiles } from './auth';
import { get, seg } from './client';
import { useSession } from './session';
import type { Folder, Info, PublicInfo, Rank, Unpaged, User } from './types';

export const qk = {
  /** Differs between signed in and signed out. */
  info: (name: string | undefined) => ['info', name] as const,
  files: (token: string | undefined) => ['file-access', token] as const,
  me: (name: string | undefined) => ['user', name] as const,
  folders: ['folders'] as const,
  count: (query: string) => ['count', query] as const,
};

export function useInfo() {
  const session = useSession();
  return useQuery({ queryKey: qk.info(session?.user), queryFn: () => get<Info>('/info'), enabled: !!session, staleTime: 5 * 60_000 });
}

/** What the sign-in page may know. Never from the cache: registration closes with the first account. */
export function usePublicInfo() {
  return useQuery({ queryKey: qk.info(undefined), queryFn: () => get<PublicInfo>('/info', { auth: null }), staleTime: 0, gcTime: 0 });
}

/** Images load once this succeeded. Runs once per page load, which also renews the cookie. */
export function useFileAccess() {
  const session = useSession();
  return useQuery({ queryKey: qk.files(session?.token), queryFn: openFiles, enabled: !!session, staleTime: Infinity, gcTime: Infinity });
}

export function useMe() {
  const session = useSession();
  return useQuery({
    queryKey: qk.me(session?.user),
    queryFn: () => get<User>(`/user/${seg(session!.user)}`),
    enabled: !!session,
    staleTime: 5 * 60_000,
  });
}

export function useFolders() {
  return useQuery({ queryKey: qk.folders, queryFn: () => get<Unpaged<Folder>>('/folders').then((r) => r.results) });
}

/** Number of items matching a query (asks for one item and reads `total`). */
export function useItemCount(query: string) {
  return useQuery({
    queryKey: qk.count(query),
    queryFn: () =>
      get<{ total: number }>('/items/', { query: { query, limit: 1, fields: 'id' } }).then((r) => r.total),
    staleTime: 30_000,
  });
}

const RANKS: Rank[] = ['stats', 'restricted', 'regular', 'power', 'moderator', 'administrator'];

/** Same key conversion as the server's snake_case_to_lower_camel_case. */
export const camelKey = (key: string) => {
  const [first = '', ...rest] = key.split('_');
  return first.toLowerCase() + rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join('');
};

export function hasPrivilege(info: Info | undefined, rank: Rank | undefined, privilege: string): boolean {
  const need = info?.config.privileges[camelKey(privilege)];
  if (!need || !rank) return false;
  return RANKS.indexOf(rank) >= RANKS.indexOf(need);
}

/** `can('items:create')` for the signed-in user. */
export function useCan() {
  const info = useInfo().data;
  const me = useMe().data;
  return (privilege: string) => hasPrivilege(info, me?.rank, privilege);
}
