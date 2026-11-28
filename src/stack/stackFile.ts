import type { Recording } from '../audio/recorder';
import {
  MAX_WINDOW_LENGTH_MS, MIN_WINDOW_LENGTH_MS, type AnalysisMode, type AnalysisSettings,
} from '../dsp/analysisSettings';
import type { ModulationParams } from '../modulation/modulate';
import { F0_SHIFT, FORMANT_SCALE } from '../modulation/sliders';
import { GRAYSCALE, INFERNO, type Colormap } from '../render/colormap';
import { MIN_FREQUENCY_HZ, type FrequencyAxis } from '../render/frequencyAxis';
import { FREQUENCY_SCALES } from '../render/frequencyScales';
import type { Derivation } from './derivedTrack';
import type { Stack } from './stack';
import { DEFAULT_STACK_SETTINGS, type StackSettings } from './stackSettings';

/**
 * Save / load Stack (SPEC §11, ADR 0002). A Stack file is:
 *
 *   bytes 0-7   magic "SPECSTAK"
 *   bytes 8-11  format version, uint32 little-endian
 *   bytes 12-15 header length in bytes, uint32 little-endian
 *   header      UTF-8 JSON: settings, Recordings pool, Tracks
 *   samples     every pooled Recording's samples, float32 little-endian, in pool order
 */
export const STACK_FILE_VERSION = 1;
export const STACK_FILE_EXTENSION = 'stack';

const MAGIC = 'SPECSTAK';
const PREAMBLE_BYTES = 16;

/** One Track as saved: Track ids are not saved; the Stack gives new ones on load. */
export interface SavedTrack {
  readonly name: string;
  readonly recording: Recording;
  readonly derivation?: Derivation;
}

/** Everything a Stack file holds. */
export interface StackSnapshot {
  readonly settings: StackSettings;
  /** Top to bottom. */
  readonly tracks: readonly SavedTrack[];
  /** Index into `tracks` of the Selected Track, or null. */
  readonly selectedIndex: number | null;
}

/**
 * What Save writes: the Stack's Tracks top to bottom and its Selected
 * Track. A Track with no Recording yet (being recorded) is left out.
 */
export function stackSnapshot(stack: Stack, settings: StackSettings): StackSnapshot {
  const tracks = stack.tracks.filter((t) => t.recording !== null);
  const selected = tracks.findIndex((t) => stack.isSelected(t.id));
  return {
    settings,
    tracks: tracks.map((t) => ({
      name: t.name,
      recording: t.recording!,
      ...(t.derivation && { derivation: t.derivation }),
    })),
    selectedIndex: selected < 0 ? null : selected,
  };
}

interface Header {
  readonly settings: SavedSettings;
  readonly recordings: ReadonlyArray<{ readonly sampleRate: number; readonly length: number }>;
  readonly tracks: ReadonlyArray<{
    readonly name: string;
    /** Index into `recordings`. */
    readonly recording: number;
    readonly derivation?: {
      /** Index into `recordings`: the same entry as the source Track's when that Track is still in the Stack. */
      readonly original: number;
      readonly originalName: string;
      /** The whole modulation parameters object, so fields added later round-trip. */
      readonly params: ModulationParams;
    };
  }>;
  readonly selected: number | null;
}

type SavedSettings = Omit<StackSettings, 'colormap'> & { readonly colormap: ColormapName };
type ColormapName = 'inferno' | 'grayscale';

const COLORMAPS: ReadonlyArray<readonly [ColormapName, Colormap]> = [['inferno', INFERNO], ['grayscale', GRAYSCALE]];

