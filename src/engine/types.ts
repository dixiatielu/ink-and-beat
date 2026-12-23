import type {
  CharStructure,
  ChartData,
  ChartNote,
  ChoiceBranch,
  FxTag,
  GameMode,
  LayoutOrientation,
  NoteType,
  PlayerSlot,
  ThemeId,
  ToneDirection,
} from '../chart';

export type { GameMode, PlayerSlot };

export type Judgement = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS';
export type Grade = 'S' | 'A' | 'B' | 'C';
export type GamePhase = 'menu' | 'tutorial' | 'story' | 'playing' | 'paused' | 'result' | 'editor';
export type TimingDelta = 'EARLY' | 'LATE' | 'EXACT';
export type NoteStatus = 'pending' | 'holding' | 'mashing' | 'charging' | 'hit' | 'missed';
export type KeyLane = 'base' | 'accent' | 'tone';

export type EngineSfxKind =
  | 'tap'
  | 'accent'
  | 'holdStart'
  | 'holdTick'
  | 'holdEnd'
  | 'holdBend'
  | 'holdTip'
  | 'mash'
  | 'mashComplete'
  | 'tone'
  | 'miss'
  | 'fuse'
  | 'split'
  | 'chargeStart'
  | 'chargeRelease'
  | 'gliss'
  | 'corruptPurify'
  | 'restFail'
  | 'overdriveStart'
  | 'overdriveEnd'
  | 'choice'
  | 'duelClaim'
  | 'interference'
  | 'seal';

export type ModifierId =
  | 'kuangcao'
  | 'mangxie'
  | 'feihong'
  | 'yanshi'
  | 'jinghua'
  | 'qiaoyun'
  | 'wushuang'
  | 'yizhichan';

export interface ModifierSpec {
  readonly id: ModifierId;
  readonly name: string;
  readonly sealChar: string;
  readonly subtitle: string;
  readonly description: string;
  readonly scoreMultiplier: number;
  readonly speedMultiplier: number;
  readonly approachMultiplier: number;
  readonly strict?: boolean;
}

export interface ModifierEffects {
  readonly scoreMultiplier: number;
  readonly speedMultiplier: number;
  readonly approachMultiplier: number;
  readonly strict: boolean;
  readonly blind: boolean;
  readonly mirror: boolean;
  readonly pinyinHint: boolean;
  readonly allTone: boolean;
  readonly oneHand: boolean;
}

export type InterferenceKind = 'ink' | 'glitch';

export interface InkInterference {
  kind: InterferenceKind;
  remainingMs: number;
  durationMs: number;
}

export interface DuelWindowState {
  remainingMs: number;
  durationMs: number;
  label: string;
  localHits: number;
  targetHits: number;
  claimed: boolean;
}

export interface InkState {
  /** Ink/overdrive gauge in `[0, 100]`. */
  gauge: number;
  overdriveActive: boolean;
  overdriveRemainingMs: number;
  overdriveDurationMs: number;
  /** Dry-ink (枯墨) intensity in `[0, 1]` driven by consecutive misses. */
  dryInk: number;
  consecutiveMisses: number;
  /** Temporary theme inversion override while Overdrive is active (`null` when inactive). */
  themeOverride: ThemeId | null;
  activeBranchId: string | null;
  /** Song timestamp (ms) until which horizontal mirror imagery stays active. */
  mirrorUntilMs: number;
  interference: InkInterference | null;
  duelWindow: DuelWindowState | null;
  feihuaChar: string | null;
}

/** Camera transform in normalized stage offsets (`{ x: 0, y: 0, zoom: 1, rotationDeg: 0 }` is neutral). */
export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  rotationDeg: number;
}

export interface NoteRuntimeState {
  note: ChartNote;
  status: NoteStatus;
  judgement?: Judgement;
  hitDeltaMs?: number;
  hitTimeMs?: number;
  holdProgress: number;
  holdCompleted: boolean;
  mashCount: number;
  mashTarget: number;
  lastMashTimeMs?: number;
  lastMashSide?: 'L' | 'R';
  resolvedTimeMs?: number;

