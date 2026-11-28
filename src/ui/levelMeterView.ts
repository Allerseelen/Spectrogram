import { InputLevelMeter } from '../audio/inputLevel';

/**
 * The live input level meter with clipping indicator, shown while recording
 * (SPEC §2). Feed it captured chunks with `push`; it animates between
 * `start` and `stop` and is hidden otherwise.
 */
export class LevelMeterView {
  readonly element: HTMLElement;
  private readonly meter = new InputLevelMeter();
  private readonly bar: HTMLElement;
  private readonly clip: HTMLElement;
  private frame = 0;

  constructor() {
    this.element = document.createElement('div');
    this.element.className = 'level-meter';
    this.element.hidden = true;
    this.element.setAttribute('role', 'meter');
    this.element.setAttribute('aria-label', 'Input level');
    this.element.setAttribute('aria-valuemin', '-60');
    this.element.setAttribute('aria-valuemax', '0');
    const track = document.createElement('div');
    track.className = 'level-meter-track';
    this.bar = document.createElement('div');
    this.bar.className = 'level-meter-bar';
    track.append(this.bar);
    this.clip = document.createElement('span');
    this.clip.className = 'level-meter-clip';
    this.clip.textContent = 'CLIP';
    this.clip.title = 'The input is clipping: move back from the microphone or speak more softly';
    this.element.append(track, this.clip);
  }

  push(samples: Float32Array): void {
    this.meter.push(samples, performance.now());
  }

  start(): void {
    this.meter.reset();
    this.element.hidden = false;
    if (this.frame === 0) this.animate();
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.element.hidden = true;
  }

  private animate(): void {
    const { levelDbfs, fraction, clipping } = this.meter.reading(performance.now());
    this.bar.style.width = `${(fraction * 100).toFixed(1)}%`;
    this.clip.classList.toggle('active', clipping);
    this.element.classList.toggle('clipping', clipping);
    this.element.setAttribute('aria-valuenow', Number.isFinite(levelDbfs) ? levelDbfs.toFixed(0) : '-60');
    this.frame = requestAnimationFrame(() => this.animate());
  }
}
