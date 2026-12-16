import type { ToneDirection } from '../chart';
import type {
  CameraState,
  InkState,
  Judgement,
  ModifierEffects,
  ModifierId,
  ModifierSpec,
} from './types';

export const JUDGE_WINDOWS = {
  PERFECT: 45,
  GREAT: 90,
  GOOD: 135,
} as const;

export const STRICT_JUDGE_WINDOWS = {
  PERFECT: 30,
  GREAT: 65,
  GOOD: 100,
} as const;

export const EXACT_TIMING_WINDOW_MS = 18;

export const HOLD_RELEASE_GRACE_MS = 115;
export const HOLD_TICK_INTERVAL_MS = 110;
export const HOLD_TICK_SFX_INTENSITY = 0.5;
export const HOLD_PARTIAL_GOOD_RATIO = 0.55;
export const HOLD_DEFAULT_DURATION_MS = 500;
export const HOLD_MIN_DURATION_MS = 120;
export const HOLD_BEND_WINDOW_MS = 140;
export const HOLD_TIP_WINDOW_MS = 150;

export const CHARGE_DEFAULT_MS = 300;
export const CHARGE_MIN_RATIO = 0.45;
export const CHARGE_EARLY_WINDOW_MS = 180;
export const FUSE_CHORD_WINDOW_MS = 75;
export const SPLIT_DEFAULT_STEP_MS = 180;
export const GLISS_DEFAULT_STEP_MS = 180;
export const REST_PENALTY_WINDOW_MS = JUDGE_WINDOWS.GOOD;
export const CHOICE_WINDOW_MS = 260;

export const MIRROR_FX_DURATION_MS = 3200;
export const CAMERA_DEFAULT_DURATION_MS = 450;
export const INTERFERENCE_DEFAULT_DURATION_MS = 3500;
export const DUEL_DEFAULT_TARGET_HITS = 8;

export const INK_GAUGE_MAX = 100;
export const INK_GAUGE_GAIN: Readonly<Record<Judgement, number>> = {
  PERFECT: 5,
  GREAT: 3,
  GOOD: 1,
  MISS: -8,
};
export const INK_GAUGE_TONE_BONUS = 3;
export const INK_GAUGE_FEIHUA_BONUS = 4;
export const OVERDRIVE_DURATION_MS = 10000;
export const OVERDRIVE_SCORE_MULTIPLIER = 1.5;
export const DRY_INK_MISS_THRESHOLD = 4;

export const MASH_DEFAULT_TARGET = 8;
export const MASH_DEFAULT_DURATION_MS = 1200;
export const MASH_MIN_DURATION_MS = 200;
export const MASH_GREAT_RATIO = 0.75;
export const MASH_GOOD_RATIO = 0.45;
export const AUTOPLAY_MASH_INTERVAL_MS = 130;

export const LYRIC_LINGER_MS = 450;
export const GHOST_TAP_SFX_INTENSITY = 0.45;

export const BASE_SCORE: Readonly<Record<Judgement, number>> = {
  PERFECT: 1000,
  GREAT: 700,
  GOOD: 400,
  MISS: 0,
};

export const ACCURACY_WEIGHT: Readonly<Record<Judgement, number>> = {
  PERFECT: 1,
  GREAT: 0.7,
  GOOD: 0.4,
  MISS: 0,
};

export const COMBO_MULTIPLIER_CAP = 50;
export const COMBO_MULTIPLIER_STEP = 0.01;
export const TONE_SCORE_MULTIPLIER = 2;
export const ACCENT_SCORE_MULTIPLIER = 1.25;
export const FUSE_SCORE_MULTIPLIER = 1.5;
export const FEIHUA_SCORE_MULTIPLIER = 1.5;
export const INNER_NOTE_SCORE_MULTIPLIER = 1.5;

export const HOLD_TICK_SCORE = 25;
export const HOLD_COMPLETE_BONUS = 250;
export const HOLD_BEND_BONUS = 200;
export const HOLD_TIP_BONUS = 200;
export const MASH_HIT_SCORE = 80;
export const MASH_HIT_ALT_SCORE = 100;
export const MASH_COMPLETE_BONUS = 800;
export const CORRUPT_PURIFY_BONUS = 300;
export const DUEL_CLAIM_BONUS = 2000;

export const DEFAULT_CAMERA_STATE: Readonly<CameraState> = {
  x: 0,
  y: 0,
  zoom: 1,
  rotationDeg: 0,
};

export const DEFAULT_INK_STATE: Readonly<InkState> = {
  gauge: 0,
  overdriveActive: false,
  overdriveRemainingMs: 0,
  overdriveDurationMs: OVERDRIVE_DURATION_MS,
  dryInk: 0,
  consecutiveMisses: 0,
  themeOverride: null,
  activeBranchId: null,
  mirrorUntilMs: 0,
  interference: null,
  duelWindow: null,
  feihuaChar: null,
};

export function createDefaultCameraState(): CameraState {
  return { ...DEFAULT_CAMERA_STATE };
}

export function createDefaultInkState(feihuaChar: string | null = null): InkState {
  return { ...DEFAULT_INK_STATE, feihuaChar };
}

