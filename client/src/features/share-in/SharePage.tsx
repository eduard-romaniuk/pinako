import { useQueryClient } from '@tanstack/react-query';
import { Check, Download, Link2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useCan, useFolders, useMe } from '@/api/queries';
import { Button, buttonClass, cx, EmptyState, Spinner } from '@/components/ui';
import { Page, PageHeader } from '@/components/ui/PageHeader';
import { BarButton, PhoneBar } from '@/components/ui/PhoneBar';
import { TagInput } from '@/features/tags/TagInput';
import { isHeld } from '@/features/upload/keep';
import { canRetry, uploads, urlLabel, useUploads, type QueuedFile } from '@/features/upload/store';
import { FolderSelect, PhoneFrame, PhoneRow, prefixTypes, Status, UploadBar } from '@/features/upload/UploadPage';
import { artBadgeOfFile } from '@/lib/artFiles';
import { useIsPhone } from '@/lib/device';
import { forgetShare, readShare } from './received';
import s from './SharePage.module.css';

/** "Save to Pinako": what another app shared, where it goes and its tags. */
export function SharePage() {
  const [params] = useSearchParams();
  const id = params.get('id');
  const me = useMe();
  const can = useCan();
  if (me.isPending) return <Spinner />;
  if (!can('items:create')) return <Nothing title="Your account can't add images">Ask the administrator of this library.</Nothing>;
  if (params.has('missed')) return <Nothing title="That share didn't arrive">Share it to Pinako once more.</Nothing>;
  if (!id) return <Nothing title="Nothing to save" />;
  // keyed: a second share starts over
  return <Share key={id} id={id} canFetch={can('uploads:create:from_url')} />;
}

function Nothing({ title, children = 'Share an image or a link from another app to save it here.' }: { title: string; children?: ReactNode }) {
  return (
    <Page width="column">
      <PageHeader title="Save to Pinako" />
      <EmptyState title={title}>
        <span>{children}</span>
        <Link to="/inbox" className={buttonClass()}>
          Go to Inbox
        </Link>
      </EmptyState>
    </Page>
  );
}

function Share({ id, canFetch }: { id: string; canFetch: boolean }) {
  const phone = useIsPhone();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const folders = useFolders().data ?? [];
  const { queue, running } = useUploads();
  const entries = queue.filter((it) => it.share === id);
  const [folderId, setFolderId] = useState<number | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [state, setState] = useState<'reading' | 'gone' | 'empty' | 'no-links' | 'shown'>('reading');

  useEffect(() => {
    let left = false;
    void readShare(id).then((share) => {
      if (left) return;
      if (!share) return setState('gone');
      if (!share.files.length && !share.links.length) return setState('empty');
      if (!share.files.length && !canFetch) return setState('no-links');
      uploads.addShare(id, share.files, share.links);
      setState('shown');
    });
    // Left without saving, it stays put aside, for coming back to this page.
    return () => {
      left = true;
      uploads.dropShare(id);
    };
  }, [id, canFetch]);

  if (state === 'reading') return <Spinner />;
  if (state === 'empty') return <Nothing title="There is no image or link in what was shared" />;
  if (state === 'no-links') return <Nothing title="Your account can't add images from links">Share the image itself instead.</Nothing>;
  if (!entries.length) return <Nothing title="Nothing left to save" />;

  const only = entries.length === 1 ? entries[0]! : null;
  const ready = entries.filter((it) => it.status === 'ready').length;
  const busy = entries.some((it) => it.status === 'fetching' || it.status === 'checking');
  const uploading = entries.some((it) => it.status === 'uploading' || (it.status === 'ready' && !isHeld(it) && running));
  const finished = entries.every((it) => it.status === 'done' || it.status === 'duplicate');

  const cancel = () => {
    void forgetShare(id);
    uploads.dropShare(id);
    navigate('/', { replace: true });
  };
  const save = () => {
    void uploads.saveShare(id, { folderId, commonTags: tags }, qc, folders);
    // From here on the upload queue looks after it.
    void forgetShare(id);
  };

  const header = phone ? (
    <PhoneBar
      title="Save to Pinako"
      className={s.bar}
      start={
        <BarButton label={finished ? 'Close' : 'Cancel'} onClick={cancel}>
          <X size={22} strokeWidth={1.8} aria-hidden />
        </BarButton>
      }
    />
  ) : (
    <PageHeader title="Save to Pinako" actions={!finished && <Button onClick={cancel}>Cancel</Button>} />
  );

  const content = only ? (
    <One entry={only} />
  ) : (
    <ul className={s.list} aria-label="Shared images">
      {entries.map((it) => (
        <PhoneRow key={it.id} entry={it} />
      ))}
    </ul>
  );

  if (finished) {
    return (
      <Frame phone={phone}>
        {header}
        <Result entries={entries} nameOf={(folder) => (folder === null ? 'Inbox' : (folders.find((f) => f.id === folder)?.name ?? 'the folder'))} />
        {content}
      </Frame>
    );
  }

  const count = ready > 1 ? `Save ${ready} images` : entries.length > 1 && ready === 1 ? 'Save 1 image' : 'Save to Pinako';
  const saveButton = (
    <Button variant="primary" className={s.save} icon={<Download size={20} strokeWidth={1.8} aria-hidden />} disabled={!ready || busy || running} onClick={save}>
      {uploading ? 'Saving…' : busy ? 'Getting ready…' : count}
    </Button>
  );
  // One image's own tags (a site's, say) and the ones added here are one list; for several, the rows have their own.
  const own = only?.tags ?? [];
  const shown = [...own, ...tags.filter((t) => !own.includes(t))];

  return (
    <Frame phone={phone}>
      {header}
      {content}
      <fieldset className={s.form} disabled={uploading}>
        <label className={s.field}>
          <span className="section-label">Add to</span>
          <FolderSelect value={folderId} onChange={setFolderId} />
        </label>
        <div className={s.field}>
          <span className="section-label">{only ? 'Tags' : 'Tags for every image'}</span>
          <TagInput
            label={only ? 'Tags' : 'Tags for every image'}
            placeholder="Add tags"
            value={shown}
            types={prefixTypes(shown)}
            onChange={(next) => {
              if (only) uploads.setTags(only.id, own.filter((t) => next.includes(t)));
              setTags(next.filter((t) => !own.includes(t)));
            }}
            implications="client"
          />
        </div>
      </fieldset>
      {phone ? <UploadBar>{saveButton}</UploadBar> : saveButton}
    </Frame>
  );
}

