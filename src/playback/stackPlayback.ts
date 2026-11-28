import type { TrackPlayback } from './trackPlayback';

/** Run `fn` after `seconds`; returns a function that cancels it. */
export type Wait = (seconds: number, fn: () => void) => () => void;

const timeoutWait: Wait = (seconds, fn) => {
  const id = setTimeout(fn, seconds * 1000);
  return () => clearTimeout(id);
};

/** Silence between one Track's end and the next Track's start (SPEC §6). */
export const PLAY_STACK_GAP_S = 0.5;

export type StackPlaybackState = 'stopped' | 'playing';

/**
 * Play Stack (SPEC §6): plays every Track top to bottom, one after another,
 * with a 0.5 s gap, through each Track's own TrackPlayback so its playhead
 * moves. Tracks without audio are skipped. Each Track plays its whole Region
 * (or Recording) from the start.
 *
 * Play Stack ends after the bottom Track, on `stop()`, or when the user takes
 * over a Track: pausing or stopping the one playing, or playing another.
 * DOM-free; the gap timer is injectable.
 */
export class StackPlayback {
  private _state: StackPlaybackState = 'stopped';
  /** The Tracks as they were when Play Stack started, top to bottom. */
  private queue: readonly TrackPlayback[] = [];
  /** The Track playing now; null during a gap. */
  private _current: TrackPlayback | null = null;
  /** True while Play Stack itself starts a Track, so its changes are not taken as the user's. */
  private starting = false;
  /** Cancels the pending gap. */
  private cancelGap: (() => void) | null = null;
  /** Unsubscribes from the queued Tracks. */
  private unsubscribe: (() => void)[] = [];
  private readonly listeners = new Set<() => void>();

  /** `tracks` lists every Track's playback, top to bottom. */
  constructor(
    private readonly tracks: () => readonly TrackPlayback[],
    private readonly wait: Wait = timeoutWait,
  ) {}

  get state(): StackPlaybackState { return this._state; }

  /** The Track Play Stack is playing now (null when stopped or between Tracks). */
  get current(): TrackPlayback | null { return this._current; }

  /** Start from the top Track. Does nothing if already playing or no Track has audio. */
  play(): void {
    if (this._state === 'playing') return;
    this.queue = [...this.tracks()];
    const first = this.nextPlayable(0);
    if (first < 0) return;
    this.unsubscribe = this.queue.flatMap((track, index) => [
      track.onChange(() => this.onTrackChange(track)),
      track.onEnded(() => this.onTrackEnded(track, index)),
    ]);
    this.setState('playing');
    this.playAt(first);
  }

  /** End Play Stack: cancel the gap and stop the Track playing (playhead to 0). */
  stop(): void {
    const current = this._current;
    this.end();
    current?.stop();
  }

  /** Play Stack / Stop (the Shift+Space shortcut and the button). */
  toggle(): void {
    if (this._state === 'playing') this.stop();
    else this.play();
  }

  /** Called when Play Stack starts or stops, and when it moves to another Track. Returns an unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private playAt(index: number): void {
    const track = this.queue[index];
    this._current = track;
    this.starting = true;
    try {
      track.stop(); // rewind, so Play covers the whole Region (or Recording)
      track.play();
    } finally {
      this.starting = false;
    }
    this.notify();
  }

  private onTrackEnded(track: TrackPlayback, index: number): void {
    if (track !== this._current) return;
    this._current = null;
    const next = this.nextPlayable(index + 1);
    if (next < 0) {
      this.end();
      return;
    }
    this.notify();
    this.cancelGap = this.wait(PLAY_STACK_GAP_S, () => {
      this.cancelGap = null;
      const still = this.nextPlayable(next); // a Track may have gone during the gap
      if (still < 0) this.end();
      else this.playAt(still);
    });
  }

  /** A Track changed outside Play Stack's own doing: the user has taken over. */
  private onTrackChange(track: TrackPlayback): void {
    if (this.starting || this._state !== 'playing') return;
    const interrupted = track === this._current ? track.state !== 'playing' : track.state === 'playing';
    if (interrupted) this.end();
  }

  /** Stop sequencing without touching the Tracks. */
  private end(): void {
    if (this._state !== 'playing') return;
    this.cancelGap?.();
    this.cancelGap = null;
    for (const off of this.unsubscribe) off();
    this.unsubscribe = [];
    this._current = null;
    this.setState('stopped');
  }

  /** Index of the first queued Track from `from` on that is still in the Stack and has audio, or -1. */
  private nextPlayable(from: number): number {
    const live = this.tracks();
    for (let i = from; i < this.queue.length; i++) {
      const track = this.queue[i];
      if (track.durationS > 0 && live.includes(track)) return i;
    }
    return -1;
  }

  private setState(state: StackPlaybackState): void {
    if (state === this._state) return;
    this._state = state;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}
