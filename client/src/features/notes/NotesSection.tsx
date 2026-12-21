import { Plus } from 'lucide-react';
import type { Item } from '@/api/types';
import { Button, cx } from '@/components/ui';
import { Section } from '@/features/item/ItemDetails';
import { withKey } from '@/lib/shortcuts';
import { useNotesCtl } from './useNotes';
import s from './Notes.module.css';

/**
 * The item's notes in the inspector. On the item page a row highlights its
 * box and a click selects it; elsewhere the list is read-only.
 */
export function NotesSection({ item }: { item: Item }) {
  const ctl = useNotesCtl();
  const page = ctl && ctl.item.id === item.id ? ctl : null;
  const notes = page?.notes ?? item.notes;
  if (!notes.length && !page?.canEdit) return null;

  const add = page?.canEdit && (
    <Button
      variant="ghost"
      size="sm"
      className={s.add}
      icon={<Plus size={13} aria-hidden />}
      disabled={page.paused}
      title={page.paused ? 'Reset the view to edit notes' : withKey('Add a note', 'item.addNote')}
      onClick={() => (page.drawing ? page.escape() : page.startAdd())}
    >
      {page.drawing ? 'Cancel' : 'Add note'}
    </Button>
  );

  return (
    <Section id="notes" title={`Notes${notes.length ? ` · ${notes.length}` : ''}`} extra={add}>
      {notes.length ? (
        <ul className={s.list} onPointerLeave={() => page?.setHover(null)}>
          {notes.map((n, i) => (
            <li key={i}>
              {page ? (
                <button
                  type="button"
                  data-note-keep
                  className={cx(s.row, page && (page.active === i || page.hover === i) && s.rowOn)}
                  onPointerEnter={() => page.setHover(i)}
                  onClick={() => page.select(page.active === i ? null : i, true)}
                >
                  <span className={s.rowNum}>{i + 1}</span>
                  <span className={s.rowText}>{n.text}</span>
                </button>
              ) : (
                <div className={cx(s.row, s.rowStatic)}>
                  <span className={s.rowNum}>{i + 1}</span>
                  <span className={s.rowText}>{n.text}</span>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <span className={s.muted}>{page?.paused ? 'Reset the view to add notes.' : 'No notes yet.'}</span>
      )}
    </Section>
  );
}
