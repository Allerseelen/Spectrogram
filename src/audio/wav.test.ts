import { describe, expect, it } from 'vitest';
import { encodeWav, isWav, parseWav, WavFormatError } from './wav';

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

/** Build a WAV file by hand: RIFF header, optional extra chunks, `fmt `, `data`. */
function wavBytes(options: {
  format: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  data: number[];
  extraChunkBeforeFmt?: boolean;
  extensibleSubFormat?: number;
}): ArrayBuffer {
  const { format, channels, sampleRate, bitsPerSample, data } = options;
  const bytesPerSample = bitsPerSample / 8;
  const extensible = format === 0xfffe;
  const fmtSize = extensible ? 40 : 16;
  const extra = options.extraChunkBeforeFmt ? 8 + 4 : 0;
  const dataLen = data.length * bytesPerSample;
  const buf = new ArrayBuffer(12 + extra + 8 + fmtSize + 8 + dataLen + (dataLen % 2));
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, buf.byteLength - 8, true); str(8, 'WAVE');
  let o = 12;
  if (options.extraChunkBeforeFmt) { str(o, 'LIST'); v.setUint32(o + 4, 4, true); str(o + 8, 'INFO'); o += 12; }
  str(o, 'fmt '); v.setUint32(o + 4, fmtSize, true);
  v.setUint16(o + 8, format, true);
  v.setUint16(o + 10, channels, true);
  v.setUint32(o + 12, sampleRate, true);
  v.setUint32(o + 16, sampleRate * channels * bytesPerSample, true);
  v.setUint16(o + 20, channels * bytesPerSample, true);
  v.setUint16(o + 22, bitsPerSample, true);
  if (extensible) {
    v.setUint16(o + 24, 22, true);
    v.setUint16(o + 26, bitsPerSample, true);
    v.setUint16(o + 32, options.extensibleSubFormat ?? 1, true); // first 2 bytes of the sub-format GUID
  }
  o += 8 + fmtSize;
  str(o, 'data'); v.setUint32(o + 4, dataLen, true); o += 8;
  for (const raw of data) {
    if (format === 3 || options.extensibleSubFormat === 3) {
      if (bitsPerSample === 32) v.setFloat32(o, raw, true); else v.setFloat64(o, raw, true);
    } else if (bitsPerSample === 8) v.setUint8(o, raw);
    else if (bitsPerSample === 16) v.setInt16(o, raw, true);
    else if (bitsPerSample === 24) { v.setUint8(o, raw & 0xff); v.setUint8(o + 1, (raw >> 8) & 0xff); v.setInt8(o + 2, raw >> 16); }
    else v.setInt32(o, raw, true);
    o += bytesPerSample;
  }
  return buf;
}

describe('parseWav', () => {
  it('reads 16-bit PCM mono at its native sample rate', () => {
    const wav = parseWav(wavBytes({ format: 1, channels: 1, sampleRate: 22050, bitsPerSample: 16, data: [0, 16384, -32768, 32767] }));
    expect(wav.sampleRate).toBe(22050);
    expect(wav.channels).toHaveLength(1);
    expect(Array.from(wav.channels[0])).toEqual([0, 0.5, -1, 32767 / 32768]);
  });

  it('splits interleaved stereo into channels and skips chunks before `fmt `', () => {
    const wav = parseWav(wavBytes({
      format: 1, channels: 2, sampleRate: 48000, bitsPerSample: 16,
      data: [16384, -16384, 8192, 0], extraChunkBeforeFmt: true,
    }));
    expect(wav.sampleRate).toBe(48000);
    expect(Array.from(wav.channels[0])).toEqual([0.5, 0.25]);
    expect(Array.from(wav.channels[1])).toEqual([-0.5, 0]);
  });

  it('reads 8-bit unsigned, 24-bit and 32-bit integer PCM', () => {
    const u8 = parseWav(wavBytes({ format: 1, channels: 1, sampleRate: 8000, bitsPerSample: 8, data: [128, 0, 192] }));
    expect(Array.from(u8.channels[0])).toEqual([0, -1, 0.5]);
    const i24 = parseWav(wavBytes({ format: 1, channels: 1, sampleRate: 44100, bitsPerSample: 24, data: [0x400000, -0x800000, -0x200000] }));
    expect(Array.from(i24.channels[0])).toEqual([0.5, -1, -0.25]);
    const i32 = parseWav(wavBytes({ format: 1, channels: 1, sampleRate: 44100, bitsPerSample: 32, data: [0x40000000, -0x80000000] }));
    expect(Array.from(i32.channels[0])).toEqual([0.5, -1]);
  });

  it('reads 32- and 64-bit float, also inside WAVE_FORMAT_EXTENSIBLE', () => {
    const f32 = parseWav(wavBytes({ format: 3, channels: 1, sampleRate: 44100, bitsPerSample: 32, data: [0.25, -0.75] }));
    expect(Array.from(f32.channels[0])).toEqual([0.25, -0.75]);
    const f64 = parseWav(wavBytes({ format: 3, channels: 1, sampleRate: 44100, bitsPerSample: 64, data: [0.125] }));
    expect(Array.from(f64.channels[0])).toEqual([0.125]);
    const ext = parseWav(wavBytes({ format: 0xfffe, extensibleSubFormat: 3, channels: 1, sampleRate: 96000, bitsPerSample: 32, data: [-0.5] }));
    expect(ext.sampleRate).toBe(96000);
    expect(Array.from(ext.channels[0])).toEqual([-0.5]);
    const extPcm = parseWav(wavBytes({ format: 0xfffe, extensibleSubFormat: 1, channels: 1, sampleRate: 48000, bitsPerSample: 16, data: [16384] }));
    expect(Array.from(extPcm.channels[0])).toEqual([0.5]);
  });

  it('rejects files that are not WAV, are truncated, or use a compressed encoding', () => {
    expect(() => parseWav(new TextEncoder().encode('ID3 not a wave file at all').buffer)).toThrow(WavFormatError);
    expect(() => parseWav(new ArrayBuffer(4))).toThrow(WavFormatError);
    const adpcm = wavBytes({ format: 1, channels: 1, sampleRate: 8000, bitsPerSample: 16, data: [1, 2] });
    new DataView(adpcm).setUint16(20, 2, true); // format 2 = MS ADPCM
    expect(() => parseWav(adpcm)).toThrow(WavFormatError);
    const noData = wavBytes({ format: 1, channels: 1, sampleRate: 8000, bitsPerSample: 16, data: [] }).slice(0, 36);
    expect(() => parseWav(noData)).toThrow(WavFormatError);
  });
});

describe('isWav', () => {
  it('recognises the RIFF/WAVE signature', () => {
    expect(isWav(wavBytes({ format: 1, channels: 1, sampleRate: 8000, bitsPerSample: 16, data: [0] }))).toBe(true);
    expect(isWav(new TextEncoder().encode('ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000').buffer)).toBe(false);
    expect(isWav(new ArrayBuffer(3))).toBe(false);
  });
});

describe('WAV export and import', () => {
  it('reads back an exported Recording at the same rate, within 16-bit precision', () => {
    const recording = { sampleRate: 16000, samples: new Float32Array([0, 0.5, -0.5, 0.999, -1]) };
    const back = parseWav(encodeWav(recording));
    expect(back.sampleRate).toBe(16000);
    expect(back.channels).toHaveLength(1);
    back.channels[0].forEach((s, i) => expect(s).toBeCloseTo(recording.samples[i], 4));
  });
});
