import { describe, expect, it } from 'vitest';
import { Stack, defaultTrackName, type StackEvent } from './stack';

describe('defaultTrackName', () => {
  it('is "Track 1" for an empty Stack', () => {
    expect(defaultTrackName([])).toBe('Track 1');
  });

  it('uses the next unused number', () => {
    expect(defaultTrackName(['Track 1', 'Track 2'])).toBe('Track 3');
    expect(defaultTrackName(['Track 2'])).toBe('Track 1');
    expect(defaultTrackName(['Track 1', 'Track 3'])).toBe('Track 2');
  });

  it('ignores names that are not "Track <number>"', () => {
    expect(defaultTrackName(['vowel a', 'Track 1b', 'track 1'])).toBe('Track 1');
  });
});

describe('Stack: recording a new Track', () => {
  it('starts empty', () => {
    const stack = new Stack();
    expect(stack.tracks).toEqual([]);
    expect(stack.recordingTrack).toBeNull();
  });

  it('appends a Track named "Track N" at the bottom and marks it as recording', () => {
    const stack = new Stack();
    const first = stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    const second = stack.startRecordingNewTrack();

    expect(stack.tracks.map((t) => t.name)).toEqual(['Track 1', 'Track 2']);
    expect(stack.tracks[1].id).toBe(second.id);
    expect(first.id).not.toBe(second.id);
    expect(stack.recordingTrack?.id).toBe(second.id);
    expect(second.recording).toBeNull();
  });

  it('stores the finished Recording on the Track and ends recording', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    const recording = fakeRecording(2);
    stack.finishRecording(recording);

    expect(stack.recordingTrack).toBeNull();
    expect(stack.track(track.id)?.recording).toBe(recording);
  });

  it('records only one Track at a time', () => {
    const stack = new Stack();
    stack.startRecordingNewTrack();
    expect(() => stack.startRecordingNewTrack()).toThrow();
    expect(stack.tracks).toHaveLength(1);
  });

  it('removes the new Track when its recording is abandoned (e.g. no microphone)', () => {
    const stack = new Stack();
    stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    stack.startRecordingNewTrack();
    stack.abandonRecording();

    expect(stack.tracks.map((t) => t.name)).toEqual(['Track 1']);
    expect(stack.recordingTrack).toBeNull();
    expect(stack.startRecordingNewTrack().name).toBe('Track 2');
  });

  it('cannot finish a recording that was never started', () => {
    expect(() => new Stack().finishRecording(fakeRecording(1))).toThrow();
  });
});

describe('Stack: adding a Track with a finished Recording (import)', () => {
  it('appends it at the bottom with its name and Recording, and selects it', () => {
    const stack = new Stack();
    stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    const recording = fakeRecording(2);
    const events: StackEvent[] = [];
    stack.subscribe((e) => events.push(e));

    const track = stack.addTrack('vowel a', recording);

    expect(stack.tracks.map((t) => t.name)).toEqual(['Track 1', 'vowel a']);
    expect(stack.track(track.id)?.recording).toBe(recording);
    expect(stack.selectedTrack?.id).toBe(track.id);
    expect(stack.recordingTrack).toBeNull();
    expect(events).toEqual([
      { type: 'track-added', track, index: 1 },
      { type: 'selected-track-changed', selectedId: track.id },
    ]);
  });

  it('falls back to "Track N" for a blank name', () => {
    const stack = new Stack();
    expect(stack.addTrack('  ', fakeRecording(1)).name).toBe('Track 1');
    expect(stack.addTrack(' vowel i ', fakeRecording(1)).name).toBe('vowel i');
  });

  it('can be added while another Track records, without ending that recording', () => {
    const stack = new Stack();
    const recordingTrack = stack.startRecordingNewTrack();
    stack.addTrack('stimulus', fakeRecording(1));
    expect(stack.recordingTrack?.id).toBe(recordingTrack.id);
    expect(stack.tracks.map((t) => t.name)).toEqual(['Track 1', 'stimulus']);
  });
});

