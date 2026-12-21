import { ChevronDown, Copy, FileDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonClass, cx, Menu, MenuItem, MenuSeparator } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { PALETTE_FORMATS, paletteBlob, saveBlob, toText } from './palette';
import s from './PaletteExport.module.css';

/**
 * "Export" menu for an item's colours: swatch files for painting apps, or the
 * hex codes copied to the clipboard. `baseName` is the item's download name
 * without its extension.
 */
export function PaletteExport({ colors, baseName }: { colors: string[]; baseName: string }) {
  const [status, setStatus] = useState<string | null>(null);
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(null), 1800);
    return () => clearTimeout(t);
  }, [status]);

  const name = `${baseName}_palette`;
  return (
    <span className={s.wrap}>
      {status && (
        <span className={s.status} role="status">
          {status}
        </span>
      )}
      <Popover
        align="right"
        trigger={({ open, toggle }) => (
          <button type="button" className={cx(buttonClass('ghost', 'sm'), s.trigger)} onClick={toggle} aria-haspopup="menu" aria-expanded={open}>
            Export <ChevronDown size={13} aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <Menu label="Export palette">
            {PALETTE_FORMATS.map(({ format, label }) => (
              <MenuItem
                key={format}
                onClick={() => {
                  close();
                  saveBlob(paletteBlob(format, name, colors), `${name}.${format}`);
                }}
              >
                <FileDown size={14} aria-hidden /> {label}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem
              onClick={() => {
                close();
                navigator.clipboard.writeText(toText(colors)).then(
                  () => setStatus('Copied'),
                  () => setStatus('Could not copy'),
                );
              }}
            >
              <Copy size={14} aria-hidden /> Copy hex codes
            </MenuItem>
          </Menu>
        )}
      </Popover>
    </span>
  );
}
