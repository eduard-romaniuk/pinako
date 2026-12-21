/** CSS-style text for a "#rrggbb" colour, for the swatch menu's copy entries. */

export type ColorFormat = 'HEX' | 'RGB' | 'RGBA' | 'HSL' | 'HSV' | 'HWB' | 'CMYK';

export const COLOR_FORMATS: ColorFormat[] = ['HEX', 'RGB', 'RGBA', 'HSL', 'HSV', 'HWB', 'CMYK'];

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Hue in whole degrees, 0 to 359. */
function hue(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return Math.round(h * 60 + 360) % 360;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function formatColor(hex: string, format: ColorFormat): string {
  const lower = hex.toLowerCase();
  const [r8, g8, b8] = channels(lower);
  const [r, g, b] = [r8 / 255, g8 / 255, b8 / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const h = hue(r, g, b);
  switch (format) {
    case 'HEX':
      return lower;
    case 'RGB':
      return `rgb(${r8}, ${g8}, ${b8})`;
    case 'RGBA':
      return `rgba(${r8}, ${g8}, ${b8}, 1)`;
    case 'HSL': {
      const l = (max + min) / 2;
      const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
      return `hsl(${h}, ${pct(s)}, ${pct(l)})`;
    }
    case 'HSV':
      return `hsv(${h}, ${pct(max === 0 ? 0 : (max - min) / max)}, ${pct(max)})`;
    case 'HWB':
      return `hwb(${h} ${pct(min)} ${pct(1 - max)})`;
    case 'CMYK': {
      const k = 1 - max;
      const f = (v: number) => (k === 1 ? 0 : (1 - v - k) / (1 - k));
      return `cmyk(${pct(f(r))}, ${pct(f(g))}, ${pct(f(b))}, ${pct(k)})`;
    }
  }
}
