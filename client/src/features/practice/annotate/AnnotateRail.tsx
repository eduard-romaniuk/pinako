import {
  Circle,
  Download,
  DraftingCompass,
  Eraser,
  MoveUpRight,
  Pencil,
  Redo2,
  Ruler,
  RulerDimensionLine,
  Slash,
  Square,
  Trash2,
  Undo2,
  type LucideProps,
} from 'lucide-react';
import { Fragment, type ComponentType } from 'react';
import { cx, Switch } from '@/components/ui';
import { ColorPicker } from '@/components/ui/ColorPicker';
import { Popover } from '@/components/ui/Popover';
import { withKey } from '@/lib/shortcuts';
import { COLOURS, STROKE_MAX, STROKE_MIN, type AnnotateTool } from './annotate';
import type { Annotate } from './useAnnotate';
import { RulerPanel } from './RulerPanel';
import { RailSection } from '../tools/RailSection';
import t from '../tools/Tools.module.css';
import s from './Annotate.module.css';

/** In the rail's order: three to a row, with Measure after the first six. */
const TOOLS: { tool: AnnotateTool; label: string; name: string; key?: string; icon: ComponentType<LucideProps> }[] = [
  { tool: 'pencil', label: 'Pencil', name: 'Pencil', key: 'annotate.pencil', icon: Pencil },
  { tool: 'line', label: 'Line', name: 'Line', key: 'annotate.line', icon: Slash },
  { tool: 'arrow', label: 'Arrow', name: 'Arrow', icon: MoveUpRight },
  { tool: 'eraser', label: 'Eraser', name: 'Eraser', key: 'annotate.eraser', icon: Eraser },
  { tool: 'rect', label: 'Rect', name: 'Rectangle', icon: Square },
  { tool: 'ellipse', label: 'Ellipse', name: 'Ellipse', icon: Circle },
  { tool: 'measure', label: 'Ruler', name: 'Ruler · notches every unit; Shift keeps the length', key: 'annotate.ruler', icon: Ruler },
  { tool: 'unit', label: 'Unit', name: 'Define unit · drag a line one unit long', key: 'annotate.unit', icon: RulerDimensionLine },
  { tool: 'protractor', label: 'Protractor', name: 'Protractor · a ruler one unit long, turned towards the pointer', key: 'annotate.protractor', icon: DraftingCompass },
];

const shiftHint = (tool: AnnotateTool) =>
  ['line', 'arrow', 'unit'].includes(tool) ? ' · Shift for 45°' : ['rect', 'ellipse'].includes(tool) ? ' · Shift for square' : '';

/**
 * The Annotate section of the session's rail: an on/off switch with the
 * drawing tools under it. Off, only the switch shows and the drawing is
 * hidden.
 */
export function AnnotateRail({
  annotate: a,
  available,
  onToggle,
  onExport,
}: {
  annotate: Annotate;
  available: boolean;
  onToggle: () => void;
  onExport: () => void;
}) {
  return (
    <RailSection
      name="annotate"
      title="Annotate"
      actions={
        <label className={s.railHead} title={available ? withKey('Draw over the image; the timer pauses', 'practice.annotate') : 'Nothing to annotate here'}>
          <kbd className={cx(t.headKey, 'key-hint')}>A</kbd>
          <Switch checked={a.open} disabled={!available} onChange={onToggle} aria-label={withKey('Annotate', 'practice.annotate')} />
        </label>
      }
    >
      {a.open && (
        <>
          <div className={cx(t.buttons, t.buttons3, s.rail)} role="group" aria-label="Annotate tools">
            {TOOLS.map(({ tool, label, name, key, icon: Icon }, i) => {
              const on = a.tool === tool;
              const needsUnit = tool === 'protractor' && !a.drawing.unit;
              const ruler = tool === 'measure';
              return (
                <Fragment key={tool}>
                  {i === 6 && <div className={t.divider}>Measure</div>}
                  <button
                    type="button"
                    className={cx(t.tool, on && t.toolOn)}
                    aria-pressed={on}
                    disabled={needsUnit}
                    title={`${key ? withKey(name, key) : name}${shiftHint(tool)}${needsUnit ? ' · define a unit first' : ''}${ruler ? ' · right-click for ruler defaults' : ''}`}
                    onClick={() => a.setTool(tool)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!ruler) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      a.setRulerPanel({ id: 'defaults', x: r.left - 292, y: r.top });
                    }}
                  >
                    <Icon size={18} aria-hidden />
                    <span>{label}</span>
                    {key && <kbd className={cx(t.toolKey, 'key-hint')}>{key}</kbd>}
                  </button>
                </Fragment>
              );
            })}
          </div>
          <div className={cx(s.penRow, s.rail)}>
            <Popover
              open={a.menu === 'colour'}
              onOpenChange={(open) => a.setMenu(open ? 'colour' : null)}
              trigger={({ toggle }) => (
                <button
                  type="button"
                  className={s.colourSquare}
                  style={{ background: a.colour }}
                  title={`Colour ${a.colour} · click to change`}
                  aria-label="Colour"
                  onClick={toggle}
                />
              )}
            >
              {(close) => (
                <ColorPicker
                  key={a.colour}
                  initial={a.colour}
                  eyedropper
                  title="Pen colour"
                  suggestions={COLOURS.map((c) => c.value)}
                  suggestionsLabel="Quick colours"
                  onPick={(c) => {
                    a.setColour(c);
                    close();
                  }}
                  onCancel={close}
                  cancelLabel="Cancel"
                />
              )}
            </Popover>
            <label className={cx(t.slider, s.stroke)}>
              <span className={t.sliderHead}>
                <span className={t.muted}>Stroke</span>
                <span className={t.value}>{a.size} px</span>
              </span>
              <input type="range" min={STROKE_MIN} max={STROKE_MAX} step={1} value={a.size} onChange={(e) => a.setSize(Number(e.target.value))} />
            </label>
          </div>
          {a.rulerPanel?.id === 'defaults' && (
            <RulerPanel
              title="Ruler defaults"
              style={a.rulerDefaults}
              defaults
              at={{ x: a.rulerPanel.x, y: a.rulerPanel.y }}
              onChange={(patch) => a.setRulerDefaults(patch)}
              onClose={() => a.setRulerPanel(null)}
            />
          )}
          <div className={cx(s.actions, s.rail)}>
            <button type="button" className={s.action} title="Undo (Ctrl + Z)" aria-label="Undo" disabled={!a.canUndo} onClick={a.undo}>
              <Undo2 size={16} aria-hidden />
            </button>
            <button type="button" className={s.action} title="Redo (Ctrl + Shift + Z)" aria-label="Redo" disabled={!a.canRedo} onClick={a.redo}>
              <Redo2 size={16} aria-hidden />
            </button>
            <button type="button" className={s.action} title="Clear" aria-label="Clear" disabled={a.drawing.marks.length === 0} onClick={a.clear}>
              <Trash2 size={16} aria-hidden />
            </button>
            <button type="button" className={cx(s.action, s.export)} title="Export PNG (Ctrl + S)" onClick={onExport}>
              <Download size={15} aria-hidden />
              Export PNG
            </button>
          </div>
        </>
      )}
    </RailSection>
  );
}
