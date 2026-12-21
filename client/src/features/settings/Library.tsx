import { useState } from 'react';
import { get } from '@/api/client';
import { useCan, useFolders, useInfo } from '@/api/queries';
import { Select } from '@/components/ui';
import { uploads } from '@/features/upload/store';
import { formatBytes } from '@/lib/format';
import { usePrefUploadFolder } from '@/lib/prefs';
import { buildTree, visibleNodes } from '@/shell/folderTree';
import { Row, ServerRow, SettingText } from './parts';
import s from './SettingsPage.module.css';

export function Library() {
  const info = useInfo().data;
  const can = useCan();
  const folders = useFolders().data ?? [];
  const [folder, setFolder] = usePrefUploadFolder();
  const regular = visibleNodes(buildTree(folders.filter((f) => f.kind === 'folder')), new Set());
  return (
    <>
      <Row title="Library">
        <span className={s.value}>
          {info?.itemCount.toLocaleString()} items · {info?.diskUsage == null ? 'disk space not counted yet' : formatBytes(info.diskUsage)}
        </span>
      </Row>
      {can('server_settings:edit') ? (
        <TrashDays />
      ) : (
        <Row title="Keep items in Trash for" hint="Set by an administrator.">
          <span className={s.value}>{info?.config.trashDays ?? 30} days</span>
        </Row>
      )}
      <Row title="Uploads go to" htmlFor="pref-upload">
        <Select
          id="pref-upload"
          value={folder ?? ''}
          onChange={(e) => {
            const v = e.target.value ? Number(e.target.value) : null;
            setFolder(v);
            uploads.setOptions({ folderId: v });
          }}
        >
          <option value="">Inbox</option>
          {regular.map(({ folder: f, depth }) => (
            <option key={f.id} value={f.id}>
              {'  '.repeat(depth)}
              {f.name}
            </option>
          ))}
        </Select>
      </Row>
    </>
  );
}

/** trash_days for admins: its own Save, with a warning when a shorter period deletes items. */
function TrashDays() {
  return (
    <ServerRow<number> k="trash_days" title="Keep items in Trash for" htmlFor="srv-trash" format={(v) => `${v} days`}>
      {({ value, save, error }) => <TrashDaysField value={value ?? 30} onSave={save} error={error} />}
    </ServerRow>
  );
}

/**
 * Saves on Enter or when the field loses focus, like other settings. A shorter
 * period that would delete items asks first.
 */
function TrashDaysField({ value, onSave, error }: { value: number; onSave: (v: number) => Promise<boolean>; error: string | null }) {
  const [bad, setBad] = useState(false);
  const save = async (text: string) => {
    const days = Number(text.trim());
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setBad(true);
      return false;
    }
    setBad(false);
    if (days < value) {
      const { count } = await get<{ count: number }>('/server-settings/trash-preview', { query: { days } });
      const ok =
        count === 0 ||
        window.confirm(`${count} item${count === 1 ? ' in the Trash is' : 's in the Trash are'} older than ${days} days. They will be deleted for good a few minutes after saving. Save anyway?`);
      // Declined: put the old value back.
      if (!ok) return true;
    }
    return onSave(days);
  };
  return (
    <span className={s.trashField}>
      <span className={s.parts}>
        <SettingText id="srv-trash" label="Days" type="number" value={String(value)} invalid={bad || !!error} width={90} onSave={save} />
        days
      </span>
      {bad && <span className={s.fieldError}>Use 1 to 365 days.</span>}
    </span>
  );
}