describe('Stack: Selected Track', () => {
  it('selects at most one Track at a time', () => {
    const stack = stackWithTracks(3);
    const [a, b] = stack.tracks;
    expect(stack.selectedTrack).toBeNull();

    stack.select(a.id);
    expect(stack.selectedTrack?.id).toBe(a.id);
    stack.select(b.id);
    expect(stack.selectedTrack?.id).toBe(b.id);
    expect(stack.isSelected(a.id)).toBe(false);
    expect(stack.isSelected(b.id)).toBe(true);
  });

  it('can clear the selection', () => {
    const stack = stackWithTracks(1);
    stack.select(stack.tracks[0].id);
    stack.select(null);
    expect(stack.selectedTrack).toBeNull();
  });

  it('ignores selecting a Track that is not in the Stack', () => {
    const stack = stackWithTracks(1);
    stack.select(stack.tracks[0].id);
    stack.select(999);
    expect(stack.selectedTrack?.id).toBe(stack.tracks[0].id);
  });

  it('selects a newly recorded Track, and drops the selection if that Track is abandoned', () => {
    const stack = stackWithTracks(1);
    const fresh = stack.startRecordingNewTrack();
    expect(stack.selectedTrack?.id).toBe(fresh.id);
    stack.abandonRecording();
    expect(stack.selectedTrack).toBeNull();
  });
});

describe('Stack: renaming a Track', () => {
  it('sets the trimmed name', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    expect(stack.rename(track.id, '  vowel a ')).toBe(true);
    expect(stack.track(track.id)?.name).toBe('vowel a');
  });

  it('keeps the old name when the new one is blank', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    expect(stack.rename(track.id, '   ')).toBe(false);
    expect(stack.track(track.id)?.name).toBe('Track 1');
  });

  it('frees the "Track N" number once that Track is renamed', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    stack.rename(track.id, 'vowel a');
    expect(stack.startRecordingNewTrack().name).toBe('Track 1');
  });

  it('allows two Tracks to share a name', () => {
    const stack = new Stack();
    const a = stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    const b = stack.startRecordingNewTrack();
    stack.rename(a.id, 'same');
    stack.rename(b.id, 'same');
    expect(stack.tracks.map((t) => t.name)).toEqual(['same', 'same']);
  });
});

describe('Stack: deleting a Track', () => {
  it('removes that Track and keeps the others in order', () => {
    const stack = stackWithTracks(3);
    const [a, b, c] = stack.tracks;
    expect(stack.remove(b.id)).toBe(true);
    expect(stack.tracks.map((t) => t.id)).toEqual([a.id, c.id]);
  });

  it('deletes any Track, not just the Selected Track, and keeps the selection', () => {
    const stack = stackWithTracks(2);
    const [a, b] = stack.tracks;
    stack.select(a.id);
    stack.remove(b.id);
    expect(stack.selectedTrack?.id).toBe(a.id);
  });

  it('clears the selection when the Selected Track is deleted', () => {
    const stack = stackWithTracks(2);
    const [a] = stack.tracks;
    stack.select(a.id);
    stack.remove(a.id);
    expect(stack.selectedTrack).toBeNull();
  });

  it('refuses to delete the Track being recorded, or one not in the Stack', () => {
    const stack = stackWithTracks(1);
    const recording = stack.startRecordingNewTrack();
    expect(stack.remove(recording.id)).toBe(false);
    expect(stack.remove(999)).toBe(false);
    expect(stack.tracks).toHaveLength(2);
  });

  it('frees the deleted Track\'s "Track N" number', () => {
    const stack = stackWithTracks(2);
    stack.remove(stack.tracks[0].id);
    expect(stack.startRecordingNewTrack().name).toBe('Track 1');
  });
});

describe('Stack: reordering Tracks', () => {
  it('moves a Track to a new position', () => {
    const stack = stackWithTracks(4);
    const [a, b, c, d] = stack.tracks;
    expect(stack.move(a.id, 2)).toBe(true);
    expect(stack.tracks.map((t) => t.id)).toEqual([b.id, c.id, a.id, d.id]);
    expect(stack.move(d.id, 0)).toBe(true);
    expect(stack.tracks.map((t) => t.id)).toEqual([d.id, b.id, c.id, a.id]);
  });

  it('clamps the position to the Stack', () => {
    const stack = stackWithTracks(3);
    const [a, b, c] = stack.tracks;
    stack.move(a.id, 99);
    expect(stack.tracks.map((t) => t.id)).toEqual([b.id, c.id, a.id]);
    stack.move(a.id, -5);
    expect(stack.tracks.map((t) => t.id)).toEqual([a.id, b.id, c.id]);
  });

  it('does nothing for a Track already there, or one not in the Stack', () => {
    const stack = stackWithTracks(2);
    const [a, b] = stack.tracks;
    expect(stack.move(a.id, 0)).toBe(false);
    expect(stack.move(999, 1)).toBe(false);
    expect(stack.tracks.map((t) => t.id)).toEqual([a.id, b.id]);
  });

  it('keeps the selection and the recording Track', () => {
    const stack = stackWithTracks(2);
    const fresh = stack.startRecordingNewTrack();
    stack.move(fresh.id, 0);
    expect(stack.selectedTrack?.id).toBe(fresh.id);
    expect(stack.recordingTrack?.id).toBe(fresh.id);
  });
});

