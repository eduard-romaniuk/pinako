import type { Tag, TagType } from '@/api/types';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, type MouseEvent } from 'react';
import { cx } from '@/components/ui';
import type { Suggested } from './suggest';
import { TagMatchName } from './TagMatchName';
import { TYPE_COLOR, TYPE_SINGULAR } from './tagMeta';
import s from './TagSuggestionMenu.module.css';

export type TagOption = Suggested<Pick<Tag, 'names' | 'type' | 'usages'>>;

/** The line after the suggestions that adds the typed text as a new tag. */
export interface NewTagLine {
  type: TagType;
  onAdd: () => void;
  /** Opens the category list; without it there is nothing to choose. */
  onCategories?: () => void;
}

/** False when the list opened or shifted under a resting mouse, which shouldn't change the highlighted line. */
const moved = (e: MouseEvent) => e.movementX !== 0 || e.movementY !== 0;

/** Dropdown of suggested tags under a text box, with the typed letters marked. */
export function TagSuggestionMenu({
  id,
  options,
  active,
  q,
  onPick,
  onActive,
  literal,
  newTag,
}: {
  id: string;
  options: TagOption[];
  active: number;
  /** The typed text, for marking matched letters. */
  q: string;
  onPick: (tag: TagOption) => void;
  onActive: (index: number) => void;
  /** The typed text is a plain name, without an "artist:" style prefix. */
  literal?: boolean;
  /** Its index is the one after the last option. */
  newTag?: NewTagLine;
}) {
  return (
    <ul className={s.menu} id={id} role="listbox">
      {options.map((t, i) => (
        <li
          key={t.names[0]}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          className={cx(s.option, i === active && s.active)}
          onMouseDown={(e) => {
            e.preventDefault();
            onPick(t);
          }}
          onMouseMove={(e) => moved(e) && onActive(i)}
        >
          <span className={s.name} style={{ color: TYPE_COLOR[t.type] }}>
            <TagMatchName names={t.names} matchedName={t.matchedName} q={q} literal={literal} />
          </span>
          <span className={s.type}>{TYPE_SINGULAR[t.type]}</span>
          <span className={s.usages}>{t.usages}</span>
        </li>
      ))}
      {newTag && (
        <li
          id={`${id}-${options.length}`}
          role="option"
          aria-selected={active === options.length}
          className={cx(s.option, s.newTag, active === options.length && s.active)}
          onMouseDown={(e) => {
            e.preventDefault();
            newTag.onAdd();
          }}
          onMouseMove={(e) => moved(e) && onActive(options.length)}
        >
          <span className={s.name}>Add new tag “{q}”</span>
          {newTag.onCategories ? (
            <button
              type="button"
              tabIndex={-1}
              className={s.categories}
              title="Choose a category"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                newTag.onCategories!();
              }}
            >
              Other <ChevronDown size={12} aria-hidden />
            </button>
          ) : (
            <span className={s.newType} style={{ color: TYPE_COLOR[newTag.type] }}>
              {newTag.type === 'general' ? 'Other' : TYPE_SINGULAR[newTag.type]}
            </span>
          )}
        </li>
      )}
    </ul>
  );
}

/** Replaces the suggestions while choosing the category of a new General tag. */
export function TagCategoryMenu({
  id,
  name,
  categories,
  active,
  onPick,
  onActive,
}: {
  id: string;
  name: string;
  /** Category names, with "Other" last. */
  categories: string[];
  active: number;
  onPick: (index: number) => void;
  onActive: (index: number) => void;
}) {
  const current = useRef<HTMLLIElement>(null);
  // In braces: newer browsers return a promise from scrollIntoView, which isn't a cleanup.
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <div className={s.menu}>
      <p className={s.menuTitle}>Add “{name}” to</p>
      <ul className={s.categoryList} id={id} role="listbox" aria-label={`Category for ${name}`}>
        {categories.map((c, i) => (
          <li
            key={i}
            ref={i === active ? current : undefined}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            className={cx(s.option, i === active && s.active)}
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(i);
            }}
            onMouseMove={(e) => moved(e) && onActive(i)}
          >
            {c}
          </li>
        ))}
      </ul>
    </div>
  );
}
