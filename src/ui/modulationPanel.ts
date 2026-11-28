import type { Recording } from '../audio/recorder';
import type { ModulationParams } from '../modulation/modulate';
import type { ModulationPreview } from '../playback/modulationPreview';
import {
  F0_SHIFT,
  FORMANT_SCALE,
  formatCents,
  formatScale,
  positionToScale,
  scaleToPosition,
  type SliderSpec,
} from '../modulation/sliders';
import { derivationFrom, slidersOnSelect } from '../stack/derivedTrack';
import type { Stack } from '../stack/stack';
import type { ApplyModulation } from './applyModulation';

/**
 * The modulation panel (SPEC §9): acts on the Selected Track and is hidden
 * while no Track is selected. Moving the F0 Shift and Formant Dispersion
 * Scale sliders creates nothing; Preview plays the modulated audio; Apply
 * adds it as a Derived Track. Both start from the original Recording
 * (ADR 0001), and selecting a Derived Track loads the slider values it was
 * made with.
 */
export class ModulationPanel {
  readonly element: HTMLElement;
  private readonly title: HTMLElement;
  private readonly f0Shift: ModulationSlider;
  private readonly formantScale: ModulationSlider;
  private readonly previewButton: HTMLButtonElement;
  private readonly applyButton: HTMLButtonElement;
  private applying = false;
  private readonly message: HTMLElement;
  private recording: Recording | null;

  /** `beforePreview` runs as a Preview starts (e.g. to stop Track playback). */
  constructor(
    private readonly stack: Stack,
    private readonly preview: ModulationPreview,
    private readonly beforePreview: () => void = () => {},
    private readonly apply: ApplyModulation | null = null,
  ) {
    this.recording = stack.selectedTrack?.recording ?? null;
    this.element = document.createElement('section');
    this.element.className = 'modulation-panel';
    this.element.setAttribute('aria-label', 'Modulation');

    this.title = document.createElement('h2');
    this.title.className = 'modulation-title';

    const { min: cMin, max: cMax } = F0_SHIFT;
    this.f0Shift = new ModulationSlider({
      label: 'F0 Shift',
      id: 'f0-shift',
      spec: F0_SHIFT,
      steps: cMax - cMin,
      toPosition: (c) => (c - cMin) / (cMax - cMin),
      fromPosition: (p) => Math.round(cMin + p * (cMax - cMin)),
      format: formatCents,
      ticks: [cMin, F0_SHIFT.normalZone[0], 0, F0_SHIFT.normalZone[1], cMax],
    });
    this.formantScale = new ModulationSlider({
      label: 'Formant Dispersion Scale',
      id: 'formant-scale',
      spec: FORMANT_SCALE,
      steps: 1000,
      toPosition: scaleToPosition,
      fromPosition: positionToScale,
      format: formatScale,
      ticks: [0.25, 0.5, FORMANT_SCALE.normalZone[0], 1, FORMANT_SCALE.normalZone[1], 2, 4],
    });

    this.previewButton = document.createElement('button');
    this.previewButton.type = 'button';
    this.previewButton.className = 'preview-button';
    this.applyButton = document.createElement('button');
    this.applyButton.type = 'button';
    this.applyButton.className = 'apply-button';
    this.applyButton.title = 'Add the modulated audio as a Derived Track below this Track';
    this.applyButton.hidden = apply === null;
    this.message = document.createElement('span');
    this.message.className = 'modulation-message';
    this.message.setAttribute('role', 'status');

    this.element.append(
      this.title, this.f0Shift.element, this.formantScale.element, this.previewButton, this.applyButton, this.message,
    );

    this.f0Shift.onInput = () => this.refresh();
    this.formantScale.onInput = () => this.refresh();
    this.previewButton.addEventListener('click', () => this.togglePreview());
    this.applyButton.addEventListener('click', () => void this.applySliders());
    preview.onChange(() => this.refresh());
    preview.onError((err) => { this.message.textContent = `Preview failed: ${err.message}`; });
    stack.subscribe((e) => {
      // A Preview belongs to the Selected Track's current Recording.
      const recording = this.stack.selectedTrack?.recording ?? null;
      if (e.type === 'selected-track-changed' || e.type === 'recording-changed' || recording !== this.recording) {
        this.preview.stop();
      }
      if (e.type === 'selected-track-changed') this.setSliders(slidersOnSelect(this.stack.selectedTrack, this.params));
      this.recording = recording;
      this.refresh();
    });
    this.refresh();
  }

  /** Stop the Preview (Esc). */
  stop(): void {
    this.preview.stop();
  }

  /** The sliders' current values. */
  private get params(): ModulationParams {
    return { f0ShiftCents: this.f0Shift.value, formantScale: this.formantScale.value };
  }

