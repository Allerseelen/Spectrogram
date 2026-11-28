/** A sample at or above this magnitude counts as clipped (mic samples are in [-1, 1]). */
export const CLIP_THRESHOLD = 0.999;
/** How long the clipping indicator stays on after the last clipped sample. */
export const CLIP_HOLD_MS = 1000;
/** The meter's scale runs from this level (empty) up to 0 dBFS (full). */
export const METER_FLOOR_DBFS = -60;
/** How fast the shown level falls back after a loud input, in dB per second. */
const RELEASE_DB_PER_S = 20;

export interface InputLevelReading {
  /** Shown input level in dB re full scale (0 dBFS = a sample of magnitude 1). */
  readonly levelDbfs: number;
  /** The level as a fraction of the meter (0 at METER_FLOOR_DBFS or below, 1 at 0 dBFS). */
  readonly fraction: number;
  /** True while any sample in the last CLIP_HOLD_MS reached CLIP_THRESHOLD. */
  readonly clipping: boolean;
}

/**
 * The live input level meter with clipping indicator (SPEC §2), DOM-free.
 * Feed it captured chunks with `push`, read it on each animation frame.
 * The level is the peak sample of the latest chunk; it rises instantly and
 * falls back at a fixed rate so it is readable rather than flickering.
 */
export class InputLevelMeter {
  private latestDb = -Infinity;
  private heldDb = -Infinity;
  private heldAtMs = 0;
  private lastClipMs = -Infinity;

  push(samples: Float32Array, nowMs: number): void {
    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const magnitude = Math.abs(samples[i]);
      if (magnitude > peak) peak = magnitude;
    }
    if (peak >= CLIP_THRESHOLD) this.lastClipMs = nowMs;
    const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
    if (db >= this.shownDb(nowMs)) {
      this.heldDb = db;
      this.heldAtMs = nowMs;
    }
    this.latestDb = db;
  }

  reading(nowMs: number): InputLevelReading {
    const levelDbfs = this.shownDb(nowMs);
    const fraction = Number.isFinite(levelDbfs)
      ? Math.min(1, Math.max(0, (levelDbfs - METER_FLOOR_DBFS) / -METER_FLOOR_DBFS))
      : 0;
    return { levelDbfs, fraction, clipping: nowMs - this.lastClipMs < CLIP_HOLD_MS };
  }

  reset(): void {
    this.latestDb = -Infinity;
    this.heldDb = -Infinity;
    this.heldAtMs = 0;
    this.lastClipMs = -Infinity;
  }

  private shownDb(nowMs: number): number {
    const released = this.heldDb - (RELEASE_DB_PER_S * Math.max(0, nowMs - this.heldAtMs)) / 1000;
    return Math.max(this.latestDb, released);
  }
}
