import { Check, ChevronRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx, Menu, MenuItem as MenuButton } from './index';
import s from './ui.module.css';

const MARGIN = 8;

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  /** Shown greyed out, with `hint` as its tooltip. */
  disabled?: boolean;
  hint?: string;
  /** The keys that do the same, at the right edge; not shown on touch screens. */
  shortcut?: string;
  /** A muted word at the right edge that isn't a key, e.g. a colour format. */
  aside?: string;
  /** A line above this item. */
  separator?: boolean;
  onSelect?: () => void;
  /** One choice of several: true shows a tick, false leaves room for one. */
  checked?: boolean;
  /** An on/off item: a tick at the right edge while on, nothing while off. */
  toggled?: boolean;
  /**
   * A slider row instead of a button: `onInput` follows the thumb while it
   * moves, `onCommit` fires once on release (or a key press). The menu stays open.
   */
  slider?: { value: number; min: number; max: number; step: number; format?: (value: number) => string; onInput: (value: number) => void; onCommit: (value: number) => void };
  /**
   * A row of colour swatches: `value` is the chosen one, `onCustom` adds a
   * "pick any colour" button at the end. A swatch with a null value stands for
   * a default (`mark` shows it as automatic or as none).
   */
  swatches?: { options: { value: string | null; title: string; mark?: 'auto' | 'none' }[]; value: string | null; onPick: (value: string | null) => void; onCustom?: () => void };
  /** A submenu that opens to the side on hover, click or →. */
  items?: MenuItem[];
}

/**
 * Where a menu of size w×h opened at (x, y) goes so it stays inside a
 * vw×vh window: it flips to the left of / above the cursor when it would
 * run off the right / bottom edge.
 */
export function placeMenu(x: number, y: number, w: number, h: number, vw: number, vh: number) {
  let left = x + w > vw - MARGIN ? x - w : x;
  let top = y + h > vh - MARGIN ? y - h : y;
  left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
  top = Math.max(MARGIN, Math.min(top, vh - h - MARGIN));
  return { left, top };
}

/** Where a panel opened at the cursor goes, once it is measured: `pos` is null until then. */
export function useMenuPlacement(at: { x: number; y: number }) {
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const p = panel.current;
    if (p) setPos(placeMenu(at.x, at.y, p.offsetWidth, p.offsetHeight, window.innerWidth, window.innerHeight));
  }, [at.x, at.y]);
  return { panel, pos };
}

/**
 * A right-click menu at the cursor. Closes on Escape, a click outside,
 * scrolling, resizing or leaving the window.
 */
export function ContextMenu({ at, items, onClose, label }: { at: { x: number; y: number }; items: MenuItem[]; onClose: () => void; label: string }) {
  const { panel, pos } = useMenuPlacement(at);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [panel, at.x, at.y]);

  useEffect(() => {
    const done = () => close.current();
    const onDown = (e: MouseEvent) => {
      if (!panel.current?.contains(e.target as Node)) done();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        done();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        // Move within the menu (or submenu) that has focus.
        const active = document.activeElement as HTMLElement | null;
        const menu = active?.closest('[role="menu"]') ?? panel.current?.querySelector('[role="menu"]');
        const buttons = [...(menu?.querySelectorAll<HTMLButtonElement>(':scope > * > button:not(:disabled), :scope > button:not(:disabled)') ?? [])];
        const i = buttons.indexOf(active as HTMLButtonElement);
        const next = e.key === 'ArrowDown' ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
        buttons[next]?.focus();
      }
    };
    // Capture, so it closes before another right-click opens a new menu.
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', done, true);
    window.addEventListener('resize', done);
    window.addEventListener('blur', done);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', done, true);
      window.removeEventListener('resize', done);
      window.removeEventListener('blur', done);
    };
  }, []);

  return createPortal(
    <div
      ref={panel}
      className={s.contextMenu}
      style={pos ?? { left: at.x, top: at.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Items label={label} items={items} onClose={onClose} />
    </div>,
    document.body,
  );
}

/** One menu's items; an item with `items` opens a submenu beside it. */
function Items({ label, items, onClose, sub }: { label: string; items: MenuItem[]; onClose: () => void; sub?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [flip, setFlip] = useState(false);
  const timer = useRef<number>(undefined);
  const show = (key: string | null, delay = 0) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(key), delay);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <Menu label={label}>
      {items.map((item, index) => {
        if (item.slider) {
          return (
            <div key={`${index}:${item.label}`} className={s.menuRow}>
              {item.separator && <div role="separator" className={s.menuSeparator} />}
              <SliderRow item={item} slider={item.slider} onHover={() => show(null, 150)} />
            </div>
          );
        }
        if (item.swatches) {
          return (
            <div key={`${index}:${item.label}`} className={s.menuRow}>
              {item.separator && <div role="separator" className={s.menuSeparator} />}
              <SwatchRow item={item} swatches={item.swatches} onClose={onClose} onHover={() => show(null, 150)} />
            </div>
          );
        }
        const button = (
          <MenuButton
            disabled={item.disabled}
            role={item.toggled !== undefined ? 'menuitemcheckbox' : item.checked === undefined ? undefined : 'menuitemradio'}
            aria-checked={item.toggled ?? item.checked}
            title={item.disabled ? item.hint : undefined}
            aria-haspopup={item.items ? 'menu' : undefined}
            aria-expanded={item.items ? open === item.label : undefined}
            onMouseEnter={(e) => {
              if (!item.items) return show(null, 150);
              // Open to the left when there's no room on the right.
              const r = e.currentTarget.getBoundingClientRect();
              setFlip(r.right + 220 > window.innerWidth);
              show(item.label, 100);
            }}
            onKeyDown={(e) => {
              if (item.items && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                setFlip(r.right + 220 > window.innerWidth);
                setOpen(item.label);
                const at = e.currentTarget.parentElement;
                requestAnimationFrame(() => at?.querySelector<HTMLButtonElement>('[role="menu"] [role="menu"] button:not(:disabled)')?.focus());
              } else if (sub && e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                const parent = e.currentTarget.closest('[data-submenu]')?.parentElement?.querySelector<HTMLButtonElement>(':scope > button');
                parent?.focus();
                parent?.click();
              }
            }}
            onClick={() => {
              if (item.items) return setOpen(open === item.label ? null : item.label);
              onClose();
              item.onSelect?.();
            }}
          >
            {item.checked === undefined ? item.icon : <Check size={15} aria-hidden style={{ visibility: item.checked ? undefined : 'hidden' }} />}
            <span className={s.menuLabel}>{item.label}</span>
            {item.aside && <span className={s.menuShortcut}>{item.aside}</span>}
            {item.shortcut && <span className={cx(s.menuShortcut, 'key-hint')}>{item.shortcut}</span>}
            {item.toggled && <Check size={15} aria-hidden />}
            {item.items && <ChevronRight size={14} aria-hidden className={s.menuShortcut} />}
          </MenuButton>
        );
        return (
          <div key={`${index}:${item.label}`} className={cx(s.menuRow, item.items && s.subAnchor)}>
            {item.separator && <div role="separator" className={s.menuSeparator} />}
            {button}
            {item.items && open === item.label && (
              <div data-submenu className={cx(s.contextMenu, s.submenu, flip && s.submenuLeft)} onMouseEnter={() => show(item.label)}>
                <Items label={item.label} items={item.items} onClose={onClose} sub />
              </div>
            )}
          </div>
        );
      })}
    </Menu>
  );
}

