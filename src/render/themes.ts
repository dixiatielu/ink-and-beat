import type { PingZePolarity, PlayerSlot, ThemeId, ToneDirection } from '../chart';
import type { Judgement } from '../engine';

export const FONT_SERIF_CN =
  '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif';
export const FONT_SANS_CN =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Heiti SC", "Noto Sans CJK SC", sans-serif';
export const FONT_MONO =
  'ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';

export interface ThemePalette {
  readonly id: ThemeId;
  readonly glyphFont: string;
  readonly uiFont: string;
  readonly glyphWeight: number;
  readonly glyphBoldWeight: number;
  readonly bgTop: string;
  readonly bgMid: string;
  readonly bgBottom: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly inkSoft: string;
  readonly accent: string;
  readonly accentDeep: string;
  readonly accentGlow: string;
  readonly secondary: string;
  readonly secondaryGlow: string;
  readonly gold: string;
  readonly goldGlow: string;
  readonly haloBehindGlyph: string;
  readonly connector: string;
  readonly keyBg: string;
  readonly keyBgHot: string;
  readonly keyBorder: string;
  readonly keyText: string;
  readonly keyTextHot: string;
  readonly paperTint: string;
  readonly vignette: string;
  readonly isDark: boolean;
}

export const THEMES: Record<ThemeId, ThemePalette> = {
  ink: {
    id: 'ink',
    glyphFont: FONT_SERIF_CN,
    uiFont: FONT_SERIF_CN,
    glyphWeight: 600,
    glyphBoldWeight: 700,
    bgTop: '#f6f0e4',
    bgMid: '#ede3cf',
    bgBottom: '#dfd0b4',
    ink: '#1b1917',
    inkMuted: '#584f43',
    inkSoft: 'rgba(27, 25, 23, 0.24)',
    accent: '#c82d26',
    accentDeep: '#8c1a15',
    accentGlow: 'rgba(200, 45, 38, 0.36)',
    secondary: '#2d3a45',
    secondaryGlow: 'rgba(45, 58, 69, 0.28)',
    gold: '#b87c18',
    goldGlow: 'rgba(184, 124, 24, 0.42)',
    haloBehindGlyph: 'rgba(246, 240, 228, 0.72)',
    connector: 'rgba(38, 33, 28, 0.18)',
    keyBg: 'rgba(246, 240, 228, 0.88)',
    keyBgHot: 'rgba(200, 45, 38, 0.94)',
    keyBorder: 'rgba(27, 25, 23, 0.36)',
    keyText: '#231f1b',
    keyTextHot: '#fbf6ec',
    paperTint: 'rgba(255, 250, 240, 0.55)',
    vignette: 'rgba(58, 44, 28, 0.28)',
    isDark: false,
  },
  glitch: {
    id: 'glitch',
    glyphFont: FONT_SANS_CN,
    uiFont: FONT_SANS_CN,
    glyphWeight: 800,
    glyphBoldWeight: 900,
    bgTop: '#06050d',
    bgMid: '#0d0920',
    bgBottom: '#170b30',
    ink: '#f4f7ff',
    inkMuted: 'rgba(206, 220, 255, 0.68)',
    inkSoft: 'rgba(0, 240, 255, 0.24)',
    accent: '#ff247f',
    accentDeep: '#b30d56',
    accentGlow: 'rgba(255, 36, 127, 0.55)',
    secondary: '#00f0ff',
    secondaryGlow: 'rgba(0, 240, 255, 0.52)',
    gold: '#ffe14d',
    goldGlow: 'rgba(255, 225, 77, 0.58)',
    haloBehindGlyph: 'rgba(8, 6, 20, 0.72)',
    connector: 'rgba(0, 240, 255, 0.28)',
    keyBg: 'rgba(9, 8, 22, 0.88)',
    keyBgHot: 'rgba(0, 240, 255, 0.95)',
    keyBorder: 'rgba(0, 240, 255, 0.52)',
    keyText: '#d9fbff',
    keyTextHot: '#06050d',
    paperTint: 'rgba(138, 79, 255, 0.22)',
    vignette: 'rgba(3, 2, 10, 0.58)',
    isDark: true,
  },
};

export interface ToneMeta {
  readonly arrow: string;
  readonly keyLabel: string;
  readonly label: string;
  readonly dx: number;
  readonly dy: number;
  readonly angle: number;
}

