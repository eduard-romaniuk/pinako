import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { toast } from '@/components/ui/Toast';
import { practiceKeys, saveSession } from './api';
import { newSession } from './run';
import { sessionResult, type SessionResult, type SessionState } from './session';
import type { SessionRun } from './SessionScreen';

/**
 * Plays one session at a time and saves it to the history when it ends: by
 * the end of its last pose, by Stop, or by leaving (closing the tab, or
 * navigating away) with poses drawn. A session with no drawn pose isn't saved.
 */
export function useSessionRunner() {
  const qc = useQueryClient();
  const [run, setRun] = useState<SessionRun | null>(null);
  const [done, setDone] = useState<{ run: SessionRun; result: SessionResult; sessionId: number | null } | null>(null);
  // the run that hasn't been saved yet, so ending it twice (Stop, then the screen closing) saves it once
  const active = useRef<SessionRun | null>(null);

  const finish = (r: SessionRun, state: SessionState, keepalive: boolean) => {
    const result = sessionResult(state, r.slots);
    if (result.drawn.length) {
      saveSession(newSession(r, result), keepalive)
        .then((saved) => {
          qc.setQueryData(practiceKeys.session(saved.id), saved);
          void qc.invalidateQueries({ queryKey: practiceKeys.history });
          // the end screen can take drawings from here on
          setDone((d) => (d?.run === r ? { ...d, sessionId: saved.id } : d));
        })
        .catch((e) => toast(`The session wasn't saved to your history: ${e instanceof Error ? e.message : String(e)}`, 'error'));
    }
    return result;
  };

  return {
    run,
    done,
    start(next: SessionRun) {
      active.current = next;
      setDone(null);
      setRun(next);
    },
    /** The session ended; shows what was drawn. */
    end(state: SessionState) {
      const r = active.current;
      if (!r) return;
      active.current = null;
      const result = finish(r, state, false);
      setRun(null);
      if (result.drawn.length) setDone({ run: r, result, sessionId: null });
    },
    /** The page or the session screen is going away. */
    leave(state: SessionState) {
      const r = active.current;
      if (!r) return;
      // nothing drawn yet: keep the run, the screen may only be remounting
      if (!sessionResult(state, r.slots).drawn.length) return;
      active.current = null;
      finish(r, state, true);
    },
    closeDone: () => setDone(null),
  };
}
