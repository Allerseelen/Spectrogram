import { describe, expect, it } from 'vitest';
import { computeSpectrogram } from '../dsp/spectrogram';
import { NARROWBAND } from '../dsp/analysisSettings';
import { DEFAULT_FREQUENCY_AXIS, frequencyTicks, frequencyToUnit, type FrequencyAxis } from './frequencyAxis';
import { formatReadout, readoutAt, type ReadoutPlot } from './readout';

const PLOT: ReadoutPlot = { width: 1000, height: 400, startS: 0, endS: 10, frequencyAxis: DEFAULT_FREQUENCY_AXIS };

describe('readoutAt', () => {
  it('reads time in seconds across the shown time view', () => {
    expect(readoutAt(null, PLOT, 0, 200)?.timeS).toBe(0);
    expect(readoutAt(null, PLOT, 250, 200)?.timeS).toBeCloseTo(2.5, 10);
    expect(readoutAt(null, PLOT, 1000, 200)?.timeS).toBeCloseTo(10, 10);
    expect(readoutAt(null, { ...PLOT, startS: 2, endS: 4 }, 500, 200)?.timeS).toBeCloseTo(3, 10);
  });

  it('reads frequency in Hz from the bottom (min) to the top (max) of a linear axis', () => {
    expect(readoutAt(null, PLOT, 500, 400)?.frequencyHz).toBeCloseTo(20, 6);
    expect(readoutAt(null, PLOT, 500, 0)?.frequencyHz).toBeCloseTo(10000, 6);
    expect(readoutAt(null, PLOT, 500, 200)?.frequencyHz).toBeCloseTo(5010, 6);
  });

  it('reads frequency on a log axis: the middle of 100 Hz - 10 kHz is 1 kHz', () => {
    const log: ReadoutPlot = { ...PLOT, frequencyAxis: { scale: 'log', minHz: 100, maxHz: 10000 } };
    expect(readoutAt(null, log, 500, 200)?.frequencyHz).toBeCloseTo(1000, 6);
  });

  it.each(['linear', 'log', 'bark', 'mel'] as const)('reads the labelled frequency at every %s axis tick', (scale) => {
    const axis: FrequencyAxis = { scale, minHz: 20, maxHz: 8000 };
    const plot: ReadoutPlot = { ...PLOT, frequencyAxis: axis };
    const ticks = frequencyTicks(axis, plot.height);
    expect(ticks.length).toBeGreaterThan(2);
    for (const tick of ticks) {
      const y = plot.height * (1 - tick.unit); // where TrackView draws the label
      expect(readoutAt(null, plot, 500, y)?.frequencyHz).toBeCloseTo(tick.value, 6);
    }
  });

  it('gives no readout outside the plot (over the axes or margins)', () => {
    expect(readoutAt(null, PLOT, -1, 200)).toBeNull();
    expect(readoutAt(null, PLOT, 1001, 200)).toBeNull();
    expect(readoutAt(null, PLOT, 500, -1)).toBeNull();
    expect(readoutAt(null, PLOT, 500, 401)).toBeNull();
  });

  it('is shown as seconds to the millisecond, whole Hz, and dB to a tenth', () => {
    expect(formatReadout({ timeS: 0.75, frequencyHz: 1000.4, levelDb: -6.04 })).toEqual(['0.750 s', '1000 Hz', '-6.0 dB']);
    expect(formatReadout({ timeS: 12.3456, frequencyHz: 99.6, levelDb: 3.25 })).toEqual(['12.346 s', '100 Hz', '3.3 dB']);
  });

  it('leaves the level out of the text where there is none', () => {
    expect(formatReadout({ timeS: 2, frequencyHz: 500, levelDb: null })).toEqual(['2.000 s', '500 Hz']);
  });

  describe('level', () => {
    // 1.5 s Recording: silence, then a 1 kHz sine of amplitude 0.5 (about -6 dB) from 0.5 s to 1 s, then silence.
    const SR = 48000;
    const samples = new Float32Array(Math.round(1.5 * SR));
    for (let n = 0.5 * SR; n < 1.0 * SR; n++) samples[n] = 0.5 * Math.sin((2 * Math.PI * 1000 * n) / SR);
    const spec = computeSpectrogram(samples, SR, NARROWBAND);
    const plot: ReadoutPlot = { width: 300, height: 400, startS: 0, endS: 3, frequencyAxis: DEFAULT_FREQUENCY_AXIS };
    const xAt = (s: number) => (s / 3) * plot.width;
    const yAt = (hz: number) => plot.height * (1 - frequencyToUnit(plot.frequencyAxis, hz));

    it('reads the level in dB of the Spectrogram under the cursor', () => {
      const level = readoutAt(spec, plot, xAt(0.75), yAt(1000))?.levelDb ?? NaN;
      expect(level).toBeGreaterThan(-7);
      expect(level).toBeLessThan(-5.5);
    });

    it('reads far lower away from the tone, in time or in frequency', () => {
      expect(readoutAt(spec, plot, xAt(0.25), yAt(1000))?.levelDb ?? NaN).toBeLessThan(-60);
      expect(readoutAt(spec, plot, xAt(0.75), yAt(4000))?.levelDb ?? NaN).toBeLessThan(-40);
    });

    it('has no level where nothing was recorded: past the end, above Nyquist, or with no Spectrogram', () => {
      expect(readoutAt(spec, plot, xAt(2), yAt(1000))?.levelDb).toBeNull();
      const wide: ReadoutPlot = { ...plot, frequencyAxis: { scale: 'linear', minHz: 20, maxHz: 30000 } };
      expect(readoutAt(spec, wide, xAt(0.75), 0)?.levelDb).toBeNull();
      expect(readoutAt(null, plot, xAt(0.75), yAt(1000))?.levelDb).toBeNull();
    });
  });
});
