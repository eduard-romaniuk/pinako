import { CaretsToAxisDashedHorizontal, CaretsToAxisDashedVertical, Contrast, Maximize, MessageSquareText, RotateCcw, RotateCw, Scaling, SlidersHorizontal } from 'lucide-react';
import type { ReactNode } from 'react';
import { MenuItem, MenuSeparator, Menu, cx } from '@/components/ui';
import { BarButton } from '@/components/ui/PhoneBar';
import { Popover } from '@/components/ui/Popover';
import type { ViewTools } from './useViewTransform';
import { isIdentity, shownAngle } from './viewTransform';
import s from './ViewToolbar.module.css';

const ICON = { size: 18, 'aria-hidden': true } as const;

function Row({ icon, label, value, on, onClick }: { icon: ReactNode; label: string; value?: string; on?: boolean; onClick: () => void }) {
  return (
    <MenuItem role={on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={on} className={cx(on && s.rowOn)} onClick={onClick}>
      {icon}
      <span className={s.rowLabel}>{label}</span>
      <span className={s.rowValue}>{value ?? (on ? 'On' : '')}</span>
    </MenuItem>
  );
}

/**
 * The view tools on a phone: one button in the top bar with a list under it,
 * which stays open and leaves the image in sight, to see what each one does.
 */
export function PhoneViewMenu({
  tools,
  notes,
  zoomed,
  onZoom,
  onFullscreen,
}: {
  tools: ViewTools;
  /** The notes over the image, if there are any. */
  notes?: { count: number; shown: boolean; onToggle: () => void };
  zoomed: boolean;
  /** To 100%, or back to the fit. */
  onZoom: () => void;
  onFullscreen: () => void;
}) {
  const t = tools.transform;
  const angle = shownAngle(t);
  return (
    <Popover
      align="right"
      trigger={({ open, toggle }) => (
        <BarButton label="View tools" aria-haspopup="menu" aria-expanded={open} aria-pressed={!isIdentity(t)} onClick={toggle}>
          <SlidersHorizontal size={22} strokeWidth={1.8} aria-hidden />
        </BarButton>
      )}
    >
      {(close) => (
        <Menu label="View tools">
          <Row icon={<Contrast {...ICON} />} label="Grayscale" on={t.grayscale} onClick={tools.toggleGrayscale} />
          <Row icon={<CaretsToAxisDashedVertical {...ICON} />} label="Flip horizontally" on={t.flipH} onClick={tools.flipH} />
          <Row icon={<CaretsToAxisDashedHorizontal {...ICON} />} label="Flip vertically" on={t.flipV} onClick={tools.flipV} />
          <Row icon={<RotateCw {...ICON} />} label="Rotate" value={angle ? `${angle}°` : ''} onClick={() => tools.rotate(1)} />
          {!isIdentity(t) && <Row icon={<RotateCcw {...ICON} />} label="Reset view" onClick={tools.reset} />}
          <MenuSeparator />
          {notes && <Row icon={<MessageSquareText {...ICON} />} label={`Notes (${notes.count})`} on={notes.shown} onClick={notes.onToggle} />}
          <Row
            icon={<Scaling {...ICON} />}
            label={zoomed ? 'Fit to screen' : 'Actual size'}
            onClick={() => {
              close();
              onZoom();
            }}
          />
          <Row
            icon={<Maximize {...ICON} />}
            label="Fullscreen"
            onClick={() => {
              close();
              onFullscreen();
            }}
          />
        </Menu>
      )}
    </Popover>
  );
}
