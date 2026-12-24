import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Camera, Check, ChevronDown, ChevronRight, ExternalLink, FileImage, Folder as FolderIcon, Globe, Image as ImageIcon, Link2, RotateCcw, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router';
import { useCan, useFolders, useInfo, useMe } from '@/api/queries';
import { Button, cx, EmptyState, MiddleEllipsis, Select, Spinner, TextField } from '@/components/ui';
import { ContextMenu, type MenuItem } from '@/components/ui/ContextMenu';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { artBadgeOfFile } from '@/lib/artFiles';
import { formatBytes } from '@/lib/format';
import { TagInput } from '@/features/tags/TagInput';
import { TYPE_PREFIXES } from '@/features/tags/tagMeta';
import type { Folder, TagType } from '@/api/types';
import { buildTree, visibleNodes } from '@/shell/folderTree';
import { useIsPhone, useIsTouch } from '@/lib/device';
import { thumbSrc } from '@/lib/media';
import { useVisibleArea } from '@/lib/visibleArea';
import {
  ACCEPT,
  TOUCH_ACCEPT,
  blockedGroups,
  canRetry,
  filesFromDrop,
  filesFromPicker,
  hasFiles,
  linksIn,
  planGroup,
  uploads,
  urlLabel,
  useUploads,
  type QueuedFile,
  type UploadGroup,
} from './store';
import s from './UploadPage.module.css';

