import type { DecodedAudio } from './wavFile';

/**
 * Rate MP3s are decoded at. decodeAudioData always resamples to its
 * context's rate; 44.1 kHz is the usual MP3 rate, so most files pass unchanged.
 */
const DECODE_RATE = 44100;

/** Decode compressed audio (MP3) with the browser's decoder. Rejects if it cannot. */
export async function decodeWithBrowser(bytes: ArrayBuffer): Promise<DecodedAudio> {
  // An OfflineAudioContext decodes without opening an audio output device.
  const buffer = await new OfflineAudioContext(1, 1, DECODE_RATE).decodeAudioData(bytes);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  return { sampleRate: buffer.sampleRate, channels };
}
