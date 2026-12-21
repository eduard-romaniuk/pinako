import { ImageOff } from 'lucide-react';
import { artFormat, noPreviewText } from '@/lib/artFiles';
import s from './NoPreview.module.css';

/**
 * Stands in for the image of an item that has none: a tile, or the whole
 * viewer with the reason.
 */
export function NoPreview({ mimeType, full = false }: { mimeType: string; full?: boolean }) {
  const format = artFormat(mimeType);
  if (!full) {
    return (
      <div className={s.tile} aria-hidden>
        <ImageOff size={22} strokeWidth={1.5} />
      </div>
    );
  }
  return (
    <div className={s.full} role="status">
      <ImageOff size={36} strokeWidth={1.5} aria-hidden />
      <strong>No preview{format ? ` for this ${format.badge} file` : ''}</strong>
      <p>{noPreviewText(mimeType)}</p>
    </div>
  );
}
