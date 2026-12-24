import { ChevronDown, Minus, Plus } from 'lucide-react';
import { cx, IconButton, Menu, MenuItem, MenuSeparator } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { fromSlider, percent, toSlider, ZOOM_MAX, ZOOM_MIN, ZOOM_PRESETS } from './zoom';
import s from './ZoomControl.module.css';

/** − / slider / + and the zoom percentage, which opens presets. */
export function ZoomControl({
  scale,
  zoomed,
  onZoom,
  onStep,
  onFit,
}: {
  scale: number;
  zoomed: boolean;
  onZoom: (scale: number) => void;
  onStep: (dir: 1 | -1) => void;
  onFit: () => void;
}) {
  return (
    <div className={s.zoom} role="group" aria-label="Zoom">
      <IconButton label="Zoom out (Ctrl + −)" size="sm" bare onClick={() => onStep(-1)} disabled={scale <= ZOOM_MIN}>
        <Minus size={14} aria-hidden />
      </IconButton>
      <input
        className={s.slider}
        type="range"
        aria-label="Zoom"
        aria-valuetext={percent(scale)}
        min={toSlider(ZOOM_MIN)}
        max={toSlider(ZOOM_MAX)}
        step={0.01}
        value={toSlider(scale)}
        onChange={(e) => onZoom(fromSlider(Number(e.target.value)))}
      />
      <IconButton label="Zoom in (Ctrl + =)" size="sm" bare onClick={() => onStep(1)} disabled={scale >= ZOOM_MAX}>
        <Plus size={14} aria-hidden />
      </IconButton>
      <Popover
        align="right"
        trigger={({ open, toggle }) => (
          <button type="button" className={cx(s.percent, open && s.open)} aria-haspopup="menu" aria-expanded={open} aria-label={`Zoom ${percent(scale)}, presets`} onClick={toggle}>
            {percent(scale)}
            <ChevronDown size={13} aria-hidden />
          </button>
        )}
      >
        {(close) => {
          const pick = (f: () => void) => () => {
            f();
            close();
          };
          return (
            <Menu label="Zoom presets">
              <MenuItem onClick={pick(onFit)} className={cx(!zoomed && s.on)}>
                <span className={s.label}>Zoom to fit</span>
                <span className={cx(s.key, 'key-hint')}>Ctrl + 0</span>
              </MenuItem>
              <MenuItem onClick={pick(() => onZoom(1))}>
                <span className={s.label}>Actual size (100%)</span>
                <span className={cx(s.key, 'key-hint')}>Ctrl + 1</span>
              </MenuItem>
              <MenuSeparator />
              {ZOOM_PRESETS.map((p) => (
                <MenuItem key={p} onClick={pick(() => onZoom(p))} className={cx(zoomed && Math.abs(scale - p) < 0.005 && s.on)}>
                  {percent(p)}
                </MenuItem>
              ))}
            </Menu>
          );
        }}
      </Popover>
    </div>
  );
}
