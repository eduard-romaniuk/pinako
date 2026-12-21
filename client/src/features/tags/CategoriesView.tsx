import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { useCan } from '@/api/queries';
import type { TagCategory } from '@/api/types';
import { Button, ErrorBox, IconButton, Spinner, TextField } from '@/components/ui';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { useCategoryActions } from './api';
import s from './TagsPage.module.css';

/** Custom categories for General tags: rename, reorder, default, delete. */
export function CategoriesView() {
  const cats = useTagCategories();
  const can = useCan();
  const actions = useCategoryActions();
  const [error, setError] = useState<unknown>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [newName, setNewName] = useState('');

  const run = (fn: () => Promise<unknown>) => {
    setError(null);
    return fn().catch(setError);
  };

  if (cats.isPending) return <Spinner />;
  if (cats.isError) return <ErrorBox error={cats.error} />;
  const list = [...cats.data].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  // Swap with the neighbour by giving every category a clean order first.
  const move = (c: TagCategory, dir: -1 | 1) =>
    run(async () => {
      const i = list.indexOf(c);
      const j = i + dir;
      if (j < 0 || j >= list.length) return;
      const next = [...list];
      [next[i], next[j]] = [next[j]!, next[i]!];
      for (const [k, cat] of next.entries()) if (cat.order !== k) await actions.update(cat, { order: k });
    });

  return (
    <div className={s.cats}>
      <p className={s.hint}>
        Sort your General tags into groups, such as Pose or Lighting. Each group gets its own heading on the item page and in Filters.
      </p>
      <ul className={s.catList}>
        {list.map((c, i) => (
          <li key={c.name} className={s.catRow}>
            {can('tag_categories:edit:order') && (
              <span className={s.catOrder}>
                <IconButton label={`Move ${c.name} up`} bare size="sm" disabled={i === 0} onClick={() => move(c, -1)}>
                  <ArrowUp size={13} aria-hidden />
                </IconButton>
                <IconButton label={`Move ${c.name} down`} bare size="sm" disabled={i === list.length - 1} onClick={() => move(c, 1)}>
                  <ArrowDown size={13} aria-hidden />
                </IconButton>
              </span>
            )}
            {renaming === c.name ? (
              <form
                className={s.catRename}
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => actions.update(c, { name: draft.trim() })).then(() => setRenaming(null));
                }}
              >
                <TextField label={`New name for ${c.name}`} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
                <Button size="sm" type="submit" variant="primary" disabled={!draft.trim()}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setRenaming(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <span className={s.catName}>{c.name}</span>
            )}
            <span className={s.hint}>{c.usages.toLocaleString()} {c.usages === 1 ? "tag" : "tags"}</span>
            {c.default ? (
              <span className={s.badge}>default for new tags</span>
            ) : (
              can('tag_categories:set_default') && (
                <Button size="sm" variant="ghost" onClick={() => run(() => actions.setDefault(c))}>
                  Make default
                </Button>
              )
            )}
            <span className={s.spacer} />
            {can('tag_categories:edit:name') && renaming !== c.name && (
              <Button
                size="sm"
                onClick={() => {
                  setRenaming(c.name);
                  setDraft(c.name);
                }}
              >
                Rename
              </Button>
            )}
            {can('tag_categories:delete') && !c.default && (
              <Button size="sm" variant="ghost" disabled={c.usages > 0} title={c.usages > 0 ? 'Move its tags to another category first' : undefined} onClick={() => run(() => actions.remove(c))}>
                Delete
              </Button>
            )}
          </li>
        ))}
      </ul>
      {can('tag_categories:create') && (
        <form
          className={s.catNew}
          onSubmit={(e) => {
            e.preventDefault();
            run(() => actions.create(newName.trim(), list.length)).then(() => setNewName(''));
          }}
        >
          <TextField label="New category" placeholder="New category, e.g. Clothing" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Button type="submit" disabled={!newName.trim()}>
            Add category
          </Button>
        </form>
      )}
      {error != null && <ErrorBox error={error} />}
    </div>
  );
}
