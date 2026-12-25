import { RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Button, Segmented, Switch } from '@/components/ui';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { Popover } from '@/components/ui/Popover';
import { useIsTouch } from '@/lib/device';
import { COLOURS, type Graduation, type RulerStyle } from './annotate';
import t from '../tools/Tools.module.css';
import s from './Annotate.module.css';

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className={t.slider}>
      <span className={t.sliderHead}>
        <span className={t.muted}>{label}</span>
        <span className={t.value}>
          {value.toFixed(1)}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={s.check}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/**
 * A ruler's settings, or the defaults new rulers get. Floats at `at`
 * (window coordinates), kept inside the window; a click elsewhere
 * closes it (Escape is up to the session screen).
 */
export function RulerPanel({
  title,
  style: st,
  at,
  unitLine = false,
  defaults = false,
  onChange,
  onReset,
  onRemove,
  onClose,
}: {
  title: string;
  style: RulerStyle;
  at: { x: number; y: number };
  /** The unit line has no notches of its own. */
  unitLine?: boolean;
  /** The defaults: colour and line width come from the pen, so they aren't here. */
  defaults?: boolean;
  onChange: (patch: Partial<RulerStyle>) => void;
  /** Back to the defaults (left out for the defaults themselves). */
  onReset?: () => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const touch = useIsTouch();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const [colourOpen, setColourOpen] = useState(false);

  useLayoutEffect(() => {
    const p = ref.current;
    if (!p) return;
    const left = Math.max(8, Math.min(at.x, window.innerWidth - p.offsetWidth - 8));
    const top = Math.max(8, Math.min(at.y, window.innerHeight - p.offsetHeight - 8));
    setPos({ left, top });
  }, [at.x, at.y, st.graduation]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element;
      // the colour picker lives in a popover outside the panel
      if (ref.current?.contains(target) || target.closest?.('[role="dialog"]')) return;
      close.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);

  return (
    <div
      ref={ref}
      className={s.rulerPanel}
      style={pos}
      role="dialog"
      aria-label={title}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className={s.rulerHead}>
        <span>{title}</span>
        <button type="button" className={s.rulerClose} aria-label="Close" onClick={onClose}>
          <X size={14} aria-hidden />
        </button>
      </div>
      {!defaults && (
        <div className={s.rulerRow}>
          <span className={t.muted}>Colour</span>
          <Popover
            open={colourOpen}
            align="right"
            onOpenChange={setColourOpen}
            trigger={({ toggle }) => (
              <button type="button" className={s.colourSquareSm} style={{ background: st.colour }} aria-label="Colour" title={st.colour} onClick={toggle} />
            )}
          >
            {(closePicker) => (
              <ColorPicker
                initial={st.colour}
                eyedropper
                title="Ruler colour"
                suggestions={['#3b6fe0', ...COLOURS.map((c) => c.value).filter((c) => c !== '#3b6fe0')]}
                suggestionsLabel="Quick colours"
                cancelLabel="Cancel"
                onPick={(colour) => {
                  onChange({ colour });
                  closePicker();
                }}
                onCancel={closePicker}
              />
            )}
          </Popover>
        </div>
      )}
      <label className={s.rulerRow}>
        <span className={t.muted}>Show length</span>
        <Switch checked={st.showValue} onChange={(showValue) => onChange({ showValue })} />
      </label>
      {!unitLine && (
        <>
          <div className={t.panelLabel}>Notches</div>
          <div className={s.fill}>
            <Segmented<Graduation>
              label="Notches"
              value={st.graduation}
              onChange={(graduation) => onChange({ graduation })}
              options={[
                { value: 'none', label: 'None' },
                { value: 'units', label: 'Units' },
                { value: 'proportions', label: 'Proportions' },
              ]}
            />
          </div>
          {st.graduation === 'proportions' && (
            <div className={s.proportions}>
              <Check label="Half (½)" checked={st.halves} onChange={(halves) => onChange({ halves })} />
              <Check label="Thirds (⅓, ⅔)" checked={st.thirds} onChange={(thirds) => onChange({ thirds })} />
              <Check label="Quarters (¼, ¾)" checked={st.quarters} onChange={(quarters) => onChange({ quarters })} />
              <Check label="Show labels" checked={st.proportionLabels} onChange={(proportionLabels) => onChange({ proportionLabels })} />
            </div>
          )}
        </>
      )}
      <Slider label="Notch size" value={st.notchSize} min={0.5} max={2} step={0.1} unit="×" onChange={(notchSize) => onChange({ notchSize })} />
      <Slider label="Length label size" value={st.valueSize} min={0.5} max={2} step={0.1} unit="×" onChange={(valueSize) => onChange({ valueSize })} />
      {!defaults && <Slider label="Line width" value={st.lineWidth} min={1} max={40} step={0.5} unit=" px" onChange={(lineWidth) => onChange({ lineWidth })} />}
      {(onReset || onRemove) && (
        <div className={s.rulerFoot}>
          {onReset && (
            <Button size="sm" icon={<RotateCcw size={13} aria-hidden />} onClick={onReset} title="Use the ruler defaults again">
              Reset
            </Button>
          )}
          {onRemove && (
            <Button size="sm" variant="ghost" icon={<Trash2 size={13} aria-hidden />} onClick={onRemove}>
              Remove
            </Button>
          )}
        </div>
      )}
      {!onReset && <p className={t.hint}>New rulers start with these, in the pen’s colour and stroke. {touch ? 'Hold' : 'Right-click'} a ruler to change only that one.</p>}
    </div>
  );
}
