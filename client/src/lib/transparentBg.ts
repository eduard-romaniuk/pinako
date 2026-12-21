import { useEffect } from "react";
import { usePrefTransparentBg } from "./prefs";

/** What shows behind the transparent parts of images. */
export type TransparentBg = "none" | "black" | "gray" | "white" | "grid";

export const TRANSPARENT_BG_OPTIONS: { value: TransparentBg; label: string }[] =
  [
    { value: "none", label: "None" },
    { value: "black", label: "Black" },
    { value: "gray", label: "Gray" },
    { value: "white", label: "White" },
    { value: "grid", label: "Grid" },
  ];

/**
 * Puts the choice on <html> as data-transparent-bg; tokens.css turns it
 * into --transparent-bg, which every thumbnail and the viewer paint behind
 * the image.
 */
export function useApplyTransparentBg() {
  const [bg] = usePrefTransparentBg();
  useEffect(() => {
    document.documentElement.dataset.transparentBg = bg;
  }, [bg]);
}
