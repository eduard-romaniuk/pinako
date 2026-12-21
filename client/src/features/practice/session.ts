/**
 * The running session as plain data: which slot is on screen, how long it
 * has been, and how long each pose was shown. The screen feeds it ticks and
 * key presses; everything here is pure so it can be tested without a clock.
 */
import type { PoseSlot, Slot } from './plan';

/**
 * The part of a slot on screen. A memory pose is studied, drawn from memory
 * and then compared; every other slot is only `draw`.
 */
export type Phase = 'study' | 'draw' | 'compare';

export interface SessionState {
  /** The slot on screen; slots.length once the session is over. */
  index: number;
  phase: Phase;
  /** Milliseconds the current phase has been on screen since it (re)started. */
  elapsed: number;
  paused: boolean;
  /** Milliseconds each slot was on screen (for a memory pose: drawn), over all its visits. */
  shown: number[];
  /** Slots that were skipped over (an image that failed to load). */
  missing: boolean[];
  /** Memory poses whose drawing time ended, or that were moved on from while drawing. */
  finished: boolean[];
  /** Times the image was peeked at while drawing from memory. */
  peeks: number;
}

export type SessionAction =
  | { type: 'tick'; ms: number }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'pause'; paused?: boolean }
  /** The current pose's image can't be shown (e.g. the item was deleted). */
  | { type: 'missing' }
  /** The image of a memory pose was shown while drawing it. */
  | { type: 'peek' };

/** Relax poses have no timer; one counts once it was on screen this long. */
export const RELAX_DRAWN_MS = 10_000;

export const isMemory = (slot: Slot | undefined): slot is PoseSlot & { memory: NonNullable<PoseSlot['memory']> } => slot?.kind === 'pose' && !!slot.memory;

const firstPhase = (slot: Slot | undefined): Phase => (isMemory(slot) ? 'study' : 'draw');

export function startSession(slots: Slot[]): SessionState {
  return {
    index: 0,
    phase: firstPhase(slots[0]),
    elapsed: 0,
    paused: false,
    shown: slots.map(() => 0),
    missing: slots.map(() => false),
    finished: slots.map(() => false),
    peeks: 0,
  };
}

export const isOver = (state: SessionState, slots: Slot[]) => state.index >= slots.length;

/**
 * Whether a pose counts as drawn: on screen for at least half its time. A
 * memory pose counts once its drawing time ended, or it was moved on from
 * after 10 sec of drawing (`finished`); studying it alone doesn't count.
 */
export function isDrawn(slot: Slot, shownMs: number, finished = false): boolean {
  if (slot.kind !== 'pose') return false;
  if (slot.memory) return finished;
  return shownMs >= (slot.seconds === null ? RELAX_DRAWN_MS : (slot.seconds * 1000) / 2);
}

/** Milliseconds the current phase lasts, or null when it has no timer. */
export function phaseLimit(slot: Slot, phase: Phase): number | null {
  if (isMemory(slot)) {
    if (phase === 'study') return slot.memory.study * 1000;
    if (phase === 'compare') return null;
  }
  return slot.seconds === null ? null : slot.seconds * 1000;
}

/** Milliseconds left of the current phase, or null when it has no timer. */
export function remaining(state: SessionState, slots: Slot[]): number | null {
  const slot = slots[state.index];
  const limit = slot ? phaseLimit(slot, state.phase) : null;
  return limit === null ? null : Math.max(0, limit - state.elapsed);
}

function goTo(state: SessionState, index: number, slots: Slot[]): SessionState {
  return { ...state, index, phase: firstPhase(slots[index]), elapsed: 0 };
}

/**
 * The phase after this one, or the next slot. A memory pose's drawing marks
 * it finished when its time ran out (`timeUp`), or when it was moved on from
 * after drawing at least as long as a Relax pose needs.
 */
