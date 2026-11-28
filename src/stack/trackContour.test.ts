import { describe, expect, it } from 'vitest';
import type { Recording } from '../audio/recorder';
import type { F0Contour } from '../modulation/pitch';
import { TrackContour } from './trackContour';

function recording(): Recording {
  return { sampleRate: 16000, samples: new Float32Array(160) };
}

function pitchTrack(hz: number): F0Contour {
  return { timeStep: 0.01, times: Float64Array.of(0.005), f0: Float64Array.of(hz) };
}

/** A F0 tracker whose answers the test releases by hand. */
function fakeTracker() {
  const calls: { recording: Recording; f0ShiftCents: number; resolve: (p: F0Contour) => void; reject: (e: Error) => void }[] = [];
  const measureF0 = (rec: Recording, f0ShiftCents: number) =>
    new Promise<F0Contour>((resolve, reject) => calls.push({ recording: rec, f0ShiftCents, resolve, reject }));
  return { calls, measureF0 };
}

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('TrackContour', () => {
  it('measures nothing while the contour is hidden', () => {
    const tracker = fakeTracker();
    const contour = new TrackContour(tracker.measureF0, () => {});
    contour.update(recording(), false);
    expect(tracker.calls).toHaveLength(0);
    expect(contour.pitch).toBeNull();
  });

  it("shows the Track's own pitch once measured, and tells the view", async () => {
    const tracker = fakeTracker();
    let changes = 0;
    const contour = new TrackContour(tracker.measureF0, () => changes++);
    const rec = recording();
    contour.update(rec, true);
    expect(tracker.calls.map((c) => c.recording)).toEqual([rec]);
    expect(contour.pitch).toBeNull();
    const measured = pitchTrack(200);
    tracker.calls[0].resolve(measured);
    await settle();
    expect(contour.pitch).toBe(measured);
    expect(changes).toBe(1);
  });

  it('measures a Recording once: redraws and hide/show reuse it', async () => {
    const tracker = fakeTracker();
    const contour = new TrackContour(tracker.measureF0, () => {});
    const rec = recording();
    contour.update(rec, true);
    contour.update(rec, true); // e.g. a pending request and a settings redraw
    const measured = pitchTrack(200);
    tracker.calls[0].resolve(measured);
    await settle();
    contour.update(rec, false);
    expect(contour.pitch).toBeNull();
    contour.update(rec, true);
    expect(contour.pitch).toBe(measured);
    expect(tracker.calls).toHaveLength(1);
  });

  it("measures a Derived Track's Recording around its F0 Shift", () => {
    const tracker = fakeTracker();
    const contour = new TrackContour(tracker.measureF0, () => {});
    const rec = recording();
    contour.update(rec, true, 2400);
    expect(tracker.calls.map((c) => [c.recording, c.f0ShiftCents])).toEqual([[rec, 2400]]);
  });

  it("re-measures when the Track's Recording changes, dropping the old answer", async () => {
    const tracker = fakeTracker();
    const contour = new TrackContour(tracker.measureF0, () => {});
    const first = recording();
    const second = recording();
    contour.update(first, true);
    contour.update(second, true);
    expect(tracker.calls.map((c) => c.recording)).toEqual([first, second]);
    tracker.calls[1].resolve(pitchTrack(300));
    tracker.calls[0].resolve(pitchTrack(100)); // late answer for the replaced Recording
    await settle();
    expect(contour.pitch?.f0[0]).toBe(300);
  });

  it('shows nothing for an empty Track (or one still recording)', async () => {
    const tracker = fakeTracker();
    const contour = new TrackContour(tracker.measureF0, () => {});
    const rec = recording();
    contour.update(rec, true);
    tracker.calls[0].resolve(pitchTrack(200));
    await settle();
    contour.update(null, true);
    expect(contour.pitch).toBeNull();
    expect(tracker.calls).toHaveLength(1);
  });

  it('shows nothing when measuring fails, and tries again on the next update', async () => {
    const tracker = fakeTracker();
    const contour = new TrackContour(tracker.measureF0, () => {});
    const rec = recording();
    contour.update(rec, true);
    tracker.calls[0].reject(new Error('worker crashed'));
    await settle();
    expect(contour.pitch).toBeNull();
    contour.update(rec, true);
    expect(tracker.calls).toHaveLength(2);
  });
});