  private setSliders(params: ModulationParams): void {
    this.f0Shift.value = params.f0ShiftCents;
    this.formantScale.value = params.formantScale ?? FORMANT_SCALE.default;
  }

  private async applySliders(): Promise<void> {
    const track = this.stack.selectedTrack;
    if (!this.apply || !track || this.applying) return;
    this.applying = true;
    this.message.textContent = '';
    this.refresh();
    try {
      await this.apply(track, this.params);
    } catch (err) {
      this.message.textContent = `Apply failed: ${(err as Error).message}`;
    } finally {
      this.applying = false;
      this.refresh();
    }
  }

  private togglePreview(): void {
    const track = this.stack.selectedTrack;
    const derivation = track && derivationFrom(track, this.params);
    if (this.preview.state !== 'idle' || !derivation) {
      this.preview.stop();
      return;
    }
    this.message.textContent = '';
    this.beforePreview();
    this.preview.preview(derivation.original, derivation.params);
  }

  private refresh(): void {
    const track = this.stack.selectedTrack;
    this.element.hidden = track === null;
    this.title.textContent = !track ? 'Modulation'
      : track.derivation ? `Modulation: ${track.name}, from the original "${track.derivation.originalName}"`
        : `Modulation: ${track.name}`;
    this.f0Shift.refresh();
    this.formantScale.refresh();
    const state = this.preview.state;
    this.previewButton.textContent = state === 'computing' ? 'Computing…' : state === 'playing' ? 'Stop' : 'Preview';
    const unavailable = !track?.recording || this.stack.recordingTrack !== null;
    this.previewButton.disabled = state === 'idle' && unavailable;
    this.applyButton.disabled = unavailable || this.applying;
    this.applyButton.textContent = this.applying ? 'Applying…' : 'Apply';
  }
}

interface SliderConfig {
  readonly label: string;
  readonly id: string;
  readonly spec: SliderSpec;
  /** Number of input steps from min to max. */
  readonly steps: number;
  /** Value to position along the slider, 0 to 1, and back. */
  readonly toPosition: (value: number) => number;
  readonly fromPosition: (position: number) => number;
  readonly format: (value: number) => string;
  readonly ticks: readonly number[];
}

/**
 * One labelled range input with the normal-speech zone shaded, a min / zone
 * / max scale under it and the formatted value beside it. Double-click
 * resets to the default.
 */
class ModulationSlider {
  readonly element: HTMLLabelElement;
  onInput: () => void = () => {};
  private readonly input: HTMLInputElement;
  private readonly output: HTMLOutputElement;

  constructor(private readonly config: SliderConfig) {
    const { label, id, spec, steps, format, ticks } = config;
    const [zoneLow, zoneHigh] = spec.normalZone.map(config.toPosition);
    const zoneText = `${format(spec.normalZone[0])} to ${format(spec.normalZone[1])}`;
    this.element = document.createElement('label');
    this.element.className = 'modulation-slider';
    this.element.textContent = label;
    const track = document.createElement('span');
    track.className = 'slider-track';
    const zone = document.createElement('span');
    zone.className = 'slider-zone';
    zone.title = `Normal speech: ${zoneText}`;
    zone.style.left = `${zoneLow * 100}%`;
    zone.style.width = `${(zoneHigh - zoneLow) * 100}%`;
    this.input = document.createElement('input');
    this.input.type = 'range';
    this.input.min = '0';
    this.input.max = String(steps);
    this.input.step = '1';
    const list = document.createElement('datalist');
    list.id = `${id}-ticks`;
    for (const v of ticks) list.append(new Option(format(v), String(Math.round(config.toPosition(v) * steps))));
    this.input.setAttribute('list', list.id);
    const scale = document.createElement('span');
    scale.className = 'slider-scale';
    scale.innerHTML = `<span>${format(spec.min)}</span><span class="slider-zone-label">normal speech ${zoneText}</span><span>${format(spec.max)}</span>`;
    track.append(zone, this.input, list, scale);
    this.output = document.createElement('output');
    this.output.className = 'modulation-value';
    this.element.append(track, this.output);
    this.value = spec.default;

    this.input.addEventListener('input', () => this.onInput());
    this.input.addEventListener('dblclick', () => { this.value = spec.default; this.onInput(); });
  }

  get value(): number {
    return this.config.fromPosition(Number(this.input.value) / this.config.steps);
  }

  set value(v: number) {
    this.input.value = String(Math.round(this.config.toPosition(v) * this.config.steps));
    this.refresh();
  }

  refresh(): void {
    const v = this.value;
    this.output.textContent = this.config.format(v);
    // The input's own value is a position; screen readers get the real one.
    this.input.setAttribute('aria-valuetext', this.config.format(v));
  }
}
