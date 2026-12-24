import {
  CaretsToAxisDashedHorizontal,
  CaretsToAxisDashedVertical,
  CircleDashed,
  Contrast,
  Grid3x3,
  Lightbulb,
  Plus,
  RotateCcw,
  User,
  type LucideProps,
} from 'lucide-react';
import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { Button, cx, Segmented, Switch } from '@/components/ui';
import { keyHint, withKey } from '@/lib/shortcuts';
import { BLUR_MAX, BLUR_MIN, GRID_MAX, type GridColour, type GridKind, type ToolKey } from './imageTools';
import { RailSection } from './RailSection';
import { hasPanel, type PanelTool, type PracticeTools } from './usePracticeTools';
import s from './Tools.module.css';

const SilhouetteIcon = (props: LucideProps) => <User {...props} fill="currentColor" />;

const BUTTONS: { tool: Exclude<ToolKey, 'reset'>; label: string; name: string; icon: ComponentType<LucideProps> }[] = [
  { tool: 'flipH', label: 'Flip H', name: 'Flip horizontally', icon: CaretsToAxisDashedVertical },
  { tool: 'flipV', label: 'Flip V', name: 'Flip vertically', icon: CaretsToAxisDashedHorizontal },
  { tool: 'grayscale', label: 'B/W', name: 'Black and white', icon: Contrast },
  { tool: 'blur', label: 'Blur', name: 'Blur', icon: CircleDashed },
  { tool: 'silhouette', label: 'Silhouette', name: 'Silhouette', icon: SilhouetteIcon },
  { tool: 'edges', label: 'Edges', name: 'Edges', icon: User },
  { tool: 'light', label: 'Light', name: 'Light table · a see-through white layer to trace on', icon: Lightbulb },
  { tool: 'grid', label: 'Grid', name: 'Grid', icon: Grid3x3 },
];

const TITLES: Record<PanelTool, string> = { blur: 'Blur', silhouette: 'Silhouette', edges: 'Edges', light: 'Light table', grid: 'Grid' };

function Slider({
  label,
  value,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className={s.slider}>
      <span className={s.sliderHead}>
        <span className={s.muted}>{label}</span>
        <span className={s.value}>
          {value}
          {unit}
        </span>
      </span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={s.toggleRow}>
      <Switch checked={checked} onChange={onChange} />
      {label}
    </label>
  );
}

function Count({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className={s.count}>
      <span className={s.muted}>{label}</span>
      <input
        type="number"
        min={1}
        max={GRID_MAX}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (Number.isInteger(n) && n >= 1 && n <= GRID_MAX) onChange(n);
        }}
        onBlur={() => setText(String(value))}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
    </label>
  );
}

const COLOURS: { value: GridColour; label: string }[] = [
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
  { value: 'accent', label: 'Ochre' },
];

function PanelBody({ tool, tools }: { tool: PanelTool; tools: PracticeTools }) {
  const { settings: st, change } = tools;
  switch (tool) {
    case 'blur':
      return <Slider label="Strength" value={st.blur} min={BLUR_MIN} max={BLUR_MAX} unit=" px" onChange={(blur) => change({ blur })} />;
    case 'silhouette':
      return (
        <>
          <Slider label="Threshold" value={st.threshold} min={0} max={100} unit="%" onChange={(threshold) => change({ threshold })} />
          <Toggle label="Invert" checked={st.silhouetteInvert} onChange={(silhouetteInvert) => change({ silhouetteInvert })} />
        </>
      );
    case 'edges':
      return (
        <>
          <Slider label="Intensity" value={st.intensity} min={0} max={100} unit="%" onChange={(intensity) => change({ intensity })} />
          <Toggle label="Invert (light lines on dark)" checked={st.edgesInvert} onChange={(edgesInvert) => change({ edgesInvert })} />
        </>
      );
    case 'light':
      return <Slider label="Opacity" value={st.lightOpacity} min={10} max={90} unit="%" onChange={(lightOpacity) => change({ lightOpacity })} />;
    case 'grid':
      return (
        <>
          <Segmented<GridKind>
            label="Grid type"
            value={st.gridKind}
            onChange={(gridKind) => change({ gridKind })}
            options={[
              { value: 'thirds', label: 'Thirds' },
              { value: 'golden', label: 'Golden' },
              { value: 'custom', label: 'Custom' },
            ]}
          />
          {st.gridKind === 'custom' && (
            <div className={s.counts}>
              <Count label="Columns" value={st.columns} onChange={(columns) => change({ columns })} />
              <Count label="Rows" value={st.rows} onChange={(rows) => change({ rows })} />
            </div>
          )}
          <div className={s.colourRow}>
            <span className={s.muted}>Colour</span>
            <span className={s.dots} role="group" aria-label="Line colour">
              {COLOURS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={cx(s.dot, s[`dot_${c.value}`])}
                  aria-label={c.label}
                  title={c.label}
                  aria-pressed={st.gridColour === c.value}
                  onClick={() => change({ gridColour: c.value })}
                />
              ))}
            </span>
          </div>
          <Slider label="Opacity" value={st.gridOpacity} min={10} max={100} unit="%" onChange={(gridOpacity) => change({ gridOpacity })} />
          <div className={s.panelLabel}>Guides</div>
          <div className={s.guideButtons}>
            <Button size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => tools.addGuide('x')}>
              Vertical
            </Button>
            <Button size="sm" icon={<Plus size={13} aria-hidden />} onClick={() => tools.addGuide('y')}>
              Horizontal
            </Button>
          </div>
        </>
      );
  }
}

/** The Image section of the session's rail: the tools, and under them the settings of those that have some. */
export function ToolRail({ tools }: { tools: PracticeTools }): ReactNode {
  return (
    <RailSection
      name="image"
      title="Image"
      actions={
        <button type="button" className={s.headButton} title={withKey('Turn all image tools off', 'practice.reset')} onClick={() => tools.click('reset')}>
          <RotateCcw size={12} aria-hidden />
          Reset
          <kbd className={cx(s.headKey, 'key-hint')}>0</kbd>
        </button>
      }
    >
      <div className={s.buttons} role="group" aria-label="Image tools">
        {BUTTONS.map(({ tool, label, name, icon: Icon }) => {
          const on = tools.isOn(tool);
          const settings = hasPanel(tool);
          return (
            <button
              key={tool}
              type="button"
              className={cx(s.tool, on && s.toolOn)}
              aria-pressed={on}
              title={`${withKey(name, `practice.${tool}`)}${settings ? ' · right-click for settings' : ''}`}
              onClick={() => tools.click(tool)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (settings) tools.openPanel(tool);
              }}
            >
              <Icon size={18} aria-hidden />
              <span>{label}</span>
              {keyHint(`practice.${tool}`) && <kbd className={cx(s.toolKey, 'key-hint')}>{keyHint(`practice.${tool}`)}</kbd>}
            </button>
          );
        })}
      </div>
      {tools.panel && (
        <div className={s.settings} role="group" aria-label={`${TITLES[tools.panel]} settings`}>
          <div className={s.chips}>
            {tools.panels.map((p) => (
              <button
                key={p}
                type="button"
                className={cx(s.chip, p === tools.panel && s.chipOn)}
                aria-pressed={p === tools.panel}
                onClick={() => tools.openPanel(p)}
              >
                {TITLES[p]}
              </button>
            ))}
          </div>
          <PanelBody tool={tools.panel} tools={tools} />
        </div>
      )}
    </RailSection>
  );
}
