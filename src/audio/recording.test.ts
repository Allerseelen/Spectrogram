import { describe, expect, it } from 'vitest';
import { microphoneConstraints } from './microphone';
import { MAX_RECORDING_S, RecordingBuffer } from './recordingBuffer';

describe('microphone capture constraints', () => {
  it('turns off echo cancellation, noise suppression and automatic gain control, and asks for mono', () => {
    const audio = microphoneConstraints().audio as MediaTrackConstraints;
    expect(audio.echoCancellation).toBe(false);
    expect(audio.noiseSuppression).toBe(false);
    expect(audio.autoGainControl).toBe(false);
    expect(audio.channelCount).toBe(1);
    // Native sample rate: no sampleRate constraint that would force resampling.
    expect(audio.sampleRate).toBeUndefined();
  });
});

describe('RecordingBuffer', () => {
  it('keeps recording past any Time Span, up to the 5-minute safety limit', () => {
    expect(MAX_RECORDING_S).toBe(300);
    const buffer = new RecordingBuffer(1000);
    const second = new Float32Array(1000).fill(0.1);
    for (let s = 0; s < 61; s++) expect(buffer.append(second).length).toBe(1000);
    expect(buffer.isFull).toBe(false);
    expect(buffer.durationS).toBe(61);
    for (let s = 61; s < 299; s++) buffer.append(second);
    expect(buffer.append(new Float32Array(1500)).length).toBe(1000); // only up to 300 s
    expect(buffer.isFull).toBe(true);
    expect(buffer.append(second).length).toBe(0);
    expect(buffer.samples().length).toBe(300_000);
    expect(buffer.durationS).toBe(300);
  });

  it('keeps what was recorded, in order, when stopped', () => {
    const buffer = new RecordingBuffer(48000);
    buffer.append(new Float32Array([0.1, 0.2, 0.3]));
    buffer.append(new Float32Array([0.4]));
    expect(Array.from(buffer.samples())).toEqual([0.1, 0.2, 0.3, 0.4].map(Math.fround));
    expect(buffer.isFull).toBe(false);
  });

  it('copies each chunk, so the caller may reuse or hand it on', () => {
    const buffer = new RecordingBuffer(48000);
    const chunk = new Float32Array([0.5, 0.5]);
    buffer.append(chunk);
    chunk.fill(0);
    expect(Array.from(buffer.samples())).toEqual([0.5, 0.5]);
  });
});
