/**
 * Collects mono samples for one Recording, up to a maximum duration (the
 * Time Span). Anything beyond the maximum is dropped.
 */
export class RecordingBuffer {
  readonly sampleRate: number;
  readonly capacity: number;
  private readonly data: Float32Array;
  private length = 0;

  constructor(sampleRate: number, maxSeconds: number) {
    this.sampleRate = sampleRate;
    this.capacity = Math.round(sampleRate * maxSeconds);
    this.data = new Float32Array(this.capacity);
  }

  get isFull(): boolean { return this.length >= this.capacity; }
  get durationS(): number { return this.length / this.sampleRate; }

  /** Store as much of `chunk` as fits; returns the part that was stored. */
  append(chunk: Float32Array): Float32Array {
    const take = Math.min(chunk.length, this.capacity - this.length);
    const accepted = chunk.subarray(0, take);
    this.data.set(accepted, this.length);
    this.length += take;
    return accepted;
  }

  /** The recorded samples so far (a copy). */
  samples(): Float32Array {
    return this.data.slice(0, this.length);
  }
}
