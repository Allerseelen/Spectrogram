import { NARROWBAND, WIDEBAND } from '../dsp/analysisSettings';
import aboutHtml from './about.html?raw';
import {
  DEFAULT_SETTINGS,
  REFERENCE_VOWELS,
  snapshot,
  withSetting,
  type ReferenceVowel,
  type SettingId,
  type Snapshot,
  type SynthSettings,
} from './engine';
import { PanelsView } from './panelsView';
import { SettingControl, type SettingControlSpec } from './settingControl';
import { SynthOutput } from './synthOutput';
import { closestVowelText, formatNumber, summaryText } from './text';
import { VowelChartView } from './vowelChartView';

const SOURCE_CONTROLS: readonly SettingControlSpec[] = [
  { id: 'intensityDb', name: 'Sound intensity', unit: 'dB', step: 1, bigStep: 5, digits: 1 },
  { id: 'f0Hz', name: 'F0', unit: 'Hz', step: 1, bigStep: 10, digits: 0, logarithmic: true },
  {
    id: 'tiltDbPerOctave', name: 'Spectral tilt', unit: 'dB per octave', step: 0.5, bigStep: 3, digits: 1,
    typical: { min: 6, max: 12, label: 'typical' },
  },
];
const FILTER_CONTROLS: readonly SettingControlSpec[] = [
  { id: 'tractLengthCm', name: 'Vocal tract length', unit: 'cm', step: 0.1, bigStep: 1, digits: 1 },
  { id: 'f1RefHz', name: 'F1', unit: 'Hz', step: 10, bigStep: 100, digits: 0, formant: true },
  { id: 'f2RefHz', name: 'F2', unit: 'Hz', step: 10, bigStep: 100, digits: 0, formant: true },
];

/** How long a control must rest before screen readers hear the new state. */
const ANNOUNCE_DELAY_MS = 700;
/** Say that the limiter is lowering the sound once it does so by this much. */
const LIMITER_NOTICE_DB = 0.5;

