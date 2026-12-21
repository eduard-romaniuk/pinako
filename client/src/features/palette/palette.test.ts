import { describe, expect, it } from 'vitest';
import { toAco, toAse, toGpl, toText } from './palette';

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

describe('palette encoders', () => {
  it('writes hex codes one per line', () => {
    expect(toText(['#FF0000', '#00ff80'])).toBe('#ff0000\n#00ff80\n');
  });

  it('writes a GIMP palette', () => {
    expect(toGpl('a_1_palette', ['#ff0000', '#0a141e'])).toBe(
      'GIMP Palette\nName: a_1_palette\nColumns: 0\n#\n255   0   0\t#ff0000\n 10  20  30\t#0a141e\n',
    );
  });

  it('writes an Adobe Swatch Exchange file', () => {
    const b = toAse(['#ff0000']);
    // header: ASEF, v1.0, one block
    expect(hex(b.slice(0, 12))).toBe('41534546' + '00010000' + '00000001');
    // colour entry, block length 2 + 8*2 + 4 + 12 + 2 = 36
    expect(hex(b.slice(12, 18))).toBe('0001' + '00000024');
    // name length 8 units ("#ff0000" + terminator), UTF-16BE
    expect(hex(b.slice(18, 20))).toBe('0008');
    expect(hex(b.slice(20, 36))).toBe('0023006600660030003000300030' + '0000');
    expect(hex(b.slice(36, 40))).toBe('52474220'); // "RGB "
    expect(hex(b.slice(40, 52))).toBe('3f800000' + '00000000' + '00000000');
    expect(hex(b.slice(52))).toBe('0000'); // global
    expect(b.length).toBe(54);
  });

  it('writes Photoshop swatches with v1 and v2 sections', () => {
    const b = toAco(['#ff0080']);
    const colour = '0000' + 'ffff' + '0000' + '8080' + '0000';
    const name = '00000008' + '0023006600660030003000380030' + '0000';
    expect(hex(b)).toBe('0001' + '0001' + colour + '0002' + '0001' + colour + name);
  });
});
