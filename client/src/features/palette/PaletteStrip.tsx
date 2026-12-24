import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useCan } from '@/api/queries';
import type { Item } from '@/api/types';
import { ContextMenu, type MenuItem } from '@/components/ui/ContextMenu';
import { toast } from '@/components/ui/Toast';
import { useSaveItem } from '@/features/item/useSaveItem';
import { byFinger } from '@/lib/longPress';
import { colorToken } from '@/features/search/query';
import { copyText } from '@/features/share/share';
import { COLOR_FORMATS, formatColor } from './colorFormats';
import s from './PaletteStrip.module.css';

type ItemColor = NonNullable<Item['colors']>[number];

/**
 * The item's colours as a strip of swatches. A click opens a menu to find
 * images with the colour, copy it in any format or mark it as primary; a
 * right click goes straight to the search (a long press opens the menu).
 */
export function PaletteStrip({ item }: { item: Item }) {
  const can = useCan();
  const save = useSaveItem(item);
  const navigate = useNavigate();
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; color: ItemColor } | null>(null);

  const colors = item.colors ?? [];
  // Shares of the listed colours only, so the strip always fills the width.
  const total = colors.reduce((sum, c) => sum + c.ratio, 0) || 1;
  const search = (color: string) => `/?${new URLSearchParams({ q: colorToken(color) })}`;

  const items = ({ color, primary }: ItemColor): MenuItem[] => [
    { label: 'Find images with this colour', onSelect: () => navigate(search(color)) },
    ...COLOR_FORMATS.map((format, i) => {
      const text = formatColor(color, format);
      return {
        label: `Copy ${text}`,
        aside: format,
        separator: i === 0,
        onSelect: () => {
          copyText(text).then(
            () => toast(`Copied ${text}`),
            (e) => toast(e instanceof Error ? e.message : String(e), 'error'),
          );
        },
      };
    }),
    {
      label: 'Set primary colour',
      separator: true,
      toggled: primary,
      disabled: !can('items:edit:colors'),
      hint: 'You are not allowed to change the primary colours',
      onSelect: () =>
        save((current) => {
          const marked = (current.colors ?? []).filter((c) => (c.color === color ? !primary : c.primary)).map((c) => c.color);
          return { primaryColors: marked };
        }).catch((e) => toast(e instanceof Error ? e.message : String(e), 'error')),
    },
  ];

  const open = (e: MouseEvent<HTMLAnchorElement>, c: ItemColor) => {
    // Ctrl, Shift and middle clicks keep the link's own behaviour (a new tab).
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    setMenu({ at: { x: r.left, y: r.bottom + 4 }, color: c });
  };

  return (
    <>
      <div className={s.palette}>
        {colors.map((c) => {
          const pct = Math.max(1, Math.round(c.ratio * 100));
          return (
            <Link
              key={c.color}
              to={search(c.color)}
              className={s.swatch}
              style={{ background: c.color, flex: `${c.ratio / total} 1 0` }}
              title={`${c.color} \u00b7 ${pct}%${c.primary ? ' \u00b7 primary' : ''}`}
              aria-label={`Colour ${c.color}, ${pct}% of this image${c.primary ? ', primary colour' : ''}`}
              aria-haspopup="menu"
              onClick={(e) => open(e, c)}
              onContextMenu={(e) => {
                e.preventDefault();
                if (byFinger()) setMenu({ at: { x: e.clientX, y: e.clientY }, color: c });
                else navigate(search(c.color));
              }}
            >
              {c.primary && <span className={s.primary} aria-hidden />}
            </Link>
          );
        })}
      </div>
      {menu && <ContextMenu at={menu.at} items={items(menu.color)} label={`Colour ${menu.color}`} onClose={() => setMenu(null)} />}
    </>
  );
}
