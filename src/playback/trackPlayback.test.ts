import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import type { AudioOutput, PlayingSound } from './audioOutput';
import { TrackPlayback } from './trackPlayback';

/** An AudioOutput with a hand-driven clock that records what it was asked to play. */
class FakeOutput implements AudioOutput {
  time = 100;
  latencyS = 0;
  readonly plays: { offsetS: number; durationS: number; stopped: boolean; end: () => void }[] = [];

  now(): number { return this.time; }

  start(_recording: Recording, offsetS: number, durationS: number, onEnded: () => void): PlayingSound {
    const entry = { offsetS, durationS, stopped: false, end: onEnded };
    this.plays.push(entry);
    return { startedAt: this.time + this.latencyS, stop: () => { entry.stopped = true; } };
  }

  get last() { return this.plays[this.plays.length - 1]; }
}

/** A 2 s Recording at 1 kHz. */
const RECORDING: Recording = { sampleRate: 1000, samples: new Float32Array(2000) };

function setup() {
  const output = new FakeOutput();
  const playback = new TrackPlayback(output);
  playback.setRecording(RECORDING);
  return { output, playback };
}

describe('TrackPlayback playhead', () => {
  it('moves the playhead with the audio clock while playing', () => {
    const { output, playback } = setup();
    playback.play();
    expect(playback.state).toBe('playing');
    expect(output.last).toMatchObject({ offsetS: 0, durationS: 2 });
    output.time += 0.5;
    expect(playback.position()).toBeCloseTo(0.5);
  });

  it('holds the playhead at the start until output latency has passed, so it matches what is heard', () => {
    const { output, playback } = setup();
    output.latencyS = 0.05;
    playback.play();
    output.time += 0.03;
    expect(playback.position()).toBe(0);
    output.time += 0.07;
    expect(playback.position()).toBeCloseTo(0.05);
  });
});

describe('TrackPlayback Play, Pause, Stop', () => {
  it('Pause keeps the playhead where it is, and Play resumes from there', () => {
    const { output, playback } = setup();
    playback.play();
    output.time += 0.8;
    playback.pause();
    expect(playback.state).toBe('paused');
    expect(output.plays[0].stopped).toBe(true);
    output.time += 5;
    expect(playback.position()).toBeCloseTo(0.8);

    playback.play();
    expect(output.last.offsetS).toBeCloseTo(0.8);
    expect(output.last.durationS).toBeCloseTo(1.2);
  });

  it('Stop silences the Track and returns the playhead to 0', () => {
    const { output, playback } = setup();
    playback.play();
    output.time += 0.8;
    playback.stop();
    expect(playback.state).toBe('stopped');
    expect(output.plays[0].stopped).toBe(true);
    expect(playback.position()).toBe(0);
  });

  it('returns to the start when the Recording plays to its end', () => {
    const { output, playback } = setup();
    let ended = 0;
    playback.onEnded(() => ended++);
    playback.play();
    output.time += 2;
    output.last.end();
    expect(playback.state).toBe('stopped');
    expect(playback.position()).toBe(0);
    expect(ended).toBe(1);
  });

  it('never runs the playhead past the end of the Recording', () => {
    const { output, playback } = setup();
    playback.play();
    output.time += 2.3; // the ended event has not arrived yet
    expect(playback.position()).toBe(2);
  });

  it('ignores the end of a sound it already stopped', () => {
    const { output, playback } = setup();
    let ended = 0;
    playback.onEnded(() => ended++);
    playback.play();
    const first = output.last;
    playback.pause();
    playback.play();
    first.end();
    expect(playback.state).toBe('playing');
    expect(ended).toBe(0);
  });

  it('toggle plays when stopped or paused and pauses when playing', () => {
    const { output, playback } = setup();
    playback.toggle();
    expect(playback.state).toBe('playing');
    output.time += 0.4;
    playback.toggle();
    expect(playback.state).toBe('paused');
    playback.toggle();
    expect(playback.state).toBe('playing');
  });

  it('does nothing without a Recording', () => {
    const output = new FakeOutput();
    const playback = new TrackPlayback(output);
    playback.play();
    expect(playback.state).toBe('stopped');
    expect(output.plays).toHaveLength(0);
  });

  it('does nothing for an empty Recording', () => {
    const { output, playback } = setup();
    playback.setRecording({ sampleRate: 1000, samples: new Float32Array(0) });
    playback.play();
    expect(playback.state).toBe('stopped');
    expect(output.plays).toHaveLength(0);
  });

  it('stops and rewinds when the Recording is replaced', () => {
    const { output, playback } = setup();
    playback.play();
    output.time += 1;
    playback.setRecording({ sampleRate: 1000, samples: new Float32Array(500) });
    expect(output.plays[0].stopped).toBe(true);
    expect(playback.state).toBe('stopped');
    expect(playback.position()).toBe(0);
    expect(playback.durationS).toBe(0.5);
  });

  it('notifies listeners when the state changes', () => {
    const { playback } = setup();
    const seen: string[] = [];
    playback.onChange(() => seen.push(playback.state));
    playback.play();
    playback.pause();
    playback.stop();
    expect(seen).toEqual(['playing', 'paused', 'stopped']);
  });
});

