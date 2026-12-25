import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useVisibleArea } from '@/lib/visibleArea';
import { themeInk } from './drawing';
import { contrastInk, fontSize, FONT_FAMILY, layoutText, LINE_HEIGHT, MIN_TEXT_WIDTH, paddingOf } from './text';
import type { BoardElement, View } from './types';

/**
 * A text box over the board, where the words of a text are typed.
 * It sits exactly where the element is, at the zoom of the board. It ends
 * on a click elsewhere, on Escape or on Ctrl + Enter. `onLift` moves the
 * board up by so many pixels, when an on-screen keyboard covers the words.
 */
export function TextEditor({ el, view, onDone, onLift }: { el: BoardElement; view: View; onDone: (text: string) => void; onLift: (dy: number) => void }) {
  const [value, setValue] = useState(el.text ?? '');
  const area = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);
  const finish = (text: string) => {
    if (done.current) return;
    done.current = true;
    onDone(text);
  };

  const framed = !!el.background;
  const live = { ...el, text: value || ' ' };
  // an auto-width text grows with what is typed; the rest keep their width
  const layout = layoutText(live);
  const width = (el.auto ? layout.w + 8 : el.w) * view.scale;
  const pad = paddingOf(el) * view.scale;

  // Grow with the content, and focus the box when it opens.
  useLayoutEffect(() => {
    const a = area.current;
    if (!a) return;
    a.style.height = '0px';
    a.style.height = `${a.scrollHeight}px`;
  }, [value, view.scale, width]);
  useLayoutEffect(() => {
    const a = area.current;
    if (!a) return;
    a.focus({ preventScroll: true });
    // the caret goes to the end, so typing adds to the words
    a.setSelectionRange(a.value.length, a.value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the last line above an on-screen keyboard.
  const keyboard = useVisibleArea()?.bottom ?? 0;
  const lift = useRef(onLift);
  lift.current = onLift;
  useEffect(() => {
    if (keyboard < 120 || !area.current) return;
    const under = area.current.getBoundingClientRect().bottom + 24 - (document.documentElement.clientHeight - keyboard);
    if (under > 0) lift.current(under);
  }, [keyboard, value]);

  const box: React.CSSProperties = {
    position: 'absolute',
    left: view.x + el.x * view.scale,
    top: view.y + el.y * view.scale,
    width,
    transformOrigin: '0 0',
    transform: `rotate(${el.rotation}deg)`,
    zIndex: 6,
  };
  const cardBox: React.CSSProperties = framed ? { background: el.background, borderRadius: 6 * view.scale, padding: pad, boxSizing: 'border-box' } : {};
  const ink = el.color ?? (el.background ? contrastInk(el.background) : themeInk());

  return (
    <div style={{ ...box, ...cardBox }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      <textarea
        ref={area}
        value={value}
        aria-label="Text"
        spellCheck={false}
        rows={1}
        wrap={el.auto ? 'off' : 'soft'}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => finish(value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            finish(value);
          }
        }}
        style={{
          display: 'block',
          width: '100%',
          minWidth: MIN_TEXT_WIDTH * view.scale,
          margin: 0,
          padding: 0,
          border: 0,
          outline: framed ? 'none' : '1px dashed var(--primary)',
          outlineOffset: 3,
          resize: 'none',
          overflow: 'hidden',
          background: 'transparent',
          color: ink,
          caretColor: ink,
          fontFamily: FONT_FAMILY[el.font ?? 'sans'],
          fontSize: fontSize(el) * view.scale,
          fontWeight: el.bold ? 700 : 400,
          fontStyle: el.italic ? 'italic' : 'normal',
          lineHeight: LINE_HEIGHT,
          textAlign: el.align ?? 'left',
          wordBreak: 'break-word',
        }}
      />
    </div>
  );
}
