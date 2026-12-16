import type { ToneDirection } from '../chart';

export type KeyPresetId = 'standard' | 'split' | 'wasd' | 'onehand';

export interface CoopKeyGroup {
  left: string[];
  right: string[];
  accent: string[];
  tone: Record<ToneDirection, string[]>;
}

export interface KeyBindings {
  preset: KeyPresetId;
  baseLeft: string[];
  baseRight: string[];
  accent: string[];
  overdrive: string[];
  tone: Record<ToneDirection, string[]>;
  coopP1: CoopKeyGroup;
  coopP2: CoopKeyGroup;
}

export interface KeyPresetMeta {
  readonly id: KeyPresetId;
  readonly label: string;
  readonly subtitle: string;
  readonly conflictFree: boolean;
}

export const KEY_PRESET_IDS: readonly KeyPresetId[] = ['standard', 'split', 'wasd', 'onehand'];

export const KEY_PRESET_META: Readonly<Record<KeyPresetId, KeyPresetMeta>> = {
  standard: {
    id: 'standard',
    label: '标准 · Standard',
    subtitle: 'DF/JK 击打 + 方向键/WASD 声调（兼容经典）',
    conflictFree: false,
  },
  split: {
    id: 'split',
    label: '分指 · Split（推荐）',
    subtitle: 'DF/JK 击打 + 方向键声调（零键位冲突）',
    conflictFree: true,
  },
  wasd: {
    id: 'wasd',
    label: '左调右击 · WASD',
    subtitle: 'WASD/方向键声调 + J/KL 击打（零键位冲突）',
    conflictFree: true,
  },
  onehand: {
    id: 'onehand',
    label: '单手 · 一指禅',
    subtitle: 'AF/DJ 击打 + WASD 声调（便携/无障碍）',
    conflictFree: false,
  },
};

export const DEFAULT_KEY_PRESET: KeyPresetId = 'standard';
export const DEFAULT_SEAL_TEXT = '初墨之印';

const STORAGE_KEYBINDINGS_KEY = 'ink_and_beat_keybindings_v1';
const STORAGE_SEAL_TEXT_KEY = 'ink_and_beat_seal_text';
const TONE_DIRECTIONS: readonly ToneDirection[] = [1, 2, 3, 4];

const DEFAULT_COOP_P1: CoopKeyGroup = {
  left: ['KeyA', 'KeyF'],
  right: ['KeyD', 'KeyG'],
  accent: ['Space'],
  tone: {
    1: ['KeyD'],
    2: ['KeyW'],
    3: ['KeyA'],
    4: ['KeyS'],
  },
};

const DEFAULT_COOP_P2: CoopKeyGroup = {
  left: ['KeyJ', 'ArrowLeft'],
  right: ['KeyL', 'KeyK', 'ArrowRight'],
  accent: ['Enter', 'ArrowDown'],
  tone: {
    1: ['ArrowRight'],
    2: ['ArrowUp'],
    3: ['ArrowLeft'],
    4: ['ArrowDown'],
  },
};

const PRESET_DEFINITIONS: Readonly<Record<KeyPresetId, Omit<KeyBindings, 'coopP1' | 'coopP2'>>> = {
  standard: {
    preset: 'standard',
    baseLeft: ['KeyF', 'KeyD'],
    baseRight: ['KeyJ', 'KeyK'],
    accent: ['Space'],
    overdrive: ['ShiftLeft', 'ShiftRight'],
    tone: {
      1: ['ArrowRight', 'KeyD'],
      2: ['ArrowUp', 'KeyW'],
      3: ['ArrowLeft', 'KeyA'],
      4: ['ArrowDown', 'KeyS'],
    },
  },
  split: {
    preset: 'split',
    baseLeft: ['KeyD', 'KeyF'],
    baseRight: ['KeyJ', 'KeyK'],
    accent: ['Space'],
    overdrive: ['ShiftLeft', 'ShiftRight', 'KeyE'],
    tone: {
      1: ['ArrowRight'],
      2: ['ArrowUp'],
      3: ['ArrowLeft'],
      4: ['ArrowDown'],
    },
  },
  wasd: {
    preset: 'wasd',
    baseLeft: ['KeyJ'],
    baseRight: ['KeyK', 'KeyL'],
    accent: ['Space'],
    overdrive: ['ShiftLeft', 'KeyU'],
    tone: {
      1: ['KeyD', 'ArrowRight'],
      2: ['KeyW', 'ArrowUp'],
      3: ['KeyA', 'ArrowLeft'],
      4: ['KeyS', 'ArrowDown'],
    },
  },
  onehand: {
    preset: 'onehand',
    baseLeft: ['KeyA', 'KeyF'],
    baseRight: ['KeyD', 'KeyJ'],
    accent: ['Space'],
    overdrive: ['ShiftLeft'],
    tone: {
      1: ['KeyD'],
      2: ['KeyW'],
      3: ['KeyA'],
      4: ['KeyS'],
    },
  },
};

