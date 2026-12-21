import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { get, post } from '@/api/client';
import { hasPrivilege, useCan, useInfo } from '@/api/queries';
import type { Paged, User } from '@/api/types';
import { Button, ErrorBox, IconButton, Select, Spinner, Switch, TextField } from '@/components/ui';
import { addSkipTags, DEFAULT_NAME_FORMAT, insertPart, NAME_PARTS, nameFormatProblem } from './importSettings';
import { date, GroupLabel, Row, ServerRow } from './parts';
import { useServerSettings } from './serverSettings';
import s from './SettingsPage.module.css';

interface GalleryDlStatus {
  version: string | null;
  installed: 'volume' | 'pinned' | 'system' | null;
  pinnedVersion: string | null;
  lastUpdate: string | null;
  lastCheck: string | null;
  lastError: string | null;
  autoUpdate: 'off' | 'start' | 'weekly';
  updating: boolean;
  configFile: string;
}

const AUTO_UPDATE: Record<GalleryDlStatus['autoUpdate'], string> = {
  off: 'Off',
  start: 'On every server start',
  weekly: 'Weekly',
};

/** The import folder, uploads from links (gallery-dl) and download names. */
export function ImportDownloads() {
  const can = useCan();
  const admin = can('server_settings:edit');
  // loaded once for every row below
  const settings = useServerSettings(admin);
  if (admin && settings.isPending) return <Spinner />;
  if (admin && settings.isError) return <ErrorBox error={settings.error} />;
  return (
    <>
      {admin && <ImportFolderRows />}
      <GroupLabel>Links from other sites</GroupLabel>
      {can('gallery_dl:manage') && <GalleryDl admin={admin} />}
      {admin && (
        <>
          <ServerRow<string[]> k="gallery_dl.skip_tags" title="Tags to skip" wide hint="Never taken from sites. Use * for any text, e.g. *_request. Tags already on items stay.">
            {({ value, save }) => <SkipTags value={value ?? []} onSave={save} />}
          </ServerRow>
          <ServerRow<boolean> k="gallery_dl.include_meta" title="Take meta tags" hint="highres, absurdres and the like, as Meta tags.">
            {({ value, save }) => <Switch aria-label="Take meta tags" checked={!!value} onChange={(v) => void save(v)} />}
          </ServerRow>
          <ServerRow<boolean> k="gallery_dl.import_description" title="Take the artist's comment as description" hint="Danbooru commentary, Pixiv and X captions, DeviantArt descriptions.">
            {({ value, save }) => <Switch aria-label="Take the artist's comment as description" checked={!!value} onChange={(v) => void save(v)} />}
          </ServerRow>
        </>
      )}
      {can('gallery_dl:manage') && <SiteLogins />}
      {admin && (
        <>
          <GroupLabel>Downloads</GroupLabel>
          <ServerRow<string> k="downloads.name_format" title="File name" wide hint="For single downloads and zip exports. Empty parts are left out with their separator.">
            {({ value, save }) => <NameFormatField value={value || DEFAULT_NAME_FORMAT} onSave={save} />}
          </ServerRow>
        </>
      )}
    </>
  );
}

