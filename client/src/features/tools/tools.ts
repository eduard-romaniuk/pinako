import type { AutotagStatus, ImportFolderStatus } from '@/api/types';

export type ToolId = 'autotag' | 'import' | 'duplicates';

export interface Tool {
  id: ToolId;
  label: string;
  /** Jobs waiting (muted) or failed imports (red). */
  count?: number;
  danger?: boolean;
}

export const toolPath = (id: ToolId) => `/tools/${id}`;

/** Jobs queued or running for the tagger and SauceNAO. */
export function waitingJobs(st: AutotagStatus | undefined): number | undefined {
  if (!st) return undefined;
  return (['autotag', 'saucenao'] as const).reduce((n, k) => n + (st.counts[k]?.queued ?? 0) + (st.counts[k]?.running ?? 0), 0);
}

/** The import folder shows up once it's set up, or while it has failed files to show. */
export const importShown = (st: ImportFolderStatus | undefined) => !!st && (st.error !== 'disabled' || st.counts.failed > 0);

/** The tools this user can open, in list order. */
export function visibleTools(opts: {
  canJobs: boolean;
  canDuplicates: boolean;
  autotag?: AutotagStatus;
  importFolder?: ImportFolderStatus;
}): Tool[] {
  const list: Tool[] = [];
  if (opts.canJobs) list.push({ id: 'autotag', label: 'Auto-tagging', count: waitingJobs(opts.autotag) });
  if (opts.canJobs && importShown(opts.importFolder)) list.push({ id: 'import', label: 'Import folder', count: opts.importFolder!.counts.failed, danger: true });
  if (opts.canDuplicates) list.push({ id: 'duplicates', label: 'Duplicates' });
  return list;
}
