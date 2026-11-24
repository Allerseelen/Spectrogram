/// <reference lib="es2022" />
// AudioWorklet that forwards captured audio to the main thread as mono
// Float32Array chunks (channels averaged if the device delivers more than one).
// Bundled separately via `?worker&url`; keep it free of runtime imports
// other than constants.
import { CAPTURE_PROCESSOR_NAME } from './captureProtocol';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

/** Post roughly every 20 ms rather than every 128-sample render quantum. */
const CHUNK_SECONDS = 0.02;

class MonoCaptureProcessor extends AudioWorkletProcessor {
  private buffer = new Float32Array(Math.max(128, Math.round(sampleRate * CHUNK_SECONDS)));
  private filled = 0;

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    if (!channels || channels.length === 0) return true;
    const frames = channels[0].length;
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels.length; c++) sum += channels[c][i];
      this.buffer[this.filled++] = sum / channels.length;
      if (this.filled === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer]);
        this.buffer = new Float32Array(this.buffer.length);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor(CAPTURE_PROCESSOR_NAME, MonoCaptureProcessor);
