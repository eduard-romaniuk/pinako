import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { cx } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { mediaUrl, thumbSrc } from '@/lib/media';
import { addDrawing, practiceKeys, type PracticeDrawing, type PracticeSessionFull } from './api';
import { DrawingCompare, type CompareTarget } from './DrawingCompare';
import { assignFiles, DRAWING_ACCEPT, sortFiles, splitDrawings, withDrawing } from './drawings';
import type { PoseTile } from './EndScreen';
import e from './EndScreen.module.css';
import s from './Drawings.module.css';

type Place = number | 'page';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const dragsFiles = (ev: DragEvent) => [...ev.dataTransfer.types].includes('Files');

/** A saved session's poses with the user's drawings next to them, and its sketchbook pages. */
export function SessionDrawings({ session, tiles }: { session: PracticeSessionFull; tiles: PoseTile[] }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const picking = useRef<Place>('page');
  // where the files still being uploaded go
  const [busy, setBusy] = useState<Place[]>([]);
  const [over, setOver] = useState<Place | null>(null);
  const [comparing, setComparing] = useState<CompareTarget | null>(null);
  const { byPose, pages } = splitDrawings(session.drawings);

  const add = async (files: File[], place: Place) => {
    if (!files.length || busy.length) return;
    if (place !== 'page' && byPose.has(place) && !window.confirm(`Replace your drawing of pose ${place + 1}?`)) return;
    const { assigned, left } =
      place === 'page'
        ? { assigned: sortFiles(files).map((file) => ({ file, position: null })), left: 0 }
        : assignFiles(files, place, session.poseCount, new Set(byPose.keys()));
    setBusy(assigned.map((a) => a.position ?? 'page'));
    const problems: string[] = [];
    for (const { file, position } of assigned) {
      try {
        const drawing = await addDrawing(session.id, file, position);
        qc.setQueryData<PracticeSessionFull>(practiceKeys.session(session.id), (old) => old && { ...old, drawings: withDrawing(old.drawings, drawing) });
      } catch (error) {
        problems.push(`${file.name}: ${message(error)}`);
      }
      setBusy((b) => b.slice(1));
    }
    void qc.invalidateQueries({ queryKey: practiceKeys.history });
    if (left) problems.push(left === 1 ? 'No pose was left for 1 file.' : `No pose was left for ${left} files.`);
    if (problems.length) toast(problems.length > 3 ? `${problems.slice(0, 3).join(' ')} And ${problems.length - 3} more.` : problems.join(' '), 'error');
  };

  const pick = (place: Place) => {
    picking.current = place;
    input.current?.click();
  };

  const dropProps = (place: Place) => ({
    onDragOver: (ev: DragEvent) => {
      if (!dragsFiles(ev)) return;
      ev.preventDefault();
      setOver(place);
    },
    onDragLeave: (ev: DragEvent) => {
      if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOver(null);
    },
    onDrop: (ev: DragEvent) => {
      ev.preventDefault();
      setOver(null);
      void add([...ev.dataTransfer.files], place);
    },
  });

  const spinner = <Loader2 size={18} className={s.spin} aria-label="Uploading" />;
  const thumb = (d: PracticeDrawing, alt: string) => <img className="tile-edge" src={mediaUrl(d.thumbnailUrl)} alt={alt} loading="lazy" draggable={false} />;

  return (
    <>
      <ul className={e.grid}>
        {tiles.map((t) => {
          const drawing = byPose.get(t.position);
          const reference: ReactNode = t.thumbnailUrl ? (
            <>
              <img className="tile-edge" src={thumbSrc(t.thumbnailUrl)} alt={t.label} loading="lazy" draggable={false} style={t.flipped ? { transform: 'scaleX(-1)' } : undefined} />
              {t.flipped && <span className={e.badge}>flipped</span>}
            </>
          ) : (
            <span className={s.gone}>Deleted</span>
          );
          return (
            <li key={t.position} className={cx(s.pair, over === t.position && s.over)} {...dropProps(t.position)}>
              {drawing && !busy.includes(t.position) ? (
                <button type="button" className={s.both} onClick={() => setComparing({ kind: 'pose', position: t.position })} title={`${t.label} · compare with your drawing`}>
                  <span className={s.half}>{reference}</span>
                  <span className={s.half}>{thumb(drawing, `Your drawing of ${t.label.toLowerCase()}`)}</span>
                </button>
              ) : (
                <>
                  {t.itemId !== null ? (
                    <a href={`/item/${t.itemId}`} target="_blank" rel="noopener" className={s.half} title={`${t.label} · open the item in a new tab`}>
                      {reference}
                    </a>
                  ) : (
                    <span className={s.half}>{reference}</span>
                  )}
                  <button type="button" className={s.add} onClick={() => pick(t.position)} disabled={busy.length > 0} aria-label={`Add your drawing of ${t.label.toLowerCase()}`}>
                    {busy.includes(t.position) ? (
                      spinner
                    ) : (
                      <>
                        <Plus size={18} aria-hidden />
                        {over === t.position ? 'Drop here' : 'Add drawing'}
                      </>
                    )}
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <div className={s.pages}>
        <span>Sketchbook pages</span>
        {pages.map((d, i) => (
          <button key={d.id} type="button" className={s.page} onClick={() => setComparing({ kind: 'page', id: d.id })} title="Compare this page with the poses">
            {thumb(d, `Sketchbook page ${i + 1}`)}
          </button>
        ))}
        <button type="button" className={cx(s.page, s.addPage, over === 'page' && s.over)} onClick={() => pick('page')} disabled={busy.length > 0} {...dropProps('page')}>
          {busy.includes('page') ? (
            spinner
          ) : (
            <>
              <Plus size={16} aria-hidden />
              {over === 'page' ? 'Drop here' : 'Add page'}
            </>
          )}
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept={DRAWING_ACCEPT}
        multiple
        hidden
        onChange={(ev) => {
          const files = [...(ev.target.files ?? [])];
          ev.target.value = '';
          void add(files, picking.current);
        }}
      />
      {comparing && <DrawingCompare session={session} target={comparing} onChange={setComparing} onClose={() => setComparing(null)} />}
    </>
  );
}
