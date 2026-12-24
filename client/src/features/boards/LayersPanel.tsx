import { ArrowRight, ChevronDown, ChevronRight, Circle, Eye, EyeOff, Frame as FrameIcon, Group as GroupIcon, Lock, LockOpen, Palette, Pencil, Search, Square, Type as TypeIcon, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { cx, IconButton } from '@/components/ui';
import { thumbSrc } from '@/lib/media';
import { childMap, effectiveFlags, layerName, layerRows, type LayerDrop, type LayerRow } from './groups';
import s from './LayersPanel.module.css';
import type { BoardDoc, BoardElement, BoardItem } from './types';

const ICON = { size: 15, 'aria-hidden': true } as const;
const DRAG_TYPE = 'application/x-pinako-layers';

export interface LayersPanelProps {
  doc: BoardDoc;
  items: ReadonlyMap<number, BoardItem>;
  selected: ReadonlySet<string>;
  editable: boolean;
  /** Select rows (a group row stands for its members). */
  onSelect: (ids: string[], how: 'set' | 'toggle') => void;
  onRename: (id: string, name: string) => void;
  onFlag: (ids: string[], key: 'locked' | 'hidden', value: boolean) => void;
  onMove: (ids: string[], target: string, how: LayerDrop) => void;
  onClose: () => void;
  /** A column beside the board that pushes it, or a card over it. */
  docked: boolean;
  /** Room to leave at the bottom when over the board (for the minimap). */
  bottom: number;
}

function Glyph({ el, info }: { el: BoardElement; info: BoardItem | undefined }) {
  if (el.type === 'item') return <img className={s.thumb} src={thumbSrc(info?.thumbnailUrl)} alt="" draggable={false} />;
  const icon =
    el.type === 'frame' ? <FrameIcon {...ICON} /> : el.type === 'group' ? <GroupIcon {...ICON} /> : el.type === 'text' ? <TypeIcon {...ICON} /> : el.type === 'path' ? <Pencil {...ICON} /> : el.type === 'arrow' ? <ArrowRight {...ICON} /> : el.type === 'palette' ? <Palette {...ICON} /> : el.shape === 'ellipse' ? <Circle {...ICON} /> : <Square {...ICON} />;
  return <span className={s.glyph}>{icon}</span>;
}

/** Every element of the board as a tree, front first: select, rename, lock, hide and drag to reorder. */
export function LayersPanel({ doc, items, selected, editable, onSelect, onRename, onFlag, onMove, onClose, docked, bottom }: LayersPanelProps) {
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; how: LayerDrop } | null>(null);
  const dragging = useRef<string[]>([]);

  const flags = useMemo(() => effectiveFlags(doc), [doc]);
  const children = useMemo(() => childMap(doc), [doc]);
  const nameOf = useMemo(() => (e: BoardElement) => layerName(e, e.item === undefined ? null : items.get(e.item)?.name), [items]);
  const rows = useMemo(() => layerRows(doc, { closed, query, nameOf }), [doc, closed, query, nameOf]);

  /** What a row selects: itself, or all the members of a group. */
  const idsOf = (el: BoardElement) => (el.type === 'group' ? (children.get(el.id) ?? []) : [el.id]);
  const isSelected = (el: BoardElement) => {
    const ids = idsOf(el);
    return ids.length > 0 && ids.every((i) => selected.has(i));
  };
  const toggleOpen = (id: string) =>
    setClosed((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const zoneOf = (e: React.DragEvent, row: LayerRow): LayerDrop => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (row.el.type === 'frame' || row.el.type === 'group') return y < 0.25 ? 'above' : y > 0.75 ? 'below' : 'into';
    return y < 0.5 ? 'above' : 'below';
  };

  const finishRename = (id: string, value: string) => {
    setRenaming(null);
    const name = value.trim();
    if (name && name.length <= 128) onRename(id, name);
  };

  return (
    <aside className={cx(s.panel, docked && s.docked)} style={docked ? undefined : { bottom }} aria-label="Layers">
      <div className={s.head}>
        <span className={s.title}>Layers</span>
        <IconButton label="Close layers" bare size="sm" onClick={onClose}>
          <X size={15} aria-hidden />
        </IconButton>
      </div>
      <label className={s.search}>
        <Search size={14} aria-hidden />
        <input type="search" placeholder="Search layers" aria-label="Search layers" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className={s.list} role="tree" aria-label="Layers">
        {rows.length === 0 && <p className={s.empty}>{query ? 'Nothing matches.' : 'Nothing on the board yet.'}</p>}
        {rows.map((row) => {
          const el = row.el;
          const info = el.item === undefined ? undefined : items.get(el.item);
          const sel = isSelected(el);
          const hidden = flags.hidden.has(el.id);
          const locked = flags.locked.has(el.id);
          const inheritedHidden = hidden && !el.hidden;
          const inheritedLocked = locked && !el.locked;
          const named = el.type === 'frame' || el.type === 'group' || el.type === 'palette';
          return (
            <div
              key={el.id}
              role="treeitem"
              aria-selected={sel}
              aria-expanded={row.expandable ? row.open : undefined}
              className={cx(s.row, sel && s.selected, hidden && s.dim, drop?.id === el.id && s[`drop_${drop.how}`])}
              style={{ paddingLeft: 6 + row.depth * 16 }}
              data-touch-drag
              draggable={editable && renaming !== el.id}
              onDragStart={(e) => {
                const ids = sel ? [...selected] : idsOf(el);
                // a group row travels as the group, not as its members
                dragging.current = sel || el.type !== 'group' ? ids : [el.id];
                e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(dragging.current));
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
                e.preventDefault();
                const how = zoneOf(e, row);
                setDrop((p) => (p && p.id === el.id && p.how === how ? p : { id: el.id, how }));
              }}
              onDragLeave={() => setDrop((p) => (p?.id === el.id ? null : p))}
              onDrop={(e) => {
                e.preventDefault();
                const how = zoneOf(e, row);
                setDrop(null);
                if (dragging.current.length) onMove(dragging.current, el.id, how);
                dragging.current = [];
              }}
              onDragEnd={() => setDrop(null)}
              onClick={(e) => onSelect(idsOf(el), e.shiftKey || e.ctrlKey || e.metaKey ? 'toggle' : 'set')}
              onDoubleClick={() => editable && named && setRenaming(el.id)}
            >
              {row.expandable ? (
                <button type="button" className={s.chevron} aria-label={row.open ? 'Close' : 'Open'} onClick={(e) => (e.stopPropagation(), toggleOpen(el.id))}>
                  {row.open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                </button>
              ) : (
                <span className={s.chevron} />
              )}
              <Glyph el={el} info={info} />
              {renaming === el.id ? (
                <input
                  className={s.rename}
                  autoFocus
                  defaultValue={nameOf(el)}
                  maxLength={128}
                  aria-label="Name"
                  onFocus={(e) => e.currentTarget.select()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') finishRename(el.id, e.currentTarget.value);
                    else if (e.key === 'Escape') setRenaming(null);
                  }}
                  onBlur={(e) => finishRename(el.id, e.currentTarget.value)}
                />
              ) : (
                <span className={s.name} title={nameOf(el)}>
                  {nameOf(el)}
                </span>
              )}
              {editable && (
                <span className={s.toggles}>
                  <button
                    type="button"
                    className={cx(s.toggle, locked && s.on, inheritedLocked && s.inherited)}
                    aria-label={locked ? 'Unlock' : 'Lock'}
                    aria-pressed={locked}
                    title={locked ? 'Unlock' : 'Lock'}
                    onClick={(e) => (e.stopPropagation(), onFlag([el.id], 'locked', !el.locked))}
                  >
                    {locked ? <Lock size={13} aria-hidden /> : <LockOpen size={13} aria-hidden />}
                  </button>
                  <button
                    type="button"
                    className={cx(s.toggle, hidden && s.on, inheritedHidden && s.inherited)}
                    aria-label={hidden ? 'Show' : 'Hide'}
                    aria-pressed={hidden}
                    title={hidden ? 'Show' : 'Hide'}
                    onClick={(e) => (e.stopPropagation(), onFlag([el.id], 'hidden', !el.hidden))}
                  >
                    {hidden ? <EyeOff size={13} aria-hidden /> : <Eye size={13} aria-hidden />}
                  </button>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