  // --- Extended runtime tracking (populated by GameEngine; optional for v1 fixtures) ---
  splitIndex?: number;
  glissIndex?: number;
  chargeHeld?: boolean;
  chargeProgress?: number;
  bendsHit?: boolean[];
  chosenBranchId?: string;
  /** False when hidden `inner` note (outside Overdrive) or inactive `branchId`. Default `true`. */
  active?: boolean;
  assignedPlayer?: PlayerSlot;
}

/** Per-note outcome recorded for the 「一局一幅长卷」 calligraphy scroll & accuracy breakdown. */
export interface JudgedGlyphRecord {
  noteId: string;
  text: string;
  timeMs: number;
  judgement: Judgement;
  deltaMs: number;
  timing: TimingDelta;
  type: NoteType;
  theme: ThemeId;
  lineId?: string;
  orientation?: LayoutOrientation;
  isTone: boolean;
  isAccent: boolean;
  isInner: boolean;
  isFeihua: boolean;
  isCorrupt?: boolean;
  x: number;
  y: number;
}

export interface ScoreStats {
  score: number;
  combo: number;
  maxCombo: number;
  accuracy: number;
  grade: Grade;
  perfect: number;
  great: number;
  good: number;
  miss: number;
  totalJudged: number;
  totalExpected: number;
  isFullCombo: boolean;
  isAllPerfect: boolean;

  // --- Extended stats (always populated by GameEngine.getStats(); optional for tutorial aggregation) ---
  early?: number;
  late?: number;
  exact?: number;
  meanDeltaMs?: number;
  overdriveCount?: number;
  modifiers?: ModifierId[];
  scoreMultiplier?: number;
  mode?: GameMode;
  chosenBranches?: string[];
  p1Score?: number;
  p1Combo?: number;
  p2Score?: number;
  p2Combo?: number;
  judgedRecords?: JudgedGlyphRecord[];
  failed?: boolean;
}

export interface ActiveLyricLine {
  lineId: string;
  text: string;
  timeMs: number;
  endTimeMs: number;
  orientation?: LayoutOrientation;
}

export type KeyPresetId = 'standard' | 'split' | 'wasd' | 'onehand';

export interface CoopKeyGroup {
  left: string[];
  right: string[];
  accent: string[];
  tone: Record<ToneDirection, string[]>;
}

/** Keybinding configuration matching the persisted shape in `src/engine/keybindings.ts`. */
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

/** Unified pointer/touch gesture action (strict superset of `PointerGesture` in `pointerInput.ts`). */
export type PointerAction =
  | { kind: 'tap'; nx: number; ny: number; side?: 'L' | 'R'; pointerId?: number }
  | { kind: 'dualTap'; nx: number; ny: number }
  | { kind: 'holdStart'; nx: number; ny: number; side?: 'L' | 'R'; pointerId?: number }
  | { kind: 'holdMove'; nx: number; ny: number; pointerId?: number }
  | { kind: 'holdEnd'; nx: number; ny: number; pointerId?: number; wasSwipe?: boolean }
  | {
      kind: 'swipe';
      nx: number;
      ny: number;
      tone: ToneDirection;
      isVGesture?: boolean;
      angle?: number;
      pointerId?: number;
    }
  | {
      kind: 'slash';
      nx: number;
      ny: number;
      x0?: number;
      y0?: number;
      x1?: number;
      y1?: number;
      pointerId?: number;
    }
  | { kind: 'overdrive'; nx?: number; ny?: number }
  | { kind: 'choice'; side: 'L' | 'R'; branchId?: string; nx?: number; ny?: number };

