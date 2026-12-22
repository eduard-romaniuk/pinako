import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ApiError, get, post, seg } from '@/api/client';
import { useCan } from '@/api/queries';
import type { Tag, TagType } from '@/api/types';
import { cx } from '@/components/ui';
import { NEW_TAG_TYPES, newTagBody, newTagName } from './newTag';
import { parseTagNeedle, useTagSuggestions } from './suggest';
import { TagCategoryMenu, type TagOption, TagSuggestionMenu } from './TagSuggestionMenu';
import { TYPE_COLOR, TYPE_PREFIXES, TYPE_SINGULAR } from './tagMeta';
import { splitNames, typedName, typedValue } from './typing';
import s from './TagInput.module.css';

/** The type new tags get; kept for the next tag and the next item until the page reloads. */
let lastNewType: TagType = 'general';

/**
 * Tag names with autocomplete. Space types an underscore; Enter, Tab or a
 * comma adds the tag. Accepts `artist:name` style prefixes, except
 * with `newTags`: then the text is taken as it is, and a dropdown sets the
 * type of new tags.
 */
export function TagInput({
  value,
  onChange,
  label,
  placeholder = 'Add tags, e.g. artist:name series:name',
  autoFocus,
  types,
  inputId,
  autocomplete = true,
  implications,
  newTags,
  chipAction,
  readOnly,
}: {
  value: string[];
  onChange: (tags: string[]) => void | Promise<void>;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Known types of the current tags, for colouring. */
  types?: ReadonlyMap<string, TagType>;
  inputId?: string;
  autocomplete?: boolean;
  /**
   * Offer the tags an added tag suggests, and add the ones it implies:
   * with a second `onChange`, or not here when the server does it on save.
   */
  implications?: 'client' | 'server';
  /** Choose the type of a new tag, and its category when it is a General one. */
  newTags?: {
    /** The General categories to choose from, without the default one. */
    categories: string[];
    onError: (error: unknown) => void;
  };
  /** An extra button on each chip, before the remove one. */
  chipAction?: { label: (name: string) => string; icon: ReactNode; onClick: (name: string) => void };
  /** Show the chips only: nothing can be added or removed. */
  readOnly?: boolean;
}) {
  const can = useCan();
  const qc = useQueryClient();
  const literal = !!newTags;
  const mayCreate = can('tags:create');
  const canCreate = literal && mayCreate;
  const [newType, setNewType] = useState<TagType>(lastNewType);
  /** The highlighted category while choosing one for the typed name. */
  const [categoryAt, setCategoryAt] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const current = useRef(value);
  useEffect(() => {
    current.current = value;
  }, [value]);
  const [offered, setOffered] = useState<string[]>([]);
  const [text, setText] = useState('');
  const escaping = useRef(false);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const has = (list: string[], n: string) => list.some((v) => v.toLowerCase() === n.toLowerCase());
  const raw = typedName(text, literal);
  const sugg = useTagSuggestions<TagOption>(raw, { limit: 8, fields: 'names,type,usages', enabled: autocomplete, literal });
  const options = (raw ? sugg.data ?? [] : []).filter((t) => !value.includes(t.names[0]!));
  // Without `newTags` the text may have a prefix, which isn't part of the name.
  const prefix = literal ? undefined : parseTagNeedle(raw).type;
  const bare = prefix ? raw.slice(raw.indexOf(':') + 1) : raw;
  const fresh = mayCreate && autocomplete && sugg.data && newTagName(bare, sugg.data) && !has(value, raw) ? raw : null;
  const lines = options.length + (fresh ? 1 : 0);
  const categories = newTags ? [...newTags.categories, 'Other'] : [];
  const choosing = fresh && categoryAt !== null;
  const canChoose = canCreate && newType === 'general' && categories.length > 1;

  /** Creates the tag when its type or category has to be set. One that exists stays as it is. */
  const create = async (name: string, category?: string) => {
    const body = canCreate ? newTagBody(name, newType, category) : null;
    if (!body) return;
    try {
      await post('/tags/', { body });
    } catch (e) {
      if (!(e instanceof ApiError && e.name === 'TagAlreadyExistsError')) throw e;
    }
  };

  /** Adds names; the ones not picked from a list may be new. */
  const commit = async (names: string[], opts: { known?: boolean; category?: string } = {}) => {
    setText('');
    setActive(0);
    setCategoryAt(null);
    const added = names.map((n) => n.trim()).filter((n, i, all) => n && !has(value, n) && !has(all.slice(0, i), n));
    if (!added.length) return;
    if (newTags && !opts.known) {
      try {
        for (const n of added) await create(n, opts.category);
      } catch (e) {
        newTags.onError(e);
        setText((now) => now || added.join(','));
        return;
      }
    }
    const next = [...value, ...added];
    current.current = next;
    const saved = onChange(next);
    if (implications && added.length === 1) expand(added[0]!);
    if (newTags) {
      await saved;
      qc.invalidateQueries({ queryKey: ['tagSuggest'] });
    }
  };
  const add = (name: string) => void commit([name], { known: true });
  const addTyped = () => void commit(splitNames(raw, literal));

  const pickCategory = (index: number) => {
    if (fresh) void commit([fresh], { category: newTags!.categories[index] });
  };

  // Look up what the tag implies and suggests.
  const expand = async (name: string) => {
    const own = !literal && name.includes(':') && TYPE_PREFIXES[name.slice(0, name.indexOf(':')).toLowerCase()] ? name.slice(name.indexOf(':') + 1) : name;
    const seen = new Set<string>();
    const implied: string[] = [];
    let suggested: string[] = [];
    const visit = async (n: string, depth: number) => {
      if (seen.has(n.toLowerCase()) || depth > 4) return;
      seen.add(n.toLowerCase());
      try {
        const tag = await get<Pick<Tag, 'implications' | 'suggestions'>>(`/tag/${seg(n)}`, { query: { fields: 'implications,suggestions' } });
        if (depth === 0) suggested = tag.suggestions.map((t) => t.names[0]!);
        for (const imp of tag.implications) {
          implied.push(imp.names[0]!);
          await visit(imp.names[0]!, depth + 1);
        }
      } catch {
        // A new tag: nothing to expand.
      }
    };
    await visit(own, 0);
    const missing = implied.filter((n) => !has(current.current, n));
    if (missing.length && implications === 'client') {
      const next = [...current.current, ...missing];
      current.current = next;
      onChange(next);
    }
    setOffered(suggested.filter((n) => !has(current.current, n) && !has(implied, n)));
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (choosing && open) {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (step) setCategoryAt((categoryAt + step + categories.length) % categories.length);
      else if (e.key === 'Enter' || e.key === 'Tab') pickCategory(categoryAt);
      else if (e.key === 'Escape' || e.key === 'ArrowLeft') setCategoryAt(null);
      if (step || ['Enter', 'Tab', 'Escape', 'ArrowLeft'].includes(e.key)) {
        e.preventDefault();
        return;
      }
    }
    const atEnd = e.currentTarget.selectionStart === text.length && e.currentTarget.selectionEnd === text.length;
    if (e.key === 'ArrowDown' && lines) {
      e.preventDefault();
      setOpen(true);
      setActive((a) => (a + 1) % lines);
    } else if (e.key === 'ArrowUp' && lines) {
      e.preventDefault();
      setActive((a) => (a - 1 + lines) % lines);
    } else if (e.key === 'ArrowRight' && open && fresh && canChoose && active === options.length && atEnd) {
      e.preventDefault();
      setCategoryAt(0);
    } else if (e.key === 'Enter' || e.key === 'Tab' || e.key === ',') {
      if (!raw) {
        if (e.key === 'Enter') return; // let the form submit
        if (e.key === 'Tab') return;
        e.preventDefault();
        return;
      }
      e.preventDefault();
      const pick = open && (e.key === 'Enter' || e.key === 'Tab') && options[active];
      if (pick) add(pick.names[0]!);
      else addTyped();
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === 'Escape') {
      // First Esc closes the suggestions; the next drops what was typed and
      // leaves the field, so the page's own keys (I, Esc, arrows) work again.
      if (open && lines) setOpen(false);
      else {
        escaping.current = true;
        setText('');
        e.currentTarget.blur();
      }
    }
  };

  return (
    <div className={s.box} onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}>
      {value.map((t) => {
        const type = types?.get(t.toLowerCase());
        return (
          <span key={t} className={s.tag} style={{ color: type ? TYPE_COLOR[type] : undefined }}>
            {t}
            {!readOnly && chipAction && (
              <button type="button" aria-label={chipAction.label(t)} title={chipAction.label(t)} onClick={() => chipAction.onClick(t)}>
                {chipAction.icon}
              </button>
            )}
            {!readOnly && (
              <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((v) => v !== t))}>
                <X size={12} aria-hidden />
              </button>
            )}
          </span>
        );
      })}
      {canCreate && !readOnly && (
        <span className={s.type} onClick={(e) => e.stopPropagation()}>
          <select
            aria-label="Type of new tags"
            title="Type of new tags"
            value={newType}
            style={{ color: TYPE_COLOR[newType] }}
            onChange={(e) => {
              lastNewType = e.target.value as TagType;
              setNewType(lastNewType);
              setCategoryAt(null);
              setOpen(true);
              input.current?.focus();
            }}
          >
            {NEW_TAG_TYPES.map((t) => (
              <option key={t} value={t} style={{ color: TYPE_COLOR[t] }}>
                {TYPE_SINGULAR[t]}
              </option>
            ))}
          </select>
          <ChevronDown size={12} aria-hidden />
        </span>
      )}
      {!readOnly && (
        <>
          <label className="visually-hidden" htmlFor={inputId}>
            {label}
          </label>
          <input
            ref={input}
            id={inputId}
            className={cx(s.input, canCreate && s.inputAfterType)}
            value={text}
            placeholder={value.length ? '' : placeholder}
            autoFocus={autoFocus}
            role="combobox"
            aria-expanded={open && lines > 0}
            aria-activedescendant={open && lines > 0 ? `${listId}-${choosing ? categoryAt : active}` : undefined}
            aria-controls={listId}
            aria-autocomplete="list"
            onChange={(e) => {
              setText(typedValue(e.target, (e.nativeEvent as InputEvent).isComposing, literal));
              setOpen(true);
              setActive(0);
              setCategoryAt(null);
            }}
            onKeyDown={onKey}
            onBlur={(e) => {
              // Left with Esc: nothing typed is added.
              if (escaping.current) {
                escaping.current = false;
                setOpen(false);
                return;
              }
              // Going to the type dropdown keeps the typed name.
              if (canCreate && e.relatedTarget instanceof HTMLSelectElement && e.currentTarget.parentElement?.contains(e.relatedTarget)) return;
              setTimeout(() => setOpen(false), 120);
              if (raw) addTyped();
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text');
              // A list is added at once; a single name goes into the text.
              if (/[,\t\r\n]/.test(pasted.trim())) {
                e.preventDefault();
                void commit(splitNames(pasted, literal));
              }
            }}
          />
        </>
      )}
      {open && choosing && <TagCategoryMenu id={listId} name={fresh} categories={categories} active={categoryAt} onPick={pickCategory} onActive={setCategoryAt} />}
      {open && !choosing && lines > 0 && (
        <TagSuggestionMenu
          id={listId}
          options={options}
          active={active}
          q={raw}
          literal={literal}
          onPick={(t) => add(t.names[0]!)}
          onActive={setActive}
          newTag={fresh ? { type: literal ? newType : prefix ?? 'general', onAdd: addTyped, onCategories: canChoose ? () => setCategoryAt(0) : undefined } : undefined}
        />
      )}
      {offered.filter((n) => !has(value, n)).length > 0 && (
        <div className={s.offered}>
          <span>Suggested:</span>
          {offered
            .filter((n) => !has(value, n))
            .map((n) => (
              <button key={n} type="button" onClick={() => add(n)}>
                + {n}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
