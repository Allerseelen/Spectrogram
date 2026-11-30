import { describe, expect, it } from 'vitest';
import { MonoChunker } from './monoChunker';

const quantum = (start: number, length = 128) =>
  Float32Array.from({ length }, (_, i) => start + i);

describe('MonoChunker', () => {
  it('keeps emitting full chunks when the receiver transfers each one', () => {
    const received: Float32Array[] = [];
    // Like AudioWorklet port.postMessage(chunk, [chunk.buffer]): the chunk is detached.
    const chunker = new MonoChunker(300, (chunk) => {
      received.push(structuredClone(chunk, { transfer: [chunk.buffer] }));
    });
    for (let q = 0; q < 10; q++) chunker.push([quantum(q * 128)]);
    expect(received.map((c) => c.length)).toEqual([300, 300, 300, 300]);
    expect(Array.from(received[1].subarray(0, 3))).toEqual([300, 301, 302]);
  });

  it('averages channels to mono', () => {
    const received: Float32Array[] = [];
    const chunker = new MonoChunker(4, (chunk) => received.push(chunk));
    chunker.push([Float32Array.of(1, 1, 1, 1), Float32Array.of(3, -1, 0, 1)]);
    expect(Array.from(received[0])).toEqual([2, 0, 0.5, 1]);
  });

  it('ignores an input with no channels', () => {
    const received: Float32Array[] = [];
    const chunker = new MonoChunker(4, (chunk) => received.push(chunk));
    chunker.push([]);
    expect(received).toEqual([]);
  });
});