function advance(state: SessionState, slots: Slot[], timeUp: boolean): SessionState {
  const slot = slots[state.index]!;
  const memory = isMemory(slot) ? slot.memory : undefined;
  if (!memory || state.phase === 'compare') return goTo(state, state.index + 1, slots);
  if (state.phase === 'study') return { ...state, phase: 'draw', elapsed: 0 };
  const finished = [...state.finished];
  if (timeUp || (state.shown[state.index] ?? 0) >= RELAX_DRAWN_MS) finished[state.index] = true;
  const done = { ...state, finished };
  return memory.compare ? { ...done, phase: 'compare', elapsed: 0 } : goTo(done, state.index + 1, slots);
}

/**
 * A gap between two ticks longer than this means the computer slept (or the
 * browser froze the tab), not that time was spent drawing. Background tabs
 * still tick at least once a minute, so they stay under it.
 */
export const SLEEP_GAP_MS = 90_000;

/** What the clock does with the real time since its last tick: count it, or pause over a sleep. */
export function clockAction(ms: number): SessionAction {
  return ms > SLEEP_GAP_MS ? { type: 'pause', paused: true } : { type: 'tick', ms };
}

export function sessionReducer(slots: Slot[]) {
  return (state: SessionState, action: SessionAction): SessionState => {
    if (isOver(state, slots)) return state;
    switch (action.type) {
      case 'tick': {
        if (state.paused || action.ms <= 0) return state;
        let next = state;
        let left = action.ms;
        // a long tick (a tab in the background) can run past several
        // slots; comparing has no timer, so the clock stops there
        while (left > 0 && !isOver(next, slots) && next.phase !== 'compare') {
          const slot = slots[next.index]!;
          const phaseMs = phaseLimit(slot, next.phase);
          const limit = phaseMs === null ? Infinity : phaseMs - next.elapsed;
          const used = Math.min(left, limit);
          let shown = next.shown;
          // studying a memory pose isn't drawing time
          if (next.phase === 'draw') {
            shown = [...shown];
            shown[next.index] = (shown[next.index] ?? 0) + used;
          }
          next = { ...next, elapsed: next.elapsed + used, shown };
          left -= used;
          if (used >= limit) next = advance(next, slots, true);
        }
        return next;
      }
      case 'next':
        // a memory pose moves on a phase at a time
        return advance(state, slots, false);
      case 'prev': {
        // back to the previous pose (over breaks); its timer (or its study) starts again
        let i = state.index - 1;
        while (i >= 0 && (slots[i]?.kind !== 'pose' || state.missing[i])) i--;
        return goTo(state, i >= 0 ? i : state.index, slots);
      }
      case 'pause':
        return { ...state, paused: action.paused ?? !state.paused };
      case 'missing': {
        const missing = [...state.missing];
        missing[state.index] = true;
        return goTo({ ...state, missing }, state.index + 1, slots);
      }
      case 'peek':
        return state.phase === 'draw' && isMemory(slots[state.index]) ? { ...state, peeks: state.peeks + 1 } : state;
    }
  };
}

export interface DrawnPose {
  slot: number;
  pose: number;
  seconds: number;
}

export interface SessionResult {
  drawn: DrawnPose[];
  /** Seconds the drawn poses were on screen; breaks and pauses don't count. */
  seconds: number;
  /** Poses that were on screen but not long enough to count. */
  skipped: number;
  /** Times the image was peeked at while drawing from memory. */
  peeks: number;
}

/** What a session (finished or stopped) adds up to. */
export function sessionResult(state: SessionState, slots: Slot[]): SessionResult {
  const drawn: DrawnPose[] = [];
  let skipped = 0;
  slots.forEach((slot, i) => {
    if (slot.kind !== 'pose' || state.missing[i]) return;
    const ms = state.shown[i] ?? 0;
    if (isDrawn(slot, ms, state.finished[i])) drawn.push({ slot: i, pose: (slot as PoseSlot).pose, seconds: Math.round(ms / 1000) });
    // the pose on screen when the session was stopped wasn't skipped; a
    // memory pose moved on from while studying was
    else if ((slot.memory ? i < state.index : ms > 0) && i !== state.index) skipped++;
  });
  return { drawn, seconds: drawn.reduce((sum, d) => sum + d.seconds, 0), skipped, peeks: state.peeks };
}
