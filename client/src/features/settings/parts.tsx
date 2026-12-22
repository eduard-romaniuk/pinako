import { X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Rank } from '@/api/types';
import { Button, IconButton, TextField } from '@/components/ui';
import { Tooltip } from '@/components/ui/Tooltip';
import { changedTooltip, describeValue, errorMessage, useSaveServerSettings, useServerSettings, type ServerSetting } from './serverSettings';
import s from './SettingsPage.module.css';

export const RANK_LABEL: Record<Rank, string> = {
  administrator: 'Administrator',
  moderator: 'Moderator',
  power: 'Power user',
  regular: 'Regular',
  restricted: 'Restricted',
  stats: 'Stats',
};
export const RANKS: Rank[] = ['administrator', 'moderator', 'power', 'regular', 'restricted', 'stats'];

export const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'never');

/** A heading between groups of rows in a section. */
export function GroupLabel({ children }: { children: ReactNode }) {
  return <h2 className={s.groupLabel}>{children}</h2>;
}

/** A Settings row; `device` marks a preference kept in this browser only. */
export function Row({ title, hint, children, htmlFor, device }: { title: string; hint?: ReactNode; children: ReactNode; htmlFor?: string; device?: boolean }) {
  return (
    <div className={s.row}>
      <span className={s.rowText}>
        <span className={s.rowHead}>
          {htmlFor ? (
            <label htmlFor={htmlFor} className={s.rowTitle}>
              {title}
            </label>
          ) : (
            <span className={s.rowTitle}>{title}</span>
          )}
          {device && (
            <Tooltip label="Saved in this browser only, since it depends on the screen or the connection." delay={300}>
              <span className={s.deviceLabel} tabIndex={0}>
                This device
              </span>
            </Tooltip>
          )}
        </span>
        {hint && <span className={s.hint}>{hint}</span>}
      </span>
      <span className={s.rowControl}>{children}</span>
    </div>
  );
}

/** A Settings row for a server setting: "Changed here" badge, the config file's value and Reset. */
export function ServerRow<T>({
  k,
  title,
  hint,
  htmlFor,
  format,
  wide,
  children,
}: {
  /** The editor goes under the title, full width (lists, long fields). */
  wide?: boolean;
  /** The setting's key, e.g. `autotag.thresholds`. */
  k: string;
  title: string;
  hint?: ReactNode;
  htmlFor?: string;
  /** How a value reads in "Config file: …". */
  format?: (v: T) => string;
  children: (field: ServerField<T>) => ReactNode;
}) {
  const settings = useServerSettings();
  const save = useSaveServerSettings();
  const [error, setError] = useState<string | null>(null);
  const setting = settings.data?.[k] as ServerSetting<T> | undefined;
  if (!setting) return null;
  const run = async (v: T | null) => {
    setError(null);
    try {
      await save.mutateAsync({ [k]: v });
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };
  return (
    <div className={wide ? s.rowWide : s.row}>
      <span className={s.rowText}>
        <span className={s.rowHead}>
          {htmlFor ? (
            <label htmlFor={htmlFor} className={s.rowTitle}>
              {title}
            </label>
          ) : (
            <span className={s.rowTitle}>{title}</span>
          )}
          {setting.changed && (
            <Tooltip label={changedTooltip(setting)} delay={300}>
              <span className={s.badge} tabIndex={0}>
                Changed here
              </span>
            </Tooltip>
          )}
        </span>
        {hint && <span className={s.hint}>{hint}</span>}
      </span>
      <span className={wide ? s.serverControlWide : s.serverControl}>
        <span className={s.rowControl}>{children({ value: setting.value, save: run, error, saving: save.isPending, setting })}</span>
        {error && (
          <span className={s.fieldError} role="alert">
            {error}
          </span>
        )}
        {setting.changed && (
          <span className={s.configLine}>
            Config file: {describeValue(setting.configValue, format as ((v: never) => string) | undefined)} ·{' '}
            <button type="button" className={s.link} onClick={() => void run(null)}>
              Reset
            </button>
          </span>
        )}
      </span>
    </div>
  );
}

export interface ServerField<T> {
  value: T;
  save: (v: T | null) => Promise<boolean>;
  error: string | null;
  saving: boolean;
  setting: ServerSetting<T>;
}

/** A text field that saves when you leave it or press Enter. */
export function SettingText({
  id,
  label,
  value,
  onSave,
  type = 'text',
  placeholder,
  invalid,
  width,
}: {
  id?: string;
  label: string;
  value: string;
  onSave: (v: string) => Promise<boolean> | void;
  type?: string;
  placeholder?: string;
  invalid?: boolean;
  width?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = async () => {
    if (draft === null || draft === value) {
      setDraft(null);
      return;
    }
    const ok = await onSave(draft);
    if (ok !== false) setDraft(null);
  };
  return (
    <TextField
      id={id}
      label={label}
      type={type}
      placeholder={placeholder}
      value={draft ?? value}
      aria-invalid={invalid || undefined}
      fieldClassName={invalid ? s.invalid : undefined}
      style={width ? { width } : undefined}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void commit();
        }
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}

/** A list of text entries with Add / remove and its own Save / Cancel. */
export function ListEditor({ label, value, onSave, addLabel = 'Add', placeholder }: { label: string; value: string[]; onSave: (v: string[]) => Promise<boolean>; addLabel?: string; placeholder?: string }) {
  const [draft, setDraft] = useState<string[] | null>(null);
  const list = draft ?? value;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(value);
  return (
    <span className={s.listEditor}>
      {list.map((v, i) => (
        <span key={i} className={s.listEntry}>
          <TextField label={`${label} ${i + 1}`} value={v} placeholder={placeholder} onChange={(e) => setDraft(list.map((x, j) => (j === i ? e.target.value : x)))} />
          <IconButton label={`Remove ${v || 'entry'}`} size="sm" bare onClick={() => setDraft(list.filter((_, j) => j !== i))}>
            <X size={14} />
          </IconButton>
        </span>
      ))}
      <span className={s.listActions}>
        <Button size="sm" onClick={() => setDraft([...list, ''])}>
          {addLabel}
        </Button>
        {dirty && (
          <>
            <Button size="sm" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={async () => {
                if (await onSave(list.map((x) => x.trim()).filter(Boolean))) setDraft(null);
              }}
            >
              Save
            </Button>
          </>
        )}
      </span>
    </span>
  );
}
