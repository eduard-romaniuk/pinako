/**
 * Every keyboard shortcut, by the page or dialog it works in. The F1
 * cheatsheet lists the current context's entries from here, Settings →
 * Shortcuts lets each user change the editable ones, and the pages' key
 * handlers ask `matches(e, id)` (bindings.ts) instead of naming keys.
 *
 * An editable action has a default `bind` (see keys.ts). `keys` holds the
 * fixed ways to do an action, each the keys pressed together, e.g.
 * [['Ctrl', '='], ['Ctrl', 'Wheel']]; an editable action may have some too.
 */

export type ShortcutContext = 'anywhere' | 'itemList' | 'lightbox' | 'item' | 'board' | 'practice' | 'annotate' | 'goto';

export interface ShortcutAction {
  id: string;
  context: ShortcutContext;
  group: string;
  label: string;
  /** The default key of an editable action. */
  bind?: string;
  /** A longer name for Settings, where the page around it doesn't explain it. */
  name?: string;
  /** Fixed ways to do it. */
  keys: string[][];
  /** Also done with this other action's key (annotate's A closes it again). */
  linked?: string;
}

/** An editable action's default key, plus any fixed ways. */
interface Bind {
  bind: string;
  keys?: string[][];
  name?: string;
}
const b = (bind: string, keys: string[][] = [], name?: string): Bind => ({ bind, keys, name });

type Row = [id: string, label: string, keys: string[][] | Bind, linked?: string];

const groups = (context: ShortcutContext, list: [group: string, rows: Row[]][]): ShortcutAction[] =>
  list.flatMap(([group, rows]) =>
    rows.map(([id, label, keys, linked]) => ({
      id: `${context}.${id}`,
      context,
      group,
      label,
      ...(Array.isArray(keys) ? { keys } : { bind: keys.bind, keys: keys.keys ?? [], ...(keys.name ? { name: keys.name } : {}) }),
      ...(linked ? { linked } : {}),
    })),
  );

const ARROWS = ['←', '↑', '→', '↓'];

