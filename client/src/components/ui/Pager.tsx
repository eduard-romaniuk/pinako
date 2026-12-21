import { Button } from './index';
import s from './Pager.module.css';

/** Previous / "1–50 of 320" / next, under a list that is read a page at a time. */
export function Pager({
  offset,
  page,
  total,
  onOffset,
  back = 'Newer',
  forward = 'Older',
  framed,
}: {
  offset: number;
  page: number;
  total: number;
  onOffset: (offset: number) => void;
  back?: string;
  forward?: string;
  /** As the last row of a bordered list. */
  framed?: boolean;
}) {
  if (total <= page) return null;
  return (
    <div className={framed ? `${s.pager} ${s.framed}` : s.pager}>
      <Button size="sm" disabled={offset === 0} onClick={() => onOffset(Math.max(0, offset - page))}>
        {back}
      </Button>
      <span className={s.range}>
        {offset + 1}–{Math.min(offset + page, total)} of {total}
      </span>
      <Button size="sm" disabled={offset + page >= total} onClick={() => onOffset(offset + page)}>
        {forward}
      </Button>
    </div>
  );
}
