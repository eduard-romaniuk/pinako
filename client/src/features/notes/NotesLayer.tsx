import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, cx } from '@/components/ui';
import { byFinger } from '@/lib/longPress';
import { transformCss, type ViewTransform } from '@/features/viewer-tools/viewTransform';
import { HANDLES, MIN_PX, moveRect, NOTE_MAX, pointIn, polygonRect, rectFromPoints, rectPolygon, rectStyle, resizeRect, type Handle, type Rect } from './rect';
import type { NotesCtl } from './useNotes';
import s from './Notes.module.css';

const GAP = 8;
const MARGIN = 8;

/**
 * Content drawn over the page next to an element, following it while the
 * image zooms or scrolls, and kept inside the window.
 */
function Floating({ anchor, className, children }: { anchor: HTMLElement | null; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    let frame = 0;
    let last = '';
    const place = () => {
      const a = anchor?.getBoundingClientRect();
      const el = box.current;
      if (a && el) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        let left = a.right + GAP;
        if (left + w > window.innerWidth - MARGIN) left = a.left - GAP - w;
        left = Math.max(MARGIN, Math.min(left, window.innerWidth - w - MARGIN));
        const top = Math.max(MARGIN, Math.min(a.top, window.innerHeight - h - MARGIN));
        const key = `${left},${top}`;
        if (key !== last) {
          last = key;
          setStyle({ left, top });
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [anchor]);
  return createPortal(
    <div ref={box} className={cx(s.floating, className)} style={style} data-note-keep>
      {children}
    </div>,
    document.body,
  );
}

/** The text box for a new or selected note. */
function NoteEditor({
  anchor,
  text,
  isNew,
  onSave,
  onCancel,
  onDelete,
}: {
  anchor: HTMLElement | null;
  text: string;
  isNew: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [value, setValue] = useState(text);
  const field = useRef<HTMLTextAreaElement>(null);
  // Focused once placed: the box is hidden until then, and hidden fields can't take focus.
  useEffect(() => {
    if (!isNew) return;
    const frame = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isNew]);
  const ok = value.trim() !== '' && value !== text;
  const save = () => ok && onSave(value);
  return (
    <Floating anchor={anchor} className={s.editor}>
      <textarea
        className={s.textarea}
        aria-label="Note text"
        placeholder="What's worth noting here?"
        value={value}
        maxLength={NOTE_MAX}
        ref={field}
        rows={3}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
      />
      <div className={s.editorRow}>
        {onDelete && (
          <Button variant="ghost" size="sm" className={s.delete} onClick={onDelete}>
            Delete
          </Button>
        )}
        <span className={s.spacer} />
        <Button variant="secondary" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" disabled={!ok} onClick={save} title="Save (Ctrl + Enter)">
          Save
        </Button>
      </div>
    </Floating>
  );
}

type Gesture =
  | { kind: 'draw'; box: DOMRect; ax: number; ay: number }
  | {
      kind: 'move' | 'resize';
      box: DOMRect;
      index: number;
      handle?: Handle;
      rect: Rect;
      cx: number;
      cy: number;
      moved: boolean;
    };

/**
 * The notes over the image, in the image's own box, so they follow zoom,
 * pan and the view tools. Editors draw new boxes, select a box to move it,
 * resize it from its handles and edit its text.
 */
export function NotesLayer({ ctl, transform, onReveal }: { ctl: NotesCtl; transform: ViewTransform; onReveal: (el: Element) => void }) {
  const layer = useRef<HTMLDivElement>(null);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const draftBox = useRef<HTMLDivElement | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const gesture = useRef<Gesture | null>(null);
  // The box being drawn, moved or resized, before it is saved.
  const [live, setLive] = useState<{
    index: number | 'new';
    rect: Rect;
  } | null>(null);
  const click = useRef<{ x: number; y: number } | null>(null);
  // A drag is under way: the text box and the tooltip wait for it to end.
  const [busy, setBusy] = useState(false);

  const { notes, shown, active, hover, editable, draft } = ctl;
  const visible = shown || ctl.drawing || draft !== null;

  // Scroll a note picked in the inspector into view.
  useEffect(() => {
    if (!ctl.reveal || ctl.active === null) return;
    const el = boxes.current[ctl.active];
    if (el) onReveal(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl.reveal]);

  // The text box sits next to the selected box (or the new one).
  const focus = draft ? 'draft' : active;
  useLayoutEffect(() => {
    setAnchor(focus === 'draft' ? draftBox.current : focus !== null ? (boxes.current[focus] ?? null) : null);
  }, [focus, notes.length]);

  // A click anywhere else leaves the selected note (a new one waits for Save or Cancel).
  useEffect(() => {
    if (active === null || draft) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element) || !e.target.closest('[data-note-keep]')) ctl.select(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  });

  // A second finger means a pinch: the first one wasn't moving or drawing a note after all.
  useEffect(() => {
    if (!busy) return;
    const onDown = (e: PointerEvent) => {
      if (e.isPrimary) return;
      gesture.current = null;
      setLive(null);
      setBusy(false);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [busy]);

  const minW = (g: Gesture) => MIN_PX / g.box.width;
  const minH = (g: Gesture) => MIN_PX / g.box.height;

  const begin = (e: React.PointerEvent, g: Gesture) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    gesture.current = g;
    setBusy(true);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const p = pointIn(g.box, e.clientX, e.clientY);
    if (g.kind === 'draw') {
      setLive({ index: 'new', rect: rectFromPoints(g.ax, g.ay, p.x, p.y) });
      return;
    }
    const dx = p.x - g.cx;
    const dy = p.y - g.cy;
    if (!g.moved && Math.abs(dx * g.box.width) < 3 && Math.abs(dy * g.box.height) < 3) return;
    g.moved = true;
    setLive({
      index: g.index,
      rect: g.kind === 'move' ? moveRect(g.rect, dx, dy) : resizeRect(g.rect, g.handle!, dx, dy, minW(g), minH(g)),
    });
  };

  const onUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    gesture.current = null;
    setBusy(false);
    const el = e.currentTarget as Element;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const r = live?.rect;
    setLive(null);
    if (!r) return;
    if (g.kind === 'draw') {
      if (r.w * g.box.width >= MIN_PX && r.h * g.box.height >= MIN_PX) ctl.setDraft(r);
    } else if (g.moved) {
      ctl.save(notes.map((n, i) => (i === g.index ? { ...n, polygon: rectPolygon(r) } : n)));
    }
  };

  const startDraw = (e: React.PointerEvent) => {
    const box = layer.current!.getBoundingClientRect();
    const p = pointIn(box, e.clientX, e.clientY);
    begin(e, { kind: 'draw', box, ax: p.x, ay: p.y });
  };

  const startEdit = (e: React.PointerEvent, index: number, handle?: Handle) => {
    if (!editable || ctl.drawing || draft) return;
    // A finger on a note may be there to move the image: a tap selects the note, and only then does a finger move it.
    if (byFinger() && index !== active) return;
    const box = layer.current!.getBoundingClientRect();
    const p = pointIn(box, e.clientX, e.clientY);
    ctl.select(index);
    begin(e, {
      kind: handle ? 'resize' : 'move',
      box,
      index,
      handle,
      rect: polygonRect(notes[index]!.polygon),
      cx: p.x,
      cy: p.y,
      moved: false,
    });
  };

  // Mirrored or turned with the image, but the numbers stay readable.
  const t = transformCss(transform);
  const upright = t
    ? {
        transform: `rotate(${-transform.rotate}deg) scale(${transform.flipH ? -1 : 1}, ${transform.flipV ? -1 : 1})`,
      }
    : undefined;

  const tipFor = hover ?? (!editable ? active : null);
  const showTip = visible && tipFor !== null && tipFor < notes.length && !busy && !(editable && tipFor === active);

  return (
    <div
      ref={layer}
      className={cx(s.layer, ctl.drawing && s.drawing)}
      onPointerDown={ctl.drawing ? startDraw : undefined}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {visible &&
        notes.map((n, i) => {
          const r = live && live.index === i ? live.rect : polygonRect(n.polygon);
          const on = i === active || i === hover;
          return (
            <div
              key={i}
              ref={(el) => {
                boxes.current[i] = el;
              }}
              data-note-keep
              className={cx(s.box, on && s.on, editable && s.editable, i === active && s.active)}
              style={rectStyle(r)}
              onPointerEnter={() => ctl.setHover(i)}
              onPointerLeave={() => ctl.setHover(null)}
              onPointerDown={(e) => {
                click.current = { x: e.clientX, y: e.clientY };
                startEdit(e, i);
              }}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onClick={(e) => {
                const finger = byFinger();
                if (editable && (!finger || i === active)) return;
                const c = click.current;
                if (c && Math.hypot(e.clientX - c.x, e.clientY - c.y) > (finger ? 12 : 4)) return;
                ctl.select(i === active ? null : i);
              }}
            >
              <span className={s.number} style={upright}>
                {i + 1}
              </span>
              {editable && i === active && HANDLES.map((h) => <span key={h} className={cx(s.handle, s[`h_${h}`])} onPointerDown={(e) => startEdit(e, i, h)} />)}
            </div>
          );
        })}
      {(draft || live?.index === 'new') && (
        <div ref={draftBox} data-note-keep className={cx(s.box, s.draft)} style={rectStyle(live?.index === 'new' ? live.rect : draft!)} />
      )}
      {showTip && (
        <Floating anchor={boxes.current[tipFor!] ?? null} className={s.tip}>
          {notes[tipFor!]!.text}
        </Floating>
      )}
      {editable && focus !== null && !busy && anchor && (
        <NoteEditor
          key={focus === 'draft' ? 'draft' : `${focus}:${notes[focus]?.text}`}
          anchor={anchor}
          isNew={focus === 'draft'}
          text={focus === 'draft' ? '' : (notes[focus]?.text ?? '')}
          onCancel={() => ctl.select(null)}
          onDelete={
            focus === 'draft'
              ? undefined
              : () => {
                  ctl.select(null);
                  ctl.save(notes.filter((_, i) => i !== focus));
                }
          }
          onSave={async (text) => {
            if (focus === 'draft') {
              const next = [...notes, { polygon: rectPolygon(draft!), text }];
              ctl.select(next.length - 1);
              if (!(await ctl.save(next))) ctl.select(null);
            } else {
              ctl.save(notes.map((n, i) => (i === focus ? { ...n, text } : n)));
            }
          }}
        />
      )}
    </div>
  );
}
