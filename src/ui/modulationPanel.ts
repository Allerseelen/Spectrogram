import type { Recording } from '../audio/recorder';
import type { ModulationPreview } from '../playback/modulationPreview';
import { F0_SHIFT, formatCents } from '../modulation/sliders';
import type { Stack } from '../stack/stack';

/**
 * The modulation panel (SPEC §9): acts on the Selected Track and is hidden
 * while no Track is selected. Moving the F0 Shift slider creates nothing;
 * Preview plays the Selected Track's Recording with the shift applied.
 */
export class ModulationPanel {
  readonly element: HTMLElement;
  private readonly title: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly value: HTMLOutputElement;
  private readonly previewButton: HTMLButtonElement;
  private readonly message: HTMLElement;
  private recording: Recording | null;

  /** `beforePreview` runs as a Preview starts (e.g. to stop Track playback). */
  constructor(
    private readonly stack: Stack,
    private readonly preview: ModulationPreview,
    private readonly beforePreview: () => void = () => {},
  ) {
    this.recording = stack.selectedTrack?.recording ?? null;
    this.element = document.createElement('section');
    this.element.className = 'modulation-panel';
    this.element.setAttribute('aria-label', 'Modulation');

    this.title = document.createElement('h2');
    this.title.className = 'modulation-title';

    const { min, max, normalZone: [zoneLow, zoneHigh] } = F0_SHIFT;
    const label = document.createElement('label');
    label.className = 'modulation-slider';
    label.textContent = 'F0 Shift';
    const track = document.createElement('span');
    track.className = 'slider-track';
    const zone = document.createElement('span');
    zone.className = 'slider-zone';
    zone.title = `Normal speech: ${formatCents(zoneLow)} to ${formatCents(zoneHigh)}`;
    zone.style.left = `${((zoneLow - min) / (max - min)) * 100}%`;
    zone.style.width = `${((zoneHigh - zoneLow) / (max - min)) * 100}%`;
    this.slider = document.createElement('input');
    this.slider.type = 'range';
    this.slider.min = String(min);
    this.slider.max = String(max);
    this.slider.step = '1';
    this.slider.value = String(F0_SHIFT.default);
    const ticks = document.createElement('datalist');
    ticks.id = 'f0-shift-ticks';
    for (const v of [min, zoneLow, 0, zoneHigh, max]) ticks.append(new Option(formatCents(v), String(v)));
    this.slider.setAttribute('list', ticks.id);
    const scale = document.createElement('span');
    scale.className = 'slider-scale';
    scale.innerHTML = `<span>${formatCents(min)}</span><span class="slider-zone-label">normal speech ${formatCents(zoneLow)} to ${formatCents(zoneHigh)}</span><span>${formatCents(max)}</span>`;
    track.append(zone, this.slider, ticks, scale);
    this.value = document.createElement('output');
    this.value.className = 'modulation-value';
    label.append(track, this.value);

    this.previewButton = document.createElement('button');
    this.previewButton.type = 'button';
    this.previewButton.className = 'preview-button';
    this.message = document.createElement('span');
    this.message.className = 'modulation-message';
    this.message.setAttribute('role', 'status');

    this.element.append(this.title, label, this.previewButton, this.message);

    this.slider.addEventListener('input', () => this.refresh());
    this.slider.addEventListener('dblclick', () => { this.slider.value = String(F0_SHIFT.default); this.refresh(); });
    this.previewButton.addEventListener('click', () => this.togglePreview());
    preview.onChange(() => this.refresh());
    preview.onError((err) => { this.message.textContent = `Preview failed: ${err.message}`; });
    stack.subscribe((e) => {
      // A Preview belongs to the Selected Track's current Recording.
      const recording = this.stack.selectedTrack?.recording ?? null;
      if (e.type === 'selection-changed' || e.type === 'recording-changed' || recording !== this.recording) {
        this.preview.stop();
      }
      this.recording = recording;
      this.refresh();
    });
    this.refresh();
  }

  /** Stop the Preview (Esc). */
  stop(): void {
    this.preview.stop();
  }

  private get cents(): number {
    return Number(this.slider.value);
  }

  private togglePreview(): void {
    const recording = this.stack.selectedTrack?.recording;
    if (this.preview.state !== 'idle' || !recording) {
      this.preview.stop();
      return;
    }
    this.message.textContent = '';
    this.beforePreview();
    this.preview.preview(recording, { f0ShiftCents: this.cents });
  }

  private refresh(): void {
    const track = this.stack.selectedTrack;
    this.element.hidden = track === null;
    this.title.textContent = track ? `Modulation: ${track.name}` : 'Modulation';
    this.value.textContent = formatCents(this.cents);
    const state = this.preview.state;
    this.previewButton.textContent = state === 'computing' ? 'Computing…' : state === 'playing' ? 'Stop' : 'Preview';
    this.previewButton.disabled = state === 'idle' && (!track?.recording || this.stack.recordingTrack !== null);
  }
}
