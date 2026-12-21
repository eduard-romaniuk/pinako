import { RotateCcw, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, buttonClass, cx, IconButton, TextField } from '@/components/ui';
import {
  bindingFromEvent,
  bindingKeys,
  bindingOf,
  checkKey,
  CONTEXT_NAMES,
  EDITABLE,
  isChanged,
  loadKeyboardLayout,
  parseBinding,
  resetAllShortcuts,
  resetShortcut,
  setRecordingKeys,
  setShortcut,
  shortcutById,
  useShortcutKeys,
  type Binding,
  type ShortcutAction,
  type ShortcutContext,
} from '@/lib/shortcuts';
import s from './Shortcuts.module.css';

const ORDER: ShortcutContext[] = ['anywhere', 'itemList', 'item', 'board', 'practice', 'annotate'];

/** An action's place in the list, for the find field and the clash message: "Grayscale on the item page". */
const where = (a: ShortcutAction) => `${nameOf(a)} (${CONTEXT_NAMES[a.context]})`;
const nameOf = (a: ShortcutAction) => a.name ?? a.label;

const keyText = (b: Binding | null) => (b ? bindingKeys(b).join(' + ') : '');

/** Whether an action shows for the find field's text: by its key ("g", "ctrl + j"), or by its name from two letters on. */
export function matchesFind(a: ShortcutAction, key: string, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  const k = key.toLowerCase();
  if (k === t || k.split(' + ').includes(t)) return true;
  return t.length > 1 && (nameOf(a).toLowerCase().includes(t) || k.includes(t));
}

interface Pending {
  id: string;
  key: Binding;
  takes: string[];
  browser: string | null;
}

/** Settings → Shortcuts: each user's own keys for the actions that have one. */
export function Shortcuts() {
  useShortcutKeys();
  const [find, setFind] = useState('');
  const [recording, setRecording] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ id: string; why: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  useEffect(loadKeyboardLayout, []);

  // While a key is being recorded, no shortcut fires and every key press is the new key.
  useEffect(() => {
    if (!recording) return;
    setRecordingKeys(true);
    const onKey = (e: KeyboardEvent) => {
      const key = bindingFromEvent(e);
      if (!key) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        setRecording(null);
        setRefused(null);
        return;
      }
      const check = checkKey(recording, key);
      if (check.refused !== undefined) {
        setRefused({ id: recording, why: check.refused });
        return;
      }
      setRefused(null);
      setRecording(null);
      if (check.same) return;
      if (check.takes.length || check.browser) setPending({ id: recording, key, takes: check.takes, browser: check.browser });
      else setShortcut(recording, key);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      setRecordingKeys(false);
    };
  }, [recording]);

  const record = (id: string) => {
    setPending(null);
    setRefused(null);
    setRecording(id);
  };
  const resetAll = () => {
    if (window.confirm('Put every shortcut back to its default key?')) {
      setPending(null);
      resetAllShortcuts();
    }
  };
  const anyChanged = EDITABLE.some((a) => isChanged(a.id));

  const sections = ORDER.map((context) => ({
    context,
    actions: EDITABLE.filter((a) => a.context === context && matchesFind(a, keyText(bindingOf(a.id)), find)),
  })).filter((x) => x.actions.length);

  return (
    <div className={s.wrap}>
      <div className={s.top}>
        <TextField
          label="Find an action or key"
          placeholder="Find an action or key"
          icon={<Search size={14} />}
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className={s.find}
          fieldClassName={s.find}
        />
        <Button onClick={resetAll} disabled={!anyChanged}>
          Reset all
        </Button>
      </div>
      <p className={s.note}>Click a key to change it, then press the new one. Esc cancels. Mouse actions, arrows, Enter, Esc, Delete and Ctrl + A, C, V, Z keep their keys.</p>
      {sections.length === 0 && <p className={s.note}>No action or key matches “{find}”.</p>}
      {sections.map(({ context, actions }) => (
        <section key={context} className={s.section} aria-label={CONTEXT_NAMES[context]}>
          <h2 className={s.label}>
            {CONTEXT_NAMES[context]}
            {context === 'anywhere' && <span className={s.labelNote}>works on every page</span>}
          </h2>
          {actions.map((a) => (
            <ActionRow
              key={a.id}
              action={a}
              recording={recording === a.id}
              refused={refused?.id === a.id ? refused.why : null}
              pending={pending?.id === a.id ? pending : null}
              onRecord={() => record(a.id)}
              onCancel={() => {
                setRecording(null);
                setRefused(null);
              }}
              onConfirm={() => {
                if (pending) setShortcut(pending.id, pending.key);
                setPending(null);
              }}
              onDismiss={() => setPending(null)}
            />
          ))}
        </section>
      ))}
    </div>
  );
}