export const MODIFIERS: readonly ModifierSpec[] = [
  {
    id: 'kuangcao',
    name: '狂草',
    sealChar: '草',
    subtitle: '1.25× 曲速',
    description: '音乐与谱面同步加速至 1.25 倍，缩圈略快，挥毫疾走。',
    scoreMultiplier: 1.25,
    speedMultiplier: 1.25,
    approachMultiplier: 0.9,
  },
  {
    id: 'mangxie',
    name: '盲写',
    sealChar: '盲',
    subtitle: '临近渐隐',
    description: '缩圈与字形在接近判定点时渐隐，凭节拍与心手记忆落印。',
    scoreMultiplier: 1.2,
    speedMultiplier: 1,
    approachMultiplier: 1,
  },
  {
    id: 'feihong',
    name: '飞鸿',
    sealChar: '鸿',
    subtitle: '疾速读谱',
    description: '曲速不变，缩圈时间缩短至 0.72 倍，减少同屏遮挡。',
    scoreMultiplier: 1.15,
    speedMultiplier: 1,
    approachMultiplier: 0.72,
  },
  {
    id: 'yanshi',
    name: '严师',
    sealChar: '严',
    subtitle: '严苛判定',
    description: '收紧判定区间（±30 / ±65 / ±100 ms）且 GOOD 断连，磨砺精准落笔。',
    scoreMultiplier: 1.2,
    speedMultiplier: 1,
    approachMultiplier: 1,
    strict: true,
  },
  {
    id: 'jinghua',
    name: '镜花',
    sealChar: '镜',
    subtitle: '镜像反转',
    description: '舞台水平镜像反转，挑战逆向排版读谱。',
    scoreMultiplier: 1.05,
    speedMultiplier: 1,
    approachMultiplier: 1,
  },
  {
    id: 'qiaoyun',
    name: '敲韵',
    sealChar: '敲',
    subtitle: '声母直击',
    description: '词眼支持直接按下拼音首字母 A–Z 命中并显示声母徽标，巧借音韵。',
    scoreMultiplier: 1.05,
    speedMultiplier: 1,
    approachMultiplier: 1,
  },
  {
    id: 'wushuang',
    name: '无双词眼',
    sealChar: '双',
    subtitle: '满篇声律',
    description: '将更多已校准声调的常规字升级为平仄词眼。',
    scoreMultiplier: 1.25,
    speedMultiplier: 1,
    approachMultiplier: 1,
  },
  {
    id: 'yizhichan',
    name: '一指禅',
    sealChar: '禅',
    subtitle: '单手简化',
    description: '声调、合字、拆字与勘误均可由基础键简化触发，轻松单手畅玩。',
    scoreMultiplier: 0.6,
    speedMultiplier: 1,
    approachMultiplier: 1,
  },
] as const;

export const MODIFIER_MAP: Readonly<Record<ModifierId, ModifierSpec>> = Object.fromEntries(
  MODIFIERS.map((spec) => [spec.id, spec]),
) as Record<ModifierId, ModifierSpec>;

export function resolveModifierEffects(modifiers?: readonly ModifierId[]): ModifierEffects {
  let scoreMultiplier = 1;
  let speedMultiplier = 1;
  let approachMultiplier = 1;
  let strict = false;
  let blind = false;
  let mirror = false;
  let pinyinHint = false;
  let allTone = false;
  let oneHand = false;

  if (modifiers) {
    const seen = new Set<ModifierId>();
    for (const id of modifiers) {
      if (seen.has(id)) continue;
      const spec = MODIFIER_MAP[id];
      if (!spec) continue;
      seen.add(id);
      scoreMultiplier *= spec.scoreMultiplier;
      speedMultiplier *= spec.speedMultiplier;
      approachMultiplier *= spec.approachMultiplier;
      if (spec.strict) strict = true;
      if (id === 'mangxie') blind = true;
      else if (id === 'jinghua') mirror = true;
      else if (id === 'qiaoyun') pinyinHint = true;
      else if (id === 'wushuang') allTone = true;
      else if (id === 'yizhichan') oneHand = true;
    }
  }

  return {
    scoreMultiplier: Math.round(scoreMultiplier * 100) / 100,
    speedMultiplier: Math.min(1.5, Math.max(0.75, Math.round(speedMultiplier * 100) / 100)),
    approachMultiplier: Math.min(1.5, Math.max(0.5, Math.round(approachMultiplier * 100) / 100)),
    strict,
    blind,
    mirror,
    pinyinHint,
    allTone,
    oneHand,
  };
}

export const ACCENT_KEY = 'Space';
export const BASE_KEYS: ReadonlySet<string> = new Set(['KeyF', 'KeyJ', 'KeyD', 'KeyK']);
export const LEFT_BASE_KEYS: ReadonlySet<string> = new Set(['KeyD', 'KeyF']);
export const RIGHT_BASE_KEYS: ReadonlySet<string> = new Set(['KeyJ', 'KeyK']);
export const OVERDRIVE_KEYS: ReadonlySet<string> = new Set(['ShiftLeft', 'ShiftRight']);

export const TONE_KEY_MAP: Readonly<Record<string, ToneDirection>> = {
  ArrowRight: 1,
  KeyD: 1,
  ArrowUp: 2,
  KeyW: 2,
  ArrowLeft: 3,
  KeyA: 3,
  ArrowDown: 4,
  KeyS: 4,
};

export const PURE_TONE_KEYS: ReadonlySet<string> = new Set([
  'ArrowRight',
  'ArrowUp',
  'ArrowLeft',
  'ArrowDown',
  'KeyW',
  'KeyA',
  'KeyS',
]);

export const TONE_DEFAULT_KEY: Readonly<Record<ToneDirection, string>> = {
  1: 'ArrowRight',
  2: 'ArrowUp',
  3: 'ArrowLeft',
  4: 'ArrowDown',
};

export const ALL_GAME_KEYS: ReadonlySet<string> = new Set([
  ...BASE_KEYS,
  ACCENT_KEY,
  ...PURE_TONE_KEYS,
]);

export const PREVENT_DEFAULT_KEYS: ReadonlySet<string> = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);