describe('Stack: events', () => {
  function record(stack: Stack): StackEvent[] {
    const events: StackEvent[] = [];
    stack.subscribe((e) => events.push(e));
    return events;
  }

  it('reports a recording from start to finish', () => {
    const stack = new Stack();
    const events = record(stack);
    const track = stack.startRecordingNewTrack();
    const recording = fakeRecording(1);
    stack.finishRecording(recording);

    expect(events).toEqual([
      { type: 'track-added', track, index: 0 },
      { type: 'selected-track-changed', selectedId: track.id },
      { type: 'recording-changed', recordingId: track.id },
      { type: 'track-changed', track: { ...track, recording } },
      { type: 'recording-changed', recordingId: null },
    ]);
  });

  it('reports an abandoned recording', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    const events = record(stack);
    stack.abandonRecording();

    expect(events).toEqual([
      { type: 'selected-track-changed', selectedId: null },
      { type: 'recording-changed', recordingId: null },
      { type: 'track-removed', trackId: track.id },
    ]);
  });

  it('reports renames and selection changes, and nothing when nothing changes', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    const events = record(stack);

    stack.select(track.id); // already selected
    stack.rename(track.id, ''); // rejected
    stack.rename(track.id, 'Track 1'); // unchanged
    stack.select(null);
    stack.rename(track.id, 'vowel a');

    expect(events).toEqual([
      { type: 'selected-track-changed', selectedId: null },
      { type: 'track-changed', track: { ...stack.track(track.id)!, name: 'vowel a' } },
    ]);
  });

  it('reports deleting the Selected Track', () => {
    const stack = stackWithTracks(2);
    const [a] = stack.tracks;
    stack.select(a.id);
    const events = record(stack);
    stack.remove(a.id);
    stack.remove(a.id); // already gone

    expect(events).toEqual([
      { type: 'selected-track-changed', selectedId: null },
      { type: 'track-removed', trackId: a.id },
    ]);
  });

  it('reports a move with the Track\'s new index, and nothing for a no-op move', () => {
    const stack = stackWithTracks(3);
    const [a] = stack.tracks;
    const events = record(stack);
    stack.move(a.id, 0);
    stack.move(a.id, 2);

    expect(events).toEqual([{ type: 'track-moved', trackId: a.id, index: 2 }]);
  });

  it('stops notifying after unsubscribe', () => {
    const stack = new Stack();
    const events: StackEvent[] = [];
    const unsubscribe = stack.subscribe((e) => events.push(e));
    unsubscribe();
    stack.startRecordingNewTrack();
    expect(events).toEqual([]);
  });
});