const SPECIAL_KEY_LABELS: Readonly<Record<string, string>> = {
  ArrowRight: '→',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'SPACE',
  ShiftLeft: 'L-SHIFT',
  ShiftRight: 'R-SHIFT',
  ControlLeft: 'CTRL',
  ControlRight: 'CTRL',
  AltLeft: 'ALT',
  AltRight: 'ALT',
  MetaLeft: 'META',
  MetaRight: 'META',
  Enter: 'ENTER',
  NumpadEnter: 'ENTER',
  Backspace: 'BKSP',
  Escape: 'ESC',
  Tab: 'TAB',
  CapsLock: 'CAPS',
  Delete: 'DEL',
  Insert: 'INS',
  Home: 'HOME',
  End: 'END',
  PageUp: 'PGUP',
  PageDown: 'PGDN',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  NumpadAdd: 'NUM+',
  NumpadSubtract: 'NUM-',
  NumpadMultiply: 'NUM*',
  NumpadDivide: 'NUM/',
  NumpadDecimal: 'NUM.',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKeyPresetId(value: unknown): value is KeyPresetId {
  return value === 'standard' || value === 'split' || value === 'wasd' || value === 'onehand';
}

function cloneToneRecord(tone: Record<ToneDirection, string[]>): Record<ToneDirection, string[]> {
  return {
    1: [...tone[1]],
    2: [...tone[2]],
    3: [...tone[3]],
    4: [...tone[4]],
  };
}

function cloneCoopGroup(group: CoopKeyGroup): CoopKeyGroup {
  return {
    left: [...group.left],
    right: [...group.right],
    accent: [...group.accent],
    tone: cloneToneRecord(group.tone),
  };
}

function sanitizeKeyList(raw: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(raw)) {
    return [...fallback];
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
  }
  return cleaned.length > 0 ? cleaned : [...fallback];
}

function sanitizeToneRecord(
  raw: unknown,
  fallback: Record<ToneDirection, string[]>,
): Record<ToneDirection, string[]> {
  const source = isRecord(raw) ? raw : undefined;
  return {
    1: sanitizeKeyList(source?.['1'], fallback[1]),
    2: sanitizeKeyList(source?.['2'], fallback[2]),
    3: sanitizeKeyList(source?.['3'], fallback[3]),
    4: sanitizeKeyList(source?.['4'], fallback[4]),
  };
}

function sanitizeCoopGroup(raw: unknown, fallback: CoopKeyGroup): CoopKeyGroup {
  const source = isRecord(raw) ? raw : undefined;
  return {
    left: sanitizeKeyList(source?.left, fallback.left),
    right: sanitizeKeyList(source?.right, fallback.right),
    accent: sanitizeKeyList(source?.accent, fallback.accent),
    tone: sanitizeToneRecord(source?.tone, fallback.tone),
  };
}

function sanitizeKeyBindings(raw: unknown): KeyBindings {
  const source = isRecord(raw) ? raw : undefined;
  const preset: KeyPresetId = isKeyPresetId(source?.preset) ? source.preset : DEFAULT_KEY_PRESET;
  const fallback = getPresetBindings(preset);
  if (!source) {
    return fallback;
  }
  return {
    preset,
    baseLeft: sanitizeKeyList(source.baseLeft, fallback.baseLeft),
    baseRight: sanitizeKeyList(source.baseRight, fallback.baseRight),
    accent: sanitizeKeyList(source.accent, fallback.accent),
    overdrive: sanitizeKeyList(source.overdrive, fallback.overdrive),
    tone: sanitizeToneRecord(source.tone, fallback.tone),
    coopP1: sanitizeCoopGroup(source.coopP1, fallback.coopP1),
    coopP2: sanitizeCoopGroup(source.coopP2, fallback.coopP2),
  };
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
}

export function cloneKeyBindings(b: KeyBindings): KeyBindings {
  return {
    preset: b.preset,
    baseLeft: [...b.baseLeft],
    baseRight: [...b.baseRight],
    accent: [...b.accent],
    overdrive: [...b.overdrive],
    tone: cloneToneRecord(b.tone),
    coopP1: cloneCoopGroup(b.coopP1),
    coopP2: cloneCoopGroup(b.coopP2),
  };
}

