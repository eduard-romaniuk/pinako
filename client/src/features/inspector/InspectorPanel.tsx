import { X } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cx, IconButton } from '@/components/ui';
import { ResizeHandle } from '@/components/ui/ResizeHandle';
import { useIsPhone } from '@/lib/device';
import { INSPECTOR } from '@/lib/shellLayout';
import type { InspectorState } from './useInspector';
import s from './Inspector.module.css';

/**
 * The inspector's frame on lists and the item page: docked beside the page
 * or over its right edge, with a resize grip on its inner edge.
 */
export function InspectorPanel({ state, className, children }: { state: Pick<InspectorState, 'docked' | 'width' | 'setWidth' | 'close'>; className?: string; children: ReactNode }) {
  const phone = useIsPhone();
  return (
    <aside
      aria-label="Inspector"
      className={cx(s.panel, !state.docked && s.overlay, className)}
      style={{ '--inspector-w': `${state.width}px` } as CSSProperties}
    >
      {!state.docked && (
        // Over the page it covers the toolbar's toggle, so it brings its own way out.
        <div className={s.overlayBar}>
          <span className="section-label">Inspector</span>
          <IconButton label="Close inspector (Esc)" size="sm" bare onClick={state.close}>
            <X size={15} aria-hidden />
          </IconButton>
        </div>
      )}
      <div className={s.scroll}>{children}</div>
      {!phone && <ResizeHandle label="Resize inspector" edge="left" width={state.width} limits={INSPECTOR} onChange={state.setWidth} />}
    </aside>
  );
}
