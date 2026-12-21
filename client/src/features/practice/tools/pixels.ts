/**
 * Silhouette and Edges, on raw pixels. Pure, so they can be tested without a
 * canvas: the screen reads the image's pixels once, turns them into
 * brightness, and redraws from that whenever a slider moves.
 */

/** Silhouette and Edges work on a copy at most this big on its long side. */
export const MAX_SIDE = 2048;

/** The size to draw an image at so its long side is at most `max`. */
export function fitWithin(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Brightness 0–255 of each pixel of RGBA data. Transparent pixels count as
 * white, so a cut-out figure reads as a shape on paper.
 */
export function luminance(rgba: Uint8ClampedArray): Float32Array {
  const n = rgba.length / 4;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3]! / 255;
    const y = 0.2126 * rgba[i * 4]! + 0.7152 * rgba[i * 4 + 1]! + 0.0722 * rgba[i * 4 + 2]!;
    out[i] = y * a + 255 * (1 - a);
  }
  return out;
}

const DARK = 20;
const LIGHT = 240;

function put(out: Uint8ClampedArray, i: number, v: number) {
  out[i * 4] = v;
  out[i * 4 + 1] = v;
  out[i * 4 + 2] = v;
  out[i * 4 + 3] = 255;
}

/**
 * Flat shapes: pixels darker than the threshold (0–100 %) turn dark, the rest
 * light; `invert` swaps them. Writes RGBA into `out`.
 */
export function silhouette(lum: Float32Array, threshold: number, invert: boolean, out: Uint8ClampedArray) {
  const cut = (threshold / 100) * 255;
  for (let i = 0; i < lum.length; i++) {
    const dark = lum[i]! < cut !== invert;
    put(out, i, dark ? DARK : LIGHT);
  }
}

/**
 * How strongly brightness changes at each pixel (Sobel), after a light blur
 * so film grain and JPEG noise don't turn into lines. Edges of the image
 * count as flat.
 */
export function edgeStrength(lum: Float32Array, width: number, height: number): Float32Array {
  // 3 × 3 box blur
  const soft = new Float32Array(lum.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= width) continue;
          sum += lum[yy * width + xx]!;
          count++;
        }
      }
      soft[y * width + x] = sum / count;
    }
  }
  const out = new Float32Array(lum.length);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const a = soft[i - width - 1]!;
      const b = soft[i - width]!;
      const c = soft[i - width + 1]!;
      const d = soft[i - 1]!;
      const f = soft[i + 1]!;
      const g = soft[i + width - 1]!;
      const h = soft[i + width]!;
      const k = soft[i + width + 1]!;
      const gx = c + 2 * f + k - a - 2 * d - g;
      const gy = g + 2 * h + k - a - 2 * b - c;
      out[i] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return out;
}

/**
 * A line drawing: dark lines on white where the image has edges, stronger
 * as `intensity` (0–100 %) goes up; `invert` gives light lines on dark.
 * Writes RGBA into `out`.
 */
export function edges(strength: Float32Array, intensity: number, invert: boolean, out: Uint8ClampedArray) {
  // 0 % shows only the sharpest edges, 100 % even faint ones; below the
  // floor (smooth shading, banding in gradients) stays paper
  const k = intensity / 100;
  const gain = (0.5 + k * 5.5) / 255;
  const floor = 6 + 30 * (1 - k);
  for (let i = 0; i < strength.length; i++) {
    const line = Math.min(1, Math.max(0, strength[i]! - floor) * gain);
    put(out, i, Math.round(invert ? DARK + line * (LIGHT - DARK) : LIGHT - line * (LIGHT - DARK)));
  }
}
