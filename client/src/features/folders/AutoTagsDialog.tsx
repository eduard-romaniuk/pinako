import { useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { put } from '@/api/client';
import { useFolders } from '@/api/queries';
import type { Folder, TagType } from '@/api/types';
import { Button, ErrorBox, IconButton } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { invalidateLibrary } from '@/features/items/bulk';
import { TagInput } from '@/features/tags/TagInput';
import { TYPE_COLOR } from '@/features/tags/tagMeta';
import { folderPath } from '@/shell/folderTree';
import { addedNames, closeAutoTags, ownAutoTagNames, savedText, saveNote, useAutoTagsFolderId } from './autoTags';
import { Modal, ModalTitle } from '@/components/ui/Modal';
import s from './AutoTagsDialog.module.css';

/** The folder menu's "Auto-tags…" dialog. Rendered once by the app shell. */
export function AutoTagsDialog() {
  const id = useAutoTagsFolderId();
  const folders = useFolders().data;
  const folder = id === null ? undefined : folders?.find((f) => f.id === id);
  if (!folder || !folders) return null;
  return <Dialog key={folder.id} folder={folder} folders={folders} />;
}

function Dialog({ folder, folders }: { folder: Folder; folders: Folder[] }) {
  const qc = useQueryClient();
  const initial = useMemo(() => ownAutoTagNames(folder), [folder]);
  const [names, setNames] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const path = useMemo(() => folderPath(folder, new Map(folders.map((f) => [f.id, f]))), [folder, folders]);
  const types = useMemo(() => new Map<string, TagType>(folder.autoTags.map((t) => [t.names[0]!, t.type])), [folder]);
  const added = addedNames(initial, names);
  const changed = added.length > 0 || addedNames(names, initial).length > 0;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await put<{ taggedItems: number }>(`/folder/${folder.id}`, { body: { version: folder.version, autoTags: names } });
      toast(savedText(res.taggedItems));
      invalidateLibrary(qc);
      closeAutoTags();
    } catch (e) {
      setError(e);
      setSaving(false);
    }
  };

  return (
    <Modal labelledBy="auto-tags-title" width={460} locked={saving} onClose={closeAutoTags}>
      <div className={s.head}>
        <div>
          <ModalTitle id="auto-tags-title">Auto-tags</ModalTitle>
          <div className={s.path}>
            {path.map((name, i) => (
              <span key={i}>{name} / </span>
            ))}
            <span className={s.pathLast}>{folder.name}</span>
          </div>
        </div>
        <IconButton label="Close" bare onClick={closeAutoTags} disabled={saving}>
          <X size={16} aria-hidden />
        </IconButton>
      </div>

      <div className={s.section}>
        <label htmlFor="auto-tags-input" className={s.label}>
          Tags given to items filed in this folder or its subfolders
        </label>
        <TagInput value={names} onChange={setNames} label="Auto-tags" inputId="auto-tags-input" placeholder="Add a tag…" types={types} autoFocus />
      </div>

      {folder.inheritedAutoTags.length > 0 && (
        <div className={s.section}>
          <div className={s.label}>From parent folders</div>
          <ul className={s.inherited}>
            {folder.inheritedAutoTags.map(({ tag, folder: from }) => (
              <li key={tag.names[0]} className={s.inheritedRow}>
                <span className={s.chip} style={{ color: TYPE_COLOR[tag.type] }}>
                  {tag.names[0]}
                </span>
                <span className={s.from}>from {from.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className={s.note}>{saveNote(folder.treeItemCount ?? 0, added.length)}</p>
      {!!error && <ErrorBox error={error} />}

      <div className={s.actions}>
        <Button onClick={closeAutoTags} disabled={saving}>
          Cancel
        </Button>
        <Button variant="primary" onClick={save} disabled={saving || !changed}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </Modal>
  );
}
