import { useCan } from '@/api/queries';
import { useAutotagStatus } from '@/features/autotag/api';
import { useImportStatus } from '@/features/import/api';
import { visibleTools } from './tools';

/** The tools this user can open, with their counts; polls the job status. */
export function useTools(poll = 15_000) {
  const can = useCan();
  const canJobs = can('jobs:list');
  const autotag = useAutotagStatus(canJobs, poll).data;
  const importFolder = useImportStatus(canJobs, poll).data;
  const tools = visibleTools({ canJobs, canDuplicates: can('items:duplicates:list'), autotag, importFolder });
  return { tools, autotag, importFolder, failedImports: importFolder?.counts.failed ?? 0 };
}
