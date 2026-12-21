import { AlignCenter, AlignLeft, AlignRight, Bold, Check, ChevronDown, Circle, Highlighter, Italic, Minus, MoveUpRight, Pencil, Square, X } from 'lucide-react';
import { cx, Menu, MenuItem, Switch } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import type { Tool } from './BoardCanvas';
import s from './ToolPanel.module.css';
import { FONT_FAMILY, FONT_LABEL, MAX_TEXT_SIZE } from './text';
import { BACKGROUND_COLOURS, FIXED_COLOURS, type ToolStyle } from './toolStyle';
import type { FontKind } from './types';

const ICON = { size: 16, 'aria-hidden': true } as const;

export interface ToolPanelProps {
  tool: Tool;
  style: ToolStyle;
  onStyle: (style: ToolStyle) => void;
  onTool: (tool: Tool) => void;
  onClose: () => void;
  /** The main colours of the items on the board. */
  boardColours: string[];
  /** Open the colour picker, which calls back with the chosen colour. */
  pick: (at: { x: number; y: number }, initial: string | null, done: (hex: string) => void) => void;
}

/** Tools that have a settings panel (the eraser has nothing to set). */
export const PANEL_TOOLS: ReadonlySet<Tool> = new Set(['text', 'pen', 'highlighter', 'shape', 'arrow']);

const same = (a: string | null, b: string | null) => (a === null || b === null ? a === b : a.toLowerCase() === b.toLowerCase());

function Swatches({ label, value, options, boardColours, onPick, pick }: { label: string; value: string | null; options: { value: string | null; title: string; mark?: 'none' }[]; boardColours: string[]; onPick: (v: string | null) => void; pick: ToolPanelProps['pick'] }) {
  const all = [...options.map((o) => ({ ...o, mark: o.mark ?? (o.value === null ? ('auto' as const) : undefined) })), ...boardColours.filter((c) => !options.some((o) => same(o.value, c))).map((c) => ({ value: c, title: c, mark: undefined }))];
  const custom = value !== null && !all.some((o) => same(o.value, value));
  return (
    <div className={s.group}>
      <div className={s.label}>{label}</div>
      <div className={s.swatches} role="group" aria-label={label}>
        {all.map((o) => (
          <button
            key={o.value ?? o.title}
            type="button"
            title={o.title}
            aria-label={o.title}
            aria-pressed={same(o.value, value)}
            className={cx(s.swatch, o.mark === 'none' && s.swatchNone, o.mark === 'auto' && s.swatchAuto, same(o.value, value) && s.swatchOn)}
            style={o.value ? { background: o.value } : undefined}
            onClick={() => onPick(o.value)}
          />
        ))}
        <button
          type="button"
          title="Pick a colour…"
          aria-label="Pick a colour"
          className={cx(s.swatch, s.swatchCustom, custom && s.swatchOn)}
          style={custom ? { background: value! } : undefined}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            pick({ x: r.right + 8, y: r.top }, value, onPick);
          }}
        >
          +
        </button>
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, step = 1, format, onChange }: { label: string; value: number; min: number; max: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className={s.row}>
      <span className={s.label}>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      <span className={s.value}>{format ? format(value) : value}</span>
    </label>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={s.row}>
      <span className={s.label}>{label}</span>
      <span className={s.spacer} />
      <Switch checked={on} onChange={onChange} aria-label={label} />
    </label>
  );
}

