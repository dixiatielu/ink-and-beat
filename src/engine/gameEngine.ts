import type {
  CharStructure,
  ChartData,
  ChartEvent,
  ChartNote,
  ChoiceBranch,
  FxTag,
  GameMode,
  PingZePolarity,
  PlayerSlot,
  SampledHoldBend,
  ThemeId,
  ToneDirection,
} from '../chart';
import { CHART_EVENT_PRIORITY, isAccentNote, sampleHoldBends, sampleHoldPath } from '../chart';
import {
  ACCENT_KEY,
  ACCENT_SCORE_MULTIPLIER,
  ACCURACY_WEIGHT,
  AUTOPLAY_MASH_INTERVAL_MS,
  BASE_SCORE,
  CAMERA_DEFAULT_DURATION_MS,
  CHARGE_DEFAULT_MS,
  CHARGE_EARLY_WINDOW_MS,
  CHARGE_MIN_RATIO,
  CHOICE_WINDOW_MS,
  COMBO_MULTIPLIER_CAP,
  COMBO_MULTIPLIER_STEP,
  CORRUPT_PURIFY_BONUS,
  DEFAULT_CAMERA_STATE,
  DRY_INK_MISS_THRESHOLD,
  DUEL_CLAIM_BONUS,
  DUEL_DEFAULT_TARGET_HITS,
  EXACT_TIMING_WINDOW_MS,
  FEIHUA_SCORE_MULTIPLIER,
  FUSE_CHORD_WINDOW_MS,
  FUSE_SCORE_MULTIPLIER,
  GHOST_TAP_SFX_INTENSITY,
  GLISS_DEFAULT_STEP_MS,
  HOLD_BEND_BONUS,
  HOLD_BEND_WINDOW_MS,
  HOLD_COMPLETE_BONUS,
  HOLD_DEFAULT_DURATION_MS,
  HOLD_MIN_DURATION_MS,
  HOLD_PARTIAL_GOOD_RATIO,
  HOLD_RELEASE_GRACE_MS,
  HOLD_TICK_INTERVAL_MS,
  HOLD_TICK_SCORE,
  HOLD_TICK_SFX_INTENSITY,
  HOLD_TIP_BONUS,
  HOLD_TIP_WINDOW_MS,
  INK_GAUGE_FEIHUA_BONUS,
  INK_GAUGE_GAIN,
  INK_GAUGE_MAX,
  INK_GAUGE_TONE_BONUS,
  INNER_NOTE_SCORE_MULTIPLIER,
  INTERFERENCE_DEFAULT_DURATION_MS,
  JUDGE_WINDOWS,
  LEFT_BASE_KEYS,
  LYRIC_LINGER_MS,
  MASH_COMPLETE_BONUS,
  MASH_DEFAULT_DURATION_MS,
  MASH_DEFAULT_TARGET,
  MASH_GOOD_RATIO,
  MASH_GREAT_RATIO,
  MASH_HIT_ALT_SCORE,
  MASH_HIT_SCORE,
  MASH_MIN_DURATION_MS,
  MIRROR_FX_DURATION_MS,
  MODIFIER_MAP,
  OVERDRIVE_DURATION_MS,
  OVERDRIVE_KEYS,
  OVERDRIVE_SCORE_MULTIPLIER,
  REST_PENALTY_WINDOW_MS,
  RIGHT_BASE_KEYS,
  SPLIT_DEFAULT_STEP_MS,
  STRICT_JUDGE_WINDOWS,
  TONE_DEFAULT_KEY,
  TONE_KEY_MAP,
  TONE_SCORE_MULTIPLIER,
  createDefaultCameraState,
  createDefaultInkState,
  resolveModifierEffects,
} from './constants';
import type {
  ActiveLyricLine,
  CameraState,
  CoopKeyGroup,
  EngineEvent,
  FrameSnapshot,
  GameEngineOptions,
  Grade,
  InkState,
  InterferenceKind,
  JudgedGlyphRecord,
  Judgement,
  KeyBindings,
  KeyLane,
  ModifierEffects,
  ModifierId,
  NoteRuntimeState,
  PointerAction,
  ScoreStats,
  TimingDelta,
} from './types';

type HitJudgement = Exclude<Judgement, 'MISS'>;
type CoopPlayer = 1 | 2;

interface JudgeWindows {
  readonly PERFECT: number;
  readonly GREAT: number;
  readonly GOOD: number;
}

interface CompiledLaneGroup {
  left: Set<string>;
  right: Set<string>;
  base: Set<string>;
  accent: Set<string>;
  toneByCode: Map<string, ToneDirection[]>;
  all: Set<string>;
}

interface CompiledBindings {
  solo: CompiledLaneGroup;
  coopP1: CompiledLaneGroup;
  coopP2: CompiledLaneGroup;
  overdrive: Set<string>;
  allSolo: Set<string>;
  allCoop: Set<string>;
}

interface KeyRole {
  player: CoopPlayer | null;
  isBaseLeft: boolean;
  isBaseRight: boolean;
  isBase: boolean;
  isAccent: boolean;
  tones: readonly ToneDirection[];
  isOverdrive: boolean;
  fromPointer?: boolean;
  isSlash?: boolean;
  isDualTap?: boolean;
  isVGesture?: boolean;
  side?: 'L' | 'R';
  anchorKey?: string;
}

interface CameraAnimation {
  from: CameraState;
  to: CameraState;
  startMs: number;
  durationMs: number;
}

interface NoteInternalMeta {
  provisionalJudgement?: HitJudgement;
  provisionalHeadScore: number;
  provisionalHeadPlayer: PlayerSlot;
  provisionalPrevCombo: number;
  provisionalPrevMaxCombo: number;
  headJudgeSerial: number;
  holdTickCountPaid: number;
  holdTickScorePaid: number;
  autoplayNextMashMs: number;
  anchorKey: string | null;
  anchorPlayer: CoopPlayer | null;
  sampledBends: SampledHoldBend[];
  bendsMissed: boolean[];
  holdTipAwarded: boolean;
  fuseTokens: Set<string>;
  fuseCodes: Set<string>;
  fuseFirstPressMs: number;
  chargeSeqReady: boolean;
  recorded: boolean;
}

interface ToneCandidate {
  index: number;
  effectiveTimeMs: number;
  tone: ToneDirection;
  kind: 'tone' | 'pingze' | 'gliss';
  viaAlpha: boolean;
}

interface ActionCandidate {
  index: number;
  effectiveTimeMs: number;
  tiePriority: number;
  kind:
    | 'tap'
    | 'hold'
    | 'mash'
    | 'chargeSeq'
    | 'fuse'
    | 'fuseSpaceFallback'
    | 'split'
    | 'charge'
    | 'corrupt'
    | 'choice'
    | 'tone'
    | 'pingze'
    | 'gliss';
}

const TONE_DIRECTIONS: readonly ToneDirection[] = [1, 2, 3, 4];
const GLISS_FOLLOWUP_WINDOW_MS = 240;
const SPLIT_FOLLOWUP_GRACE_MS = 70;
const DRY_INK_HIT_RECOVERY = 0.14;
const INK_THEME_BONUS_MULT = 1.15;
const GLITCH_THEME_BONUS_MULT = 1.2;
const INNER_REVEAL_LEAD_MS = 150;
const INNER_HIDE_GRACE_MS = 150;
const CHARGE_MIN_LEAD_BEFORE_HIT_MS = 30;
const REST_AVOID_SCORE = HOLD_TIP_BONUS;
const POINTER_PAIR_TOLERANCE_MS = 2;
const DEFAULT_POINTER_ANCHOR = 'pointer:default';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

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

function cloneToneRecord(tone: Record<ToneDirection, string[]>): Record<ToneDirection, string[]> {
  return { 1: [...tone[1]], 2: [...tone[2]], 3: [...tone[3]], 4: [...tone[4]] };
}

function cloneCoopGroup(group: CoopKeyGroup): CoopKeyGroup {
  return {
    left: [...group.left],
    right: [...group.right],
    accent: [...group.accent],
    tone: cloneToneRecord(group.tone),
  };
}

function cloneKeyBindings(kb: KeyBindings): KeyBindings {
  return {
    preset: kb.preset,
    baseLeft: [...kb.baseLeft],
    baseRight: [...kb.baseRight],
    accent: [...kb.accent],
    overdrive: [...kb.overdrive],
    tone: cloneToneRecord(kb.tone),
    coopP1: cloneCoopGroup(kb.coopP1),
    coopP2: cloneCoopGroup(kb.coopP2),
  };
}

function compileLaneGroup(
  leftList: readonly string[],
  rightList: readonly string[],
  accentList: readonly string[],
  toneMap: Readonly<Record<ToneDirection, readonly string[]>>,
): CompiledLaneGroup {
  const left = new Set<string>(leftList.filter(Boolean));
  const right = new Set<string>(rightList.filter(Boolean));
  const base = new Set<string>([...left, ...right]);
  const accent = new Set<string>(accentList.filter(Boolean));
  const toneByCode = new Map<string, ToneDirection[]>();
  const all = new Set<string>([...base, ...accent]);

  for (const dir of TONE_DIRECTIONS) {
    for (const code of toneMap[dir]) {
      if (!code) continue;
      all.add(code);
      const existing = toneByCode.get(code);
      if (existing) {
        if (!existing.includes(dir)) existing.push(dir);
      } else {
        toneByCode.set(code, [dir]);
      }
    }
  }

  return { left, right, base, accent, toneByCode, all };
}

function compileBindings(kb: KeyBindings): CompiledBindings {
  const solo = compileLaneGroup(kb.baseLeft, kb.baseRight, kb.accent, kb.tone);
  const coopP1 = compileLaneGroup(kb.coopP1.left, kb.coopP1.right, kb.coopP1.accent, kb.coopP1.tone);
  const coopP2 = compileLaneGroup(kb.coopP2.left, kb.coopP2.right, kb.coopP2.accent, kb.coopP2.tone);
  const overdrive = new Set<string>(kb.overdrive.filter(Boolean));
  const allSolo = new Set<string>([...solo.all, ...overdrive]);
  const allCoop = new Set<string>([...coopP1.all, ...coopP2.all, ...overdrive]);
  return { solo, coopP1, coopP2, overdrive, allSolo, allCoop };
}

