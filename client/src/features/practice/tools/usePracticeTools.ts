import { useRef, useState } from 'react';
import { useAccountPref } from '@/lib/accountPrefs';
import { applyTool, cleanSettings, DEFAULT_SETTINGS, TOOLS_OFF, toolForKey, type Guide, type ToolKey, type ToolSettings, type ToolState } from './imageTools';

/** Tools with settings, in the rail's order. */
export const PANEL_TOOLS = ['blur', 'silhouette', 'edges', 'light', 'grid'] as const;
export type PanelTool = (typeof PANEL_TOOLS)[number];
export const hasPanel = (t: ToolKey): t is PanelTool => (PANEL_TOOLS as readonly ToolKey[]).includes(t);

const isOn = (state: ToolState, t: ToolKey) => (t === 'silhouette' || t === 'edges' ? state.mode === t : t !== 'reset' && state[t]);

export interface PracticeTools {
  state: ToolState;
  settings: ToolSettings;
  change: (patch: Partial<ToolSettings>) => void;
  isOn: (tool: ToolKey) => boolean;
  /** Turn a tool on or off from its button; turning one with settings on shows them. */
  click: (tool: ToolKey) => void;
  /** Show a tool's settings (turning it on). */
  openPanel: (tool: PanelTool) => void;
  /** The tools with settings that are on, in the rail's order. */
  panels: PanelTool[];
  /** The one whose settings show under the tools: the last picked while it is on, else the first on. */
  panel: PanelTool | null;
  guides: Guide[];
  addGuide: (axis: Guide['axis']) => void;
  moveGuide: (id: number, at: number | null) => void;
  /** Handle a tool key; true when it was one. */
  onKey: (e: KeyboardEvent) => boolean;
}

/**
 * The session's image tools. Which are on and the guides last for the
 * session; the settings are remembered per browser.
 */
export function usePracticeTools(): PracticeTools {
  const [state, setState] = useState<ToolState>(TOOLS_OFF);
  const [stored, setStored] = useAccountPref<ToolSettings>('practice.tools', DEFAULT_SETTINGS);
  const settings = cleanSettings(stored);
  const [picked, setPicked] = useState<PanelTool | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const nextId = useRef(1);

  const toggle = (tool: ToolKey) => {
    const next = applyTool(state, tool);
    setState(next);
    return next;
  };

  const panels = PANEL_TOOLS.filter((t) => isOn(state, t));
  const panel = picked && panels.includes(picked) ? picked : (panels[0] ?? null);

  return {
    state,
    settings,
    change: (patch) => setStored((prev) => ({ ...cleanSettings(prev), ...patch })),
    isOn: (tool) => isOn(state, tool),
    click: (tool) => {
      const next = toggle(tool);
      if (hasPanel(tool) && isOn(next, tool)) setPicked(tool);
    },
    openPanel: (tool) => {
      if (!isOn(state, tool)) setState(applyTool(state, tool));
      setPicked(tool);
    },
    panels,
    panel,
    guides,
    addGuide: (axis) => {
      if (!state.grid) setState({ ...state, grid: true });
      setGuides((g) => [...g, { id: nextId.current++, axis, at: 0.5 }]);
    },
    moveGuide: (id, at) => setGuides((g) => (at === null ? g.filter((x) => x.id !== id) : g.map((x) => (x.id === id ? { ...x, at } : x)))),
    onKey: (e) => {
      const tool = toolForKey(e);
      if (!tool) return false;
      const next = toggle(tool);
      if (hasPanel(tool) && isOn(next, tool)) setPicked(tool);
      return true;
    },
  };
}
