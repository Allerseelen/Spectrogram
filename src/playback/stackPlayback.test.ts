import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import type { AudioOutput, PlayingSound } from './audioOutput';
import { StackPlayback, type Wait } from './stackPlayback';
import { TrackPlayback } from './trackPlayback';

interface FakeSound { recording: Recording; offsetS: number; durationS: number; stopped: boolean; end: () => void }

/** An AudioOutput that records what it plays; the test ends sounds by hand. */
class FakeOutput implements AudioOutput {
  readonly sounds: FakeSound[] = [];
  now(): number { return 0; }
  start(recording: Recording, offsetS: number, durationS: number, onEnded: () => void): PlayingSound {
    const sound = { recording, offsetS, durationS, stopped: false, end: onEnded };
    this.sounds.push(sound);
    return { startedAt: 0, stop: () => { sound.stopped = true; } };
  }
  get playing(): FakeSound[] { return this.sounds.filter((s) => !s.stopped && !ended.has(s)); }
  /** End the sound that is playing, as if it reached its end. */
  finish(): void {
    const sound = this.playing.at(-1)!;
    ended.add(sound);
    sound.end();
  }
}
const ended = new WeakSet<FakeSound>();

/** A gap timer the test advances by hand. */
class FakeWait {
  pending: { seconds: number; fn: () => void; cancelled: boolean }[] = [];
  readonly wait: Wait = (seconds, fn) => {
    const entry = { seconds, fn, cancelled: false };
    this.pending.push(entry);
    return () => { entry.cancelled = true; };
  };
  get active() { return this.pending.filter((p) => !p.cancelled); }
  /** Let the pending gap run out. */
  elapse(): void {
    const due = this.active;
    this.pending = [];
    for (const entry of due) entry.fn();
  }
}

function recording(seconds: number): Recording {
  return { sampleRate: 1000, samples: new Float32Array(seconds * 1000) };
}

function setup(recordings: (Recording | null)[]) {
  const output = new FakeOutput();
  const timer = new FakeWait();
  const tracks = recordings.map((r) => {
    const track = new TrackPlayback(output);
    track.setRecording(r);
    return track;
  });
  let order = tracks;
  const stack = new StackPlayback(() => order, timer.wait);
  return { output, timer, tracks, stack, reorder: (next: TrackPlayback[]) => { order = next; } };
}

describe('Play Stack', () => {
  it('plays the Tracks top to bottom with a 0.5 s gap between them', () => {
    const a = recording(1), b = recording(2);
    const { output, timer, tracks, stack } = setup([a, b]);

    stack.play();
    expect(stack.state).toBe('playing');
    expect(output.playing.map((s) => s.recording)).toEqual([a]);
    expect(tracks[0].state).toBe('playing');

    output.finish();
    expect(output.playing).toEqual([]);
    expect(timer.active.map((p) => p.seconds)).toEqual([0.5]);

    timer.elapse();
    expect(output.playing.map((s) => s.recording)).toEqual([b]);
    expect(tracks[1].state).toBe('playing');
  });

  it('stops after the bottom Track, with no gap after it, and tells listeners', () => {
    const { output, timer, stack } = setup([recording(1), recording(1)]);
    const seen: string[] = [];
    stack.onChange(() => seen.push(stack.state));

    stack.play();
    output.finish();
    timer.elapse();
    output.finish();

    expect(timer.active).toEqual([]);
    expect(stack.state).toBe('stopped');
    expect(seen.filter((s, i) => s !== seen[i - 1])).toEqual(['playing', 'stopped']);
  });

  it('skips Tracks with no Recording without adding a gap for them', () => {
    const a = recording(1), b = recording(2);
    const { output, timer, stack } = setup([null, a, null, b, null]);

    stack.play();
    expect(output.playing.map((s) => s.recording)).toEqual([a]);
    output.finish();
    expect(timer.active.map((p) => p.seconds)).toEqual([0.5]);
    timer.elapse();
    expect(output.playing.map((s) => s.recording)).toEqual([b]);
    output.finish();
    expect(timer.active).toEqual([]);
    expect(stack.state).toBe('stopped');
  });

  it('plays each Track from its start, or only its Region, whatever its playhead was', () => {
    const { output, timer, tracks, stack } = setup([recording(2), recording(2)]);
    tracks[0].seek(1.2);
    tracks[1].setRegion({ startS: 0.5, endS: 1.5 });
    tracks[1].seek(1);

    stack.play();
    expect(output.playing[0]).toMatchObject({ offsetS: 0, durationS: 2 });
    output.finish();
    timer.elapse();
    expect(output.playing[0]).toMatchObject({ offsetS: 0.5, durationS: 1 });
  });

  it('skips a Track removed from the Stack while Play Stack runs', () => {
    const a = recording(1), b = recording(2), c = recording(3);
    const { output, timer, tracks, stack, reorder } = setup([a, b, c]);
    stack.play();
    output.finish();

    tracks[1].stop();
    reorder([tracks[0], tracks[2]]);
    timer.elapse();

    expect(output.playing.map((s) => s.recording)).toEqual([c]);
  });

  it('does nothing when no Track has a Recording', () => {
    const { output, stack } = setup([null]);
    const seen: string[] = [];
    stack.onChange(() => seen.push(stack.state));
    stack.play();
    expect(stack.state).toBe('stopped');
    expect(seen).toEqual([]);
    expect(output.sounds).toEqual([]);
  });
});

describe('Stopping Play Stack', () => {
  it('Stop while a Track plays silences it, rewinds its playhead and plays nothing more', () => {
    const { output, timer, tracks, stack } = setup([recording(1), recording(1)]);
    stack.play();

    stack.stop();

    expect(stack.state).toBe('stopped');
    expect(output.playing).toEqual([]);
    expect(tracks[0].state).toBe('stopped');
    expect(tracks[0].position()).toBe(0);
    timer.elapse();
    expect(output.playing).toEqual([]);
  });

  it('Stop during the gap cancels the next Track', () => {
    const { output, timer, stack } = setup([recording(1), recording(1)]);
    stack.play();
    output.finish();

    stack.stop();

    expect(stack.state).toBe('stopped');
    expect(timer.active).toEqual([]);
    expect(output.playing).toEqual([]);
  });

  it('ends when the Track playing is paused or stopped on its own controls', () => {
    for (const interrupt of ['pause', 'stop'] as const) {
      const { output, timer, tracks, stack } = setup([recording(1), recording(1)]);
      stack.play();

      tracks[0][interrupt]();

      expect(stack.state).toBe('stopped');
      timer.elapse();
      expect(output.playing).toEqual([]);
    }
  });

  it('ends when a single Track is played during the gap, without starting the next Track', () => {
    const { output, timer, tracks, stack } = setup([recording(1), recording(1), recording(1)]);
    stack.play();
    output.finish();

    tracks[2].play();

    expect(stack.state).toBe('stopped');
    timer.elapse();
    expect(output.playing).toHaveLength(1);
    expect(tracks[1].state).toBe('stopped');
    expect(tracks[2].state).toBe('playing');
  });
});
