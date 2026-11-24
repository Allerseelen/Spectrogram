import { describe, expect, it } from 'vitest';
import { microphoneConstraints } from './microphone';
import { RecordingBuffer } from './recordingBuffer';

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
  it('stops accepting audio once the Time Span is reached', () => {
    const buffer = new RecordingBuffer(1000, 10);
    const chunk = new Float32Array(3000).fill(0.1);
    expect(buffer.append(chunk).length).toBe(3000);
    expect(buffer.append(chunk).length).toBe(3000);
    expect(buffer.append(chunk).length).toBe(3000);
    expect(buffer.isFull).toBe(false);
    expect(buffer.append(chunk).length).toBe(1000); // only up to 10 s
    expect(buffer.isFull).toBe(true);
    expect(buffer.append(chunk).length).toBe(0);
    expect(buffer.samples().length).toBe(10000);
    expect(buffer.durationS).toBe(10);
  });

  it('keeps what was recorded when stopped early', () => {
    const buffer = new RecordingBuffer(48000, 10);
    buffer.append(new Float32Array([0.1, 0.2, 0.3]));
    buffer.append(new Float32Array([0.4]));
    expect(Array.from(buffer.samples())).toEqual([0.1, 0.2, 0.3, 0.4].map(Math.fround));
    expect(buffer.isFull).toBe(false);
  });
});
