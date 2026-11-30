/**
 * Longest Recording, in seconds (SPEC §2, §8). Recording otherwise runs
 * until Stop; this keeps a forgotten recording from filling memory.
 * Imported files are cut to the same length.
 */
export const MAX_RECORDING_S = 300;

/**
 * Collects mono samples for one Recording as they are captured, up to
 * `maxSeconds` (the 5-minute safety limit by default). Anything beyond that
 * is dropped. Storage grows chunk by chunk rather than being reserved up
 * front for the whole limit.
 */
export class RecordingBuffer {
  readonly sampleRate: number;
  readonly capacity: number;
  private readonly chunks: Float32Array[] = [];
  private length = 0;

  constructor(sampleRate: number, maxSeconds = MAX_RECORDING_S) {
    this.sampleRate = sampleRate;
    this.capacity = Math.round(sampleRate * maxSeconds);
  }

  get isFull(): boolean { return this.length >= this.capacity; }
  get durationS(): number { return this.length / this.sampleRate; }

  /** Store (a copy of) as much of `chunk` as fits; returns the stored part. */
  append(chunk: Float32Array): Float32Array {
    const take = Math.min(chunk.length, this.capacity - this.length);
    if (take <= 0) return chunk.subarray(0, 0);
    const accepted = chunk.slice(0, take);
    this.chunks.push(accepted);
    this.length += take;
    return accepted;
  }

  /** The recorded samples so far, as one new array. */
  samples(): Float32Array {
    const out = new Float32Array(this.length);
    let at = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, at);
      at += chunk.length;
    }
    return out;
  }
}