export const TONE_META: Record<ToneDirection, ToneMeta> = {
  1: { arrow: '→', keyLabel: '→ D', label: '一声', dx: 1, dy: 0, angle: 0 },
  2: { arrow: '↑', keyLabel: '↑ W', label: '二声', dx: 0, dy: -1, angle: -Math.PI / 2 },
  3: { arrow: '←', keyLabel: '← A', label: '三声', dx: -1, dy: 0, angle: Math.PI },
  4: { arrow: '↓', keyLabel: '↓ S', label: '四声', dx: 0, dy: 1, angle: Math.PI / 2 },
};

export interface JudgementStyle {
  readonly inkColor: string;
  readonly inkBorder: string;
  readonly inkBg: string;
  readonly glitchColor: string;
  readonly glitchGlow: string;
}

export const JUDGEMENT_STYLES: Record<Judgement, JudgementStyle> = {
  PERFECT: {
    inkColor: '#fbf5e9',
    inkBorder: '#a81f18',
    inkBg: '#c82d26',
    glitchColor: '#ffe14d',
    glitchGlow: 'rgba(255, 225, 77, 0.65)',
  },
  GREAT: {
    inkColor: '#9b640d',
    inkBorder: '#b87c18',
    inkBg: 'rgba(249, 242, 226, 0.94)',
    glitchColor: '#00f0ff',
    glitchGlow: 'rgba(0, 240, 255, 0.6)',
  },
  GOOD: {
    inkColor: '#2d4659',
    inkBorder: '#3a5970',
    inkBg: 'rgba(246, 240, 228, 0.92)',
    glitchColor: '#ff5ea8',
    glitchGlow: 'rgba(255, 36, 127, 0.55)',
  },
  MISS: {
    inkColor: '#6b6258',
    inkBorder: 'rgba(92, 84, 74, 0.55)',
    inkBg: 'rgba(240, 232, 217, 0.82)',
    glitchColor: 'rgba(182, 190, 218, 0.72)',
    glitchGlow: 'rgba(255, 36, 127, 0.25)',
  },
};

export interface CoopPlayerStyle {
  readonly ink: string;
  readonly inkSoft: string;
  readonly glitch: string;
  readonly glitchSoft: string;
  readonly label: string;
}

export const COOP_PLAYER_STYLES: Readonly<Record<PlayerSlot, CoopPlayerStyle>> = {
  1: {
    ink: '#127a7e',
    inkSoft: 'rgba(18, 122, 126, 0.24)',
    glitch: '#00f0ff',
    glitchSoft: 'rgba(0, 240, 255, 0.26)',
    label: 'P1',
  },
  2: {
    ink: '#c9332b',
    inkSoft: 'rgba(201, 51, 43, 0.24)',
    glitch: '#ff2f8e',
    glitchSoft: 'rgba(255, 47, 142, 0.26)',
    label: 'P2',
  },
  both: {
    ink: '#b87c18',
    inkSoft: 'rgba(184, 124, 24, 0.26)',
    glitch: '#ffe14d',
    glitchSoft: 'rgba(255, 225, 77, 0.28)',
    label: '合',
  },
};

export interface PingZeStyle {
  readonly char: string;
  readonly arrows: string;
  readonly inkColor: string;
  readonly inkAccent: string;
  readonly inkBg: string;
  readonly glitchColor: string;
  readonly glitchAccent: string;
  readonly glitchBg: string;
}

export const PINGZE_STYLES: Readonly<Record<PingZePolarity, PingZeStyle>> = {
  ping: {
    char: '平',
    arrows: '→↑',
    inkColor: '#1f6f9f',
    inkAccent: '#b87c18',
    inkBg: 'rgba(241, 247, 252, 0.94)',
    glitchColor: '#38d9ff',
    glitchAccent: '#ffe14d',
    glitchBg: 'rgba(8, 22, 40, 0.88)',
  },
  ze: {
    char: '仄',
    arrows: '←↓',
    inkColor: '#b82924',
    inkAccent: '#7d1714',
    inkBg: 'rgba(252, 241, 239, 0.94)',
    glitchColor: '#ff3688',
    glitchAccent: '#ff8a4c',
    glitchBg: 'rgba(34, 8, 24, 0.88)',
  },
};

export interface StageKeyLabels {
  readonly left?: string;
  readonly right?: string;
  readonly accent?: string;
  readonly overdrive?: string;
  readonly tone?: Partial<Readonly<Record<ToneDirection, string>>>;
  readonly coopP1?: StageKeyLabels;
  readonly coopP2?: StageKeyLabels;
}

export interface ResolvedKeyLabels {
  readonly left: string;
  readonly right: string;
  readonly accent: string;
  readonly accentShort: string;
  readonly overdrive: string;
  readonly tone: Readonly<Record<ToneDirection, string>>;
}

