import Konva from 'konva';
import { memo, useState } from 'react';
import { Ellipse, Group, Line, Rect, Shape, Text } from 'react-konva';
import { isTouch } from '@/lib/device';
import { cardColour, drawPalette, themeInk } from './drawing';
import { frameColours, withAlpha } from './frames';
import { ADD_ROW, coloursOf, MAX_COLOURS } from './palette';
import { arrowParts, tracePath } from './shapes';
import { contrastInk, fontSize, FONT_FAMILY, konvaFontStyle, layoutText, LINE_HEIGHT, paddingOf } from './text';
import type { BoardElement } from './types';

export interface Handlers {
  onDown: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void;
  onClick: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void;
  onDblClick: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void;
  onDragStart: (id: string) => void;
  /** `free`: Alt is held, so nothing snaps. */
  onDragMove: (id: string, node: Konva.Node, free: boolean) => void;
  onDragEnd: (id: string) => void;
  onContext: (id: string, e: Konva.KonvaEventObject<PointerEvent>) => void;
  /** The "+ Add colour" row under a palette was clicked. */
  onPaletteAdd?: (id: string, e: Konva.KonvaEventObject<MouseEvent>) => void;
}

/** What every element's Konva node shares: where it is, how it is turned and mirrored, and its handlers. */
export function nodeProps(el: BoardElement, draggable: boolean, h: Handlers) {
  const arrow = el.type === 'arrow';
  const flipX = !arrow && el.flipX;
  const flipY = !arrow && el.flipY;
  return {
    id: el.id,
    // arrows are drawn in board coordinates: their group sits at the origin and only moves while dragged
    x: arrow ? 0 : el.x,
    y: arrow ? 0 : el.y,
    width: el.w,
    height: el.h,
    rotation: arrow ? 0 : el.rotation,
    // A mirrored element is drawn with a negative scale around its own centre line; its top-left corner stays at x, y.
    scaleX: flipX ? -1 : 1,
    scaleY: flipY ? -1 : 1,
    offsetX: flipX ? el.w : 0,
    offsetY: flipY ? el.h : 0,
    opacity: el.opacity ?? 1,
    draggable,
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => h.onDown(el.id, e),
    onClick: (e: Konva.KonvaEventObject<MouseEvent>) => h.onClick(el.id, e),
    onDblClick: (e: Konva.KonvaEventObject<MouseEvent>) => h.onDblClick(el.id, e),
    onDragStart: () => h.onDragStart(el.id),
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => h.onDragMove(el.id, e.target, e.evt.altKey),
    onDragEnd: () => h.onDragEnd(el.id),
    onContextMenu: (e: Konva.KonvaEventObject<PointerEvent>) => h.onContext(el.id, e),
  };
}

interface Props {
  el: BoardElement;
  handlers: Handlers;
  draggable: boolean;
  /** Device pixels per board unit; thin lines get a wider hit area at low zoom. */
  scale: number;
  /** A preview while drawing: nothing to click. */
  ghost?: boolean;
  /** The colour for elements that have none. */
  ink: string;
  /** The board can be changed (a palette shows its Add row on hover). */
  editable?: boolean;
  /** Selected: a palette shows its Add row. */
  active?: boolean;
}

const hitWidth = (thickness: number, scale: number) => Math.max(thickness, (isTouch() ? 28 : 12) / Math.max(scale, 0.05));

function TextNodeImpl({ el, handlers, draggable, ghost, ink }: Props) {
  const props = nodeProps(el, draggable, handlers);
  const l = layoutText(el);
  const pad = paddingOf(el);
  return (
    <Group {...props} listening={!ghost}>
      {el.background && <Rect width={el.w} height={el.h} fill={el.background} cornerRadius={6} />}
      <Text x={pad} y={pad} text={l.lines.join('\n')} width={el.w - 2 * pad} height={el.h - 2 * pad} fontFamily={FONT_FAMILY[el.font ?? 'sans']} fontSize={fontSize(el)} fontStyle={konvaFontStyle(el)} align={el.align ?? 'left'} lineHeight={LINE_HEIGHT} fill={el.color ?? (el.background ? contrastInk(el.background) : ink)} wrap="none" />
    </Group>
  );
}

function PathNodeImpl({ el, handlers, draggable, scale, ghost, ink }: Props) {
  const props = nodeProps(el, draggable, handlers);
  const pts = el.points ?? [];
  const thickness = el.thickness ?? 4;
  return (
    <Group {...props} listening={!ghost}>
      <Shape
        width={el.w}
        height={el.h}
        stroke={el.color ?? ink}
        strokeWidth={thickness}
        lineCap="round"
        lineJoin="round"
        hitStrokeWidth={hitWidth(thickness, scale)}
        sceneFunc={(ctx, shape) => {
          ctx.beginPath();
          tracePath(ctx, pts);
          ctx.strokeShape(shape);
        }}
      />
    </Group>
  );
}

function ShapeNodeImpl({ el, handlers, draggable, scale, ghost, ink }: Props) {
  const props = nodeProps(el, draggable, handlers);
  const thickness = el.thickness ?? 3;
  const common = { fill: el.fill, stroke: thickness > 0 ? (el.color ?? ink) : undefined, strokeWidth: thickness, lineJoin: 'round' as const, hitStrokeWidth: hitWidth(thickness, scale), perfectDrawEnabled: false };
  return (
    <Group {...props} listening={!ghost}>
      {el.shape === 'ellipse' ? <Ellipse x={el.w / 2} y={el.h / 2} radiusX={Math.max(0.5, el.w / 2)} radiusY={Math.max(0.5, el.h / 2)} {...common} /> : <Rect width={el.w} height={el.h} {...common} />}
    </Group>
  );
}

