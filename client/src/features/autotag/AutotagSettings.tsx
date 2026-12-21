import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { useInfo } from '@/api/queries';
import type { Tag } from '@/api/types';
import { Button, cx, ErrorBox, IconButton, Select, Spinner, Switch, TextField } from '@/components/ui';
import { useTagCategories } from '@/features/search/FiltersPanel';
import { GroupLabel, Row, ServerRow, SettingText } from '@/features/settings/parts';
import { useServerSettings } from '@/features/settings/serverSettings';
import ps from '@/features/settings/SettingsPage.module.css';
import { useTagSuggestions } from '@/features/tags/suggest';
import { formatDate } from '@/lib/format';
import { useAutotagStatus } from './api';
import {
  addEntry,
  aliasProblem,
  bandShares,
  DEFAULT_THRESHOLDS,
  fromPercent,
  inBoth,
  isCategory,
  keyStatusText,
  limitsProblem,
  normalizeTag,
  parsePercent,
  toPercent,
  type Limits,
  type Thresholds,
} from './settings';
import s from './AutotagSettings.module.css';

/** Settings → Auto-tagging: tagger thresholds, which tags, renames and SauceNAO. */
export function AutotagSettings() {
  const settings = useServerSettings();
  if (settings.isPending) return <Spinner />;
  if (settings.isError) return <ErrorBox error={settings.error} />;
  return (
    <>
      <TaggerHead />
      <ServerRow<Thresholds> k="autotag.thresholds" title="Thresholds" wide hint="Under Drop: left out. Drop to Confirm: added for review (dashed). From Confirm: added as normal tags." format={thresholdText}>
        {({ value, save }) => <ThresholdsEditor value={value ?? DEFAULT_THRESHOLDS} onSave={save} />}
      </ServerRow>
      <ServerRow<Record<string, Limits>> k="autotag.category_thresholds" title="Per category (General)" wide hint="Other thresholds for the General tags of some categories." format={(v) => `${Object.keys(v ?? {}).length} categories`}>
        {({ value, save }) => <CategoryThresholds value={value ?? {}} onSave={save} />}
      </ServerRow>
      <GroupLabel>Which tags</GroupLabel>
      <AllowBlock />
      <ServerRow<Record<string, string>> k="autotag.aliases" title="Rename tagger tags" wide hint="Add a tag under another name. Renames are not chained." format={(v) => `${Object.keys(v ?? {}).length} renames`}>
        {({ value, save }) => <Aliases value={value ?? {}} onSave={save} />}
      </ServerRow>
      <GroupLabel>SauceNAO</GroupLabel>
      <ServerRow<boolean> k="saucenao.enabled" title="Look up sources on SauceNAO" hint="Needs an API key too. Lookups already queued finish as skipped when it's off.">
        {({ value, save }) => <Switch aria-label="Look up sources on SauceNAO" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      <ApiKey />
      <ServerRow<number> k="saucenao.min_similarity" title="Ignore under" hint="Matches under this similarity are skipped." htmlFor="sn-min" format={(v) => `${v} %`}>
        {({ value, save, error }) => <PercentField id="sn-min" label="Ignore under" percent={value ?? 80} onSave={(p) => save(p)} invalid={!!error} />}
      </ServerRow>
      <ServerRow<number> k="saucenao.confirm_similarity" title="Confirm from" hint="From Ignore up to here, a match's tags are added for review." htmlFor="sn-confirm" format={(v) => `${v} %`}>
        {({ value, save, error }) => <PercentField id="sn-confirm" label="Confirm from" percent={value ?? 90} onSave={(p) => save(p)} invalid={!!error} />}
      </ServerRow>
      <LimitRow k="saucenao.daily_limit" title="Searches a day" hint="Free account: 100. The worker also follows what SauceNAO reports." fallback={100} />
      <LimitRow k="saucenao.short_limit" title="Searches in a short time" hint="Free account: 4 every 30 seconds." fallback={4} />
      <LimitRow k="saucenao.short_window" title="Short time, in seconds" fallback={30} />
      <p className={ps.hint}>New settings apply to the next auto-tagging job; items already tagged keep their tags.</p>
    </>
  );
}

const thresholdText = (v: Thresholds) => `General ${toPercent(v.general.min)} / ${toPercent(v.general.confirm)} %, Character ${toPercent(v.character.min)} / ${toPercent(v.character.confirm)} %`;

function TaggerHead() {
  const status = useAutotagStatus(true, 30_000).data;
  const tagger = status?.worker.tagger;
  const model = tagger?.model?.split('/').pop() ?? 'WD tagger';
  return (
    <Row title="Tagger" hint="The model and CPU threads are set in the config file.">
      <span className={ps.value}>
        {model}
        {tagger && ` · ${tagger.state}`}
      </span>
    </Row>
  );
}

/** A number field in percent that saves when you leave it. */
function PercentField({ id, label, percent, onSave, invalid }: { id?: string; label: string; percent: number; onSave: (p: number) => Promise<boolean> | void; invalid?: boolean }) {
  return (
    <span className={s.percent}>
      <SettingText
        id={id}
        label={label}
        value={String(percent)}
        invalid={invalid}
        width={72}
        onSave={(text) => {
          const n = parsePercent(text);
          // out of range goes to the server, which says why
          if (n == null) return Promise.resolve(false);
          return onSave(n);
        }}
      />
      <span className={ps.hint}>%</span>
    </span>
  );
}

function ThresholdsEditor({ value, onSave }: { value: Thresholds; onSave: (v: Thresholds) => Promise<boolean> }) {
  const [error, setError] = useState<string | null>(null);
  const set = (type: keyof Thresholds, part: keyof Limits) => async (p: number) => {
    const next = { ...value, [type]: { ...value[type], [part]: fromPercent(p) } };
    const problem = limitsProblem(toPercent(next[type].min), toPercent(next[type].confirm));
    setError(problem);
    if (problem) return false;
    return onSave(next);
  };
  const band = bandShares(value.general);
  return (
    <span className={s.thresholds}>
      {(['general', 'character'] as const).map((type) => (
        <span key={type} className={s.limitRow}>
          <span className={s.limitLabel}>{type === 'general' ? 'General tags' : 'Character tags'}</span>
          <span className={ps.hint}>Drop under</span>
          <PercentField label={`${type} drop under`} percent={toPercent(value[type].min)} onSave={set(type, 'min')} />
          <span className={ps.hint}>Confirm from</span>
          <PercentField label={`${type} confirm from`} percent={toPercent(value[type].confirm)} onSave={set(type, 'confirm')} />
        </span>
      ))}
      {error && <span className={ps.fieldError}>{error}</span>}
      <span className={s.bandRow}>
        <span className={s.band} aria-label="General tags: dropped, to review, added">
          <span className={s.dropped} style={{ width: `${band.dropped}%` }} />
          <span className={s.review} style={{ width: `${band.review}%` }} />
          <span className={s.added} style={{ width: `${band.added}%` }} />
        </span>
        <span className={s.legend}>
          <span className={cx(s.swatch, s.dropped)} /> Dropped <span className={cx(s.swatch, s.review)} /> To review <span className={cx(s.swatch, s.added)} /> Added
        </span>
      </span>
    </span>
  );
}

/** Save / Cancel under a list or table with edits. */
function EditorFoot({ dirty, label, onCancel, onSave, error }: { dirty: boolean; label: string; onCancel: () => void; onSave: () => void; error?: string | null }) {
  if (!dirty) return error ? <span className={ps.fieldError}>{error}</span> : null;
  return (
    <span className={s.foot}>
      <span>{error ? <span className={ps.fieldError}>{error}</span> : `${label}: unsaved changes`}</span>
      <span className={ps.listActions}>
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" onClick={onSave}>
          Save
        </Button>
      </span>
    </span>
  );
}

function CategoryThresholds({ value, onSave }: { value: Record<string, Limits>; onSave: (v: Record<string, Limits>) => Promise<boolean> }) {
  const categories = (useTagCategories().data ?? []).map((c) => c.name);
  const [draft, setDraft] = useState<[string, number | null, number | null][] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = draft ?? Object.entries(value).map(([name, l]) => [name, toPercent(l.min), toPercent(l.confirm)] as [string, number | null, number | null]);
  const dirty = draft !== null;
  const unused = categories.filter((c) => !rows.some(([name]) => name.toLowerCase() === c.toLowerCase()));
  const edit = (i: number, part: 1 | 2, text: string) =>
    setDraft(rows.map((r, j) => (j === i ? ((part === 1 ? [r[0], parsePercent(text), r[2]] : [r[0], r[1], parsePercent(text)]) as typeof r) : r)));
  const save = async () => {
    for (const [name, min, confirm] of rows) {
      const problem = limitsProblem(min, confirm);
      if (problem) return setError(`${name}: ${problem}`);
    }
    setError(null);
    const next = Object.fromEntries(rows.map(([name, min, confirm]) => [name, { min: fromPercent(min!), confirm: fromPercent(confirm!) }]));
    if (await onSave(next)) setDraft(null);
  };
  return (
    <span className={s.editor}>
      {rows.length > 0 && (
        <table className={s.table}>
          <thead>
            <tr>
              <th>Category</th>
              <th>Drop under</th>
              <th>Confirm from</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, min, confirm], i) => (
              <tr key={name}>
                <td>
                  {name}
                  {!isCategory(name, categories) && categories.length > 0 && <span className={ps.hint}> (no such category)</span>}
                </td>
                <td>
                  <TextField label={`${name} drop under`} value={min == null ? '' : String(min)} onChange={(e) => edit(i, 1, e.target.value)} style={{ width: 72 }} /> %
                </td>
                <td>
                  <TextField label={`${name} confirm from`} value={confirm == null ? '' : String(confirm)} onChange={(e) => edit(i, 2, e.target.value)} style={{ width: 72 }} /> %
                </td>
                <td className={s.right}>
                  <button type="button" className={ps.link} onClick={() => setDraft(rows.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {unused.length > 0 && (
        <Select
          aria-label="Add a category"
          value=""
          onChange={(e) => {
            if (!e.target.value) return;
            const g = DEFAULT_THRESHOLDS.general;
            setDraft([...rows, [e.target.value, toPercent(g.min), toPercent(g.confirm)]]);
          }}
          className={s.addSelect}
        >
          <option value="">+ Add a category</option>
          {unused.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      )}
      <EditorFoot dirty={dirty} label="Per category" error={error} onCancel={() => (setDraft(null), setError(null))} onSave={() => void save()} />
    </span>
  );
}

function AllowBlock() {
  const settings = useServerSettings().data;
  const allow = (settings?.['autotag.allow']?.value as string[] | null) ?? [];
  const block = (settings?.['autotag.block']?.value as string[] | null) ?? [];
  const both = inBoth(allow, block);
  return (
    <>
      <ServerRow<string[]> k="autotag.allow" title="Only these" wide hint="Empty: every tag can be added. Blue chips are whole categories." format={(v) => (v?.length ? v.join(', ') : 'all')}>
        {({ value, save }) => <ChipList label="Only these" value={value ?? []} onSave={save} warn={both} />}
      </ServerRow>
      <ServerRow<string[]> k="autotag.block" title="Never these" wide hint="Wins over Only these. Blue chips are whole categories." format={(v) => (v?.length ? v.join(', ') : 'none')}>
        {({ value, save }) => <ChipList label="Never these" value={value ?? []} onSave={save} warn={new Set()} />}
      </ServerRow>
      {both.size > 0 && <p className={ps.warning}>In both lists, so never added: {[...both].join(', ')}.</p>}
    </>
  );
}

function ChipList({ label, value, onSave, warn }: { label: string; value: string[]; onSave: (v: string[]) => Promise<boolean>; warn: Set<string> }) {
  const listId = useId();
  const categories = (useTagCategories().data ?? []).map((c) => c.name);
  const [draft, setDraft] = useState<string[] | null>(null);
  const [input, setInput] = useState('');
  const suggestions = useTagSuggestions<Pick<Tag, 'names'>>(input, { fields: 'names', limit: 8, enabled: input.trim().length > 0 }).data ?? [];
  const list = draft ?? value;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(value);
  const add = () => {
    if (!input.trim()) return;
    setDraft(addEntry(list, input, categories));
    setInput('');
  };
  const options = [...categories.filter((c) => c.toLowerCase().includes(input.trim().toLowerCase())), ...suggestions.map((t) => t.names[0]!)].slice(0, 12);
  return (
    <span className={ps.wideField}>
      <span className={ps.chips}>
        {list.map((t) => (
          <span key={t} className={cx(ps.chip, isCategory(t, categories) && s.categoryChip, warn.has(t.toLowerCase()) && s.warnChip)} title={warn.has(t.toLowerCase()) ? 'Also in Never these, so never added' : undefined}>
            {t}
            <IconButton label={`Remove ${t}`} size="sm" bare onClick={() => setDraft(list.filter((x) => x !== t))}>
              <X size={12} />
            </IconButton>
          </span>
        ))}
        <TextField
          label={`Add to ${label}`}
          placeholder="Add tag or category…"
          value={input}
          list={listId}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          style={{ width: 200 }}
        />
        <datalist id={listId}>
          {options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      </span>
      <EditorFoot dirty={dirty} label={label} onCancel={() => setDraft(null)} onSave={async () => (await onSave(list)) && setDraft(null)} />
    </span>
  );
}

function Aliases({ value, onSave }: { value: Record<string, string>; onSave: (v: Record<string, string>) => Promise<boolean> }) {
  const regex = useInfo().data?.config.tagNameRegex ?? '';
  const [draft, setDraft] = useState<[string, string][] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = draft ?? Object.entries(value);
  const edit = (i: number, part: 0 | 1, text: string) => setDraft(rows.map((r, j) => (j === i ? ((part === 0 ? [text, r[1]] : [r[0], text]) as [string, string]) : r)));
  const save = async () => {
    for (const [from, to] of rows) {
      const problem = aliasProblem(from, to, regex);
      if (problem) return setError(problem);
    }
    setError(null);
    if (await onSave(Object.fromEntries(rows.map(([from, to]) => [normalizeTag(from), normalizeTag(to)])))) setDraft(null);
  };
  return (
    <span className={s.editor}>
      {rows.length > 0 && (
        <table className={s.table}>
          <thead>
            <tr>
              <th>Tagger says</th>
              <th />
              <th>Add as</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(([from, to], i) => (
              <tr key={i}>
                <td>
                  <TextField label={`Rename ${i + 1}: tagger says`} value={from} onChange={(e) => edit(i, 0, e.target.value)} />
                </td>
                <td className={ps.hint}>→</td>
                <td>
                  <TextField label={`Rename ${i + 1}: add as`} value={to} onChange={(e) => edit(i, 1, e.target.value)} />
                </td>
                <td className={s.right}>
                  <button type="button" className={ps.link} onClick={() => setDraft(rows.filter((_, j) => j !== i))}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <span>
        <Button size="sm" onClick={() => setDraft([...rows, ['', '']])}>
          + Add a rename
        </Button>
      </span>
      <EditorFoot dirty={draft !== null} label="Renames" error={error} onCancel={() => (setDraft(null), setError(null))} onSave={() => void save()} />
    </span>
  );
}

function ApiKey() {
  const check = useAutotagStatus(true, 60_000).data?.saucenao.keyCheck ?? null;
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');
  return (
    <ServerRow<{ set: boolean }> k="saucenao.api_key" title="API key" hint="Sends each image to saucenao.com. A new key is checked with one test search when you save it." format={(v) => (v?.set ? 'key set' : 'no key')}>
      {({ value, save, saving }) =>
        editing ? (
          <>
            <TextField label="New API key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} autoFocus style={{ width: 220 }} />
            <Button size="sm" onClick={() => (setEditing(false), setKey(''))}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!key.trim() || saving}
              onClick={async () => {
                if (await save(key.trim() as never)) {
                  setEditing(false);
                  setKey('');
                }
              }}
            >
              {saving ? 'Checking…' : 'Check and save'}
            </Button>
          </>
        ) : (
          <>
            <span className={cx(ps.value, value?.set && s.keySet)}>{keyStatusText(!!value?.set, check, formatDate)}</span>
            <Button size="sm" onClick={() => setEditing(true)}>
              {value?.set ? 'Replace' : 'Add key'}
            </Button>
            {value?.set && (
              <Button size="sm" variant="ghost" onClick={() => void save('' as never)}>
                Remove
              </Button>
            )}
          </>
        )
      }
    </ServerRow>
  );
}

function LimitRow({ k, title, hint, fallback }: { k: string; title: string; hint?: string; fallback: number }) {
  const id = `limit-${k}`;
  return (
    <ServerRow<number> k={k} title={title} hint={hint} htmlFor={id}>
      {({ value, save, error }) => (
        <SettingText
          id={id}
          label={title}
          value={String(value ?? fallback)}
          invalid={!!error}
          width={80}
          onSave={(text) => {
            const n = Number(text.trim());
            if (!text.trim() || !Number.isFinite(n)) return Promise.resolve(false);
            return save(n);
          }}
        />
      )}
    </ServerRow>
  );
}
