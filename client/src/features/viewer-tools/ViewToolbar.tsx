import type { ReactNode } from 'react';
import { Contrast, CaretsToAxisDashedHorizontal, CaretsToAxisDashedVertical, RotateCw, SlidersHorizontal, X } from 'lucide-react';
import { IconButton } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';
import { withKey } from '@/lib/shortcuts';
import type { ViewTools } from './useViewTransform';
import { isIdentity, shownAngle } from './viewTransform';
import s from './ViewToolbar.module.css';

function Buttons({ tools, tips }: { tools: ViewTools; tips: boolean }) {
  const t = tools.transform;
  const angle = shownAngle(t);
  const items = [
    { label: withKey('Grayscale', 'item.grayscale'), on: t.grayscale, run: tools.toggleGrayscale, icon: Contrast },
    { label: withKey('Flip horizontally', 'item.flipH'), on: t.flipH, run: tools.flipH, icon: CaretsToAxisDashedVertical },
    { label: withKey('Flip vertically', 'item.flipV'), on: t.flipV, run: tools.flipV, icon: CaretsToAxisDashedHorizontal },
    { label: `Rotate clockwise (R)${t.rotate ? ` · ${angle}°` : ''}`, on: t.rotate !== 0, run: () => tools.rotate(1), icon: RotateCw },
  ];
  const buttons = items.map(({ label, on, run, icon: Icon }) => {
    const b = (
      <IconButton key={label} label={label} nativeTitle={!tips} aria-pressed={on} onClick={run}>
        <Icon size={15} aria-hidden />
      </IconButton>
    );
    return tips ? (
      <Tooltip key={label} label={label}>
        {b}
      </Tooltip>
    ) : (
      b
    );
  });
  return (
    <>
      {buttons}
      {/* Hidden rather than removed in the bar, so the buttons don't shift. */}
      {(tips || !isIdentity(t)) && (
        <IconButton label={withKey('Reset view', 'item.reset')} bare className={isIdentity(t) ? s.hidden : undefined} onClick={tools.reset}>
          <X size={15} aria-hidden />
        </IconButton>
      )}
    </>
  );
}

/**
 * Grayscale, flip and rotate toggles for the image viewer. They only change
 * the view. On narrow screens they fold into one "View" menu, which also
 * takes `folded` (the item page puts its fit buttons there).
 */
export function ViewToolbar({ tools, folded }: { tools: ViewTools; folded?: ReactNode }) {
  const active = !isIdentity(tools.transform);
  return (
    <>
      <div className={s.inline} role="group" aria-label="View tools">
        <Buttons tools={tools} tips />
      </div>
      <span className={s.folded}>
        <Popover
          align="right"
          trigger={({ open, toggle }) => (
            <IconButton label="View" aria-expanded={open} aria-pressed={active} onClick={toggle}>
              <SlidersHorizontal size={15} aria-hidden />
            </IconButton>
          )}
        >
          {() => (
            <div className={s.menuStack}>
              {folded}
              <div className={s.menu} role="group" aria-label="View tools">
                <Buttons tools={tools} tips={false} />
              </div>
            </div>
          )}
        </Popover>
      </span>
    </>
  );
}