function SliderRow({ item, slider, onHover }: { item: MenuItem; slider: NonNullable<MenuItem['slider']>; onHover: () => void }) {
  const [value, setValue] = useState(slider.value);
  const commit = () => slider.onCommit(value);
  return (
    <div className={s.menuSlider} onMouseEnter={onHover}>
      <div className={s.menuSliderHead}>
        {item.icon}
        <span className={s.menuLabel}>{item.label}</span>
        <span className={cx(s.menuShortcut, 'key-hint')}>{slider.format ? slider.format(value) : value}</span>
      </div>
      <input
        type="range"
        aria-label={item.label}
        min={slider.min}
        max={slider.max}
        step={slider.step}
        value={value}
        onChange={(e) => {
          setValue(Number(e.target.value));
          slider.onInput(Number(e.target.value));
        }}
        onPointerUp={commit}
        onKeyUp={(e) => e.key.startsWith('Arrow') && commit()}
      />
    </div>
  );
}

function SwatchRow({ item, swatches, onClose, onHover }: { item: MenuItem; swatches: NonNullable<MenuItem['swatches']>; onClose: () => void; onHover: () => void }) {
  const same = (a: string | null, b: string | null) => (a === null || b === null ? a === b : a.toLowerCase() === b.toLowerCase());
  return (
    <div className={s.menuSwatches} onMouseEnter={onHover}>
      <div className={s.menuSliderHead}>
        {item.icon}
        <span className={s.menuLabel}>{item.label}</span>
      </div>
      <div className={s.swatchRow} role="group" aria-label={item.label}>
        {swatches.options.map((o) => (
          <button
            key={o.value ?? o.title}
            type="button"
            className={cx(s.swatch, o.mark === 'none' && s.swatchNone, o.mark === 'auto' && s.swatchAuto, same(o.value, swatches.value) && s.swatchOn)}
            style={o.value ? { background: o.value } : undefined}
            title={o.title}
            aria-label={o.title}
            aria-pressed={same(o.value, swatches.value)}
            onClick={() => {
              onClose();
              swatches.onPick(o.value);
            }}
          />
        ))}
        {swatches.onCustom && (
          <button
            type="button"
            className={cx(s.swatch, s.swatchCustom, swatches.value !== null && !swatches.options.some((o) => same(o.value, swatches.value)) && s.swatchOn)}
            style={swatches.value !== null && !swatches.options.some((o) => same(o.value, swatches.value)) ? { background: swatches.value } : undefined}
            title="Pick a colour…"
            aria-label="Pick a colour"
            onClick={() => {
              onClose();
              swatches.onCustom!();
            }}
          >
            +
          </button>
        )}
      </div>
    </div>
  );
}
