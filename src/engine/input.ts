import type { GameMode, ToneDirection } from '../chart';
import {
  ACCENT_KEY,
  LEFT_BASE_KEYS,
  OVERDRIVE_KEYS,
  PREVENT_DEFAULT_KEYS,
  RIGHT_BASE_KEYS,
  TONE_KEY_MAP,
} from './constants';
import type { CoopKeyGroup, KeyBindings } from './types';

export interface InputControllerOptions {
  isActive: () => boolean;
  getSongTimeMs?: () => number;
  onKeyDown: (code: string, repeat: boolean) => void;
  onKeyUp: (code: string) => void;
  onBlur?: () => void;
  onPause?: () => void;
  onRestart?: () => void;
  keyBindings?: KeyBindings;
  mode?: GameMode;
  allowAlphaKeys?: boolean;
  enabled?: boolean;
}

const TONE_DIRECTIONS: readonly ToneDirection[] = [1, 2, 3, 4];

function createDefaultKeyBindings(): KeyBindings {
  const tone: Record<ToneDirection, string[]> = { 1: [], 2: [], 3: [], 4: [] };
  for (const [code, dir] of Object.entries(TONE_KEY_MAP)) {
    tone[dir].push(code);
  }
  return {
    preset: 'standard',
    baseLeft: Array.from(LEFT_BASE_KEYS),
    baseRight: Array.from(RIGHT_BASE_KEYS),
    accent: [ACCENT_KEY],
    overdrive: Array.from(OVERDRIVE_KEYS),
    tone,
    coopP1: {
      left: ['KeyA', 'KeyF'],
      right: ['KeyD', 'KeyG'],
      accent: [ACCENT_KEY],
      tone: {
        1: ['KeyD'],
        2: ['KeyW'],
        3: ['KeyA'],
        4: ['KeyS'],
      },
    },
    coopP2: {
      left: ['KeyJ', 'ArrowLeft'],
      right: ['KeyL', 'KeyK', 'ArrowRight'],
      accent: ['Enter', 'ArrowDown'],
      tone: {
        1: ['ArrowRight'],
        2: ['ArrowUp'],
        3: ['ArrowLeft'],
        4: ['ArrowDown'],
      },
    },
  };
}

function addCoopGroupKeys(target: Set<string>, group: CoopKeyGroup): void {
  for (const code of group.left) target.add(code);
  for (const code of group.right) target.add(code);
  for (const code of group.accent) target.add(code);
  for (const dir of TONE_DIRECTIONS) {
    for (const code of group.tone[dir]) target.add(code);
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function isAlphaKeyCode(code: string): boolean {
  if (code.length !== 4 || !code.startsWith('Key')) {
    return false;
  }
  const ch = code.charCodeAt(3);
  return ch >= 65 && ch <= 90;
}

export class InputController {
  private readonly options: InputControllerOptions;
  private attached = false;
  private enabled: boolean;
  private mode: GameMode;
  private allowAlphaKeys: boolean;
  private keyBindings: KeyBindings;
  private readonly activeGameKeys = new Set<string>();
  private readonly physicalKeys = new Set<string>();

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) {
      return;
    }

    const { code, repeat, target } = event;

    if (code === 'Escape') {
      if (!repeat) {
        this.physicalKeys.add(code);
        this.options.onPause?.();
      }
      return;
    }

    if (isEditableTarget(target)) {
      return;
    }

    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    if (!repeat) {
      this.physicalKeys.add(code);
    }

    const active = this.options.isActive();

    // Avoid triggering restart mid-song if KeyR is actively bound or used by 敲韵 pinyin-initial input.
    if (code === 'KeyR' && !(active && (this.allowAlphaKeys || this.activeGameKeys.has('KeyR')))) {
      if (!repeat) {
        this.options.onRestart?.();
      }
      return;
    }

    if (!active) {
      return;
    }

    if (PREVENT_DEFAULT_KEYS.has(code) || this.activeGameKeys.has(code)) {
      event.preventDefault();
    }

    if (this.isTrackedKey(code)) {
      this.options.onKeyDown(code, repeat);
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    const { code } = event;
    this.physicalKeys.delete(code);
    if (!this.enabled || !this.options.isActive()) {
      return;
    }
    if (this.isTrackedKey(code)) {
      this.options.onKeyUp(code);
    }
  };

  private readonly handleBlur = (): void => {
    this.physicalKeys.clear();
    this.options.onBlur?.();
  };

  constructor(options: InputControllerOptions) {
    this.options = options;
    this.enabled = options.enabled ?? true;
    this.mode = options.mode ?? 'solo';
    this.allowAlphaKeys = options.allowAlphaKeys ?? false;
    this.keyBindings = options.keyBindings ?? createDefaultKeyBindings();
    this.rebuildActiveKeys();
  }

  public setKeyBindings(kb: KeyBindings): void {
    this.keyBindings = kb;
    this.rebuildActiveKeys();
  }

  public setMode(mode: GameMode): void {
    if (this.mode === mode) {
      return;
    }
    this.mode = mode;
    this.rebuildActiveKeys();
  }

  public setAllowAlphaKeys(allow: boolean): void {
    this.allowAlphaKeys = allow;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      return;
    }
    this.enabled = enabled;
    if (!enabled) {
      this.physicalKeys.clear();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getPhysicalKeys(): ReadonlySet<string> {
    return this.physicalKeys;
  }

  attach(): void {
    if (this.attached || typeof window === 'undefined') {
      return;
    }
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.attached = true;
  }

  detach(): void {
    if (!this.attached || typeof window === 'undefined') {
      return;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.physicalKeys.clear();
    this.attached = false;
  }

  private rebuildActiveKeys(): void {
    this.activeGameKeys.clear();
    const kb = this.keyBindings;
    if (this.mode === 'coop') {
      addCoopGroupKeys(this.activeGameKeys, kb.coopP1);
      addCoopGroupKeys(this.activeGameKeys, kb.coopP2);
    } else {
      for (const code of kb.baseLeft) this.activeGameKeys.add(code);
      for (const code of kb.baseRight) this.activeGameKeys.add(code);
      for (const code of kb.accent) this.activeGameKeys.add(code);
      for (const dir of TONE_DIRECTIONS) {
        for (const code of kb.tone[dir]) this.activeGameKeys.add(code);
      }
    }
    for (const code of kb.overdrive) {
      this.activeGameKeys.add(code);
    }
    this.activeGameKeys.delete('');
  }

  private isTrackedKey(code: string): boolean {
    return this.activeGameKeys.has(code) || (this.allowAlphaKeys && isAlphaKeyCode(code));
  }
}
