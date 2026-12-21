import { useQuery, type QueryClient } from '@tanstack/react-query';
import { get, post } from '@/api/client';
import type { ImportFolderStatus } from '@/api/types';
import { autotagKey } from '@/features/autotag/api';

export const importKey = [...autotagKey, 'import'] as const;

export function useImportStatus(enabled = true, poll = 5000) {
  return useQuery({
    queryKey: [...importKey, 'status'],
    queryFn: () => get<ImportFolderStatus>('/import-folder'),
    enabled,
    refetchInterval: poll,
    staleTime: 2000,
  });
}

export const importFolder = {
  scan: () => post<Record<string, never>>('/import-folder/scan'),
};

export function invalidateImports(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: autotagKey });
  qc.invalidateQueries({ queryKey: ['count'] });
}
