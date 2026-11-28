import captureWorkletUrl from './capture.worklet.ts?worker&url';
import { CAPTURE_PROCESSOR_NAME } from './captureProtocol';

/**
 * getUserMedia constraints for speech analysis (SPEC §2): browser speech
 * processing off, because it alters the speech spectrum; mono; and no
 * sampleRate constraint, so the device's native rate is used.
 */
export function microphoneConstraints(): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
    video: false,
  };
}

/** A live microphone capture. Call `close` to release the device. */
export interface MicrophoneCapture {
  readonly sampleRate: number;
  /**
   * True only if the browser confirms all three processing features are off.
   * `false` constraints are ideals and may be ignored silently, and some
   * browsers do not report every setting, which also counts as not confirmed.
   */
  readonly processingOff: boolean;
  close(): Promise<void>;
}

/**
 * Open the microphone and deliver mono Float32 chunks to `onChunk` as they
 * are captured. The AudioContext runs at the input track's native sample
 * rate when the browser reports it, so no resampling happens.
 */
export async function openMicrophone(onChunk: (samples: Float32Array) => void): Promise<MicrophoneCapture> {
  // Browsers hide the microphone API on insecure (plain http) pages.
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('No microphone API on this page', 'NotSupportedError');
  }
  const stream = await navigator.mediaDevices.getUserMedia(microphoneConstraints());
  const track = stream.getAudioTracks()[0];
  const nativeRate = track?.getSettings().sampleRate;
  let context: AudioContext;
  try {
    context = nativeRate ? new AudioContext({ sampleRate: nativeRate }) : new AudioContext();
  } catch {
    context = new AudioContext();
  }
  try {
    await context.audioWorklet.addModule(captureWorkletUrl);
    const source = context.createMediaStreamSource(stream);
    // channelCount 1 + 'explicit' makes the engine down-mix any stereo input.
    const node = new AudioWorkletNode(context, CAPTURE_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(e.data);
    // A silent path to the destination keeps the graph pulled in every browser.
    const mute = new GainNode(context, { gain: 0 });
    source.connect(node).connect(mute).connect(context.destination);
    if (context.state === 'suspended') await context.resume();

    const settings = track?.getSettings() ?? {};
    return {
      sampleRate: context.sampleRate,
      processingOff:
        settings.echoCancellation === false && settings.noiseSuppression === false && settings.autoGainControl === false,
      async close() {
        node.port.onmessage = null;
        source.disconnect();
        node.disconnect();
        mute.disconnect();
        for (const t of stream.getTracks()) t.stop();
        await context.close();
      },
    };
  } catch (err) {
    for (const t of stream.getTracks()) t.stop();
    await context.close();
    throw err;
  }
}
