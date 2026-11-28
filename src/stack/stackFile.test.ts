import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import { GRAYSCALE } from '../render/colormap';
import { DEFAULT_STACK_SETTINGS, type StackSettings } from './stackSettings';
import { Stack } from './stack';
import {
  STACK_FILE_VERSION, StackFileError, encodeStackFile, parseStackFile, stackSnapshot, type StackSnapshot,
} from './stackFile';

function recording(sampleRate: number, values: number[]): Recording {
  return { sampleRate, samples: Float32Array.from(values) };
}

describe('Stack file: round trip', () => {
  it('restores Track names, order, Recordings and Stack settings', () => {
    const settings: StackSettings = {
      ...DEFAULT_STACK_SETTINGS,
      timeSpanS: 2.345,
      recordingLimitS: 15,
      analysis: { mode: 'custom', windowLengthMs: 12.5 },
      frequencyAxis: { scale: 'bark', minHz: 50, maxHz: 5000 },
      showF0Contour: true,
    };
    const snapshot: StackSnapshot = {
      settings,
      tracks: [
        { name: 'vowel a', recording: recording(48000, [0, 0.5, -0.25, 1 / 3]) },
        { name: 'vowel i', recording: recording(44100, [-1, 1]) },
      ],
      selectedIndex: 1,
    };

    const loaded = parseStackFile(encodeStackFile(snapshot));

    expect(loaded.settings).toEqual(settings);
    expect(loaded.tracks.map((t) => t.name)).toEqual(['vowel a', 'vowel i']);
    expect(loaded.tracks[0].recording.sampleRate).toBe(48000);
    expect(Array.from(loaded.tracks[0].recording.samples)).toEqual(Array.from(Float32Array.from([0, 0.5, -0.25, 1 / 3])));
    expect(loaded.tracks[1].recording.sampleRate).toBe(44100);
    expect(Array.from(loaded.tracks[1].recording.samples)).toEqual([-1, 1]);
    expect(loaded.selectedIndex).toBe(1);
  });

  it('restores the colormap as the same table the app compares by identity', () => {
    const loaded = parseStackFile(encodeStackFile({
      settings: { ...DEFAULT_STACK_SETTINGS, colormap: GRAYSCALE }, tracks: [], selectedIndex: null,
    }));
    expect(loaded.settings.colormap).toBe(GRAYSCALE);
    expect(loaded.tracks).toEqual([]);
  });
});

describe('Stack file: Derived Tracks', () => {
  it('keeps each Derived Track linked to the same original Recording object', () => {
    const original = recording(16000, [0.1, 0.2, 0.3]);
    const hiddenOriginal = recording(16000, [0.4]); // its Track was deleted; only a Derived Track holds it
    const snapshot: StackSnapshot = {
      settings: DEFAULT_STACK_SETTINGS,
      tracks: [
        { name: 'vowel a', recording: original },
        {
          name: 'vowel a (F0 +400¢, ×1.15)',
          recording: recording(16000, [0.5, 0.6, 0.7]),
          derivation: { original, originalName: 'vowel a', params: { f0ShiftCents: 400, formantScale: 1.15 } as ModulationParams },
        },
        {
          name: 'my low one',
          recording: recording(16000, [0.8, 0.9, 1]),
          derivation: { original, originalName: 'vowel a', params: { f0ShiftCents: -1200 } },
        },
        {
          name: 'gone (F0 0¢, ×1.00)',
          recording: recording(16000, [-0.4]),
          derivation: { original: hiddenOriginal, originalName: 'gone', params: { f0ShiftCents: 0 } },
        },
      ],
      selectedIndex: null,
    };

    const loaded = parseStackFile(encodeStackFile(snapshot));

    const [source, up, down, orphan] = loaded.tracks;
    expect(up.derivation?.original).toBe(source.recording);
    expect(down.derivation?.original).toBe(source.recording);
    expect(up.derivation?.originalName).toBe('vowel a');
    expect(up.derivation?.params).toEqual({ f0ShiftCents: 400, formantScale: 1.15 });
    expect(down.derivation?.params.f0ShiftCents).toBe(-1200);
    expect(down.name).toBe('my low one');
    expect(source.derivation).toBeUndefined();
    expect(Array.from(orphan.derivation!.original.samples)).toEqual(Array.from(Float32Array.from([0.4])));
    expect(orphan.derivation!.original).not.toBe(source.recording);
    expect(loaded.selectedIndex).toBeNull();
  });
});

describe('Stack file: what Save takes from the Stack', () => {
  it('takes the Tracks in order with the Selected Track, and a loaded file rebuilds the same Stack', () => {
    const stack = new Stack();
    stack.addTrack('vowel a', recording(16000, [0.1, 0.2]));
    const source = stack.addTrack('vowel i', recording(16000, [0.3]));
    stack.addDerivedTrack(source.id, recording(16000, [0.4]), {
      original: source.recording!, originalName: 'vowel i', params: { f0ShiftCents: 700 },
    });
    stack.remove(source.id); // the original now lives only in the Derived Track
    stack.select(stack.tracks[0].id);
    const settings = { ...DEFAULT_STACK_SETTINGS, timeSpanS: 15 };

    const loaded = new Stack();
    const file = parseStackFile(encodeStackFile(stackSnapshot(stack, settings)));
    loaded.restore(file.tracks, file.selectedIndex);

    expect(file.settings).toEqual(settings);
    expect(loaded.tracks.map((t) => t.name)).toEqual(['vowel a', 'vowel i (F0 +700¢, ×1.00)']);
    expect(loaded.selectedTrack?.name).toBe('vowel a');
    expect(Array.from(loaded.tracks[1].derivation!.original.samples)).toEqual(Array.from(Float32Array.from([0.3])));
  });

  it('leaves out a Track still being recorded (it has no Recording yet)', () => {
    const stack = new Stack();
    stack.addTrack('vowel a', recording(16000, [0.1]));
    stack.startRecordingNewTrack(); // selected and empty

    const snapshot = stackSnapshot(stack, DEFAULT_STACK_SETTINGS);

    expect(snapshot.tracks.map((t) => t.name)).toEqual(['vowel a']);
    expect(snapshot.selectedIndex).toBeNull();
  });
});

