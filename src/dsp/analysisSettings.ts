/**
 * Stack-wide analysis settings (SPEC §5). The FFT Window Length is the
 * *effective* length of the Gaussian window, as in Praat; see `frameGeometry`.
 */
export type AnalysisMode = 'wideband' | 'narrowband' | 'custom';

export interface AnalysisSettings {
  readonly mode: AnalysisMode;
  /** FFT Window Length in milliseconds (1–100). */
  readonly windowLengthMs: number;
}

export const WIDEBAND: AnalysisSettings = { mode: 'wideband', windowLengthMs: 4 };
export const NARROWBAND: AnalysisSettings = { mode: 'narrowband', windowLengthMs: 40 };

export const MIN_WINDOW_LENGTH_MS = 1;
export const MAX_WINDOW_LENGTH_MS = 100;

/**
 * Settings for a mode. `customMs` is used only for Custom; it is clamped to
 * 1–100 ms and rounded to 0.1 ms.
 */
export function analysisForMode(mode: AnalysisMode, customMs: number): AnalysisSettings {
  if (mode === 'wideband') return WIDEBAND;
  if (mode === 'narrowband') return NARROWBAND;
  if (!Number.isFinite(customMs)) throw new RangeError(`FFT Window Length must be a number, got ${customMs}`);
  const clamped = Math.min(MAX_WINDOW_LENGTH_MS, Math.max(MIN_WINDOW_LENGTH_MS, customMs));
  return { mode: 'custom', windowLengthMs: Math.round(clamped * 10) / 10 };
}

/** Label shown in the Stack header, e.g. "Wideband 4 ms". */
export function analysisLabel(settings: AnalysisSettings): string {
  const name = settings.mode === 'wideband' ? 'Wideband' : settings.mode === 'narrowband' ? 'Narrowband' : 'Custom';
  return `${name} ${settings.windowLengthMs} ms`;
}
