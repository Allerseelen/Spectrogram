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