function Frame({ phone, children }: { phone: boolean; children: ReactNode }) {
  if (phone) return <PhoneFrame>{children}</PhoneFrame>;
  return (
    <Page width="column" className={s.narrow}>
      {children}
    </Page>
  );
}

/** One shared image, or the link it is fetched from: large, with its source and state. */
function One({ entry: it }: { entry: QueuedFile }) {
  const source = it.sources?.[0] ?? it.url;
  const badge = it.file && artBadgeOfFile(it.file.name);
  const settled = it.status === 'done' || (it.status === 'ready' && !it.similar.length);
  return (
    <div className={s.one}>
      <div className={s.preview}>
        {it.preview ? <img src={it.preview} alt="The shared image" /> : it.status === 'fetching' ? <Spinner label="Getting the image" /> : (badge ?? <Link2 size={28} aria-hidden />)}
      </div>
      {source && (
        <a className={s.source} href={source} target="_blank" rel="noreferrer">
          <Link2 size={16} aria-hidden />
          <span>Source: {urlLabel(source)}</span>
        </a>
      )}
      {!settled && (
        <div className={cx(s.state, canRetry(it) && s.failed)}>
          <Status entry={it} inTree={false} />
        </div>
      )}
    </div>
  );
}

function Result({ entries, nameOf }: { entries: QueuedFile[]; nameOf: (folderId: number | null) => string }) {
  const saved = entries.filter((it) => it.status === 'done');
  const targets = [...new Set(saved.map((it) => it.into?.folderId ?? null))];
  const item = entries.length === 1 ? (entries[0]!.itemId ?? entries[0]!.exact?.id) : undefined;
  const target = targets.length === 1 ? targets[0]! : null;
  const where = targets.length === 1 ? ` to ${nameOf(target)}` : '';
  return (
    <section className={s.result}>
      <h2 role="status">
        <Check size={22} aria-hidden />
        <span>{!saved.length ? 'Already in your library' : entries.length === 1 ? `Saved${where}` : `${saved.length} ${saved.length === 1 ? 'image' : 'images'} saved${where}`}</span>
      </h2>
      <div className={s.links}>
        {item !== undefined && (
          <Link to={`/item/${item}`} className={buttonClass('primary')}>
            Open item
          </Link>
        )}
        <Link to={target === null ? '/inbox' : `/folder/${target}`} className={buttonClass()}>
          Go to {nameOf(target)}
        </Link>
      </div>
    </section>
  );
}
