import { SETTING_RANGES, allowedRange, lengthScale, type SettingId, type SynthSettings } from './engine';
import { formatNumber } from './text';

export interface SettingControlSpec {
  readonly id: SettingId;
  readonly name: string;
  readonly unit: string;
  /** Change for one arrow key press, and for Page Up or Page Down. */
  readonly step: number;
  readonly bigStep: number;
  readonly digits: number;
  /** Equal distances on the slider are equal ratios. */
  readonly logarithmic?: boolean;
  /** A formant frequency: stored at the reference length, shown as heard. */
  readonly formant?: boolean;
  /** A range marked on the slider. */
  readonly typical?: { readonly min: number; readonly max: number; readonly label: string };
}

const SLIDER_STEPS = 1000;

/** A slider, a number field, and a unit for one setting. */
export class SettingControl {
  readonly element = document.createElement('div');
  private readonly slider = document.createElement('input');
  private readonly field = document.createElement('input');
  private settings!: SynthSettings;

  constructor(
    private readonly spec: SettingControlSpec,
    /** Ask for a new value (as stored in the settings); the page answers with `show`. */
    private readonly change: (id: SettingId, value: number) => void,
  ) {
    const { name, unit, step, bigStep, typical } = spec;
    this.element.className = 'setting-control';

    const label = document.createElement('label');
    label.textContent = name;
    label.htmlFor = `slider-${spec.id}`;

    this.slider.type = 'range';
    this.slider.id = label.htmlFor;
    this.slider.min = '0';
    this.slider.max = String(SLIDER_STEPS);
    this.slider.addEventListener('input', () => this.request(this.fromUnit(this.slider.valueAsNumber / SLIDER_STEPS)));
    // Arrow keys change the value by a round amount rather than by a slider position.
    this.slider.addEventListener('keydown', (e) => {
      const direction: Record<string, number> = {
        ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: bigStep, PageDown: -bigStep,
      };
      const delta = direction[e.key];
      if (delta === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.request(this.shown() + delta);
    });

    const track = document.createElement('span');
    track.className = 'setting-track';
    if (typical) {
      const zone = document.createElement('span');
      zone.className = 'setting-zone';
      zone.style.setProperty('--from', String(this.toUnit(typical.min)));
      zone.style.setProperty('--to', String(this.toUnit(typical.max)));
      const text = document.createElement('span');
      text.textContent = typical.label;
      zone.append(text);
      track.append(zone);
    }
    track.append(this.slider);

    this.field.type = 'number';
    this.field.step = String(step);
    this.field.setAttribute('aria-label', `${name} (${unit})`);
    this.field.addEventListener('change', () => this.request(this.field.valueAsNumber));

    const unitText = document.createElement('span');
    unitText.className = 'setting-unit';
    unitText.textContent = unit;
    this.element.append(label, track, this.field, unitText);
  }

  show(settings: SynthSettings): void {
    this.settings = settings;
    const { id, unit, digits } = this.spec;
    const value = this.shown();
    this.slider.value = String(Math.round(this.toUnit(settings[id]) * SLIDER_STEPS));
    this.slider.setAttribute('aria-valuetext', `${formatNumber(value, digits)} ${unit}`);
    const { min, max } = allowedRange(settings, id);
    this.field.min = (min * this.factor()).toFixed(digits);
    this.field.max = (max * this.factor()).toFixed(digits);
    this.field.value = String(Number(value.toFixed(digits)));
  }

  /** From the stored value to the one shown. */
  private factor(): number {
    return this.spec.formant ? lengthScale(this.settings.tractLengthCm) : 1;
  }

  private shown(): number {
    return this.settings[this.spec.id] * this.factor();
  }

  /** Ask for a value given as it is shown, rounded to what can be shown. */
  private request(shown: number): void {
    if (Number.isFinite(shown)) this.change(this.spec.id, Number(shown.toFixed(this.spec.digits)) / this.factor());
    this.show(this.settings); // put back a value that was refused or limited
  }

  /** Position on the slider (0 to 1) of a stored value. */
  private toUnit(value: number): number {
    const { min, max } = SETTING_RANGES[this.spec.id];
    return this.spec.logarithmic ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min);
  }

  /** The value shown at a position on the slider. */
  private fromUnit(unit: number): number {
    const { min, max } = SETTING_RANGES[this.spec.id];
    return (this.spec.logarithmic ? min * (max / min) ** unit : min + unit * (max - min)) * this.factor();
  }
}