function ActionRow({
  action,
  recording,
  refused,
  pending,
  onRecord,
  onCancel,
  onConfirm,
  onDismiss,
}: {
  action: ShortcutAction;
  recording: boolean;
  refused: string | null;
  pending: Pending | null;
  onRecord: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const key = bindingOf(action.id);
  const changed = isChanged(action.id);
  const name = keyText(key);
  return (
    <>
      <div className={cx(s.row, (recording || pending) && s.rowOn)}>
        <span className={s.name}>
          {changed && <span className={s.dot} aria-label="Changed" />}
          {nameOf(action)}
        </span>
        <span className={s.keys}>
          {key && !recording && (
            <IconButton label={`Remove the key of ${nameOf(action)}`} bare size="sm" className={s.clear} onClick={() => setShortcut(action.id, null)}>
              <X size={14} />
            </IconButton>
          )}
          <button
            type="button"
            className={cx(s.cap, recording && s.recording, !key && !recording && s.unset)}
            aria-label={recording ? `Press the new key for ${nameOf(action)}` : `${nameOf(action)}: ${name || 'no key'}. Change`}
            onClick={() => (recording ? onCancel() : onRecord())}
            onBlur={() => recording && onCancel()}
          >
            {recording ? 'Press a key…' : key ? bindingKeys(key).map((k, i) => (i ? [<b key={`p${k}`}>+</b>, <span key={k}>{k}</span>] : <span key={k}>{k}</span>)) : 'Not set'}
          </button>
          <IconButton
            label={`Back to ${keyText(parseBinding(action.bind!))}`}
            bare
            size="sm"
            className={cx(s.reset, !changed && s.hidden)}
            tabIndex={changed ? 0 : -1}
            aria-hidden={!changed}
            onClick={() => resetShortcut(action.id)}
          >
            <RotateCcw size={14} />
          </IconButton>
        </span>
      </div>
      {refused && (
        <p className={s.refused} role="alert">
          {refused} Press another key, or Esc to cancel.
        </p>
      )}
      {pending && <Confirm pending={pending} onConfirm={onConfirm} onDismiss={onDismiss} />}
    </>
  );
}

function Confirm({ pending, onConfirm, onDismiss }: { pending: Pending; onConfirm: () => void; onDismiss: () => void }) {
  const name = keyText(pending.key);
  const others = pending.takes.map((id) => shortcutById.get(id)!);
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <div className={s.confirm} role="alertdialog" aria-label={`Use ${name}?`}>
      <span>
        {others.length > 0 && (
          <>
            <strong>{name}</strong> is already {others.map((o, i) => (
              <span key={o.id}>
                {i > 0 && ' and '}
                <strong>{where(o)}</strong>
              </span>
            ))}
            .{' '}
          </>
        )}
        {pending.browser && (
          <>
            {others.length ? 'It also replaces' : <><strong>{name}</strong> replaces</>} the browser’s {pending.browser}.
          </>
        )}
      </span>
      <span className={s.confirmActions}>
        <Button size="sm" onClick={onDismiss}>
          Cancel
        </Button>
        <button type="button" ref={ok} className={buttonClass('primary', 'sm')} onClick={onConfirm}>
          {others.length ? `Use ${name} · ${others.length === 1 ? `${nameOf(others[0]!)} gets` : 'they get'} no key` : `Use ${name}`}
        </button>
      </span>
    </div>
  );
}
