import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { Tag } from '@/api/types';
import { useTagActions } from '@/features/tags/api';
import { linkLabel, linkProblem, normalizeLink, siteIcon, siteOf } from './sites';
import { SiteMark } from './SiteMark';
import s from './Artists.module.css';

/** The link's label, with the site's name in front when its icon doesn't tell which site it is. */
function linkText(url: string) {
  const site = siteOf(url);
  const label = linkLabel(url);
  return site && !siteIcon(url) && label !== site.name ? `${site.name}: ${label}` : label;
}

/** An artist's external links, with "+ Add link" and remove buttons for people who can edit them. */
export function ArtistLinks({ tag, canEdit }: { tag: Tag; canEdit: boolean }) {
  const actions = useTagActions();
  const links = tag.links ?? [];
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (next: string[]) => {
    setBusy(true);
    setError(null);
    try {
      await actions.update(tag, { links: next });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    setAdding(false);
    setValue('');
    setError(null);
  };

  const add = async () => {
    const url = normalizeLink(value);
    const problem = linkProblem(url, links);
    if (problem) return setError(problem);
    if (await save([...links, url])) close();
  };

  if (!links.length && !canEdit) return null;
  const typed = normalizeLink(value);

  return (
    <div className={s.linksBlock}>
      <div className={s.links}>
        {links.map((l) => (
          <span key={l} className={s.link}>
            <a href={l} target="_blank" rel="noreferrer noopener" title={siteOf(l) ? `${siteOf(l)!.name}: ${l}` : l}>
              <SiteMark icon={siteIcon(l)} />
              {linkText(l)}
            </a>
            {canEdit && (
              <button type="button" className={s.linkRemove} aria-label={`Remove ${linkLabel(l)} link`} title="Remove link" disabled={busy} onClick={() => save(links.filter((x) => x !== l))}>
                <X size={12} aria-hidden />
              </button>
            )}
          </span>
        ))}
        {canEdit && !adding && (
          <button type="button" className={s.addLink} onClick={() => setAdding(true)}>
            <Plus size={13} aria-hidden /> Add link
          </button>
        )}
        {canEdit && adding && (
          <form
            className={s.linkForm}
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <SiteMark icon={siteIcon(typed)} />
            <input
              autoFocus
              aria-label="Link address"
              placeholder="https://"
              value={value}
              disabled={busy}
              onChange={(e) => {
                setValue(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  close();
                }
              }}
            />
            <button type="submit" className={s.linkAdd} disabled={busy || !value.trim()}>
              Add
            </button>
            <button type="button" className={s.linkRemove} aria-label="Cancel" title="Cancel" onClick={close}>
              <X size={12} aria-hidden />
            </button>
          </form>
        )}
        {canEdit && adding && !error && value.trim() && <span className={s.hint}>{[siteOf(typed)?.name, linkLabel(typed)].filter((x, i, a) => x && a.indexOf(x) === i).join(': ')}</span>}
      </div>
      {error && (
        <div role="alert" className={s.linkError}>
          {error}
        </div>
      )}
    </div>
  );
}
