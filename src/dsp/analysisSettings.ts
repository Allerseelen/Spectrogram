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

/** Label shown in the Stack header, e.g. "Wideband 4 ms". */
export function analysisLabel(settings: AnalysisSettings): string {
  const name = settings.mode === 'wideband' ? 'Wideband' : settings.mode === 'narrowband' ? 'Narrowband' : 'Custom';
  return `${name} ${settings.windowLengthMs} ms`;
}
