import { ArrowLeft, Search, SlidersHorizontal, Upload, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cx, TextField } from '@/components/ui';
import { BarButton, PhoneBar, PhoneBarFrame } from '@/components/ui/PhoneBar';
import bar from '@/components/ui/PhoneBar.module.css';
import { useBackCloses } from '@/lib/backCloses';
import { plural } from '@/lib/format';
import s from './ItemListPage.module.css';

export interface ListPhoneBarProps {
  title: ReactNode;
  /** How many items the list has. */
  total?: number;
  search: {
    open: boolean;
    setOpen: (open: boolean) => void;
    text: string;
    onChange: (text: string) => void;
    /** Run the search at once. */
    onSubmit: () => void;
  };
  filters: { count: number; onOpen: () => void };
  canUpload: boolean;
  /** The View menu. */
  view: ReactNode;
}

/**
 * An item list's top bar on the phone layout: Search, Filters, Upload and
 * View as icons. Search opens a full-width field in the bar's place; closing
 * it keeps the search, whose words then show as chips under the bar.
 */
export function ListPhoneBar({ title, total, search, filters, canUpload, view }: ListPhoneBarProps) {
  const close = () => search.setOpen(false);
  useBackCloses(search.open, close);
  if (search.open) {
    return (
      <PhoneBarFrame>
        <BarButton label="Close search" onClick={close}>
          <ArrowLeft size={22} strokeWidth={1.8} aria-hidden />
        </BarButton>
        <form
          className={s.phoneSearch}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            search.onSubmit();
            close();
          }}
        >
          <TextField
            label="Search"
            placeholder="Names, descriptions, notes"
            value={search.text}
            onChange={(e) => search.onChange(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && close()}
            autoComplete="off"
            enterKeyHint="search"
            autoFocus
            data-search-input
          />
        </form>
        {search.text && (
          <BarButton label="Clear search" onClick={() => search.onChange('')}>
            <X size={20} strokeWidth={1.8} aria-hidden />
          </BarButton>
        )}
      </PhoneBarFrame>
    );
  }
  return (
    <PhoneBar title={title} meta={total !== undefined && <span className={s.phoneCount} aria-label={plural(total, 'item')}>{total.toLocaleString('en-US')}</span>}>
      <BarButton label="Search" onClick={() => search.setOpen(true)}>
        <Search size={21} strokeWidth={1.8} aria-hidden />
      </BarButton>
      <BarButton label={filters.count ? `Filters, ${filters.count} on` : 'Filters'} onClick={filters.onOpen}>
        <SlidersHorizontal size={21} strokeWidth={1.8} aria-hidden />
        {filters.count > 0 && <span className={cx(s.badge, s.phoneBadge)}>{filters.count}</span>}
      </BarButton>
      {canUpload && (
        <Link to="/upload" aria-label="Upload" className={bar.button}>
          <Upload size={21} strokeWidth={1.8} aria-hidden />
        </Link>
      )}
      {view}
    </PhoneBar>
  );
}
