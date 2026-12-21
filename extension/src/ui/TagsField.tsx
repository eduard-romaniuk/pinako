import { useEffect, useRef, useState } from 'react';
import { TYPE_COLOR, TYPE_PREFIXES, tagLabel } from '@/features/tags/tagMeta';
import type { TagType } from '@/api/types';
import { call, type TagSuggestion } from '../lib/api';
import type { Connection } from '../lib/connection';

/** "artist:Some Name" → "artist:some_name"; the server makes unknown names into tags. */
export function normalizeTag(text: string): string {
  const raw = text.trim();
  const colon = raw.indexOf(':');
  const prefix = colon > 0 ? raw.slice(0, colon).toLowerCase() : '';
  const body = (TYPE_PREFIXES[prefix] ? raw.slice(colon + 1) : raw).trim().split(/\s+/).filter(Boolean).join('_');
  if (!body) return '';
  return TYPE_PREFIXES[prefix] ? `${prefix}:${body}` : body;
}

/** Tags added to what Pinako finds; suggestions come from the library. */
export function TagsField({ connection, tags, onChange, up }: { connection: Connection; tags: string[]; onChange: (t: string[]) => void; up?: boolean }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<TagSuggestion[]>([]);
  const [types, setTypes] = useState<Record<string, TagType>>({});
  const [hi, setHi] = useState(-1);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = text.trim();
    if (!q) return setFound([]);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      call<{ results: TagSuggestion[] }>(connection, 'GET', '/tag-suggestions/', { query: { q, limit: 8, fields: 'names,type' }, signal: ctl.signal })
        .then((r) => {
          setFound(r.results);
          setHi(-1);
        })
        .catch(() => setFound([]));
    }, 120);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [text, connection]);

  const add = (name: string, type?: string) => {
    const tag = normalizeTag(name);
    if (!tag) return;
    if (!tags.includes(tag)) onChange([...tags, tag]);
    if (type) setTypes((m) => ({ ...m, [tag]: type as TagType }));
    setText('');
    setFound([]);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'Enter' || e.key === ',') && (text.trim() || hi >= 0)) {
      e.preventDefault();
      e.stopPropagation();
      const s = found[hi];
      if (s) add(s.names[0] ?? s.matchedName, s.type);
      else add(text);
    } else if (e.key === 'Backspace' && !text && tags.length) {
      onChange(tags.slice(0, -1));
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && found.length) {
      e.preventDefault();
      const n = found.length + 1;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      // -1 is the typed text, 0.. the suggestions
      setHi((h) => ((h + 1 + step + n) % n) - 1);
    } else if (e.key === 'Escape' && found.length) {
      e.preventDefault();
      e.stopPropagation();
      setFound([]);
    }
  };

  return (
    <div className="field">
      <label className="label" htmlFor="tags">
        Tags
      </label>
      <div className="input chips" onClick={() => input.current?.focus()}>
        {tags.map((t) => {
          const type = types[t] ?? TYPE_PREFIXES[t.split(':')[0]!];
          return (
            <span key={t} className="chip" style={type ? { color: TYPE_COLOR[type] } : undefined}>
              {tagLabel(t.includes(':') && TYPE_PREFIXES[t.split(':')[0]!] ? t.slice(t.indexOf(':') + 1) : t)}
              <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>
                ×
              </button>
            </span>
          );
        })}
        <input
          id="tags"
          ref={input}
          value={text}
          placeholder={tags.length ? '' : 'Add a tag…'}
          autoComplete="off"
          onChange={(e) => setText(e.target.value.replace(/,$/, ''))}
          onKeyDown={onKey}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (text.trim()) add(text);
          }}
        />
      </div>
      {focused && found.length > 0 && (
        <div className={'menu' + (up ? ' menu-up' : '')} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {found.map((s, i) => (
            <button key={s.names[0]} type="button" className={'option' + (i === hi ? ' on' : '')} style={s.type ? { color: TYPE_COLOR[s.type as TagType] } : undefined} onClick={() => add(s.names[0] ?? s.matchedName, s.type)}>
              {tagLabel(s.names[0] ?? s.matchedName)}
              {s.matchedName !== s.names[0] && <span className="option-aside">{tagLabel(s.matchedName)}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