export type EngineEvent =
  | {
      kind: 'judge';
      note: ChartNote;
      judgement: Judgement;
      deltaMs: number;
      timing: TimingDelta;
      combo: number;
      isDouble: boolean;
      player?: PlayerSlot;
      timeMs: number;
      x: number;
      y: number;
    }
  | { kind: 'holdStart'; note: ChartNote; judgement: Judgement; timeMs: number }
  | { kind: 'holdTick'; note: ChartNote; progress: number; x: number; y: number; timeMs: number }
  | {
      kind: 'holdBend';
      note: ChartNote;
      bendIndex: number;
      tone: ToneDirection;
      hit: boolean;
      x: number;
      y: number;
      timeMs: number;
    }
  | {
      kind: 'holdEnd';
      note: ChartNote;
      completed: boolean;
      judgement: Judgement;
      timeMs: number;
      x: number;
      y: number;
    }
  | { kind: 'mashHit'; note: ChartNote; count: number; target: number; alternated: boolean; timeMs: number }
  | { kind: 'mashComplete'; note: ChartNote; count: number; target: number; judgement: Judgement; timeMs: number }
  | {
      kind: 'fuseHit';
      note: ChartNote;
      judgement: Judgement;
      parts: string[];
      structure: CharStructure;
      x: number;
      y: number;
      timeMs: number;
    }
  | {
      kind: 'splitStep';
      note: ChartNote;
      stepIndex: number;
      totalSteps: number;
      part: string;
      completed: boolean;
      x: number;
      y: number;
      timeMs: number;
    }
  | { kind: 'chargeStart'; note: ChartNote; x: number; y: number; timeMs: number }
  | {
      kind: 'glissStep';
      note: ChartNote;
      stepIndex: number;
      totalSteps: number;
      tone: ToneDirection;
      completed: boolean;
      x: number;
      y: number;
      timeMs: number;
    }
  | {
      kind: 'corruptPurify';
      note: ChartNote;
      corruptText: string;
      text: string;
      judgement: Judgement;
      x: number;
      y: number;
      timeMs: number;
    }
  | { kind: 'restResult'; note: ChartNote; passed: boolean; x: number; y: number; timeMs: number }
  | { kind: 'branchSelect'; note: ChartNote; branch: ChoiceBranch; timeMs: number }
  | { kind: 'branchEnd'; previousBranchId: string | null; timeMs: number }
  | { kind: 'overdriveStart'; theme: ThemeId; durationMs: number; timeMs: number }
  | { kind: 'overdriveEnd'; theme: ThemeId; timeMs: number }
  | { kind: 'camera'; target: CameraState; durationMs: number; timeMs: number }
  | { kind: 'duelStart'; label: string; durationMs: number; targetHits: number; timeMs: number }
  | { kind: 'duelClaim'; label: string; winner: 'local' | 'remote'; timeMs: number }
  | { kind: 'duelEnd'; label: string; claimed: boolean; timeMs: number }
  | {
      kind: 'interference';
      effect: InterferenceKind;
      durationMs: number;
      fromPlayer?: string;
      timeMs: number;
    }
  | { kind: 'interferenceSend'; effect: InterferenceKind; timeMs: number }
  | { kind: 'feihuaHit'; note: ChartNote; char: string; bonusScore: number; x: number; y: number; timeMs: number }
  | {
      kind: 'fx';
      fx: FxTag;
      intensity: number;
      x: number;
      y: number;
      text?: string;
      note?: ChartNote;
      timeMs: number;
    }
  | { kind: 'themeChange'; from: ThemeId; to: ThemeId; transitionMs: number; timeMs: number }
  | { kind: 'sectionChange'; label: string; timeMs: number }
  | { kind: 'toneFlash'; tone: ToneDirection; x: number; y: number; timeMs: number }
  | { kind: 'keyPress'; code: string; lane: KeyLane; timeMs: number }
  | {
      kind: 'sfx';
      sfx: EngineSfxKind;
      theme: ThemeId;
      tone?: ToneDirection;
      intensity?: number;
    }
  | { kind: 'fail'; reason: 'suddenDeath'; stats: ScoreStats; timeMs: number }
  | { kind: 'complete'; stats: ScoreStats };

export interface FrameSnapshot {
  chart: ChartData;
  songTimeMs: number;
  durationMs: number;
  bpm: number;
  beat: number;
  beatPhase: number;
  theme: ThemeId;
  sectionLabel: string;
  activeLyric: ActiveLyricLine | null;
  notes: readonly NoteRuntimeState[];
  stats: ScoreStats;
  heldKeys: ReadonlySet<string>;
  finished: boolean;

  // --- Extended snapshot state (always populated by GameEngine.getSnapshot(); optional for v1 callers) ---
  ink?: InkState;
  camera?: CameraState;
  mode?: GameMode;
  modifiers?: readonly ModifierId[];
  approachMultiplier?: number;
  speedMultiplier?: number;
}

export interface GameEngineOptions {
  autoplay?: boolean;
  mode?: GameMode;
  modifiers?: readonly ModifierId[];
  feihuaChar?: string | null;
  initialInkGauge?: number;
  keyBindings?: KeyBindings;
  onPauseRequest?: () => void;
  onRestartRequest?: () => void;
}
