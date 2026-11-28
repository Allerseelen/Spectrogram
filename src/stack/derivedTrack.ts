import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import { formatCents } from '../modulation/sliders';
import type { Track } from './stack';

/**
 * How a Derived Track was made (SPEC §9, ADR 0001). It holds the original
 * Recording itself, so the original stays in memory (hidden) after its
 * Track is deleted or re-recorded, for as long as any Derived Track refers
 * to it. Every modulation of a Derived Track is computed from `original`.
 */
export interface Derivation {
  readonly original: Recording;
  /** Name of the original's Track at Apply time: the base of the auto-name. */
  readonly originalName: string;
  /** The slider values that produced the Derived Track's Recording. */
  readonly params: ModulationParams;
}

/**
 * The Derivation for applying `params` to `source`. A Derived Track's own
 * audio is never modulated again: Applying on it starts from its original.
 * Null if `source` has no Recording yet.
 */
export function derivationFrom(source: Track, params: ModulationParams): Derivation | null {
  if (source.derivation) return { ...source.derivation, params };
  if (!source.recording) return null;
  return { original: source.recording, originalName: source.name, params };
}

/**
 * Slider values after `track` becomes the Selected Track: a Derived Track
 * loads the values it was made with; any other Track keeps `current`.
 */
export function slidersOnSelect(track: Track | null, current: ModulationParams): ModulationParams {
  return track?.derivation?.params ?? current;
}

/**
 * How many Tracks were derived from `track`'s current Recording (directly,
 * or by Applying on one of its Derived Tracks). A Derived Track's own audio
 * is never a source, so it has none.
 */
export function derivedTrackCount(tracks: readonly Track[], track: Track): number {
  if (!track.recording) return 0;
  return tracks.filter((t) => t.derivation?.original === track.recording).length;
}

/** The slider values a name shows. `formantScale` (k) defaults to 1. */
export interface NamedParams {
  readonly f0ShiftCents: number;
  readonly formantScale?: number;
}

/** Auto-name for a Derived Track (SPEC §9), e.g. `vowel a (F0 +400¢, ×1.15)`. */
export function derivedTrackName(originalName: string, params: NamedParams): string {
  const k = params.formantScale ?? 1;
  return `${originalName} (F0 ${formatCents(params.f0ShiftCents)}, ×${k.toFixed(2)})`;
}
