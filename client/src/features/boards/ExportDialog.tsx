import { Copy, Download, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, ErrorBox, IconButton, Segmented, Spinner } from '@/components/ui';
import { toast } from '@/components/ui/Toast';
import { saveBlob } from '@/features/palette/palette';
import { canCopyImage, copyImageUnavailable } from '@/features/share/share';
import { useBoard } from './api';
import { descendantIds, withoutHidden } from './groups';
import {
  effectiveBackground,
  exportBounds,
  exportFileName,
  fitScale,
  pixelSize,
  readExportOptions,
  renderExport,
  saveExportOptions,
  SCALES,
  type ExportBackground,
  type ExportFormat,
  type ExportOptions,
  type ExportWhat,
} from './export';
import { Modal, ModalTitle } from '@/components/ui/Modal';
import s from './ExportDialog.module.css';
import type { BoardDoc, BoardItem } from './types';

export interface ExportDialogProps {
  name: string;
  doc: BoardDoc;
  items: ReadonlyMap<number, BoardItem>;
  /** Selected element ids; offers "Selection" when there are any. */
  selected?: ReadonlySet<string>;
  /** A frame to offer exporting on its own (and start with). */
  frame?: string;
  onClose: () => void;
}

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpg', label: 'JPG' },
  { value: 'webp', label: 'WebP' },
];

const px = (n: number) => n.toLocaleString('en-US');