export const DEFAULT_KEY_LABELS: ResolvedKeyLabels = {
  left: 'F',
  right: 'J',
  accent: 'SPC',
  accentShort: 'SPC',
  overdrive: 'SHIFT',
  tone: {
    1: '→',
    2: '↑',
    3: '←',
    4: '↓',
  },
};

export const DEFAULT_COOP_P1_LABELS: ResolvedKeyLabels = {
  left: 'A',
  right: 'D',
  accent: 'SPC',
  accentShort: 'SPC',
  overdrive: 'SHIFT',
  tone: {
    1: 'D',
    2: 'W',
    3: 'A',
    4: 'S',
  },
};

export const DEFAULT_COOP_P2_LABELS: ResolvedKeyLabels = {
  left: 'J',
  right: 'L',
  accent: 'ENT',
  accentShort: 'ENT',
  overdrive: 'SHIFT',
  tone: {
    1: '→',
    2: '↑',
    3: '←',
    4: '↓',
  },
};

export function resolveKeyLabels(
  labels?: StageKeyLabels | null,
  fallback: ResolvedKeyLabels = DEFAULT_KEY_LABELS,
): ResolvedKeyLabels {
  const rawAccent = (labels?.accent ?? fallback.accent).trim() || fallback.accent;
  const accent = rawAccent.toUpperCase() === 'SPACE' ? 'SPC' : rawAccent;
  return {
    left: (labels?.left ?? fallback.left).trim() || fallback.left,
    right: (labels?.right ?? fallback.right).trim() || fallback.right,
    accent,
    accentShort: accent.length > 4 ? accent.slice(0, 3) : accent,
    overdrive: (labels?.overdrive ?? fallback.overdrive).trim() || fallback.overdrive,
    tone: {
      1: labels?.tone?.[1]?.trim() || fallback.tone[1],
      2: labels?.tone?.[2]?.trim() || fallback.tone[2],
      3: labels?.tone?.[3]?.trim() || fallback.tone[3],
      4: labels?.tone?.[4]?.trim() || fallback.tone[4],
    },
  };
}

export function formatShortKeyCode(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  switch (code) {
    case 'Space': return 'SPC';
    case 'ShiftLeft': return 'L-SHIFT';
    case 'ShiftRight': return 'R-SHIFT';
    case 'ArrowRight': return '→';
    case 'ArrowUp': return '↑';
    case 'ArrowLeft': return '←';
    case 'ArrowDown': return '↓';
    case 'Enter': return 'ENT';
    default: return code.length > 5 ? code.slice(0, 4).toUpperCase() : code.toUpperCase();
  }
}

export const KUANGCAO_SLANT_X = -Math.tan((5.2 * Math.PI) / 180);

export interface StageMetrics {
  readonly viewW: number;
  readonly viewH: number;
  readonly dpr: number;
  readonly stageX: number;
  readonly stageY: number;
  readonly stageW: number;
  readonly stageH: number;
  readonly unit: number;
  readonly cx: number;
  readonly cy: number;
  toScreenX(nx: number): number;
  toScreenY(ny: number): number;
  toScreen(nx: number, ny: number): { x: number; y: number };
}

export function createStageMetrics(viewW: number, viewH: number, dpr: number): StageMetrics {
  const safeW = Math.max(1, viewW);
  const safeH = Math.max(1, viewH);
  const topMargin = safeH * 0.12;
  const bottomMargin = safeH * 0.15;
  const sideMargin = safeW * 0.06;

  const availW = Math.max(1, safeW - sideMargin * 2);
  const availH = Math.max(1, safeH - topMargin - bottomMargin);

  const maxAspect = 1.9;
  const stageW = availW / availH > maxAspect ? availH * maxAspect : availW;
  const stageH = availH;
  const stageX = (safeW - stageW) * 0.5;
  const stageY = topMargin;
  const unit = Math.min(stageW, stageH);

  return {
    viewW: safeW,
    viewH: safeH,
    dpr,
    stageX,
    stageY,
    stageW,
    stageH,
    unit,
    cx: safeW * 0.5,
    cy: safeH * 0.5,
    toScreenX: (nx: number) => stageX + nx * stageW,
    toScreenY: (ny: number) => stageY + ny * stageH,
    toScreen: (nx: number, ny: number) => ({
      x: stageX + nx * stageW,
      y: stageY + ny * stageH,
    }),
  };
}

export function makeFont(weight: number, sizePx: number, family: string): string {
  return `${weight} ${Math.max(8, sizePx).toFixed(1)}px ${family}`;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function easeOutExpo(t: number): number {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - Math.pow(2, -10 * c);
}

export function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutBack(t: number, overshoot = 1.55): number {
  const c = clamp(t, 0, 1);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + overshoot * Math.pow(c - 1, 2);
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}
