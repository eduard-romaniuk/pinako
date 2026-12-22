import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, get, patch } from '@/api/client';

/** One server setting admins can change in the app (GET /server-settings). */
export interface ServerSetting<T = unknown> {
  value: T;
  configValue: T;
  changed: boolean;
  updatedBy: string | null;
  updateTime: string | null;
}

/** A secret, which the server never sends back. */
export interface SecretValue {
  set: boolean;
}

export type ServerSettings = Record<string, ServerSetting>;

export const SERVER_SETTINGS_KEY = ['serverSettings'] as const;

export function useServerSettings(enabled = true) {
  return useQuery({
    queryKey: SERVER_SETTINGS_KEY,
    queryFn: () => get<{ settings: ServerSettings }>('/server-settings').then((r) => r.settings),
    enabled,
  });
}

/** Saves `{key: value}`; `null` goes back to the config file's value. */
export function useSaveServerSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: Record<string, unknown>) => patch<{ settings: ServerSettings }>('/server-settings', { body: values }).then((r) => r.settings),
    onSuccess: (settings) => {
      qc.setQueryData(SERVER_SETTINGS_KEY, settings);
      // the site name, trash days and the like come from /info
      void qc.invalidateQueries({ queryKey: ['info'] });
      void qc.invalidateQueries({ queryKey: ['updates'] });
    },
  });
}

/** The message to show under a field, for an error from saving it. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return e instanceof Error ? e.message : String(e);
}

/** How a config file value reads in "Config file: …". */
export function describeValue(value: unknown, format?: (v: never) => string): string {
  if (format && value !== null && value !== undefined) return format(value as never);
  if (value === null || value === undefined || value === '') return 'none';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'none';
  if (typeof value === 'object') {
    if ('set' in (value as object)) return (value as SecretValue).set ? 'set' : 'not set';
    return JSON.stringify(value);
  }
  return String(value);
}

/** Tooltip on "Changed here". */
export function changedTooltip(s: Pick<ServerSetting, 'updatedBy' | 'updateTime'>): string {
  const when = s.updateTime ? new Date(s.updateTime).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  if (s.updatedBy && when) return `Changed by ${s.updatedBy} on ${when}`;
  if (s.updatedBy) return `Changed by ${s.updatedBy}`;
  if (when) return `Changed on ${when}`;
  return 'Changed in the app';
}
