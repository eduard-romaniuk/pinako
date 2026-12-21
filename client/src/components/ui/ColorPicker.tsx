import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { hexToHsv, hsvToHex, normalizeHex } from '@/lib/color';
import s from './ColorPicker.module.css';

interface EyeDropperApi {
  open: () => Promise<{ sRGBHex: string }>;
}
/** The browser's screen colour picker, where it has one (Chromium; not Firefox or Safari). */
const eyeDropper = (): (new () => EyeDropperApi) | null => (typeof window !== 'undefined' && (window as unknown as { EyeDropper?: new () => EyeDropperApi }).EyeDropper) || null;

interface Props {
  initial?: string | null;
  onPick: (hex: string) => void;
  onCancel?: () => void;
  /** A heading above the picker. */
  title?: string;
  applyLabel?: string;
  cancelLabel?: string;
  /** A Pick button that takes a colour from anywhere on screen (hidden where the browser can't). */
  eyedropper?: boolean;
  /** Colours to start from, shown under the field with `suggestionsLabel` above them. */
  suggestions?: string[];
  suggestionsLabel?: string;
}

/**
 * Pick any colour: a saturation/brightness square, a hue strip and a hex
 * field. Calls `onPick` with "#rrggbb" when the user presses Apply.
 */
export function ColorPicker({ initial, onPick, onCancel, title, applyLabel = 'Apply', cancelLabel = 'Back', eyedropper = false, suggestions, suggestionsLabel }: Props) {
  const [hsv, setHsv] = useState(() => hexToHsv(normalizeHex(initial ?? '') ?? '#3b6fe0'));
  const hex = hsvToHex(hsv);
  const [text, setText] = useState(hex);
  const area = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);

  const set = (next: typeof hsv) => {
    setHsv(next);
    setText(hsvToHex(next));
  };

  const drag = (el: React.RefObject<HTMLDivElement | null>, apply: (x: number, y: number) => void) => (e: ReactPointerEvent) => {
    const box = el.current;
    if (!box) return;
    const move = (ev: { clientX: number; clientY: number }) => {
      const r = box.getBoundingClientRect();
      const clamp = (v: number) => Math.min(1, Math.max(0, v));
      apply(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height));
    };
    move(e);
    box.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => move(ev);
    const onUp = () => {
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerup', onUp);
    };
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerup', onUp);
  };

  const Dropper = eyedropper ? eyeDropper() : null;
  const take = (value: string) => {
    const v = normalizeHex(value);
    if (v) set(hexToHsv(v));
  };

  return (
    <div className={s.picker}>
      {title && <div className={s.title}>{title}</div>}
      <div
        ref={area}
        className={s.area}
        style={{ backgroundColor: hsvToHex({ h: hsv.h, s: 1, v: 1 }) }}
        onPointerDown={drag(area, (x, y) => set({ ...hsv, s: x, v: 1 - y }))}
      >
        <span className={s.areaThumb} style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
      </div>
      <div ref={strip} className={s.hue} onPointerDown={drag(strip, (x) => set({ ...hsv, h: x * 360 }))}>
        <span className={s.hueThumb} style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>
      <div className={s.row}>
        <span className={s.swatch} style={{ background: hex }} />
        <input
          className={s.hex}
          aria-label="Hex colour"
          value={text}
          spellCheck={false}
          maxLength={7}
          onChange={(e) => {
            setText(e.target.value);
            const v = normalizeHex(e.target.value);
            if (v) setHsv(hexToHsv(v));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onPick(hex);
          }}
        />
        {Dropper && (
          <button
            type="button"
            className={s.cancel}
            title="Pick a colour from the screen"
            onClick={() => {
              new Dropper().open().then(
                (r) => take(r.sRGBHex),
                () => {},
              );
            }}
          >
            Pick
          </button>
        )}
      </div>
      {!!suggestions?.length && (
        <div className={s.suggestions}>
          {suggestionsLabel && <span className={s.label}>{suggestionsLabel}</span>}
          <div className={s.chips}>
            {suggestions.map((c) => (
              <button key={c} type="button" className={s.chip} style={{ background: c }} title={c} aria-label={`Use ${c}`} onClick={() => take(c)} />
            ))}
          </div>
        </div>
      )}
      <div className={s.actions}>
        {onCancel && (
          <button type="button" className={s.cancel} onClick={onCancel}>
            {cancelLabel}
          </button>
        )}
        <button type="button" className={s.apply} onClick={() => onPick(hex)}>
          {applyLabel}
        </button>
      </div>
    </div>
  );
}
