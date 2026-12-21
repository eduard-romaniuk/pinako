import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Folder as FolderIcon, User as UserIcon, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { get, post } from '@/api/client';
import { qk, useCan, useFolders } from '@/api/queries';
import type { Folder, Paged, Tag, TagType } from '@/api/types';
import { Button, cx, TextField } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { chipFor } from './query';
import s from './FilterChips.module.css';

/** The plain tag names among the tokens, as their chips look them up. */
const tagNames = (tokens: readonly string[]) => tokens.map((t) => t.replace(/^-/, '')).filter((t) => !/^[a-z-]+:/i.test(t.replace(/\\./g, '')));
const tagTypesKey = (tokens: readonly string[]) => ['tagTypes', tagNames(tokens)];

/** Look up the types of plain tag tokens so their chips get type colours. */
function useTagTypes(tokens: string[]) {
  const names = tagNames(tokens);
  return useQuery({
    queryKey: tagTypesKey(tokens),
    enabled: names.length > 0,
    queryFn: () =>
      get<Paged<Pick<Tag, 'names' | 'type'>>>('/tags/', { query: { query: names.join(','), limit: 100, fields: 'names,type' } }).then((r) => {
        const m = new Map<string, TagType>();
        for (const t of r.results) for (const n of t.names) m.set(n.toLowerCase(), t.type);
        return m;
      }),
    staleTime: 5 * 60_000,
  });
}

/**
 * Before the filters change from `prev` to `next` by adding a tag whose
 * type is known, store the types `next` will look up, so its chip shows
 * the type colour from the first frame instead of after a lookup.
 */
export function rememberTagType(qc: QueryClient, prev: readonly string[], next: readonly string[], tag: Pick<Tag, 'names' | 'type'>) {
  const known = qc.getQueryData<Map<string, TagType>>(tagTypesKey(prev));
  // Without the other chips' types yet, let the lookup fetch them all.
  if (!known && tagNames(prev).length > 0) return;
  const m = new Map(known);
  for (const n of tag.names) m.set(n.toLowerCase(), tag.type);
  qc.setQueryData(tagTypesKey(next), m);
}

/** Filter chips, with a button that saves them, the `text` search tokens and the sort as a smart folder. */
export function FilterChips({
  tokens,
  text = [],
  textChips = [],
  onRemoveText,
  readOnly = false,
  sort,
  onChange,
  saveLabel = 'Save as smart folder',
  saveInto,
}: {
  tokens: string[];
  text?: string[];
  /** Words shown as quoted chips (a smart folder's saved text rules). */
  textChips?: string[];
  onRemoveText?: (word: string) => void;
  /** Chips that can't be removed (a smart folder's rules before Edit rules). */
  readOnly?: boolean;
  sort: string;
  onChange: (tokens: string[]) => void;
  /** null leaves out the save button (where chips can't become a smart folder). */
  saveLabel?: string | null;
  /** Where a new smart folder goes: in `parent`, with `token` (the folder it was saved from) added to its rules. */
  saveInto?: { token?: string; parent: number | null };
}) {
  const types = useTagTypes(tokens).data;
  const folders = useFolders().data;
  const names = useMemo(() => ({ folders: folders && new Map(folders.map((f) => [f.id, f.name])) }), [folders]);
  const can = useCan();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const save = useMutation({
    mutationFn: (n: string) =>
      post<Folder>('/folders', { body: { name: n, kind: 'smart', parent: saveInto?.parent ?? null, query: [saveInto?.token, ...tokens, ...text, sort].filter(Boolean).join(' ') } }),
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: qk.folders });
      nav(`/folder/${f.id}`);
    },
  });
  if (!tokens.length && !text.length) return null;
  return (
    <div className={s.chips}>
      {tokens.map((t) => {
        const c = chipFor(t, types, names);
        if (readOnly)
          return (
            <span key={t} className={cx(s.chip, s.fixed, c.negated && s.excluded)} style={{ color: c.negated ? undefined : c.color }}>
              {c.negated && <span className={s.minus} aria-hidden>{'\u2212'}</span>}
              {c.swatch && <span className={s.swatch} style={{ background: c.swatch }} aria-hidden />}
              {c.icon === 'folder' && <FolderIcon size={12} aria-hidden />}
              {c.icon === 'user' && <UserIcon size={12} aria-hidden />}
              {c.label}
            </span>
          );
        return (
          <button key={t} type="button" className={cx(s.chip, c.negated && s.excluded)} style={{ color: c.negated ? undefined : c.color }} onClick={() => onChange(tokens.filter((x) => x !== t))} aria-label={`Remove filter ${c.negated ? 'excluding ' : ''}${c.label}`}>
            {c.negated && <span className={s.minus} aria-hidden>{'\u2212'}</span>}
            {c.swatch && <span className={s.swatch} style={{ background: c.swatch }} aria-hidden />}
            {c.icon === 'folder' && <FolderIcon size={12} aria-hidden />}
            {c.icon === 'user' && <UserIcon size={12} aria-hidden />}
            {c.label}
            <X size={11} strokeWidth={2.6} aria-hidden color="var(--muted)" />
          </button>
        );
      })}
      {textChips.map((w) =>
        readOnly || !onRemoveText ? (
          <span key={`text:${w}`} className={cx(s.chip, s.fixed)}>
            {`\u201c${w}\u201d`}
          </span>
        ) : (
          <button key={`text:${w}`} type="button" className={s.chip} onClick={() => onRemoveText(w)} aria-label={`Remove text ${w}`}>
            {`\u201c${w}\u201d`}
            <X size={11} strokeWidth={2.6} aria-hidden color="var(--muted)" />
          </button>
        ),
      )}
      {tokens.length > 0 && !readOnly && (
        <button type="button" className={s.clear} onClick={() => onChange([])}>
          Clear all
        </button>
      )}
      {saveLabel !== null && can('folders:create') && (
        <Popover align="right" trigger={({ open, toggle }) => (
          <button type="button" className={s.save} aria-expanded={open} onClick={toggle}>
            {saveLabel}
          </button>
        )}>
          {(close) => (
            <form
              className={s.saveForm}
              onSubmit={(e) => {
                e.preventDefault();
                if (!name.trim()) return;
                save.mutate(name.trim());
                close();
                setName('');
              }}
            >
              <TextField label="Smart folder name" showLabel value={name} onChange={(e) => setName(e.target.value)} autoFocus />
              <Button type="submit" variant="primary" size="sm" disabled={!name.trim()}>
                Save
              </Button>
            </form>
          )}
        </Popover>
      )}
    </div>
  );
}