function Buttons<T extends string>({ value, options, onChange }: { value: T | null; options: { value: T; label: string; icon: React.ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className={s.buttons}>
      {options.map((o) => (
        <button key={o.value} type="button" title={o.label} aria-label={o.label} aria-pressed={value === o.value} className={cx(s.tile, value === o.value && s.tileOn)} onClick={() => onChange(o.value)}>
          {o.icon}
        </button>
      ))}
    </div>
  );
}

const pct = (v: number) => `${v} %`;

/**
 * A small settings panel beside the tool menu, shown while a drawing tool is
 * active. It sets how the next thing the tool draws looks.
 */
export function ToolPanel({ tool, style, onStyle, onTool, onClose, boardColours, pick }: ToolPanelProps) {
  if (!PANEL_TOOLS.has(tool)) return null;

  let title = 'Text';
  let body: React.ReactNode = null;

  if (tool === 'text') {
    const t = style.text;
    const set = (patch: Partial<ToolStyle['text']>) => onStyle({ ...style, text: { ...t, ...patch } });
    title = 'Text';
    body = (
      <>
        <div className={s.row}>
          <span className={s.label}>Font</span>
          <Popover
            className={s.dropdownWrap}
            matchWidth
            trigger={({ open, toggle }) => (
              <button type="button" className={s.dropdown} aria-haspopup="menu" aria-expanded={open} aria-label="Font" onClick={toggle}>
                <span>{FONT_LABEL[t.font]}</span>
                <ChevronDown size={14} aria-hidden />
              </button>
            )}
          >
            {(close) => (
              <Menu label="Font" className={s.fontMenu}>
                {(Object.keys(FONT_LABEL) as FontKind[]).map((f) => (
                  <MenuItem
                    key={f}
                    role="menuitemradio"
                    aria-checked={t.font === f}
                    onClick={() => {
                      set({ font: f });
                      close();
                    }}
                  >
                    <Check size={14} aria-hidden style={{ visibility: t.font === f ? undefined : 'hidden' }} />
                    <span className={s.fontName} style={{ fontFamily: FONT_FAMILY[f] }}>{FONT_LABEL[f]}</span>
                  </MenuItem>
                ))}
              </Menu>
            )}
          </Popover>
          <input className={s.number} type="number" min={8} max={MAX_TEXT_SIZE} aria-label="Font size" value={t.size} onChange={(e) => set({ size: Math.min(MAX_TEXT_SIZE, Math.max(8, Number(e.target.value) || t.size)) })} />
        </div>
        <div className={s.row}>
          <button type="button" title="Bold" aria-label="Bold" aria-pressed={t.bold} className={cx(s.tile, t.bold && s.tileOn)} onClick={() => set({ bold: !t.bold })}>
            <Bold {...ICON} />
          </button>
          <button type="button" title="Italic" aria-label="Italic" aria-pressed={t.italic} className={cx(s.tile, t.italic && s.tileOn)} onClick={() => set({ italic: !t.italic })}>
            <Italic {...ICON} />
          </button>
          <span className={s.spacer} />
          <Buttons
            value={t.align}
            onChange={(align) => set({ align })}
            options={[
              { value: 'left', label: 'Align left', icon: <AlignLeft {...ICON} /> },
              { value: 'center', label: 'Align centre', icon: <AlignCenter {...ICON} /> },
              { value: 'right', label: 'Align right', icon: <AlignRight {...ICON} /> },
            ]}
          />
        </div>
        <Slider label="Opacity" value={Math.round(t.opacity * 100)} min={5} max={100} step={5} format={pct} onChange={(v) => set({ opacity: v / 100 })} />
        <Toggle label="Background" on={!!t.background} onChange={(on) => set({ background: on ? (BACKGROUND_COLOURS[1]!.value as string) : null })} />
        {t.background && <Swatches label="Background colour" value={t.background} options={BACKGROUND_COLOURS.filter((o) => o.value !== null)} boardColours={[]} onPick={(v) => set({ background: v ?? null })} pick={pick} />}
        <Swatches label="Text colour" value={t.color} options={FIXED_COLOURS} boardColours={boardColours} onPick={(v) => set({ color: v })} pick={pick} />
      </>
    );
  } else if (tool === 'pen' || tool === 'highlighter') {
    const k = tool === 'pen' ? 'pen' : 'highlighter';
    const st = style[k];
    const set = (patch: Partial<typeof st>) => onStyle({ ...style, [k]: { ...st, ...patch } });
    title = 'Draw';
    body = (
      <>
        <Buttons
          value={tool}
          onChange={(t) => onTool(t)}
          options={[
            { value: 'pen' as Tool, label: 'Pen', icon: <Pencil {...ICON} /> },
            { value: 'highlighter' as Tool, label: 'Highlighter', icon: <Highlighter {...ICON} /> },
          ]}
        />
        <Slider label="Stroke width" value={st.thickness} min={1} max={40} onChange={(v) => set({ thickness: v })} />
        <Slider label="Opacity" value={Math.round(st.opacity * 100)} min={5} max={100} step={5} format={pct} onChange={(v) => set({ opacity: v / 100 })} />
        <Swatches label="Stroke colour" value={st.color} options={FIXED_COLOURS} boardColours={boardColours} onPick={(v) => set({ color: v as never })} pick={pick} />
      </>
    );
  } else {
    // shapes, lines and arrows share one panel with a row of types
    const sh = style.shape;
    const ar = style.arrow;
    const current = tool === 'shape' ? sh.shape : ar.heads === 'none' ? 'line' : 'arrow';
    const active = tool === 'shape' ? sh : ar;
    const setActive = (patch: Partial<ToolStyle['shape']> & Partial<ToolStyle['arrow']>) => onStyle(tool === 'shape' ? { ...style, shape: { ...sh, ...patch } } : { ...style, arrow: { ...ar, ...patch } });
    title = 'Shape';
    body = (
      <>
        <Buttons
          value={current}
          onChange={(v) => {
            if (v === 'ellipse' || v === 'rect') {
              onStyle({ ...style, shape: { ...sh, shape: v } });
              onTool('shape');
            } else {
              onStyle({ ...style, arrow: { ...ar, heads: v === 'line' ? 'none' : 'end' } });
              onTool('arrow');
            }
          }}
          options={[
            { value: 'ellipse', label: 'Ellipse', icon: <Circle {...ICON} /> },
            { value: 'rect', label: 'Rectangle', icon: <Square {...ICON} /> },
            { value: 'line', label: 'Line', icon: <Minus {...ICON} /> },
            { value: 'arrow', label: 'Arrow', icon: <MoveUpRight {...ICON} /> },
          ]}
        />
        <Slider label="Stroke width" value={active.thickness} min={tool === 'shape' ? 0 : 1} max={40} format={(v) => (v === 0 ? 'none' : `${v}`)} onChange={(v) => setActive({ thickness: v })} />
        <Slider label="Opacity" value={Math.round(active.opacity * 100)} min={5} max={100} step={5} format={pct} onChange={(v) => setActive({ opacity: v / 100 })} />
        {tool === 'shape' && <Toggle label="Fill" on={!!sh.fill} onChange={(on) => setActive({ fill: on ? '#3b6fe0' : null })} />}
        <Swatches label="Stroke colour" value={active.color} options={FIXED_COLOURS} boardColours={boardColours} onPick={(v) => setActive({ color: v })} pick={pick} />
        {tool === 'shape' && sh.fill && <Swatches label="Fill colour" value={sh.fill} options={FIXED_COLOURS.filter((o) => o.value !== null)} boardColours={boardColours} onPick={(v) => setActive({ fill: v })} pick={pick} />}
      </>
    );
  }

  return (
    <aside className={s.panel} aria-label={`${title} settings`} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <header className={s.head}>
        <span className={s.title}>{title} settings</span>
        <button type="button" className={s.close} aria-label="Close settings" title="Close (Esc)" onClick={onClose}>
          <X size={14} aria-hidden />
        </button>
      </header>
      {body}
    </aside>
  );
}