export function UploadPage() {
  const can = useCan();
  const phone = useIsPhone();
  const touch = useIsTouch();
  const { queue, groups, options, running } = useUploads();
  const qc = useQueryClient();
  const folders = useFolders().data ?? [];
  const saucenaoOn = useInfo().data?.config.saucenaoEnabled ?? false;
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [over, setOver] = useState(false);
  const canFetch = useRef(false);
  canFetch.current = can('uploads:create:from_url');

  // Paste images straight onto this page (the shell handles other pages),
  // or a link anywhere outside a text field.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        uploads.addFiles(files);
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable="true"]')) return;
      const links = linksIn(e.clipboardData?.getData('text/plain') ?? '');
      if (links.length && canFetch.current) {
        e.preventDefault();
        links.forEach((l) => uploads.addUrl(l));
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const me = useMe();
  if (me.isPending) return <Spinner />;
  if (!can('items:create')) return <Navigate to="/" replace />;

  const keepTree = can('folders:create');
  const groupOf = (it: QueuedFile) => (it.groupId ? groups.find((g) => g.id === it.groupId) : undefined);
  // Exact duplicates from a dropped folder are filed into their new folder.
  const pending = queue.filter((i) => i.status === 'ready' || (i.status === 'duplicate' && groupOf(i) && !groupOf(i)!.flat));
  const waiting = blockedGroups(groups, folders, options.folderId);
  const checking = queue.filter((i) => i.status === 'checking').length;
  const done = queue.filter((i) => i.status === 'done').length;
  const failed = queue.filter(canRetry).length;
  const bytes = pending.reduce((n, i) => n + (i.size ?? 0), 0);

  const addUrl = () => {
    const links = linksIn(url);
    if (!links.length) return;
    links.forEach((l) => uploads.addUrl(l));
    setUrl('');
  };

  const ready = `${pending.length} ready${bytes ? ` · ${formatBytes(bytes)}` : ''}${checking ? ` · checking ${checking}` : ''}`;
  const retryAll = (
    <Button variant="ghost" size="sm" onClick={() => uploads.retryAll()}>
      Retry all {failed}
    </Button>
  );

  const summary = (
    <div className={s.summary}>
      <span className={s.sub}>{ready}</span>
      {touch && failed > 1 && retryAll}
      {done > 0 && (
        <Button variant="ghost" size="sm" onClick={() => uploads.clearFinished()}>
          Clear uploaded
        </Button>
      )}
      {waiting[0] && !running && <span className={s.waiting}>Choose what to do with “{waiting[0].name}” first</span>}
      <Button variant="primary" disabled={!pending.length || running || waiting.length > 0} onClick={() => uploads.uploadAll(qc, folders)}>
        {running ? 'Uploading…' : pending.length > 1 ? `Upload all ${pending.length}` : 'Upload'}
      </Button>
    </div>
  );

  const choose = touch ? (
    <TouchPicker />
  ) : (
    <div
      // Once files are queued it shrinks to one row, so the queue starts near the top.
      className={cx(s.drop, queue.length > 0 && s.dropCompact, over && s.over)}
      onDragOver={(e) => {
        if (!hasFiles(e.dataTransfer) && !(canFetch.current && hasLink(e.dataTransfer))) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        if (!hasFiles(e.dataTransfer)) {
          // A link or image dragged from another browser tab
          const links = canFetch.current ? linksIn(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')) : [];
          if (!links.length) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          links.forEach((l) => uploads.addUrl(l));
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        uploads.addDropped(await filesFromDrop(e.dataTransfer), keepTree);
      }}
    >
      <Upload size={queue.length > 0 ? 20 : 32} strokeWidth={1.6} aria-hidden className={s.dropIcon} />
      <div className={s.dropTitle}>{queue.length > 0 ? 'Drop more images, a folder or a link' : 'Drop images, a folder or a link here'}</div>
      {queue.length === 0 && <div className={cx(s.dropSub, 'key-hint')}>You can also drop files anywhere in Pinako, or paste an image with Ctrl+V.</div>}
      <div className={s.pick}>
        <Button onClick={() => fileInput.current?.click()}>Choose files</Button>
        <Button onClick={() => folderInput.current?.click()}>Choose folder</Button>
      </div>
      <input
        ref={folderInput}
        type="file"
        hidden
        {...{ webkitdirectory: '' }}
        onChange={(e) => {
          uploads.addDropped(filesFromPicker(e.target.files ?? []), keepTree);
          e.target.value = '';
        }}
      />
    </div>
  );

  const link = can('uploads:create:from_url') && (
    <form
      className={s.urlRow}
      onSubmit={(e) => {
        e.preventDefault();
        addUrl();
      }}
    >
      <TextField
        label="Or add from a link"
        showLabel
        icon={<Link2 size={14} aria-hidden />}
        placeholder={phone ? 'Page or image link' : 'A post on Danbooru, Gelbooru, Pixiv, X… or an image link'}
        inputMode="url"
        enterKeyHint="go"
        autoCapitalize="off"
        autoComplete="off"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        className={s.urlField}
      />
      <Button type="submit" disabled={!linksIn(url).length}>
        {phone ? 'Add' : 'Fetch'}
      </Button>
      <span className={s.urlHint}>Post pages bring their tags, artist and source. Several links at once work too.</span>
    </form>
  );

  const settings = (
    <div className={s.options}>
      <label className={s.option}>
        <span className="section-label">Put into</span>
        <FolderSelect value={options.folderId} onChange={(folderId) => uploads.setOptions({ folderId })} />
      </label>
      <div className={cx(s.option, s.common)}>
        <span className="section-label">Tags for every file</span>
        <TagInput label="Tags for every file" value={options.commonTags} onChange={(commonTags) => uploads.setOptions({ commonTags })} implications="client" />
      </div>
      {can('items:autotag') && (
        <div className={cx(s.option, s.autotag)}>
          <span className="section-label">Auto-tagging</span>
          <label className={s.check}>
            <input type="checkbox" checked={options.autotag} onChange={(e) => uploads.setOptions({ autotag: e.target.checked })} />
            Auto-tag after upload
          </label>
          {saucenaoOn && (
            <label className={cx(s.check, s.subCheck)}>
              <input
                type="checkbox"
                checked={options.saucenao}
                disabled={!options.autotag}
                onChange={(e) => uploads.setOptions({ saucenao: e.target.checked })}
              />
              Also look up on SauceNAO
            </label>
          )}
        </div>
      )}
      {!phone && summary}
    </div>
  );

  const list = queue.length > 0 && (
    <ul className={s.queue}>
      {queue.map((it, i) => {
        const group = groupOf(it);
        if (!group) return phone ? <PhoneRow key={it.id} entry={it} /> : <QueueRow key={it.id} entry={it} />;
        // A dropped folder renders once, where its first file is.
        if (queue.findIndex((x) => x.groupId === group.id) !== i) return null;
        return (
          <GroupBlock
            key={group.id}
            group={group}
            files={queue.filter((x) => x.groupId === group.id)}
            folders={folders}
            parent={options.folderId}
            running={running}
          />
        );
      })}
    </ul>
  );

  const filePicker = !touch && (
    <input
      ref={fileInput}
      type="file"
      multiple
      accept={ACCEPT.join(',')}
      hidden
      onChange={(e) => {
        uploads.addFiles([...(e.target.files ?? [])]);
        e.target.value = '';
      }}
    />
  );

  if (phone) {
    const broken = queue.filter((i) => i.status === 'failed').length;
    const counts = [
      pending.length && `${pending.length} ready`,
      checking && `checking ${checking}`,
      broken && `${broken} failed`,
      done && `${done} uploaded`,
    ].filter(Boolean);
    return (
      <PhoneFrame>
        <PageHeader title="Upload" />
        {choose}
        {filePicker}
        {link}
        {list && (
          <section className={s.phoneQueue} aria-label="Files">
            <div className={s.queueHead}>
              <span className="section-label" role="status">
                {counts.join(' · ')}
              </span>
              {failed > 1 && retryAll}
              {done > 0 && (
                <Button variant="ghost" size="sm" onClick={() => uploads.clearFinished()}>
                  Clear uploaded
                </Button>
              )}
            </div>
            {list}
          </section>
        )}
        {settings}
        <UploadBar>
          {waiting[0] && !running && <span className={s.waiting}>Choose what to do with “{waiting[0].name}” first</span>}
          <Button
            variant="primary"
            className={s.uploadButton}
            icon={<Upload size={20} strokeWidth={1.8} aria-hidden />}
            disabled={!pending.length || running || waiting.length > 0}
            onClick={() => uploads.uploadAll(qc, folders)}
          >
            {running ? 'Uploading…' : pending.length ? `Upload ${pending.length} ${pending.length === 1 ? 'image' : 'images'}` : 'Upload'}
          </Button>
        </UploadBar>
      </PhoneFrame>
    );
  }

  return (
    <Page width="column">
      <PageHeader title="Upload" />
      {choose}
      {filePicker}
      {link}
      {settings}
      {list || <EmptyState title="Nothing to upload yet" />}
    </Page>
  );
}

/** Where new items go: the Inbox or one of the folders. */
export function FolderSelect({ value, onChange }: { value: number | null; onChange: (folderId: number | null) => void }) {
  const folders = useFolders().data ?? [];
  const regular = visibleNodes(buildTree(folders.filter((f) => f.kind === 'folder')), new Set());
  return (
    <Select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
      <option value="">Inbox (sort later)</option>
      {regular.map(({ folder, depth }) => (
        <option key={folder.id} value={folder.id}>
          {'  '.repeat(depth)}
          {folder.name}
        </option>
      ))}
    </Select>
  );
}

/** Above the keyboard at least this much (px) of the window is hidden; less is the address bar moving. */
const KEYBOARD = 100;
/** With less room (px) than this above the keyboard, as on a phone held sideways, the Upload button waits until it closes. */
const CRAMPED = 260;

/**
 * The page on the phone layout. The keyboard covers its lower part, and the
 * Upload button stands on the keyboard: a field being typed in moves up under
 * the top bar, so that it and its suggestions show between the two.
 */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const area = useVisibleArea();
  const covered = area?.bottom ?? 0;
  const typing = covered > KEYBOARD;
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!typing) return;
    const bring = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && frame.current?.contains(el) && el.matches('input:not([type=checkbox]), textarea')) el.scrollIntoView({ block: 'start' });
    };
    bring();
    document.addEventListener('focusin', bring);
    return () => document.removeEventListener('focusin', bring);
  }, [typing]);

  return (
    <div ref={frame} className={cx(s.phone, typing && area!.height < CRAMPED && s.cramped)} style={{ '--covered': `${covered}px`, '--typing-room': typing ? `${area!.height}px` : '0px' } as CSSProperties}>
      <Page width="column">{children}</Page>
    </div>
  );
}

