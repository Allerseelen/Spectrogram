/**
 * Turning a WAV or MP3 file into a Recording for a new Track (SPEC §8).
 * DOM-free: the browser decoder is passed in.
 */
import type { Recording } from './recorder';
import { isWav, parseWav, type DecodedAudio } from './wavFile';

export interface ImportedAudio {
  /** Default Track name: the file name without its extension. */
  readonly name: string;
  readonly recording: Recording;
  /** The file's length in seconds if it was longer than LONGEST_IMPORT_S and got cut, else null. */
  readonly truncatedFromS: number | null;
}

/** The longest Time Span (GLOSSARY): an imported file is cut to this length. */
export const LONGEST_IMPORT_S = 60;

/** Decodes compressed audio (MP3), e.g. with the browser's decodeAudioData. */
export type DecodeAudio = (bytes: ArrayBuffer) => Promise<DecodedAudio>;

/** A file could not be imported. The message is plain and ready to show. */
export class ImportError extends Error {
  override name = 'ImportError';
}

/**
 * Read a WAV or MP3 file as a mono Recording (channels averaged). WAV is
 * parsed here so it keeps its native sample rate; MP3 goes through `decode`.
 * The format is recognised from the file's content, not its extension.
 * Audio beyond LONGEST_IMPORT_S is dropped.
 * Throws ImportError for anything else, or for a file that cannot be read.
 */
export async function importAudioFile(fileName: string, bytes: ArrayBuffer, decode: DecodeAudio): Promise<ImportedAudio> {
  const fail = (reason: string) => new ImportError(`Could not import "${fileName}": ${reason}`);
  const wav = isWav(bytes);
  if (!wav && !isMp3(bytes)) throw fail('only WAV and MP3 files can be imported.');

  let audio: DecodedAudio;
  try {
    audio = wav ? parseWav(bytes) : await decode(bytes);
  } catch {
    throw fail('the file is damaged or in an encoding this tool cannot read.');
  }
  const samples = downmix(audio.channels);
  if (samples.length === 0) throw fail('the file contains no audio.');
  const maxLength = Math.round(LONGEST_IMPORT_S * audio.sampleRate);
  const truncated = samples.length > maxLength;
  return {
    name: fileName.replace(/\.[^.]*$/, ''),
    recording: { sampleRate: audio.sampleRate, samples: truncated ? samples.slice(0, maxLength) : samples },
    truncatedFromS: truncated ? samples.length / audio.sampleRate : null,
  };
}

/** An MP3 starts with an ID3v2 tag or directly with an MPEG audio frame header (11-bit sync). */
function isMp3(bytes: ArrayBuffer): boolean {
  const b = new Uint8Array(bytes, 0, Math.min(3, bytes.byteLength));
  if (b.length < 3) return false;
  const id3 = b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33;
  const frameSync = b[0] === 0xff && (b[1] & 0xe0) === 0xe0;
  return id3 || frameSync;
}

/** Average all channels into one. */
function downmix(channels: readonly Float32Array[]): Float32Array {
  if (channels.length <= 1) return channels[0] ?? new Float32Array(0);
  const mono = new Float32Array(channels[0].length);
  for (const channel of channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i];
  for (let i = 0; i < mono.length; i++) mono[i] /= channels.length;
  return mono;
}
