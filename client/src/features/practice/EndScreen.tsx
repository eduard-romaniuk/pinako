import { useQuery } from '@tanstack/react-query';
import { Play } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, cx } from '@/components/ui';
import { thumbSrc } from '@/lib/media';
import { getPracticeSession, practiceKeys, type PracticeSessionFull } from './api';
import { drawingsText, splitDrawings } from './drawings';
import { formatTotal } from './duration';
import { SessionDrawings } from './SessionDrawings';
import type { SessionResult } from './session';
import type { SessionRun } from './SessionScreen';
import s from './EndScreen.module.css';

const posesText = (n: number) => (n === 1 ? '1 pose' : `${n} poses`);
export const peeksText = (n: number) => (n === 1 ? '1 peek' : `${n} peeks`);

export interface PoseTile {
  /** Its place among the session's drawn poses, from 0. */
  position: number;
  /** Null once the item is deleted: the tile is grey and says so. */
  itemId: number | null;
  thumbnailUrl: string | null;
  flipped: boolean;
  /** For the tooltip and alt text: "Pose 3". */
  label: string;
}

/**
 * A full-window summary of a session: what was drawn, and the buttons under
 * it. With the saved `session`, the user's own drawings show next to the
 * poses and can be added.
 */
export function SessionSummary({ heading, sub, tiles, hint, session, children }: { heading: string; sub: string; tiles: PoseTile[]; hint?: string; session?: PracticeSessionFull; children: ReactNode }) {
  return createPortal(
    // files dropped here are drawings, so a near miss must not upload to the library (see GlobalDrop)
    <div className={s.root} data-own-file-drops onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()} role="dialog" aria-modal="true" aria-labelledby="practice-done-title">
      <div className={s.inner}>
        <h1 id="practice-done-title">{heading}</h1>
        <p className={s.sub}>{sub}</p>
        {session ? (
          <SessionDrawings session={session} tiles={tiles} />
        ) : (
          <ul className={s.grid}>
            {tiles.map((t) => (
              <li key={t.position}>
                {t.itemId !== null && t.thumbnailUrl ? (
                  <a href={`/item/${t.itemId}`} target="_blank" rel="noopener" className={s.tile} title={`${t.label} · open the item in a new tab`}>
                    <img className="tile-edge" src={thumbSrc(t.thumbnailUrl)} alt={t.label} loading="lazy" style={t.flipped ? { transform: 'scaleX(-1)' } : undefined} />
                    {t.flipped && <span className={s.badge}>flipped</span>}
                  </a>
                ) : (
                  <div className={cx(s.tile, s.gone)} title={`${t.label} · this item was deleted`}>
                    Deleted
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className={s.buttons}>{children}</div>
        {tiles.length > 0 && (session || hint) && (
          <p className={s.hint}>
            {session ? 'Add photos of what you drew, then click one to compare it with the pose.' : ''} {hint}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** After a session: what was drawn, and the way to the next one. `sessionId` is null until the session is saved. */
export function EndScreen({ run, result, sessionId, onAgain, onDone, againLabel = 'New session' }: { run: SessionRun; result: SessionResult; sessionId: number | null; onAgain: () => void; onDone: () => void; againLabel?: string }) {
  const session = useQuery({ queryKey: practiceKeys.session(sessionId ?? 0), enabled: sessionId !== null, queryFn: () => getPracticeSession(sessionId!) }).data;
  const { byPose, pages } = splitDrawings(session?.drawings ?? []);
  const peeks = run.settings.type === 'memory' && run.settings.memory.peek ? peeksText(result.peeks) : null;
  const sub = [run.title, peeks, result.skipped ? `${result.skipped} skipped` : null, drawingsText(byPose.size, pages.length)].filter(Boolean).join(' · ');
  const tiles = result.drawn.flatMap((d, position) => {
    const image = run.images[d.pose];
    return image ? [{ position, itemId: image.id, thumbnailUrl: image.thumbnailUrl, flipped: run.flips[d.pose] ?? false, label: `Pose ${position + 1}` }] : [];
  });
  return (
    <SessionSummary heading={`You drew ${posesText(result.drawn.length)} in ${formatTotal(result.seconds)}`} sub={sub} tiles={tiles} session={session}>
      <Button variant="ghost" onClick={onDone}>
        Done
      </Button>
      <Button variant="primary" icon={<Play size={14} fill="currentColor" aria-hidden />} onClick={onAgain} autoFocus>
        {againLabel}
      </Button>
    </SessionSummary>
  );
}
