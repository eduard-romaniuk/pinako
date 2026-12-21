import { useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useCan } from '@/api/queries';
import type { Item } from '@/api/types';
import { Button, IconButton } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { itemKey, updateItem } from './api';
import { isLink, replaceSource, sourceLabel, splitSources } from './sources';
import { useSaveItem } from './useSaveItem';
import s from './SourceList.module.css';

const ALREADY = 'This source is already in the list.';
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface SourceFieldProps {
  label: string;
  value?: string;
  /** Saves the sources; a rejected promise keeps the field open with its message. */
  onSave: (sources: string[]) => Promise<unknown>;
  /** The field is done: saved (and by Enter or not), cancelled, or left empty. */
  onClose: (saved: boolean, byEnter: boolean) => void;
}

/** Enter or leaving the field saves, Esc cancels; several lines become several sources. */
function SourceField({ label, value = '', onSave, onClose }: SourceFieldProps) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const close = (saved: boolean, byEnter: boolean) => {
    // closing removes the field, which can fire one more blur
    busy.current = true;
    onClose(saved, byEnter);
  };
  const submit = async (byEnter: boolean) => {
    if (busy.current) return;
    const sources = splitSources(draft);
    if (!sources.length || draft.trim() === value) return close(false, byEnter);
    busy.current = true;
    setSaving(true);
    setError(null);
    try {
      await onSave(sources);
      close(true, byEnter);
    } catch (e) {
      busy.current = false;
      setError(messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={s.fieldWrap}>
      <textarea
        ref={field}
        rows={1}
        aria-label={label}
        className={s.field}
        placeholder="Paste a link"
        value={draft}
        readOnly={saving}
        onChange={(e) => {
          setDraft(e.target.value);
          setError(null);
        }}
        onBlur={() => void submit(false)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            if (!busy.current) close(false, false);
          } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void submit(true);
          }
        }}
      />
      {error ? (
        <span className={s.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The item's sources, one per row: links open in a new tab, and each row has
 * its own edit and remove buttons. Give it a key per item.
 */
export function SourceList({ item }: { item: Item }) {
  const editable = useCan()('items:edit:source');
  const save = useSaveItem(item);
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  /** Counts up for each added source, so the next one gets a fresh field. */
  const [adding, setAdding] = useState<number | null>(null);

  const add = async (added: string[]) => {
    if (added.every((x) => item.sources.includes(x))) throw new Error(ALREADY);
    await save((p) => ({ sources: [...new Set([...p.sources, ...added])] }));
  };
  const edit = async (old: string, next: string[]) => {
    if (next.every((x) => x !== old && item.sources.includes(x))) throw new Error(ALREADY);
    await save((p) => ({ sources: replaceSource(p.sources, old, next) }));
  };
  const remove = async (source: string) => {
    const at = item.sources.indexOf(source);
    try {
      await save((p) => ({ sources: p.sources.filter((x) => x !== source) }));
    } catch (e) {
      return toast(messageOf(e), 'error');
    }
    toast('Source removed', 'ok', {
      label: 'Undo',
      // the user may be on another item by now, so this saves the one it came from
      run: async () => {
        const current = qc.getQueryData<Item>(itemKey(item.id)) ?? item;
        if (current.sources.includes(source)) return;
        try {
          await updateItem(qc, current, { sources: [...current.sources.slice(0, at), source, ...current.sources.slice(at)] });
        } catch (e) {
          toast(messageOf(e), 'error');
        }
      },
    });
  };

  if (!editable && !item.sources.length) return <span className={s.hint}>No source</span>;
  return (
    <>
      {item.sources.length > 0 && (
        <ul className={s.list}>
          {item.sources.map((source) => (
            <li key={source}>
              {editing === source ? (
                <SourceField label="Edit source" value={source} onSave={(next) => edit(source, next)} onClose={() => setEditing(null)} />
              ) : (
                <div className={s.row}>
                  {isLink(source) ? (
                    <a className={s.text} href={source} target="_blank" rel="noreferrer noopener" title={source}>
                      {sourceLabel(source)}
                    </a>
                  ) : (
                    <span className={s.text} title={source}>
                      {source}
                    </span>
                  )}
                  {editable && (
                    <span className={s.buttons}>
                      <IconButton bare size="sm" label={`Edit ${sourceLabel(source)}`} onClick={() => setEditing(source)}>
                        <Pencil size={13} aria-hidden />
                      </IconButton>
                      <IconButton bare size="sm" label={`Remove ${sourceLabel(source)}`} onClick={() => void remove(source)}>
                        <X size={14} aria-hidden />
                      </IconButton>
                    </span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable &&
        (adding !== null ? (
          <SourceField key={adding} label="Add source" onSave={add} onClose={(saved, byEnter) => setAdding(saved && byEnter ? adding + 1 : null)} />
        ) : (
          <Button variant="ghost" size="sm" className={s.add} icon={<Plus size={13} aria-hidden />} onClick={() => setAdding(0)}>
            Add source
          </Button>
        ))}
    </>
  );
}
