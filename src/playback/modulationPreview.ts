import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import type { AudioOutput, PlayingSound } from './audioOutput';

export type PreviewState = 'idle' | 'computing' | 'playing';

export type Modulator = (recording: Recording, params: ModulationParams) => Promise<Recording>;

/**
 * Preview (SPEC §9): plays a Recording with modulation applied, without
 * adding a Track. Computing takes a moment, so a newer Preview or Stop
 * cancels one still computing. The last result is kept, so pressing
 * Preview again with the same settings plays at once.
 */
export class ModulationPreview {
  private _state: PreviewState = 'idle';
  private sound: PlayingSound | null = null;
  /** Bumped by every Preview and Stop; a computation finishing under an old ticket is dropped. */
  private ticket = 0;
  private last: { source: Recording; key: string; result: Recording } | null = null;
  private readonly changeListeners = new Set<() => void>();
  private readonly errorListeners = new Set<(e: Error) => void>();

  constructor(private readonly output: AudioOutput, private readonly modulate: Modulator) {}

  get state(): PreviewState { return this._state; }

  /** Play `source` modulated by `params`, replacing any Preview in progress. */
  preview(source: Recording, params: ModulationParams): void {
    this.stop();
    const ticket = this.ticket;
    const key = JSON.stringify(params);
    if (this.last && this.last.source === source && this.last.key === key) {
      this.play(this.last.result);
      return;
    }
    this.setState('computing');
    this.modulate(source, params).then(
      (result) => {
        if (ticket !== this.ticket) return;
        this.last = { source, key, result };
        this.play(result);
      },
      (err: Error) => {
        if (ticket !== this.ticket) return;
        this.setState('idle');
        for (const fn of this.errorListeners) fn(err);
      },
    );
  }

  /** Stop playing or computing. Safe to call any time. */
  stop(): void {
    this.ticket++;
    this.sound?.stop();
    this.sound = null;
    this.setState('idle');
  }

  onChange(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  onError(fn: (e: Error) => void): () => void {
    this.errorListeners.add(fn);
    return () => this.errorListeners.delete(fn);
  }

  private play(result: Recording): void {
    const ticket = this.ticket;
    this.sound = this.output.start(result, 0, result.samples.length / result.sampleRate, () => {
      if (ticket !== this.ticket) return;
      this.sound = null;
      this.setState('idle');
    });
    this.setState('playing');
  }

  private setState(state: PreviewState): void {
    if (state === this._state) return;
    this._state = state;
    for (const fn of this.changeListeners) fn();
  }
}
