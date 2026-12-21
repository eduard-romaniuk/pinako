import type { Item, MicroFolder } from '@/api/types';
import type { ListItem } from '@/features/items/useItemSearch';

export type ElementType = 'item' | 'text' | 'path' | 'shape' | 'arrow' | 'frame' | 'group' | 'palette';

/**
 * One thing on a board. x and y are the top-left corner in board units; the
 * element turns around that corner. Kinds the client doesn't draw yet keep
 * their extra fields, as the server stores the whole document.
 */
export interface BoardElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  /** The library item an `item` element shows. */
  item?: number;
  /** Mirrored left to right / top to bottom (around the element's own centre line). */
  flipX?: boolean;
  flipY?: boolean;
  /** 0 to 1; missing means fully opaque. */
  opacity?: number;

  /** Text: the words, plain. */
  text?: string;
  /** Text: the typeface. */
  font?: FontKind;
  /** Text: font size in board units. */
  size?: number;
  bold?: boolean;
  italic?: boolean;
  align?: TextAlign;
  /** Text: the width follows the words (no wrapping) until it is resized. */
  auto?: boolean;
  /** Text colour (text), line colour (path, arrow, shape outline); missing means the theme's text colour. */
  color?: string;
  /** Text: a card colour behind the words (with some room around them). */
  background?: string;
  /** Path, arrow and shape outline: line width in board units. */
  thickness?: number;
  /** Path: x, y pairs relative to the element's top-left corner. Arrow: x1, y1, x2, y2 on the board. */
  points?: number[];
  /** Path: drawn with the highlighter. */
  highlighter?: boolean;
  /** Shape: which one. */
  shape?: ShapeKind;
  /** Shape: inside colour; missing means none. */
  fill?: string;
  /** Arrow: which ends have a head. */
  heads?: ArrowHeads;
  /** Arrow: the elements its ends stick to. */
  start?: string;
  end?: string;
  /** Palette: its colours, top to bottom, as lower-case "#rrggbb" (1 to 10). */
  colors?: string[];
  /** Palette: false hides the hex codes on the bands. */
  codes?: boolean;
  /** Frame, group and palette: the name shown in the Layers panel (above a frame, on top of a palette). */
  name?: string;
  /** The frame or group this element belongs to; it moves with it. A frame's colour is its `fill`. */
  parent?: string;
  /** Can't be selected or moved on the board; unlock it from the Layers panel or its menu. */
  locked?: boolean;
  /** Not drawn and not exported. */
  hidden?: boolean;
}

export type FontKind = 'sans' | 'serif' | 'hand' | 'mono' | 'display';
export type TextAlign = 'left' | 'center' | 'right';
export type ShapeKind = 'rect' | 'ellipse';
export type ArrowHeads = 'none' | 'end' | 'both';

export interface Point {
  x: number;
  y: number;
}

export type BoardBackground = 'dots' | 'grid' | 'plain';

/** What is on a board, in drawing order (the back element first). */
export interface BoardDoc {
  background: BoardBackground;
  snap: boolean;
  guides: boolean;
  elements: BoardElement[];
}

/** The fields of an item that a board needs to draw it. */
export type BoardItem = ListItem & Pick<Item, 'name' | 'trashedTime' | 'colors'>;
export const BOARD_ITEM_FIELDS =
  'id,name,type,mimeType,canvasWidth,canvasHeight,thumbnailUrl,largeThumbnailUrl,previewUrl,contentUrl,colors,trashedTime,thumbnailCrop,inbox,downloadName,checksumMD5';

export interface BoardSummary {
  version: number;
  id: number;
  name: string;
  elementCount: number;
  itemCount: number;
  previewUrl: string | null;
  creationTime: string;
  lastEditTime: string;
  /** The folders the board is filed in. */
  folders: MicroFolder[];
}

export interface Board extends BoardSummary {
  doc: BoardDoc;
  items: BoardItem[];
}

export interface View {
  x: number;
  y: number;
  scale: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
