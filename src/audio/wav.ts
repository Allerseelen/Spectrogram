/** WAV (RIFF/WAVE) files: encode for Export Track, parse for Import (SPEC §8). DOM-free. */
import type { Recording } from './recorder';

const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;

/**
 * Encode a Recording as a 16-bit PCM mono WAV file (Export Track, SPEC §8),
 * at the Recording's own sample rate.
 */
export function encodeWav(recording: Recording): ArrayBuffer {
  const { samples, sampleRate } = recording;
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const v = new DataView(buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) v.setUint8(offset + i, text.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  v.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * BYTES_PER_SAMPLE, true); // byte rate
  v.setUint16(32, BYTES_PER_SAMPLE, true); // block align
  v.setUint16(34, 8 * BYTES_PER_SAMPLE, true); // bits per sample
  ascii(36, 'data');
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(HEADER_BYTES + BYTES_PER_SAMPLE * i, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return buffer;
}

/** Decoded audio before down-mixing: one Float32Array per channel, samples in [-1, 1]. */
export interface DecodedAudio {
  readonly sampleRate: number;
  readonly channels: readonly Float32Array[];
}

/** Thrown when bytes are not a WAV file this parser can read. */
export class WavFormatError extends Error {
  override name = 'WavFormatError';
}

const FORMAT_PCM = 1;
const FORMAT_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;

/** Whether the bytes start with the RIFF/WAVE signature. */
export function isWav(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 12) return false;
  const view = new DataView(bytes);
  return fourCC(view, 0) === 'RIFF' && fourCC(view, 8) === 'WAVE';
}

interface WavFormat {
  readonly encoding: 'int' | 'float';
  readonly channels: number;
  readonly sampleRate: number;
  readonly bitsPerSample: number;
}

/**
 * Parse a WAV file at its native sample rate (unlike the browser decoder,
 * which resamples). Reads integer PCM (8, 16, 24, 32 bit) and float (32,
 * 64 bit), plain or WAVE_FORMAT_EXTENSIBLE, walking the RIFF chunks rather
 * than assuming a 44-byte header. Throws WavFormatError otherwise.
 */
export function parseWav(bytes: ArrayBuffer): DecodedAudio {
  if (!isWav(bytes)) throw new WavFormatError('Not a WAV file');
  const view = new DataView(bytes);
  let offset = 12;
  let format: WavFormat | null = null;
  while (offset + 8 <= view.byteLength) {
    const id = fourCC(view, offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = readFormat(view, body, size);
    } else if (id === 'data') {
      if (!format) throw new WavFormatError('WAV data chunk comes before its format chunk');
      // A truncated file still yields the whole frames that are present.
      const available = Math.min(size, view.byteLength - body);
      return { sampleRate: format.sampleRate, channels: readSamples(view, body, available, format) };
    }
    offset = body + size + (size % 2);
  }
  throw new WavFormatError('No audio data found in the WAV file');
}

function readFormat(view: DataView, body: number, size: number): WavFormat {
  if (size < 16 || body + 16 > view.byteLength) throw new WavFormatError('Damaged WAV format chunk');
  let tag = view.getUint16(body, true);
  const channels = view.getUint16(body + 2, true);
  const sampleRate = view.getUint32(body + 4, true);
  const bitsPerSample = view.getUint16(body + 14, true);
  if (tag === FORMAT_EXTENSIBLE) {
    if (size < 40 || body + 26 > view.byteLength) throw new WavFormatError('Damaged WAV format chunk');
    tag = view.getUint16(body + 24, true); // first two bytes of the sub-format GUID
  }
  const supported =
    (tag === FORMAT_PCM && [8, 16, 24, 32].includes(bitsPerSample)) ||
    (tag === FORMAT_FLOAT && [32, 64].includes(bitsPerSample));
  if (!supported) throw new WavFormatError(`Unsupported WAV encoding (format ${tag}, ${bitsPerSample} bit)`);
  if (channels < 1 || sampleRate < 1) throw new WavFormatError('Damaged WAV format chunk');
  return { encoding: tag === FORMAT_FLOAT ? 'float' : 'int', channels, sampleRate, bitsPerSample };
}

function readSamples(view: DataView, start: number, length: number, format: WavFormat): Float32Array[] {
  const bytesPerSample = format.bitsPerSample / 8;
  const frameBytes = bytesPerSample * format.channels;
  const frameCount = Math.floor(length / frameBytes);
  const read = sampleReader(view, format);
  const channels = Array.from({ length: format.channels }, () => new Float32Array(frameCount));
  for (let i = 0; i < frameCount; i++) {
    for (let c = 0; c < format.channels; c++) channels[c][i] = read(start + i * frameBytes + c * bytesPerSample);
  }
  return channels;
}

function sampleReader(view: DataView, { encoding, bitsPerSample }: WavFormat): (offset: number) => number {
  if (encoding === 'float') {
    return bitsPerSample === 32 ? (o) => view.getFloat32(o, true) : (o) => view.getFloat64(o, true);
  }
  switch (bitsPerSample) {
    case 8: return (o) => (view.getUint8(o) - 128) / 128;
    case 16: return (o) => view.getInt16(o, true) / 0x8000;
    case 24: return (o) => ((view.getInt8(o + 2) << 16) | view.getUint16(o, true)) / 0x800000;
    default: return (o) => view.getInt32(o, true) / 0x80000000;
  }
}

function fourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3),
  );
}