/** The Source-Filter Tool: holds the settings, and passes them to the sound and the views. */
export function createSourceFilterPage(root: HTMLElement): void {
  let settings: SynthSettings = DEFAULT_SETTINGS;
  let state: Snapshot = snapshot(settings);
  let playing = false;
  let paused = false;
  let limiterDb = 0;

  const panels = new PanelsView(NARROWBAND);
  const chart = new VowelChartView();
  const output = new SynthOutput(settings, {
    opened: (sampleRate) => { panels.open(sampleRate); redraw(); },
    audio: (samples, limiter) => {
      panels.push(samples);
      if (Math.round(limiter) !== Math.round(limiterDb)) { limiterDb = limiter; showMessage(); }
      redraw();
    },
  });

  // Header
  const title = document.createElement('h1');
  title.textContent = 'Source-Filter Tool';
  const play = button('Start sound', togglePlaying);
  play.classList.add('play-button');
  const pause = button('Pause spectrogram', () => setPaused(!paused));
  const reset = button('Reset', resetAll);
  for (const b of [pause, reset]) b.classList.add('secondary');
  const mode = document.createElement('select');
  mode.append(new Option('Narrowband (40 ms)', 'narrowband'), new Option('Wideband (4 ms)', 'wideband'));
  mode.addEventListener('change', showMode);
  const modeLabel = document.createElement('label');
  modeLabel.className = 'setting';
  modeLabel.append('Analysis mode ', mode);
  const message = document.createElement('span');
  message.className = 'status';
  message.setAttribute('role', 'status');
  const header = element('header', 'tool-header', title, play, pause, reset, modeLabel, message);

  // Panels, vowel chart, and the closest vowel in words
  const closest = element('p', 'closest-vowel');
  const display = element('div', 'display', panels.canvas, chart.canvas);

  // Controls
  const controls = [...SOURCE_CONTROLS, ...FILTER_CONTROLS].map((spec) => new SettingControl(spec, setOne));
  const vowelButtons = REFERENCE_VOWELS.map((vowel) => {
    const b = button('', () => setVowel(vowel));
    b.className = 'vowel-button';
    b.append(element('span', 'vowel-symbol', `/${vowel.ipa}/`), ` ${vowel.word}`);
    b.setAttribute('aria-label', `/${vowel.ipa}/ ${vowel.word}`);
    return { vowel, button: b };
  });
  const vowels = group('Reference vowels (set F1 and F2)', vowelButtons.map((v) => v.button));
  vowels.classList.add('vowel-buttons');
  const controlArea = element(
    'div', 'controls',
    group('Source: vocal folds', controls.slice(0, SOURCE_CONTROLS.length).map((c) => c.element)),
    group('Filter: vocal tract', controls.slice(SOURCE_CONTROLS.length).map((c) => c.element)),
    vowels,
  );

  const announcement = element('p', 'visually-hidden');
  announcement.setAttribute('aria-live', 'polite');
  const about = element('section', 'about');
  about.innerHTML = aboutHtml;
  root.replaceChildren(header, display, closest, controlArea, announcement, about);

  let frame = 0;
  function redraw(): void {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      panels.draw(state);
      chart.draw(state);
    });
  }
  new ResizeObserver(redraw).observe(display);

  let announceTimer = 0;
  function setSettings(next: SynthSettings): void {
    settings = next;
    state = snapshot(settings);
    output.update(settings);
    showSettings();
    clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => { announcement.textContent = summaryText(state); }, ANNOUNCE_DELAY_MS);
  }

  function showSettings(): void {
    for (const c of controls) c.show(settings);
    for (const { vowel, button: b } of vowelButtons) {
      b.setAttribute('aria-pressed', String(settings.f1RefHz === vowel.f1Hz && settings.f2RefHz === vowel.f2Hz));
    }
    closest.textContent = closestVowelText(state);
    panels.canvas.setAttribute('aria-label',
      `Source spectrum, filter function, output spectrum, and spectrogram, 0 to 5000 Hz. ${summaryText(state)}`);
    chart.canvas.setAttribute('aria-label', `Vowel chart. ${closestVowelText(state)}.`);
    redraw();
  }

  function setOne(id: SettingId, value: number): void {
    setSettings(withSetting(settings, id, value));
  }

  function setVowel(vowel: ReferenceVowel): void {
    setSettings({ ...settings, f1RefHz: vowel.f1Hz, f2RefHz: vowel.f2Hz });
  }

  function togglePlaying(): void {
    playing = !playing;
    limiterDb = 0;
    showPlaying();
    if (playing) {
      output.start().catch((err: unknown) => {
        console.error(err);
        playing = false;
        showPlaying('The sound could not start. Reload the page, and then try again.');
      });
    } else {
      void output.stop();
    }
  }

  function showPlaying(problem = ''): void {
    play.textContent = playing ? 'Stop sound' : 'Start sound';
    play.classList.toggle('playing', playing);
    showMessage(problem);
  }

  function showMessage(problem = ''): void {
    message.textContent = problem || (playing && limiterDb < -LIMITER_NOTICE_DB
      ? `To protect your hearing and speakers, the sound is ${formatNumber(-limiterDb)} dB below the levels shown.`
      : '');
  }

  function setPaused(next: boolean): void {
    paused = next;
    panels.setPaused(paused);
    pause.textContent = paused ? 'Resume spectrogram' : 'Pause spectrogram';
    redraw();
  }

  function showMode(): void {
    panels.setAnalysis(mode.value === 'wideband' ? WIDEBAND : NARROWBAND);
    redraw();
  }

  /** Back to the starting state. The sound keeps playing if it was on. */
  function resetAll(): void {
    mode.value = 'narrowband';
    showMode();
    setPaused(false);
    panels.clear();
    setSettings(DEFAULT_SETTINGS);
  }

  showSettings();
}

function button(text: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function element(tag: string, className: string, ...children: Array<Node | string>): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}

function group(name: string, children: Node[]): HTMLElement {
  const fieldset = document.createElement('fieldset');
  const legend = document.createElement('legend');
  legend.textContent = name;
  fieldset.append(legend, ...children);
  return fieldset;
}
