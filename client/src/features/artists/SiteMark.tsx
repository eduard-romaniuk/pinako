import { Globe, type LucideIcon } from 'lucide-react';
import type { SiteIcon } from './sites';
import s from './SiteMark.module.css';

/** A site's logo in its own colour, or a generic icon for sites without one. */
export function SiteMark({ icon, fallback: Fallback = Globe }: { icon: SiteIcon | null; fallback?: LucideIcon }) {
  return (
    <span className={s.mark} style={icon?.color ? { color: icon.color } : undefined} aria-hidden>
      {icon ? (
        <svg viewBox="0 0 24 24" width={16} height={16} fill="currentColor">
          <path d={icon.path} />
        </svg>
      ) : (
        <Fallback size={16} />
      )}
    </span>
  );
}