export const SHORTCUTS: ShortcutAction[] = [
  ...groups('anywhere', [
    [
      'Anywhere',
      [
        ['search', 'Search', b('Slash')],
        ['goto', 'Go to', b('Ctrl+KeyJ', [], 'Go to a folder, tag or item')],
        ['upload', 'Upload', b('KeyU')],
        ['sidebar', 'Sidebar', b('BracketLeft', [], 'Collapse or open the sidebar')],
        ['panels', 'Hide panels', b('Tab', [], 'Hide or show the side panels')],
        ['paste', 'Paste to upload', [['Ctrl', 'V']]],
        ['keys', 'These keys', b('F1', [], 'Shortcuts list (hold to peek)')],
      ],
    ],
  ]),
  ...groups('itemList', [
    [
      'Select',
      [
        ['move', 'Move the selection', [ARROWS]],
        ['extend', 'Extend the selection', [['Shift', '←']]],
        ['all', 'Select everything loaded', [['Ctrl', 'A']]],
        ['clear', 'Clear the selection', [['Esc']]],
      ],
    ],
    [
      'Open',
      [
        ['open', 'Open the item', [['Enter']]],
        ['lightbox', 'Lightbox', b('Space', [], 'Show the selection in the lightbox')],
      ],
    ],
    [
      'Edit',
      [
        ['tags', 'Add tags to the selection', b('KeyE')],
        ['trash', 'Move to the Trash', [['Delete']]],
      ],
    ],
    [
      'View',
      [
        ['inspector', 'Inspector', b('KeyI', [], 'Hide or show the inspector')],
        ['tileSize', 'Tile size', [['Ctrl', 'Wheel'], ['Ctrl', '=', '–']]],
      ],
    ],
    [
      'Mouse',
      [
        ['toggle', 'Add or remove an item', [['Ctrl', 'Click']]],
        ['range', 'Select a range', [['Shift', 'Click']]],
      ],
    ],
  ]),
  ...groups('lightbox', [
    [
      'Browse',
      [
        ['prevNext', 'Previous and next item', [['←', '→']]],
        ['open', 'Open the item', [['Enter']]],
        ['close', 'Close', [['Esc']], 'itemList.lightbox'],
      ],
    ],
    [
      'Zoom',
      [
        ['zoom', 'Zoom in or out', [['Ctrl', '=', '–']]],
        ['fit', 'Zoom to fit', [['Ctrl', '0']]],
        ['actual', 'Actual size', [['Ctrl', '1']]],
      ],
    ],
  ]),
  ...groups('item', [
    [
      'Browse',
      [
        ['prevNext', 'Previous and next item', [['←', '→']]],
        ['back', 'Back to the list', [['Esc']]],
        ['fullscreen', 'Fullscreen', b('KeyF')],
      ],
    ],
    [
      'Zoom',
      [
        ['zoom', 'Zoom in or out', [['Ctrl', 'Wheel'], ['Ctrl', '=', '–']]],
        ['fit', 'Zoom to fit', [['Ctrl', '0']]],
        ['actual', 'Actual size', [['Ctrl', '1']]],
      ],
    ],
    [
      'View tools',
      [
        ['grayscale', 'Grayscale', b('KeyG')],
        ['flipH', 'Flip horizontally', b('KeyH')],
        ['flipV', 'Flip vertically', b('KeyV')],
        ['rotate', 'Rotate clockwise', b('KeyR')],
        ['rotateBack', 'Rotate counter-clockwise', b('Shift+KeyR')],
        ['reset', 'Reset the view', b('Digit0')],
      ],
    ],
    [
      'Notes',
      [
        ['notes', 'Show or hide notes', b('KeyN')],
        ['addNote', 'Add a note', b('Shift+KeyN')],
        ['deleteNote', 'Delete the selected note', [['Delete']]],
      ],
    ],
    [
      'Panels',
      [
        ['inspector', 'Inspector', b('KeyI', [], 'Hide or show the inspector')],
        ['tags', 'Add tags', b('KeyE')],
      ],
    ],
  ]),
  ...groups('board', [
    [
      'Tools',
      [
        ['select', 'Select', b('KeyV')],
        ['hand', 'Hand', b('KeyH')],
        ['text', 'Text', b('KeyT')],
        ['pen', 'Pen', b('KeyP')],
        ['highlighter', 'Highlighter', b('Shift+KeyP')],
        ['eraser', 'Eraser', b('KeyE')],
        ['shape', 'Shape', b('KeyS')],
        ['arrow', 'Arrow', b('KeyA')],
        ['frame', 'Frame', b('KeyF')],
        ['palette', 'Palette', b('KeyC')],
        ['layers', 'Layers panel', b('KeyL', [], 'Hide or show the layers panel')],
      ],
    ],
    [
      'Navigate',
      [
        ['pan', 'Move around', [['Space', 'Drag']]],
        ['fit', 'Fit to screen', b('Shift+Digit1', [['Ctrl', '0']])],
        ['zoomSelection', 'Zoom to the selection', b('Shift+Digit2')],
        ['zoom', 'Zoom in or out', [['Ctrl', '=', '–']]],
        ['actual', 'Zoom to 100 %', [['Ctrl', '1']]],
      ],
    ],
    [
      'Select',
      [
        ['all', 'Select everything', [['Ctrl', 'A']]],
        ['toggle', 'Add or remove', [['Shift', 'Click']]],
        ['clear', 'Clear the selection', [['Esc']]],
        ['open', 'Open the item or edit the text', [['Enter']]],
      ],
    ],
    [
      'Edit',
      [
        ['nudge', 'Nudge (Shift: by 10)', [ARROWS]],
        ['duplicate', 'Duplicate', b('Ctrl+KeyD')],
        ['remove', 'Remove from the board', [['Delete']]],
        ['group', 'Group', b('Ctrl+KeyG')],
        ['ungroup', 'Ungroup', b('Ctrl+Shift+KeyG')],
        ['lock', 'Lock or unlock', b('Ctrl+Shift+KeyL')],
        ['hide', 'Hide', b('Ctrl+Shift+KeyH')],
        ['forward', 'Bring forward', b('Ctrl+BracketRight')],
        ['backward', 'Send backward', b('Ctrl+BracketLeft')],
        ['front', 'Bring to the front', b('Ctrl+Shift+BracketRight')],
        ['back', 'Send to the back', b('Ctrl+Shift+BracketLeft')],
        ['undo', 'Undo', [['Ctrl', 'Z']]],
        ['redo', 'Redo', [['Ctrl', 'Shift', 'Z'], ['Ctrl', 'Y']]],
        ['export', 'Export', b('Ctrl+Shift+KeyE')],
      ],
    ],
  ]),
  ...groups('practice', [
    [
      'Session',
      [
        ['pause', 'Pause (next pose when comparing)', [['Space']]],
        ['prevNext', 'Previous and next pose', [['←', '→']]],
        ['peek', 'Hold to peek at the pose', b('KeyQ')],
        ['stop', 'Stop the session', [['Esc']]],
      ],
    ],
    [
      'View',
      [
        ['annotate', 'Annotate', b('KeyA')],
        ['rail', 'Hide or show the tools', b('Tab')],
        ['fullscreen', 'Fullscreen', b('KeyF')],
      ],
    ],
    [
      'Image tools',
      [
        ['flipH', 'Flip horizontally', b('KeyH')],
        ['flipV', 'Flip vertically', b('KeyV')],
        ['grayscale', 'Black and white', b('KeyG')],
        ['blur', 'Blur', b('KeyB')],
        ['silhouette', 'Silhouette', b('KeyS')],
        ['edges', 'Edges', b('KeyE')],
        ['light', 'Light table', b('KeyT')],
        ['grid', 'Grid', b('KeyR')],
        ['reset', 'Reset the tools', b('Digit0')],
      ],
    ],
  ]),
  ...groups('annotate', [
    [
      'Tools',
      [
        ['pencil', 'Pencil', b('KeyP')],
        ['line', 'Line', b('KeyL')],
        ['eraser', 'Eraser', b('KeyX')],
        ['ruler', 'Ruler', b('KeyM')],
        ['unit', 'Define the unit', b('KeyU')],
        ['protractor', 'Protractor', b('KeyO')],
      ],
    ],
    [
      'Edit',
      [
        ['undo', 'Undo', [['Ctrl', 'Z']]],
        ['redo', 'Redo', [['Ctrl', 'Shift', 'Z'], ['Ctrl', 'Y']]],
        ['export', 'Save as PNG', [['Ctrl', 'S']]],
        ['close', 'Stop annotating', [['Esc']], 'practice.annotate'],
      ],
    ],
  ]),
  ...groups('goto', [
    [
      'Go to',
      [
        ['tabs', 'Next or previous tab', [['Tab'], ['Shift', 'Tab']]],
        ['move', 'Move in the list', [['↑', '↓']]],
        ['page', 'Move by 10', [['PgUp', 'PgDn']]],
        ['open', 'Open', [['Enter']]],
        ['newTab', 'Open in a new tab', [['Ctrl', 'Enter']]],
        ['close', 'Close', [['Esc']]],
      ],
    ],
  ]),
];

