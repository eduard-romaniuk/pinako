/**
 * The session's sounds, made with Web Audio so there are no files to load:
 * a soft tick on each of a pose's last seconds and a chime when it changes.
 */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  ctx ??= new AudioContext();
  // browsers start it suspended until the page has been clicked
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, length: number, volume: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

export function playTick() {
  tone(1200, 0, 0.06, 0.05);
}

export function playChime() {
  tone(660, 0, 0.5, 0.12);
  tone(990, 0.12, 0.6, 0.1);
}

/** Call from a click so later sounds are allowed to play. */
export function unlockAudio() {
  audio();
}
