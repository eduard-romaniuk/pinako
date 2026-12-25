import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { cx } from '@/components/ui';
import { dropGuide, gridLines, imageStyle, type CanvasMode, type Guide, type ToolSettings, type ToolState } from './imageTools';
import { edges, edgeStrength, fitWithin, luminance, silhouette } from './pixels';
import s from './Tools.module.css';

interface Size {
  width: number;
  height: number;
}

/** The size of the box an element fills, kept up to date. */
function useBoxSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Brightness (and edge strength, once asked for) of one image, worked out once. */
interface Pixels {
  src: string;
  width: number;
  height: number;
  lum: Float32Array;
  strength?: Float32Array;
}

/**
 * Draws Silhouette or Edges of the image onto the canvas. The image's pixels
 * are read once per image (on a copy of at most 2048 px); slider changes only
 * redraw from them.
 */
function useCanvasMode(
  canvas: RefObject<HTMLCanvasElement | null>,
  img: HTMLImageElement | null,
  src: string,
  mode: CanvasMode | null,
  settings: ToolSettings,
) {
  const cache = useRef<Pixels | null>(null);
  const { threshold, silhouetteInvert, intensity, edgesInvert } = settings;
  useEffect(() => {
    const c = canvas.current;
    if (!mode || !c || !img || !img.naturalWidth) return;
    const frame = requestAnimationFrame(() => {
      let px = cache.current?.src === src ? cache.current : null;
      if (!px) {
        const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight);
        const work = document.createElement('canvas');
        work.width = width;
        work.height = height;
        const wctx = work.getContext('2d', { willReadFrequently: true });
        if (!wctx) return;
        wctx.drawImage(img, 0, 0, width, height);
        try {
          px = { src, width, height, lum: luminance(wctx.getImageData(0, 0, width, height).data) };
        } catch {
          return; // a tainted canvas (image from another origin): nothing to draw
        }
        cache.current = px;
      }
      if (mode === 'edges' && !px.strength) px.strength = edgeStrength(px.lum, px.width, px.height);
      c.width = px.width;
      c.height = px.height;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const out = ctx.createImageData(px.width, px.height);
      if (mode === 'silhouette') silhouette(px.lum, threshold, silhouetteInvert, out.data);
      else edges(px.strength!, intensity, edgesInvert, out.data);
      ctx.putImageData(out, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [canvas, img, src, mode, threshold, silhouetteInvert, intensity, edgesInvert]);
}

const GRID_COLOURS = { white: '#ffffff', black: '#000000', accent: '#d9a441' } as const;

function Guides({ guides, onMove, size }: { guides: Guide[]; onMove: (id: number, at: number | null) => void; size: Size }) {
  const [drag, setDrag] = useState<{ id: number; at: number } | null>(null);
  const start = (g: Guide) => (e: ReactPointerEvent<SVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const box = (e.currentTarget.ownerSVGElement ?? (e.currentTarget as SVGSVGElement)).getBoundingClientRect();
    const where = (ev: PointerEvent) => (g.axis === 'x' ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height);
    const move = (ev: PointerEvent) => setDrag({ id: g.id, at: where(ev) });
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag(null);
      if (ev.type === 'pointerup') onMove(g.id, dropGuide(where(ev)));
    };
    setDrag({ id: g.id, at: g.at });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  return (
    <svg className={s.guides} width={size.width} height={size.height} aria-hidden>
      {guides.map((g) => {
        const at = drag?.id === g.id ? drag.at : g.at;
        const off = dropGuide(at) === null;
        const p = g.axis === 'x' ? at * size.width : at * size.height;
        const [x1, y1, x2, y2] = g.axis === 'x' ? [p, 0, p, size.height] : [0, p, size.width, p];
        const [hx, hy] = g.axis === 'x' ? [p, 8] : [8, p];
        return (
          <g key={g.id} data-practice-guide className={cx(s.guide, g.axis === 'x' ? s.guideX : s.guideY, off && s.guideOff)} onPointerDown={start(g)}>
            <line className={s.guideHit} x1={x1} y1={y1} x2={x2} y2={y2} />
            <line className={s.guideLine} x1={x1} y1={y1} x2={x2} y2={y2} />
            <circle className={s.guideHandle} cx={hx} cy={hy} r={6} />
          </g>
        );
      })}
    </svg>
  );
}

/**
 * The pose's image with the tools applied: flips and filters in CSS,
 * Silhouette and Edges on a canvas over it, and the grid and guides on top.
 * The image is fitted into the stage (never scaled up) so the overlays line
 * up with it exactly.
 */
export function ToolStage({
  src,
  alt,
  autoFlip,
  tools,
  settings,
  guides,
  onGuideMove,
  onError,
  blur = 0,
  cover,
  overlay,
}: {
  src: string;
  alt: string;
  autoFlip: boolean;
  tools: ToolState;
  settings: ToolSettings;
  guides: Guide[];
  onGuideMove: (id: number, at: number | null) => void;
  onError: () => void;
  /** Pixels of blur over the whole image (memory's Progressive mode). */
  blur?: number;
  /** Shown in place of the image, in a box the image's size (drawing from memory). */
  cover?: ReactNode;
  /** Drawn on top of everything, over the image's box (annotating). */
  overlay?: (frame: { img: HTMLImageElement; natural: Size; shown: Size }) => ReactNode;
}) {
  const [box, boxSize] = useBoxSize<HTMLDivElement>();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [natural, setNatural] = useState<Size & { src: string }>();
  const canvas = useRef<HTMLCanvasElement>(null);
  useCanvasMode(canvas, natural?.src === src ? img : null, src, tools.mode, settings);

  const known = natural?.src === src ? natural : null;
  let size: Size | null = null;
  if (known && boxSize) {
    const scale = Math.min(1, boxSize.width / known.width, boxSize.height / known.height);
    size = { width: Math.round(known.width * scale), height: Math.round(known.height * scale) };
  }
  const style = imageStyle(tools, settings, autoFlip);
  const lines = tools.grid ? gridLines(settings) : null;

  return (
    <div ref={box} className={s.fit}>
      <div className={cx(s.frame, 'tile-edge')} style={{ ...(size ?? { visibility: 'hidden' }), filter: blur > 0 && !cover ? `blur(${blur}px)` : undefined }}>
        <img
          ref={setImg}
          key={src}
          className={s.image}
          src={src}
          alt={alt}
          draggable={false}
          style={{ ...style, visibility: tools.mode || cover ? 'hidden' : undefined }}
          onLoad={(e) => setNatural({ src, width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          onError={onError}
        />
        {tools.mode && <canvas ref={canvas} className={s.canvas} style={{ ...style, visibility: cover ? 'hidden' : undefined }} aria-hidden />}
        {cover && <div className={s.cover}>{cover}</div>}
        {!cover && lines && size && (
          <svg className={s.grid} width={size.width} height={size.height} aria-hidden>
            <g stroke={GRID_COLOURS[settings.gridColour]} strokeOpacity={settings.gridOpacity / 100} strokeWidth={1} shapeRendering="crispEdges">
              {lines.x.map((f) => (
                <line key={`x${f}`} x1={f * size.width} x2={f * size.width} y1={0} y2={size.height} />
              ))}
              {lines.y.map((f) => (
                <line key={`y${f}`} y1={f * size.height} y2={f * size.height} x1={0} x2={size.width} />
              ))}
            </g>
          </svg>
        )}
        {!cover && tools.grid && size && guides.length > 0 && <Guides guides={guides} onMove={onGuideMove} size={size} />}
        {!cover && tools.light && <div className={s.lightTable} style={{ opacity: settings.lightOpacity / 100 }} aria-hidden />}
        {!cover && overlay && size && known && img && overlay({ img, natural: { width: known.width, height: known.height }, shown: size })}
      </div>
    </div>
  );
}
