import { AlignCenter, AlignLeft, AlignRight, ArrowRight, Bold, Circle, Italic, PaintBucket, Palette, PenLine, Ruler, Square, Type } from 'lucide-react';
import type { MenuItem } from '@/components/ui/ContextMenu';
import { fitText, FONT_LABEL, TEXT_SIZE } from './text';
import { BACKGROUND_COLOURS, FIXED_COLOURS } from './toolStyle';
import type { BoardDoc, BoardElement, BoardItem, FontKind } from './types';

const ICON = { size: 15, 'aria-hidden': true } as const;

type Patch = Partial<BoardElement>;

/** The settings of one kind of thing, as the menus read and change them. */
export interface Section {
  kind: 'text' | 'stroke' | 'shape' | 'arrow' | 'frame';
  /** What they are now (of the first thing, when several are selected). */
  values: Patch;
  /** Change them for real. */
  apply: (patch: Patch) => void;
  /** Show a change while a slider moves; null puts things back. */
  live: (patch: Patch | null) => void;
  /** Text: the patch when a setting is applied to a given element, which re-fits the box. */
  fit?: (el: BoardElement, patch: Patch) => Patch;
}

export interface StyleContext {
  /** The main colours of the items on this board. */
  boardColours: string[];
  /** Open the colour picker. */
  pick: (initial: string | null, done: (hex: string) => void) => void;
}

const colourRows = (label: string, icon: React.ReactNode, value: string | null | undefined, set: (v: string | null) => void, ctx: StyleContext, options: { value: string | null; title: string; mark?: 'auto' | 'none' }[], separator = false): MenuItem[] => {
  const rows: MenuItem[] = [{ label, icon, separator, swatches: { options, value: value ?? null, onPick: set, onCustom: () => ctx.pick(value ?? null, (hex) => set(hex)) } }];
  if (ctx.boardColours.length) rows.push({ label: 'From the board', swatches: { options: ctx.boardColours.map((c) => ({ value: c, title: c })), value: value ?? null, onPick: set } });
  return rows;
};

const AUTO = FIXED_COLOURS.map((c) => (c.value === null ? { ...c, mark: 'auto' as const } : c));
/** Colours for a frame; the first leaves it neutral. */
const FRAME_COLOURS = FIXED_COLOURS.map((c) => (c.value === null ? { value: null, title: 'Default (neutral)', mark: 'auto' as const } : c));
const FILLS = [{ value: null, title: 'No fill', mark: 'none' as const }, ...FIXED_COLOURS.slice(1)];

const slider = (label: string, icon: React.ReactNode, value: number, min: number, max: number, step: number, sec: Section, patch: (v: number) => Patch, format: (v: number) => string = (v) => `${v}`, separator = false): MenuItem => ({
  label,
  icon,
  separator,
  slider: { value, min, max, step, format, onInput: (v) => sec.live(patch(v)), onCommit: (v) => (sec.live(null), sec.apply(patch(v))) },
});

