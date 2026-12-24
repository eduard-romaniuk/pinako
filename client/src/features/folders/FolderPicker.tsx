import { Check, CornerLeftUp, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useFolders } from '@/api/queries';
import type { Folder } from '@/api/types';
import { cx, Highlight, TextField } from '@/components/ui';
import { isTouch } from '@/lib/device';
import { fuzzyFilter } from '@/lib/fuzzy';
import { buildTree, folderPath, visibleNodes } from '@/shell/folderTree';
import s from './FolderPicker.module.css';
import { FolderGlyph } from './FolderGlyph';

// one empty list for every render, so memos that depend on it hold
const NO_FOLDERS: never[] = [];

/**
 * Searchable list of regular folders, indented by depth. `exclude` hides
 * folders; `disabled` keeps them in place but greyed out and not pickable;
 * `onTopLevel` adds a "Top level" row first.
 */
export function FolderPicker({
  onPick,
  checked,
  exclude,
  disabled,
  onTopLevel,
}: {
  onPick: (folder: Folder) => void;
  checked?: ReadonlySet<number>;
  exclude?: ReadonlySet<number>;
  disabled?: ReadonlySet<number>;
  onTopLevel?: () => void;
}) {
  const folders = useFolders().data ?? NO_FOLDERS;
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const regular = folders.filter((f) => f.kind === 'folder');
    const all = visibleNodes(buildTree(regular), new Set()).filter((n) => !exclude?.has(n.folder.id));
    const needle = q.trim();
    if (!needle) return all.map((n) => ({ ...n, positions: undefined, path: undefined }));
    const byId = new Map(regular.map((f) => [f.id, f]));
    return fuzzyFilter(all, needle, (n) => n.folder.name).map(({ item, match }) => ({
      ...item,
      depth: 0,
      positions: match.positions,
      path: folderPath(item.folder, byId).join(' / '),
    }));
  }, [folders, q, exclude]);
  return (
    <div className={s.picker}>
      {/* On touch the keyboard would cover the list, so it waits for a tap. */}
      <TextField label="Find a folder" icon={<Search size={14} aria-hidden />} placeholder="Find a folder" value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!isTouch()} />
      <div className={s.list}>
        {onTopLevel && !q.trim() && (
          <button type="button" className={s.option} style={{ paddingLeft: 8 }} onClick={onTopLevel}>
            <CornerLeftUp size={14} aria-hidden color="var(--muted)" />
            <span className={s.label}>Top level</span>
          </button>
        )}
        {rows.map(({ folder, depth, positions, path }) => {
          const on = checked?.has(folder.id) ?? false;
          const off = disabled?.has(folder.id) ?? false;
          return (
            <button
              key={folder.id}
              type="button"
              className={cx(s.option, on && s.on, off && s.disabled)}
              style={{ paddingLeft: 8 + depth * 14 }}
              aria-pressed={checked ? on : undefined}
              disabled={off}
              title={off ? 'Already in the filter' : undefined}
              onClick={() => onPick(folder)}
            >
              <FolderGlyph folder={folder} size={14} />
              <span className={s.label}>
                <Highlight text={folder.name} positions={positions} />
              </span>
              {path && <span className={s.path}>{path}</span>}
              {on && <Check size={14} aria-hidden />}
            </button>
          );
        })}
        {rows.length === 0 && <span className={s.empty}>{q.trim() ? 'No folders match' : 'No folders'}</span>}
      </div>
    </div>
  );
}
