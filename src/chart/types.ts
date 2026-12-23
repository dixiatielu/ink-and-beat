export type ThemeId = 'ink' | 'glitch';

export type NoteType =
  | 'tap'
  | 'hold'
  | 'mash'
  | 'tone'
  | 'fuse'
  | 'split'
  | 'charge'
  | 'gliss'
  | 'pingze'
  | 'corrupt'
  | 'rest'
  | 'choice';

export type KeyHint = 'F' | 'J' | 'SPACE';

/** Mandarin tone direction: 1: → 一声, 2: ↑ 二声, 3: ← 三声, 4: ↓ 四声 */
export type ToneDirection = 1 | 2 | 3 | 4;

/** Radical/structural decomposition layout for `fuse` (合字) and `split` (拆字). */
export type CharStructure = 'lr' | 'tb' | 'tri';

/** Ping-ze tonal polarity: `ping` (平) = 1|2 (→/↑), `ze` (仄) = 3|4 (←/↓). */
export type PingZePolarity = 'ping' | 'ze';

/** Tail release behavior/cue for a `hold` note. */
export type HoldReleaseTip = 'release' | 'space';

/** Input style for a `mash` note (`rapid` default, or `chargeSeq` hold Space + tap F/J). */
export type MashMode = 'rapid' | 'chargeSeq';

/** Semantic imagery tags driving kinetic FX and glyph choreography. */
export type SemanticTag = 'wind' | 'water' | 'mirror' | 'fall' | 'fire' | 'blade';

export type FxTag =
  | 'shake'
  | 'slash'
  | 'rain'
  | 'burst'
  | SemanticTag
  | 'glitchBurst'
  | 'inkSplatter';

export type LayoutOrientation = 'vertical' | 'horizontal';

/** Player assignment for local co-op (`1`, `2`, or `'both'`). */
export type PlayerSlot = 1 | 2 | 'both';

/** Built-in track identifiers, retained for imported charts. */
export type SynthTrackId = 'moren' | 'chixia' | 'saibo';

/** Structured chart difficulty selectable by players. */
export type ChartDifficulty = 'easy' | 'normal' | 'master';

/** Structured difficulty tier in `ChartMeta`. */
export type DifficultyTier = 'easy' | 'normal' | 'master' | 'coop';

/** Top-level gameplay modes (defined here to avoid circular imports with `engine`). */
export type GameMode = 'solo' | 'medley' | 'coop' | 'duel';

/** Normalized stage coordinates in [0, 1]. */
export interface Vec2 {
  x: number;
  y: number;
}

/** Mid-hold directional flick (折笔) at normalized path progress in (0, 1). */
export interface HoldBend {
  progress: number;
  tone: ToneDirection;
}

/** Selectable branch option on a `choice` (择字分歧) note. */
export interface ChoiceBranch {
  id: string;
  text: string;
  side: 'L' | 'R';
  label?: string;
  theme?: ThemeId;
}

/** Lightweight offline audio analysis payload produced by `src/audio/analyzer.ts`. */
export interface AudioAnalysis {
  bpm: number;
  onsetsMs: number[];
  beatsMs: number[];
  chorusMs: number[];
  durationMs: number;
  peakEnergy?: number;
}

export interface ChartNote {
  id: string;
  timeMs: number;
  type: NoteType;
  text: string;
  x: number;
  y: number;
  keyHint?: KeyHint;
  accent?: boolean;
  durationMs?: number;
  path?: Vec2[];
  targetHits?: number;
  tone?: ToneDirection;
  fx?: FxTag[];
  scale?: number;
  approachMs?: number;
  lineId?: string;
  orientation?: LayoutOrientation;
  rotationDeg?: number;

