import { Ellipsis, Folder, RotateCcw, Share2, Tag, Trash2, X } from 'lucide-react';
import type { MouseEvent, ReactNode } from 'react';
import { useCan } from '@/api/queries';
import { cx } from '@/components/ui';
import { BarButton, PhoneBarFrame } from '@/components/ui/PhoneBar';
import { useItemMenu } from '@/features/share/ItemMenu';
import { canShareFiles, shareItems } from '@/features/share/shareOut';
import { useIsPhone } from '@/lib/device';
import type { ListContext } from './listContext';
import s from './SelectionBars.module.css';
import type { ListItem } from './useItemSearch';

/** Selection mode's top bar, in place of the list's own: Cancel, the count and Select all (what is loaded, as Ctrl+A). */
export function SelectionTop({ count, all, onSelectAll, onCancel }: { count: number; all: boolean; onSelectAll: () => void; onCancel: () => void }) {
  const bar = (
    <>
      <BarButton label="Cancel selection" onClick={onCancel}>
        <X size={22} strokeWidth={1.8} aria-hidden />
      </BarButton>
      <span className={s.count} role="status">
        {count.toLocaleString('en-US')} selected
      </span>
      <button type="button" className={s.selectAll} disabled={all} onClick={onSelectAll}>
        Select all
      </button>
    </>
  );
  return useIsPhone() ? <PhoneBarFrame>{bar}</PhoneBarFrame> : bar;
}

function Action({ label, icon, danger, onClick }: { label: string; icon: ReactNode; danger?: boolean; onClick: (e: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button type="button" className={cx(s.action, danger && s.danger)} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  );
}

const ICON = { size: 22, strokeWidth: 1.8, 'aria-hidden': true } as const;

/**
 * Selection mode's bottom bar: the most used actions on the selection, and
 * More with the rest of its menu.
 */
export function SelectionActions({
  items,
  context,
  hrefOf,
  onOpen,
  onView,
  onTags,
  onGone,
}: {
  items: ListItem[];
  context: ListContext;
  hrefOf: (item: ListItem) => string;
  onOpen: (item: ListItem) => void;
  /** Show the item large over the list. */
  onView: (item: ListItem) => void;
  onTags: () => void;
  /** After the items left the list. */
  onGone: () => void;
}) {
  const can = useCan();
  const { menu, actions, element } = useItemMenu();
  const first = items[0];
  if (!first) return null;
  const ids = items.map((p) => p.id);
  const trash = context.kind === 'trash';
  // Menus open from the button's top edge, where the bar leaves room.
  const above = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: r.left, y: r.top - 4 };
  };
  return (
    <div className={s.actions} role="toolbar" aria-label="Selected items" data-selection-bar>
      {!trash && can('items:edit:folders') && <Action label="Folder" icon={<Folder {...ICON} />} onClick={(e) => actions.addToFolder(ids, above(e))} />}
      {!trash && can('items:edit:tags') && <Action label="Tags" icon={<Tag {...ICON} />} onClick={onTags} />}
      {!trash && canShareFiles() && <Action label="Share" icon={<Share2 {...ICON} />} onClick={() => shareItems(items)} />}
      {can('items:delete') &&
        (trash ? (
          <>
            <Action label="Restore" icon={<RotateCcw {...ICON} />} onClick={() => actions.restore(ids, onGone)} />
            <Action label="Delete" danger icon={<Trash2 {...ICON} />} onClick={() => actions.deleteForever(ids, onGone)} />
          </>
        ) : (
          <Action label="Trash" danger icon={<Trash2 {...ICON} />} onClick={() => actions.trash(ids, onGone)} />
        ))}
      <Action
        label="More"
        icon={<Ellipsis {...ICON} />}
        onClick={(e) => {
          const { x, y } = above(e);
          menu(
            { preventDefault: () => {}, clientX: x, clientY: y },
            {
              item: first,
              rest: true,
              open: () => onOpen(first),
              href: hrefOf(first),
              view: () => onView(first),
              selection: ids,
              selectionInbox: items.filter((p) => p.inbox).length,
              context,
              onGone,
            },
          );
        }}
      />
      {element}
    </div>
  );
}
