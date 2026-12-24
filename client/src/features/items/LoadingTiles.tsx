import { useEffect, useState } from 'react';
import { LIST_ROW, type LayoutKind } from './layout';
import s from './LoadingTiles.module.css';

/** Wait before showing placeholders, so a quick load shows none at all. */
export const LOADING_TILES_DELAY = 200;
const TILES = 24;
const LIST_ROWS = 12;

/**
 * Faint placeholder tiles in the list's layout while its first page loads.
 * Grid, masonry and rows show squares of the tile size (the real shapes
 * aren't known yet); the List layout shows rows.
 */
export function LoadingTiles({ kind, size, columns }: { kind: LayoutKind; size: number; columns?: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setShown(true), LOADING_TILES_DELAY);
    return () => clearTimeout(t);
  }, []);
  if (!shown) return <div role="status" aria-label="Loading" />;
  const list = kind === 'list';
  return (
    <div
      role="status"
      aria-label="Loading"
      className={list ? s.list : s.grid}
      style={list ? { gridAutoRows: LIST_ROW } : { gridTemplateColumns: columns ? `repeat(${columns}, 1fr)` : `repeat(auto-fill, minmax(${size}px, 1fr))` }}
    >
      {Array.from({ length: list ? LIST_ROWS : TILES }, (_, i) => (
        <span key={i} className={list ? s.row : s.tile} />
      ))}
    </div>
  );
}