/** A Stack of `n` recorded Tracks with no Selected Track. */
function stackWithTracks(n: number): Stack {
  const stack = new Stack();
  for (let i = 0; i < n; i++) {
    stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
  }
  stack.select(null);
  return stack;
}
describe('Stack: re-recording a Track', () => {
  it('marks an existing Track as recording, keeps its name and place, and selects it', () => {
    const stack = new Stack();
    const first = stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    stack.rename(first.id, 'vowel a');
    stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(2));

    const track = stack.startReRecording(first.id);

    expect(stack.tracks.map((t) => t.name)).toEqual(['vowel a', 'Track 1']);
    expect(track).toEqual({ id: first.id, name: 'vowel a', recording: null });
    expect(stack.recordingTrack?.id).toBe(first.id);
    expect(stack.selectedTrack?.id).toBe(first.id);
  });

  it('replaces the old Recording with the new one when recording finishes', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    stack.finishRecording(fakeRecording(1));
    stack.startReRecording(track.id);
    const replacement = fakeRecording(3);
    stack.finishRecording(replacement);

    expect(stack.track(track.id)?.recording).toBe(replacement);
    expect(stack.tracks).toHaveLength(1);
    expect(stack.recordingTrack).toBeNull();
  });

  it('keeps the Track and its old Recording when the re-recording is abandoned (e.g. mic denied)', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    const original = fakeRecording(1);
    stack.finishRecording(original);
    stack.startReRecording(track.id);
    const events: StackEvent[] = [];
    stack.subscribe((e) => events.push(e));
    stack.abandonRecording();

    expect(stack.tracks).toEqual([{ id: track.id, name: 'Track 1', recording: original }]);
    expect(stack.selectedTrack?.id).toBe(track.id);
    expect(events).toEqual([
      { type: 'track-changed', track: { id: track.id, name: 'Track 1', recording: original } },
      { type: 'recording-changed', recordingId: null },
    ]);
  });

  it('turns a re-recorded Derived Track into an ordinary Track holding its new Recording', () => {
    const stack = new Stack();
    const source = stack.addTrack('vowel a', fakeRecording(1));
    const derivation = { original: source.recording!, originalName: 'vowel a', params: { f0ShiftCents: 400 } };
    const derived = stack.addDerivedTrack(source.id, fakeRecording(1), derivation);
    stack.startReRecording(derived.id);
    const replacement = fakeRecording(2);
    stack.finishRecording(replacement);

    const track = stack.track(derived.id)!;
    expect(track.recording).toBe(replacement);
    expect(track.derivation).toBeUndefined();
    expect('derivation' in track).toBe(false);
  });

  it('keeps a Derived Track derived when its re-recording is abandoned', () => {
    const stack = new Stack();
    const source = stack.addTrack('vowel a', fakeRecording(1));
    const derivation = { original: source.recording!, originalName: 'vowel a', params: { f0ShiftCents: 400 } };
    const derived = stack.addDerivedTrack(source.id, fakeRecording(1), derivation);
    stack.startReRecording(derived.id);
    stack.abandonRecording();

    expect(stack.track(derived.id)?.derivation).toBe(derivation);
  });

  it('re-records only when no Track is recording, and only existing Tracks', () => {
    const stack = new Stack();
    const track = stack.startRecordingNewTrack();
    expect(() => stack.startReRecording(track.id)).toThrow();
    stack.finishRecording(fakeRecording(1));
    expect(() => stack.startReRecording(999)).toThrow();
    expect(stack.recordingTrack).toBeNull();
  });
});

describe('Stack: loading a saved Stack', () => {
  it('replaces every Track with the loaded ones, in order, and restores the Selected Track', () => {
    const stack = new Stack();
    const old = [stack.addTrack('old 1', fakeRecording(1)), stack.addTrack('old 2', fakeRecording(1))];
    const events: StackEvent[] = [];
    stack.subscribe((e) => events.push(e));
    const original = fakeRecording(2);
    const derived = fakeRecording(2);
    const derivation = { original, originalName: 'vowel a', params: { f0ShiftCents: 400 } };

    stack.restore([
      { name: 'vowel a', recording: original },
      { name: 'vowel a (F0 +400¢, ×1.00)', recording: derived, derivation },
    ], 0);

    expect(stack.tracks.map((t) => t.name)).toEqual(['vowel a', 'vowel a (F0 +400¢, ×1.00)']);
    expect(stack.tracks[0].recording).toBe(original);
    expect(stack.tracks[1].recording).toBe(derived);
    expect(stack.tracks[1].derivation).toBe(derivation);
    expect(stack.tracks[0].derivation).toBeUndefined();
    expect(stack.tracks.some((t) => old.some((o) => o.id === t.id))).toBe(false);
    expect(stack.selectedTrack?.id).toBe(stack.tracks[0].id);

    const removed = events.flatMap((e) => (e.type === 'track-removed' ? [e.trackId] : []));
    const added = events.flatMap((e) => (e.type === 'track-added' ? [[e.track.id, e.index]] : []));
    expect(removed).toEqual(old.map((t) => t.id));
    expect(added).toEqual(stack.tracks.map((t, i) => [t.id, i]));
    expect(events.at(-1)).toEqual({ type: 'selected-track-changed', selectedId: stack.tracks[0].id });
  });

  it('leaves no Selected Track when none was saved', () => {
    const stack = new Stack();
    stack.restore([{ name: 'a', recording: fakeRecording(1) }], null);
    expect(stack.selectedTrack).toBeNull();
  });

  it('refuses while a Track is recording', () => {
    const stack = new Stack();
    stack.startRecordingNewTrack();
    expect(() => stack.restore([{ name: 'a', recording: fakeRecording(1) }], null)).toThrow();
    expect(stack.tracks).toHaveLength(1);
  });
});

function fakeRecording(seconds: number, sampleRate = 1000) {
  return { sampleRate, samples: new Float32Array(seconds * sampleRate) };
}