/** The Upload button, always in reach at the bottom of the phone layout. */
export function UploadBar({ children }: { children: ReactNode }) {
  return (
    <div className={s.uploadBar} data-upload-bar>
      {children}
    </div>
  );
}

/** Touch: one button that asks where the images are, each with Android's own picker. */
function TouchPicker() {
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const add = (e: ChangeEvent<HTMLInputElement>) => {
    uploads.addFiles([...(e.target.files ?? [])]);
    e.target.value = '';
  };
  const items: MenuItem[] = [
    { label: 'Gallery', icon: <ImageIcon size={16} aria-hidden />, onSelect: () => gallery.current?.click() },
    { label: 'Camera', icon: <Camera size={16} aria-hidden />, onSelect: () => camera.current?.click() },
    { label: 'Files', icon: <FileImage size={16} aria-hidden />, onSelect: () => files.current?.click() },
  ];
  return (
    <>
      <Button
        className={s.choose}
        icon={<ImageIcon size={20} strokeWidth={1.8} aria-hidden />}
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.left, y: r.bottom + 4 });
        }}
      >
        Choose photos or files
      </Button>
      <input ref={gallery} type="file" multiple accept={TOUCH_ACCEPT.gallery} hidden onChange={add} />
      <input ref={camera} type="file" accept={TOUCH_ACCEPT.camera} capture="environment" hidden onChange={add} />
      <input ref={files} type="file" multiple accept={TOUCH_ACCEPT.files} hidden onChange={add} />
      {at && <ContextMenu at={at} label="Choose from" items={items} onClose={() => setAt(null)} />}
    </>
  );
}

