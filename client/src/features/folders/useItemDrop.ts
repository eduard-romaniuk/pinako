import { useState } from 'react';

export const ITEMS_TYPE = 'application/x-pinako-items';

/** What a drop row flashes: how many were added, or that they all were there already. */
export const dropFlash = (added: number) => (added > 0 ? `+${added}` : 'Already there');

/**
 * Drop target for items dragged from a list. `onDrop` may return how many
 * items it actually added (fewer when some were there already).
 */
export function useItemDrop(onDrop: ((ids: number[]) => Promise<unknown>) | null) {
  const [over, setOver] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  if (!onDrop) return { over: false, flash: null, props: {} };
  return {
    over,
    flash,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes(ITEMS_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: async (e: React.DragEvent) => {
        const raw = e.dataTransfer.getData(ITEMS_TYPE);
        setOver(false);
        if (!raw) return;
        e.preventDefault();
        const ids = JSON.parse(raw) as number[];
        try {
          const added = await onDrop(ids);
          setFlash(dropFlash(typeof added === 'number' ? added : ids.length));
        } catch {
          setFlash('failed');
        }
        setTimeout(() => setFlash(null), 1600);
      },
    },
  };
}

