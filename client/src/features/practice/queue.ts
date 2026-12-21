/** Which image each pose shows. */

export type Rng = () => number;

function shuffle<T>(list: T[], rng: Rng): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * `count` images from `images`. In random order every image is used once
 * before any repeats, and a new round never starts with the image the last
 * one ended on. In order, the images repeat from the start.
 */
export function arrange<T>(images: T[], count: number, random: boolean, rng: Rng = Math.random): T[] {
  if (!images.length || count <= 0) return [];
  if (!random) return Array.from({ length: count }, (_, i) => images[i % images.length]!);
  const out: T[] = [];
  while (out.length < count) {
    const round = shuffle(images, rng);
    if (out.length && round.length > 1 && round[0] === out[out.length - 1]) {
      const j = 1 + Math.floor(rng() * (round.length - 1));
      [round[0], round[j]] = [round[j]!, round[0]!];
    }
    out.push(...round.slice(0, count - out.length));
  }
  return out;
}

/** Which poses Auto-flip mirrors: each one at random, half the time. */
export const randomFlips = (count: number, on: boolean, rng: Rng = Math.random): boolean[] => Array.from({ length: count }, () => on && rng() < 0.5);