const hasLink = (dt: DataTransfer | null) => !!dt && [...dt.types].some((t) => t === 'text/uri-list');

const SITE_LABEL: Record<string, string> = {
  danbooru: 'Danbooru',
  gelbooru: 'Gelbooru',
  safebooru: 'Safebooru',
  pixiv: 'Pixiv',
  twitter: 'X',
  yandere: 'yande.re',
  konachan: 'Konachan',
};
const siteLabel = (site: string) => SITE_LABEL[site] ?? site.charAt(0).toUpperCase() + site.slice(1);

/** Colour prefixed tags (`artist:name`) by their type. */
export function prefixTypes(tags: string[]): Map<string, TagType> {
  const map = new Map<string, TagType>();
  for (const t of tags) {
    const colon = t.indexOf(':');
    const type = colon > 0 ? TYPE_PREFIXES[t.slice(0, colon).toLowerCase()] : undefined;
    if (type) map.set(t.toLowerCase(), type);
  }
  return map;
}

function GroupBlock({
  group,
  files,
  folders,
  parent,
  running,
}: {
  group: UploadGroup;
  files: QueuedFile[];
  folders: Folder[];
  parent: number | null;
  running: boolean;
}) {
  const plan = planGroup(group, folders, parent);
  const parentPath = folderPath(folders, parent);
  const dirs = new Set(files.filter((f) => f.dir?.length).map((f) => f.dir!.join('/'))).size;
  const busy = files.some((f) => f.status === 'uploading');
  const where = parent === null ? 'at the top level' : `in ${parentPath}`;
  return (
    <li className={s.group}>
      <div className={s.groupHead}>
        <div className={s.groupTitle}>
          <button
            type="button"
            className={s.collapse}
            aria-expanded={!group.collapsed}
            aria-label={group.collapsed ? `Show the files in ${group.name}` : `Hide the files in ${group.name}`}
            onClick={() => uploads.setGroup(group.id, { collapsed: !group.collapsed })}
          >
            {group.collapsed ? <ChevronRight size={15} aria-hidden /> : <ChevronDown size={15} aria-hidden />}
          </button>
          <FolderIcon size={15} aria-hidden className={s.groupIcon} />
          <span className={s.groupName}>{group.name}</span>
          <span className={s.meta}>
            {group.flat ? `→ ${parentPath || 'Inbox'}` : `→ ${[parentPath, plan.rootName].filter(Boolean).join(' / ')}`} · {files.length}{' '}
            {files.length === 1 ? 'image' : 'images'}
            {!group.flat && dirs > 0 ? ` in ${dirs} ${dirs === 1 ? 'subfolder' : 'subfolders'}` : ''}
          </span>
          <button
            type="button"
            className={s.remove}
            aria-label={`Remove the folder ${group.name}`}
            onClick={() => uploads.removeGroup(group.id)}
            disabled={busy}
          >
            <X size={14} aria-hidden />
          </button>
        </div>
        {group.flat && <span className={s.meta}>You can't create folders, so these files go into “Put into” without their folders.</span>}
        {plan.clash && (
          <fieldset className={s.clash} disabled={running}>
            <legend>
              A {plan.clash.canMerge ? 'folder' : 'smart folder'} named “{plan.clash.folder.name}” already exists {where}.
            </legend>
            <div className={s.clashChoices}>
              {plan.clash.canMerge && (
                <label className={s.check}>
                  <input type="radio" name={`clash-${group.id}`} checked={plan.choice === 'merge'} onChange={() => uploads.setGroup(group.id, { choice: 'merge' })} />
                  Merge into it
                </label>
              )}
              <label className={s.check}>
                <input type="radio" name={`clash-${group.id}`} checked={plan.choice === 'new'} onChange={() => uploads.setGroup(group.id, { choice: 'new' })} />
                Upload as a new folder named
              </label>
              <TextField
                label="New folder name"
                fieldClassName={s.clashName}
                value={group.newName ?? plan.suggested}
                onFocus={() => plan.clash!.canMerge && uploads.setGroup(group.id, { choice: 'new' })}
                onChange={(e) => uploads.setGroup(group.id, { choice: 'new', newName: e.target.value })}
              />
            </div>
          </fieldset>
        )}
      </div>
      {!group.collapsed && (
        <ul className={s.queue}>
          {files.map((it) => (
            <QueueRow key={it.id} entry={it} path={group.flat ? undefined : [plan.rootName, ...(it.dir ?? [])].join(' / ')} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** "Art / Refs" for a folder id, or '' for the top level. */
function folderPath(folders: Folder[], id: number | null): string {
  const names: string[] = [];
  for (let at = id; at !== null; ) {
    const f = folders.find((x) => x.id === at);
    if (!f) break;
    names.unshift(f.name);
    at = f.parent;
  }
  return names.join(' / ');
}

function Thumb({ entry: it }: { entry: QueuedFile }) {
  const badge = it.file && artBadgeOfFile(it.file.name);
  return <div className={s.thumb}>{it.preview ? <img src={it.preview} alt="" /> : badge ? <span className={s.artBadge}>{badge}</span> : <Link2 size={18} aria-hidden />}</div>;
}

const isEditable = (it: QueuedFile) =>
  it.status === 'ready' || it.status === 'checking' || (it.status === 'failed' && !it.error?.startsWith('Not an image') && !!it.token);

/** A file's sources, tags and description. */
function RowDetails({ entry: it }: { entry: QueuedFile }) {
  const editable = isEditable(it);
  const sources = it.sources ?? [];
  return (
    <>
      {sources.length > 0 && (
        <div className={s.sources}>
          {sources.map((src) => (
            <a key={src} href={src} target="_blank" rel="noreferrer" title={src}>
              <ExternalLink size={11} aria-hidden /> {urlLabel(src)}
            </a>
          ))}
        </div>
      )}
      {editable ? (
        <TagInput
          label={`Tags for ${it.name}`}
          value={it.tags}
          types={prefixTypes(it.tags)}
          onChange={(t) => uploads.setTags(it.id, t)}
          placeholder="Add tags, e.g. artist:name series:name"
          implications="client"
        />
      ) : it.status === 'fetching' ? null : (
        <span className={s.meta}>{it.tags.join(' ')}</span>
      )}
      {it.description !== undefined && (
        <details className={s.description}>
          <summary>Description from the site</summary>
          {editable ? (
            <textarea
              aria-label={`Description for ${it.name}`}
              value={it.description}
              rows={Math.min(8, Math.max(2, it.description.split('\n').length))}
              onChange={(e) => uploads.setDescription(it.id, e.target.value)}
            />
          ) : (
            <p>{it.description}</p>
          )}
        </details>
      )}
    </>
  );
}

/** A file on the phone layout: its name and state; a tap opens its tags and description. */
export function PhoneRow({ entry: it }: { entry: QueuedFile }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const opens = isEditable(it);
  const plain = it.status === 'ready' && !it.similar.length;
  const facts = [it.size ? formatBytes(it.size) : '', it.site ? siteLabel(it.site) : '', it.tags.length ? `${it.tags.length} ${it.tags.length === 1 ? 'tag' : 'tags'}` : ''].filter(Boolean);
  return (
    <li className={s.phoneRow}>
      <Thumb entry={it} />
      <div className={s.phoneMain}>
        {opens ? (
          <button type="button" className={s.phoneName} aria-expanded={open} aria-controls={id} aria-label={`${it.name}, tags and details`} onClick={() => setOpen(!open)}>
            <MiddleEllipsis text={it.name} />
            {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
          </button>
        ) : (
          <span className={s.phoneName}>
            <MiddleEllipsis text={it.name} />
          </span>
        )}
        {plain ? <span className={s.meta}>{facts.join(' · ') || 'Ready'}</span> : <div className={s.status}><Status entry={it} inTree={false} /></div>}
      </div>
      <button type="button" className={s.remove} aria-label={`Remove ${it.name}`} onClick={() => uploads.remove(it.id)} disabled={it.status === 'uploading'}>
        <X size={20} aria-hidden />
      </button>
      {opens && open && (
        <div id={id} className={s.phoneDetails}>
          <RowDetails entry={it} />
        </div>
      )}
    </li>
  );
}

function QueueRow({ entry: it, path }: { entry: QueuedFile; path?: string }) {
  return (
    <li className={cx(s.row, path && s.treeRow, it.status === 'duplicate' && s.warnRow, it.similar.length > 0 && it.status === 'ready' && s.warnRow, it.status === 'failed' && s.failRow)}>
      <Thumb entry={it} />
      <div className={s.rowMain}>
        <div className={s.rowHead}>
          {it.site && (
            <span className={s.site}>
              <Globe size={11} aria-hidden /> {siteLabel(it.site)}
            </span>
          )}
          <span className={s.name} title={it.url ?? it.name}>
            {it.name}
          </span>
          <span className={s.meta}>
            {it.width ? `${it.width} × ${it.height}` : ''}
            {it.width && it.size ? ' · ' : ''}
            {it.size ? formatBytes(it.size) : ''}
          </span>
        </div>
        <RowDetails entry={it} />
      </div>
      {path && (
        <span className={s.pathChip} title={path}>
          {path}
        </span>
      )}
      <div className={s.status}>
        <Status entry={it} inTree={!!path} />
      </div>
      <button type="button" className={s.remove} aria-label={`Remove ${it.name}`} onClick={() => uploads.remove(it.id)} disabled={it.status === 'uploading'}>
        <X size={14} aria-hidden />
      </button>
    </li>
  );
}

export function Status({ entry: it, inTree }: { entry: QueuedFile; inTree: boolean }) {
  switch (it.status) {
    case 'fetching':
      return (
        <>
          <span className={s.info}>Fetching from the site…</span>
          <Progress value={0} busy />
        </>
      );
    case 'checking':
      return (
        <>
          <span className={s.info}>{it.progress < 1 && it.progress > 0.001 ? `Preparing ${Math.round(it.progress * 100)}%` : 'Checking library…'}</span>
          <Progress value={it.progress} />
        </>
      );
    case 'uploading':
      return (
        <>
          <span className={s.info}>{it.progress > 0 ? `Uploading ${Math.round(it.progress * 100)}%` : 'Uploading…'}</span>
          <Progress value={it.progress} />
        </>
      );
    case 'done':
      return it.filedExisting ? (
        <span className={s.ok}>
          <Check size={14} aria-hidden /> Already in library, filed <Link to={`/item/${it.itemId}`}>#{it.itemId}</Link> here
        </span>
      ) : (
        <span className={s.ok}>
          <Check size={14} aria-hidden /> Added as <Link to={`/item/${it.itemId}`}>#{it.itemId}</Link>
        </span>
      );
    case 'duplicate':
      return (
        <span className={s.warn}>
          Already in library: <Link to={`/item/${it.exact!.id}`}>#{it.exact!.id}</Link>
          {inTree ? ', will be filed here too' : ''}
        </span>
      );
    case 'failed':
      return (
        <>
          <span className={s.fail}>{it.error}</span>
          {canRetry(it) && (
            <Button size="sm" variant="ghost" icon={<RotateCcw size={13} aria-hidden />} onClick={() => uploads.retry(it.id)}>
              Retry
            </Button>
          )}
        </>
      );
    default:
      return it.similar.length ? (
        <span className={s.warn}>
          <AlertTriangle size={13} aria-hidden /> Looks similar to{' '}
          {it.similar.map((m, i) => (
            <span key={m.item.id} className={s.similar}>
              {i > 0 && ', '}
              <Link to={`/item/${m.item.id}`} title={`${m.score}% alike`}>
                <img src={thumbSrc(m.item.thumbnailUrl)} alt="" />#{m.item.id} ({m.score}%)
              </Link>
            </span>
          ))}
        </span>
      ) : (
        <span className={s.ok}>Ready</span>
      );
  }
}

function Progress({ value, busy }: { value: number; busy?: boolean }) {
  return (
    <span className={cx(s.bar, busy && s.busy)} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={busy ? undefined : Math.round(value * 100)}>
      <span style={busy ? undefined : { width: `${Math.max(2, value * 100)}%` }} />
    </span>
  );
}
