import synthWorkletUrl from './synth.worklet.ts?worker&url';
import { analysisDecimation, type SynthSettings } from './engine';
import { SYNTH_PROCESSOR_NAME, type SynthCommand, type SynthEvent } from './synthProtocol';

export interface SynthOutputListener {
  /** Called once, before any audio, with the sample rate of what `audio` delivers. */
  opened(sampleRate: number): void;
  /** The sound as it is played (at a lower sample rate that keeps all of it), about every 20 ms. `limiterDb` is 0 unless the limiter lowers the sound. */
  audio(samples: Float32Array, limiterDb: number): void;
}

/** Plays the vowel synthesizer through the speakers and hands back the same samples. */
export class SynthOutput {
  private context: AudioContext | null = null;
  private node: Promise<AudioWorkletNode> | null = null;
  private playing = false;

  constructor(private settings: SynthSettings, private readonly listener: SynthOutputListener) {}

  /** Start the sound. Call it from a click or key press: browsers block audio otherwise. */
  async start(): Promise<void> {
    this.playing = true;
    try {
      const node = await (this.node ??= this.open());
      if (!this.playing) return; // stopped while the audio device was opening
      await this.context!.resume();
      if (this.playing) this.send(node, { type: 'playing', playing: true });
    } catch (err) {
      this.playing = false;
      this.node = null;
      void this.context?.close().catch(() => {});
      this.context = null;
      throw err;
    }
  }

  /** Fade the sound out. */
  async stop(): Promise<void> {
    this.playing = false;
    if (this.node) this.send(await this.node, { type: 'playing', playing: false });
  }

  update(settings: SynthSettings): void {
    this.settings = settings;
    void this.node?.then((node) => this.send(node, { type: 'settings', settings }), () => {});
  }

  private async open(): Promise<AudioWorkletNode> {
    const context = new AudioContext();
    this.context = context;
    await context.audioWorklet.addModule(synthWorkletUrl);
    const node = new AudioWorkletNode(context, SYNTH_PROCESSOR_NAME, { numberOfInputs: 0, outputChannelCount: [1] });
    node.port.onmessage = (e: MessageEvent<SynthEvent>) => {
      if (e.data.type === 'audio') this.listener.audio(e.data.samples, e.data.limiterDb);
      else if (!this.playing) void context.suspend(); // free the audio device while silent
    };
    this.send(node, { type: 'settings', settings: this.settings });
    node.connect(context.destination);
    this.listener.opened(context.sampleRate / analysisDecimation(context.sampleRate));
    return node;
  }

  private send(node: AudioWorkletNode, command: SynthCommand): void {
    node.port.postMessage(command);
  }
}
