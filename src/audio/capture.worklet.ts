/// <reference lib="es2022" />
// AudioWorklet that forwards captured audio to the main thread as mono
// Float32Array chunks (channels averaged if the device delivers more than one).
// Bundled separately via `?worker&url`; import only DOM-free modules.
import { CAPTURE_PROCESSOR_NAME } from './captureProtocol';
import { MonoChunker } from './monoChunker';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

/** Post roughly every 20 ms rather than every 128-sample render quantum. */
const CHUNK_SECONDS = 0.02;

class MonoCaptureProcessor extends AudioWorkletProcessor {
  // Each chunk is transferred, not copied; the chunker starts a new one after each post.
  private readonly chunker = new MonoChunker(
    Math.max(128, Math.round(sampleRate * CHUNK_SECONDS)),
    (chunk) => this.port.postMessage(chunk, [chunk.buffer]),
  );

  process(inputs: Float32Array[][]): boolean {
    const channels = inputs[0];
    if (channels) this.chunker.push(channels);
    return true;
  }
}

registerProcessor(CAPTURE_PROCESSOR_NAME, MonoCaptureProcessor);