function dedupeModifierIds(modifiers?: readonly ModifierId[]): ModifierId[] {
  if (!modifiers || modifiers.length === 0) {
    return [];
  }
  const seen = new Set<ModifierId>();
  const out: ModifierId[] = [];
  for (const id of modifiers) {
    if (!seen.has(id) && MODIFIER_MAP[id]) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function getAlphaInitial(code: string): string | null {
  if (code.length !== 4 || !code.startsWith('Key')) {
    return null;
  }
  const ch = code.charCodeAt(3);
  if (ch >= 65 && ch <= 90) {
    return String.fromCharCode(ch + 32);
  }
  return null;
}

function matchesPinyinInitial(pinyinInitial: string | undefined, alphaChar: string): boolean {
  if (!pinyinInitial) {
    return false;
  }
  const trimmed = pinyinInitial.trim().toLowerCase();
  return trimmed.length > 0 && trimmed[0] === alphaChar;
}

function getCharStructure(note: ChartNote): CharStructure {
  if (note.structure === 'lr' || note.structure === 'tb' || note.structure === 'tri') {
    return note.structure;
  }
  return note.parts && note.parts.length >= 3 ? 'tri' : 'lr';
}

function getSplitTotalSteps(note: ChartNote): number {
  if (note.parts && note.parts.length >= 2) {
    return note.parts.length;
  }
  return getCharStructure(note) === 'tri' ? 3 : 2;
}

function getSplitStepMs(note: ChartNote): number {
  return clamp(note.stepMs ?? SPLIT_DEFAULT_STEP_MS, 60, 1200);
}

function getGlissToneSeq(note: ChartNote): readonly ToneDirection[] {
  if (note.toneSeq && note.toneSeq.length > 0) {
    return note.toneSeq;
  }
  const first: ToneDirection = note.tone ?? 4;
  return [first, first === 4 ? 2 : 4];
}

function getGlissStepMs(note: ChartNote): number {
  return clamp(note.stepMs ?? GLISS_DEFAULT_STEP_MS, 60, 1200);
}

function getChargeMs(note: ChartNote): number {
  return clamp(note.chargeMs ?? CHARGE_DEFAULT_MS, 80, 2000);
}

function getPingZePolarity(note: ChartNote): PingZePolarity {
  if (note.polarity === 'ping' || note.polarity === 'ze') {
    return note.polarity;
  }
  return note.tone === 3 || note.tone === 4 ? 'ze' : 'ping';
}

function matchesPingZe(polarity: PingZePolarity, tone: ToneDirection): boolean {
  return polarity === 'ping' ? tone === 1 || tone === 2 : tone === 3 || tone === 4;
}

function getHoldDuration(note: ChartNote): number {
  return Math.max(HOLD_MIN_DURATION_MS, note.durationMs ?? HOLD_DEFAULT_DURATION_MS);
}

function computeOwedHoldTicks(note: ChartNote, upToMs: number, completed: boolean): number {
  const playableSpan = Math.max(0, getHoldDuration(note) - HOLD_RELEASE_GRACE_MS);
  const elapsed = completed ? playableSpan : clamp(upToMs - note.timeMs, 0, playableSpan);
  return Math.floor(elapsed / HOLD_TICK_INTERVAL_MS);
}

function getMashDuration(note: ChartNote): number {
  return Math.max(MASH_MIN_DURATION_MS, note.durationMs ?? MASH_DEFAULT_DURATION_MS);
}

function getMashTarget(note: ChartNote): number {
  if (note.targetHits !== undefined) {
    return Math.max(1, Math.round(note.targetHits));
  }
  if (note.mashMode === 'chargeSeq') {
    const chars = Array.from(note.text.trim());
    return Math.max(1, chars.length);
  }
  return MASH_DEFAULT_TARGET;
}

function getAutoplayMashInterval(durationMs: number, targetHits: number): number {
  if (targetHits <= 1) {
    return AUTOPLAY_MASH_INTERVAL_MS;
  }
  const maxSafeInterval = Math.floor((durationMs - 60) / targetHits);
  return Math.max(1, Math.min(AUTOPLAY_MASH_INTERVAL_MS, maxSafeInterval));
}

function classifyTiming(deltaMs: number): TimingDelta {
  if (Math.abs(deltaMs) <= EXACT_TIMING_WINDOW_MS) {
    return 'EXACT';
  }
  return deltaMs < 0 ? 'EARLY' : 'LATE';
}

function isToneCategory(note: ChartNote): boolean {
  return note.type === 'tone' || note.type === 'pingze' || note.type === 'gliss';
}

function isPointerAnchor(anchor: string | null): boolean {
  return anchor !== null && anchor.startsWith('pointer:');
}

function pointerAnchorKey(pointerId: number | undefined): string {
  return pointerId !== undefined ? `pointer:${pointerId}` : DEFAULT_POINTER_ANCHOR;
}

export function classifyJudgement(
  absDeltaMs: number,
  windows: JudgeWindows = JUDGE_WINDOWS,
): Judgement {
  const abs = Math.abs(absDeltaMs);
  if (!Number.isFinite(abs) || abs > windows.GOOD) {
    return 'MISS';
  }
  if (abs <= windows.PERFECT) {
    return 'PERFECT';
  }
  if (abs <= windows.GREAT) {
    return 'GREAT';
  }
  return 'GOOD';
}

export function computeGrade(accuracy: number): Grade {
  if (accuracy >= 95) {
    return 'S';
  }
  if (accuracy >= 85) {
    return 'A';
  }
  if (accuracy >= 70) {
    return 'B';
  }
  return 'C';
}

export class GameEngine {
  private chart!: ChartData;
  private readonly options: GameEngineOptions;
  private autoplay: boolean;
  private mode: GameMode;
  private modifierIds: ModifierId[];
  private modifierEffects: ModifierEffects;
  private feihuaChar: string | null;
  private keyBindings: KeyBindings;
  private bindings: CompiledBindings;

  private notes: NoteRuntimeState[] = [];
  private noteMeta: NoteInternalMeta[] = [];
  private sortedEvents: ChartEvent[] = [];
  private nextEventIndex = 0;
  private maxPreHitLeadMs = CHOICE_WINDOW_MS;

  private baseTheme: ThemeId = 'ink';
  private sectionLabel = '';
  private activeLyric: ActiveLyricLine | null = null;
  private ink: InkState = createDefaultInkState(null);
  private overdriveEndMs = -Infinity;
  private interferenceEndMs = -Infinity;
  private duelEndMs = -Infinity;
  private camera: CameraState = createDefaultCameraState();
  private cameraAnim: CameraAnimation | null = null;
  private lastSongTimeMs = 0;
  private autoplayChoiceToggle = false;

  private readonly heldKeys = new Set<string>();
  private readonly activePointerAnchors = new Set<string>();
  private readonly pointerConsumed = new Set<number>();
  private lastTapPointer: { pointerId: number; songTimeMs: number } | null = null;
  private lastDualTapHitMs = -Infinity;
  private holdReacquireStartMs = -Infinity;
  private holdReacquireUntilMs = -Infinity;
  private pendingEvents: EngineEvent[] = [];

  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private perfect = 0;
  private great = 0;
  private good = 0;
  private miss = 0;
  private totalJudged = 0;
  private judgeSerial = 0;
  private early = 0;
  private late = 0;
  private exact = 0;
  private deltaSumMs = 0;
  private deltaCount = 0;
  private overdriveCount = 0;
  private chosenBranches: string[] = [];
  private p1Score = 0;
  private p1Combo = 0;
  private p2Score = 0;
  private p2Combo = 0;
  private judgedRecords: JudgedGlyphRecord[] = [];
  private completed = false;

  constructor(chart: ChartData, options: GameEngineOptions = {}) {
    this.options = options;
    this.autoplay = options.autoplay === true;
    this.mode = options.mode ?? 'solo';
    this.modifierIds = dedupeModifierIds(options.modifiers);
    this.modifierEffects = resolveModifierEffects(this.modifierIds);
    const trimmedFeihua = options.feihuaChar?.trim() ?? '';
    this.feihuaChar = trimmedFeihua.length > 0 ? (Array.from(trimmedFeihua)[0] ?? null) : null;
    this.keyBindings = options.keyBindings
      ? cloneKeyBindings(options.keyBindings)
      : createDefaultKeyBindings();
    this.bindings = compileBindings(this.keyBindings);
    this.reset(chart);
  }

  reset(chart?: ChartData): void {
    if (chart) {
      this.chart = chart;
    }

    const indexedNotes = this.chart.notes.map((note, idx) => ({ note, idx }));
    indexedNotes.sort((a, b) => a.note.timeMs - b.note.timeMs || a.idx - b.idx);

    const linePlayerMap = new Map<string, CoopPlayer>();
    let nextCoopPlayer: CoopPlayer = 1;
    let wushuangTapCount = 0;
    let maxLead = Math.max(CHOICE_WINDOW_MS, JUDGE_WINDOWS.GOOD, REST_PENALTY_WINDOW_MS);

    this.notes = [];
    this.noteMeta = [];

    for (const { note: rawNote } of indexedNotes) {
      let note = rawNote;
      // 无双词眼: deterministically upgrade alternating non-accent `tap` notes with verified tones to `pingze`.
      if (
        this.modifierEffects.allTone &&
        rawNote.type === 'tap' &&
        !isAccentNote(rawNote) &&
        (rawNote.tone !== undefined || rawNote.polarity !== undefined)
      ) {
        wushuangTapCount += 1;
        if (wushuangTapCount % 2 === 1) {
          note = {
            ...rawNote,
            type: 'pingze',
            polarity: rawNote.polarity ?? (rawNote.tone === 3 || rawNote.tone === 4 ? 'ze' : 'ping'),
          };
        }
      }

      if (note.type === 'charge') {
        const chargeLead = getChargeMs(note) + Math.max(CHARGE_EARLY_WINDOW_MS, JUDGE_WINDOWS.GOOD);
        if (chargeLead > maxLead) {
          maxLead = chargeLead;
        }
      }

      let assignedPlayer: PlayerSlot;
      if (note.player !== undefined) {
        assignedPlayer = note.player;
      } else if (this.mode === 'coop') {
        if (
          note.type === 'fuse' ||
          note.type === 'mash' ||
          note.type === 'choice' ||
          note.type === 'rest'
        ) {
          assignedPlayer = 'both';
        } else if (note.lineId !== undefined) {
          const existing = linePlayerMap.get(note.lineId);
          if (existing !== undefined) {
            assignedPlayer = existing;
          } else {
            assignedPlayer = nextCoopPlayer;
            linePlayerMap.set(note.lineId, assignedPlayer);
            nextCoopPlayer = nextCoopPlayer === 1 ? 2 : 1;
          }
        } else {
          assignedPlayer = nextCoopPlayer;
          nextCoopPlayer = nextCoopPlayer === 1 ? 2 : 1;
        }
      } else {
        assignedPlayer = 'both';
      }

      const sampledBends =
        note.type === 'hold' && note.bends && note.bends.length > 0
          ? sampleHoldBends(note, HOLD_DEFAULT_DURATION_MS)
          : [];
      const active = !note.inner && !note.branchId;

      this.notes.push({
        note,
        status: 'pending',
        holdProgress: 0,
        holdCompleted: false,
        mashCount: 0,
        mashTarget: note.type === 'mash' ? getMashTarget(note) : 0,
        splitIndex: 0,
        glissIndex: 0,
        chargeHeld: false,
        chargeProgress: 0,
        bendsHit: sampledBends.map(() => false),
        active,
        assignedPlayer,
      });

      this.noteMeta.push({
        provisionalHeadScore: 0,
        provisionalHeadPlayer: assignedPlayer,
        provisionalPrevCombo: 0,
        provisionalPrevMaxCombo: 0,
        headJudgeSerial: 0,
        holdTickCountPaid: 0,
        holdTickScorePaid: 0,
        autoplayNextMashMs: note.timeMs,
        anchorKey: null,
        anchorPlayer: null,
        sampledBends,
        bendsMissed: sampledBends.map(() => false),
        holdTipAwarded: false,
        fuseTokens: new Set<string>(),
        fuseCodes: new Set<string>(),
        fuseFirstPressMs: -Infinity,
        chargeSeqReady: false,
        recorded: false,
      });
    }

    this.maxPreHitLeadMs = maxLead;

    const indexedEvents = this.chart.events.map((event, idx) => ({ event, idx }));
    indexedEvents.sort(
      (a, b) =>
        a.event.timeMs - b.event.timeMs ||
        CHART_EVENT_PRIORITY[a.event.type] - CHART_EVENT_PRIORITY[b.event.type] ||
        a.idx - b.idx,
    );
    this.sortedEvents = indexedEvents.map((entry) => entry.event);
    this.nextEventIndex = 0;

    this.baseTheme = this.chart.meta.initialTheme;
    this.sectionLabel = '';
    this.activeLyric = null;
    this.ink = createDefaultInkState(this.feihuaChar);
    if (
      this.options.initialInkGauge !== undefined &&
      Number.isFinite(this.options.initialInkGauge)
    ) {
      this.ink.gauge = clamp(this.options.initialInkGauge, 0, INK_GAUGE_MAX);
    }
    this.overdriveEndMs = -Infinity;
    this.interferenceEndMs = -Infinity;
    this.duelEndMs = -Infinity;
    this.camera = createDefaultCameraState();
    this.cameraAnim = null;
    this.lastSongTimeMs = 0;
    this.autoplayChoiceToggle = false;

    this.heldKeys.clear();
    this.activePointerAnchors.clear();
    this.pointerConsumed.clear();
    this.lastTapPointer = null;
    this.lastDualTapHitMs = -Infinity;
    this.holdReacquireStartMs = -Infinity;
    this.holdReacquireUntilMs = -Infinity;
    this.pendingEvents = [];

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfect = 0;
    this.great = 0;
    this.good = 0;
    this.miss = 0;
    this.totalJudged = 0;
    this.judgeSerial = 0;
    this.early = 0;
    this.late = 0;
    this.exact = 0;
    this.deltaSumMs = 0;
    this.deltaCount = 0;
    this.overdriveCount = 0;
    this.chosenBranches = [];
    this.p1Score = 0;
    this.p1Combo = 0;
    this.p2Score = 0;
    this.p2Combo = 0;
    this.judgedRecords = [];
    this.completed = false;
  }

  setAutoplay(enabled: boolean): void {
    this.autoplay = enabled;
  }

  isAutoplay(): boolean {
    return this.autoplay;
  }

  setKeyBindings(kb: KeyBindings): void {
    this.keyBindings = cloneKeyBindings(kb);
    this.bindings = compileBindings(this.keyBindings);
  }

  getKeyBindings(): KeyBindings {
    return cloneKeyBindings(this.keyBindings);
  }

  clearHeldKeys(): void {
    this.heldKeys.clear();
    this.activePointerAnchors.clear();
    this.pointerConsumed.clear();
    this.lastTapPointer = null;
    this.lastDualTapHitMs = -Infinity;
    this.holdReacquireStartMs = -Infinity;
    this.holdReacquireUntilMs = -Infinity;
  }

  public syncHeldKeys(codes: Iterable<string>, songTimeMs?: number, reacquireGraceMs = 0): void {
    this.heldKeys.clear();
    const validKeys = this.getActiveKeySet();
    for (const code of codes) {
      if (validKeys.has(code)) {
        this.heldKeys.add(code);
      }
    }

    // Attempt to seamlessly re-anchor any holding/charging notes whose original key was swapped.
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'holding' && state.status !== 'charging') {
        continue;
      }
      if (!this.hasAnchorHeld(i)) {
        this.tryReanchorFromHeldKeys(i);
      }
    }

    if (!this.hasMissingAnchor()) {
      this.holdReacquireStartMs = -Infinity;
      this.holdReacquireUntilMs = -Infinity;
      return;
    }

    if (reacquireGraceMs > 0 && songTimeMs !== undefined && Number.isFinite(songTimeMs)) {
      this.holdReacquireStartMs = songTimeMs;
      this.holdReacquireUntilMs = songTimeMs + reacquireGraceMs;
    } else {
      this.holdReacquireStartMs = -Infinity;
      this.holdReacquireUntilMs = -Infinity;
    }
  }

  getTheme(): ThemeId {
    return this.getEffectiveTheme();
  }

  getStats(): ScoreStats {
    let totalExpected = 0;
    for (let i = 0; i < this.notes.length; i += 1) {
      const st = this.notes[i];
      if (st.active !== false || st.status === 'hit' || st.status === 'missed') {
        totalExpected += 1;
      }
    }

    const rawAccuracy =
      this.totalJudged === 0
        ? 100
        : ((this.perfect * ACCURACY_WEIGHT.PERFECT +
            this.great * ACCURACY_WEIGHT.GREAT +
            this.good * ACCURACY_WEIGHT.GOOD) /
            this.totalJudged) *
          100;
    const accuracy = Math.round(rawAccuracy * 100) / 100;
    const isFullCombo = this.miss === 0 && this.totalJudged > 0;
    const isAllPerfect = isFullCombo && this.great === 0 && this.good === 0;
    const meanDeltaMs =
      this.deltaCount === 0 ? 0 : Math.round((this.deltaSumMs / this.deltaCount) * 100) / 100;

    return {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      accuracy,
      grade: computeGrade(accuracy),
      perfect: this.perfect,
      great: this.great,
      good: this.good,
      miss: this.miss,
      totalJudged: this.totalJudged,
      totalExpected,
      isFullCombo,
      isAllPerfect,
      early: this.early,
      late: this.late,
      exact: this.exact,
      meanDeltaMs,
      overdriveCount: this.overdriveCount,
      modifiers: [...this.modifierIds],
      scoreMultiplier: this.modifierEffects.scoreMultiplier,
      mode: this.mode,
      chosenBranches: [...this.chosenBranches],
      p1Score: this.p1Score,
      p1Combo: this.p1Combo,
      p2Score: this.p2Score,
      p2Combo: this.p2Combo,
      judgedRecords: this.judgedRecords.slice(),
    };
  }

  getSnapshot(songTimeMs: number): FrameSnapshot {
    const bpm = this.chart.meta.bpm > 0 ? this.chart.meta.bpm : 120;
    const beat = (songTimeMs * bpm) / 60000;
    const beatPhase = ((beat % 1) + 1) % 1;
    const activeLyric =
      this.activeLyric !== null && songTimeMs <= this.activeLyric.endTimeMs + LYRIC_LINGER_MS
        ? this.activeLyric
        : null;
    const camera = this.sampleCameraAt(songTimeMs);

    return {
      chart: this.chart,
      songTimeMs,
      durationMs: this.chart.meta.durationMs,
      bpm,
      beat,
      beatPhase,
      theme: this.getEffectiveTheme(),
      sectionLabel: this.sectionLabel,
      activeLyric,
      notes: this.notes,
      stats: this.getStats(),
      heldKeys: this.heldKeys,
      finished: this.completed,
      ink: {
        ...this.ink,
        interference: this.ink.interference ? { ...this.ink.interference } : null,
        duelWindow: this.ink.duelWindow ? { ...this.ink.duelWindow } : null,
      },
      camera,
      mode: this.mode,
      modifiers: [...this.modifierIds],
      approachMultiplier: this.modifierEffects.approachMultiplier,
      speedMultiplier: this.modifierEffects.speedMultiplier,
    };
  }

  public applyInterference(
    kind: InterferenceKind,
    durationMs = INTERFERENCE_DEFAULT_DURATION_MS,
    fromPlayer?: string,
  ): EngineEvent[] {
    if (this.completed) {
      return [];
    }
    const dur = Math.max(100, Number.isFinite(durationMs) ? durationMs : INTERFERENCE_DEFAULT_DURATION_MS);
    this.interferenceEndMs = this.lastSongTimeMs + dur;
    this.ink.interference = {
      kind,
      remainingMs: dur,
      durationMs: dur,
    };
    const theme = this.getEffectiveTheme();
    return [
      {
        kind: 'interference',
        effect: kind,
        durationMs: dur,
        ...(fromPlayer !== undefined ? { fromPlayer } : {}),
        timeMs: this.lastSongTimeMs,
      },
      {
        kind: 'sfx',
        sfx: 'interference',
        theme,
      },
    ];
  }

  public markDuelClaimedByOpponent(): EngineEvent[] {
    if (this.mode !== 'duel' || !this.ink.duelWindow || this.ink.duelWindow.claimed) {
      return [];
    }
    this.ink.duelWindow.claimed = true;
    return [
      {
        kind: 'duelClaim',
        label: this.ink.duelWindow.label,
        winner: 'remote',
        timeMs: this.lastSongTimeMs,
      },
    ];
  }

  handleKeyDown(code: string, songTimeMs: number, repeat = false): EngineEvent[] {
    if (repeat) {
      return [];
    }

    if (code === 'Escape') {
      this.options.onPauseRequest?.();
      return [];
    }

    const alphaChar = this.modifierEffects.pinyinHint ? getAlphaInitial(code) : null;
    const isBound = this.getActiveKeySet().has(code);

    if (code === 'KeyR' && !isBound && alphaChar === null) {
      this.options.onRestartRequest?.();
      return [];
    }

    if (!isBound && alphaChar === null) {
      return [];
    }

    // Resume-after-blur hold/charge reacquisition grace window.
    if (!this.completed && !this.autoplay && isBound && songTimeMs < this.holdReacquireUntilMs) {
      const reacquiredLane = this.tryReacquireWithKey(code);
      if (reacquiredLane !== null) {
        this.heldKeys.add(code);
        if (!this.hasMissingAnchor()) {
          this.holdReacquireStartMs = -Infinity;
          this.holdReacquireUntilMs = -Infinity;
        }
        return [{ kind: 'keyPress', code, lane: reacquiredLane, timeMs: songTimeMs }];
      }
    }

    if (isBound) {
      this.heldKeys.add(code);
    }

    if (this.completed) {
      return [];
    }

    this.lastSongTimeMs = songTimeMs;
    const events: EngineEvent[] = [];

    // Overdrive activation takes priority when gauge is full.
    if (this.bindings.overdrive.has(code)) {
      if (this.triggerOverdrive(songTimeMs, events)) {
        return events;
      }
    }

    const roles = this.resolveKeyRoles(code);
    if (roles.length === 0) {
      // Unbound alphabetic key under 敲韵 (pinyin-initial) modifier.
      if (alphaChar !== null) {
        const toneIdx = this.findPendingPinyinToneNote(alphaChar, songTimeMs, null);
        if (toneIdx !== -1) {
          events.push({ kind: 'keyPress', code, lane: 'tone', timeMs: songTimeMs });
          this.hitToneNote(toneIdx, songTimeMs, false, null, events, true);
          return events;
        }
        events.push({ kind: 'keyPress', code, lane: 'base', timeMs: songTimeMs });
        if (!this.tryTriggerRestPenalty(songTimeMs, null, events)) {
          events.push({
            kind: 'sfx',
            sfx: 'tap',
            theme: this.getEffectiveTheme(),
            intensity: GHOST_TAP_SFX_INTENSITY,
          });
        }
      }
      return events;
    }

    // If a key is purely an Overdrive binding (not mapped to any lane) and gauge wasn't full, stay silent.
    const hasGameplayRole = roles.some(
      (r) => r.isBase || r.isAccent || r.tones.length > 0,
    );
    if (!hasGameplayRole && alphaChar === null) {
      return events;
    }

    for (let r = 0; r < roles.length; r += 1) {
      const role = roles[r];
      const consumed = this.dispatchRolePress(code, role, alphaChar, songTimeMs, events, false);
      if (consumed) {
        return events;
      }
    }

    // Nothing matched; emit feedback + check rest penalty for the primary role.
    const primary = roles[0];
    const lane = this.primaryLaneForRole(primary);
    events.push({ kind: 'keyPress', code, lane, timeMs: songTimeMs });
    if (!this.tryTriggerRestPenalty(songTimeMs, primary.player, events)) {
      events.push({
        kind: 'sfx',
        sfx: primary.isAccent && !primary.isBase ? 'accent' : 'tap',
        theme: this.getEffectiveTheme(),
        intensity: GHOST_TAP_SFX_INTENSITY,
      });
    }
    return events;
  }

  handleKeyUp(code: string, songTimeMs: number): EngineEvent[] {
    if (!this.heldKeys.delete(code)) {
      return [];
    }

    if (this.completed || this.autoplay) {
      return [];
    }

    this.lastSongTimeMs = songTimeMs;
    const events: EngineEvent[] = [];

    // Release any hold or charge anchored to this exact key code.
    this.releaseAnchor(code, songTimeMs, events);

    // Check `chargeSeq` mash completion on accent (Space) release.
    const roles = this.resolveKeyRoles(code);
    for (const role of roles) {
      if (!role.isAccent) continue;
      if (this.isAccentHeld(role.player)) continue;
      for (let i = 0; i < this.notes.length; i += 1) {
        const state = this.notes[i];
        const meta = this.noteMeta[i];
        if (
          state.status === 'mashing' &&
          state.note.mashMode === 'chargeSeq' &&
          meta.chargeSeqReady &&
          this.matchesPlayer(state.assignedPlayer, role.player)
        ) {
          this.completeMashNote(i, songTimeMs, events, true);
        }
      }
    }

    return events;
  }

  public handlePointerAction(action: PointerAction, songTimeMs: number): EngineEvent[] {
    if (this.completed) {
      return [];
    }
    this.lastSongTimeMs = songTimeMs;
    const events: EngineEvent[] = [];

    switch (action.kind) {
      case 'overdrive': {
        this.triggerOverdrive(songTimeMs, events);
        return events;
      }
      case 'choice': {
        const idx = this.findPendingChoiceNote(songTimeMs, null);
        if (idx !== -1) {
          const branches = this.notes[idx].note.branches ?? [];
          const picked =
            (action.branchId ? branches.find((b) => b.id === action.branchId) : undefined) ??
            branches.find((b) => b.side === action.side) ??
            branches[action.side === 'L' ? 0 : 1] ??
            branches[0];
          if (picked) {
            const code = action.side === 'L' ? 'KeyF' : 'KeyJ';
            events.push({ kind: 'keyPress', code, lane: 'base', timeMs: songTimeMs });
            this.selectBranch(idx, picked, songTimeMs, false, false, null, events);
          }
        }
        return events;
      }
      case 'dualTap': {
        const idx = this.findPendingFuseNote(songTimeMs, null);
        if (idx !== -1) {
          events.push({ kind: 'keyPress', code: 'KeyF', lane: 'base', timeMs: songTimeMs });
          events.push({ kind: 'keyPress', code: 'KeyJ', lane: 'base', timeMs: songTimeMs });
          this.hitFuseNote(idx, songTimeMs, false, 'both', events);
          this.lastDualTapHitMs = songTimeMs;
          return events;
        }
        // Fallback: if no fuse, allow dualTap to hit an accent/corrupt note.
        const corruptIdx = this.findPendingCorruptNote(songTimeMs, null);
        if (corruptIdx !== -1) {
          events.push({ kind: 'keyPress', code: ACCENT_KEY, lane: 'accent', timeMs: songTimeMs });
          this.hitCorruptNote(corruptIdx, songTimeMs, false, null, events);
          this.lastDualTapHitMs = songTimeMs;
        }
        return events;
      }
      case 'tap':
      case 'holdStart': {
        const mirrored = this.modifierEffects.mirror;
        const effNx = mirrored ? 1 - action.nx : action.nx;
        const side: 'L' | 'R' = mirrored
          ? effNx < 0.5
            ? 'L'
            : 'R'
          : (action.side ?? (action.nx < 0.5 ? 'L' : 'R'));
        const anchor = pointerAnchorKey(action.pointerId);
        this.activePointerAnchors.add(anchor);

        if (action.kind === 'tap') {
          if (action.pointerId !== undefined) {
            this.lastTapPointer = { pointerId: action.pointerId, songTimeMs };
            this.pointerConsumed.delete(action.pointerId);
          }
          // Skip spurious duplicate tap emitted right after dualTap hit on the same pointerdown.
          if (Math.abs(songTimeMs - this.lastDualTapHitMs) <= POINTER_PAIR_TOLERANCE_MS) {
            if (action.pointerId !== undefined) {
              this.pointerConsumed.add(action.pointerId);
            }
            return events;
          }
        } else if (
          action.pointerId !== undefined &&
          this.lastTapPointer !== null &&
          this.lastTapPointer.pointerId === action.pointerId &&
          Math.abs(songTimeMs - this.lastTapPointer.songTimeMs) <= POINTER_PAIR_TOLERANCE_MS
        ) {
          // `PointerInputController` emits `holdStart` immediately after `tap` on the same pointerdown.
          return events;
        }

        const player: CoopPlayer | null = this.mode === 'coop' ? (effNx < 0.5 ? 1 : 2) : null;
        const code = side === 'L' ? 'KeyF' : 'KeyJ';
        const role: KeyRole = {
          player,
          isBaseLeft: side === 'L',
          isBaseRight: side === 'R',
          isBase: true,
          isAccent: false,
          tones: [],
          isOverdrive: false,
          fromPointer: true,
          side,
          anchorKey: anchor,
        };

        const hit = this.dispatchRolePress(code, role, null, songTimeMs, events, false);
        if (hit) {
          if (action.pointerId !== undefined) {
            this.pointerConsumed.add(action.pointerId);
          }
          return events;
        }

        events.push({ kind: 'keyPress', code, lane: 'base', timeMs: songTimeMs });
        if (!this.tryTriggerRestPenalty(songTimeMs, player, events)) {
          events.push({
            kind: 'sfx',
            sfx: 'tap',
            theme: this.getEffectiveTheme(),
            intensity: GHOST_TAP_SFX_INTENSITY,
          });
        }
        return events;
      }
      case 'holdMove': {
        return events;
      }
      case 'holdEnd': {
        const anchor = pointerAnchorKey(action.pointerId);
        this.activePointerAnchors.delete(anchor);
        if (action.pointerId !== undefined) {
          this.pointerConsumed.delete(action.pointerId);
        }
        if (!this.autoplay) {
          this.releaseAnchor(anchor, songTimeMs, events);
        }
        return events;
      }
      case 'swipe': {
        const mirrored = this.modifierEffects.mirror;
        const effNx = mirrored ? 1 - action.nx : action.nx;
        const player: CoopPlayer | null = this.mode === 'coop' ? (effNx < 0.5 ? 1 : 2) : null;
        const tone: ToneDirection = action.isVGesture ? 3 : action.tone;
        const code = TONE_DEFAULT_KEY[tone];

        // V-gesture (`√`) cleanly resolves `[4, 2]` or `[3]` gliss contours.
        if (action.isVGesture) {
          const glissIdx = this.findPendingVGestureGliss(songTimeMs, player);
          if (glissIdx !== -1) {
            events.push({ kind: 'keyPress', code, lane: 'tone', timeMs: songTimeMs });
            this.advanceGlissVGesture(glissIdx, songTimeMs, player, events);
            if (action.pointerId !== undefined) {
              this.pointerConsumed.add(action.pointerId);
            }
            return events;
          }
        }

        const role: KeyRole = {
          player,
          isBaseLeft: false,
          isBaseRight: false,
          isBase: false,
          isAccent: false,
          tones: [tone],
          isOverdrive: false,
          fromPointer: true,
          isVGesture: action.isVGesture === true,
        };
        const hit = this.dispatchRolePress(code, role, null, songTimeMs, events, false);
        if (hit && action.pointerId !== undefined) {
          this.pointerConsumed.add(action.pointerId);
        }
        return events;
      }
      case 'slash': {
        const mirrored = this.modifierEffects.mirror;
        const effNx = mirrored ? 1 - action.nx : action.nx;
        const player: CoopPlayer | null = this.mode === 'coop' ? (effNx < 0.5 ? 1 : 2) : null;
        const role: KeyRole = {
          player,
          isBaseLeft: false,
          isBaseRight: false,
          isBase: false,
          isAccent: true,
          tones: [],
          isOverdrive: false,
          fromPointer: true,
          isSlash: true,
          anchorKey: pointerAnchorKey(action.pointerId),
        };
        const hit = this.dispatchRolePress(ACCENT_KEY, role, null, songTimeMs, events, false);
        if (hit) {
          if (action.pointerId !== undefined) {
            this.pointerConsumed.add(action.pointerId);
          }
          return events;
        }
        // Only check rest penalty on slash if the same pointer didn't already consume a swipe/tap.
        const alreadyConsumed =
          action.pointerId !== undefined && this.pointerConsumed.has(action.pointerId);
        if (!alreadyConsumed) {
          events.push({ kind: 'keyPress', code: ACCENT_KEY, lane: 'accent', timeMs: songTimeMs });
          this.tryTriggerRestPenalty(songTimeMs, player, events);
        }
        return events;
      }
    }
  }

  update(songTimeMs: number): EngineEvent[] {
    this.lastSongTimeMs = songTimeMs;
    const events: EngineEvent[] =
      this.pendingEvents.length > 0 ? this.pendingEvents.splice(0, this.pendingEvents.length) : [];

    if (this.completed) {
      this.camera = this.sampleCameraAt(songTimeMs);
      return events;
    }

    // 1. Update timed InkState windows (Overdrive, Interference, Duel).
    this.updateTimedInkStates(songTimeMs, events);

    // 2. Advance chronological chart events first so same-tick switches apply to hit events.
    while (this.nextEventIndex < this.sortedEvents.length) {
      const chartEvent = this.sortedEvents[this.nextEventIndex];
      if (chartEvent.timeMs > songTimeMs) {
        break;
      }
      this.nextEventIndex += 1;
      this.applyChartEvent(chartEvent, songTimeMs, events);
    }

    // 3. Interpolate camera to current songTimeMs.
    this.camera = this.sampleCameraAt(songTimeMs);

    // 4. Run deterministic autoplay triggers before expiry checks.
    if (this.autoplay) {
      this.updateAutoplay(songTimeMs, events);
    }

    // 5. Advance active holds/charges and expire missed/ended notes.
    const windows = this.getJudgeWindows();
    let allResolved = true;
    for (let i = 0; i < this.notes.length; i += 1) {
      if (this.completed) {
        break;
      }
      const state = this.notes[i];
      if (state.active === false) {
        continue;
      }
      const { note } = state;

      if (state.status === 'holding') {
        this.updateHoldingNote(i, songTimeMs, events);
      } else if (state.status === 'charging') {
        this.updateChargingNote(i, songTimeMs, events);
      } else if (state.status === 'pending' || state.status === 'mashing') {
        switch (note.type) {
          case 'mash': {
            const endTimeMs = note.timeMs + getMashDuration(note);
            if (songTimeMs > endTimeMs) {
              this.finalizeExpiredMash(i, songTimeMs, events);
            }
            break;
          }
          case 'fuse': {
            const meta = this.noteMeta[i];
            const chordDeadline =
              meta.fuseFirstPressMs !== -Infinity
                ? meta.fuseFirstPressMs + FUSE_CHORD_WINDOW_MS
                : -Infinity;
            const expireMs = Math.max(note.timeMs + windows.GOOD, chordDeadline);
            if (songTimeMs > expireMs) {
              this.expirePendingNote(i, songTimeMs, events);
            }
            break;
          }
          case 'split': {
            const totalSteps = getSplitTotalSteps(note);
            const stepMs = getSplitStepMs(note);
            const endTimeMs =
              note.timeMs + (totalSteps - 1) * stepMs + windows.GOOD + SPLIT_FOLLOWUP_GRACE_MS;
            if (songTimeMs > endTimeMs) {
              this.finalizeExpiredSplit(i, songTimeMs, events);
            }
            break;
          }
          case 'gliss': {
            const seq = getGlissToneSeq(note);
            const stepMs = getGlissStepMs(note);
            const endTimeMs =
              note.timeMs + (seq.length - 1) * stepMs + Math.max(GLISS_FOLLOWUP_WINDOW_MS, windows.GOOD);
            if (songTimeMs > endTimeMs) {
              this.expirePendingNote(i, songTimeMs, events);
            }
            break;
          }
          case 'rest': {
            if (songTimeMs > note.timeMs + REST_PENALTY_WINDOW_MS) {
              this.resolveRestAvoided(i, songTimeMs, events, true);
            }
            break;
          }
          case 'choice': {
            if (songTimeMs > note.timeMs + CHOICE_WINDOW_MS) {
              this.expireChoiceNote(i, songTimeMs, events);
            }
            break;
          }
          case 'tap':
          case 'hold':
          case 'tone':
          case 'charge':
          case 'pingze':
          case 'corrupt': {
            if (songTimeMs - note.timeMs > windows.GOOD) {
              this.expirePendingNote(i, songTimeMs, events);
            }
            break;
          }
        }
      }

      if (
        state.status === 'pending' ||
        state.status === 'holding' ||
        state.status === 'mashing' ||
        state.status === 'charging'
      ) {
        allResolved = false;
      }
    }

    if (
      (this.holdReacquireUntilMs !== -Infinity || this.holdReacquireStartMs !== -Infinity) &&
      !this.hasMissingAnchor()
    ) {
      this.holdReacquireStartMs = -Infinity;
      this.holdReacquireUntilMs = -Infinity;
    }

    // 6. Emit completion once when song duration is reached and all active notes are resolved.
    if (!this.completed && songTimeMs >= this.chart.meta.durationMs && allResolved) {
      this.completed = true;
      events.push({ kind: 'complete', stats: this.getStats() });
    }

    return events;
  }

  seekTo(songTimeMs: number): void {
    const prevTheme = this.getEffectiveTheme();
    const prevAutoplay = this.autoplay;
    const prevBindings = this.keyBindings;
    this.reset(this.chart);
    this.autoplay = prevAutoplay;
    this.setKeyBindings(prevBindings);
    this.lastSongTimeMs = songTimeMs;

    // Collect indices of choice notes so we can interleave branch selection with chart events.
    const choiceIndices: number[] = [];
    for (let i = 0; i < this.notes.length; i += 1) {
      if (this.notes[i].note.type === 'choice') {
        choiceIndices.push(i);
      }
    }
    let choicePtr = 0;

    // Replay chart events and passed choice notes in chronological order up to songTimeMs.
    while (true) {
      const nextEv =
        this.nextEventIndex < this.sortedEvents.length
          ? this.sortedEvents[this.nextEventIndex]
          : null;
      const evReady = nextEv !== null && nextEv.timeMs <= songTimeMs;

      const nextChoiceIdx = choicePtr < choiceIndices.length ? choiceIndices[choicePtr] : -1;
      const nextChoiceNote = nextChoiceIdx !== -1 ? this.notes[nextChoiceIdx].note : null;
      const choiceReady = nextChoiceNote !== null && nextChoiceNote.timeMs < songTimeMs;

      if (!evReady && !choiceReady) {
        break;
      }

      if (choiceReady && (!evReady || nextChoiceNote.timeMs < nextEv.timeMs)) {
        choicePtr += 1;
        const cState = this.notes[nextChoiceIdx];
        if (cState.active !== false && cState.status === 'pending') {
          this.settleSeekedChoice(nextChoiceIdx);
        }
        continue;
      }

      if (evReady) {
        this.nextEventIndex += 1;
        this.replayChartEventSilent(nextEv, songTimeMs);
      }
    }

    this.camera = this.sampleCameraAt(songTimeMs);

    const newTheme = this.getEffectiveTheme();
    if (newTheme !== prevTheme) {
      this.pendingEvents.push({
        kind: 'themeChange',
        from: prevTheme,
        to: newTheme,
        transitionMs: 0,
        timeMs: songTimeMs,
      });
    }

    // Silently settle all active notes already before (or in progress at) the seek point.
    const windows = this.getJudgeWindows();
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.active === false || state.status === 'hit' || state.status === 'missed') {
        continue;
      }
      const meta = this.noteMeta[i];
      const { note } = state;

      if (note.type === 'mash') {
        const duration = getMashDuration(note);
        const endTimeMs = note.timeMs + duration;
        if (songTimeMs > endTimeMs) {
          this.settleSeekedNote(i, endTimeMs);
        } else if (this.autoplay && songTimeMs > note.timeMs) {
          const interval = getAutoplayMashInterval(duration, state.mashTarget);
          const accent = note.mashMode !== 'chargeSeq' && isAccentNote(note);
          let nextMs = note.timeMs;
          while (nextMs <= songTimeMs && state.mashCount < state.mashTarget) {
            if (state.status === 'pending') {
              state.status = 'mashing';
              state.hitTimeMs = note.timeMs;
              state.hitDeltaMs = 0;
            }
            const alternated = !accent && state.mashCount > 0;
            state.mashCount += 1;
            state.lastMashSide = accent ? 'R' : state.mashCount % 2 === 1 ? 'L' : 'R';
            state.lastMashTimeMs = nextMs;
            const added = Math.round(
              (alternated ? MASH_HIT_ALT_SCORE : MASH_HIT_SCORE) * this.getBonusMultiplier(note),
            );
            this.addScore(added, state.assignedPlayer ?? 'both');
            this.incrementCombo(1, state.assignedPlayer ?? 'both');
            this.judgeSerial += 1;
            nextMs += interval;
          }
          if (state.mashCount >= state.mashTarget) {
            state.status = 'hit';
            state.judgement = 'PERFECT';
            state.resolvedTimeMs = state.lastMashTimeMs ?? songTimeMs;
            this.perfect += 1;
            this.totalJudged += 1;
            const bonus = Math.round(MASH_COMPLETE_BONUS * this.getBonusMultiplier(note));
            this.addScore(bonus, state.assignedPlayer ?? 'both');
            this.judgeSerial += 1;
            this.recordGlyphOutcome(i, 'PERFECT', 0, true);
          } else {
            meta.autoplayNextMashMs = nextMs;
          }
        } else if (songTimeMs > note.timeMs) {
          meta.autoplayNextMashMs = songTimeMs;
        }
        continue;
      }

      if (note.type === 'hold') {
        const duration = getHoldDuration(note);
        const endTimeMs = note.timeMs + duration;
        if (songTimeMs >= endTimeMs) {
          this.settleSeekedNote(i, endTimeMs);
        } else if (this.autoplay && songTimeMs > note.timeMs) {
          if (note.releaseTip === undefined && songTimeMs >= endTimeMs - HOLD_RELEASE_GRACE_MS) {
            this.settleSeekedNote(i, endTimeMs);
          } else {
            const player = state.assignedPlayer ?? 'both';
            const prevCombo = this.combo;
            const prevMaxCombo = this.maxCombo;
            const scoreBefore = this.score;
            this.recordHit('PERFECT', note, false, isAccentNote(note), player, false, true);
            state.status = 'holding';
            state.judgement = 'PERFECT';
            state.hitDeltaMs = 0;
            state.hitTimeMs = note.timeMs;
            state.holdProgress = clamp((songTimeMs - note.timeMs) / duration, 0, 1);
            meta.provisionalJudgement = 'PERFECT';
            meta.provisionalHeadScore = this.score - scoreBefore;
            meta.provisionalHeadPlayer = player;
            meta.provisionalPrevCombo = prevCombo;
            meta.provisionalPrevMaxCombo = prevMaxCombo;
            meta.headJudgeSerial = this.judgeSerial;
            meta.holdTickCountPaid = 0;
            meta.holdTickScorePaid = 0;
            this.creditHoldTicks(i, songTimeMs, false, [], false);
            for (let b = 0; b < meta.sampledBends.length; b += 1) {
              if (meta.sampledBends[b].timeMs <= songTimeMs && state.bendsHit) {
                state.bendsHit[b] = true;
              }
            }
          }
        } else if (note.timeMs < songTimeMs) {
          this.settleSeekedNote(i, note.timeMs);
        }
        continue;
      }

      if (note.type === 'charge') {
        const chargeMs = getChargeMs(note);
        const chargeStart = note.timeMs - chargeMs;
        if (songTimeMs >= note.timeMs) {
          this.settleSeekedNote(i, note.timeMs);
        } else if (this.autoplay && songTimeMs >= chargeStart) {
          state.status = 'charging';
          state.chargeHeld = true;
          state.hitTimeMs = chargeStart;
          state.chargeProgress = clamp((songTimeMs - chargeStart) / chargeMs, 0, 1);
        }
        continue;
      }

      if (note.type === 'split') {
        const totalSteps = getSplitTotalSteps(note);
        const stepMs = getSplitStepMs(note);
        const endTimeMs = note.timeMs + (totalSteps - 1) * stepMs;
        if (songTimeMs > endTimeMs) {
          this.settleSeekedNote(i, endTimeMs);
        } else if (this.autoplay && songTimeMs >= note.timeMs) {
          const done = Math.min(totalSteps, Math.floor((songTimeMs - note.timeMs) / stepMs) + 1);
          state.splitIndex = done;
          state.hitTimeMs = note.timeMs;
          if (done >= totalSteps) {
            this.settleSeekedNote(i, note.timeMs + (totalSteps - 1) * stepMs);
          }
        } else if (songTimeMs > note.timeMs + windows.GOOD) {
          this.settleSeekedNote(i, note.timeMs);
        }
        continue;
      }

      if (note.type === 'gliss') {
        const seq = getGlissToneSeq(note);
        const stepMs = getGlissStepMs(note);
        const endTimeMs = note.timeMs + (seq.length - 1) * stepMs;
        if (songTimeMs > endTimeMs) {
          this.settleSeekedNote(i, endTimeMs);
        } else if (this.autoplay && songTimeMs >= note.timeMs) {
          const done = Math.min(seq.length, Math.floor((songTimeMs - note.timeMs) / stepMs) + 1);
          state.glissIndex = done;
          state.hitTimeMs = note.timeMs;
          if (done >= seq.length) {
            this.settleSeekedNote(i, note.timeMs + (seq.length - 1) * stepMs);
          }
        } else if (songTimeMs > note.timeMs + windows.GOOD) {
          this.settleSeekedNote(i, note.timeMs);
        }
        continue;
      }

      if (note.type === 'rest') {
        if (songTimeMs > note.timeMs) {
          this.resolveRestAvoided(i, note.timeMs, [], false);
        }
        continue;
      }

      if (note.timeMs < songTimeMs) {
        this.settleSeekedNote(i, note.timeMs);
      }
    }

    this.completed = false;
  }

  private settleSeekedChoice(index: number): void {
    const state = this.notes[index];
    const branches = state.note.branches ?? [];
    if (branches.length === 0) {
      state.status = 'missed';
      state.judgement = 'MISS';
      state.resolvedTimeMs = state.note.timeMs;
      this.recordGlyphOutcome(index, 'MISS', 0, false);
      this.recordMiss(state.assignedPlayer ?? 'both', true);
      return;
    }
    const side: 'L' | 'R' = this.autoplay ? (this.autoplayChoiceToggle ? 'R' : 'L') : 'L';
    if (this.autoplay) {
      this.autoplayChoiceToggle = !this.autoplayChoiceToggle;
    }
    const branch = branches.find((b) => b.side === side) ?? branches[0];
    state.status = 'hit';
    state.chosenBranchId = branch.id;
    state.judgement = this.autoplay ? 'PERFECT' : 'GOOD';
    state.hitDeltaMs = 0;
    state.hitTimeMs = state.note.timeMs;
    state.resolvedTimeMs = state.note.timeMs;
    this.ink.activeBranchId = branch.id;
    this.chosenBranches.push(branch.id);
    this.syncBranchActivation(state.note.timeMs);
    if (branch.theme !== undefined) {
      this.baseTheme = branch.theme;
    }
    if (this.autoplay) {
      this.recordHit('PERFECT', state.note, false, false, state.assignedPlayer ?? 'both', false, true);
    } else {
      this.good += 1;
      this.totalJudged += 1;
      this.judgeSerial += 1;
    }
    this.recordGlyphOutcome(index, state.judgement, 0, this.autoplay);
  }

  private replayChartEventSilent(chartEvent: ChartEvent, targetSongTimeMs: number): void {
    switch (chartEvent.type) {
      case 'branchEnd': {
        this.ink.activeBranchId = null;
        this.deactivateBranchesFrom(chartEvent.timeMs);
        break;
      }
      case 'theme': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.baseTheme = chartEvent.theme;
        break;
      }
      case 'section': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.sectionLabel = chartEvent.label;
        break;
      }
      case 'lyric': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.activeLyric = {
          lineId: chartEvent.lineId,
          text: chartEvent.text,
          timeMs: chartEvent.timeMs,
          endTimeMs: chartEvent.endTimeMs,
          ...(chartEvent.orientation !== undefined ? { orientation: chartEvent.orientation } : {}),
        };
        break;
      }
      case 'camera': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.camera = this.sampleCameraAt(chartEvent.timeMs);
        this.startCameraTransition(chartEvent);
        break;
      }
      case 'fx': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        if (chartEvent.fx === 'mirror') {
          this.ink.mirrorUntilMs = Math.max(
            this.ink.mirrorUntilMs,
            chartEvent.timeMs + MIRROR_FX_DURATION_MS,
          );
        }
        break;
      }
      case 'duel': {
        if (this.mode !== 'duel') {
          this.ink.duelWindow = null;
          break;
        }
        const endMs = chartEvent.timeMs + Math.max(1, chartEvent.durationMs);
        if (endMs > targetSongTimeMs) {
          this.duelEndMs = endMs;
          const targetHits = this.computeDuelTargetHits(chartEvent.timeMs, endMs);
          this.ink.duelWindow = {
            remainingMs: endMs - targetSongTimeMs,
            durationMs: Math.max(1, chartEvent.durationMs),
            label: chartEvent.label ?? '抢字夺魁',
            localHits: 0,
            targetHits,
            claimed: false,
          };
        } else {
          this.ink.duelWindow = null;
        }
        break;
      }
    }
  }

  private settleSeekedNote(index: number, resolvedAtMs: number): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const player = state.assignedPlayer ?? 'both';

    if (this.autoplay) {
      state.status = 'hit';
      state.judgement = 'PERFECT';
      state.hitDeltaMs = 0;
      state.hitTimeMs = note.timeMs;
      state.resolvedTimeMs = resolvedAtMs;

      if (note.type === 'hold') {
        const endTimeMs = note.timeMs + getHoldDuration(note);
        state.holdProgress = 1;
        state.holdCompleted = true;
        if (state.bendsHit) {
          for (let b = 0; b < state.bendsHit.length; b += 1) {
            state.bendsHit[b] = true;
          }
        }
        this.recordHit('PERFECT', note, false, isAccentNote(note), player, false, true);
        this.creditHoldTicks(index, endTimeMs, true, [], false);
        const bonus = Math.round(
          (HOLD_COMPLETE_BONUS +
            meta.sampledBends.length * HOLD_BEND_BONUS +
            (note.releaseTip ? HOLD_TIP_BONUS : 0)) *
            this.getBonusMultiplier(note),
        );
        this.addScore(bonus, player);
      } else if (note.type === 'mash') {
        const accent = note.mashMode !== 'chargeSeq' && isAccentNote(note);
        state.mashCount = state.mashTarget;
        const mult = this.getBonusMultiplier(note);
        for (let hit = 0; hit < state.mashTarget; hit += 1) {
          const alternated = !accent && hit > 0;
          this.addScore(Math.round((alternated ? MASH_HIT_ALT_SCORE : MASH_HIT_SCORE) * mult), player);
          this.incrementCombo(1, player);
        }
        this.addScore(Math.round(MASH_COMPLETE_BONUS * mult), player);
        this.perfect += 1;
        this.totalJudged += 1;
        this.judgeSerial += 1;
      } else {
        if (note.type === 'split') {
          state.splitIndex = getSplitTotalSteps(note);
        } else if (note.type === 'gliss') {
          state.glissIndex = getGlissToneSeq(note).length;
        } else if (note.type === 'charge') {
          state.chargeProgress = 1;
          state.chargeHeld = false;
        }
        this.recordHit(
          'PERFECT',
          note,
          isToneCategory(note),
          isAccentNote(note) || note.type === 'corrupt',
          player,
          false,
          true,
        );
        if (note.type === 'corrupt') {
          this.addScore(Math.round(CORRUPT_PURIFY_BONUS * this.getBonusMultiplier(note)), player);
        }
      }
      this.recordGlyphOutcome(index, 'PERFECT', 0, true);
    } else {
      state.status = 'missed';
      state.judgement = 'MISS';
      state.resolvedTimeMs = resolvedAtMs;
      this.recordGlyphOutcome(index, 'MISS', 0, false);
      this.recordMiss(player, true);
    }
  }

  private updateTimedInkStates(songTimeMs: number, events: EngineEvent[]): void {
    if (this.ink.overdriveActive) {
      this.ink.overdriveRemainingMs = clamp(
        this.overdriveEndMs - songTimeMs,
        0,
        this.ink.overdriveDurationMs,
      );
      if (songTimeMs >= this.overdriveEndMs) {
        const prevTheme = this.getEffectiveTheme();
        this.ink.overdriveActive = false;
        this.ink.overdriveRemainingMs = 0;
        this.ink.themeOverride = null;
        this.deactivateUpcomingInnerNotes(songTimeMs);
        const restored = this.baseTheme;
        events.push({ kind: 'overdriveEnd', theme: restored, timeMs: songTimeMs });
        events.push({ kind: 'sfx', sfx: 'overdriveEnd', theme: restored });
        if (prevTheme !== restored) {
          events.push({
            kind: 'themeChange',
            from: prevTheme,
            to: restored,
            transitionMs: 400,
            timeMs: songTimeMs,
          });
        }
      }
    }

    if (this.ink.interference) {
      this.ink.interference.remainingMs = clamp(
        this.interferenceEndMs - songTimeMs,
        0,
        this.ink.interference.durationMs,
      );
      if (songTimeMs >= this.interferenceEndMs) {
        this.ink.interference = null;
      }
    }

    if (this.ink.duelWindow) {
      if (this.mode !== 'duel') {
        this.ink.duelWindow = null;
      } else {
        this.ink.duelWindow.remainingMs = clamp(
          this.duelEndMs - songTimeMs,
          0,
          this.ink.duelWindow.durationMs,
        );
        if (songTimeMs >= this.duelEndMs) {
          events.push({
            kind: 'duelEnd',
            label: this.ink.duelWindow.label,
            claimed: this.ink.duelWindow.claimed,
            timeMs: songTimeMs,
          });
          this.ink.duelWindow = null;
        }
      }
    }
  }

  private applyChartEvent(chartEvent: ChartEvent, songTimeMs: number, events: EngineEvent[]): void {
    switch (chartEvent.type) {
      case 'branchEnd': {
        const previousBranchId = this.ink.activeBranchId;
        this.ink.activeBranchId = null;
        this.deactivateBranchesFrom(chartEvent.timeMs);
        events.push({ kind: 'branchEnd', previousBranchId, timeMs: songTimeMs });
        break;
      }
      case 'theme': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        const prevEffective = this.getEffectiveTheme();
        this.baseTheme = chartEvent.theme;
        const nextEffective = this.getEffectiveTheme();
        if (prevEffective !== nextEffective) {
          events.push({
            kind: 'themeChange',
            from: prevEffective,
            to: nextEffective,
            transitionMs: chartEvent.transitionMs ?? 500,
            timeMs: songTimeMs,
          });
        }
        break;
      }
      case 'section': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.sectionLabel = chartEvent.label;
        events.push({
          kind: 'sectionChange',
          label: chartEvent.label,
          timeMs: songTimeMs,
        });
        break;
      }
      case 'fx': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        if (chartEvent.fx === 'mirror') {
          this.ink.mirrorUntilMs = Math.max(
            this.ink.mirrorUntilMs,
            songTimeMs + MIRROR_FX_DURATION_MS,
          );
        }
        events.push({
          kind: 'fx',
          fx: chartEvent.fx,
          intensity: chartEvent.intensity ?? 1,
          x: chartEvent.x ?? 0.5,
          y: chartEvent.y ?? 0.5,
          timeMs: songTimeMs,
        });
        break;
      }
      case 'lyric': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.activeLyric = {
          lineId: chartEvent.lineId,
          text: chartEvent.text,
          timeMs: chartEvent.timeMs,
          endTimeMs: chartEvent.endTimeMs,
          ...(chartEvent.orientation !== undefined ? { orientation: chartEvent.orientation } : {}),
        };
        break;
      }
      case 'camera': {
        if (!this.isEventBranchActive(chartEvent.branchId)) return;
        this.camera = this.sampleCameraAt(chartEvent.timeMs);
        const target = this.startCameraTransition(chartEvent);
        events.push({
          kind: 'camera',
          target: { ...target },
          durationMs: Math.max(0, chartEvent.durationMs ?? CAMERA_DEFAULT_DURATION_MS),
          timeMs: songTimeMs,
        });
        break;
      }
      case 'duel': {
        if (this.mode !== 'duel') {
          break;
        }
        const durationMs = Math.max(1, chartEvent.durationMs);
        const label = chartEvent.label ?? '抢字夺魁';
        this.duelEndMs = chartEvent.timeMs + durationMs;
        const targetHits = this.computeDuelTargetHits(chartEvent.timeMs, this.duelEndMs);
        this.ink.duelWindow = {
          remainingMs: clamp(this.duelEndMs - songTimeMs, 0, durationMs),
          durationMs,
          label,
          localHits: 0,
          targetHits,
          claimed: false,
        };
        events.push({
          kind: 'duelStart',
          label,
          durationMs,
          targetHits,
          timeMs: songTimeMs,
        });
        break;
      }
    }
  }

  private startCameraTransition(
    event: Extract<ChartEvent, { type: 'camera' }>,
  ): CameraState {
    const allOmitted =
      event.x === undefined &&
      event.y === undefined &&
      event.zoom === undefined &&
      event.rotationDeg === undefined;
    const base = allOmitted ? DEFAULT_CAMERA_STATE : this.camera;
    const target: CameraState = {
      x: event.x !== undefined ? clamp(event.x, -1, 1) : base.x,
      y: event.y !== undefined ? clamp(event.y, -1, 1) : base.y,
      zoom: event.zoom !== undefined ? clamp(event.zoom, 0.5, 2.5) : base.zoom,
      rotationDeg:
        event.rotationDeg !== undefined ? clamp(event.rotationDeg, -180, 180) : base.rotationDeg,
    };
    const durationMs = Math.max(0, event.durationMs ?? CAMERA_DEFAULT_DURATION_MS);
    if (durationMs <= 0) {
      this.camera = { ...target };
      this.cameraAnim = null;
    } else {
      this.cameraAnim = {
        from: { ...this.camera },
        to: { ...target },
        startMs: event.timeMs,
        durationMs,
      };
    }
    return target;
  }

  private sampleCameraAt(songTimeMs: number): CameraState {
    const anim = this.cameraAnim;
    if (!anim) {
      return { ...this.camera };
    }
    const t = clamp((songTimeMs - anim.startMs) / Math.max(1, anim.durationMs), 0, 1);
    const eased = easeInOutCubic(t);
    const sampled: CameraState = {
      x: lerp(anim.from.x, anim.to.x, eased),
      y: lerp(anim.from.y, anim.to.y, eased),
      zoom: lerp(anim.from.zoom, anim.to.zoom, eased),
      rotationDeg: lerp(anim.from.rotationDeg, anim.to.rotationDeg, eased),
    };
    if (t >= 1) {
      this.cameraAnim = null;
    }
    return sampled;
  }

  private triggerOverdrive(songTimeMs: number, events: EngineEvent[]): boolean {
    if (this.completed || this.ink.overdriveActive || this.ink.gauge < INK_GAUGE_MAX) {
      return false;
    }
    const prevTheme = this.getEffectiveTheme();
    const nextTheme: ThemeId = this.baseTheme === 'ink' ? 'glitch' : 'ink';
    this.ink.gauge = 0;
    this.ink.overdriveActive = true;
    this.ink.overdriveDurationMs = OVERDRIVE_DURATION_MS;
    this.ink.overdriveRemainingMs = OVERDRIVE_DURATION_MS;
    this.ink.themeOverride = nextTheme;
    this.overdriveEndMs = songTimeMs + OVERDRIVE_DURATION_MS;
    this.overdriveCount += 1;

    this.activateUpcomingInnerNotes(songTimeMs);

    events.push({
      kind: 'overdriveStart',
      theme: nextTheme,
      durationMs: OVERDRIVE_DURATION_MS,
      timeMs: songTimeMs,
    });
    events.push({
      kind: 'sfx',
      sfx: 'overdriveStart',
      theme: nextTheme,
    });
    if (prevTheme !== nextTheme) {
      events.push({
        kind: 'themeChange',
        from: prevTheme,
        to: nextTheme,
        transitionMs: 350,
        timeMs: songTimeMs,
      });
    }
    return true;
  }

  private activateUpcomingInnerNotes(songTimeMs: number): void {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      const { note } = state;
      if (state.status !== 'pending' || note.inner !== true) {
        continue;
      }
      if (note.branchId !== undefined && note.branchId !== this.ink.activeBranchId) {
        continue;
      }
      const revealAnchorMs = note.type === 'charge' ? note.timeMs - getChargeMs(note) : note.timeMs;
      if (revealAnchorMs >= songTimeMs + INNER_REVEAL_LEAD_MS) {
        state.active = true;
      }
    }
  }

  private deactivateUpcomingInnerNotes(songTimeMs: number): void {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status === 'pending' && state.note.inner === true) {
        if (state.note.timeMs > songTimeMs + INNER_HIDE_GRACE_MS) {
          state.active = false;
        }
      }
    }
  }

  private syncBranchActivation(fromMs: number): void {
    const activeBranch = this.ink.activeBranchId;
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      const { note } = state;
      if (state.status !== 'pending' || note.branchId === undefined) {
        continue;
      }
      if (note.timeMs < fromMs - this.maxPreHitLeadMs) {
        continue;
      }
      const branchMatches = note.branchId === activeBranch;
      const revealAnchorMs = note.type === 'charge' ? note.timeMs - getChargeMs(note) : note.timeMs;
      const innerOk =
        note.inner !== true ||
        (this.ink.overdriveActive && revealAnchorMs >= fromMs + INNER_REVEAL_LEAD_MS);
      state.active = branchMatches && innerOk;
    }
  }

  private deactivateBranchesFrom(boundaryMs: number): void {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status === 'pending' && state.note.branchId !== undefined) {
        if (state.note.timeMs >= boundaryMs) {
          state.active = false;
        }
      }
    }
  }

  private updateAutoplay(songTimeMs: number, events: EngineEvent[]): void {
    if (this.ink.gauge >= INK_GAUGE_MAX && !this.ink.overdriveActive) {
      this.triggerOverdrive(songTimeMs, events);
    }

    for (let i = 0; i < this.notes.length; i += 1) {
      if (this.completed) {
        break;
      }
      const state = this.notes[i];
      if (state.active === false) {
        continue;
      }
      const meta = this.noteMeta[i];
      const { note } = state;

      if (note.timeMs - this.maxPreHitLeadMs > songTimeMs) {
        break;
      }

      if (note.type === 'charge') {
        const chargeMs = getChargeMs(note);
        const startMs = note.timeMs - chargeMs;
        if (state.status === 'pending' && songTimeMs >= startMs) {
          const accent = isAccentNote(note);
          const code = accent ? ACCENT_KEY : 'KeyF';
          events.push({ kind: 'keyPress', code, lane: accent ? 'accent' : 'base', timeMs: songTimeMs });
          this.startChargeNote(i, code, null, songTimeMs, events);
        }
        if (state.status === 'charging' && songTimeMs >= note.timeMs) {
          this.resolveChargeRelease(i, songTimeMs, true, events);
        }
        continue;
      }

      if (note.timeMs > songTimeMs) {
        continue;
      }

      if (note.type === 'mash' && (state.status === 'pending' || state.status === 'mashing')) {
        const duration = getMashDuration(note);
        const endTimeMs = note.timeMs + duration;
        const interval = getAutoplayMashInterval(duration, state.mashTarget);
        const accent = note.mashMode !== 'chargeSeq' && isAccentNote(note);

        if (state.status === 'pending' && note.mashMode === 'chargeSeq') {
          events.push({ kind: 'keyPress', code: ACCENT_KEY, lane: 'accent', timeMs: songTimeMs });
        }

        while (
          (state.status === 'pending' || state.status === 'mashing') &&
          meta.autoplayNextMashMs <= songTimeMs &&
          meta.autoplayNextMashMs <= endTimeMs
        ) {
          const code = accent ? ACCENT_KEY : state.lastMashSide === 'L' ? 'KeyJ' : 'KeyF';
          const side: 'L' | 'R' = accent ? 'R' : state.lastMashSide === 'L' ? 'R' : 'L';
          events.push({ kind: 'keyPress', code, lane: accent ? 'accent' : 'base', timeMs: songTimeMs });
          this.hitMashNote(i, side, null, songTimeMs, true, events);
          meta.autoplayNextMashMs += interval;
        }
        continue;
      }

      if (state.status !== 'pending') {
        continue;
      }

      const accent = isAccentNote(note);
      switch (note.type) {
        case 'tap': {
          const code = accent ? ACCENT_KEY : note.keyHint === 'J' ? 'KeyJ' : 'KeyF';
          events.push({ kind: 'keyPress', code, lane: accent ? 'accent' : 'base', timeMs: songTimeMs });
          this.hitTapNote(i, songTimeMs, true, null, events);
          break;
        }
        case 'hold': {
          const code = accent ? ACCENT_KEY : note.keyHint === 'J' ? 'KeyJ' : 'KeyF';
          events.push({ kind: 'keyPress', code, lane: accent ? 'accent' : 'base', timeMs: songTimeMs });
          this.hitHoldHead(i, code, null, songTimeMs, true, events);
          break;
        }
        case 'tone': {
          const code = TONE_DEFAULT_KEY[note.tone ?? 1];
          events.push({ kind: 'keyPress', code, lane: 'tone', timeMs: songTimeMs });
          this.hitToneNote(i, songTimeMs, true, null, events, false);
          break;
        }
        case 'pingze': {
          const tone: ToneDirection = getPingZePolarity(note) === 'ping' ? 1 : 4;
          events.push({ kind: 'keyPress', code: TONE_DEFAULT_KEY[tone], lane: 'tone', timeMs: songTimeMs });
          this.hitPingZeNote(i, tone, songTimeMs, true, null, events);
          break;
        }
        case 'fuse': {
          const structure = getCharStructure(note);
          events.push({ kind: 'keyPress', code: 'KeyF', lane: 'base', timeMs: songTimeMs });
          events.push({
            kind: 'keyPress',
            code: structure === 'tb' ? ACCENT_KEY : 'KeyJ',
            lane: structure === 'tb' ? 'accent' : 'base',
            timeMs: songTimeMs,
          });
          if (structure === 'tri') {
            events.push({ kind: 'keyPress', code: ACCENT_KEY, lane: 'accent', timeMs: songTimeMs });
          }
          this.hitFuseNote(i, songTimeMs, true, state.assignedPlayer ?? 'both', events);
          break;
        }
        case 'split': {
          const stepMs = getSplitStepMs(note);
          const total = getSplitTotalSteps(note);
          while (state.status === 'pending' && (state.splitIndex ?? 0) < total) {
            const k = state.splitIndex ?? 0;
            if (songTimeMs < note.timeMs + k * stepMs) break;
            const stepCode = this.getAutoplaySplitCode(note, k);
            events.push({
              kind: 'keyPress',
              code: stepCode,
              lane: stepCode === ACCENT_KEY ? 'accent' : 'base',
              timeMs: songTimeMs,
            });
            this.advanceSplitNote(i, songTimeMs, true, null, events);
          }
          break;
        }
        case 'gliss': {
          const seq = getGlissToneSeq(note);
          const stepMs = getGlissStepMs(note);
          while (state.status === 'pending' && (state.glissIndex ?? 0) < seq.length) {
            const k = state.glissIndex ?? 0;
            if (songTimeMs < note.timeMs + k * stepMs) break;
            const tone = seq[k];
            events.push({ kind: 'keyPress', code: TONE_DEFAULT_KEY[tone], lane: 'tone', timeMs: songTimeMs });
            this.advanceGlissNote(i, tone, songTimeMs, true, null, events);
          }
          break;
        }
        case 'corrupt': {
          events.push({ kind: 'keyPress', code: ACCENT_KEY, lane: 'accent', timeMs: songTimeMs });
          this.hitCorruptNote(i, songTimeMs, true, null, events);
          break;
        }
        case 'choice': {
          const branches = note.branches ?? [];
          if (branches.length > 0) {
            const side: 'L' | 'R' = this.autoplayChoiceToggle ? 'R' : 'L';
            this.autoplayChoiceToggle = !this.autoplayChoiceToggle;
            const picked = branches.find((b) => b.side === side) ?? branches[0];
            events.push({
              kind: 'keyPress',
              code: side === 'L' ? 'KeyF' : 'KeyJ',
              lane: 'base',
              timeMs: songTimeMs,
            });
            this.selectBranch(i, picked, songTimeMs, false, true, null, events);
          }
          break;
        }
        case 'rest':
        case 'mash':
          break;
      }

      if (this.ink.gauge >= INK_GAUGE_MAX && !this.ink.overdriveActive) {
        this.triggerOverdrive(songTimeMs, events);
      }
    }
  }

  private getAutoplaySplitCode(note: ChartNote, stepIndex: number): string {
    const structure = getCharStructure(note);
    if (structure === 'tb') {
      return stepIndex % 2 === 0 ? 'KeyF' : ACCENT_KEY;
    }
    if (structure === 'tri') {
      const mod = stepIndex % 3;
      return mod === 0 ? 'KeyF' : mod === 1 ? 'KeyJ' : ACCENT_KEY;
    }
    return stepIndex % 2 === 0 ? 'KeyF' : 'KeyJ';
  }

  private dispatchRolePress(
    code: string,
    role: KeyRole,
    alphaChar: string | null,
    songTimeMs: number,
    events: EngineEvent[],
    emitGhostOnMiss: boolean,
  ): boolean {
    const oneHand = this.modifierEffects.oneHand;
    const anchor = role.anchorKey ?? code;

    // 1. Active hold bends (for tone keys, or base/accent under 一指禅).
    if (role.tones.length > 0 || (oneHand && (role.isBase || role.isAccent))) {
      if (this.tryHitHoldBend(role, songTimeMs, events, code)) {
        return true;
      }
    }

    // 2. Active hold `releaseTip === 'space'` (for accent/slash, or base under 一指禅).
    if (role.isAccent || role.isSlash || (oneHand && role.isBase)) {
      if (this.tryHitHoldSpaceTip(role.player, songTimeMs, events, code)) {
        return true;
      }
    }

    // 3. Bound tone disambiguation (e.g. `KeyD` or coop overlapping arrows/WASD):
    //    prefer an in-window tone/pingze/gliss note when the key carries a tone binding.
    if (role.tones.length > 0) {
      const toneCandidate = this.findBestToneCandidate(role.tones, null, songTimeMs, role.player);
      if (toneCandidate !== null) {
        events.push({ kind: 'keyPress', code, lane: 'tone', timeMs: songTimeMs });
        this.executeToneCandidate(toneCandidate, songTimeMs, role.player, events);
        return true;
      }
    }

    // 4. In-progress buffering `fuse` chords take priority to finish the chord cleanly.
    const bufferingFuseIdx = this.findBufferingFuseNote(code, role, songTimeMs);
    if (bufferingFuseIdx !== -1) {
      events.push({ kind: 'keyPress', code, lane: this.primaryLaneForRole(role), timeMs: songTimeMs });
      this.applyFuseInput(bufferingFuseIdx, code, role, songTimeMs, events);
      return true;
    }

    // 5. In-progress `split` notes (splitIndex > 0) take priority for their next step.
    const activeSplitIdx = this.findInProgressSplitNote(role, songTimeMs);
    if (activeSplitIdx !== -1) {
      events.push({ kind: 'keyPress', code, lane: this.primaryLaneForRole(role), timeMs: songTimeMs });
      this.advanceSplitNote(activeSplitIdx, songTimeMs, false, role.player, events);
      return true;
    }

    // 6. Active `mashing` notes (rapid or chargeSeq).
    const activeMashIdx = this.findActiveMashingNote(role, songTimeMs);
    if (activeMashIdx !== -1) {
      const side: 'L' | 'R' = role.side ?? (role.isBaseLeft ? 'L' : 'R');
      events.push({ kind: 'keyPress', code, lane: role.isAccent && !role.isBase ? 'accent' : 'base', timeMs: songTimeMs });
      this.hitMashNote(activeMashIdx, side, role.player, songTimeMs, false, events, role.fromPointer === true);
      return true;
    }

    // 7. Find best pending action candidate chronologically across all matching note types.
    const bestAction = this.findBestActionCandidate(role, songTimeMs);

    // 8. 巧韵 pinyin-initial fallback: if alphaChar matches an in-window tone note,
    //    prefer it only if there is no closer/earlier standard action candidate.
    if (alphaChar !== null) {
      const alphaTone = this.findBestToneCandidate([], alphaChar, songTimeMs, role.player);
      if (
        alphaTone !== null &&
        (bestAction === null ||
          Math.abs(songTimeMs - alphaTone.effectiveTimeMs) <=
            Math.abs(songTimeMs - bestAction.effectiveTimeMs))
      ) {
        events.push({ kind: 'keyPress', code, lane: 'tone', timeMs: songTimeMs });
        this.executeToneCandidate(alphaTone, songTimeMs, role.player, events);
        return true;
      }
    }

    if (bestAction !== null) {
      this.executeActionCandidate(bestAction, code, anchor, role, songTimeMs, events);
      return true;
    }

    // 9. Holding Space to prime an upcoming `chargeSeq` mash shouldn't ghost-tap or fail a rest.
    if (role.isAccent && this.hasUpcomingChargeSeqMash(songTimeMs, role.player)) {
      events.push({ kind: 'keyPress', code, lane: 'accent', timeMs: songTimeMs });
      return true;
    }

    if (emitGhostOnMiss) {
      events.push({ kind: 'keyPress', code, lane: this.primaryLaneForRole(role), timeMs: songTimeMs });
      if (!this.tryTriggerRestPenalty(songTimeMs, role.player, events)) {
        events.push({
          kind: 'sfx',
          sfx: role.isAccent && !role.isBase ? 'accent' : 'tap',
          theme: this.getEffectiveTheme(),
          intensity: GHOST_TAP_SFX_INTENSITY,
        });
      }
    }
    return false;
  }

  private findBestToneCandidate(
    tones: readonly ToneDirection[],
    alphaChar: string | null,
    songTimeMs: number,
    player: CoopPlayer | null,
  ): ToneCandidate | null {
    const windows = this.getJudgeWindows();
    const glissWin = Math.max(GLISS_FOLLOWUP_WINDOW_MS, windows.GOOD);
    let best: ToneCandidate | null = null;

    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false) continue;
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const { note } = state;

      if (note.type === 'tone') {
        const delta = songTimeMs - note.timeMs;
        if (delta < -windows.GOOD) continue;
        if (delta > windows.GOOD) continue;
        const targetTone: ToneDirection = note.tone ?? 1;
        const matchedTone = tones.includes(targetTone);
        const matchedAlpha = alphaChar !== null && matchesPinyinInitial(note.pinyinInitial, alphaChar);
        if (!matchedTone && !matchedAlpha) continue;
        if (best === null || note.timeMs < best.effectiveTimeMs) {
          best = {
            index: i,
            effectiveTimeMs: note.timeMs,
            tone: targetTone,
            kind: 'tone',
            viaAlpha: !matchedTone && matchedAlpha,
          };
        }
      } else if (note.type === 'pingze' && tones.length > 0) {
        const delta = songTimeMs - note.timeMs;
        if (Math.abs(delta) > windows.GOOD) continue;
        const polarity = getPingZePolarity(note);
        const hitTone = tones.find((t) => matchesPingZe(polarity, t));
        if (hitTone === undefined) continue;
        if (best === null || note.timeMs < best.effectiveTimeMs) {
          best = {
            index: i,
            effectiveTimeMs: note.timeMs,
            tone: hitTone,
            kind: 'pingze',
            viaAlpha: false,
          };
        }
      } else if (note.type === 'gliss' && tones.length > 0) {
        const seq = getGlissToneSeq(note);
        const stepIdx = state.glissIndex ?? 0;
        if (stepIdx >= seq.length) continue;
        const targetTone = seq[stepIdx];
        if (!tones.includes(targetTone)) continue;
        const stepMs = getGlissStepMs(note);
        const targetMs = note.timeMs + stepIdx * stepMs;
        const win = stepIdx === 0 ? windows.GOOD : glissWin;
        if (Math.abs(songTimeMs - targetMs) > win) continue;
        // Prefer an in-progress gliss contour over a brand-new tone note.
        const effectiveTimeMs = stepIdx > 0 ? targetMs - 1000 : targetMs;
        if (best === null || effectiveTimeMs < best.effectiveTimeMs) {
          best = {
            index: i,
            effectiveTimeMs,
            tone: targetTone,
            kind: 'gliss',
            viaAlpha: false,
          };
        }
      }
    }

    return best;
  }

  private executeToneCandidate(
    candidate: ToneCandidate,
    songTimeMs: number,
    player: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    switch (candidate.kind) {
      case 'tone':
        this.hitToneNote(candidate.index, songTimeMs, false, player, events, candidate.viaAlpha);
        break;
      case 'pingze':
        this.hitPingZeNote(candidate.index, candidate.tone, songTimeMs, false, player, events);
        break;
      case 'gliss':
        this.advanceGlissNote(candidate.index, candidate.tone, songTimeMs, false, player, events);
        break;
    }
  }

  private findPendingPinyinToneNote(
    alphaChar: string,
    songTimeMs: number,
    player: CoopPlayer | null,
  ): number {
    const windows = this.getJudgeWindows();
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'tone') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      if (!matchesPinyinInitial(state.note.pinyinInitial, alphaChar)) continue;
      const delta = songTimeMs - state.note.timeMs;
      if (delta < -windows.GOOD) break;
      if (delta <= windows.GOOD) return i;
    }
    return -1;
  }

  private findPendingChoiceNote(songTimeMs: number, player: CoopPlayer | null): number {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'choice') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const delta = songTimeMs - state.note.timeMs;
      if (delta < -CHOICE_WINDOW_MS) break;
      if (delta <= CHOICE_WINDOW_MS) return i;
    }
    return -1;
  }

  private findPendingFuseNote(songTimeMs: number, player: CoopPlayer | null): number {
    const windows = this.getJudgeWindows();
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'fuse') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      if (Math.abs(songTimeMs - state.note.timeMs) <= windows.GOOD) {
        return i;
      }
    }
    return -1;
  }

  private findPendingCorruptNote(songTimeMs: number, player: CoopPlayer | null): number {
    const windows = this.getJudgeWindows();
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'corrupt') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const delta = songTimeMs - state.note.timeMs;
      if (delta < -windows.GOOD) break;
      if (delta <= windows.GOOD) return i;
    }
    return -1;
  }

  private findBufferingFuseNote(code: string, role: KeyRole, songTimeMs: number): number {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'fuse') {
        continue;
      }
      const meta = this.noteMeta[i];
      if (meta.fuseFirstPressMs === -Infinity) continue;
      if (songTimeMs - meta.fuseFirstPressMs > FUSE_CHORD_WINDOW_MS) continue;
      if (!this.matchesPlayer(state.assignedPlayer, role.player)) continue;
      if (this.roleMatchesFuseSlot(state.note, state.assignedPlayer ?? 'both', code, role)) {
        return i;
      }
    }
    return -1;
  }

  private findInProgressSplitNote(role: KeyRole, songTimeMs: number): number {
    const windows = this.getJudgeWindows();
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'split') {
        continue;
      }
      const stepIdx = state.splitIndex ?? 0;
      if (stepIdx <= 0) continue;
      if (!this.matchesPlayer(state.assignedPlayer, role.player)) continue;
      const total = getSplitTotalSteps(state.note);
      if (stepIdx >= total) continue;
      const stepMs = getSplitStepMs(state.note);
      const targetMs = state.note.timeMs + stepIdx * stepMs;
      const endMs =
        state.note.timeMs + (total - 1) * stepMs + windows.GOOD + SPLIT_FOLLOWUP_GRACE_MS;
      const earliestMs = targetMs - Math.max(windows.GOOD, stepMs);
      if (songTimeMs < earliestMs || songTimeMs > endMs) continue;
      if (this.roleMatchesSplitStep(state.note, stepIdx, role)) {
        return i;
      }
    }
    return -1;
  }

  private findActiveMashingNote(role: KeyRole, songTimeMs: number): number {
    const windows = this.getJudgeWindows();
    const oneHand = this.modifierEffects.oneHand;
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'mashing' || state.active === false) continue;
      if (!this.matchesPlayer(state.assignedPlayer, role.player)) continue;
      const { note } = state;
      const startMs = note.timeMs - windows.GOOD;
      const endMs = note.timeMs + getMashDuration(note);
      if (songTimeMs < startMs || songTimeMs > endMs) continue;

      if (note.mashMode === 'chargeSeq') {
        if (!role.isBase) continue;
        if (this.isAccentHeld(role.player) || oneHand || role.fromPointer) {
          return i;
        }
        continue;
      }

      const accent = isAccentNote(note);
      if (accent ? role.isAccent || (oneHand && role.isBase) : role.isBase) {
        return i;
      }
    }
    return -1;
  }

  private hasUpcomingChargeSeqMash(songTimeMs: number, player: CoopPlayer | null): boolean {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (
        (state.status !== 'pending' && state.status !== 'mashing') ||
        state.active === false ||
        state.note.type !== 'mash' ||
        state.note.mashMode !== 'chargeSeq'
      ) {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const endMs = state.note.timeMs + getMashDuration(state.note);
      if (songTimeMs >= state.note.timeMs - 550 && songTimeMs <= endMs) {
        return true;
      }
    }
    return false;
  }

  private findPendingVGestureGliss(songTimeMs: number, player: CoopPlayer | null): number {
    const windows = this.getJudgeWindows();
    const glissWin = Math.max(GLISS_FOLLOWUP_WINDOW_MS, windows.GOOD);
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'gliss') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const seq = getGlissToneSeq(state.note);
      const k = state.glissIndex ?? 0;
      if (k >= seq.length) continue;
      const isPair42 = seq[k] === 4 && seq[k + 1] === 2;
      const isTone3 = seq[k] === 3;
      if (!isPair42 && !isTone3) continue;
      const stepMs = getGlissStepMs(state.note);
      const targetMs = state.note.timeMs + k * stepMs;
      if (Math.abs(songTimeMs - targetMs) <= glissWin + (isPair42 ? stepMs * 0.5 : 0)) {
        return i;
      }
    }
    return -1;
  }

  private findBestActionCandidate(role: KeyRole, songTimeMs: number): ActionCandidate | null {
    const windows = this.getJudgeWindows();
    const oneHand = this.modifierEffects.oneHand;
    let best: ActionCandidate | null = null;

    const consider = (cand: ActionCandidate): void => {
      if (
        best === null ||
        cand.effectiveTimeMs < best.effectiveTimeMs ||
        (cand.effectiveTimeMs === best.effectiveTimeMs && cand.tiePriority < best.tiePriority)
      ) {
        best = cand;
      }
    };

    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false) continue;
      const { note } = state;

      if (note.timeMs - this.maxPreHitLeadMs > songTimeMs) {
        break;
      }
      if (!this.matchesPlayer(state.assignedPlayer, role.player)) continue;

      switch (note.type) {
        case 'tap':
        case 'hold': {
          if (Math.abs(songTimeMs - note.timeMs) > windows.GOOD) break;
          const accent = isAccentNote(note);
          const exactMatch = accent ? role.isAccent : role.isBase;
          const relaxedMatch = accent && oneHand && role.isBase;
          if (!exactMatch && !relaxedMatch) break;
          consider({
            index: i,
            effectiveTimeMs: note.timeMs,
            tiePriority: exactMatch ? 1 : 5,
            kind: note.type,
          });
          break;
        }
        case 'mash': {
          const startMs = note.timeMs - windows.GOOD;
          const endMs = note.timeMs + getMashDuration(note);
          if (songTimeMs < startMs || songTimeMs > endMs) break;
          if (note.mashMode === 'chargeSeq') {
            if (role.isBase && (this.isAccentHeld(role.player) || oneHand || role.fromPointer)) {
              consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 1, kind: 'chargeSeq' });
            }
          } else {
            const accent = isAccentNote(note);
            const ok = accent ? role.isAccent || (oneHand && role.isBase) : role.isBase;
            if (ok) {
              consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 1, kind: 'mash' });
            }
          }
          break;
        }
        case 'corrupt': {
          if (Math.abs(songTimeMs - note.timeMs) > windows.GOOD) break;
          if (role.isAccent || role.isSlash || (oneHand && role.isBase)) {
            consider({
              index: i,
              effectiveTimeMs: note.timeMs,
              tiePriority: role.isAccent || role.isSlash ? 0 : 4,
              kind: 'corrupt',
            });
          }
          break;
        }
        case 'fuse': {
          if (Math.abs(songTimeMs - note.timeMs) > windows.GOOD) break;
          const structure = getCharStructure(note);
          if (oneHand && (role.isBase || role.isAccent)) {
            consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 1, kind: 'fuse' });
          } else if (
            this.roleMatchesFuseSlot(note, state.assignedPlayer ?? 'both', role.anchorKey ?? '', role)
          ) {
            consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 2, kind: 'fuse' });
          } else if (structure === 'lr' && (role.isAccent || role.isSlash)) {
            consider({
              index: i,
              effectiveTimeMs: note.timeMs,
              tiePriority: 6,
              kind: 'fuseSpaceFallback',
            });
          }
          break;
        }
        case 'split': {
          const stepIdx = state.splitIndex ?? 0;
          if (stepIdx > 0) break; // handled in step 5
          if (Math.abs(songTimeMs - note.timeMs) > windows.GOOD) break;
          if (this.roleMatchesSplitStep(note, 0, role)) {
            consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 1, kind: 'split' });
          }
          break;
        }
        case 'charge': {
          const chargeMs = getChargeMs(note);
          const startTarget = note.timeMs - chargeMs;
          const earlyPad = Math.max(CHARGE_EARLY_WINDOW_MS, windows.GOOD);
          if (songTimeMs < startTarget - earlyPad || songTimeMs > note.timeMs - CHARGE_MIN_LEAD_BEFORE_HIT_MS) {
            break;
          }
          const accent = isAccentNote(note);
          const ok = accent ? role.isAccent || (oneHand && role.isBase) : role.isBase || role.isAccent;
          if (ok) {
            consider({ index: i, effectiveTimeMs: startTarget, tiePriority: 2, kind: 'charge' });
          }
          break;
        }
        case 'choice': {
          if (Math.abs(songTimeMs - note.timeMs) > CHOICE_WINDOW_MS) break;
          if (role.isBaseLeft || role.isBaseRight) {
            consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 3, kind: 'choice' });
          }
          break;
        }
        case 'tone':
        case 'pingze':
        case 'gliss': {
          if (!oneHand || (!role.isBase && !role.isAccent)) break;
          if (note.type === 'gliss') {
            const seq = getGlissToneSeq(note);
            const k = state.glissIndex ?? 0;
            if (k >= seq.length) break;
            const targetMs = note.timeMs + k * getGlissStepMs(note);
            const win = k === 0 ? windows.GOOD : Math.max(GLISS_FOLLOWUP_WINDOW_MS, windows.GOOD);
            if (Math.abs(songTimeMs - targetMs) > win) break;
            consider({ index: i, effectiveTimeMs: targetMs, tiePriority: 2, kind: 'gliss' });
          } else {
            if (Math.abs(songTimeMs - note.timeMs) > windows.GOOD) break;
            consider({ index: i, effectiveTimeMs: note.timeMs, tiePriority: 2, kind: note.type });
          }
          break;
        }
        case 'rest':
          break;
      }
    }

    return best;
  }

  private executeActionCandidate(
    cand: ActionCandidate,
    code: string,
    anchor: string,
    role: KeyRole,
    songTimeMs: number,
    events: EngineEvent[],
  ): void {
    const lane: KeyLane =
      cand.kind === 'corrupt' ||
      cand.kind === 'fuseSpaceFallback' ||
      (role.isAccent && !role.isBase)
        ? 'accent'
        : cand.kind === 'tone' || cand.kind === 'pingze' || cand.kind === 'gliss'
          ? 'tone'
          : 'base';
    events.push({ kind: 'keyPress', code, lane, timeMs: songTimeMs });

    switch (cand.kind) {
      case 'tap':
        this.hitTapNote(cand.index, songTimeMs, false, role.player, events);
        break;
      case 'hold':
        this.hitHoldHead(cand.index, anchor, role.player, songTimeMs, false, events);
        break;
      case 'mash':
      case 'chargeSeq': {
        const side: 'L' | 'R' = role.side ?? (role.isBaseLeft ? 'L' : 'R');
        this.hitMashNote(
          cand.index,
          side,
          role.player,
          songTimeMs,
          false,
          events,
          role.fromPointer === true,
        );
        break;
      }
      case 'corrupt':
        this.hitCorruptNote(cand.index, songTimeMs, false, role.player, events);
        break;
      case 'fuse':
        this.applyFuseInput(cand.index, code, role, songTimeMs, events);
        break;
      case 'fuseSpaceFallback':
        this.hitFuseNote(cand.index, songTimeMs, false, role.player ?? 'both', events);
        break;
      case 'split':
        this.advanceSplitNote(cand.index, songTimeMs, false, role.player, events);
        break;
      case 'charge':
        this.startChargeNote(cand.index, anchor, role.player, songTimeMs, events);
        break;
      case 'choice': {
        const branches = this.notes[cand.index].note.branches ?? [];
        const side: 'L' | 'R' = role.side ?? (role.isBaseLeft ? 'L' : 'R');
        const picked =
          branches.find((b) => b.side === side) ??
          branches[side === 'L' ? 0 : 1] ??
          branches[0];
        if (picked) {
          this.selectBranch(cand.index, picked, songTimeMs, false, false, role.player, events);
        }
        break;
      }
      case 'tone':
        this.hitToneNote(cand.index, songTimeMs, false, role.player, events, false);
        break;
      case 'pingze': {
        const polarity = getPingZePolarity(this.notes[cand.index].note);
        this.hitPingZeNote(cand.index, polarity === 'ping' ? 1 : 4, songTimeMs, false, role.player, events);
        break;
      }
      case 'gliss': {
        const state = this.notes[cand.index];
        const seq = getGlissToneSeq(state.note);
        const tone = seq[state.glissIndex ?? 0] ?? 4;
        this.advanceGlissNote(cand.index, tone, songTimeMs, false, role.player, events);
        break;
      }
    }
  }

  private roleMatchesFuseSlot(
    note: ChartNote,
    assignedPlayer: PlayerSlot,
    _code: string,
    role: KeyRole,
  ): boolean {
    if (this.modifierEffects.oneHand) {
      return role.isBase || role.isAccent;
    }
    const structure = getCharStructure(note);
    if (this.mode === 'coop' && assignedPlayer === 'both' && role.player !== null) {
      return role.isBase || role.isAccent;
    }
    if (structure === 'lr') {
      return role.isBaseLeft || role.isBaseRight;
    }
    if (structure === 'tb') {
      return role.isBase || role.isAccent || role.tones.includes(2) || role.tones.includes(4);
    }
    return role.isBase || role.isAccent;
  }

  private applyFuseInput(
    index: number,
    code: string,
    role: KeyRole,
    songTimeMs: number,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;

    if (this.modifierEffects.oneHand || role.isDualTap) {
      this.hitFuseNote(index, songTimeMs, false, role.player ?? state.assignedPlayer ?? 'both', events);
      return;
    }

    if (
      meta.fuseFirstPressMs === -Infinity ||
      songTimeMs - meta.fuseFirstPressMs > FUSE_CHORD_WINDOW_MS
    ) {
      meta.fuseTokens.clear();
      meta.fuseCodes.clear();
      meta.fuseFirstPressMs = songTimeMs;
    }

    const codeId = role.anchorKey ?? code;
    meta.fuseCodes.add(codeId);
    if (role.isBaseLeft) meta.fuseTokens.add('L');
    if (role.isBaseRight) meta.fuseTokens.add('R');
    if (role.isBase) meta.fuseTokens.add('B');
    if (role.isAccent || role.isSlash) meta.fuseTokens.add('A');
    if (role.tones.includes(2)) meta.fuseTokens.add('T2');
    if (role.tones.includes(4)) meta.fuseTokens.add('T4');
    if (role.player === 1) meta.fuseTokens.add('P1');
    if (role.player === 2) meta.fuseTokens.add('P2');

    const structure = getCharStructure(note);
    const t = meta.fuseTokens;
    const isCoopBoth = this.mode === 'coop' && state.assignedPlayer === 'both';

    let satisfied = false;
    if (structure === 'lr') {
      satisfied = (t.has('L') && t.has('R')) || (isCoopBoth && t.has('P1') && t.has('P2'));
    } else if (structure === 'tb') {
      satisfied =
        (t.has('B') && t.has('A')) ||
        (t.has('T2') && t.has('T4')) ||
        (isCoopBoth && t.has('P1') && t.has('P2'));
    } else {
      satisfied =
        (t.has('L') && t.has('R') && t.has('A')) ||
        meta.fuseCodes.size >= 3 ||
        (isCoopBoth && t.has('P1') && t.has('P2') && t.has('A'));
    }

    if (satisfied) {
      const firstDelta = meta.fuseFirstPressMs - note.timeMs;
      const secondDelta = songTimeMs - note.timeMs;
      const bestDelta = Math.abs(firstDelta) <= Math.abs(secondDelta) ? firstDelta : secondDelta;
      const judgeTime = note.timeMs + bestDelta;
      this.hitFuseNote(
        index,
        songTimeMs,
        false,
        isCoopBoth ? 'both' : (role.player ?? state.assignedPlayer ?? 'both'),
        events,
        judgeTime,
      );
    }
  }

  private roleMatchesSplitStep(note: ChartNote, stepIndex: number, role: KeyRole): boolean {
    if (this.modifierEffects.oneHand || role.isSlash) {
      return role.isBase || role.isAccent || role.isSlash === true;
    }
    const structure = getCharStructure(note);
    if (structure === 'lr') {
      return stepIndex % 2 === 0 ? role.isBaseLeft : role.isBaseRight;
    }
    if (structure === 'tb') {
      return stepIndex % 2 === 0
        ? role.isBase || role.tones.includes(2)
        : role.isAccent || role.tones.includes(4);
    }
    const mod = stepIndex % 3;
    if (mod === 0) return role.isBaseLeft;
    if (mod === 1) return role.isBaseRight;
    return role.isAccent;
  }

  private tryHitHoldBend(
    role: KeyRole,
    songTimeMs: number,
    events: EngineEvent[],
    code: string,
  ): boolean {
    const oneHand = this.modifierEffects.oneHand;
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'holding' || state.active === false) continue;
      if (!this.matchesPlayer(state.assignedPlayer, role.player)) continue;
      const meta = this.noteMeta[i];
      if (meta.sampledBends.length === 0 || !state.bendsHit) continue;
      for (let b = 0; b < meta.sampledBends.length; b += 1) {
        if (state.bendsHit[b] || meta.bendsMissed[b]) continue;
        const bend = meta.sampledBends[b];
        if (Math.abs(songTimeMs - bend.timeMs) > HOLD_BEND_WINDOW_MS) continue;
        if (role.tones.includes(bend.tone) || (oneHand && (role.isBase || role.isAccent))) {
          events.push({ kind: 'keyPress', code, lane: 'tone', timeMs: songTimeMs });
          this.awardHoldBend(i, b, songTimeMs, events);
          return true;
        }
      }
    }
    return false;
  }

  private awardHoldBend(
    noteIndex: number,
    bendIndex: number,
    songTimeMs: number,
    events: EngineEvent[],
  ): void {
    const state = this.notes[noteIndex];
    const meta = this.noteMeta[noteIndex];
    const bend = meta.sampledBends[bendIndex];
    if (!bend || !state.bendsHit) return;
    state.bendsHit[bendIndex] = true;
    const player = state.assignedPlayer ?? 'both';
    const bonus = Math.round(HOLD_BEND_BONUS * this.getBonusMultiplier(state.note));
    this.addScore(bonus, player);
    this.incrementCombo(1, player);
    this.judgeSerial += 1;

    const theme = this.getEffectiveTheme();
    events.push({
      kind: 'holdBend',
      note: state.note,
      bendIndex,
      tone: bend.tone,
      hit: true,
      x: bend.x,
      y: bend.y,
      timeMs: songTimeMs,
    });
    events.push({ kind: 'sfx', sfx: 'holdBend', theme, tone: bend.tone });
    events.push({ kind: 'toneFlash', tone: bend.tone, x: bend.x, y: bend.y, timeMs: songTimeMs });
  }

  private tryHitHoldSpaceTip(
    player: CoopPlayer | null,
    songTimeMs: number,
    events: EngineEvent[],
    code: string,
  ): boolean {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'holding' || state.active === false) continue;
      if (state.note.releaseTip !== 'space') continue;
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const endTimeMs = state.note.timeMs + getHoldDuration(state.note);
      if (Math.abs(songTimeMs - endTimeMs) <= HOLD_TIP_WINDOW_MS) {
        events.push({ kind: 'keyPress', code, lane: 'accent', timeMs: songTimeMs });
        this.completeHold(i, songTimeMs, events, true);
        return true;
      }
    }
    return false;
  }

  private tryTriggerRestPenalty(
    songTimeMs: number,
    player: CoopPlayer | null,
    events: EngineEvent[],
  ): boolean {
    let restIdx = -1;
    let restAbs = Infinity;
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type !== 'rest') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const abs = Math.abs(songTimeMs - state.note.timeMs);
      if (abs <= REST_PENALTY_WINDOW_MS && abs < restAbs) {
        restAbs = abs;
        restIdx = i;
      }
    }

    if (restIdx === -1) {
      return false;
    }

    // Do not punish if another valid hittable non-rest note is closer.
    const windows = this.getJudgeWindows();
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if (state.status !== 'pending' || state.active === false || state.note.type === 'rest') {
        continue;
      }
      if (!this.matchesPlayer(state.assignedPlayer, player)) continue;
      const { note } = state;
      const abs = Math.abs(songTimeMs - note.timeMs);
      const win = note.type === 'choice' ? CHOICE_WINDOW_MS : windows.GOOD;
      if (abs <= win && abs < restAbs) {
        return false;
      }
    }

    const state = this.notes[restIdx];
    const { note } = state;
    const deltaMs = songTimeMs - note.timeMs;
    const slot = state.assignedPlayer ?? 'both';
    state.status = 'missed';
    state.judgement = 'MISS';
    state.hitDeltaMs = deltaMs;
    state.resolvedTimeMs = songTimeMs;
    this.recordGlyphOutcome(restIdx, 'MISS', deltaMs, false);

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'restResult', note, passed: false, x: note.x, y: note.y, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'restFail', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: 'MISS',
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: 0,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    this.recordMiss(slot, false);
    return true;
  }

  private resolveRestAvoided(
    index: number,
    songTimeMs: number,
    events: EngineEvent[],
    emitEvents: boolean,
  ): void {
    const state = this.notes[index];
    const { note } = state;
    state.status = 'hit';
    state.judgement = 'PERFECT';
    state.hitDeltaMs = 0;
    state.resolvedTimeMs = songTimeMs;

    this.perfect += 1;
    this.totalJudged += 1;
    this.judgeSerial += 1;
    const bonus = Math.round(
      REST_AVOID_SCORE *
        (this.ink.overdriveActive ? OVERDRIVE_SCORE_MULTIPLIER : 1) *
        this.modifierEffects.scoreMultiplier,
    );
    this.addScore(bonus, state.assignedPlayer ?? 'both');
    // Omit avoided rest notes from early/late/meanDelta timing averages since no key was pressed.
    this.recordGlyphOutcome(index, 'PERFECT', 0, false);

    if (emitEvents) {
      events.push({ kind: 'restResult', note, passed: true, x: note.x, y: note.y, timeMs: songTimeMs });
    }
  }

  private hitTapNote(
    index: number,
    songTimeMs: number,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const deltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    const judged = isAuto ? 'PERFECT' : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    if (judged === 'MISS') {
      return;
    }

    const accent = isAccentNote(note);
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);
    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, false, accent, slot, true, false);
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'sfx', sfx: accent ? 'accent' : 'tap', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, accent ? ['burst'] : [], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private hitHoldHead(
    index: number,
    anchor: string,
    actor: CoopPlayer | null,
    songTimeMs: number,
    isAuto: boolean,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const deltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    const judged = isAuto ? 'PERFECT' : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    if (judged === 'MISS') {
      return;
    }

    const duration = getHoldDuration(note);
    const accent = isAccentNote(note);
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);
    const prevCombo = this.combo;
    const prevMaxCombo = this.maxCombo;
    const scoreBefore = this.score;

    const feihuaBonus = this.recordHit(judged, note, false, accent, slot, true, false);

    state.status = 'holding';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.holdProgress = clamp((songTimeMs - note.timeMs) / duration, 0, 1);
    meta.provisionalJudgement = judged;
    meta.provisionalHeadScore = this.score - scoreBefore;
    meta.provisionalHeadPlayer = slot;
    meta.provisionalPrevCombo = prevCombo;
    meta.provisionalPrevMaxCombo = prevMaxCombo;
    meta.headJudgeSerial = this.judgeSerial;
    meta.holdTickCountPaid = 0;
    meta.holdTickScorePaid = 0;
    meta.anchorKey = anchor;
    meta.anchorPlayer = actor;

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'holdStart', note, judgement: judged, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'holdStart', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private creditHoldTicks(
    index: number,
    targetMs: number,
    completed: boolean,
    events: EngineEvent[],
    emitEvents: boolean,
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const owed = computeOwedHoldTicks(note, targetMs, completed);
    const delta = owed - meta.holdTickCountPaid;
    if (delta <= 0) {
      return;
    }

    meta.holdTickCountPaid = owed;
    const added = Math.round(delta * HOLD_TICK_SCORE * this.getBonusMultiplier(note));
    this.addScore(added, meta.provisionalHeadPlayer);
    meta.holdTickScorePaid += added;

    if (emitEvents) {
      const pos = sampleHoldPath(note, state.holdProgress);
      events.push({
        kind: 'holdTick',
        note,
        progress: state.holdProgress,
        x: pos.x,
        y: pos.y,
        timeMs: targetMs,
      });
      events.push({
        kind: 'sfx',
        sfx: 'holdTick',
        theme: this.getEffectiveTheme(),
        intensity: HOLD_TICK_SFX_INTENSITY,
      });
    }
  }

  private updateHoldingNote(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const duration = getHoldDuration(note);
    const endTimeMs = note.timeMs + duration;

    state.holdProgress = clamp((songTimeMs - note.timeMs) / duration, 0, 1);

    // Check mid-hold directional bends (折笔).
    if (meta.sampledBends.length > 0 && state.bendsHit) {
      for (let b = 0; b < meta.sampledBends.length; b += 1) {
        if (state.bendsHit[b] || meta.bendsMissed[b]) continue;
        const bend = meta.sampledBends[b];
        if (this.autoplay && songTimeMs >= bend.timeMs) {
          events.push({
            kind: 'keyPress',
            code: TONE_DEFAULT_KEY[bend.tone],
            lane: 'tone',
            timeMs: songTimeMs,
          });
          this.awardHoldBend(index, b, songTimeMs, events);
        } else if (songTimeMs > bend.timeMs + HOLD_BEND_WINDOW_MS) {
          meta.bendsMissed[b] = true;
          events.push({
            kind: 'holdBend',
            note,
            bendIndex: b,
            tone: bend.tone,
            hit: false,
            x: bend.x,
            y: bend.y,
            timeMs: songTimeMs,
          });
        }
      }
    }

    const keyHeld = this.autoplay || this.hasAnchorHeld(index);
    if (!keyHeld) {
      if (songTimeMs < this.holdReacquireUntilMs) {
        return;
      }
      const releaseTimeMs =
        this.holdReacquireStartMs !== -Infinity
          ? Math.min(songTimeMs, this.holdReacquireStartMs)
          : songTimeMs;
      this.resolveHoldRelease(index, releaseTimeMs, events);
      return;
    }

    if (note.releaseTip === undefined) {
      if (songTimeMs >= endTimeMs - HOLD_RELEASE_GRACE_MS) {
        this.completeHold(index, songTimeMs, events, false);
        return;
      }
    } else if (this.autoplay && songTimeMs >= endTimeMs) {
      if (note.releaseTip === 'space') {
        events.push({ kind: 'keyPress', code: ACCENT_KEY, lane: 'accent', timeMs: songTimeMs });
      }
      this.completeHold(index, songTimeMs, events, true);
      return;
    } else if (songTimeMs > endTimeMs + HOLD_TIP_WINDOW_MS) {
      this.completeHold(index, songTimeMs, events, false);
      return;
    }

    this.creditHoldTicks(index, songTimeMs, false, events, true);
  }

  private resolveHoldRelease(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const duration = getHoldDuration(note);
    const endTimeMs = note.timeMs + duration;
    const progress = clamp((songTimeMs - note.timeMs) / duration, 0, 1);
    state.holdProgress = progress;

    if (note.releaseTip === 'release' && Math.abs(songTimeMs - endTimeMs) <= HOLD_TIP_WINDOW_MS) {
      this.completeHold(index, songTimeMs, events, true);
      return;
    }

    if (songTimeMs >= endTimeMs - HOLD_RELEASE_GRACE_MS) {
      this.completeHold(index, songTimeMs, events, false);
      return;
    }

    const pos = sampleHoldPath(note, progress);
    state.holdCompleted = false;
    state.resolvedTimeMs = songTimeMs;
    meta.anchorKey = null;

    if (progress >= HOLD_PARTIAL_GOOD_RATIO) {
      this.creditHoldTicks(index, songTimeMs, false, events, false);
      state.status = 'hit';
      state.judgement = 'GOOD';
      if (meta.provisionalJudgement === 'PERFECT' || meta.provisionalJudgement === 'GREAT') {
        this.decrementJudgementBucket(meta.provisionalJudgement);
        this.good += 1;
        const goodHeadScore = Math.round(
          meta.provisionalHeadScore * (BASE_SCORE.GOOD / BASE_SCORE[meta.provisionalJudgement]),
        );
        const diff = goodHeadScore - meta.provisionalHeadScore;
        this.addScore(diff, meta.provisionalHeadPlayer);
      }
      if (this.modifierEffects.strict) {
        this.resetCombo(meta.provisionalHeadPlayer);
      }
      meta.provisionalJudgement = undefined;
      this.judgeSerial += 1;
      this.recordGlyphOutcome(index, 'GOOD', state.hitDeltaMs ?? 0, true);
      events.push({
        kind: 'holdEnd',
        note,
        completed: false,
        judgement: 'GOOD',
        timeMs: songTimeMs,
        x: pos.x,
        y: pos.y,
      });
      return;
    }

    state.status = 'missed';
    state.judgement = 'MISS';
    this.addScore(-(meta.provisionalHeadScore + meta.holdTickScorePaid), meta.provisionalHeadPlayer);
    this.downgradeProvisionalToMiss(meta.provisionalJudgement);
    if (this.judgeSerial === meta.headJudgeSerial) {
      this.maxCombo = meta.provisionalPrevMaxCombo;
    }
    const slot = meta.provisionalHeadPlayer;
    meta.provisionalJudgement = undefined;
    this.judgeSerial += 1;
    this.recordGlyphOutcome(index, 'MISS', songTimeMs - endTimeMs, false);

    events.push({
      kind: 'holdEnd',
      note,
      completed: false,
      judgement: 'MISS',
      timeMs: songTimeMs,
      x: pos.x,
      y: pos.y,
    });
    events.push({ kind: 'sfx', sfx: 'miss', theme: this.getEffectiveTheme() });
    events.push({
      kind: 'judge',
      note,
      judgement: 'MISS',
      deltaMs: songTimeMs - endTimeMs,
      timing: 'EARLY',
      combo: 0,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: pos.x,
      y: pos.y,
    });
    this.onMissInk(slot, false);
  }

  private completeHold(
    index: number,
    songTimeMs: number,
    events: EngineEvent[],
    awardTip: boolean,
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const endPos = sampleHoldPath(note, 1);
    const finalJudgement: HitJudgement =
      meta.provisionalJudgement ??
      (state.judgement && state.judgement !== 'MISS' ? state.judgement : 'PERFECT');

    this.creditHoldTicks(index, songTimeMs, true, events, false);

    state.status = 'hit';
    state.judgement = finalJudgement;
    state.holdCompleted = true;
    state.holdProgress = 1;
    state.resolvedTimeMs = songTimeMs;
    const slot = meta.provisionalHeadPlayer;
    meta.provisionalJudgement = undefined;
    meta.anchorKey = null;

    const mult = this.getBonusMultiplier(note);
    let bonus = Math.round(HOLD_COMPLETE_BONUS * mult);
    const grantTip = awardTip && !meta.holdTipAwarded;
    if (grantTip) {
      meta.holdTipAwarded = true;
      bonus += Math.round(HOLD_TIP_BONUS * mult);
    }
    this.addScore(bonus, slot);
    this.judgeSerial += 1;
    this.recordGlyphOutcome(index, finalJudgement, state.hitDeltaMs ?? 0, true);

    const theme = this.getEffectiveTheme();
    events.push({
      kind: 'holdEnd',
      note,
      completed: true,
      judgement: finalJudgement,
      timeMs: songTimeMs,
      x: endPos.x,
      y: endPos.y,
    });
    events.push({ kind: 'sfx', sfx: 'holdEnd', theme });
    if (grantTip) {
      events.push({ kind: 'sfx', sfx: 'holdTip', theme });
    }
    this.emitNoteFx(note, endPos.x, endPos.y, songTimeMs, grantTip ? ['burst'] : [], events);
  }

  private hitMashNote(
    index: number,
    side: 'L' | 'R',
    actor: CoopPlayer | null,
    songTimeMs: number,
    isAuto: boolean,
    events: EngineEvent[],
    fromPointer = false,
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);

    if (state.status === 'pending') {
      state.status = 'mashing';
      state.hitTimeMs = songTimeMs;
      state.hitDeltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    }

    const alternated = state.lastMashSide !== undefined && state.lastMashSide !== side;
    if (state.mashCount < state.mashTarget) {
      state.mashCount += 1;
    }
    state.lastMashSide = side;
    state.lastMashTimeMs = songTimeMs;

    const hitScore = Math.round(
      (alternated ? MASH_HIT_ALT_SCORE : MASH_HIT_SCORE) * this.getBonusMultiplier(note),
    );
    this.addScore(hitScore, slot);
    this.incrementCombo(1, slot);
    this.judgeSerial += 1;

    const theme = this.getEffectiveTheme();
    events.push({
      kind: 'mashHit',
      note,
      count: state.mashCount,
      target: state.mashTarget,
      alternated,
      timeMs: songTimeMs,
    });
    events.push({
      kind: 'sfx',
      sfx: 'mash',
      theme,
      intensity: Math.min(1.8, 0.7 + state.mashCount / Math.max(1, state.mashTarget)),
    });

    if (state.mashCount >= state.mashTarget) {
      const waitForSpaceRelease =
        note.mashMode === 'chargeSeq' &&
        !isAuto &&
        !fromPointer &&
        !this.modifierEffects.oneHand &&
        this.isAccentHeld(actor);
      if (waitForSpaceRelease) {
        meta.chargeSeqReady = true;
      } else {
        this.completeMashNote(index, songTimeMs, events, false);
      }
    }
  }

  private completeMashNote(
    index: number,
    songTimeMs: number,
    events: EngineEvent[],
    extraChargeBonus: boolean,
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const slot = state.assignedPlayer ?? 'both';
    meta.chargeSeqReady = false;

    state.status = 'hit';
    state.judgement = 'PERFECT';
    state.resolvedTimeMs = songTimeMs;

    this.perfect += 1;
    this.totalJudged += 1;
    const mult = this.getBonusMultiplier(note);
    let bonus = Math.round((MASH_COMPLETE_BONUS + (extraChargeBonus ? HOLD_TIP_BONUS : 0)) * mult);
    const isFeihua = this.isNoteFeihua(note);
    let feihuaExtra = 0;
    if (isFeihua) {
      feihuaExtra = Math.round(bonus * (FEIHUA_SCORE_MULTIPLIER - 1));
      bonus += feihuaExtra;
    }
    this.addScore(bonus, slot);
    this.onHitInk('PERFECT', note, isFeihua);
    this.judgeSerial += 1;
    this.recordGlyphOutcome(index, 'PERFECT', 0, true);

    const theme = this.getEffectiveTheme();
    events.push({
      kind: 'mashComplete',
      note,
      count: state.mashCount,
      target: state.mashTarget,
      judgement: 'PERFECT',
      timeMs: songTimeMs,
    });
    events.push({
      kind: 'judge',
      note,
      judgement: 'PERFECT',
      deltaMs: 0,
      timing: 'EXACT',
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    events.push({ kind: 'sfx', sfx: 'mashComplete', theme });
    if (feihuaExtra > 0) {
      this.emitFeihuaHit(note, feihuaExtra, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['burst', 'shake'], events);
    this.advanceDuelOnHit(note, 'PERFECT', songTimeMs, events);
  }

  private finalizeExpiredMash(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const slot = state.assignedPlayer ?? 'both';

    // If `chargeSeq` already lit all characters and Space remained held until the end, award PERFECT.
    if (note.mashMode === 'chargeSeq' && (meta.chargeSeqReady || state.mashCount >= state.mashTarget)) {
      this.completeMashNote(index, songTimeMs, events, false);
      return;
    }

    const ratio = state.mashCount / Math.max(1, state.mashTarget);
    const judgement: Judgement =
      ratio >= MASH_GREAT_RATIO ? 'GREAT' : ratio >= MASH_GOOD_RATIO ? 'GOOD' : 'MISS';

    state.status = judgement === 'MISS' ? 'missed' : 'hit';
    state.judgement = judgement;
    state.resolvedTimeMs = songTimeMs;
    const endTimeMs = note.timeMs + getMashDuration(note);
    const deltaMs = songTimeMs - endTimeMs;

    if (judgement === 'MISS') {
      this.recordGlyphOutcome(index, 'MISS', deltaMs, false);
      this.resetCombo(slot);
    } else {
      this.incrementJudgementBucket(judgement);
      if (this.modifierEffects.strict && judgement === 'GOOD') {
        this.resetCombo(slot);
      }
      this.totalJudged += 1;
      this.judgeSerial += 1;
      this.onHitInk(judgement, note, this.isNoteFeihua(note));
      this.recordGlyphOutcome(index, judgement, 0, true);
    }

    events.push({
      kind: 'mashComplete',
      note,
      count: state.mashCount,
      target: state.mashTarget,
      judgement,
      timeMs: songTimeMs,
    });
    events.push({
      kind: 'judge',
      note,
      judgement,
      deltaMs,
      timing: judgement === 'MISS' ? 'LATE' : 'EXACT',
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    events.push({
      kind: 'sfx',
      sfx: judgement === 'MISS' ? 'miss' : 'mashComplete',
      theme: this.getEffectiveTheme(),
    });

    if (judgement === 'MISS') {
      this.recordMiss(slot, false);
    }
  }

  private hitToneNote(
    index: number,
    songTimeMs: number,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
    viaPinyinInitial: boolean,
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const deltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    const rawJudged = isAuto
      ? 'PERFECT'
      : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    if (rawJudged === 'MISS') {
      return;
    }
    const judged: HitJudgement = viaPinyinInitial && rawJudged === 'GREAT' ? 'PERFECT' : rawJudged;
    const tone: ToneDirection = note.tone ?? 1;
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);

    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, true, isAccentNote(note), slot, true, false);
    if (viaPinyinInitial) {
      this.addScore(Math.round(HOLD_TIP_BONUS * this.getBonusMultiplier(note)), slot);
    }
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'toneFlash', tone, x: note.x, y: note.y, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'tone', theme, tone });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: true,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['burst'], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private hitPingZeNote(
    index: number,
    tone: ToneDirection,
    songTimeMs: number,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const deltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    const judged = isAuto ? 'PERFECT' : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    if (judged === 'MISS') {
      return;
    }
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);

    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, true, isAccentNote(note), slot, true, false);
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'toneFlash', tone, x: note.x, y: note.y, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'tone', theme, tone });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: true,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['burst'], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private hitFuseNote(
    index: number,
    songTimeMs: number,
    isAuto: boolean,
    slot: PlayerSlot,
    events: EngineEvent[],
    judgeAtMs = songTimeMs,
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const deltaMs = isAuto ? 0 : judgeAtMs - note.timeMs;
    const rawJudged = isAuto
      ? 'PERFECT'
      : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    const judged: HitJudgement = rawJudged === 'MISS' ? 'GOOD' : rawJudged;

    meta.fuseTokens.clear();
    meta.fuseCodes.clear();
    meta.fuseFirstPressMs = -Infinity;

    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, false, isAccentNote(note), slot, true, false);
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    const structure = getCharStructure(note);
    const parts = note.parts && note.parts.length > 0 ? [...note.parts] : [note.text];
    const theme = this.getEffectiveTheme();

    events.push({
      kind: 'fuseHit',
      note,
      judgement: judged,
      parts,
      structure,
      x: note.x,
      y: note.y,
      timeMs: songTimeMs,
    });
    events.push({ kind: 'sfx', sfx: 'fuse', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['burst'], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private advanceSplitNote(
    index: number,
    songTimeMs: number,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const totalSteps = getSplitTotalSteps(note);
    const stepMs = getSplitStepMs(note);
    const stepIndex = state.splitIndex ?? 0;
    const targetMs = note.timeMs + stepIndex * stepMs;
    const deltaMs = isAuto ? 0 : songTimeMs - targetMs;
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);
    const parts =
      note.parts && note.parts.length > 0
        ? note.parts
        : Array.from(note.text.trim());
    const part = parts[stepIndex] ?? note.text;

    if (state.hitTimeMs === undefined) {
      state.hitTimeMs = songTimeMs;
    }
    state.splitIndex = stepIndex + 1;
    const completed = state.splitIndex >= totalSteps;
    const theme = this.getEffectiveTheme();

    events.push({
      kind: 'splitStep',
      note,
      stepIndex,
      totalSteps,
      part,
      completed,
      x: note.x,
      y: note.y,
      timeMs: songTimeMs,
    });
    events.push({
      kind: 'sfx',
      sfx: 'split',
      theme,
      intensity: Math.min(1.5, 0.9 + stepIndex * 0.15),
    });

    if (!completed) {
      this.incrementCombo(1, slot);
      this.addScore(Math.round(MASH_HIT_SCORE * this.getBonusMultiplier(note)), slot);
      this.judgeSerial += 1;
      return;
    }

    const rawJudged = isAuto
      ? 'PERFECT'
      : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    const judged: HitJudgement = rawJudged === 'MISS' ? 'GOOD' : rawJudged;

    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, false, isAccentNote(note), slot, true, false);
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['slash'], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private finalizeExpiredSplit(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const state = this.notes[index];
    const { note } = state;
    const totalSteps = getSplitTotalSteps(note);
    const done = state.splitIndex ?? 0;
    if (done > 0 && done * 2 >= totalSteps) {
      const slot = state.assignedPlayer ?? 'both';
      state.status = 'hit';
      state.judgement = 'GOOD';
      state.resolvedTimeMs = songTimeMs;
      this.recordHit('GOOD', note, false, isAccentNote(note), slot, true, false);
      this.recordGlyphOutcome(index, 'GOOD', 0, false);
      events.push({
        kind: 'judge',
        note,
        judgement: 'GOOD',
        deltaMs: 0,
        timing: 'LATE',
        combo: this.combo,
        isDouble: false,
        player: slot,
        timeMs: songTimeMs,
        x: note.x,
        y: note.y,
      });
      events.push({ kind: 'sfx', sfx: 'split', theme: this.getEffectiveTheme() });
      return;
    }
    this.expirePendingNote(index, songTimeMs, events);
  }

  private startChargeNote(
    index: number,
    anchor: string,
    actor: CoopPlayer | null,
    songTimeMs: number,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const chargeMs = getChargeMs(note);
    const startTarget = note.timeMs - chargeMs;

    state.status = 'charging';
    state.chargeHeld = true;
    state.hitTimeMs = songTimeMs;
    state.chargeProgress = clamp((songTimeMs - startTarget) / chargeMs, 0, 1);
    meta.anchorKey = anchor;
    meta.anchorPlayer = actor;

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'chargeStart', note, x: note.x, y: note.y, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'chargeStart', theme });
  }

  private updateChargingNote(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const state = this.notes[index];
    const { note } = state;
    const chargeMs = getChargeMs(note);
    const startTarget = note.timeMs - chargeMs;
    state.chargeProgress = clamp((songTimeMs - startTarget) / chargeMs, 0, 1);

    if (this.autoplay) {
      if (songTimeMs >= note.timeMs) {
        this.resolveChargeRelease(index, songTimeMs, true, events);
      }
      return;
    }

    if (!this.hasAnchorHeld(index)) {
      if (songTimeMs < this.holdReacquireUntilMs) {
        return;
      }
      const releaseTimeMs =
        this.holdReacquireStartMs !== -Infinity
          ? Math.min(songTimeMs, this.holdReacquireStartMs)
          : songTimeMs;
      this.resolveChargeRelease(index, releaseTimeMs, false, events);
      return;
    }

    if (songTimeMs > note.timeMs + this.getJudgeWindows().GOOD) {
      this.resolveChargeRelease(index, songTimeMs, false, events);
    }
  }

  private resolveChargeRelease(
    index: number,
    songTimeMs: number,
    isAuto: boolean,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const chargeMs = getChargeMs(note);
    const heldMs = songTimeMs - (state.hitTimeMs ?? note.timeMs - chargeMs);
    const heldRatio = heldMs / chargeMs;
    const deltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    const judged = isAuto ? 'PERFECT' : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    const slot = this.resolveCreditSlot(state.assignedPlayer, meta.anchorPlayer);

    state.chargeHeld = false;
    meta.anchorKey = null;
    meta.anchorPlayer = null;
    state.hitDeltaMs = deltaMs;
    state.resolvedTimeMs = songTimeMs;

    const theme = this.getEffectiveTheme();
    if (judged !== 'MISS' && (isAuto || heldRatio >= CHARGE_MIN_RATIO)) {
      state.status = 'hit';
      state.judgement = judged;
      state.chargeProgress = 1;
      const feihuaBonus = this.recordHit(judged, note, false, isAccentNote(note), slot, true, false);
      this.recordGlyphOutcome(index, judged, deltaMs, true);

      events.push({ kind: 'sfx', sfx: 'chargeRelease', theme });
      events.push({
        kind: 'judge',
        note,
        judgement: judged,
        deltaMs,
        timing: classifyTiming(deltaMs),
        combo: this.combo,
        isDouble: false,
        player: slot,
        timeMs: songTimeMs,
        x: note.x,
        y: note.y,
      });
      if (feihuaBonus > 0) {
        this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
      }
      this.emitNoteFx(note, note.x, note.y, songTimeMs, ['burst', 'shake'], events);
      this.advanceDuelOnHit(note, judged, songTimeMs, events);
      return;
    }

    state.status = 'missed';
    state.judgement = 'MISS';
    this.recordGlyphOutcome(index, 'MISS', deltaMs, false);
    events.push({ kind: 'sfx', sfx: 'miss', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: 'MISS',
      deltaMs,
      timing: deltaMs < 0 ? 'EARLY' : 'LATE',
      combo: 0,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    this.recordMiss(slot, false);
  }

  private advanceGlissVGesture(
    index: number,
    songTimeMs: number,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const seq = getGlissToneSeq(state.note);
    const k = state.glissIndex ?? 0;
    if (seq[k] === 4 && seq[k + 1] === 2) {
      this.advanceGlissNote(index, 4, songTimeMs, true, actor, events);
      if (state.status === 'pending') {
        this.advanceGlissNote(index, 2, songTimeMs, false, actor, events);
      }
    } else if (seq[k] === 3) {
      this.advanceGlissNote(index, 3, songTimeMs, false, actor, events);
    }
  }

  private advanceGlissNote(
    index: number,
    tone: ToneDirection,
    songTimeMs: number,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const seq = getGlissToneSeq(note);
    const stepMs = getGlissStepMs(note);
    const stepIndex = state.glissIndex ?? 0;
    const targetMs = note.timeMs + stepIndex * stepMs;
    const deltaMs = isAuto ? 0 : songTimeMs - targetMs;
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);

    if (state.hitTimeMs === undefined) {
      state.hitTimeMs = songTimeMs;
    }
    state.glissIndex = stepIndex + 1;
    const completed = state.glissIndex >= seq.length;
    const theme = this.getEffectiveTheme();

    events.push({ kind: 'toneFlash', tone, x: note.x, y: note.y, timeMs: songTimeMs });
    events.push({
      kind: 'glissStep',
      note,
      stepIndex,
      totalSteps: seq.length,
      tone,
      completed,
      x: note.x,
      y: note.y,
      timeMs: songTimeMs,
    });
    events.push({ kind: 'sfx', sfx: 'gliss', theme, tone });

    if (!completed) {
      this.incrementCombo(1, slot);
      this.addScore(Math.round(MASH_HIT_SCORE * this.getBonusMultiplier(note)), slot);
      this.judgeSerial += 1;
      return;
    }

    const rawJudged = isAuto
      ? 'PERFECT'
      : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    const judged: HitJudgement = rawJudged === 'MISS' ? 'GOOD' : rawJudged;

    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, true, isAccentNote(note), slot, true, false);
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: true,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['burst'], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private hitCorruptNote(
    index: number,
    songTimeMs: number,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const deltaMs = isAuto ? 0 : songTimeMs - note.timeMs;
    const judged = isAuto ? 'PERFECT' : classifyJudgement(Math.abs(deltaMs), this.getJudgeWindows());
    if (judged === 'MISS') {
      return;
    }
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);

    state.status = 'hit';
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.resolvedTimeMs = songTimeMs;

    const feihuaBonus = this.recordHit(judged, note, false, true, slot, true, false);
    this.addScore(Math.round(CORRUPT_PURIFY_BONUS * this.getBonusMultiplier(note)), slot);
    this.recordGlyphOutcome(index, judged, deltaMs, true);

    const theme = this.getEffectiveTheme();
    events.push({
      kind: 'corruptPurify',
      note,
      corruptText: note.corruptText ?? note.text,
      text: note.text,
      judgement: judged,
      x: note.x,
      y: note.y,
      timeMs: songTimeMs,
    });
    events.push({ kind: 'sfx', sfx: 'corruptPurify', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    if (feihuaBonus > 0) {
      this.emitFeihuaHit(note, feihuaBonus, songTimeMs, events);
    }
    this.emitNoteFx(note, note.x, note.y, songTimeMs, ['slash', 'burst'], events);
    this.advanceDuelOnHit(note, judged, songTimeMs, events);
  }

  private selectBranch(
    index: number,
    branch: ChoiceBranch,
    songTimeMs: number,
    isTimeout: boolean,
    isAuto: boolean,
    actor: CoopPlayer | null,
    events: EngineEvent[],
  ): void {
    const state = this.notes[index];
    const { note } = state;
    const slot = this.resolveCreditSlot(state.assignedPlayer, actor);
    const deltaMs = isTimeout || isAuto ? 0 : songTimeMs - note.timeMs;
    const judged: HitJudgement = isTimeout ? 'GOOD' : 'PERFECT';

    state.status = 'hit';
    state.chosenBranchId = branch.id;
    state.judgement = judged;
    state.hitDeltaMs = deltaMs;
    state.hitTimeMs = songTimeMs;
    state.resolvedTimeMs = songTimeMs;

    this.ink.activeBranchId = branch.id;
    this.chosenBranches.push(branch.id);
    this.syncBranchActivation(songTimeMs);

    if (branch.theme !== undefined && branch.theme !== this.baseTheme) {
      const prevEffective = this.getEffectiveTheme();
      this.baseTheme = branch.theme;
      const nextEffective = this.getEffectiveTheme();
      if (prevEffective !== nextEffective) {
        events.push({
          kind: 'themeChange',
          from: prevEffective,
          to: nextEffective,
          transitionMs: 500,
          timeMs: songTimeMs,
        });
      }
    }

    if (isTimeout) {
      this.good += 1;
      this.totalJudged += 1;
      this.judgeSerial += 1;
      this.recordGlyphOutcome(index, 'GOOD', 0, false);
    } else {
      this.recordHit('PERFECT', note, false, false, slot, false, false);
      this.recordGlyphOutcome(index, 'PERFECT', deltaMs, true);
    }

    const theme = this.getEffectiveTheme();
    events.push({ kind: 'branchSelect', note, branch, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'choice', theme });
    events.push({
      kind: 'judge',
      note,
      judgement: judged,
      deltaMs,
      timing: isTimeout ? 'LATE' : classifyTiming(deltaMs),
      combo: this.combo,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    this.emitNoteFx(note, note.x, note.y, songTimeMs, [], events);
  }

  private expireChoiceNote(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const branches = this.notes[index].note.branches ?? [];
    const fallback = branches.find((b) => b.side === 'L') ?? branches[0];
    if (!fallback) {
      this.expirePendingNote(index, songTimeMs, events);
      return;
    }
    this.selectBranch(index, fallback, songTimeMs, true, false, null, events);
  }

  private expirePendingNote(index: number, songTimeMs: number, events: EngineEvent[]): void {
    const state = this.notes[index];
    const meta = this.noteMeta[index];
    const { note } = state;
    const slot = state.assignedPlayer ?? 'both';
    const deltaMs = songTimeMs - note.timeMs;

    meta.fuseTokens.clear();
    meta.fuseCodes.clear();
    meta.fuseFirstPressMs = -Infinity;

    state.status = 'missed';
    state.judgement = 'MISS';
    state.resolvedTimeMs = songTimeMs;
    this.resetCombo(slot);
    this.recordGlyphOutcome(index, 'MISS', deltaMs, false);

    events.push({
      kind: 'judge',
      note,
      judgement: 'MISS',
      deltaMs,
      timing: 'LATE',
      combo: 0,
      isDouble: false,
      player: slot,
      timeMs: songTimeMs,
      x: note.x,
      y: note.y,
    });
    events.push({ kind: 'sfx', sfx: 'miss', theme: this.getEffectiveTheme() });
    this.recordMiss(slot, false);
  }

  private computeDuelTargetHits(startMs: number, endMs: number): number {
    let duelTagged = 0;
    let totalInWindow = 0;
    for (let i = 0; i < this.notes.length; i += 1) {
      const st = this.notes[i];
      if (st.active === false || st.note.type === 'rest') continue;
      if (st.note.timeMs >= startMs && st.note.timeMs <= endMs) {
        totalInWindow += 1;
        if (st.note.duel) duelTagged += 1;
      }
    }
    if (duelTagged >= 1) {
      return Math.min(DUEL_DEFAULT_TARGET_HITS, duelTagged);
    }
    if (totalInWindow >= 1) {
      return Math.min(DUEL_DEFAULT_TARGET_HITS, totalInWindow);
    }
    return DUEL_DEFAULT_TARGET_HITS;
  }

  private advanceDuelOnHit(
    note: ChartNote,
    judgement: HitJudgement,
    songTimeMs: number,
    events: EngineEvent[],
  ): void {
    if (this.mode !== 'duel') {
      return;
    }
    if (this.ink.duelWindow && !this.ink.duelWindow.claimed) {
      this.ink.duelWindow.localHits += note.duel ? 2 : 1;
      if (this.ink.duelWindow.localHits >= this.ink.duelWindow.targetHits) {
        this.claimDuelLocal(this.ink.duelWindow.label, songTimeMs, events);
      }
      return;
    }

    if (note.duel === true && (judgement === 'PERFECT' || judgement === 'GREAT')) {
      this.claimDuelLocal(note.text, songTimeMs, events);
    }
  }

  private claimDuelLocal(label: string, songTimeMs: number, events: EngineEvent[]): void {
    if (this.ink.duelWindow) {
      this.ink.duelWindow.claimed = true;
    }
    const bonus = Math.round(DUEL_CLAIM_BONUS * this.modifierEffects.scoreMultiplier);
    this.score += bonus;
    const theme = this.getEffectiveTheme();
    events.push({ kind: 'duelClaim', label, winner: 'local', timeMs: songTimeMs });
    events.push({ kind: 'interferenceSend', effect: theme, timeMs: songTimeMs });
    events.push({ kind: 'sfx', sfx: 'duelClaim', theme });
  }

  private emitFeihuaHit(
    note: ChartNote,
    bonusScore: number,
    timeMs: number,
    events: EngineEvent[],
  ): void {
    events.push({
      kind: 'feihuaHit',
      note,
      char: this.feihuaChar ?? Array.from(note.text)[0] ?? note.text,
      bonusScore,
      x: note.x,
      y: note.y,
      timeMs,
    });
  }

  private emitNoteFx(
    note: ChartNote,
    x: number,
    y: number,
    timeMs: number,
    extraTags: readonly FxTag[],
    events: EngineEvent[],
  ): void {
    const emitted = new Set<FxTag>();
    const intensity = isAccentNote(note) ? 1.2 : 1;
    const pushTag = (tag: FxTag): void => {
      if (emitted.has(tag)) return;
      emitted.add(tag);
      if (tag === 'mirror') {
        this.ink.mirrorUntilMs = Math.max(this.ink.mirrorUntilMs, timeMs + MIRROR_FX_DURATION_MS);
      }
      events.push({
        kind: 'fx',
        fx: tag,
        intensity,
        x,
        y,
        text: note.text,
        note,
        timeMs,
      });
    };

    if (note.semantic !== undefined) {
      pushTag(note.semantic);
    }
    for (const tag of note.fx ?? []) {
      pushTag(tag);
    }
    for (const tag of extraTags) {
      pushTag(tag);
    }
  }

  private releaseAnchor(anchor: string, songTimeMs: number, events: EngineEvent[]): void {
    for (let i = 0; i < this.notes.length; i += 1) {
      if (this.completed) break;
      const state = this.notes[i];
      const meta = this.noteMeta[i];
      if (meta.anchorKey !== anchor) continue;
      if (state.status === 'holding') {
        this.resolveHoldRelease(i, songTimeMs, events);
      } else if (state.status === 'charging') {
        this.resolveChargeRelease(i, songTimeMs, false, events);
      }
    }
  }

  private hasAnchorHeld(index: number): boolean {
    const meta = this.noteMeta[index];
    if (meta.anchorKey === null) {
      return false;
    }
    if (isPointerAnchor(meta.anchorKey)) {
      return this.activePointerAnchors.has(meta.anchorKey);
    }
    return this.heldKeys.has(meta.anchorKey);
  }

  private hasMissingAnchor(): boolean {
    if (this.autoplay) {
      return false;
    }
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if ((state.status === 'holding' || state.status === 'charging') && !this.hasAnchorHeld(i)) {
        return true;
      }
    }
    return false;
  }

  private isKeyAnchoringAnother(code: string, excludeIndex: number): boolean {
    for (let i = 0; i < this.notes.length; i += 1) {
      if (i === excludeIndex) continue;
      const st = this.notes[i];
      if (
        (st.status === 'holding' || st.status === 'charging') &&
        this.noteMeta[i].anchorKey === code
      ) {
        return true;
      }
    }
    return false;
  }

  private matchesAnchorCandidate(index: number, code: string): KeyLane | null {
    const state = this.notes[index];
    const { note } = state;
    const roles = this.resolveKeyRoles(code);
    const accent = isAccentNote(note);
    const oneHand = this.modifierEffects.oneHand;
    for (const role of roles) {
      if (!this.matchesPlayer(state.assignedPlayer, role.player)) continue;
      if (note.type === 'charge') {
        if (accent ? role.isAccent || (oneHand && role.isBase) : role.isBase || role.isAccent) {
          return role.isAccent && !role.isBase ? 'accent' : 'base';
        }
      } else {
        if (accent ? role.isAccent || (oneHand && role.isBase) : role.isBase) {
          return role.isAccent && !role.isBase ? 'accent' : 'base';
        }
      }
    }
    return null;
  }

  private tryReanchorFromHeldKeys(index: number): boolean {
    for (const code of this.heldKeys) {
      if (this.isKeyAnchoringAnother(code, index)) continue;
      if (this.matchesAnchorCandidate(index, code) !== null) {
        this.noteMeta[index].anchorKey = code;
        return true;
      }
    }
    return false;
  }

  private tryReacquireWithKey(code: string): KeyLane | null {
    for (let i = 0; i < this.notes.length; i += 1) {
      const state = this.notes[i];
      if ((state.status === 'holding' || state.status === 'charging') && !this.hasAnchorHeld(i)) {
        const lane = this.matchesAnchorCandidate(i, code);
        if (lane !== null && !this.isKeyAnchoringAnother(code, i)) {
          this.noteMeta[i].anchorKey = code;
          return lane;
        }
      }
    }
    return null;
  }

  private getEffectiveTheme(): ThemeId {
    return this.ink.themeOverride ?? this.baseTheme;
  }

  private getJudgeWindows(): JudgeWindows {
    return this.modifierEffects.strict ? STRICT_JUDGE_WINDOWS : JUDGE_WINDOWS;
  }

  private getActiveKeySet(): ReadonlySet<string> {
    return this.mode === 'coop' ? this.bindings.allCoop : this.bindings.allSolo;
  }

  private resolveKeyRoles(code: string): KeyRole[] {
    const isOverdrive = this.bindings.overdrive.has(code);
    if (this.mode === 'coop') {
      const out: KeyRole[] = [];
      const p1 = this.bindings.coopP1;
      if (p1.all.has(code)) {
        out.push({
          player: 1,
          isBaseLeft: p1.left.has(code),
          isBaseRight: p1.right.has(code),
          isBase: p1.base.has(code),
          isAccent: p1.accent.has(code),
          tones: p1.toneByCode.get(code) ?? [],
          isOverdrive,
        });
      }
      const p2 = this.bindings.coopP2;
      if (p2.all.has(code)) {
        out.push({
          player: 2,
          isBaseLeft: p2.left.has(code),
          isBaseRight: p2.right.has(code),
          isBase: p2.base.has(code),
          isAccent: p2.accent.has(code),
          tones: p2.toneByCode.get(code) ?? [],
          isOverdrive,
        });
      }
      if (out.length === 0 && isOverdrive) {
        out.push({
          player: null,
          isBaseLeft: false,
          isBaseRight: false,
          isBase: false,
          isAccent: false,
          tones: [],
          isOverdrive: true,
        });
      }
      return out;
    }

    const solo = this.bindings.solo;
    if (!solo.all.has(code) && !isOverdrive) {
      return [];
    }
    return [
      {
        player: null,
        isBaseLeft: solo.left.has(code),
        isBaseRight: solo.right.has(code),
        isBase: solo.base.has(code),
        isAccent: solo.accent.has(code),
        tones: solo.toneByCode.get(code) ?? [],
        isOverdrive,
      },
    ];
  }

  private primaryLaneForRole(role: KeyRole): KeyLane {
    if (role.isAccent && !role.isBase) return 'accent';
    if (role.tones.length > 0 && !role.isBase) return 'tone';
    return 'base';
  }

  private isAccentHeld(player: CoopPlayer | null): boolean {
    if (this.mode === 'coop') {
      const groups =
        player === 1
          ? [this.bindings.coopP1]
          : player === 2
            ? [this.bindings.coopP2]
            : [this.bindings.coopP1, this.bindings.coopP2];
      for (const g of groups) {
        for (const k of g.accent) {
          if (this.heldKeys.has(k)) return true;
        }
      }
      return false;
    }
    for (const k of this.bindings.solo.accent) {
      if (this.heldKeys.has(k)) return true;
    }
    return false;
  }

  private matchesPlayer(assigned: PlayerSlot | undefined, actor: CoopPlayer | null): boolean {
    if (this.mode !== 'coop' || actor === null || assigned === undefined || assigned === 'both') {
      return true;
    }
    return assigned === actor;
  }

  private resolveCreditSlot(assigned: PlayerSlot | undefined, actor: CoopPlayer | null): PlayerSlot {
    if (this.mode !== 'coop') {
      return assigned ?? 'both';
    }
    if (assigned === 1 || assigned === 2) {
      return assigned;
    }
    return actor ?? 'both';
  }

  private isEventBranchActive(branchId: string | undefined): boolean {
    return branchId === undefined || branchId === this.ink.activeBranchId;
  }

  private isNoteFeihua(note: ChartNote): boolean {
    return (
      note.feihuaBonus === true ||
      (this.feihuaChar !== null && note.text.includes(this.feihuaChar))
    );
  }

  private getThemeMultiplier(note: ChartNote): number {
    const theme = this.getEffectiveTheme();
    if (theme === 'ink') {
      if (
        note.type === 'hold' ||
        note.type === 'fuse' ||
        note.type === 'tone' ||
        note.type === 'pingze' ||
        note.type === 'gliss'
      ) {
        return INK_THEME_BONUS_MULT;
      }
      return 1;
    }
    if (
      isAccentNote(note) ||
      note.type === 'split' ||
      note.type === 'corrupt' ||
      note.semantic === 'blade' ||
      note.fx?.includes('slash')
    ) {
      return GLITCH_THEME_BONUS_MULT;
    }
    return 1;
  }

  private getBonusMultiplier(note: ChartNote): number {
    const overdriveMult = this.ink.overdriveActive ? OVERDRIVE_SCORE_MULTIPLIER : 1;
    return overdriveMult * this.getThemeMultiplier(note) * this.modifierEffects.scoreMultiplier;
  }

  private addScore(delta: number, slot: PlayerSlot): void {
    this.score = Math.max(0, this.score + delta);
    if (this.mode === 'coop') {
      if (slot === 1 || slot === 'both') {
        this.p1Score = Math.max(0, this.p1Score + delta);
      }
      if (slot === 2 || slot === 'both') {
        this.p2Score = Math.max(0, this.p2Score + delta);
      }
    }
  }

  private incrementCombo(delta: number, slot: PlayerSlot): void {
    this.combo += delta;
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
    }
    if (this.mode === 'coop') {
      if (slot === 1 || slot === 'both') {
        this.p1Combo += delta;
      }
      if (slot === 2 || slot === 'both') {
        this.p2Combo += delta;
      }
    }
  }

  private resetCombo(slot: PlayerSlot): void {
    this.combo = 0;
    if (this.mode === 'coop') {
      if (slot === 1 || slot === 'both') {
        this.p1Combo = 0;
      }
      if (slot === 2 || slot === 'both') {
        this.p2Combo = 0;
      }
    }
  }

  private incrementJudgementBucket(judgement: HitJudgement): void {
    switch (judgement) {
      case 'PERFECT':
        this.perfect += 1;
        break;
      case 'GREAT':
        this.great += 1;
        break;
      case 'GOOD':
        this.good += 1;
        break;
    }
  }

  private decrementJudgementBucket(judgement: HitJudgement): void {
    switch (judgement) {
      case 'PERFECT':
        if (this.perfect > 0) this.perfect -= 1;
        break;
      case 'GREAT':
        if (this.great > 0) this.great -= 1;
        break;
      case 'GOOD':
        if (this.good > 0) this.good -= 1;
        break;
    }
  }

  private onHitInk(judgement: HitJudgement, note: ChartNote, isFeihua: boolean): void {
    this.ink.consecutiveMisses = 0;
    this.ink.dryInk = Math.max(0, Math.round((this.ink.dryInk - DRY_INK_HIT_RECOVERY) * 1000) / 1000);
    if (!this.ink.overdriveActive) {
      let gain = INK_GAUGE_GAIN[judgement];
      if (isToneCategory(note) || note.type === 'fuse' || note.type === 'corrupt') {
        gain += INK_GAUGE_TONE_BONUS;
      }
      if (isFeihua) {
        gain += INK_GAUGE_FEIHUA_BONUS;
      }
      this.ink.gauge = clamp(this.ink.gauge + gain, 0, INK_GAUGE_MAX);
    }
  }

  private onMissInk(slot: PlayerSlot, isSeek: boolean): void {
    this.resetCombo(slot);
    if (isSeek) {
      return;
    }
    this.ink.consecutiveMisses += 1;
    const dryStep = 1 / Math.max(1, DRY_INK_MISS_THRESHOLD);
    this.ink.dryInk = Math.min(1, Math.round((this.ink.dryInk + dryStep) * 1000) / 1000);
    if (!this.ink.overdriveActive) {
      this.ink.gauge = clamp(this.ink.gauge + INK_GAUGE_GAIN.MISS, 0, INK_GAUGE_MAX);
    }
  }

  private recordHit(
    judgement: HitJudgement,
    note: ChartNote,
    isTone: boolean,
    isAccent: boolean,
    slot: PlayerSlot,
    breakComboOnStrictGood: boolean,
    isSeek: boolean,
  ): number {
    if (breakComboOnStrictGood && this.modifierEffects.strict && judgement === 'GOOD') {
      this.resetCombo(slot);
    } else {
      this.incrementCombo(isTone ? 2 : 1, slot);
    }
    this.incrementJudgementBucket(judgement);
    this.totalJudged += 1;
    this.judgeSerial += 1;

    const isFeihua = this.isNoteFeihua(note);
    const comboMult = 1 + Math.min(this.combo, COMBO_MULTIPLIER_CAP) * COMBO_MULTIPLIER_STEP;
    const toneMult = isTone ? TONE_SCORE_MULTIPLIER : 1;
    const accentMult = isAccent ? ACCENT_SCORE_MULTIPLIER : 1;
    const fuseMult = note.type === 'fuse' ? FUSE_SCORE_MULTIPLIER : 1;
    const innerMult = note.inner ? INNER_NOTE_SCORE_MULTIPLIER : 1;
    const overdriveMult = this.ink.overdriveActive ? OVERDRIVE_SCORE_MULTIPLIER : 1;
    const themeMult = this.getThemeMultiplier(note);
    const modMult = this.modifierEffects.scoreMultiplier;

    const baseTotal = Math.round(
      BASE_SCORE[judgement] *
        comboMult *
        toneMult *
        accentMult *
        fuseMult *
        innerMult *
        overdriveMult *
        themeMult *
        modMult,
    );
    const feihuaTotal = isFeihua ? Math.round(baseTotal * FEIHUA_SCORE_MULTIPLIER) : baseTotal;
    const feihuaBonus = feihuaTotal - baseTotal;
    this.addScore(feihuaTotal, slot);

    if (!isSeek) {
      this.onHitInk(judgement, note, isFeihua);
    }
    return feihuaBonus;
  }

  private recordMiss(slot: PlayerSlot, isSeek: boolean): void {
    this.miss += 1;
    this.totalJudged += 1;
    this.judgeSerial += 1;
    this.onMissInk(slot, isSeek);
  }

  private downgradeProvisionalToMiss(provisional: HitJudgement | undefined): void {
    this.combo = 0;
    if (provisional === 'PERFECT' && this.perfect > 0) {
      this.perfect -= 1;
    } else if (provisional === 'GREAT' && this.great > 0) {
      this.great -= 1;
    } else if (provisional === 'GOOD' && this.good > 0) {
      this.good -= 1;
    } else {
      this.totalJudged += 1;
    }
    this.miss += 1;
  }

  private recordGlyphOutcome(
    index: number,
    judgement: Judgement,
    deltaMs: number,
    includeInTimingStats: boolean,
  ): void {
    const meta = this.noteMeta[index];
    if (meta.recorded) {
      return;
    }
    meta.recorded = true;

    const state = this.notes[index];
    const { note } = state;
    const roundedDelta = Math.round(deltaMs * 100) / 100;
    const timing = classifyTiming(roundedDelta);

    if (includeInTimingStats && judgement !== 'MISS') {
      if (timing === 'EXACT') this.exact += 1;
      else if (timing === 'EARLY') this.early += 1;
      else this.late += 1;
      this.deltaSumMs += roundedDelta;
      this.deltaCount += 1;
    }

    this.judgedRecords.push({
      noteId: note.id,
      text: note.text,
      timeMs: note.timeMs,
      judgement,
      deltaMs: roundedDelta,
      timing,
      type: note.type,
      theme: this.getEffectiveTheme(),
      ...(note.lineId !== undefined ? { lineId: note.lineId } : {}),
      ...(note.orientation !== undefined ? { orientation: note.orientation } : {}),
      isTone: isToneCategory(note),
      isAccent: isAccentNote(note) || note.type === 'corrupt',
      isInner: note.inner === true,
      isFeihua: this.isNoteFeihua(note),
      ...(note.type === 'corrupt' ? { isCorrupt: true } : {}),
      x: note.x,
      y: note.y,
    });
  }
}
