/**
 * Swatch file encoders for exporting an item's colour palette to painting
 * apps. Colours are "#rrggbb" strings; each swatch is named by its hex code.
 */

export type PaletteFormat = 'gpl' | 'ase' | 'aco' | 'txt';

export const PALETTE_FORMATS: { format: PaletteFormat; label: string }[] = [
  { format: 'gpl', label: 'GIMP / Krita (.gpl)' },
  { format: 'ase', label: 'Adobe swatches (.ase)' },
  { format: 'aco', label: 'Photoshop swatches (.aco)' },
  { format: 'txt', label: 'Text (.txt)' },
];

const MIME: Record<PaletteFormat, string> = {
  gpl: 'text/plain',
  ase: 'application/octet-stream',
  aco: 'application/octet-stream',
  txt: 'text/plain',
};

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Lower-case "#rrggbb", one per line. */
export function toText(colors: string[]): string {
  return colors.map((c) => c.toLowerCase()).join('\n') + '\n';
}

/** GIMP palette, also read by Krita and Inkscape. */
export function toGpl(name: string, colors: string[]): string {
  const rows = colors.map((c) => {
    const [r, g, b] = rgb(c);
    return `${String(r).padStart(3)} ${String(g).padStart(3)} ${String(b).padStart(3)}\t${c.toLowerCase()}`;
  });
  return ['GIMP Palette', `Name: ${name}`, 'Columns: 0', '#', ...rows].join('\n') + '\n';
}

/** Big-endian byte writer. */
class Writer {
  private bytes: number[] = [];
  u16(v: number) {
    this.bytes.push((v >> 8) & 255, v & 255);
  }
  u32(v: number) {
    this.u16((v >>> 16) & 0xffff);
    this.u16(v & 0xffff);
  }
  f32(v: number) {
    const view = new DataView(new ArrayBuffer(4));
    view.setFloat32(0, v);
    for (let i = 0; i < 4; i++) this.bytes.push(view.getUint8(i));
  }
  ascii(s: string) {
    for (const ch of s) this.bytes.push(ch.charCodeAt(0));
  }
  /** UTF-16 code units followed by a 0 terminator. */
  utf16z(s: string) {
    for (let i = 0; i < s.length; i++) this.u16(s.charCodeAt(i));
    this.u16(0);
  }
  done() {
    return Uint8Array.from(this.bytes);
  }
}

/** Adobe Swatch Exchange 1.0: one global RGB colour entry per swatch. */
export function toAse(colors: string[]): Uint8Array {
  const w = new Writer();
  w.ascii('ASEF');
  w.u16(1);
  w.u16(0);
  w.u32(colors.length);
  for (const c of colors) {
    const name = c.toLowerCase();
    const nameUnits = name.length + 1;
    w.u16(0x0001); // colour entry
    w.u32(2 + nameUnits * 2 + 4 + 12 + 2);
    w.u16(nameUnits);
    w.utf16z(name);
    w.ascii('RGB ');
    for (const v of rgb(c)) w.f32(v / 255);
    w.u16(0); // global
  }
  return w.done();
}

/** Photoshop colour swatches: a version 1 section, then version 2 with names. */
export function toAco(colors: string[]): Uint8Array {
  const w = new Writer();
  const colour = (c: string) => {
    w.u16(0); // RGB colour space
    for (const v of rgb(c)) w.u16(v * 257);
    w.u16(0);
  };
  w.u16(1);
  w.u16(colors.length);
  colors.forEach(colour);
  w.u16(2);
  w.u16(colors.length);
  for (const c of colors) {
    colour(c);
    const name = c.toLowerCase();
    w.u32(name.length + 1);
    w.utf16z(name);
  }
  return w.done();
}

export function paletteBlob(format: PaletteFormat, name: string, colors: string[]): Blob {
  const body = format === 'gpl' ? toGpl(name, colors) : format === 'ase' ? toAse(colors) : format === 'aco' ? toAco(colors) : toText(colors);
  return new Blob([body as BlobPart], { type: MIME[format] });
}

/** Starts a browser download of `blob` as `filename`. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
