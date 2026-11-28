import type { StackPlayback } from '../playback/stackPlayback';
import type { Stack } from '../stack/stack';

/**
 * The "Play Stack" / "Stop" button (SPEC §6): plays every Track top to
 * bottom. Disabled while recording.
 */
export function createPlayStackControl(stack: Stack, stackPlayback: StackPlayback): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'play-stack-button';
  button.addEventListener('click', () => stackPlayback.toggle());

  const render = () => {
    const playing = stackPlayback.state === 'playing';
    button.textContent = playing ? 'Stop Stack' : 'Play Stack';
    button.title = playing ? 'Stop Play Stack (Esc)' : 'Play every Track, top to bottom (Shift+Space)';
    button.setAttribute('aria-pressed', String(playing));
    button.disabled = stack.recordingTrack !== null;
  };
  stackPlayback.onChange(render);
  stack.subscribe((e) => {
    if (e.type === 'recording-changed') render();
  });
  render();
  return button;
}
