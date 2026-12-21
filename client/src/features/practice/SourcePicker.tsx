import { ChevronLeft, LayoutGrid, Search } from 'lucide-react';
import { useState } from 'react';
import { Button, Switch, TextField } from '@/components/ui';
import { FolderPicker } from '@/features/folders/FolderPicker';
import { useFolders } from '@/api/queries';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import type { Source } from './source';
import s from './Practice.module.css';

/** The "Change" panel: all items, a folder, or a search. */
export function SourcePicker({ source, onPick }: { source: Source; onPick: (source: Source) => void }) {
  const [view, setView] = useState<'menu' | 'folder' | 'search'>('menu');
  const [subfolders, setSubfolders] = useState(source.kind === 'folder' ? source.subfolders : true);
  const [query, setQuery] = useState(source.kind === 'search' ? source.query : '');
  const smart = (useFolders().data ?? []).filter((f) => f.kind === 'smart');

  if (view === 'folder')
    return (
      <div className={s.sourcePanel}>
        <button type="button" className={s.backLink} onClick={() => setView('menu')}>
          <ChevronLeft size={14} aria-hidden /> Back
        </button>
        <label className={s.switchRow}>
          <Switch checked={subfolders} onChange={setSubfolders} /> Include subfolders
        </label>
        <FolderPicker onPick={(f) => onPick({ kind: 'folder', id: f.id, subfolders })} />
      </div>
    );
  if (view === 'search')
    return (
      <form
        className={s.sourcePanel}
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) onPick({ kind: 'search', query: query.trim() });
        }}
      >
        <button type="button" className={s.backLink} onClick={() => setView('menu')}>
          <ChevronLeft size={14} aria-hidden /> Back
        </button>
        <TextField label="Search" showLabel icon={<Search size={14} aria-hidden />} placeholder="e.g. tag:pose width:1000.." value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        <p className={s.hint}>Uses search syntax: tags, <code>-tag</code> to exclude, and filters like <code>ext:png</code>.</p>
        <Button type="submit" variant="primary" disabled={!query.trim()}>
          Use this search
        </Button>
      </form>
    );
  return (
    <div className={s.sourceMenu} role="menu" aria-label="Images from">
      <button type="button" role="menuitem" className={s.sourceOption} onClick={() => onPick({ kind: 'all' })}>
        <LayoutGrid size={15} aria-hidden /> All items
      </button>
      <button type="button" role="menuitem" className={s.sourceOption} onClick={() => setView('folder')}>
        <FolderGlyph folder={{ kind: 'folder' }} /> A folder…
      </button>
      {smart.map((f) => (
        <button key={f.id} type="button" role="menuitem" className={s.sourceOption} onClick={() => onPick({ kind: 'folder', id: f.id, subfolders: false })}>
          <FolderGlyph folder={f} /> {f.name}
        </button>
      ))}
      <button type="button" role="menuitem" className={s.sourceOption} onClick={() => setView('search')}>
        <Search size={15} aria-hidden /> A search…
      </button>
    </div>
  );
}
