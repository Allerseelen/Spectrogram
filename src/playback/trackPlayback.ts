import type { Recording } from '../audio/recorder';
import type { AudioOutput, PlayingSound } from './audioOutput';
import { clampRegion, type Region } from './region';

export type PlaybackState = 'stopped' | 'playing' | 'paused';

/**
 * Play, Pause and Stop for one Track (SPEC §6). Owns the playhead position.
 * DOM-free: audio and the clock come from an AudioOutput.
 */
export class TrackPlayback {
  private readonly output: AudioOutput;
  private recording: Recording | null = null;
  private _state: PlaybackState = 'stopped';
  /** Playhead position when not playing; where the current sound started when playing. */
  private positionS = 0;
  /** End of the current sound in Recording time (valid while playing). */
  private endS = 0;
  private sound: PlayingSound | null = null;
  private _region: Region | null = null;
  private readonly changeListeners = new Set<() => void>();
  private readonly endedListeners = new Set<() => void>();

  constructor(output: AudioOutput) {
    this.output = output;
  }

  get state(): PlaybackState { return this._state; }

  /** Length of the Track's Recording in seconds (0 with no Recording). */
  get durationS(): number {
    return this.recording ? this.recording.samples.length / this.recording.sampleRate : 0;
  }

  /** Replace the Recording. Stops playback, rewinds to 0 and drops the Region. */
  setRecording(recording: Recording | null): void {
    this.silence();
    this.recording = recording;
    this._region = null;
    this.positionS = 0;
    this.setState('stopped', true);
  }

  /** Current playhead position in seconds. */
  position(): number {
    if (this._state !== 'playing' || !this.sound) return this.positionS;
    const elapsed = Math.max(0, this.output.now() - this.sound.startedAt);
    return Math.min(this.endS, this.positionS + elapsed);
  }

  /** The Region that Play is limited to, if any. */
  get region(): Region | null { return this._region; }

  /**
   * Limit playback to a Region (or the whole Recording with null). Selecting
   * a Region moves the playhead to its start, restarting there if playing.
   */
  setRegion(region: Region | null): void {
    this._region = region ? clampRegion(region, this.durationS) : null;
    if (!this._region) {
      this.notify();
      return;
    }
    this.moveTo(this._region.startS);
  }

  /** Move the playhead. Keeps playing from there if playing. */
  seek(timeS: number): void {
    this.moveTo(Math.min(this.durationS, Math.max(0, timeS)));
  }

  /** Play from the playhead to the end of the Region (or Recording). */
  play(): void {
    if (!this.recording || this.durationS === 0 || this._state === 'playing') return;
    const span = this.span();
    const inside = this.positionS >= span.startS && this.positionS < span.endS;
    this.startSound(inside ? this.positionS : span.startS, span.endS);
  }

  /** Stop the sound but keep the playhead where it is. */
  pause(): void {
    if (this._state !== 'playing') return;
    this.positionS = this.position();
    this.silence();
    this.setState('paused');
  }

  /** Stop the sound and return the playhead to 0. */
  stop(): void {
    this.silence();
    this.positionS = 0;
    this.setState('stopped', true);
  }

  /** Play/pause (the Space shortcut). */
  toggle(): void {
    if (this._state === 'playing') this.pause();
    else this.play();
  }

  /** Called on every state change or playhead jump. Returns an unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => this.changeListeners.delete(listener);
  }

  /**
   * Called when playback reaches its end on its own (not on Pause or Stop),
   * with the state already 'stopped' and before the change listeners run.
   */
  onEnded(listener: () => void): () => void {
    this.endedListeners.add(listener);
    return () => this.endedListeners.delete(listener);
  }

  private startSound(fromS: number, toS: number): void {
    this.silence();
    this.positionS = fromS;
    this.endS = toS;
    const sound = this.output.start(this.recording!, fromS, toS - fromS, () => {
      if (this.sound !== sound) return; // a sound we already stopped
      this.sound = null;
      this.positionS = this.span().startS;
      this._state = 'stopped';
      // Ended listeners run first, so a change listener seeing 'stopped' can tell Stop from a natural end.
      for (const listener of this.endedListeners) listener();
      this.notify();
    });
    this.sound = sound;
    this.setState('playing', true);
  }

  /** What Play covers: the Region, or the whole Recording. */
  private span(): Region {
    return this._region ?? { startS: 0, endS: this.durationS };
  }

  private moveTo(timeS: number): void {
    const wasPlaying = this._state === 'playing';
    this.silence();
    this.positionS = timeS;
    if (wasPlaying) {
      this._state = 'paused';
      this.play();
    } else {
      this.notify();
    }
  }

  private silence(): void {
    const sound = this.sound;
    this.sound = null;
    sound?.stop();
  }

  private setState(state: PlaybackState, force = false): void {
    if (state === this._state && !force) return;
    this._state = state;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.changeListeners) listener();
  }
}
