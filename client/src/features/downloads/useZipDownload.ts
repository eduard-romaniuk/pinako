import { useState } from 'react';
import { formatBytes } from '@/lib/format';
import { CONFIRM_BYTES, prepareZip, startZipDownload, type ZipSource } from './zip';

/**
 * Prepare a zip and start downloading it, asking first when it is large.
 * `busy` is true while the server lists the items.
 */
export function useZipDownload() {
  const [busy, setBusy] = useState(false);
  const download = async (source: ZipSource) => {
    setBusy(true);
    try {
      const zip = await prepareZip(source);
      const what = `${zip.count.toLocaleString('en-US')} item${zip.count === 1 ? '' : 's'} (${formatBytes(zip.size)})`;
      if (zip.size > CONFIRM_BYTES && !window.confirm(`Download ${what} as ${zip.name}?`)) return;
      startZipDownload(zip);
    } catch (e) {
      window.alert(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return { download, busy };
}