  // --- Optional extensions (100% backwards-compatible with existing v1 charts) ---
  /** Radical/component parts for `fuse` (合字) and `split` (拆字). */
  parts?: string[];
  /** Structural layout for `fuse` and `split` (`lr` | `tb` | `tri`). */
  structure?: CharStructure;
  /** Interval in ms between sequential hits for `split` or `gliss` (default 180). */
  stepMs?: number;
  /** Pre-hit press-and-hold charge duration in ms for `charge` (顿笔/蘸墨, default 300). */
  chargeMs?: number;
  /** Ordered tone contour sequence for `gliss` (戏腔滑调), e.g. `[4, 2]`. */
  toneSeq?: ToneDirection[];
  /** Tonal polarity for `pingze` (平仄). */
  polarity?: PingZePolarity;
  /** Corrupted display glyph for `corrupt` (勘误字); `text` is the purified glyph. */
  corruptText?: string;
  /** Branch options for `choice` (择字分歧). */
  branches?: ChoiceBranch[];

  /** Mid-hold directional flicks for `hold`. */
  bends?: HoldBend[];
  /** Tail release cue for `hold`. */
  releaseTip?: HoldReleaseTip;
  /** Allows a `hold` to overlap concurrently with another active hold/note. */
  allowOverlap?: boolean;
  /** Interaction style for `mash`. */
  mashMode?: MashMode;
  /** Lowercase pinyin initial (e.g. `'f'`) for `tone` (used by 巧韵 modifier & visual hints). */
  pinyinInitial?: string;

  /** Hidden 「里句」 bonus note revealed & active only while Overdrive is active. */
  inner?: boolean;
  /** Note is active only while `InkState.activeBranchId === branchId`. */
  branchId?: string;
  /** Co-op player assignment (`1`, `2`, or `'both'`). */
  player?: PlayerSlot;
  /** Semantic imagery tag driving kinetic FX. */
  semantic?: SemanticTag;
  /** When true, glyph subtly scrambles during approach before locking into `text`. */
  scrambleOnApproach?: boolean;
  /** Marks a note participating in a duel (抢字夺魁) window. */
  duel?: boolean;
  /** Marks a note matching the active 飞花令 character for bonus score. */
  feihuaBonus?: boolean;
}

export type ChartEvent =
  | { timeMs: number; type: 'theme'; theme: ThemeId; transitionMs?: number; branchId?: string }
  | {
      timeMs: number;
      type: 'fx';
      fx: FxTag;
      intensity?: number;
      x?: number;
      y?: number;
      branchId?: string;
    }
  | { timeMs: number; type: 'section'; label: string; branchId?: string }
  | {
      timeMs: number;
      type: 'lyric';
      lineId: string;
      text: string;
      endTimeMs: number;
      orientation?: LayoutOrientation;
      branchId?: string;
    }
  | {
      timeMs: number;
      type: 'camera';
      x?: number;
      y?: number;
      zoom?: number;
      rotationDeg?: number;
      durationMs?: number;
      branchId?: string;
    }
  | { timeMs: number; type: 'branchEnd' }
  | { timeMs: number; type: 'duel'; durationMs: number; label?: string };

export interface ChartMeta {
  id: string;
  title: string;
  subtitle?: string;
  artist?: string;
  bpm: number;
  durationMs: number;
  approachMs?: number;
  initialTheme: ThemeId;
  difficulty?: string;
  difficultyTier?: DifficultyTier;
  audioSource?: 'demo' | 'local' | 'synth';
  synthTrackId?: SynthTrackId;
}

export interface ChartData {
  version: 1;
  meta: ChartMeta;
  notes: ChartNote[];
  events: ChartEvent[];
}

export interface LrcLine {
  timeMs: number;
  text: string;
}

export interface LrcChartOptions {
  title: string;
  durationMs: number;
  bpm?: number;
  initialTheme?: ThemeId;
  autoSwitchTheme?: boolean;
  analysis?: AudioAnalysis;
  mode?: GameMode;
  feihuaChar?: string;
  difficulty?: ChartDifficulty;
  onWarning?: (message: string) => void;
}
