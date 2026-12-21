import { useQuery } from '@tanstack/react-query';
import { FileText, Globe } from 'lucide-react';
import { useState } from 'react';
import { get } from '@/api/client';
import { Chip, cx, Spinner } from '@/components/ui';
import { siteByKey } from '@/features/artists/sites';
import { FoldSection, type FoldProps } from './FoldSection';
import { cycleSite, OTHER_SITE, SOURCE_FLAGS, siteFilters, siteLabel, siteState, summarize, toggleSourceFlag, withSites } from './query';
import s from './FiltersPanel.module.css';

export interface SourceSite {
  site: string;
  name: string;
  count: number;
}

/** Sites shown before "Show all". */
export const SITES_SHOWN = 6;

export function useSourceSites() {
  return useQuery({
    queryKey: ['sourceSites'],
    queryFn: () => get<{ results: SourceSite[] }>('/item-sources/sites').then((r) => r.results),
    staleTime: 60_000,
  });
}

function SiteMark({ site }: { site: string }) {
  const known = siteByKey(site);
  if (known)
    return (
      <span className={s.mark} style={{ background: known.color }} aria-hidden>
        {known.mark}
      </span>
    );
  return (
    <span className={`${s.mark} ${s.markPlain}`} aria-hidden>
      {site === OTHER_SITE ? <FileText size={11} /> : <Globe size={11} />}
    </span>
  );
}

/** "Has a source" / "No source", then the library's sites by item count to include or exclude. */
export function SourceSection({ tokens, onChange, ...fold }: FoldProps) {
  const sites = useSourceSites();
  const [all, setAll] = useState(false);
  const f = siteFilters(tokens);
  const list = sites.data ?? [];
  // Picked sites stay visible even past the first few, or when no item has them any more.
  const picked = [...f.inc, ...f.exc];
  const shown = all ? list : list.filter((r, i) => i < SITES_SHOWN || picked.includes(r.site));
  const missing = picked.filter((k) => !list.some((r) => r.site === k)).map((k) => ({ site: k, name: siteLabel(k), count: undefined }));

  const flags = Object.values(SOURCE_FLAGS);
  const siteName = (k: string) => (k === OTHER_SITE ? 'Other (not a link)' : (list.find((r) => r.site === k)?.name ?? siteLabel(k)));
  const summary = summarize([...flags.map((o) => ({ label: o.label, state: tokens.includes(o.token) ? ('inc' as const) : null })), ...picked.map((k) => ({ label: siteName(k), state: siteState(f, k) }))]);
  const clear = () => onChange(withSites(tokens, { inc: [], exc: [] }).filter((t) => !flags.some((o) => o.token === t)));

  return (
    <FoldSection title="Source" summary={summary} onClear={clear} {...fold}>
      <div className={s.chips}>
        {flags.map((o) => (
          <Chip key={o.token} on={tokens.includes(o.token)} onClick={() => onChange(toggleSourceFlag(tokens, o.token))}>
            {o.label}
          </Chip>
        ))}
      </div>
      {sites.isPending && <Spinner />}
      {sites.isSuccess && list.length === 0 && missing.length === 0 && <span className={s.hint}>No sources yet.</span>}
      <div className={s.siteList}>
        {[...shown, ...missing].map((r) => {
          const st = siteState(f, r.site);
          const name = r.site === OTHER_SITE ? 'Other (not a link)' : r.name;
          return (
            <button key={r.site} type="button" className={cx(s.row, st === 'inc' && s.inc, st === 'exc' && s.exc)} onClick={() => onChange(cycleSite(tokens, r.site))} aria-label={`${name}: ${st === 'inc' ? 'included' : st === 'exc' ? 'excluded' : 'not used'}`}>
              <SiteMark site={r.site} />
              <span className={s.name}>{name}</span>
              {r.count !== undefined && <span className={s.count}>{r.count.toLocaleString('en-US')}</span>}
              {st && (
                <span className={s.state} style={{ color: st === 'inc' ? 'var(--ok)' : 'var(--exclude)' }}>
                  {st === 'inc' ? 'INCLUDE' : 'EXCLUDE'}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {list.length > SITES_SHOWN && (
        <button type="button" className={s.showAll} onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${list.length} sites`}
        </button>
      )}
    </FoldSection>
  );
}
