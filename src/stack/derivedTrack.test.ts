import { describe, expect, it } from 'vitest';
import { derivationFrom, derivedTrackCount, derivedTrackName, slidersOnSelect } from './derivedTrack';
import { Stack, type StackEvent } from './stack';

describe('derivedTrackName', () => {
  it('names a Derived Track after the original with both slider values (SPEC §9)', () => {
    expect(derivedTrackName('vowel a', { f0ShiftCents: 400, formantScale: 1.15 })).toBe('vowel a (F0 +400¢, ×1.15)');
    expect(derivedTrackName('vowel i', { f0ShiftCents: -1200, formantScale: 0.8 })).toBe('vowel i (F0 −1200¢, ×0.80)');
  });

  it('shows k = 1 when there is no Formant Dispersion Scale yet', () => {
    expect(derivedTrackName('Track 1', { f0ShiftCents: 0 })).toBe('Track 1 (F0 0¢, ×1.00)');
  });
});

describe('Stack: Apply inserts a Derived Track', () => {
  it('goes directly below its source, auto-named, selected, and leaves the source unchanged', () => {
    const { stack, vowel } = vowelStack();
    const source = stack.track(vowel)!;
    const events = record(stack);
    const modulated = fakeRecording(1);

    const derived = stack.addDerivedTrack(vowel, modulated, derivationFrom(source, { f0ShiftCents: 400 })!);

    expect(stack.tracks.map((t) => t.name)).toEqual(['Track 1', 'vowel a', 'vowel a (F0 +400¢, ×1.00)', 'Track 2']);
    expect(derived.recording).toBe(modulated);
    expect(derived.derivation).toEqual({ original: source.recording, originalName: 'vowel a', params: { f0ShiftCents: 400 } });
    expect(stack.track(vowel)).toBe(source);
    expect(stack.selectedTrack?.id).toBe(derived.id);
    expect(events).toEqual([
      { type: 'track-added', track: derived, index: 2 },
      { type: 'selected-track-changed', selectedId: derived.id },
    ]);
  });

  it('can be renamed like any Track', () => {
    const { stack, vowel } = vowelStack();
    const derived = stack.addDerivedTrack(vowel, fakeRecording(1), derivationFrom(stack.track(vowel)!, { f0ShiftCents: 100 })!);
    expect(stack.rename(derived.id, 'higher a')).toBe(true);
    expect(stack.track(derived.id)?.name).toBe('higher a');
  });
});

describe('Modulating a Derived Track', () => {
  it('starts from the original Recording, never from the Derived Track audio (ADR 0001)', () => {
    const { stack, vowel } = vowelStack();
    const original = stack.track(vowel)!.recording;
    const first = stack.addDerivedTrack(vowel, fakeRecording(1), derivationFrom(stack.track(vowel)!, { f0ShiftCents: 400 })!);

    const again = derivationFrom(first, { f0ShiftCents: -200 })!;
    const second = stack.addDerivedTrack(first.id, fakeRecording(1), again);

    expect(again.original).toBe(original);
    expect(second.name).toBe('vowel a (F0 −200¢, ×1.00)');
    expect(stack.tracks.map((t) => t.name)).toEqual([
      'Track 1', 'vowel a', 'vowel a (F0 +400¢, ×1.00)', 'vowel a (F0 −200¢, ×1.00)', 'Track 2',
    ]);
  });

  it('cannot start from a Track with no Recording yet', () => {
    const stack = new Stack();
    expect(derivationFrom(stack.startRecordingNewTrack(), { f0ShiftCents: 400 })).toBeNull();
  });
});

describe('slidersOnSelect', () => {
  it('loads a Derived Track’s slider values when it is selected (SPEC §9)', () => {
    const { stack, vowel } = vowelStack();
    const derived = stack.addDerivedTrack(vowel, fakeRecording(1), derivationFrom(stack.track(vowel)!, { f0ShiftCents: 400 })!);
    expect(slidersOnSelect(derived, { f0ShiftCents: -700 })).toEqual({ f0ShiftCents: 400 });
  });

  it('keeps the current slider values for any other Track', () => {
    const { stack, vowel } = vowelStack();
    expect(slidersOnSelect(stack.track(vowel), { f0ShiftCents: -700 })).toEqual({ f0ShiftCents: -700 });
    expect(slidersOnSelect(null, { f0ShiftCents: -700 })).toEqual({ f0ShiftCents: -700 });
  });
});

describe('Deleting a source Track', () => {
  it('keeps its Derived Tracks, which still hold the original Recording (SPEC §9)', () => {
    const { stack, vowel } = vowelStack();
    const original = stack.track(vowel)!.recording;
    const derived = stack.addDerivedTrack(vowel, fakeRecording(1), derivationFrom(stack.track(vowel)!, { f0ShiftCents: 400 })!);

    expect(stack.remove(vowel)).toBe(true);

    expect(stack.tracks.map((t) => t.name)).toEqual(['Track 1', 'vowel a (F0 +400¢, ×1.00)', 'Track 2']);
    const kept = stack.track(derived.id)!;
    expect(derivationFrom(kept, { f0ShiftCents: 100 })?.original).toBe(original);
    expect(derivationFrom(kept, { f0ShiftCents: 100 })?.originalName).toBe('vowel a');
  });
});

describe('derivedTrackCount', () => {
  it('counts the Tracks derived from a Track’s Recording, including ones applied on its Derived Tracks', () => {
    const { stack, vowel } = vowelStack();
    const first = stack.addDerivedTrack(vowel, fakeRecording(1), derivationFrom(stack.track(vowel)!, { f0ShiftCents: 400 })!);
    stack.addDerivedTrack(first.id, fakeRecording(1), derivationFrom(first, { f0ShiftCents: 800 })!);

    expect(derivedTrackCount(stack.tracks, stack.track(vowel)!)).toBe(2);
    expect(derivedTrackCount(stack.tracks, first)).toBe(0);
    expect(derivedTrackCount(stack.tracks, stack.tracks[0])).toBe(0);
  });

  it('is 0 for a Track whose Recording has no Derived Tracks (e.g. after re-recording it)', () => {
    const { stack, vowel } = vowelStack();
    stack.addDerivedTrack(vowel, fakeRecording(1), derivationFrom(stack.track(vowel)!, { f0ShiftCents: 400 })!);
    stack.startReRecording(vowel);
    expect(derivedTrackCount(stack.tracks, stack.track(vowel)!)).toBe(0);
    stack.finishRecording(fakeRecording(3));
    expect(derivedTrackCount(stack.tracks, stack.track(vowel)!)).toBe(0);
  });
});

/** Tracks "Track 1", "vowel a", "Track 2", all with Recordings. */
function vowelStack(): { stack: Stack; vowel: number } {
  const stack = new Stack();
  stack.addTrack('Track 1', fakeRecording(1));
  const vowel = stack.addTrack('vowel a', fakeRecording(2)).id;
  stack.addTrack('Track 2', fakeRecording(1));
  return { stack, vowel };
}

function record(stack: Stack): StackEvent[] {
  const events: StackEvent[] = [];
  stack.subscribe((e) => events.push(e));
  return events;
}

function fakeRecording(seconds: number, sampleRate = 1000) {
  return { sampleRate, samples: new Float32Array(seconds * sampleRate) };
}