function ImportFolderRows() {
  const info = useInfo().data;
  const settings = useServerSettings().data;
  const users = useQuery({
    queryKey: ['users', 'uploaders'],
    queryFn: () => get<Paged<User>>('/users/', { query: { query: 'sort:name', limit: 200, fields: 'name,rank' } }).then((r) => r.results),
  });
  const firstAdmin = users.data?.find((u) => u.rank === 'administrator')?.name;
  const uploaders = (users.data ?? []).filter((u) => hasPrivilege(info, u.rank, 'uploads:create'));
  const autotag = !!settings?.['import_folder.autotag']?.value;
  const saucenaoOn = !!info?.config.saucenaoEnabled;
  return (
    <>
      <GroupLabel>Import folder</GroupLabel>
      <ServerRow<boolean>
        k="import_folder.enabled"
        title="Watch the import folder"
        hint={
          <>
            Images dropped into the import folder are added to the Inbox. <Link to="/tools/import">Open Import folder page</Link>
          </>
        }
      >
        {({ value, save }) => <Switch aria-label="Watch the import folder" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      <ServerRow<string> k="import_folder.similar" title="Lookalikes" hint="An image that looks like one already in the library. Exact copies are never imported." htmlFor="srv-similar" format={(v) => (v === 'fail' ? "don't import" : 'import')}>
        {({ value, save }) => (
          <Select id="srv-similar" value={value === 'fail' ? 'fail' : 'import'} onChange={(e) => void save(e.target.value)}>
            <option value="import">Import and note it</option>
            <option value="fail">Don't import, move to failed/</option>
          </Select>
        )}
      </ServerRow>
      <ServerRow<boolean> k="import_folder.autotag" title="Auto-tag imported items">
        {({ value, save }) => <Switch aria-label="Auto-tag imported items" checked={!!value} onChange={(v) => void save(v)} />}
      </ServerRow>
      {autotag && (
        <ServerRow<boolean> k="import_folder.saucenao" title="Also look up on SauceNAO" hint={saucenaoOn ? 'After the tagger, for the source and artist.' : 'SauceNAO is off. Turn it on in Auto-tagging.'}>
          {({ value, save }) => <Switch aria-label="Also look up on SauceNAO" checked={!!value && saucenaoOn} disabled={!saucenaoOn} onChange={(v) => void save(v)} />}
        </ServerRow>
      )}
      <ServerRow<string | null> k="import_folder.user" title="Added by" htmlFor="srv-import-user" format={(v) => v || 'first administrator'}>
        {({ value, save }) => (
          <Select id="srv-import-user" value={value ?? ''} onChange={(e) => void save(e.target.value)}>
            <option value="">First administrator{firstAdmin ? ` (${firstAdmin})` : ''}</option>
            {value && !uploaders.some((u) => u.name.toLowerCase() === value.toLowerCase()) && <option value={value}>{value} (can't upload)</option>}
            {uploaders.map((u) => (
              <option key={u.name} value={u.name}>
                {u.name}
              </option>
            ))}
          </Select>
        )}
      </ServerRow>
    </>
  );
}

/** gallery-dl's version, updates and how often it updates itself. */
function GalleryDl({ admin }: { admin: boolean }) {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['galleryDl'], queryFn: () => get<GalleryDlStatus>('/gallery-dl') });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = status.data;
  if (status.isPending) return <Spinner />;
  if (status.error) return <ErrorBox error={status.error} />;
  const update = async () => {
    setBusy(true);
    setError(null);
    try {
      qc.setQueryData(['galleryDl'], await post<GalleryDlStatus>('/gallery-dl/update'));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      void qc.invalidateQueries({ queryKey: ['galleryDl'] });
    } finally {
      setBusy(false);
    }
  };
  const where =
    d?.installed === 'volume'
      ? `Updated copy${d.pinnedVersion ? ` (built-in: ${d.pinnedVersion})` : ''}`
      : d?.installed === 'pinned'
        ? 'Built into Pinako'
        : d?.installed === 'system'
          ? 'Installed on the server'
          : 'Not available';
  const checkButton = (
    <Button onClick={update} disabled={busy || d?.updating}>
      {busy || d?.updating ? 'Updating…' : 'Check for updates'}
    </Button>
  );
  const updated = `Last update: ${date(d?.lastUpdate ?? null)}, last check: ${date(d?.lastCheck ?? null)}.`;
  return (
    <>
      <Row title="gallery-dl" hint="Fetches post pages from Danbooru, Gelbooru, Pixiv, X and many more sites when you upload from a link.">
        <span className={s.value}>{d?.version ? `${d.version} · ${where}` : 'Not available'}</span>
      </Row>
      {admin ? (
        <ServerRow<string> k="gallery_dl.auto_update" title="Automatic updates" hint={updated} htmlFor="srv-auto-update" format={(v) => AUTO_UPDATE[v as GalleryDlStatus['autoUpdate']] ?? v}>
          {({ value, save }) => (
            <>
              {checkButton}
              <Select
                id="srv-auto-update"
                value={value || 'off'}
                onChange={async (e) => {
                  await save(e.target.value);
                  void qc.invalidateQueries({ queryKey: ['galleryDl'] });
                }}
              >
                {Object.entries(AUTO_UPDATE).map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </Select>
            </>
          )}
        </ServerRow>
      ) : (
        <Row title="Automatic updates" hint={updated}>
          {checkButton}
          <span className={s.value}>{AUTO_UPDATE[d?.autoUpdate ?? 'off']}</span>
        </Row>
      )}
      {(error || d?.lastError) && <ErrorBox error={error ?? `Last update failed: ${d?.lastError}`} />}
    </>
  );
}

function SiteLogins() {
  const status = useQuery({ queryKey: ['galleryDl'], queryFn: () => get<GalleryDlStatus>('/gallery-dl') });
  return (
    <Row title="Site logins" hint="Pixiv tokens, X cookies or a Gelbooru API key go into this file, in gallery-dl's own config format.">
      <code className={s.value}>{status.data?.configFile}</code>
    </Row>
  );
}

/** The skip list as chips with an add field, and its own Save / Cancel. */
function SkipTags({ value, onSave }: { value: string[]; onSave: (v: string[]) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const [input, setInput] = useState('');
  const list = draft ?? value;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(value);
  const add = () => {
    if (!input.trim()) return;
    setDraft(addSkipTags(list, input));
    setInput('');
  };
  return (
    <span className={s.wideField}>
      <span className={s.chips}>
        {list.map((t) => (
          <span key={t} className={s.chip}>
            {t}
            <IconButton label={`Remove ${t}`} size="sm" bare onClick={() => setDraft(list.filter((x) => x !== t))}>
              <X size={12} />
            </IconButton>
          </span>
        ))}
        <TextField
          label="Add a tag to skip"
          placeholder="Add a tag…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              add();
            }
          }}
          style={{ width: 160 }}
        />
      </span>
      {dirty && (
        <span className={s.editorFoot}>
          <span />
          <span className={s.listActions}>
            <Button size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                if (await onSave(list)) setDraft(null);
              }}
            >
              Save
            </Button>
          </span>
        </span>
      )}
    </span>
  );
}

