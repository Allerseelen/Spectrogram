import { describe, expect, it } from 'vitest';
import { ImportError, importAudioFile } from './importAudio';
import type { DecodedAudio } from './wav';

/** A minimal 16-bit PCM WAV with interleaved `frames` (one array per frame). */
function pcm16Wav(sampleRate: number, frames: number[][]): ArrayBuffer {
  const channels = frames[0]?.length ?? 1;
  const dataLen = frames.length * channels * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * channels * 2, true);
  v.setUint16(32, channels * 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, dataLen, true);
  frames.flat().forEach((s, i) => v.setInt16(44 + 2 * i, s, true));
  return buf;
}

const neverDecode = (): Promise<DecodedAudio> => { throw new Error('decoder should not be used'); };

describe('importAudioFile', () => {
  it('names the Track after the WAV file and mixes it to mono at its native sample rate', async () => {
    const bytes = pcm16Wav(22050, [[16384, -16384], [16384, 0]]);
    const imported = await importAudioFile('vowel a.wav', bytes, neverDecode);
    expect(imported.name).toBe('vowel a');
    expect(imported.recording.sampleRate).toBe(22050);
    expect(Array.from(imported.recording.samples)).toEqual([0, 0.25]);
  });

  it('decodes an MP3 (ID3-tagged or bare MPEG frames) with the browser decoder', async () => {
    const decoded: DecodedAudio = { sampleRate: 44100, channels: [new Float32Array([0.5, -0.5]), new Float32Array([0.5, 0.5])] };
    const seen: number[] = [];
    const decode = async (bytes: ArrayBuffer) => { seen.push(bytes.byteLength); return decoded; };

    const tagged = await importAudioFile('stimulus.v2.mp3', mp3Bytes('ID3'), decode);
    expect(tagged.name).toBe('stimulus.v2');
    expect(tagged.recording.sampleRate).toBe(44100);
    expect(Array.from(tagged.recording.samples)).toEqual([0.5, 0]);

    const bare = await importAudioFile('BA.MP3', mp3Bytes('frame'), decode);
    expect(bare.name).toBe('BA');
    expect(seen).toHaveLength(2);
  });

  it('keeps files up to the 5-minute limit whole, whatever the Time Span', async () => {
    const minute: DecodedAudio = { sampleRate: 100, channels: [new Float32Array(100 * 75).fill(0.1)] };
    const imported = await importAudioFile('story.mp3', mp3Bytes('ID3'), async () => minute);
    expect(imported.recording.samples.length).toBe(100 * 75);
    expect(imported.truncatedFromS).toBeNull();
  });

  it('keeps at most 5 minutes (the recording limit) and reports the original length', async () => {
    const long: DecodedAudio = { sampleRate: 100, channels: [new Float32Array(100 * 320).fill(0.1)] };
    const imported = await importAudioFile('lecture.mp3', mp3Bytes('ID3'), async () => long);
    expect(imported.recording.samples.length).toBe(100 * 300);
    expect(imported.truncatedFromS).toBe(320);

    const short = await importAudioFile('a.wav', pcm16Wav(8000, [[1]]), neverDecode);
    expect(short.truncatedFromS).toBeNull();
  });

  it('rejects files that are neither WAV nor MP3 with a plain message, without decoding them', async () => {
    const ogg = new TextEncoder().encode('OggS\u0000\u0002 some vorbis audio').buffer;
    await expect(importAudioFile('vowel.ogg', ogg, neverDecode)).rejects.toThrow(
      new ImportError('Could not import "vowel.ogg": only WAV and MP3 files can be imported.'),
    );
  });

  it('reports damaged, undecodable and empty files with a plain message', async () => {
    const damagedWav = pcm16Wav(8000, [[1], [2]]);
    new DataView(damagedWav).setUint16(20, 2, true); // MS ADPCM: a compressed WAV encoding
    const unreadable = 'Could not import "x": the file is damaged or in an encoding this tool cannot read.';
    await expect(importAudioFile('x', damagedWav, neverDecode)).rejects.toThrow(new ImportError(unreadable));

    const failing = async (): Promise<DecodedAudio> => { throw new DOMException('Unable to decode audio data', 'EncodingError'); };
    await expect(importAudioFile('x', mp3Bytes('ID3'), failing)).rejects.toThrow(new ImportError(unreadable));

    const empty = pcm16Wav(8000, []);
    await expect(importAudioFile('x', empty, neverDecode)).rejects.toThrow(
      new ImportError('Could not import "x": the file contains no audio.'),
    );
  });
});

/** The first bytes of an MP3: an ID3v2 tag, or straight into an MPEG-1 Layer III frame header. */
function mp3Bytes(start: 'ID3' | 'frame'): ArrayBuffer {
  const head = start === 'ID3' ? [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0] : [0xff, 0xfb, 0x90, 0x64];
  return new Uint8Array([...head, ...new Array(32).fill(0)]).buffer;
}
