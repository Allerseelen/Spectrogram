import { analysisLabel } from './dsp/analysisSettings';
import { Stack } from './stack/stack';
import { DEFAULT_STACK_SETTINGS, type StackSettings } from './stack/stackSettings';
import { keyPressOf, shortcutAction } from './ui/keyboard';
import { RecordControl } from './ui/recordControl';
import { StackView } from './ui/stackView';
import { AnalysisClient } from './worker/analysisClient';

/** Wires the page together: Stack header, the Stack of Tracks, shortcuts. */
export function createApp(root: HTMLElement): void {
  const settings: StackSettings = DEFAULT_STACK_SETTINGS;
  const client = new AnalysisClient();
  const stack = new Stack();
  const stackView = new StackView(stack, settings);

  root.innerHTML = '';
  const header = document.createElement('header');
  header.className = 'stack-header';
  const mode = document.createElement('span');
  mode.className = 'analysis-mode';
  mode.textContent = analysisLabel(settings.analysis);
  const status = document.createElement('span');
  status.className = 'status';
  status.setAttribute('role', 'status');
  const recordControl = new RecordControl({
    stack,
    stackView,
    client,
    settings: () => settings,
    status: (message) => { status.textContent = message; },
  });
  header.append(recordControl.button, mode, status);
  root.append(header, stackView.element);

  document.addEventListener('keydown', (event) => {
    const action = shortcutAction(keyPressOf(event));
    if (action === 'record-new-track' && !recordControl.isRecording) {
      event.preventDefault();
      recordControl.toggle();
    } else if (action === 'stop' && recordControl.isRecording) {
      event.preventDefault();
      recordControl.stop();
    }
  });
}