/** The entries that change one kind of thing. */
export function sectionItems(sec: Section, ctx: StyleContext, first: boolean): MenuItem[] {
  const v = sec.values;
  const sep = !first;
  const set = (patch: Patch) => sec.apply(patch);
  switch (sec.kind) {
    case 'text': {
      const font = (f: FontKind): MenuItem => ({ label: FONT_LABEL[f], checked: (v.font ?? 'sans') === f, onSelect: () => set({ font: f }) });
      const align = (a: 'left' | 'center' | 'right', label: string, icon: React.ReactNode): MenuItem => ({ label, icon, checked: (v.align ?? 'left') === a, onSelect: () => set({ align: a }) });
      return [
        ...colourRows('Text colour', <Palette {...ICON} />, v.color, (c) => set({ color: c ?? undefined }), ctx, AUTO, sep),
        ...colourRows('Background', <PaintBucket {...ICON} />, v.background ?? null, (c) => set({ background: c ?? undefined }), ctx, BACKGROUND_COLOURS, true),
        {
          label: 'Font',
          icon: <Type {...ICON} />,
          items: [
            ...(Object.keys(FONT_LABEL) as FontKind[]).map(font),
            { label: 'Bold', icon: <Bold {...ICON} />, separator: true, toggled: !!v.bold, onSelect: () => set({ bold: !v.bold || undefined }) },
            { label: 'Italic', icon: <Italic {...ICON} />, toggled: !!v.italic, onSelect: () => set({ italic: !v.italic || undefined }) },
            slider('Size', <Ruler {...ICON} />, Math.round(v.size ?? TEXT_SIZE), 10, 160, 1, sec, (n) => ({ size: n }), (n) => `${n}`, true),
          ],
        },
        { label: 'Align', icon: <AlignLeft {...ICON} />, items: [align('left', 'Left', <AlignLeft {...ICON} />), align('center', 'Centre', <AlignCenter {...ICON} />), align('right', 'Right', <AlignRight {...ICON} />)] },
      ];
    }
    case 'stroke':
      return [
        ...colourRows('Colour', <Palette {...ICON} />, v.color, (c) => set({ color: c ?? undefined }), ctx, AUTO, sep),
        slider('Thickness', <PenLine {...ICON} />, Math.round(v.thickness ?? 4), 1, 40, 1, sec, (n) => ({ thickness: n }), (n) => `${n}`),
      ];
    case 'shape': {
      const kind = (shape: 'rect' | 'ellipse', label: string, icon: React.ReactNode): MenuItem => ({ label, icon, checked: (v.shape ?? 'rect') === shape, onSelect: () => set({ shape }) });
      return [
        { ...kind('rect', 'Rectangle', <Square {...ICON} />), separator: sep },
        kind('ellipse', 'Ellipse', <Circle {...ICON} />),
        ...colourRows('Fill', <PaintBucket {...ICON} />, v.fill ?? null, (c) => set({ fill: c ?? undefined }), ctx, FILLS, true),
        ...colourRows('Outline', <Palette {...ICON} />, v.color, (c) => set({ color: c ?? undefined }), ctx, AUTO),
        slider('Outline width', <PenLine {...ICON} />, Math.round(v.thickness ?? 3), 0, 40, 1, sec, (n) => ({ thickness: n }), (n) => (n === 0 ? 'none' : `${n}`)),
      ];
    }
    case 'frame':
      return colourRows('Frame colour', <PaintBucket {...ICON} />, v.fill ?? null, (c) => set({ fill: c ?? undefined }), ctx, FRAME_COLOURS, sep);
    case 'arrow': {
      const heads = (h: 'none' | 'end' | 'both', label: string): MenuItem => ({ label, checked: (v.heads ?? 'end') === h, onSelect: () => set({ heads: h }) });
      return [
        ...colourRows('Colour', <Palette {...ICON} />, v.color, (c) => set({ color: c ?? undefined }), ctx, AUTO, sep),
        slider('Width', <PenLine {...ICON} />, Math.round(v.thickness ?? 4), 1, 40, 1, sec, (n) => ({ thickness: n })),
        { label: 'Heads', icon: <ArrowRight {...ICON} />, items: [heads('none', 'None (a line)'), heads('end', 'At the end'), heads('both', 'At both ends')] },
      ];
    }
  }
}

/** The settings sections for the selected elements, one per kind present. */
export function selectionSections(selection: readonly BoardElement[], commit: (patches: Map<string, Patch>) => void, live: (patches: Map<string, Patch> | null) => void): Section[] {
  const out: Section[] = [];
  const kinds: [Section['kind'], (e: BoardElement) => boolean][] = [
    ['text', (e) => e.type === 'text'],
    ['stroke', (e) => e.type === 'path'],
    ['shape', (e) => e.type === 'shape'],
    ['arrow', (e) => e.type === 'arrow'],
    ['frame', (e) => e.type === 'frame'],
  ];
  for (const [kind, test] of kinds) {
    const els = selection.filter(test);
    if (!els.length) continue;
    // A text re-fits its box when a change alters its size.
    const patchOf = (e: BoardElement, patch: Patch) => (kind === 'text' ? fitText(e, patch) : patch);
    out.push({
      kind,
      values: els[0]!,
      apply: (patch) => commit(new Map(els.map((e) => [e.id, patchOf(e, patch)]))),
      live: (patch) => live(patch ? new Map(els.map((e) => [e.id, patchOf(e, patch)])) : null),
    });
  }
  return out;
}

/** The colours that stand out on the board: each item's main colour and every palette colour, the most common first. */
export function boardColours(doc: Pick<BoardDoc, 'elements'>, items: ReadonlyMap<number, BoardItem>, count = 8): string[] {
  const tally = new Map<string, number>();
  for (const e of doc.elements) {
    if (e.type === 'palette') for (const c of e.colors ?? []) tally.set(c.toLowerCase(), (tally.get(c.toLowerCase()) ?? 0) + 1);
    if (e.type !== 'item' || e.item === undefined) continue;
    const c = items.get(e.item)?.colors?.find((x) => x.primary)?.color ?? items.get(e.item)?.colors?.[0]?.color;
    if (c) tally.set(c.toLowerCase(), (tally.get(c.toLowerCase()) ?? 0) + 1);
  }
  return [...tally].sort((a, b) => b[1] - a[1]).slice(0, count).map(([c]) => c);
}

