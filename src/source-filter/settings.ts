/**
 * What the user can set. F1 and F2 are stored as their values at the
 * reference vocal tract length, so changing the length changes the formant
 * frequencies heard without changing the vowel.
 */
export interface SynthSettings {
  /** Source level of the first harmonic, in dB (relative, not dB SPL). */
  readonly intensityDb: number;
  readonly f0Hz: number;
  /** Decrease in source level, in dB per octave. */
  readonly tiltDbPerOctave: number;
  readonly tractLengthCm: number;
  /** F1 at the reference length. */
  readonly f1RefHz: number;
  /** F2 at the reference length. */
  readonly f2RefHz: number;
}

export type SettingId = keyof SynthSettings;

/** The course's speed of sound. */
export const SPEED_OF_SOUND_CM_S = 33_600;
export const REFERENCE_LENGTH_CM = 17.5;
/** Closest F2 may come to F1, at the reference length. */
export const MIN_F1_F2_GAP_HZ = 150;

export const SETTING_RANGES: Readonly<Record<SettingId, { readonly min: number; readonly max: number }>> = {
  intensityDb: { min: -40, max: 0 },
  f0Hz: { min: 60, max: 500 },
  tiltDbPerOctave: { min: 0, max: 18 },
  tractLengthCm: { min: 10, max: 20 },
  f1RefHz: { min: 200, max: 1000 },
  f2RefHz: { min: 500, max: 2600 },
};

/** Resonance `n` (1, 2, 3, ...) of a uniform tube closed at one end (the quarter-wavelength rule). */
export function uniformTubeResonance(n: number, lengthCm: number): number {
  return ((2 * n - 1) * SPEED_OF_SOUND_CM_S) / (4 * lengthCm);
}

/** The starting state: a uniform tube. */
export const DEFAULT_SETTINGS: SynthSettings = {
  intensityDb: -20,
  f0Hz: 120,
  tiltDbPerOctave: 8,
  tractLengthCm: REFERENCE_LENGTH_CM,
  f1RefHz: uniformTubeResonance(1, REFERENCE_LENGTH_CM),
  f2RefHz: uniformTubeResonance(2, REFERENCE_LENGTH_CM),
};

/** Factor from a formant frequency at the reference length to one at `lengthCm`. */
export function lengthScale(lengthCm: number): number {
  return REFERENCE_LENGTH_CM / lengthCm;
}

/** Values the setting may take now: its own range, and for F1 and F2 the gap between them. */
export function allowedRange(settings: SynthSettings, id: SettingId): { min: number; max: number } {
  const { min, max } = SETTING_RANGES[id];
  if (id === 'f1RefHz') return { min, max: Math.min(max, settings.f2RefHz - MIN_F1_F2_GAP_HZ) };
  if (id === 'f2RefHz') return { min: Math.max(min, settings.f1RefHz + MIN_F1_F2_GAP_HZ), max };
  return { min, max };
}

/**
 * `settings` with one value changed. The value stops at the nearest allowed
 * one and never moves another setting. Anything but a number is ignored.
 */
export function withSetting(settings: SynthSettings, id: SettingId, value: number): SynthSettings {
  if (!Number.isFinite(value)) return settings;
  const { min, max } = allowedRange(settings, id);
  return { ...settings, [id]: Math.min(max, Math.max(min, value)) };
}
