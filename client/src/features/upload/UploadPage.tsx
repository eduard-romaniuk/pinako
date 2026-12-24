import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, ChevronDown, ChevronRight, ExternalLink, Folder as FolderIcon, Globe, Link2, RotateCcw, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useCan, useFolders, useInfo, useMe } from '@/api/queries';
import { Button, cx, EmptyState, Select, Spinner, TextField } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { artBadgeOfFile } from '@/lib/artFiles';
import { formatBytes } from '@/lib/format';
import { TagInput } from '@/features/tags/TagInput';
import { TYPE_PREFIXES } from '@/features/tags/tagMeta';
import type { Folder, TagType } from '@/api/types';
import { buildTree, visibleNodes } from '@/shell/folderTree';
import { thumbSrc } from '@/lib/media';
import {
  ACCEPT,
  blockedGroups,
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

  const regular = visibleNodes(buildTree(folders.filter((f) => f.kind === 'folder')), new Set());
  const keepTree = can('folders:create');
  const groupOf = (it: QueuedFile) => (it.groupId ? groups.find((g) => g.id === it.groupId) : undefined);
  // Exact duplicates from a dropped folder are filed into their new folder.
  const pending = queue.filter((i) => i.status === 'ready' || (i.status === 'duplicate' && groupOf(i) && !groupOf(i)!.flat));
  const waiting = blockedGroups(groups, folders, options.folderId);
  const checking = queue.filter((i) => i.status === 'checking').length;
  const done = queue.filter((i) => i.status === 'done').length;
  const bytes = pending.reduce((n, i) => n + (i.size ?? 0), 0);

  const addUrl = () => {
    const links = linksIn(url);
    if (!links.length) return;
    links.forEach((l) => uploads.addUrl(l));
    setUrl('');
  };

  return (
    <Page width="column">
      <PageHeader title="Upload" />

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

      {can('uploads:create:from_url') && (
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
          placeholder="A post on Danbooru, Gelbooru, Pixiv, X… or an image link"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className={s.urlField}
        />
        <Button type="submit" disabled={!linksIn(url).length}>
          Fetch
        </Button>
        <span className={s.urlHint}>Post pages bring their tags, artist and source. Several links at once work too.</span>
      </form>
      )}

      <div className={s.options}>
        <label className={s.option}>
          <span className="section-label">Put into</span>
          <Select
            value={options.folderId ?? ''}
            onChange={(e) => uploads.setOptions({ folderId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Inbox (sort later)</option>
            {regular.map(({ folder, depth }) => (
              <option key={folder.id} value={folder.id}>
                {'  '.repeat(depth)}
                {folder.name}
              </option>
            ))}
          </Select>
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
        <div className={s.summary}>
          <span className={s.sub}>
            {pending.length} ready{bytes ? ` · ${formatBytes(bytes)}` : ''}
            {checking ? ` · checking ${checking}` : ''}
          </span>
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
      </div>

      {queue.length === 0 ? (
        <EmptyState title="Nothing to upload yet" />
      ) : (
        <ul className={s.queue}>
          {queue.map((it, i) => {
            const group = groupOf(it);
            if (!group) return <QueueRow key={it.id} entry={it} />;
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
      )}
    </Page>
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
function prefixTypes(tags: string[]): Map<string, TagType> {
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

function QueueRow({ entry: it, path }: { entry: QueuedFile; path?: string }) {
  const editable = it.status === 'ready' || it.status === 'checking' || (it.status === 'failed' && !it.error?.startsWith('Not an image') && !!it.token);
  const sources = it.sources ?? [];
  return (
    <li className={cx(s.row, path && s.treeRow, it.status === 'duplicate' && s.warnRow, it.similar.length > 0 && it.status === 'ready' && s.warnRow, it.status === 'failed' && s.failRow)}>
      <div className={s.thumb}>{it.preview ? <img src={it.preview} alt="" /> : it.file && artBadgeOfFile(it.file.name) ? <span className={s.artBadge}>{artBadgeOfFile(it.file.name)}</span> : <Link2 size={18} aria-hidden />}</div>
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

function Status({ entry: it, inTree }: { entry: QueuedFile; inTree: boolean }) {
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
          {(it.file || it.url) && it.error && !it.error.startsWith('Not an image') && (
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
