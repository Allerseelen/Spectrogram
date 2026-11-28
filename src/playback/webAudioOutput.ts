import type { Recording } from '../audio/recorder';
import type { AudioOutput, PlayingSound } from './audioOutput';

/**
 * AudioOutput on the Web Audio API. One AudioContext for all playback,
 * shared by every Track: created by `prepare` (or on first use) and resumed
 * by `start`, which runs inside a user gesture.
 */
export class WebAudioOutput implements AudioOutput {
  private context: AudioContext | null = null;
  private readonly buffers = new WeakMap<Recording, AudioBuffer>();

  /**
   * Create the shared AudioContext ahead of the first playback. Its
   * constructor blocks the main thread while the audio device opens (about
   * 0.3 s measured in Chrome on Windows), which froze the first Preview; the
   * app calls this once the page is idle. Without a user gesture the context
   * starts suspended, and `start` resumes it.
   */
  prepare(): void {
    this.audioContext();
  }

  now(): number {
    return this.context?.currentTime ?? 0;
  }

  start(recording: Recording, offsetS: number, durationS: number, onEnded: () => void): PlayingSound {
    const ctx = this.audioContext();
    if (ctx.state === 'suspended') void ctx.resume();

    const source = ctx.createBufferSource();
    source.buffer = this.bufferFor(ctx, recording);
    source.connect(ctx.destination);
    let finished = false;
    source.onended = () => {
      source.disconnect();
      if (finished) return;
      finished = true;
      onEnded();
    };
    source.start(0, offsetS, durationS);

    // The playhead follows what is heard, so count output latency in.
    const latency = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
    return {
      startedAt: ctx.currentTime + latency,
      stop: () => {
        if (finished) return;
        finished = true;
        try { source.stop(); } catch { /* already stopped */ }
      },
    };
  }

  private audioContext(): AudioContext {
    this.context ??= new AudioContext({ latencyHint: 'interactive' });
    return this.context;
  }

  private bufferFor(ctx: AudioContext, recording: Recording): AudioBuffer {
    let buffer = this.buffers.get(recording);
    if (!buffer) {
      // The context resamples if the Recording's native rate differs from its own.
      buffer = ctx.createBuffer(1, recording.samples.length, recording.sampleRate);
      buffer.getChannelData(0).set(recording.samples);
      this.buffers.set(recording, buffer);
    }
    return buffer;
  }
}
