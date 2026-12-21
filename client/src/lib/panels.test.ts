import { describe, expect, it } from "vitest";
import {
  panelsHidden,
  setPanelsHidden,
  togglesPanels,
  togglePanels,
} from "./panels";

const key = (
  k: string,
  mods: { shiftKey?: boolean; ctrlKey?: boolean } = {},
) => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
});

describe("panels", () => {
  it("toggles", () => {
    setPanelsHidden(false);
    togglePanels();
    expect(panelsHidden()).toBe(true);
    togglePanels();
    expect(panelsHidden()).toBe(false);
  });
  it("takes plain Tab only outside fields and dialogs", () => {
    expect(togglesPanels(key("Tab"), false, false)).toBe(true);
    expect(togglesPanels(key("Tab", { shiftKey: true }), false, false)).toBe(
      false,
    );
    expect(togglesPanels(key("Tab", { ctrlKey: true }), false, false)).toBe(
      false,
    );
    expect(togglesPanels(key("Tab"), true, false)).toBe(false);
    expect(togglesPanels(key("Tab"), false, true)).toBe(false);
    expect(togglesPanels(key("a"), false, false)).toBe(false);
  });
});
