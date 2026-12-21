import { Check, ChevronRight, Plus, X } from 'lucide-react';
import { Link } from 'react-router';
import type { ItemTag, TagCategory } from '@/api/types';
import { cx } from '@/components/ui';
import { tagToken } from '@/features/search/query';
import { tagLabel as label, TYPE_COLOR, TYPE_LABEL } from '@/features/tags/tagMeta';
import { useAccountPref } from '@/lib/accountPrefs';
import { layoutTags, tagTitle } from './tagGroups';
import s from './TagSections.module.css';

function TagLink({ tag }: { tag: ItemTag }) {
  const name = tag.names[0]!;
  return (
    <Link to={`/?${new URLSearchParams({ q: tagToken(name) })}`} className={s.name} style={{ color: TYPE_COLOR[tag.type] }} title={tagTitle(tag)}>
      {label(name)}
    </Link>
  );
}

/**
 * An item's tags: a row each for artists, series and characters, a box with
 * the tags waiting for review, then the General categories and Meta as
 * collapsible groups with their tags side by side.
 */
export function TagSections({
  tags,
  categories,
  groupGeneralTags,
  onConfirm,
  onReject,
  onRemove,
  counts,
  total,
  onAddToRest,
}: {
  tags: ItemTag[];
  categories: TagCategory[];
  groupGeneralTags: boolean;
  /** Keeps tags from the review box. */
  onConfirm?: (names: string[]) => void;
  /** Takes tags from the review box off the item. */
  onReject?: (names: string[]) => void;
  /** Removes a tag (an x shows on hover). */
  onRemove?: (name: string) => void;
  /**
   * Several items: how many of the `total` items have each tag. Tags on only
   * some are dimmed with an n/N badge, and there is no review box.
   */
  counts?: ReadonlyMap<string, number>;
  total?: number;
  /** Several items: adds a tag to the items that don't have it yet. */
  onAddToRest?: (name: string) => void;
}) {
  const [collapsed, setCollapsed] = useAccountPref<string[]>('pref.tagGroupsCollapsed', []);
  const { rows, review, groups } = layoutTags(tags, categories, { groupGeneral: groupGeneralTags, review: !counts });

  const toggle = (key: string) => setCollapsed((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));

  const rejectAll = () => {
    if (window.confirm(`Remove ${review.length} tag${review.length === 1 ? '' : 's'}?`)) onReject!(review.map((t) => t.names[0]!));
  };

  const list = (own: ItemTag[]) => (
    <ul className={s.list}>
      {own.map((t) => {
        const name = t.names[0]!;
        const count = counts?.get(name);
        const partial = count !== undefined && total !== undefined && count < total;
        return (
          <li key={name} className={cx(s.tag, partial && s.partial, !t.confirmed && s.unconfirmed)}>
            <TagLink tag={t} />
            {partial && (
              <span className={s.badge} title={`On ${count} of ${total} selected items`}>
                {count}/{total}
              </span>
            )}
            {partial && onAddToRest && (
              <button type="button" className={cx(s.act, s.ok)} aria-label={`Add ${name} to all`} title={`Add to the other ${total - count}`} onClick={() => onAddToRest(name)}>
                <Plus size={11} strokeWidth={3} aria-hidden />
              </button>
            )}
            {onRemove && (
              <button type="button" className={cx(s.act, s.no)} aria-label={`Remove ${name}`} title={counts ? 'Remove from all' : 'Remove'} onClick={() => onRemove(name)}>
                <X size={11} strokeWidth={3} aria-hidden />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );

  if (!tags.length) return <p className={s.note}>No tags yet.</p>;
  return (
    <>
      {rows.length > 0 && (
        <div className={s.rows}>
          {rows.map((r) => (
            <div key={r.type} className={s.row}>
              <h3 className={s.rowLabel}>{TYPE_LABEL[r.type]}</h3>
              {list(r.tags)}
            </div>
          ))}
        </div>
      )}

      {review.length > 0 && (
        <section className={s.review} aria-label="Tags to review">
          <div className={s.reviewHead}>
            <h3>To review · {review.length}</h3>
            {onConfirm && (
              <button type="button" onClick={() => onConfirm(review.map((t) => t.names[0]!))}>
                Keep all
              </button>
            )}
            {onReject && (
              <button type="button" onClick={rejectAll}>
                Remove all
              </button>
            )}
          </div>
          <ul className={s.reviewList}>
            {review.map((t) => {
              const name = t.names[0]!;
              return (
                <li key={name} className={s.reviewTag}>
                  <TagLink tag={t} />
                  {onConfirm && (
                    <button type="button" className={s.ok} aria-label={`Keep ${name}`} title="Keep" onClick={() => onConfirm([name])}>
                      <Check size={12} strokeWidth={3} aria-hidden />
                    </button>
                  )}
                  {onReject && (
                    <button type="button" className={s.no} aria-label={`Remove ${name}`} title="Remove" onClick={() => onReject([name])}>
                      <X size={12} strokeWidth={3} aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {groups.length > 0 && (
        <div className={s.groups}>
          {groups.map((g) => {
            const open = !collapsed.includes(g.key);
            return (
              <section key={g.key}>
                <h3 className={s.groupHead}>
                  <button type="button" aria-expanded={open} onClick={() => toggle(g.key)}>
                    <ChevronRight size={12} aria-hidden className={cx(s.chevron, open && s.chevronOpen)} />
                    {g.title} · {g.tags.length}
                  </button>
                </h3>
                {open && <div className={s.groupBody}>{list(g.tags)}</div>}
              </section>
            );
          })}
        </div>
      )}

    </>
  );
}
