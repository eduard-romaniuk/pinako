import { ArrowUp, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useCan } from '@/api/queries';
import type { Tag, TagCategory, TagType } from '@/api/types';
import { TAG_TYPES } from '@/api/types';
import { Button, ErrorBox, IconButton, Select, Spinner, TextField } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { tagToken } from '@/features/search/query';
import { useTag, useTagActions } from './api';
import { TagInput } from './TagInput';
import { draftNames, sameName } from './tagNames';
import { artistHref } from './tagHref';
import { TYPE_COLOR, TYPE_SINGULAR } from './tagMeta';
import s from './TagsPage.module.css';

interface Draft {
  name: string;
  aliases: string[];
  /** When renaming, keep the old name as an alias. */
  keepOld: boolean;
  type: TagType;
  category: string;
  implications: string[];
  suggestions: string[];
  description: string;
}

const fromTag = (t: Tag): Draft => ({
  name: t.names[0]!,
  aliases: t.names.slice(1),
  keepOld: false,
  type: t.type,
  category: t.category ?? '',
  implications: t.implications.map((x) => x.names[0]!),
  suggestions: t.suggestions.map((x) => x.names[0]!),
  description: t.description ?? '',
});

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Edit one tag, or create a new one when `name` is null. */
export function TagDetail({
  name,
  categories,
  onSaved,
  onClose,
}: {
  name: string | null;
  categories: TagCategory[];
  onSaved: (name: string) => void;
  onClose: () => void;
}) {
  const can = useCan();
  const tag = useTag(name);
  const actions = useTagActions();
  const defaultCat = categories.find((c) => c.default)?.name ?? '';
  const [draft, setDraft] = useState<Draft | null>(name ? null : { name: '', aliases: [], keepOld: false, type: 'general', category: defaultCat, implications: [], suggestions: [], description: '' });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [mergeInto, setMergeInto] = useState<string[]>([]);

  useEffect(() => {
    if (tag.data) setDraft(fromTag(tag.data));
  }, [tag.data]);

  if (name && tag.isPending) return <Spinner />;
  if (name && tag.isError) return <ErrorBox error={tag.error} />;
  if (!draft) return null;

  const t = tag.data;
  const isNew = !t;
  const edit = (k: string) => isNew || can(`tags:edit:${k}`);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft({ ...draft, [k]: v });

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (isNew) {
        const created = await actions.create({
          names: draftNames(draft, null),
          type: draft.type,
          ...(draft.type === 'general' && draft.category ? { category: draft.category } : {}),
          implications: draft.implications,
          suggestions: draft.suggestions,
        });
        onSaved(created.names[0]!);
        return;
      }
      const base = fromTag(t);
      const changes: Record<string, unknown> = {};
      const names = draftNames(draft, t.names[0]!);
      if (!same(names, t.names)) changes.names = names;
      if (draft.type !== base.type) changes.type = draft.type;
      if (draft.type === 'general' && draft.category && draft.category !== base.category) changes.category = draft.category;
      if (!same(draft.implications, base.implications)) changes.implications = draft.implications;
      if (!same(draft.suggestions, base.suggestions)) changes.suggestions = draft.suggestions;
      if (draft.description !== base.description) changes.description = draft.description || null;
      if (!Object.keys(changes).length) return;
      const updated = await actions.update(t, changes);
      if (updated.names[0] !== name) onSaved(updated.names[0]!);
    });

  const typed = draft.name.trim();
  const old = t?.names[0] ?? null;
  const rest = ({ name: _n, aliases: _a, keepOld: _k, ...other }: Draft) => other;
  const dirty = isNew ? !!typed : !same(draftNames(draft, old), t.names) || JSON.stringify(rest(draft)) !== JSON.stringify(rest(fromTag(t)));
  // After a rename the old name can stay as an alias, unless it is one already
  // or the new name is an alias (then the two swap).
  const offerKeep = old !== null && !!typed && !sameName(typed, old) && !draft.aliases.some((a) => sameName(a, typed) || sameName(a, old));
  const useAsName = (alias: string) =>
    setDraft({ ...draft, name: alias, aliases: draft.aliases.flatMap((a) => (a === alias ? (typed ? [typed] : []) : [a])) });
  const color = TYPE_COLOR[draft.type];

  return (
    <div className={s.detailInner}>
      <div className={s.detailHead}>
        <div>
          <div className={s.detailName} style={{ color }}>
            {isNew ? 'New tag' : t.names[0]}
          </div>
          {!isNew && (
            <span className={s.hint}>
              {t.usages.toLocaleString()} items · <Link to={`/?${new URLSearchParams({ q: tagToken(t.names[0]!) })}`}>View items</Link>
              {t.type === 'artist' && (
                <>
                  {' · '}
                  <Link to={artistHref(t.names[0]!)}>Artist page</Link>
                </>
              )}
            </span>
          )}
        </div>
        <IconButton label="Close" bare onClick={onClose}>
          <X size={15} aria-hidden />
        </IconButton>
      </div>

      <div className={s.field}>
        <span className="section-label">Name</span>
        <TextField
          label="Name"
          value={draft.name}
          disabled={!edit('names')}
          autoFocus={isNew}
          spellCheck={false}
          onChange={(e) => set('name', e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && dirty && typed && !busy) void save();
          }}
        />
        {offerKeep && (
          <label className={s.check}>
            <input type="checkbox" checked={draft.keepOld} onChange={(e) => set('keepOld', e.target.checked)} />
            Keep “{old}” as an alias
          </label>
        )}
      </div>

      <div className={s.field}>
        <span className="section-label">Aliases</span>
        <TagInput
          label="Aliases"
          value={draft.aliases}
          onChange={(v) => set('aliases', v)}
          autocomplete={false}
          readOnly={!edit('names')}
          placeholder="Add an alias"
          chipAction={{ label: (a) => `Use ${a} as the name`, icon: <ArrowUp size={12} aria-hidden />, onClick: useAsName }}
        />
        <span className={s.hint}>Typing an alias anywhere adds this tag.</span>
      </div>

      <div className={s.field}>
        <span className="section-label">Type</span>
        <div className={s.typePick} role="group" aria-label="Tag type">
          {TAG_TYPES.map((ty) => (
            <button
              key={ty}
              type="button"
              aria-pressed={draft.type === ty}
              disabled={!edit('type')}
              style={{ color: TYPE_COLOR[ty], borderColor: draft.type === ty ? TYPE_COLOR[ty] : undefined }}
              className={draft.type === ty ? s.typePickOn : undefined}
              onClick={() => set('type', ty)}
            >
              {TYPE_SINGULAR[ty]}
            </button>
          ))}
        </div>
      </div>

      {draft.type === 'general' && (
        <label className={s.field}>
          <span className="section-label">Category</span>
          <Select value={draft.category} disabled={!edit('category')} onChange={(e) => set('category', e.target.value)}>
            {categories.map((c) => (
              <option key={c.name} value={c.name}>
                {c.default ? `${c.name} (default)` : c.name}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className={s.field}>
        <span className="section-label">Implies</span>
        <TagInput label="Implies" value={draft.implications} onChange={(v) => set('implications', v)} placeholder="Add a tag" />
      </div>
      <div className={s.field}>
        <span className="section-label">Suggests</span>
        <TagInput label="Suggests" value={draft.suggestions} onChange={(v) => set('suggestions', v)} placeholder="Add a tag" />
      </div>
      {draft.type === 'artist' && (
        <label className={s.field}>
          <span className="section-label">About the artist</span>
          <textarea rows={4} value={draft.description} onChange={(e) => set('description', e.target.value)} placeholder="A short note about the artist (links go on the artist page)" />
        </label>
      )}

      {error != null && <ErrorBox error={error} />}

      <div className={s.detailActions}>
        {!isNew && can('tags:merge') && (
          <Popover
            trigger={({ toggle, open }) => (
              <Button size="sm" onClick={toggle} aria-expanded={open}>
                Merge into…
              </Button>
            )}
          >
            {(close) => (
              <div className={s.mergeBox}>
                <TagInput label="Merge into" value={mergeInto} onChange={(v) => setMergeInto(v.slice(-1))} placeholder="Tag to keep" autoFocus />
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!mergeInto.length || busy}
                  onClick={() =>
                    run(async () => {
                      const merged = await actions.merge(t, mergeInto[0]!);
                      close();
                      onSaved(merged.names[0]!);
                    })
                  }
                >
                  Merge
                </Button>
              </div>
            )}
          </Popover>
        )}
        {!isNew && can('tags:delete') && (
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete ${t.names[0]}? It is removed from ${t.usages} items.`))
                run(async () => {
                  await actions.remove(t);
                  onClose();
                });
            }}
          >
            Delete
          </Button>
        )}
        <span className={s.spacer} />
        <Button size="sm" variant="primary" disabled={!dirty || !typed || busy} onClick={save}>
          {isNew ? 'Create' : 'Save'}
        </Button>
      </div>
    </div>
  );
}
