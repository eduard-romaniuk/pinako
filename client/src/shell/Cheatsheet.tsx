import { Fragment, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Kbd } from '@/components/ui';
import {
  closeCheatsheet,
  CONTEXT_TITLES,
  groupsFor,
  registerCheatsheetHost,
  SHORTCUTS,
  keyHint,
  shownKeys,
  useShortcutKeys,
  showsAnywhere,
  useCheatsheet,
  useCurrentShortcutContext,
  type ShortcutAction,
} from '@/lib/shortcuts';
import s from './Cheatsheet.module.css';

/** Columns for a list of this many rows: one for a short list, three for the board's long one. */
export const columnsFor = (rows: number) => (rows <= 8 ? 1 : rows <= 24 ? 2 : 3);

function Keys({ keys }: { keys: string[][] }) {
  return (
    <span className={s.keys}>
      {keys.map((combo, i) => (
        <Fragment key={combo.join('+')}>
          {i > 0 && <span className={s.or}>or</span>}
          {combo.map((k) => (
            <Kbd key={k}>{k}</Kbd>
          ))}
        </Fragment>
      ))}
    </span>
  );
}

const ANYWHERE = SHORTCUTS.filter((a) => a.context === 'anywhere');

/** The element the card goes in: a fullscreen viewer hides everything outside it. */
function useHost() {
  const [host, setHost] = useState<Element>(() => document.fullscreenElement ?? document.body);
  useEffect(() => {
    const on = () => setHost(document.fullscreenElement ?? document.body);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  return host;
}

/** F1: the keys for the current page, plus the ones that work anywhere. */
export function Cheatsheet() {
  const state = useCheatsheet();
  const context = useCurrentShortcutContext();
  const host = useHost();
  useShortcutKeys();
  useEffect(registerCheatsheetHost, []);
  if (state === 'closed') return null;

  // an action the user took the key from has nothing to show
  const groups = (context === 'anywhere' ? [] : groupsFor(context))
    .map((g) => ({ ...g, actions: g.actions.filter((a) => shownKeys(a).length) }))
    .filter((g) => g.actions.length);
  const rows = groups.reduce((n, g) => n + g.actions.length, 0);
  const columns = columnsFor(rows + groups.length);
  return createPortal(
    <div className={s.backdrop} onMouseDown={closeCheatsheet}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={CONTEXT_TITLES[context]}
        className={s.card}
        style={{ '--columns': columns } as React.CSSProperties}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={s.head}>
          <h2>{CONTEXT_TITLES[context]}</h2>
          <span className={s.hint}>{state === 'held' ? `Let go of ${keyHint('anywhere.keys')} to close` : `${keyHint('anywhere.keys') ? `${keyHint('anywhere.keys')} or ` : ''}Esc to close`}</span>
        </div>
        {groups.length ? (
          <div className={s.groups}>
            {groups.map((g) => (
              <section key={g.title}>
                <h3 className="section-label">{g.title}</h3>
                {g.actions.map((a) => (
                  <Line key={a.id} action={a} />
                ))}
              </section>
            ))}
          </div>
        ) : (
          <p className={s.none}>No keys of its own here.</p>
        )}
        {showsAnywhere(context) && (
          <div className={s.anywhere} aria-label="Anywhere">
            {ANYWHERE.filter((a) => shownKeys(a).length).map((a) => (
              <span key={a.id} className={s.anywhereItem}>
                <Keys keys={shownKeys(a)} />
                {a.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>,
    host,
  );
}

function Line({ action }: { action: ShortcutAction }) {
  return (
    <div className={s.line}>
      <span>{action.label}</span>
      <Keys keys={shownKeys(action)} />
    </div>
  );
}
