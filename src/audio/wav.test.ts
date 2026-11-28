import { describe, expect, it } from 'vitest';
import { encodeWav } from './wav';

function ascii(view: DataView, offset: number, length: number): string {
  return String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(offset + i)));
}

describe('encodeWav (Export Track)', () => {
  it("writes a 44-byte RIFF header for 16-bit mono PCM at the Recording's sample rate", () => {
    const bytes = encodeWav({ sampleRate: 48000, samples: new Float32Array(3) });
    const v = new DataView(bytes);
    expect(bytes.byteLength).toBe(44 + 3 * 2);
    expect(ascii(v, 0, 4)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + 6); // file size minus 8
    expect(ascii(v, 8, 4)).toBe('WAVE');
    expect(ascii(v, 12, 4)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16); // fmt chunk size
    expect(v.getUint16(20, true)).toBe(1); // PCM
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(48000); // sample rate
    expect(v.getUint32(28, true)).toBe(96000); // byte rate
    expect(v.getUint16(32, true)).toBe(2); // block align
    expect(v.getUint16(34, true)).toBe(16); // bits per sample
    expect(ascii(v, 36, 4)).toBe('data');
    expect(v.getUint32(40, true)).toBe(6); // data size
  });

  it('stores samples as little-endian 16-bit integers, clipping anything beyond full scale', () => {
    const samples = new Float32Array([0, 1, -1, 0.5, -0.5, 1.5, -2]);
    const v = new DataView(encodeWav({ sampleRate: 44100, samples }));
    const stored = Array.from(samples, (_, i) => v.getInt16(44 + 2 * i, true));
    expect(stored).toEqual([0, 32767, -32768, 16384, -16384, 32767, -32768]);
  });
});
