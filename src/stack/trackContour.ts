import type { Recording } from '../audio/recorder';
import type { F0Contour } from '../modulation/pitch';

/**
 * Measures a Recording's F0, searching around `f0ShiftCents` (a Derived
 * Track's F0 Shift, 0 otherwise). The app passes the modulation worker's
 * F0 tracker, which PSOLA also uses.
 */
export type MeasureF0 = (recording: Recording, f0ShiftCents: number) => Promise<F0Contour>;

/**
 * One Track's F0 contour (SPEC §10): measured from the Track's own
 * Recording, only while the contour is shown, once per Recording. A Derived
 * Track therefore shows its own shifted contour, searched around its F0
 * Shift so it is found even two octaves away. When the Track's Recording
 * changes the contour is measured again and any answer for the old
 * Recording is dropped.
 */
export class TrackContour {
  private recording: Recording | null = null;
  private shown = false;
  /** The Recording `measured` belongs to, or is being measured for. */
  private measuring: Recording | null = null;
  private measured: F0Contour | null = null;

  /** `onChange` is called when a measurement arrives that changes `pitch`. */
  constructor(private readonly measureF0: MeasureF0, private readonly onChange: () => void) {}

  /** The F0 contour to draw now, or null (hidden, empty Track, or not measured yet). */
  get pitch(): F0Contour | null {
    return this.shown && this.recording !== null && this.measuring === this.recording ? this.measured : null;
  }

  /**
   * Call with the Track's current Recording (null while empty or recording),
   * the Stack's toggle and, for a Derived Track, its F0 Shift.
   */
  update(recording: Recording | null, shown: boolean, f0ShiftCents = 0): void {
    this.recording = recording;
    this.shown = shown;
    if (!shown || recording === null || recording === this.measuring) return;
    this.measuring = recording;
    this.measured = null;
    this.measureF0(recording, f0ShiftCents).then(
      (pitch) => {
        if (this.measuring !== recording) return;
        this.measured = pitch;
        this.onChange();
      },
      () => {
        if (this.measuring === recording) this.measuring = null; // retry on the next update
      },
    );
  }
}