/** Write a Stack file. */
export function encodeStackFile(snapshot: StackSnapshot): ArrayBuffer {
  const pool: Recording[] = [];
  const poolIndex = (r: Recording): number => {
    let i = pool.indexOf(r);
    if (i < 0) i = pool.push(r) - 1;
    return i;
  };
  const tracks = snapshot.tracks.map((t) => ({
    name: t.name,
    recording: poolIndex(t.recording),
    ...(t.derivation && {
      derivation: {
        original: poolIndex(t.derivation.original),
        originalName: t.derivation.originalName,
        params: t.derivation.params,
      },
    }),
  }));
  const header: Header = {
    settings: saveSettings(snapshot.settings),
    recordings: pool.map((r) => ({ sampleRate: r.sampleRate, length: r.samples.length })),
    tracks,
    selected: snapshot.selectedIndex,
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const sampleCount = pool.reduce((n, r) => n + r.samples.length, 0);
  const buffer = new ArrayBuffer(PREAMBLE_BYTES + json.length + sampleCount * 4);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  for (let i = 0; i < MAGIC.length; i++) bytes[i] = MAGIC.charCodeAt(i);
  view.setUint32(8, STACK_FILE_VERSION, true);
  view.setUint32(12, json.length, true);
  bytes.set(json, PREAMBLE_BYTES);
  let offset = PREAMBLE_BYTES + json.length;
  for (const r of pool) {
    for (const s of r.samples) {
      view.setFloat32(offset, s, true);
      offset += 4;
    }
  }
  return buffer;
}

/** A file that cannot be loaded. The message is ready to show to the user. */
export class StackFileError extends Error {
  override name = 'StackFileError';
}

const NOT_A_STACK_FILE = 'This is not a Stack file.';
const NEWER_VERSION = 'This Stack file was saved by a newer version of the tool. Reload the page to get the latest version, then try again.';
const DAMAGED = 'The Stack file is damaged or incomplete.';

/**
 * Read a Stack file. Throws `StackFileError` if the file is not a Stack
 * file, comes from a newer version, or is damaged; nothing is half-loaded.
 * Settings and modulation parameters missing from the file get their defaults.
 */
export function parseStackFile(buffer: ArrayBuffer): StackSnapshot {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < MAGIC.length || [...MAGIC].some((c, i) => bytes[i] !== c.charCodeAt(0))) {
    throw new StackFileError(NOT_A_STACK_FILE);
  }
  if (bytes.length < PREAMBLE_BYTES) throw new StackFileError(DAMAGED);
  const view = new DataView(buffer);
  const version = view.getUint32(8, true);
  if (version > STACK_FILE_VERSION) throw new StackFileError(NEWER_VERSION);
  if (version < 1) throw new StackFileError(DAMAGED);
  const headerLength = view.getUint32(12, true);
  if (PREAMBLE_BYTES + headerLength > bytes.length) throw new StackFileError(DAMAGED);

  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(PREAMBLE_BYTES, PREAMBLE_BYTES + headerLength)));
  } catch {
    throw new StackFileError(DAMAGED);
  }
  const h = record(header);

  const recordings = list(h.recordings).map((entry) => {
    const r = record(entry);
    return { sampleRate: positive(r.sampleRate), length: count(r.length) };
  });
  const sampleCount = recordings.reduce((n, r) => n + r.length, 0);
  if (PREAMBLE_BYTES + headerLength + sampleCount * 4 !== bytes.length) throw new StackFileError(DAMAGED);
  let offset = PREAMBLE_BYTES + headerLength;
  const pool: Recording[] = recordings.map(({ sampleRate, length }) => {
    const samples = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      samples[i] = view.getFloat32(offset, true);
      offset += 4;
    }
    return { sampleRate, samples };
  });
  const pooled = (index: unknown): Recording => {
    const i = count(index);
    if (i >= pool.length) throw new StackFileError(DAMAGED);
    return pool[i];
  };

  const tracks = list(h.tracks).map((entry): SavedTrack => {
    const t = record(entry);
    const track = { name: text(t.name), recording: pooled(t.recording) };
    if (t.derivation === undefined) return track;
    const d = record(t.derivation);
    return {
      ...track,
      derivation: { original: pooled(d.original), originalName: text(d.originalName), params: loadParams(d.params) },
    };
  });

  const selected = h.selected ?? null;
  if (selected !== null && count(selected) >= tracks.length) throw new StackFileError(DAMAGED);

  return { settings: loadSettings(h.settings), tracks, selectedIndex: selected as number | null };
}