export const shortcutById = new Map(SHORTCUTS.map((a) => [a.id, a]));
export const EDITABLE = SHORTCUTS.filter((a) => a.bind);

/** What the cheatsheet calls each context. */
export const CONTEXT_TITLES: Record<ShortcutContext, string> = {
  anywhere: 'Keys',
  itemList: 'Item list keys',
  lightbox: 'Lightbox keys',
  item: 'Item page keys',
  board: 'Board keys',
  practice: 'Practice keys',
  annotate: 'Annotate keys',
  goto: 'Go to keys',
};

/** What Settings → Shortcuts calls each context with editable keys. */
export const CONTEXT_NAMES: Record<ShortcutContext, string> = {
  anywhere: 'Anywhere',
  itemList: 'Item lists',
  lightbox: 'Lightbox',
  item: 'Item page',
  board: 'Boards',
  practice: 'Practice session',
  annotate: 'Annotate',
  goto: 'Go to',
};

/** Contexts that take the whole screen: the app-wide keys don't apply there. */
const IMMERSIVE: ShortcutContext[] = ['practice', 'annotate'];
export const showsAnywhere = (c: ShortcutContext) => !IMMERSIVE.includes(c);

/**
 * Contexts whose keys work at the same time, so one key can't do two things
 * across them: a page and the app-wide keys; a practice session and its
 * annotating. Item page and board share keys freely, as they never meet.
 */
export function overlaps(a: ShortcutContext, c: ShortcutContext): boolean {
  if (a === c) return true;
  const practice = (x: ShortcutContext) => IMMERSIVE.includes(x);
  if (practice(a) || practice(c)) return practice(a) && practice(c);
  return a === 'anywhere' || c === 'anywhere';
}

/** The context's shortcuts in their groups, in list order. */
export function groupsFor(context: ShortcutContext): { title: string; actions: ShortcutAction[] }[] {
  const out: { title: string; actions: ShortcutAction[] }[] = [];
  for (const a of SHORTCUTS) {
    if (a.context !== context) continue;
    const last = out[out.length - 1];
    if (last && last.title === a.group) last.actions.push(a);
    else out.push({ title: a.group, actions: [a] });
  }
  return out;
}
