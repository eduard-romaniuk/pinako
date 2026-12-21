import { Ban, Pipette, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cx, TextField } from '@/components/ui';
import { FOLDER_COLORS, FOLDER_ICONS, searchIcons } from './icons';
import s from './FolderLookPickers.module.css';

/** A grid of folder icons with search; the first cell resets to the default. */
export function IconPicker({ current, color, onPick }: { current: string | null; color: string | null; onPick: (icon: string | null) => void }) {
  const [q, setQ] = useState('');
  const names = useMemo(() => searchIcons(q), [q]);
  return (
    <div className={s.iconPicker}>
      <TextField label="Find an icon" icon={<Search size={14} aria-hidden />} placeholder="Find an icon" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className={s.grid} role="listbox" aria-label="Icons">
        {!q.trim() && (
          <button type="button" role="option" aria-selected={current === null} className={cx(s.cell, current === null && s.cellOn)} title="Default" aria-label="Default icon" onClick={() => onPick(null)}>
            <Ban size={16} aria-hidden color="var(--subtle)" />
          </button>
        )}
        {names.map((name) => {
          const Icon = FOLDER_ICONS[name]!;
          return (
            <button
              key={name}
              type="button"
              role="option"
              aria-selected={current === name}
              className={cx(s.cell, current === name && s.cellOn)}
              title={name.replace(/-/g, ' ')}
              aria-label={name.replace(/-/g, ' ')}
              onClick={() => onPick(name)}
            >
              <Icon size={16} aria-hidden color={color ?? undefined} />
            </button>
          );
        })}
        {names.length === 0 && <span className={s.empty}>No icons</span>}
      </div>
    </div>
  );
}

/** The row of colour dots at the bottom of the folder menu. */
export function ColorDots({ current, onPick, onCustom }: { current: string | null; onPick: (color: string | null) => void; onCustom: () => void }) {
  const custom = current !== null && !FOLDER_COLORS.some((c) => c.value === current);
  return (
    <div className={s.dots} role="group" aria-label="Folder colour">
      <button type="button" className={cx(s.dot, s.dotNone, current === null && s.dotOn)} title="Default colour" aria-label="Default colour" aria-pressed={current === null} onClick={() => onPick(null)} />
      {FOLDER_COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          className={cx(s.dot, current === c.value && s.dotOn)}
          style={{ background: c.value }}
          title={c.name}
          aria-label={c.name}
          aria-pressed={current === c.value}
          onClick={() => onPick(c.value)}
        />
      ))}
      <button
        type="button"
        className={cx(s.dot, s.dotCustom, custom && s.dotOn)}
        style={custom ? { background: current } : undefined}
        title="Custom colour…"
        aria-label="Custom colour"
        aria-pressed={custom}
        onClick={onCustom}
      >
        {!custom && <Pipette size={11} aria-hidden />}
      </button>
    </div>
  );
}
