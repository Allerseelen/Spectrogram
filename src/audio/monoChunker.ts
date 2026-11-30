/**
 * Down-mixes render quanta to mono and hands them out in fixed-length
 * chunks. Each emitted chunk is a fresh Float32Array that the receiver may
 * keep or transfer (detach); the chunker never touches it again.
 */
export class MonoChunker {
  private buffer: Float32Array;
  private filled = 0;

  constructor(
    private readonly chunkLength: number,
    private readonly emit: (chunk: Float32Array) => void,
  ) {
    this.buffer = new Float32Array(chunkLength);
  }

  /** Add one render quantum (one array per channel, all the same length). */
  push(channels: readonly Float32Array[]): void {
    if (channels.length === 0) return;
    const frames = channels[0].length;
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels.length; c++) sum += channels[c][i];
      this.buffer[this.filled++] = sum / channels.length;
      if (this.filled === this.chunkLength) {
        this.emit(this.buffer);
        // Not this.buffer.length: the receiver may have detached it (length 0).
        this.buffer = new Float32Array(this.chunkLength);
        this.filled = 0;
      }
    }
  }
}
