import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';
import { forwardRef } from 'react';
import { Link } from 'react-router';
import s from './ui.module.css';

const cx = (...names: Array<string | false | null | undefined>) =>
  names.filter(Boolean).join(' ');

export { cx };

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'sm';
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(s.button, s[variant], size === 'sm' && s.sm, className)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

/** Classes for an <a> or router <Link> that should look like a button. */
export function buttonClass(variant: Variant = 'secondary', size: 'md' | 'sm' = 'md') {
  return cx(s.button, s[variant], size === 'sm' && s.sm);
}

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  bare?: boolean;
  size?: 'md' | 'sm';
  /** Show the browser's own tooltip (off when wrapped in <Tooltip>). */
  nativeTitle?: boolean;
}

export function IconButton({
  label,
  bare,
  size = 'md',
  className,
  children,
  type = 'button',
  nativeTitle = true,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={nativeTitle ? label : undefined}
      className={cx(s.iconButton, bare && s.bare, size === 'sm' && s.sm, className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Accessible name; shown above the field when `showLabel` is set. */
  label: string;
  showLabel?: boolean;
  icon?: ReactNode;
  trailing?: ReactNode;
  fieldClassName?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, showLabel, icon, trailing, className, fieldClassName, ...rest },
  ref,
) {
  const field = (
    <span className={cx(s.field, fieldClassName)}>
      {icon && <span className={s.fieldIcon}>{icon}</span>}
      {!showLabel && <span className="visually-hidden">{label}</span>}
      <input ref={ref} {...rest} />
      {trailing}
    </span>
  );
  return (
    <label className={cx(showLabel && s.labelled, className)} style={showLabel ? undefined : { display: 'contents' }}>
      {showLabel && <span className={s.labelText}>{label}</span>}
      {field}
    </label>
  );
});

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(s.select, className)} {...rest} />;
}

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  on?: boolean;
  /** Shown as excluded (red, with a minus sign). */
  exclude?: boolean;
}

export function Chip({ on, exclude, className, type = 'button', ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={exclude ? undefined : on}
      className={cx(s.chip, on && !exclude && s.chipOn, exclude && s.chipExc, className)}
      {...rest}
    />
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  iconOnly,
  disabled,
}: {
  label: string;
  options: SegmentedOption<T>[];
  /** null presses none of the options. */
  value: T | null;
  onChange: (value: T) => void;
  iconOnly?: boolean;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={s.segmented}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={iconOnly ? o.label : undefined}
          title={iconOnly ? o.label : undefined}
          className={cx(s.segment, o.value === value && s.segmentOn, iconOnly && s.segmentIcon)}
          disabled={disabled}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          {!iconOnly && o.label}
        </button>
      ))}
    </div>
  );
}

/** An on/off switch; `aria-label` or a wrapping label names it. */
export function Switch({ checked, onChange, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'type'> & { checked: boolean; onChange: (checked: boolean) => void }) {
  return <input type="checkbox" role="switch" className={cx(s.switch, className)} checked={checked} onChange={(e) => onChange(e.target.checked)} {...rest} />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className={s.kbd}>{children}</kbd>;
}

/** Text with the given character positions marked, e.g. fuzzy-matched letters. */
export function Highlight({ text, positions }: { text: string; positions?: readonly number[] }) {
  if (!positions?.length) return <>{text}</>;
  const marked = new Set(positions);
  const parts: ReactNode[] = [];
  let run = '';
  let on = false;
  const flush = (key: number) => {
    if (run) parts.push(on ? <mark key={key} className={s.mark}>{run}</mark> : run);
    run = '';
  };
  for (let i = 0; i < text.length; i++) {
    const m = marked.has(i);
    if (m !== on) {
      flush(i);
      on = m;
    }
    run += text[i];
  }
  flush(text.length);
  return <>{parts}</>;
}

/** How much of the end of a text `MiddleEllipsis` always keeps. */
const TAIL = 8;

/**
 * Splits a text for `MiddleEllipsis`: the head can be cut, the tail always
 * shows. Short texts have no tail.
 */
export function splitMiddle(text: string, tail = TAIL): [string, string] {
  if (text.length <= tail * 2) return [text, ''];
  return [text.slice(0, -tail), text.slice(-tail)];
}

/**
 * One line of text cut in the middle when it does not fit, so both its
 * start and its end show: "IMG_2024_red_clo…study_03".
 */
export function MiddleEllipsis({ text, className }: { text: string; className?: string }) {
  const [head, tail] = splitMiddle(text);
  return (
    <span className={cx(s.middle, className)} title={text}>
      <span className={s.middleHead}>{head}</span>
      {tail && <span className={s.middleTail}>{tail}</span>}
    </span>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span role="status" aria-label={label} className={s.spinner} />;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={s.empty}>
      <span className={s.emptyTitle}>{title}</span>
      {children}
    </div>
  );
}

/**
 * Something that isn't there (an item, a folder, a page): centred in the
 * space it has, with a way back to All items.
 */
export function MissingState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className={s.missing}>
      <EmptyState title={title}>
        {children && <span>{children}</span>}
        <Link to="/" className={s.missingLink}>
          Back to All items
        </Link>
      </EmptyState>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className={s.error}>
      {msg}
    </div>
  );
}

/** A list of actions, meant to sit inside a Popover. */
export function Menu({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="menu" aria-label={label} className={cx(s.menu, className)}>
      {children}
    </div>
  );
}

export function MenuItem({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} role="menuitem" className={cx(s.menuItem, className)} {...rest} />;
}

export function MenuSeparator() {
  return <div role="separator" className={s.menuSeparator} />;
}