/** Modulation parameters a file may leave out, e.g. one saved before a slider existed. */
const MODULATION_DEFAULTS: Required<ModulationParams> = { f0ShiftCents: F0_SHIFT.default, formantScale: FORMANT_SCALE.default };

/** The saved parameters object as a whole (so fields added later round-trip), over the defaults. */
function loadParams(saved: unknown): ModulationParams {
  const params: Record<string, number> = { ...MODULATION_DEFAULTS };
  for (const [key, value] of Object.entries(record(saved))) params[key] = finite(value);
  return params as unknown as ModulationParams;
}

function saveSettings(settings: StackSettings): SavedSettings {
  const colormap = COLORMAPS.find(([, map]) => map === settings.colormap)?.[0] ?? 'inferno';
  return { ...settings, colormap };
}

/** Known settings only, each checked; a missing one takes its default. */
function loadSettings(saved: unknown): StackSettings {
  const s = record(saved);
  const d = DEFAULT_STACK_SETTINGS;
  const or = <T>(value: unknown, fallback: T, check: (v: unknown) => T): T => (value === undefined ? fallback : check(value));
  return {
    timeSpanS: or(s.timeSpanS, d.timeSpanS, positive),
    recordingLimitS: or(s.recordingLimitS, d.recordingLimitS, positive),
    analysis: or(s.analysis, d.analysis, loadAnalysis),
    frequencyAxis: or(s.frequencyAxis, d.frequencyAxis, loadFrequencyAxis),
    colormap: or(s.colormap, d.colormap, (name) => {
      const found = COLORMAPS.find(([n]) => n === name);
      if (!found) throw new StackFileError(DAMAGED);
      return found[1];
    }),
    showF0Contour: or(s.showF0Contour, d.showF0Contour, (v) => {
      if (typeof v !== 'boolean') throw new StackFileError(DAMAGED);
      return v;
    }),
  };
}

function loadAnalysis(saved: unknown): AnalysisSettings {
  const a = record(saved);
  const windowLengthMs = finite(a.windowLengthMs);
  if (!ANALYSIS_MODES.includes(a.mode as AnalysisMode)) throw new StackFileError(DAMAGED);
  if (windowLengthMs < MIN_WINDOW_LENGTH_MS || windowLengthMs > MAX_WINDOW_LENGTH_MS) throw new StackFileError(DAMAGED);
  return { mode: a.mode as AnalysisMode, windowLengthMs };
}

const ANALYSIS_MODES: readonly AnalysisMode[] = ['wideband', 'narrowband', 'custom'];

function loadFrequencyAxis(saved: unknown): FrequencyAxis {
  const f = record(saved);
  const scale = FREQUENCY_SCALES.find(({ id }) => id === f.scale)?.id;
  const minHz = finite(f.minHz);
  const maxHz = finite(f.maxHz);
  if (!scale || minHz < MIN_FREQUENCY_HZ || maxHz <= minHz) throw new StackFileError(DAMAGED);
  return { scale, minHz, maxHz };
}

function record(v: unknown): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new StackFileError(DAMAGED);
  return v as Record<string, unknown>;
}

function list(v: unknown): unknown[] {
  if (!Array.isArray(v)) throw new StackFileError(DAMAGED);
  return v;
}

function text(v: unknown): string {
  if (typeof v !== 'string') throw new StackFileError(DAMAGED);
  return v;
}

function finite(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new StackFileError(DAMAGED);
  return v;
}

function positive(v: unknown): number {
  const n = finite(v);
  if (n <= 0) throw new StackFileError(DAMAGED);
  return n;
}

/** A whole number >= 0 (an index or a length). */
function count(v: unknown): number {
  const n = finite(v);
  if (!Number.isInteger(n) || n < 0) throw new StackFileError(DAMAGED);
  return n;
}