describe('TrackPlayback seek', () => {
  it('moves the playhead without playing when stopped', () => {
    const { output, playback } = setup();
    playback.seek(1.25);
    expect(playback.position()).toBe(1.25);
    expect(playback.state).toBe('stopped');
    expect(output.plays).toHaveLength(0);
    playback.play();
    expect(output.last).toMatchObject({ offsetS: 1.25, durationS: 0.75 });
  });

  it('keeps playing from the new position when seeking during playback', () => {
    const { output, playback } = setup();
    playback.play();
    output.time += 0.3;
    playback.seek(1.5);
    expect(output.plays[0].stopped).toBe(true);
    expect(playback.state).toBe('playing');
    expect(output.last).toMatchObject({ offsetS: 1.5, durationS: 0.5 });
    output.time += 0.1;
    expect(playback.position()).toBeCloseTo(1.6);
  });

  it('clamps to the Recording', () => {
    const { playback } = setup();
    playback.seek(-1);
    expect(playback.position()).toBe(0);
    playback.seek(9);
    expect(playback.position()).toBe(2);
  });

  it('plays from the start when the playhead sits at the end', () => {
    const { output, playback } = setup();
    playback.seek(2);
    playback.play();
    expect(output.last).toMatchObject({ offsetS: 0, durationS: 2 });
  });
});

describe('TrackPlayback Region', () => {
  it('plays only the Region, starting at its beginning', () => {
    const { output, playback } = setup();
    playback.setRegion({ startS: 0.5, endS: 1.2 });
    expect(playback.position()).toBe(0.5);
    playback.play();
    expect(output.last.offsetS).toBeCloseTo(0.5);
    expect(output.last.durationS).toBeCloseTo(0.7);
    output.time += 1;
    expect(playback.position()).toBeCloseTo(1.2); // held at the Region's end
  });

  it('returns to the start of the Region when it has played through', () => {
    const { output, playback } = setup();
    playback.setRegion({ startS: 0.5, endS: 1.2 });
    playback.play();
    output.time += 0.7;
    output.last.end();
    expect(playback.state).toBe('stopped');
    expect(playback.position()).toBe(0.5);
    playback.play();
    expect(output.last.offsetS).toBeCloseTo(0.5);
  });

  it('resumes a paused Region and still stops at the Region end', () => {
    const { output, playback } = setup();
    playback.setRegion({ startS: 0.5, endS: 1.2 });
    playback.play();
    output.time += 0.2;
    playback.pause();
    playback.play();
    expect(output.last.offsetS).toBeCloseTo(0.7);
    expect(output.last.durationS).toBeCloseTo(0.5);
  });

  it('plays from the Region start when the playhead is outside the Region (after Stop)', () => {
    const { output, playback } = setup();
    playback.setRegion({ startS: 0.5, endS: 1.2 });
    playback.stop();
    expect(playback.position()).toBe(0);
    playback.play();
    expect(output.last.offsetS).toBeCloseTo(0.5);
  });

  it('is clamped to the Recording and ordered start to end', () => {
    const { playback } = setup();
    playback.setRegion({ startS: 3, endS: 1.5 });
    expect(playback.region).toEqual({ startS: 1.5, endS: 2 });
  });

  it('restarts at the new Region when one is selected during playback', () => {
    const { output, playback } = setup();
    playback.play();
    output.time += 1.6;
    playback.setRegion({ startS: 0.2, endS: 0.4 });
    expect(playback.state).toBe('playing');
    expect(output.last.offsetS).toBeCloseTo(0.2);
    expect(output.last.durationS).toBeCloseTo(0.2);
  });

  it('plays the whole Recording again once the Region is cleared', () => {
    const { output, playback } = setup();
    playback.setRegion({ startS: 0.5, endS: 1.2 });
    playback.setRegion(null);
    expect(playback.region).toBeNull();
    playback.play();
    expect(output.last.offsetS).toBeCloseTo(0.5);
    expect(output.last.durationS).toBeCloseTo(1.5);
  });

  it('is dropped when the Recording is replaced', () => {
    const { playback } = setup();
    playback.setRegion({ startS: 0.5, endS: 1.2 });
    playback.setRecording(RECORDING);
    expect(playback.region).toBeNull();
  });
});
