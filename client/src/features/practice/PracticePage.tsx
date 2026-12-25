import { useQuery } from '@tanstack/react-query';
import { Images, Loader2, Play, Search, SquareMousePointer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { get } from '@/api/client';
import { qk, useCan, useFolders } from '@/api/queries';
import { Button, Chip, cx, EmptyState, Segmented, Switch } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { Popover } from '@/components/ui/Popover';
import { toast } from '@/components/ui/Toast';
import { FolderGlyph } from '@/features/folders/FolderGlyph';
import { thumbSrc } from '@/lib/media';
import { useAccountPref } from '@/lib/accountPrefs';
import { loadImages, PREVIEW_COUNT, usePlans, useSourcePreview } from './api';
import { CountField, DurationField } from './DurationField';
import { formatDuration, formatTotal } from './duration';
import { EndScreen } from './EndScreen';
import {
  buildSlots,
  CLASSIC_PRESETS,
  DEFAULT_SETTINGS,
  MAX_POSES,
  STUDY_PRESETS,
  summarize,
  withDefaults,
  type MemoryMode,
  type MemorySettings,
  type PoseCount,
  type PracticeSettings,
  type SessionType,
} from './plan';
import { PlanEditor } from './PlanEditor';
import { makeRun } from './run';
import { SessionScreen } from './SessionScreen';
import { useSessionRunner } from './useSessionRunner';
import { PracticeTabs } from './PracticeTabs';
import { unlockAudio } from './sound';
import { ALL, emptyText, sourceFromParams, sourceLabel, sourceQuery, sourceToParams, type Source } from './source';
import { SourcePicker } from './SourcePicker';
import s from './Practice.module.css';

const TYPES: { value: SessionType; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'custom', label: 'Custom' },
  { value: 'relax', label: 'Relax' },
  { value: 'memory', label: 'Memory' },
];

const MEMORY_MODES: { value: MemoryMode; label: string }[] = [
  { value: 'flash', label: 'Flash' },
  { value: 'progressive', label: 'Progressive' },
];

const posesText = (n: number) => (n === 1 ? '1 pose' : `${n.toLocaleString('en-US')} poses`);
const imagesText = (n: number) => (n === 1 ? '1 image' : `${n.toLocaleString('en-US')} images`);

function useCount(query: string | null) {
  return useQuery({
    queryKey: qk.count(query ?? ''),
    enabled: query !== null,
    queryFn: () => get<{ total: number }>('/items/', { query: { query: query ?? '', limit: 1, fields: 'id' } }).then((r) => r.total),
    staleTime: 30_000,
  });
}

function SourceIcon({ source }: { source: Source }) {
  const folders = useFolders().data;
  if (source.kind === 'folder') return <FolderGlyph folder={folders?.find((f) => f.id === source.id) ?? { kind: 'folder' }} />;
  if (source.kind === 'search') return <Search size={15} aria-hidden />;
  if (source.kind === 'items') return <SquareMousePointer size={15} aria-hidden />;
  return <Images size={15} aria-hidden />;
}

function PoseCountField({ count, total, onChange }: { count: PoseCount; total: number | undefined; onChange: (count: PoseCount) => void }) {
  return (
    <div className={s.row}>
      <CountField label="Number of poses" value={count === 'all' ? Math.min(total ?? 20, MAX_POSES) : count} max={MAX_POSES} onChange={onChange} />
      <span className={s.or}>or</span>
      <Chip on={count === 'all'} onClick={() => onChange('all')}>
        All{total !== undefined ? ` (${total.toLocaleString('en-US')})` : ''}
      </Chip>
    </div>
  );
}

/**
 * Preset times as chips, and a field for any other time. With `onNoLimit`
 * a "No limit" chip stands for a null time.
 */
function TimeChips({ presets, seconds, onChange, onNoLimit, label }: { presets: number[]; seconds: number | null; onChange: (seconds: number) => void; onNoLimit?: () => void; label: string }) {
  const preset = seconds === null || presets.includes(seconds);
  const [custom, setCustom] = useState(!preset);
  return (
    <div className={s.row}>
      {presets.map((p) => (
        <Chip
          key={p}
          on={!custom && p === seconds}
          onClick={() => {
            setCustom(false);
            onChange(p);
          }}
        >
          {formatDuration(p)}
        </Chip>
      ))}
      {custom ? (
        <DurationField label={label} seconds={seconds ?? presets[0]!} onChange={onChange} className={s.customTime} autoFocus={preset} />
      ) : (
        <Chip onClick={() => setCustom(true)}>Custom…</Chip>
      )}
      {onNoLimit && (
        <Chip
          on={!custom && seconds === null}
          onClick={() => {
            setCustom(false);
            onNoLimit();
          }}
        >
          No limit
        </Chip>
      )}
    </div>
  );
}