/** "Export" for a board: a PNG, JPG or WebP of the whole board or the selection. */
export function ExportDialog({ name, doc: fullDoc, items, selected, frame, onClose }: ExportDialogProps) {
  // hidden elements are not exported
  const doc = useMemo(() => withoutHidden(fullDoc), [fullDoc]);
  const frameEl = useMemo(() => (frame ? doc.elements.find((e) => e.id === frame && e.type === 'frame') : undefined), [doc, frame]);
  const hasSelection = !!selected && selected.size > 0;
  const [what, setWhat] = useState<ExportWhat>(frameEl ? 'frame' : hasSelection ? 'selection' : 'board');
  const [opts, setOpts] = useState<ExportOptions>(readExportOptions);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const abort = useRef<AbortController | null>(null);

  const elements = useMemo(() => {
    if (what === 'frame' && frameEl) {
      const inside = descendantIds(doc, frameEl.id);
      return doc.elements.filter((e) => e.id === frameEl.id || inside.has(e.id));
    }
    return what === 'selection' && selected ? doc.elements.filter((e) => selected.has(e.id)) : doc.elements;
  }, [what, selected, doc, frameEl]);
  // a frame exports exactly its area; anything else gets some room around it
  const bounds = useMemo(() => (what === 'frame' && frameEl ? { x: frameEl.x, y: frameEl.y, w: frameEl.w, h: frameEl.h } : exportBounds(elements)), [elements, what, frameEl]);
  const scale = bounds ? fitScale(bounds, opts.scale) : opts.scale;
  const size = bounds ? pixelSize(bounds, scale) : null;
  const background = effectiveBackground(opts.format, opts.background);

  useEffect(() => () => abort.current?.abort(), []);

  const set = (patch: Partial<ExportOptions>) => {
    const next = { ...opts, ...patch };
    setOpts(next);
    saveExportOptions(next);
  };

  const render = (format: ExportFormat) => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError(null);
    setBusy({ done: 0, total: 0 });
    return renderExport(doc, elements, items, bounds!, { format, scale, background: effectiveBackground(format, opts.background) }, (done, total) => setBusy({ done, total }), ctl.signal);
  };
  const finish = (ok: boolean, e?: unknown) => {
    setBusy(null);
    if (ok) onClose();
    else if (!(e instanceof DOMException && e.name === 'AbortError')) setError(e);
  };

  const download = () => {
    render(opts.format).then(
      (blob) => {
        saveBlob(blob, exportFileName(name, opts.format));
        finish(true);
      },
      (e) => finish(false, e),
    );
  };
  const copy = () => {
    // The image is handed over as a promise, so the click still counts while it renders.
    const png = render('png');
    navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]).then(
      () => {
        toast('Copied the board image');
        finish(true);
      },
      (e) => png.then(() => finish(false, e), (e2) => finish(false, e2)),
    );
  };

  const bgOptions: { value: ExportBackground; label: string }[] = [
    { value: 'board', label: 'Board colour' },
    ...(opts.format === 'jpg' ? [] : [{ value: 'transparent' as const, label: 'Transparent' }]),
    { value: 'white', label: 'White' },
  ];

  return (
    <Modal labelledBy="board-export-title" width={500} onClose={onClose}>
      <div className={s.head}>
        <ModalTitle id="board-export-title">Export</ModalTitle>
        <IconButton label="Close" bare onClick={onClose}>
          <X size={16} aria-hidden />
        </IconButton>
      </div>

      {!bounds ? (
        <p className={s.note}>{what === 'selection' ? 'Nothing selected can be exported.' : 'This board is empty, so there is nothing to export.'}</p>
      ) : null}

      {(hasSelection || frameEl) && (
        <Row label="What">
          <Segmented
            label="What to export"
            value={what}
            onChange={setWhat}
            options={[
              { value: 'board', label: 'Whole board' },
              ...(hasSelection ? [{ value: 'selection' as const, label: `Selection (${selected!.size})` }] : []),
              ...(frameEl ? [{ value: 'frame' as const, label: `Frame${frameEl.name ? ` “${frameEl.name.length > 18 ? frameEl.name.slice(0, 17) + '…' : frameEl.name}”` : ''}` }] : []),
            ]}
          />
        </Row>
      )}
      <Row label="Format">
        <Segmented label="Format" value={opts.format} onChange={(format) => set({ format })} options={FORMATS} />
      </Row>
      <Row label="Size">
        <div className={s.sizeRow}>
          <Segmented label="Size" value={scale === opts.scale ? (String(opts.scale) as `${number}`) : null} onChange={(v) => set({ scale: Number(v) })} options={SCALES.map((n) => ({ value: String(n) as `${number}`, label: `${n}×` }))} />
          {size && (
            <span className={s.pixels}>
              {px(size.w)} × {px(size.h)} px
            </span>
          )}
        </div>
        {bounds && scale !== opts.scale && (
          <p className={s.warn}>
            {opts.scale}× would be wider than browsers can draw ({px(16000)} px), so it exports at {scale}×.
          </p>
        )}
      </Row>
      <Row label="Background">
        <Segmented label="Background" value={background} onChange={(b) => set({ background: b })} options={bgOptions} />
      </Row>

      {!!error && <ErrorBox error={error} />}

      <div className={s.actions}>
        {busy && (
          <span className={s.progress} aria-live="polite">
            <Spinner label="Exporting" />
            {busy.total > 1 ? `Loading images ${busy.done} / ${busy.total}` : 'Exporting…'}
          </span>
        )}
        <Button
          icon={<Copy size={15} aria-hidden />}
          onClick={copy}
          disabled={!bounds || !!busy || !canCopyImage()}
          title={canCopyImage() ? 'Copy as PNG' : copyImageUnavailable}
        >
          Copy to clipboard
        </Button>
        <Button variant="primary" icon={<Download size={15} aria-hidden />} onClick={download} disabled={!bounds || !!busy}>
          Download
        </Button>
      </div>
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={s.row}>
      <div className={s.label}>{label}</div>
      <div className={s.control}>{children}</div>
    </div>
  );
}

/** Export from the Boards page or sidebar: loads the board first. */
export function ExportBoardDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useBoard(id);
  const items = useMemo(() => new Map((q.data?.items ?? []).map((i) => [i.id, i])), [q.data]);
  useEffect(() => {
    if (q.isError) {
      toast(q.error instanceof Error ? q.error.message : 'Could not load the board', 'error');
      onClose();
    }
  }, [q.isError, q.error, onClose]);
  if (!q.data) return null;
  return <ExportDialog name={q.data.name} doc={q.data.doc} items={items} onClose={onClose} />;
}