/** The download file name format, with insert buttons and a preview on two real items. */
function NameFormatField({ value, onSave }: { value: string; onSave: (v: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value;
  const input = useRef<HTMLInputElement>(null);
  const problem = nameFormatProblem(text);
  const dirty = draft !== null && draft !== value;
  // the server builds the preview, so it always matches real downloads
  const [shown, setShown] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => setShown(text), 250);
    return () => clearTimeout(t);
  }, [text]);
  const preview = useQuery({
    queryKey: ['downloadNamePreview', shown],
    queryFn: () => get<{ results: { id: number; name: string }[] }>('/server-settings/download-name-preview', { query: { format: shown || DEFAULT_NAME_FORMAT } }).then((r) => r.results),
    enabled: !nameFormatProblem(shown),
    placeholderData: (prev) => prev,
  });
  const insert = (part: string) => {
    const el = input.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = insertPart(text, start, end, part);
    setDraft(next.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  };
  return (
    <span className={s.wideField}>
      <TextField ref={input} label="File name format" value={text} placeholder={DEFAULT_NAME_FORMAT} aria-invalid={!!problem || undefined} fieldClassName={problem ? s.invalid : undefined} onChange={(e) => setDraft(e.target.value)} />
      {problem && (
        <span className={s.fieldError} style={{ textAlign: 'left' }} role="alert">
          {problem}
        </span>
      )}
      <span className={s.parts}>
        Insert:
        {NAME_PARTS.map((p) => (
          <Button key={p} size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(p)}>
            <span className={s.mono}>{`{${p}}`}</span>
          </Button>
        ))}
      </span>
      <span className={s.editorFoot}>
        <span className={s.parts}>
          {preview.data?.length ? (
            <>
              Preview:
              {preview.data.map((r, i) => (
                <span key={r.id}>
                  {i > 0 && ' · '}item {r.id}: <span className={s.mono}>{r.name}</span>
                </span>
              ))}
            </>
          ) : (
            'Preview shows once the library has items.'
          )}
        </span>
        {dirty && (
          <span className={s.listActions}>
            <Button size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!!problem}
              onClick={async () => {
                if (await onSave(text.trim())) setDraft(null);
              }}
            >
              Save
            </Button>
          </span>
        )}
      </span>
    </span>
  );
}
