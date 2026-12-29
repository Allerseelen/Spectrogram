/// <reference lib="es2022" />
// AudioWorklet that runs the vowel synthesizer. It sends the same samples to
// the speakers and, in chunks, to the main thread for the spectrogram.
// Bundled separately via `?worker&url`; import only DOM-free modules.
import { MonoChunker } from '../audio/monoChunker';
import { DEFAULT_SETTINGS, VowelSynthesizer, analysisDecimation } from './engine';
import { SYNTH_PROCESSOR_NAME, type SynthCommand, type SynthEvent } from './synthProtocol';

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

const CHUNK_SECONDS = 0.02;
/** Silence sent after the fade, so that the end of the sound reaches the spectrogram. */
const TAIL_SECONDS = 0.15;

const DECIMATION = analysisDecimation(sampleRate);

class VowelSynthesizerProcessor extends AudioWorkletProcessor {
  private readonly synth = new VowelSynthesizer(sampleRate, DEFAULT_SETTINGS);
  private readonly chunker = new MonoChunker(Math.round((sampleRate / DECIMATION) * CHUNK_SECONDS), (samples) =>
    this.send({ type: 'audio', samples, limiterDb: this.synth.limiterDb }, [samples.buffer]));
  /** Samples of silence left to send; null while playing. */
  private tail: number | null = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<SynthCommand>) => {
      if (e.data.type === 'settings') {
        this.synth.update(e.data.settings);
      } else {
        this.synth.setPlaying(e.data.playing);
        this.tail = e.data.playing ? null : TAIL_SECONDS * sampleRate;
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const channel = outputs[0]?.[0];
    if (!channel) return true;
    this.synth.render(channel);
    if (this.tail === 0) return true;
    // Render quanta are 128 samples, a multiple of every decimation.
    this.chunker.push([channel.filter((_sample, i) => i % DECIMATION === 0)]);
    if (this.tail !== null && this.synth.silent) {
      this.tail = Math.max(0, this.tail - channel.length);
      if (this.tail === 0) this.send({ type: 'silent' });
    }
    return true;
  }

  private send(event: SynthEvent, transfer: Transferable[] = []): void {
    this.port.postMessage(event, transfer);
  }
}

registerProcessor(SYNTH_PROCESSOR_NAME, VowelSynthesizerProcessor);