function validFile(): ArrayBuffer {
  return encodeStackFile({
    settings: DEFAULT_STACK_SETTINGS,
    tracks: [{ name: 'vowel a', recording: recording(16000, [0.1, 0.2, 0.3]) }],
    selectedIndex: 0,
  });
}

/** A file with a valid preamble around `header` (any JSON text) and `sampleBytes` zero bytes after it. */
function fileWithHeader(header: string, sampleBytes = 0): ArrayBuffer {
  const json = new TextEncoder().encode(header);
  const bytes = new Uint8Array(16 + json.length + sampleBytes);
  bytes.set(new TextEncoder().encode('SPECSTAK'));
  new DataView(bytes.buffer).setUint32(8, STACK_FILE_VERSION, true);
  new DataView(bytes.buffer).setUint32(12, json.length, true);
  bytes.set(json, 16);
  return bytes.buffer;
}

function headerOf(file: ArrayBuffer): Record<string, unknown> {
  const length = new DataView(file).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(file, 16, length)));
}

function errorFrom(file: ArrayBuffer): Error {
  try {
    parseStackFile(file);
  } catch (err) {
    return err as Error;
  }
  throw new Error('parseStackFile accepted the file');
}

describe('Stack file: files that cannot be loaded', () => {
  it('says plainly when the file is not a Stack file at all', () => {
    const wav = new TextEncoder().encode('RIFF\0\0\0\0WAVEfmt ').buffer as ArrayBuffer;
    for (const file of [new ArrayBuffer(0), wav, new Uint8Array(64).fill(7).buffer]) {
      const err = errorFrom(file);
      expect(err).toBeInstanceOf(StackFileError);
      expect(err.message).toBe('This is not a Stack file.');
    }
  });

  it('says when the file was saved by a newer version of the tool', () => {
    const file = validFile();
    new DataView(file).setUint32(8, STACK_FILE_VERSION + 1, true);
    const err = errorFrom(file);
    expect(err).toBeInstanceOf(StackFileError);
    expect(err.message).toMatch(/newer version/);
  });

  it('says the file is damaged when it is cut short', () => {
    const file = validFile();
    for (const cut of [file.slice(0, file.byteLength - 1), file.slice(0, 20), file.slice(0, 10)]) {
      const err = errorFrom(cut);
      expect(err).toBeInstanceOf(StackFileError);
      expect(err.message).toBe('The Stack file is damaged or incomplete.');
    }
  });

  it('says the file is damaged when its header is not readable', () => {
    const good = headerOf(validFile());
    const settings = good.settings as Record<string, unknown>;
    const track = (good.tracks as Record<string, unknown>[])[0];
    const broken: Array<[string, number]> = [
      ['{not json', 0],
      ['null', 0],
      [JSON.stringify({ ...good, tracks: [{ ...track, recording: 5 }] }), 12],
      [JSON.stringify({ ...good, tracks: [{ ...track, name: 42 }] }), 12],
      [JSON.stringify({ ...good, tracks: [{ ...track, derivation: { original: 0, originalName: 'a', params: { f0ShiftCents: 'x' } } }] }), 12],
      [JSON.stringify({ ...good, tracks: [{ ...track, derivation: { original: 9, originalName: 'a', params: { f0ShiftCents: 0 } } }] }), 12],
      [JSON.stringify({ ...good, recordings: [{ sampleRate: -1, length: 3 }] }), 12],
      [JSON.stringify({ ...good, settings: { ...settings, colormap: 'rainbow' } }), 12],
      [JSON.stringify({ ...good, settings: { ...settings, timeSpanS: 0 } }), 12],
      [JSON.stringify({ ...good, settings: { ...settings, frequencyAxis: { scale: 'erb', minHz: 20, maxHz: 5000 } } }), 12],
      [JSON.stringify({ ...good, settings: { ...settings, analysis: { mode: 'custom', windowLengthMs: 'long' } } }), 12],
      [JSON.stringify({ ...good, selected: 3 }), 12],
      [JSON.stringify(good), 16], // more sample bytes than the header accounts for
    ];
    for (const [header, sampleBytes] of broken) {
      const err = errorFrom(fileWithHeader(header, sampleBytes));
      expect(err, header).toBeInstanceOf(StackFileError);
      expect(err.message, header).toBe('The Stack file is damaged or incomplete.');
    }
  });

  it('fills in settings and modulation parameters missing from an older file with their defaults', () => {
    const good = headerOf(validFile());
    const settings = { ...(good.settings as Record<string, unknown>) };
    delete settings.showF0Contour;
    const track = (good.tracks as Record<string, unknown>[])[0];
    const header = {
      ...good,
      settings,
      tracks: [track, { name: 'derived', recording: 0, derivation: { original: 0, originalName: 'vowel a', params: {} } }],
    };

    const loaded = parseStackFile(fileWithHeader(JSON.stringify(header), 12));

    expect(loaded.settings.showF0Contour).toBe(DEFAULT_STACK_SETTINGS.showF0Contour);
    expect(loaded.tracks[1].derivation?.params.f0ShiftCents).toBe(0);
  });
});
