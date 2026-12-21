import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ExternalLink, ImageUp, RotateCw, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, cx, ErrorBox, IconButton, Spinner } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { Viewer } from '@/features/item/Viewer';
import { IDENTITY } from '@/features/viewer-tools/viewTransform';
import { mediaUrl, thumbSrc } from '@/lib/media';
import { deleteDrawing, practiceKeys, replaceDrawing, rotateDrawing, useItemDrawings, useItemImage, type PracticeSessionFull } from './api';
import { DRAWING_ACCEPT, splitDrawings } from './drawings';
import { formatDuration } from './duration';
import { sessionDate, sessionTime } from './history';
import s from './Drawings.module.css';

/** What is compared: the drawing of a pose, or a sketchbook page with any pose. */
export type CompareTarget = { kind: 'pose'; position: number } | { kind: 'page'; id: number };

const MIRRORED = { ...IDENTITY, flipH: true };

/** The reference and the user's drawing side by side, over the whole window. */
export function DrawingCompare({
  session,
  target,
  onChange,
  onClose,
}: {
  session: PracticeSessionFull;
  target: CompareTarget;
  onChange: (target: CompareTarget) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const today = useMemo(() => new Date(), []);
  const [busy, setBusy] = useState(false);
  // the pose shown next to a page
  const [pagePose, setPagePose] = useState(0);
  // a drawing of the same item from another time, chosen in the strip
  const [otherId, setOtherId] = useState<number | null>(null);

  const { byPose, pages } = splitDrawings(session.drawings);
  const isPage = target.kind === 'page';
  const position = isPage ? pagePose : target.position;
  const pose = session.poses[position];
  const own = isPage ? pages.find((d) => d.id === target.id) : byPose.get(target.position);
  const itemId = pose?.itemId ?? null;
  const image = useItemImage(itemId);
  const sameItem = useItemDrawings(isPage ? null : itemId).data ?? [];
  const other = otherId === null ? undefined : sameItem.find((d) => d.id === otherId);
  const drawing = other ?? own;
  const flipped = other ? other.flipped : (pose?.flipped ?? false);

  // Previous / Next: the poses that have a drawing, or every pose next to a page
  const steps = isPage ? session.poses.map((x) => x.position) : [...byPose.keys()].sort((a, b) => a - b);
  const at = steps.indexOf(position);
  const go = (dir: 1 | -1) => {
    const next = steps[at + dir];
    if (next === undefined) return;
    if (isPage) setPagePose(next);
    else {
      setOtherId(null);
      onChange({ kind: 'pose', position: next });
    }
  };

  /** Runs a change and shows its result; false when it failed. */
  const change = async (action: () => Promise<unknown>, then?: () => void) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      then?.();
      await qc.invalidateQueries({ queryKey: practiceKeys.history });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    if (!drawing || !window.confirm(isPage ? 'Remove this page? Its picture is deleted.' : 'Remove this drawing? Its picture is deleted.')) return;
    const neighbour = steps[at + 1] ?? steps[at - 1];
    void change(
      () => deleteDrawing(drawing.id),
      () => {
        setOtherId(null);
        if (drawing.id !== own?.id) return;
        if (isPage || neighbour === undefined) onClose();
        else onChange({ kind: 'pose', position: neighbour });
      },
    );
  };

  const keys = useRef<(ev: KeyboardEvent) => void>(() => {});
  keys.current = (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key === 'Escape') onClose();
    else if (ev.key === 'ArrowLeft') go(-1);
    else if (ev.key === 'ArrowRight') go(1);
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  };
  useEffect(() => {
    const on = (ev: KeyboardEvent) => keys.current(ev);
    window.addEventListener('keydown', on, true);
    root.current?.focus();
    return () => window.removeEventListener('keydown', on, true);
  }, []);

  const when = sessionTime(session.startedAt, session.utcOffset, today);
  const poseOf = `Pose ${position + 1} of ${session.poseCount}`;
  return createPortal(
    <div ref={root} className={s.compare} role="dialog" aria-modal="true" aria-label="Compare with your drawing" tabIndex={-1}>
      <header className={s.bar}>
        <h2>{isPage ? 'Sketchbook page' : poseOf}</h2>
        <span className={s.info}>{isPage ? `${when} · ${session.title}` : `${formatDuration(pose?.seconds ?? 0)} · ${when}`}</span>
        <div className={s.actions}>
          <Button variant="ghost" size="sm" icon={<RotateCw size={14} aria-hidden />} disabled={busy || !drawing} onClick={() => drawing && void change(() => rotateDrawing(drawing.id))}>
            Rotate
          </Button>
          <Button variant="ghost" size="sm" icon={<ImageUp size={14} aria-hidden />} disabled={busy || !drawing} onClick={() => input.current?.click()}>
            Replace
          </Button>
          <Button variant="ghost" size="sm" icon={<Trash2 size={14} aria-hidden />} disabled={busy || !drawing} onClick={remove}>
            Remove
          </Button>
          <IconButton label="Previous pose" disabled={at <= 0} onClick={() => go(-1)}>
            <ChevronLeft size={16} aria-hidden />
          </IconButton>
          <IconButton label="Next pose" disabled={at < 0 || at >= steps.length - 1} onClick={() => go(1)}>
            <ChevronRight size={16} aria-hidden />
          </IconButton>
          <IconButton label="Close" onClick={onClose}>
            <X size={16} aria-hidden />
          </IconButton>
        </div>
      </header>

      <div className={s.sides}>
        <section className={s.side} aria-label="Reference">
          <span className={s.tag}>
            {isPage ? poseOf : 'Reference'}
            {flipped && ' · flipped'}
            {itemId !== null && (
              <a href={`/item/${itemId}`} target="_blank" rel="noopener" title="Open the item in a new tab" aria-label="Open the item in a new tab">
                <ExternalLink size={13} aria-hidden />
              </a>
            )}
          </span>
          {image.error ? (
            <ErrorBox error={image.error} />
          ) : itemId !== null && image.isPending ? (
            <Spinner />
          ) : image.data?.previewUrl ? (
            <Viewer
              src={mediaUrl(image.data.previewUrl)}
              width={image.data.canvasWidth ?? 1}
              height={image.data.canvasHeight ?? 1}
              fit="full"
              wheel="zoom"
              alt="Reference"
              transform={flipped ? MIRRORED : IDENTITY}
            />
          ) : (
            <span className={s.gone}>{itemId === null ? 'Deleted' : 'This item can’t be shown'}</span>
          )}
        </section>
        <section className={s.side} aria-label={isPage ? 'Sketchbook page' : 'Your drawing'}>
          <span className={s.tag}>
            {isPage ? 'Sketchbook page' : 'Your drawing'}
            {other && ` · ${sessionDate(other.startedAt, other.utcOffset, today)}`}
          </span>
          {drawing ? (
            <Viewer src={mediaUrl(drawing.url)} width={drawing.width} height={drawing.height} fit="full" wheel="zoom" alt={isPage ? 'Sketchbook page' : 'Your drawing'} />
          ) : (
            <Spinner />
          )}
        </section>
      </div>

      {isPage ? (
        <div className={s.strip}>
          {session.poses.map((x) => (
            <button
              key={x.position}
              type="button"
              className={cx(s.mini, x.position === position && s.current)}
              aria-pressed={x.position === position}
              aria-label={`Pose ${x.position + 1}`}
              onClick={() => setPagePose(x.position)}
            >
              {x.thumbnailUrl ? (
                <img className="tile-edge" src={thumbSrc(x.thumbnailUrl)} alt="" loading="lazy" style={x.flipped ? { transform: 'scaleX(-1)' } : undefined} />
              ) : (
                <span className={s.gone}>Deleted</span>
              )}
            </button>
          ))}
        </div>
      ) : (
        sameItem.length > 1 && (
          <div className={s.strip}>
            <span className={s.stripLabel}>Your drawings of this reference</span>
            {sameItem.map((d) => {
              const date = sessionDate(d.startedAt, d.utcOffset, today);
              return (
                <figure key={d.id} className={s.dated}>
                  <button
                    type="button"
                    className={cx(s.mini, d.id === drawing?.id && s.current)}
                    aria-pressed={d.id === drawing?.id}
                    aria-label={`Your drawing from ${date}`}
                    onClick={() => setOtherId(d.id === own?.id ? null : d.id)}
                  >
                    <img className="tile-edge" src={mediaUrl(d.thumbnailUrl)} alt="" loading="lazy" />
                  </button>
                  <figcaption>{date}</figcaption>
                </figure>
              );
            })}
          </div>
        )
      )}
      <input
        ref={input}
        type="file"
        accept={DRAWING_ACCEPT}
        hidden
        onChange={(ev) => {
          const file = ev.target.files?.[0];
          ev.target.value = '';
          if (file && drawing) void change(() => replaceDrawing(drawing.id, file));
        }}
      />
    </div>,
    document.body,
  );
}