/** The Practice page: pick a source and a session type, then draw. */
export function PracticePage() {
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const [lastSource, setLastSource] = useAccountPref<Source>('practice.source', ALL);
  const urlSource = useMemo(() => sourceFromParams(params), [params]);
  const source = urlSource ?? lastSource;
  useEffect(() => {
    if (!urlSource) setParams(sourceToParams(lastSource), { replace: true });
    else if (JSON.stringify(urlSource) !== JSON.stringify(lastSource)) setLastSource(urlSource);
  }, [urlSource, lastSource, setParams, setLastSource]);

  const [stored, setSettings] = useAccountPref<PracticeSettings>('practice.settings', DEFAULT_SETTINGS);
  const settings = useMemo(() => withDefaults(stored), [stored]);
  const update = (patch: Partial<PracticeSettings>) => setSettings({ ...settings, ...patch });
  const memory = settings.memory;
  const updateMemory = (patch: Partial<MemorySettings>) => update({ memory: { ...memory, ...patch } });

  const folders = useFolders();
  const query = sourceQuery(source, folders.data);
  const count = useCount(query);
  const total = count.data;
  const preview = useSourcePreview(query);
  const plans = usePlans(can('practice:use'));
  const planName = plans.data?.find((p) => p.id === settings.custom.planId)?.name;

  const [loading, setLoading] = useState<{ loaded: number; total: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const runner = useSessionRunner();
  // the images of the last run, so New session doesn't load them again
  const lastImages = useRef<{ key: string; images: Awaited<ReturnType<typeof loadImages>> } | null>(null);

  const slots = useMemo(() => buildSlots(settings, total ?? 0), [settings, total]);
  const summary = summarize(slots);
  const empty = total === 0;
  const fewer = total !== undefined && total > 0 && settings.type !== 'custom' && summary.poses > total;
  const customFewer = total !== undefined && total > 0 && settings.type === 'custom' && summary.poses > total;

  if (!can('practice:use')) return <EmptyState title="Drawing practice isn't available">Your account can't use drawing practice. Ask an administrator.</EmptyState>;

  const start = async () => {
    if (query === null || loading) return;
    unlockAudio();
    const key = JSON.stringify([query, summary.poses, settings.random]);
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      let images = lastImages.current?.key === key ? lastImages.current.images : null;
      // a random pick of part of the source is drawn again each session
      if (images && settings.random && images.length < (total ?? 0)) images = null;
      if (!images) {
        setLoading({ loaded: 0, total: total ?? 0 });
        images = await loadImages(query, summary.poses, settings.random, { signal: ctl.signal, onProgress: (loaded, all) => setLoading({ loaded, total: all }) });
        lastImages.current = { key, images };
      }
      if (!images.length) {
        toast(emptyText(source), 'error');
        return;
      }
      runner.start(makeRun(settings, images, planName));
    } catch (e) {
      if (!ctl.signal.aborted) toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setLoading(null);
    }
  };

  const label = sourceLabel(source, folders.data);
  const summaryText = [posesText(summary.poses), summary.breaks ? (summary.breaks === 1 ? '1 break' : `${summary.breaks} breaks`) : null].filter(Boolean).join(' · ');

  return (
    <Page width="column" as="div">
      <PageHeader title="Practice" tabs={<PracticeTabs />} />
      <div className={s.columns}>
        <div className={s.form}>
          <section className={s.section}>
            <h2 className={s.label}>Images from</h2>
            <div className={s.row}>
              <div className={s.sourceChip}>
                <SourceIcon source={source} />
                <span>
                  {label.kind}
                  {label.name && (
                    <>
                      : <strong>{label.name}</strong>
                    </>
                  )}
                  {label.detail && <span className={s.muted}> · {label.detail}</span>}
                  {total !== undefined && <span className={s.muted}> · {imagesText(total)}</span>}
                </span>
              </div>
              <Popover trigger={({ toggle, open }) => <button type="button" className={s.link} onClick={toggle} aria-expanded={open}>Change</button>}>
                {(close) => (
                  <SourcePicker
                    source={source}
                    onPick={(next) => {
                      close();
                      setParams(sourceToParams(next));
                    }}
                  />
                )}
              </Popover>
            </div>
          </section>

          <section className={s.section}>
            <h2 className={s.label}>Session type</h2>
            <Segmented label="Session type" options={TYPES} value={settings.type} onChange={(type) => update({ type })} />
          </section>

          {settings.type === 'classic' && (
            <>
              <section className={s.section}>
                <h2 className={s.label}>Time per pose</h2>
                <TimeChips presets={CLASSIC_PRESETS} label="Custom time per pose" seconds={settings.classic.seconds} onChange={(seconds) => update({ classic: { ...settings.classic, seconds } })} />
              </section>
              <section className={s.section}>
                <h2 className={s.label}>Number of poses</h2>
                <PoseCountField count={settings.classic.count} total={total} onChange={(c) => update({ classic: { ...settings.classic, count: c } })} />
              </section>
            </>
          )}
          {settings.type === 'custom' && (
            <section className={s.section}>
              <PlanEditor steps={settings.custom.steps} planId={settings.custom.planId} onChange={(steps, planId) => update({ custom: { steps, planId } })} />
            </section>
          )}
          {settings.type === 'relax' && (
            <section className={s.section}>
              <h2 className={s.label}>Number of poses</h2>
              <PoseCountField count={settings.relax.count} total={total} onChange={(c) => update({ relax: { count: c } })} />
            </section>
          )}

          {settings.type === 'memory' && (
            <>
              <section className={s.section}>
                <h2 className={s.label}>Mode</h2>
                <Segmented label="Memory mode" options={MEMORY_MODES} value={memory.mode} onChange={(mode) => updateMemory({ mode })} />
                <p className={s.hint}>
                  {memory.mode === 'flash' ? 'The image shows for the study time, then hides while you draw from memory.' : 'The image blurs away over the study time, then hides while you draw from memory.'}
                </p>
              </section>
              <section className={s.section}>
                <h2 className={s.label}>Study time</h2>
                <TimeChips presets={STUDY_PRESETS} label="Custom study time" seconds={memory.study} onChange={(study) => updateMemory({ study })} />
              </section>
              <section className={s.section}>
                <h2 className={s.label}>Drawing time</h2>
                <TimeChips presets={CLASSIC_PRESETS} label="Custom drawing time" seconds={memory.draw} onChange={(draw) => updateMemory({ draw })} onNoLimit={() => updateMemory({ draw: null })} />
              </section>
              <section className={s.section}>
                <h2 className={s.label}>Number of poses</h2>
                <PoseCountField count={memory.count} total={total} onChange={(count) => updateMemory({ count })} />
              </section>
            </>
          )}

          <section className={s.section}>
            <h2 className={s.label}>Options</h2>
            <div className={s.options}>
              <label className={s.switchRow}>
                <Switch checked={settings.random} onChange={(random) => update({ random })} /> Random order
              </label>
              <label className={s.switchRow}>
                <Switch checked={settings.autoFlip} onChange={(autoFlip) => update({ autoFlip })} /> Auto-flip <span className={s.muted}>(mirror at random)</span>
              </label>
              {settings.type === 'memory' && (
                <>
                  <label className={s.switchRow}>
                    <Switch checked={memory.compare} onChange={(compare) => updateMemory({ compare })} /> Show the image again after drawing
                  </label>
                  <label className={s.switchRow}>
                    <Switch checked={memory.peek} onChange={(peek) => updateMemory({ peek })} /> Allow peeking <span className={cx(s.muted, 'key-hint')}>(hold Q while drawing)</span>
                  </label>
                </>
              )}
            </div>
          </section>

          <footer className={s.footer}>
            <div>
              <div className={s.summary}>
                {summaryText}
                {summary.seconds !== null ? (
                  <>
                    {' · '}
                    <strong>{formatTotal(summary.seconds)}</strong>
                  </>
                ) : (
                  <span className={s.muted}> · no timer</span>
                )}
              </div>
              {empty && <div className={s.warnText}>{emptyText(source)}</div>}
              {(fewer || customFewer) && <div className={s.hint}>Only {imagesText(total!)} here, so some will come up again.</div>}
            </div>
            <Button variant="primary" className={s.start} disabled={empty || total === undefined || summary.poses === 0 || !!loading} onClick={start} icon={loading ? <Loader2 size={15} className={s.spin} aria-hidden /> : <Play size={14} fill="currentColor" aria-hidden />}>
              {loading ? (loading.total > 100 ? `Loading ${loading.loaded.toLocaleString('en-US')} / ${loading.total.toLocaleString('en-US')}` : 'Loading…') : 'Start session'}
            </Button>
          </footer>
        </div>

        <aside className={s.preview}>
          <h2 className={s.label}>Source preview</h2>
          <div className={s.previewGrid}>
            {(preview.data?.results ?? []).map((item) => (
              <img key={item.id} className="tile-edge" src={thumbSrc(item.thumbnailUrl)} alt="" loading="lazy" />
            ))}
            {preview.data && preview.data.results.length === 0 && <div className={cx(s.previewEmpty)}>Nothing here yet</div>}
          </div>
          {preview.data && total !== undefined && total > 0 && (
            <p className={s.hint}>
              Showing {Math.min(PREVIEW_COUNT, total)} of {total.toLocaleString('en-US')}
              {settings.random ? ' · random order picks from all of them' : ''}
            </p>
          )}
        </aside>
      </div>

      {runner.run && <SessionScreen run={runner.run} onEnd={runner.end} onLeave={runner.leave} />}
      {runner.done && (
        <EndScreen
          run={runner.done.run}
          result={runner.done.result}
          sessionId={runner.done.sessionId}
          onDone={runner.closeDone}
          onAgain={() => {
            void start();
          }}
        />
      )}
    </Page>
  );
}