export function getPresetBindings(preset: KeyPresetId): KeyBindings {
  const safePreset: KeyPresetId = isKeyPresetId(preset) ? preset : DEFAULT_KEY_PRESET;
  const def = PRESET_DEFINITIONS[safePreset];
  return {
    preset: def.preset,
    baseLeft: [...def.baseLeft],
    baseRight: [...def.baseRight],
    accent: [...def.accent],
    overdrive: [...def.overdrive],
    tone: cloneToneRecord(def.tone),
    coopP1: cloneCoopGroup(DEFAULT_COOP_P1),
    coopP2: cloneCoopGroup(DEFAULT_COOP_P2),
  };
}

export function loadKeyBindings(): KeyBindings {
  const storage = getStorage();
  if (!storage) {
    return getPresetBindings(DEFAULT_KEY_PRESET);
  }
  try {
    const raw = storage.getItem(STORAGE_KEYBINDINGS_KEY);
    if (!raw) {
      return getPresetBindings(DEFAULT_KEY_PRESET);
    }
    const parsed: unknown = JSON.parse(raw);
    return sanitizeKeyBindings(parsed);
  } catch {
    return getPresetBindings(DEFAULT_KEY_PRESET);
  }
}

export function saveKeyBindings(b: KeyBindings): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    const normalized = sanitizeKeyBindings(b);
    storage.setItem(STORAGE_KEYBINDINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function resetKeyBindings(preset: KeyPresetId = DEFAULT_KEY_PRESET): KeyBindings {
  const fresh = getPresetBindings(preset);
  const storage = getStorage();
  if (storage) {
    try {
      if (fresh.preset === DEFAULT_KEY_PRESET) {
        storage.removeItem(STORAGE_KEYBINDINGS_KEY);
      } else {
        storage.setItem(STORAGE_KEYBINDINGS_KEY, JSON.stringify(fresh));
      }
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }
  return fresh;
}

/**
 * Returns every key `code` bound to two or more distinct solo action lanes
 * (`baseLeft`, `baseRight`, `accent`, `overdrive`, and `tone[1..4]`).
 */
export function findKeyConflicts(b: KeyBindings): string[] {
  const groups: readonly (readonly string[])[] = [
    b.baseLeft,
    b.baseRight,
    b.accent,
    b.overdrive,
    ...TONE_DIRECTIONS.map((dir) => b.tone[dir]),
  ];

  const seen = new Set<string>();
  const conflicts: string[] = [];
  const added = new Set<string>();

  for (const group of groups) {
    const uniqueInGroup = new Set(group);
    for (const code of uniqueInGroup) {
      if (!code) continue;
      if (seen.has(code)) {
        if (!added.has(code)) {
          added.add(code);
          conflicts.push(code);
        }
      } else {
        seen.add(code);
      }
    }
  }

  return conflicts;
}

/** Returns every key `code` shared between `coopP1` and `coopP2`. */
export function findCoopKeyConflicts(b: KeyBindings): string[] {
  const collect = (group: CoopKeyGroup): Set<string> => {
    const out = new Set<string>([...group.left, ...group.right, ...group.accent]);
    for (const dir of TONE_DIRECTIONS) {
      for (const code of group.tone[dir]) {
        out.add(code);
      }
    }
    out.delete('');
    return out;
  };

  const p1 = collect(b.coopP1);
  const p2 = collect(b.coopP2);
  const conflicts: string[] = [];
  for (const code of p1) {
    if (p2.has(code)) {
      conflicts.push(code);
    }
  }
  return conflicts;
}

export function formatKeyCode(code: string): string {
  if (!code) return '';
  const special = SPECIAL_KEY_LABELS[code];
  if (special) {
    return special;
  }
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }
  if (/^Numpad[0-9]$/.test(code)) {
    return `NUM${code.slice(6)}`;
  }
  return code.toUpperCase();
}

function normalizeSealText(text: string): string {
  const compact = text.replace(/\s+/g, '');
  const chars = Array.from(compact).slice(0, 4);
  return chars.length > 0 ? chars.join('') : DEFAULT_SEAL_TEXT;
}

export function loadSealText(): string {
  const storage = getStorage();
  if (!storage) {
    return DEFAULT_SEAL_TEXT;
  }
  try {
    const raw = storage.getItem(STORAGE_SEAL_TEXT_KEY);
    if (!raw) {
      return DEFAULT_SEAL_TEXT;
    }
    return normalizeSealText(raw);
  } catch {
    return DEFAULT_SEAL_TEXT;
  }
}

export function saveSealText(text: string): string {
  const compact = text.replace(/\s+/g, '');
  const normalized = normalizeSealText(compact);
  const storage = getStorage();
  if (storage) {
    try {
      if (compact.length === 0) {
        storage.removeItem(STORAGE_SEAL_TEXT_KEY);
      } else {
        storage.setItem(STORAGE_SEAL_TEXT_KEY, normalized);
      }
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }
  return normalized;
}
