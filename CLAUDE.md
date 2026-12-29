# Spectrogram

Browser spectrogram tool for a speech and hearing science course. Spec: `docs/SPEC.md`.

## Development

- `npm test` (Vitest, Node environment), `npm run build` (typecheck + static build to `dist/`), `npm run dev`.
- Tests live next to their module as `*.test.ts` and cover DOM-free code only.
- CI (`.github/workflows/ci.yml`, Node 24): `npm ci`, `npm test`, `npm run build` on every push and PR; pushes to `main` then deploy `dist/` to GitHub Pages (a project subpath, so keep `base: './'` and build worker/worklet URLs relative to `import.meta.url`).

## Layout

- `src/dsp/`: pure signal processing (FFT, Gaussian window, pre-emphasis, `SpectrogramAnalyzer`, `Spectrogram`). No DOM.
- `src/render/`: pure rendering (colormaps, frequency and time axes, plot geometry: `TimeView` and the time/pixel mapping in `plotGeometry.ts`, `renderSpectrogramImage` to RGBA). No DOM.
- `src/audio/`: the `Recording` type (`recording.ts`, DOM-free), microphone capture (AudioWorklet) and recording buffers.
- `src/worker/`: analysis Web Worker, its message protocol, and the main-thread `AnalysisClient`.
- `src/playback/`: per-Track playback (`TrackPlayback` over an `AudioOutput`; `WebAudioOutput` is the browser one), Play Stack (`StackPlayback`, sequencing over the Tracks' `TrackPlayback`s), Region and pointer-gesture math. Space/Esc are in `src/ui/keyboard.ts`. DOM-free except `webAudioOutput.ts`.
- `src/modulation/`: pure modulation DSP (ADR 0001): `measureF0` (Boersma AC + Viterbi, returns an `F0Contour`), `pitchMarks`, `psola`, `resample` (Formant Dispersion Scale), and the entry point `modulate` / `analyzeSource`. No DOM. Runs in `src/worker/modulation.worker.ts` via `ModulationClient`; `ModulationPreview` (src/playback/) plays results.
- `src/stack/`: Stack-wide settings and state.
- `src/source-filter/`: the Source-Filter Tool, a second page at `source-filter/` (spec: Allerseelen/SLHS-3307W issue 38). `engine.ts` is the whole acoustic model and its only tested interface: `snapshot(settings)` for the display, `VowelSynthesizer` for the samples. It runs in `synth.worklet.ts` via `SynthOutput`, which also returns the sound to `RollingSpectrogram`. `page.ts` wires the views and holds no acoustic calculations. This repository is public: commit no textbook text.
- `src/ui/`: DOM and canvas views. Header controls share a `StackContext` (`stackContext.ts`). `src/app.ts` wires everything; keep it thin.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on Allerseelen/Spectrogram, managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