function ArrowNodeImpl({ el, handlers, draggable, scale, ghost, ink }: Props) {
  const props = nodeProps(el, draggable, handlers);
  const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = el.points ?? [];
  const thickness = el.thickness ?? 4;
  const parts = arrowParts({ x: x1, y: y1 }, { x: x2, y: y2 }, thickness, el.heads ?? 'end');
  const stroke = el.color ?? ink;
  return (
    <Group {...props} width={undefined} height={undefined} listening={!ghost}>
      <Line points={parts.line} stroke={stroke} strokeWidth={thickness} lineCap="round" hitStrokeWidth={hitWidth(thickness, scale)} />
      {parts.heads.map((h, i) => (
        <Line key={i} points={h} stroke={stroke} strokeWidth={thickness} lineCap="round" lineJoin="round" listening={false} />
      ))}
    </Group>
  );
}

/** A frame: a tinted area. Only its outline and its name take clicks, so the board inside stays free for selecting. */
function FrameNodeImpl({ el, handlers, draggable, scale, ghost, ink }: Props) {
  const props = nodeProps(el, draggable, handlers);
  const c = frameColours(el, ink);
  const size = 13 / Math.max(scale, 0.05);
  return (
    <Group {...props} rotation={0} listening={!ghost}>
      <Rect width={el.w} height={el.h} fill={c.fill} listening={false} />
      <Rect width={el.w} height={el.h} stroke={c.stroke} strokeWidth={1.5} strokeScaleEnabled={false} hitStrokeWidth={hitWidth(10, scale)} />
      {el.name !== undefined && (
        <Text
          // the name sits above the frame and is not part of its box, so the handles stay on the frame
          ref={(n) => {
            if (n) n.getClientRect = () => ({ x: 0, y: 0, width: 0, height: 0 });
          }}
          x={0}
          y={-size * 1.45}
          width={Math.max(el.w, 40 / Math.max(scale, 0.05))}
          text={el.name}
          fontSize={size}
          fontStyle="500"
          fontFamily="Inter Variable, Inter, system-ui, sans-serif"
          fill={withAlpha(el.fill ?? ink, 0.85)}
          ellipsis
          wrap="none"
        />
      )}
    </Group>
  );
}

/** A palette: drawn with the same canvas calls as exports, plus an Add row under it while selected or hovered. */
function PaletteNodeImpl({ el, handlers, draggable, ghost, ink, editable, active }: Props) {
  const props = nodeProps(el, draggable, handlers);
  const [hover, setHover] = useState(false);
  const addable = !!editable && !ghost && (active || hover) && coloursOf(el).length < MAX_COLOURS;
  const card = cardColour(ink);
  return (
    <Group {...props} listening={!ghost} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <Shape
        width={el.w}
        height={el.h}
        // the size comes from the node: while the handles are dragged it changes before the board does
        name="paletteCard"
        sceneFunc={(ctx, shape) => drawPalette(ctx._context, { ...el, w: shape.width(), h: shape.height() }, ink, true)}
        hitFunc={(ctx, shape) => {
          ctx.beginPath();
          ctx.rect(0, 0, shape.width(), shape.height());
          ctx.closePath();
          ctx.fillStrokeShape(shape);
        }}
      />
      {addable && (
        <Group
          name="paletteAdd"
          y={el.h}
          // not part of the palette's box: the handles stay on the card
          ref={(n) => {
            if (n) n.getClientRect = () => ({ x: 0, y: 0, width: 0, height: 0 });
          }}
          onMouseDown={(e) => (e.cancelBubble = true)}
          onClick={(e) => {
            e.cancelBubble = true;
            if (e.evt.button === 0) handlers.onPaletteAdd?.(el.id, e);
          }}
          onDblClick={(e) => (e.cancelBubble = true)}
        >
          <Rect width={el.w} height={ADD_ROW + 4} fill="transparent" />
          <Rect y={4} width={el.w} height={ADD_ROW} fill={card} cornerRadius={8} stroke={withAlpha(ink, 0.18)} strokeWidth={1} strokeScaleEnabled={false} />
          <Text y={4} width={el.w} height={ADD_ROW} text="+ Add colour" align="center" verticalAlign="middle" fontSize={12} fontFamily="Inter Variable, Inter, system-ui, sans-serif" fill={withAlpha(ink, 0.75)} listening={false} />
        </Group>
      )}
    </Group>
  );
}

export const TextNode = memo(TextNodeImpl);
export const PaletteNode = memo(PaletteNodeImpl);
export const FrameNode = memo(FrameNodeImpl);
export const PathNode = memo(PathNodeImpl);
export const ShapeNode = memo(ShapeNodeImpl);
export const ArrowNode = memo(ArrowNodeImpl);

/** The node for a text, stroke, shape, arrow, frame or palette. */
export function DrawnNode(props: Props) {
  switch (props.el.type) {
    case 'text':
      return <TextNode {...props} />;
    case 'path':
      return <PathNode {...props} />;
    case 'shape':
      return <ShapeNode {...props} />;
    case 'arrow':
      return <ArrowNode {...props} />;
    case 'frame':
      return <FrameNode {...props} />;
    case 'palette':
      return <PaletteNode {...props} />;
    default:
      return null;
  }
}

export { themeInk };
