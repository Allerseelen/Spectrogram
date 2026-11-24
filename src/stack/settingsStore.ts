import { DEFAULT_STACK_SETTINGS, type StackSettings } from './stackSettings';

/** What subscribers hear: the settings now, the settings before, and whether they are locked. */
export interface SettingsChange {
  readonly settings: StackSettings;
  /** Same object as `settings` when only the lock changed. */
  readonly previous: StackSettings;
  readonly locked: boolean;
}

export type SettingsListener = (change: SettingsChange) => void;

/**
 * The one place the Stack settings live (SPEC §5: Stack-wide, no per-Track
 * overrides). Controls call `update`; the Stack subscribes and redraws every
 * Track. While recording the Stack is locked and every update is refused.
 */
export class StackSettingsStore {
  private current: StackSettings;
  private isLocked = false;
  private readonly listeners = new Set<SettingsListener>();

  constructor(initial: StackSettings = DEFAULT_STACK_SETTINGS) {
    this.current = initial;
  }

  get settings(): StackSettings { return this.current; }
  get locked(): boolean { return this.isLocked; }

  /** Change some settings. Returns false (and notifies no one) when locked or nothing changed. */
  update(patch: Partial<StackSettings>): boolean {
    if (this.isLocked) return false;
    const next: StackSettings = { ...this.current, ...patch };
    if (sameValue(next, this.current)) return false;
    const previous = this.current;
    this.current = next;
    this.emit({ settings: next, previous, locked: false });
    return true;
  }

  setLocked(locked: boolean): void {
    if (locked === this.isLocked) return;
    this.isLocked = locked;
    this.emit({ settings: this.current, previous: this.current, locked });
  }

  /** Returns an unsubscribe function. */
  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(change: SettingsChange): void {
    for (const listener of [...this.listeners]) listener(change);
  }
}

/** Structural equality for plain settings objects; typed arrays (colormaps) compare by identity. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!isPlainObject(a) || !isPlainObject(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((k) => k in b && sameValue(a[k], b[k]));
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !ArrayBuffer.isView(v) && !Array.isArray(v);
}
