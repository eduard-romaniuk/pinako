import {
  Check,
  ChevronLeft,
  Coffee,
  Eye,
  Maximize,
  Minimize,
  PanelRightClose,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, cx, IconButton, Kbd } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { useAccountPref } from '@/lib/accountPrefs';
import { useBackCloses } from '@/lib/backCloses';
import { useIsPhone, useIsTouch } from '@/lib/device';
import { byFinger } from '@/lib/longPress';
import { mediaUrl } from '@/lib/media';
import { useWakeLock } from '@/lib/wakeLock';
import { AnnotateLayer } from './annotate/AnnotateLayer';
import { AnnotateRail } from './annotate/AnnotateRail';
import { exportAnnotated } from './annotate/exportPng';
import { annotateKey, useAnnotate } from './annotate/useAnnotate';
import type { PracticeImage } from './api';
import { formatClock, formatDuration } from './duration';
import type { MemoryInfo, PracticeSettings, Slot } from './plan';
import { clockAction, isDrawn, isMemory, isOver, phaseLimit, remaining, sessionReducer, startSession, type SessionState } from './session';
import { togglesRail, useFadingHint, useRailHidden } from './rail';
import { playChime, playTick } from './sound';
import { ToolRail } from './tools/ToolRail';
import { ToolStage } from './tools/ToolStage';
import { usePracticeTools } from './tools/usePracticeTools';
import s from './SessionScreen.module.css';
import { bindingOf, EDITABLE, eventCode, matches, useShortcutContext, withKey } from '@/lib/shortcuts';
import { KeyOf } from '@/components/ui/KeyOf';

const PRACTICE_KEYS = EDITABLE.filter((a) => a.context === 'practice' || a.context === 'annotate');

/** The bar turns warning-yellow for a pose's last seconds. */
const WARN_MS = 10_000;
const TICK_MS = 100;
/** Progressive memory mode blurs the image up to this many pixels over the study time. */
const MAX_BLUR = 15;

export interface SessionRun {
  slots: Slot[];
  /** The image of each pose, by pose number. */
  images: PracticeImage[];
  /** Whether Auto-flip mirrors each pose, by pose number. */
  flips: boolean[];
  /** "Classic · 1 min" and the like, for the end screen and the history. */
  title: string;
  /** The settings it was built from; the history keeps them to start it again. */
  settings: PracticeSettings;
  /** When it started, as an ISO time. */
  startedAt: string;
}

/** Sound on or off, remembered per browser. */
export const usePracticeSound = () => useAccountPref<boolean>('practice.sound', true);

function useFullscreen() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  return [on, toggle] as const;
}

const poseLabel = (slot: Slot, poses: number) => {
  if (slot.kind === 'break') return 'Break';
  if (slot.memory) return `Memory · ${slot.memory.mode === 'flash' ? 'Flash' : 'Progressive'} · Pose ${slot.pose + 1} of ${poses}`;
  const parts = [`Pose ${slot.pose + 1} of ${poses}`];
  if (slot.step) parts.push(`Step ${slot.step.number} · ${slot.step.count} × ${formatDuration(slot.step.seconds)}`);
  else if (slot.seconds !== null) parts.push(formatDuration(slot.seconds));
  return parts.join(' · ');
};

/**
 * The full-window session: the image on the left, the timer and controls in
 * a rail on the right. `onEnd` gets the final state when the last slot ends
 * or the session is stopped.
 */
