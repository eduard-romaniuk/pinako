import { ArrowDownWideNarrow, ArrowUpNarrowWide, BrickWall, EllipsisVertical, LayoutDashboard, LayoutGrid, List, PanelsTopLeft } from 'lucide-react';
import { IconButton, Segmented, Select, Switch } from '@/components/ui';
import { Tooltip } from '@/components/ui/Tooltip';
import { Popover } from '@/components/ui/Popover';
import { usePrefThumbnails, type ThumbnailMode } from '@/lib/prefs';
import { KeyOf } from '@/components/ui/KeyOf';
import { BarButton } from '@/components/ui/PhoneBar';
import { PHONE_COLS_MAX, PHONE_COLS_MIN, SIZE_MAX, SIZE_MIN, SIZE_STEP, type LayoutKind } from './layout';
import { hasDirection, joinSort, splitSort, type SortDir } from './sort';
import s from './ViewMenu.module.css';

export interface ViewMenuProps {
  kind: LayoutKind;
  onKindChange: (kind: LayoutKind) => void;
  size: number;
  onSizeChange: (size: number) => void;
  /** The sort token in use, e.g. '' (newest first) or 'sort:area,asc'. */
  sort: string;
  /** Sort fields (tokens without a direction). */
  sortOptions: { value: string; label: string }[];
  onSortChange: (token: string) => void;
  inspector: { shown: boolean; toggle: () => void };
  /** Show the layout switch in the menu (when the toolbar is too narrow for it). */
  layoutInMenu?: boolean;
  /** The phone layout: the size is a number of columns, and `more` holds the list's other actions. */
  phone?: { columns: number; onColumnsChange: (columns: number) => void; more?: (close: () => void) => React.ReactNode };
}

const LAYOUTS: { value: LayoutKind; label: string; icon: React.ReactNode }[] = [
  { value: 'grid', label: 'Grid', icon: <LayoutGrid size={15} aria-hidden /> },
  { value: 'rows', label: 'Rows', icon: <BrickWall size={15} aria-hidden /> },
  { value: 'masonry', label: 'Masonry', icon: <LayoutDashboard size={15} aria-hidden /> },
  { value: 'list', label: 'List', icon: <List size={15} aria-hidden /> },
];

/** The four layouts as one row of icon buttons, for the list toolbar. */
export function LayoutSwitch({ kind, onKindChange }: { kind: LayoutKind; onKindChange: (kind: LayoutKind) => void }) {
  return <Segmented<LayoutKind> label="Layout" iconOnly value={kind} onChange={onKindChange} options={LAYOUTS} />;
}

/**
 * The item list's display options in one menu: thumbnail quality, tile
 * size, sort and the side panels, plus the layout when the toolbar has no
 * room for its switch. It stays open while you change things; Escape or a
 * click outside closes it.
 */
export function ViewMenu({ kind, onKindChange, size, onSizeChange, sort, sortOptions, onSortChange, inspector, layoutInMenu = false, phone }: ViewMenuProps) {
  const [thumbnails, setThumbnails] = usePrefThumbnails();
  const { field, dir } = splitSort(sort);
  return (
    <Popover
      align="right"
      trigger={({ open, toggle }) => phone ? (
        <BarButton label="View options" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
          <EllipsisVertical size={21} strokeWidth={1.8} aria-hidden />
        </BarButton>
      ) : (
        <Tooltip label="View options">
          <IconButton label="View options" nativeTitle={false} aria-haspopup="dialog" aria-expanded={open} aria-pressed={open} onClick={toggle}>
            <PanelsTopLeft size={15} aria-hidden />
          </IconButton>
        </Tooltip>
      )}
    >
      {(close) => (
        <div className={s.menu} aria-label="View options">
          {layoutInMenu && (
            <div className={s.row}>
              <span>Layout</span>
              <LayoutSwitch kind={kind} onKindChange={onKindChange} />
            </div>
          )}
          <div className={s.row}>
            <span>Thumbnail</span>
            <Segmented<ThumbnailMode>
              label="Thumbnail"
              value={thumbnails}
              onChange={setThumbnails}
              disabled={kind === 'list'}
              options={[
                { value: 'speed', label: 'Speed' },
                { value: 'quality', label: 'Quality' },
              ]}
            />
          </div>
          <label className={s.row}>
            Size
            {phone ? (
              // right is bigger here too, so fewer columns
              <input
                className={s.slider}
                type="range"
                min={PHONE_COLS_MIN}
                max={PHONE_COLS_MAX}
                step={1}
                value={PHONE_COLS_MIN + PHONE_COLS_MAX - phone.columns}
                aria-valuetext={phone.columns === 1 ? '1 column' : `${phone.columns} columns`}
                disabled={kind === 'list'}
                onChange={(e) => phone.onColumnsChange(PHONE_COLS_MIN + PHONE_COLS_MAX - Number(e.target.value))}
              />
            ) : (
              <input className={s.slider} type="range" min={SIZE_MIN} max={SIZE_MAX} step={SIZE_STEP} value={size} disabled={kind === 'list'} onChange={(e) => onSizeChange(Number(e.target.value))} />
            )}
          </label>
          <div className={s.row}>
            <label htmlFor="view-sort">Sort by</label>
            <div className={s.sort}>
              <Select id="view-sort" value={field} onChange={(e) => onSortChange(joinSort(e.target.value, dir))}>
                {sortOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
              {hasDirection(field) && (
                <Segmented<SortDir>
                  label="Sort direction"
                  iconOnly
                  value={dir}
                  onChange={(d) => onSortChange(joinSort(field, d))}
                  options={[
                    { value: 'asc', label: 'Ascending', icon: <ArrowUpNarrowWide size={15} aria-hidden /> },
                    { value: 'desc', label: 'Descending', icon: <ArrowDownWideNarrow size={15} aria-hidden /> },
                  ]}
                />
              )}
            </div>
          </div>
          <hr className={s.sep} />
          <label className={s.row}>
            <span>
              Show inspector <KeyOf id="itemList.inspector" />
            </span>
            <Switch
              checked={inspector.shown}
              onChange={() => {
                inspector.toggle();
                // it covers the screen on a phone
                if (phone) close();
              }}
            />
          </label>
          {phone?.more?.(close)}
        </div>
      )}
    </Popover>
  );
}
