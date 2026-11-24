/**
 * A Track name that edits inline (SPEC §1, §2): click to edit, Enter or
 * leaving the field confirms, Esc cancels. Validation lives in the Stack.
 */
export class TrackNameField {
  readonly element: HTMLElement;
  private readonly text: HTMLSpanElement;
  private readonly input: HTMLInputElement;
  private name: string;
  private editing = false;

  constructor(name: string, private readonly onCommit: (name: string) => void) {
    this.name = name;
    this.element = document.createElement('div');
    this.element.className = 'track-name-field';
    this.text = document.createElement('span');
    this.text.className = 'track-name-text';
    this.text.title = 'Click to rename';
    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.className = 'track-name-input';
    this.input.setAttribute('aria-label', 'Track name');
    this.input.hidden = true;
    this.element.append(this.text, this.input);
    this.setName(name);

    this.text.addEventListener('click', () => this.edit());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.finish(false);
      }
    });
    this.input.addEventListener('blur', () => this.finish(true));
  }

  setName(name: string): void {
    this.name = name;
    this.text.textContent = name;
    if (!this.editing) this.input.value = name;
  }

  /** Show the input, focused, with the whole name selected so typing replaces it. */
  edit(): void {
    this.editing = true;
    this.input.value = this.name;
    this.text.hidden = true;
    this.input.hidden = false;
    this.input.focus();
    this.input.select();
  }

  private finish(commit: boolean): void {
    if (!this.editing) return;
    this.editing = false;
    const value = this.input.value;
    this.input.hidden = true;
    this.text.hidden = false;
    if (commit) this.onCommit(value);
    // The Stack's change event updates the name; on cancel or rejection restore it.
    this.setName(this.name);
  }
}