export function SessionScreen({ run, onEnd, onLeave }: { run: SessionRun; onEnd: (state: SessionState) => void; onLeave: (state: SessionState) => void }) {
  const { slots, images, flips } = run;
  const reducer = useMemo(() => sessionReducer(slots), [slots]);
  const [state, dispatch] = useReducer(reducer, slots, startSession);
  const [sound, setSound] = usePracticeSound();
  const [fullscreen, toggleFullscreen] = useFullscreen();
  const tools = usePracticeTools();
  const [railHidden, setRailHidden] = useRailHidden();
  const [confirming, setConfirming] = useState<{ wasPaused: boolean; drawn: boolean } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const touch = useIsTouch();
  const phone = useIsPhone();
  const poses = useMemo(() => slots.filter((x) => x.kind === 'pose').length, [slots]);
  const slot = slots[state.index];
  const left = remaining(state, slots);
  const stateRef = useRef(state);
  stateRef.current = state;
  const memory = isMemory(slot) ? slot.memory : null;
  const phase = state.phase;
  // Peeking: the image shows while Q (or the Peek button) is held down.
  const canPeek = !!memory && phase === 'draw' && run.settings.memory.peek;
  const [peeking, setPeeking] = useState(false);
  const showing = peeking && canPeek;
  const peek = () => {
    if (!canPeek || peeking) return;
    setPeeking(true);
    dispatch({ type: 'peek' });
  };
  useEffect(() => {
    if (!peeking) return;
    const end = () => setPeeking(false);
    const keyUp = (e: KeyboardEvent) => {
      if (eventCode(e) === bindingOf('practice.peek')?.code) end();
    };
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('blur', end);
    };
  }, [peeking]);
  // a new pose or phase ends a peek
  useEffect(() => setPeeking(false), [state.index, phase]);

  // Annotating: over the image of a pose (not while drawing from memory, where it is hidden).
  const image = slot?.kind === 'pose' ? images[slot.pose] : null;
  // A phone has no room to draw on.
  const annotates = !(touch && phone);
  const canAnnotate = annotates && !!image && !(memory && phase === 'draw');
  const [annotating, setAnnotating] = useState(false);
  const annotate = useAnnotate(annotating && canAnnotate);
  useShortcutContext('practice');
  useShortcutContext('annotate', annotate.open);
  /** Whether opening Annotate paused the timer, so closing it lets it run again. */
  const pausedForAnnotate = useRef(false);
  const openAnnotate = () => {
    if (!canAnnotate) return;
    setAnnotating(true);
    // the colour, stroke, undo and export live in the rail
    setRailHidden(false);
    if (!stateRef.current.paused && stateRef.current.phase !== 'compare') {
      dispatch({ type: 'pause', paused: true });
      pausedForAnnotate.current = true;
    }
  };
  const closeAnnotate = () => {
    setAnnotating(false);
    annotate.setMenu(null);
    annotate.setRulerPanel(null);
    if (pausedForAnnotate.current && stateRef.current.paused) dispatch({ type: 'pause', paused: false });
    pausedForAnnotate.current = false;
  };
  /** Pause or resume by hand: from then on, closing Annotate leaves the timer as it is. */
  const togglePause = () => {
    pausedForAnnotate.current = false;
    dispatch({ type: 'pause' });
  };
  // drawings belong to the pose: a new one starts blank
  useEffect(() => annotate.reset(), [state.index]);
  useEffect(() => {
    if (annotating && !canAnnotate) closeAnnotate();
  });
  const exportPng = () => {
    const frame = annotate.frame.current;
    if (!frame || slot?.kind !== 'pose' || !image) return;
    exportAnnotated({
      frame,
      tools: tools.state,
      settings: tools.settings,
      autoFlip: !!flips[slot.pose],
      drawing: annotate.drawing,
      rulerDefaults: annotate.rulerDefaults,
      filename: `pinako-${image.id}-pose-${slot.pose + 1}-annotated.png`,
    }).catch((e) => toast(`Could not export the PNG: ${e instanceof Error ? e.message : String(e)}`, 'error'));
  };

  // The clock: real time between ticks, so it keeps going when the window
  // is in the background (where browsers slow timers down). Time the
  // computer slept isn't drawing time: the session is paused on waking.
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      dispatch(clockAction(now - last));
      last = now;
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const ended = isOver(state, slots);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  useEffect(() => {
    if (ended) onEndRef.current(state);
  }, [ended, state]);

  // Sounds: a tick on each of the last three seconds, a chime on each change.
  const soundRef = useRef(sound);
  soundRef.current = sound;
  const lastSecond = useRef<number | null>(null);
  useEffect(() => {
    const sec = left === null ? null : Math.ceil(left / 1000);
    if (soundRef.current && sec !== null && sec !== lastSecond.current && sec >= 1 && sec <= 3 && lastSecond.current !== null && !state.paused) playTick();
    lastSecond.current = sec;
  }, [left, state.paused]);
  const lastStep = useRef(`${state.index}:${state.phase}`);
  useEffect(() => {
    const step = `${state.index}:${state.phase}`;
    if (step !== lastStep.current && soundRef.current) playChime();
    lastStep.current = step;
    lastSecond.current = null;
  }, [state.index, state.phase]);

  // Load the next pose's image while this one is drawn.
  useEffect(() => {
    for (let i = state.index + 1; i < slots.length; i++) {
      const next = slots[i];
      if (next?.kind !== 'pose') continue;
      const url = images[next.pose]?.previewUrl;
      if (url) new Image().src = mediaUrl(url);
      break;
    }
  }, [state.index, slots, images]);

  const drawnSoFar = () => slots.some((x, i) => isDrawn(x, stateRef.current.shown[i] ?? 0, stateRef.current.finished[i]));
  /** Out of comparing to the next pose; the next one starts running. */
  const nextPose = () => {
    dispatch({ type: 'next' });
    dispatch({ type: 'pause', paused: false });
  };
  const stop = () => onEndRef.current(stateRef.current);

  // Closing the tab or leaving the page ends the session too, so what was drawn is kept.
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;
  useEffect(() => {
    const leave = () => onLeaveRef.current(stateRef.current);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  const askStop = () => {
    // always asks, so a stray Esc or click never ends the session
    setConfirming({ wasPaused: stateRef.current.paused, drawn: drawnSoFar() });
    dispatch({ type: 'pause', paused: true });
  };
  const keepGoing = () => {
    if (confirming && !confirming.wasPaused) dispatch({ type: 'pause', paused: false });
    setConfirming(null);
  };

  // Nobody touches the screen while drawing, so it would turn off mid-pose.
  useWakeLock(touch && !state.paused);
  // Back asks before it ends the session, and first closes what lies over it.
  useBackCloses(touch && !confirming && !annotate.open, askStop);
  useBackCloses(touch && annotate.open && !confirming, closeAnnotate);
  useBackCloses(touch && !!confirming, keepGoing);

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const t = e.target as HTMLElement | null;
    // undo, redo and export while annotating
    if (annotate.open && (e.ctrlKey || e.metaKey) && !e.altKey && !t?.closest('input, textarea, [contenteditable]')) {
      const key = e.key.toLowerCase();
      if (key === 'z' && e.shiftKey) annotate.redo();
      else if (key === 'z') annotate.undo();
      else if (key === 'y') annotate.redo();
      else if (key === 's') exportPng();
      else return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    // the user may have given a practice key Ctrl or Alt
    if ((e.ctrlKey || e.metaKey || e.altKey) && !PRACTICE_KEYS.some((a) => matches(e, a.id))) return;
    // typing in a field; a focused slider or switch keeps the keys, except arrows for the slider
    const field = t?.closest('input, textarea, select, [contenteditable]');
    if (field && !(field instanceof HTMLInputElement && ['range', 'checkbox'].includes(field.type))) return;
    if (field instanceof HTMLInputElement && field.type === 'range' && e.key.startsWith('Arrow')) return;
    // nothing underneath (the app's own shortcuts) reacts while drawing
    e.stopPropagation();
    if (confirming) {
      if (e.key === 'Escape') keepGoing();
      else return;
    } else if (togglesRail(e)) setRailHidden(!railHidden);
    else if (e.key === 'Escape' && annotate.menu) annotate.setMenu(null);
    else if (e.key === 'Escape' && annotate.rulerPanel) annotate.setRulerPanel(null);
    else if (e.key === 'Escape' && annotate.open) closeAnnotate();
    else if (matches(e, 'practice.annotate') && canAnnotate) {
      if (annotate.open) closeAnnotate();
      else openAnnotate();
    } else if (annotateKey(annotate, e)) {
      // a drawing tool or the light table
    } else if (matches(e, 'practice.peek') && canPeek) {
      if (!e.repeat) peek();
    } else if (e.key === ' ' && phase === 'compare') nextPose();
    else if (e.key === ' ') togglePause();
    else if (e.key === 'ArrowLeft') dispatch({ type: 'prev' });
    else if (e.key === 'ArrowRight' && phase === 'compare') nextPose();
    else if (e.key === 'ArrowRight') dispatch({ type: 'next' });
    else if (e.key === 'Escape') askStop();
    else if (matches(e, 'practice.fullscreen')) toggleFullscreen();
    else if (!tools.onKey(e)) return;
    e.preventDefault();
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);

  // the key hint fades, and comes back whenever what it says changes
  const hintMode = annotate.open ? 'annotate' : phase === 'compare' ? 'compare' : canPeek ? 'peek' : 'run';
  const hintShown = useFadingHint(`${hintMode}:${railHidden}`);

  if (!slot) return null;
  const limit = phaseLimit(slot, phase);
  const progress = limit ? Math.min(1, state.elapsed / limit) : 0;
  const warn = left !== null && left <= WARN_MS && slot.kind === 'pose' && phase === 'draw';
  // comparing has no timer: the clock shows how long the pose was drawn
  const clock =
    phase === 'compare'
      ? formatClock(Math.round((state.shown[state.index] ?? 0) / 1000))
      : left === null
        ? formatClock(state.elapsed / 1000)
        : formatClock(Math.ceil(left / 1000));
  const blur = memory?.mode === 'progressive' && phase === 'study' ? MAX_BLUR * progress : 0;
  const last = state.index === slots.length - 1;
  const timer = (
    <div className={cx(s.clock, warn && s.clockWarn, phase !== 'draw' && s.clockStudy)} aria-live="off">
      {clock}
    </div>
  );
  const where = (
    <>
      <div className={s.where}>{poseLabel(slot, poses)}</div>
      {memory && <div className={s.phase}>{phase === 'study' ? 'Study' : phase === 'draw' ? 'Drawing' : 'Compare'}</div>}
    </>
  );

  // previous / pause / next: in the rail, or centred under the pose while the rail is hidden
  const transport = (
    <>
      <IconButton label="Previous pose (←)" className={s.control} onClick={() => dispatch({ type: 'prev' })}>
        <SkipBack size={18} aria-hidden />
      </IconButton>
      <IconButton
        label={state.paused ? 'Resume (Space)' : 'Pause (Space)'}
        className={cx(s.control, s.playPause)}
        onClick={togglePause}
        disabled={phase === 'compare'}
      >
        {state.paused ? <Play size={20} aria-hidden /> : <Pause size={20} aria-hidden />}
      </IconButton>
      <IconButton label="Next pose (→)" className={s.control} onClick={() => (phase === 'compare' ? nextPose() : dispatch({ type: 'next' }))}>
        <SkipForward size={18} aria-hidden />
      </IconButton>
    </>
  );

  return createPortal(
    <div ref={root} className={s.root} role="dialog" aria-modal="true" aria-label="Drawing practice">
      <div
        className={cx(s.stage, railHidden && s.stageWide)}
        onClick={(e) => {
          // a tap on the image hides the tools, and another brings them back
          if (!byFinger() || annotate.open || (e.target as Element).closest('button, [data-practice-guide]')) return;
          setRailHidden(!railHidden);
        }}
      >
        {memory ? (
          <MemoryProgress memory={memory} draw={slot.seconds} phase={phase} progress={progress} warn={warn} />
        ) : (
          limit !== null && (
            <div
              className={s.progress}
              role="progressbar"
              aria-label="Time of this pose"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div className={cx(s.bar, warn && s.barWarn, slot.kind === 'break' && s.barBreak)} style={{ width: `${progress * 100}%` }} />
            </div>
          )
        )}
        {slot.kind === 'break' ? (
          <div className={s.breakCard}>
            <Coffee size={28} aria-hidden />
            <h2>Break · {formatClock(Math.ceil((left ?? 0) / 1000))}</h2>
            <p>Stretch, rest your eyes. The next pose starts when the break ends.</p>
            <Button onClick={() => dispatch({ type: 'next' })}>Skip break</Button>
          </div>
        ) : image ? (
          <ToolStage
            key={`${state.index}`}
            src={mediaUrl(image.previewUrl)}
            alt={`Pose ${slot.pose + 1}`}
            autoFlip={!!flips[slot.pose]}
            tools={tools.state}
            settings={tools.settings}
            guides={tools.guides}
            onGuideMove={tools.moveGuide}
            onError={() => dispatch({ type: 'missing' })}
            blur={blur}
            overlay={annotate.open ? (frame) => <AnnotateLayer annotate={annotate} {...frame} /> : undefined}
            cover={
              memory && phase === 'draw' && !showing ? (
                <DrawCard memory={memory} draw={slot.seconds} canPeek={canPeek} peeks={state.peeks} onPeek={peek} />
              ) : undefined
            }
          />
        ) : null}
        {state.paused && !confirming && phase !== 'compare' ? (
          <div className={s.pausedPill}>{touch ? 'Paused' : 'Paused · Space to go on'}</div>
        ) : memory && phase === 'study' ? (
          <div className={s.pausedPill}>Study · it hides when the time is up</div>
        ) : showing ? (
          <div className={s.pausedPill}>{touch ? 'Peeking · let go to hide' : 'Peeking · let go of Q to hide'}</div>
        ) : null}
        {memory && phase === 'compare' && (
          <div className={s.compareBar}>
            <span>Compare with your drawing</span>
            <Button variant="primary" icon={<SkipForward size={14} aria-hidden />} onClick={nextPose} autoFocus>
              {last ? 'Finish' : 'Next pose'}
            </Button>
          </div>
        )}
        <div className={cx(s.keys, !hintShown && s.keysFaded, !annotate.open && 'key-hint')} aria-hidden>
          {annotate.open ? (
            <>
              {state.paused && phase !== 'compare' ? 'Timer paused while annotating' : ''}
              <span className="key-hint">
                {state.paused && phase !== 'compare' ? ' · ' : ''}
                <Kbd>Ctrl S</Kbd> export PNG · drawings clear on the next pose · <KeyOf id="practice.annotate"> or </KeyOf>
                <Kbd>Esc</Kbd> annotate off
              </span>
            </>
          ) : phase === 'compare' ? (
            <span className="key-hint">
              <Kbd>Space</Kbd> or <Kbd>→</Kbd> next pose · <Kbd>←</Kbd> previous · <KeyOf id="practice.rail"> {railHidden ? 'shows tools' : 'hide tools'} · </KeyOf>
              <Kbd>Esc</Kbd> stop
            </span>
          ) : (
            <span className="key-hint">
              <Kbd>Space</Kbd> pause · <Kbd>← →</Kbd> previous / next ·{' '}
              {canPeek && <KeyOf id="practice.peek"> hold to peek · </KeyOf>}
              <KeyOf id="practice.fullscreen"> full screen · </KeyOf>
              <KeyOf id="practice.rail"> {railHidden ? 'shows tools' : 'hide tools'} · </KeyOf>
              <Kbd>Esc</Kbd> stop
            </span>
          )}
        </div>
      </div>

      {railHidden ? (
        <>
          <div className={s.corner}>
            {timer}
            {where}
          </div>
          <div className={s.title}>{run.title}</div>
          {phase !== 'compare' && <div className={s.transport}>{transport}</div>}
          <button type="button" className={s.showRail} aria-label={withKey('Show tools', 'practice.rail')} title={withKey('Show tools', 'practice.rail')} onClick={() => setRailHidden(false)}>
            <ChevronLeft size={14} aria-hidden />
          </button>
        </>
      ) : (
        <aside className={s.rail}>
          <div className={s.head}>
            {timer}
            <div className={s.toggles}>
              <IconButton
                label={sound ? 'Sound on' : 'Sound off'}
                aria-pressed={sound}
                size="sm"
                className={cx(s.toggle, sound && s.toggleOn)}
                onClick={() => setSound(!sound)}
              >
                {sound ? <Volume2 size={15} aria-hidden /> : <VolumeX size={15} aria-hidden />}
              </IconButton>
              <IconButton label={fullscreen ? 'Leave full screen (F)' : 'Full screen (F)'} size="sm" className={s.toggle} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize size={15} aria-hidden /> : <Maximize size={15} aria-hidden />}
              </IconButton>
              <IconButton label="Hide tools (Tab)" size="sm" className={cx(s.toggle, s.hide)} onClick={() => setRailHidden(true)}>
                <PanelRightClose size={15} aria-hidden />
              </IconButton>
            </div>
          </div>
          {where}
          <div className={s.controls}>{transport}</div>
          <ToolRail tools={tools} />
          {annotates && <AnnotateRail annotate={annotate} available={canAnnotate} onToggle={() => (annotate.open ? closeAnnotate() : openAnnotate())} onExport={exportPng} />}
          <div className={s.railEnd}>
            <Button className={s.stop} icon={<Square size={11} fill="currentColor" aria-hidden />} onClick={askStop}>
              Stop session
            </Button>
          </div>
        </aside>
      )}

      {confirming && (
        <div className={s.confirmBackdrop}>
          <div className={s.confirm} role="alertdialog" aria-modal="true" aria-labelledby="practice-end-title">
            <h2 id="practice-end-title">End session?</h2>
            <p>{confirming.drawn ? 'The poses you drew so far are kept.' : 'No pose is drawn yet, so nothing is kept.'}</p>
            <div className={s.confirmButtons}>
              <Button onClick={keepGoing} autoFocus>
                Keep drawing
              </Button>
              <Button variant="primary" onClick={stop}>
                End session
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

/** Study and drawing as two parts of the bar; the drawing part is empty with no limit. */
function MemoryProgress({
  memory,
  draw,
  phase,
  progress,
  warn,
}: {
  memory: MemoryInfo;
  draw: number | null;
  phase: 'study' | 'draw' | 'compare';
  progress: number;
  warn: boolean;
}) {
  // the study part is as wide as its share of the pose, within reason
  const share = draw === null ? 0.25 : Math.min(0.5, Math.max(0.1, memory.study / (memory.study + draw)));
  const study = phase === 'study' ? progress : 1;
  const drawing = phase === 'study' ? 0 : phase === 'compare' ? 1 : draw === null ? 0 : progress;
  return (
    <div className={s.memoryProgress} aria-hidden>
      <div className={s.memoryPart} style={{ width: `${share * 100}%` }}>
        <div className={cx(s.bar, s.barStudy)} style={{ width: `${study * 100}%` }} />
      </div>
      <div className={s.memoryPart} style={{ flex: 1 }}>
        <div className={cx(s.bar, warn && s.barWarn)} style={{ width: `${drawing * 100}%` }} />
      </div>
    </div>
  );
}

/** In the image's place while drawing from memory. */
function DrawCard({ memory, draw, canPeek, peeks, onPeek }: { memory: MemoryInfo; draw: number | null; canPeek: boolean; peeks: number; onPeek: () => void }) {
  const next = useIsTouch() ? 'Tap the next button' : 'Press →';
  const text =
    draw === null
      ? memory.compare
        ? `${next} when you’re done to see the image again.`
        : `${next} when you’re done.`
      : memory.compare
        ? 'The image comes back when the drawing time ends.'
        : 'The next pose starts when the drawing time ends.';
  return (
    <div className={s.drawCard}>
      <h2>Draw from memory</h2>
      <p>{text}</p>
      <p className={s.drawTimes}>
        Study {formatDuration(memory.study)} <Check size={13} aria-label="done" /> · Drawing {draw === null ? 'no limit' : formatDuration(draw)}
      </p>
      {canPeek && (
        <Button
          size="sm"
          variant="ghost"
          icon={<Eye size={14} aria-hidden />}
          onPointerDown={(e) => {
            e.preventDefault();
            onPeek();
          }}
          title="Hold to see the image (Q)"
        >
          Hold to peek{peeks > 0 ? ` · ${peeks === 1 ? '1 peek' : `${peeks} peeks`} so far` : ''}
        </Button>
      )}
    </div>
  );
}
