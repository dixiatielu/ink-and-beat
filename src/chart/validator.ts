import type {
  CharStructure,
  ChartData,
  ChartEvent,
  ChartMeta,
  ChartNote,
  ChoiceBranch,
  DifficultyTier,
  FxTag,
  HoldBend,
  HoldReleaseTip,
  KeyHint,
  LayoutOrientation,
  MashMode,
  NoteType,
  PingZePolarity,
  PlayerSlot,
  SemanticTag,
  SynthTrackId,
  ThemeId,
  ToneDirection,
  Vec2,
} from './types';

const COORD_MIN = 0.06;
const COORD_MAX = 0.94;
const DEFAULT_APPROACH_MS = 1100;
const DEFAULT_HOLD_DURATION_MS = 500;
const DEFAULT_MASH_DURATION_MS = 1200;
const DEFAULT_MASH_TARGET_HITS = 8;
const DEFAULT_CHARGE_MS = 300;
const DEFAULT_SPLIT_STEP_MS = 180;
const DEFAULT_GLISS_STEP_MS = 180;
const DEFAULT_TONE: ToneDirection = 1;

const VALID_THEMES = new Set<string>(['ink', 'glitch']);
const VALID_NOTE_TYPES = new Set<string>([
  'tap',
  'hold',
  'mash',
  'tone',
  'fuse',
  'split',
  'charge',
  'gliss',
  'pingze',
  'corrupt',
  'rest',
  'choice',
]);
const VALID_KEY_HINTS = new Set<string>(['F', 'J', 'SPACE']);
const VALID_SEMANTIC_TAGS = new Set<string>(['wind', 'water', 'mirror', 'fall', 'fire', 'blade']);
const VALID_FX_TAGS = new Set<string>([
  'shake',
  'slash',
  'rain',
  'burst',
  'wind',
  'water',
  'mirror',
  'fall',
  'fire',
  'blade',
  'glitchBurst',
  'inkSplatter',
]);
const VALID_ORIENTATIONS = new Set<string>(['vertical', 'horizontal']);
const VALID_AUDIO_SOURCES = new Set<string>(['demo', 'local', 'synth']);
const VALID_SYNTH_TRACK_IDS = new Set<string>(['moren', 'chixia', 'saibo']);
const VALID_DIFFICULTY_TIERS = new Set<string>(['easy', 'normal', 'master', 'coop']);
const VALID_STRUCTURES = new Set<string>(['lr', 'tb', 'tri']);
const VALID_POLARITIES = new Set<string>(['ping', 'ze']);
const VALID_RELEASE_TIPS = new Set<string>(['release', 'space']);
const VALID_MASH_MODES = new Set<string>(['rapid', 'chargeSeq']);
const VALID_SIDES = new Set<string>(['L', 'R']);
const VALID_TONES = new Set<number>([1, 2, 3, 4]);

export const CHART_EVENT_PRIORITY: Readonly<Record<ChartEvent['type'], number>> = {
  branchEnd: 0,
  theme: 1,
  section: 2,
  duel: 3,
  camera: 4,
  lyric: 5,
  fx: 6,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function requireFiniteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`谱面字段无效 / Invalid number at ${label}`);
  }
  return value;
}

function requireNonEmptyString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`谱面字段无效 / Expected non-empty string at ${label}`);
  }
  return value.trim();
}

function readOptionalString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new Error(`谱面字段无效 / Expected string at ${label}`);
  }
  return value;
}

function readOptionalNonEmptyString(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  return requireNonEmptyString(value, label);
}

function readOptionalBoolean(value: unknown, label: string): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    throw new Error(`谱面字段无效 / Expected boolean at ${label}`);
  }
  return value;
}

function readOptionalOrientation(value: unknown, label: string): LayoutOrientation | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !VALID_ORIENTATIONS.has(value)) {
    throw new Error(`谱面排版方向无效 / Invalid orientation at ${label}: ${String(value)}`);
  }
  return value as LayoutOrientation;
}

function readTheme(value: unknown, label: string): ThemeId {
  if (typeof value !== 'string' || !VALID_THEMES.has(value)) {
    throw new Error(`谱面主题无效 / Invalid theme at ${label}: ${String(value)}`);
  }
  return value as ThemeId;
}

function readFxTag(value: unknown, label: string): FxTag {
  if (typeof value !== 'string' || !VALID_FX_TAGS.has(value)) {
    throw new Error(`谱面字效标签无效 / Invalid fx tag at ${label}: ${String(value)}`);
  }
  return value as FxTag;
}

function validateMeta(raw: unknown): ChartMeta {
  if (!isRecord(raw)) {
    throw new Error('谱面缺少 meta 对象 / Missing or invalid chart.meta');
  }

  const id = requireNonEmptyString(raw.id, 'meta.id');
  const title = requireNonEmptyString(raw.title, 'meta.title');
  const bpm = requireFiniteNumber(raw.bpm, 'meta.bpm');
  if (bpm <= 0) {
    throw new Error(`谱面 BPM 必须大于 0 / meta.bpm must be > 0 (got ${bpm})`);
  }

  const durationMs = requireFiniteNumber(raw.durationMs, 'meta.durationMs');
  if (durationMs <= 0) {
    throw new Error(`谱面时长必须大于 0 / meta.durationMs must be > 0 (got ${durationMs})`);
  }

  const initialTheme = readTheme(raw.initialTheme, 'meta.initialTheme');

  let approachMs = DEFAULT_APPROACH_MS;
  if (raw.approachMs !== undefined) {
    const parsed = requireFiniteNumber(raw.approachMs, 'meta.approachMs');
    if (parsed <= 0) {
      throw new Error(`meta.approachMs 必须大于 0 / must be > 0 (got ${parsed})`);
    }
    approachMs = clamp(parsed, 250, 4000);
  }

  const meta: ChartMeta = {
    id,
    title,
    bpm,
    durationMs,
    approachMs,
    initialTheme,
  };

  const subtitle = readOptionalString(raw.subtitle, 'meta.subtitle');
  if (subtitle !== undefined) meta.subtitle = subtitle;

  const artist = readOptionalString(raw.artist, 'meta.artist');
  if (artist !== undefined) meta.artist = artist;

  const difficulty = readOptionalString(raw.difficulty, 'meta.difficulty');
  if (difficulty !== undefined) meta.difficulty = difficulty;

  if (raw.difficultyTier !== undefined) {
    if (typeof raw.difficultyTier !== 'string' || !VALID_DIFFICULTY_TIERS.has(raw.difficultyTier)) {
      throw new Error(
        `meta.difficultyTier 无效 / Invalid difficultyTier: ${String(raw.difficultyTier)}`,
      );
    }
    meta.difficultyTier = raw.difficultyTier as DifficultyTier;
  }

  if (raw.audioSource !== undefined) {
    if (typeof raw.audioSource !== 'string' || !VALID_AUDIO_SOURCES.has(raw.audioSource)) {
      throw new Error(`meta.audioSource 无效 / Invalid audioSource: ${String(raw.audioSource)}`);
    }
    meta.audioSource = raw.audioSource as 'demo' | 'local' | 'synth';
  }

  if (raw.synthTrackId !== undefined) {
    if (typeof raw.synthTrackId !== 'string' || !VALID_SYNTH_TRACK_IDS.has(raw.synthTrackId)) {
      throw new Error(`meta.synthTrackId 无效 / Invalid synthTrackId: ${String(raw.synthTrackId)}`);
    }
    meta.synthTrackId = raw.synthTrackId as SynthTrackId;
  }

  return meta;
}

function validateNote(raw: unknown, index: number, seenIds: Set<string>): ChartNote {
  const prefix = `notes[${index}]`;
  if (!isRecord(raw)) {
    throw new Error(`音符必须是对象 / Expected object at ${prefix}`);
  }

  const id = requireNonEmptyString(raw.id, `${prefix}.id`);
  if (seenIds.has(id)) {
    throw new Error(`存在重复的音符 ID / Duplicate note id: "${id}"`);
  }
  seenIds.add(id);

  const timeMs = requireFiniteNumber(raw.timeMs, `${prefix}.timeMs`);
  if (timeMs < 0) {
    throw new Error(`音符时间不能为负 / ${prefix}.timeMs must be >= 0 (got ${timeMs})`);
  }

  if (typeof raw.type !== 'string' || !VALID_NOTE_TYPES.has(raw.type)) {
    throw new Error(`音符类型无效 / Invalid ${prefix}.type: ${String(raw.type)}`);
  }
  const type = raw.type as NoteType;

  const text = requireNonEmptyString(raw.text, `${prefix}.text`);
  const x = clamp(requireFiniteNumber(raw.x, `${prefix}.x`), COORD_MIN, COORD_MAX);
  const y = clamp(requireFiniteNumber(raw.y, `${prefix}.y`), COORD_MIN, COORD_MAX);

  const note: ChartNote = { id, timeMs, type, text, x, y };

  if (raw.keyHint !== undefined) {
    if (typeof raw.keyHint !== 'string' || !VALID_KEY_HINTS.has(raw.keyHint)) {
      throw new Error(`按键提示无效 / Invalid ${prefix}.keyHint: ${String(raw.keyHint)}`);
    }
    note.keyHint = raw.keyHint as KeyHint;
  }

  if (raw.accent !== undefined) {
    if (typeof raw.accent !== 'boolean') {
      throw new Error(`accent 必须为布尔值 / Expected boolean at ${prefix}.accent`);
    }
    note.accent = raw.accent;
  }

  if (raw.durationMs !== undefined) {
    const dur = requireFiniteNumber(raw.durationMs, `${prefix}.durationMs`);
    if (dur <= 0) {
      throw new Error(`durationMs 必须大于 0 / ${prefix}.durationMs must be > 0 (got ${dur})`);
    }
    if (type === 'mash') {
      note.durationMs = Math.max(200, dur);
    } else if (type === 'hold') {
      note.durationMs = Math.max(120, dur);
    } else {
      note.durationMs = dur;
    }
  } else if (type === 'hold') {
    note.durationMs = DEFAULT_HOLD_DURATION_MS;
  } else if (type === 'mash') {
    note.durationMs = DEFAULT_MASH_DURATION_MS;
  }

  if (raw.path !== undefined) {
    if (!Array.isArray(raw.path)) {
      throw new Error(`path 必须为坐标数组 / Expected array at ${prefix}.path`);
    }
    const path: Vec2[] = raw.path.map((pt, ptIndex) => {
      if (!isRecord(pt)) {
        throw new Error(`路径点无效 / Expected {x, y} at ${prefix}.path[${ptIndex}]`);
      }
      return {
        x: clamp(requireFiniteNumber(pt.x, `${prefix}.path[${ptIndex}].x`), COORD_MIN, COORD_MAX),
        y: clamp(requireFiniteNumber(pt.y, `${prefix}.path[${ptIndex}].y`), COORD_MIN, COORD_MAX),
      };
    });
    if (path.length > 0) {
      note.path = path;
    }
  }

  if (raw.targetHits !== undefined) {
    const hits = requireFiniteNumber(raw.targetHits, `${prefix}.targetHits`);
    if (hits < 1) {
      throw new Error(`targetHits 必须 >= 1 / ${prefix}.targetHits must be >= 1 (got ${hits})`);
    }
    note.targetHits = Math.round(hits);
  } else if (type === 'mash') {
    note.targetHits = DEFAULT_MASH_TARGET_HITS;
  }

  if (raw.tone !== undefined) {
    if (typeof raw.tone !== 'number' || !VALID_TONES.has(raw.tone)) {
      throw new Error(`四声方向无效 / ${prefix}.tone must be 1|2|3|4 (got ${String(raw.tone)})`);
    }
    note.tone = raw.tone as ToneDirection;
  } else if (type === 'tone') {
    note.tone = DEFAULT_TONE;
  }

  if (raw.fx !== undefined) {
    if (!Array.isArray(raw.fx)) {
      throw new Error(`fx 必须为数组 / Expected array at ${prefix}.fx`);
    }
    const deduped: FxTag[] = [];
    for (let i = 0; i < raw.fx.length; i += 1) {
      const tag = readFxTag(raw.fx[i], `${prefix}.fx[${i}]`);
      if (!deduped.includes(tag)) {
        deduped.push(tag);
      }
    }
    if (deduped.length > 0) {
      note.fx = deduped;
    }
  }

  if (raw.scale !== undefined) {
    const scale = requireFiniteNumber(raw.scale, `${prefix}.scale`);
    if (scale <= 0) {
      throw new Error(`scale 必须大于 0 / ${prefix}.scale must be > 0 (got ${scale})`);
    }
    note.scale = clamp(scale, 0.4, 3.5);
  }

  if (raw.approachMs !== undefined) {
    const approachMs = requireFiniteNumber(raw.approachMs, `${prefix}.approachMs`);
    if (approachMs <= 0) {
      throw new Error(`approachMs 必须大于 0 / ${prefix}.approachMs must be > 0 (got ${approachMs})`);
    }
    note.approachMs = clamp(approachMs, 250, 4000);
  }

  const lineId = readOptionalString(raw.lineId, `${prefix}.lineId`);
  if (lineId !== undefined) note.lineId = lineId;

  const orientation = readOptionalOrientation(raw.orientation, `${prefix}.orientation`);
  if (orientation !== undefined) note.orientation = orientation;

  if (raw.rotationDeg !== undefined) {
    note.rotationDeg = requireFiniteNumber(raw.rotationDeg, `${prefix}.rotationDeg`);
  }

  if (raw.parts !== undefined) {
    if (!Array.isArray(raw.parts)) {
      throw new Error(`parts 必须为字符串数组 / Expected array at ${prefix}.parts`);
    }
    const parts = raw.parts.map((part, pIdx) =>
      requireNonEmptyString(part, `${prefix}.parts[${pIdx}]`),
    );
    if (parts.length > 0) {
      note.parts = parts;
    }
  }

  if (raw.structure !== undefined) {
    if (typeof raw.structure !== 'string' || !VALID_STRUCTURES.has(raw.structure)) {
      throw new Error(`字形结构无效 / Invalid ${prefix}.structure: ${String(raw.structure)}`);
    }
    note.structure = raw.structure as CharStructure;
  } else if (type === 'fuse' || type === 'split') {
    note.structure = note.parts && note.parts.length >= 3 ? 'tri' : 'lr';
  }

  if (raw.stepMs !== undefined) {
    const stepMs = requireFiniteNumber(raw.stepMs, `${prefix}.stepMs`);
    if (stepMs <= 0) {
      throw new Error(`stepMs 必须大于 0 / ${prefix}.stepMs must be > 0 (got ${stepMs})`);
    }
    note.stepMs = clamp(stepMs, 60, 1200);
  } else if (type === 'split') {
    note.stepMs = DEFAULT_SPLIT_STEP_MS;
  } else if (type === 'gliss') {
    note.stepMs = DEFAULT_GLISS_STEP_MS;
  }

  if (raw.chargeMs !== undefined) {
    const chargeMs = requireFiniteNumber(raw.chargeMs, `${prefix}.chargeMs`);
    if (chargeMs <= 0) {
      throw new Error(`chargeMs 必须大于 0 / ${prefix}.chargeMs must be > 0 (got ${chargeMs})`);
    }
    note.chargeMs = clamp(chargeMs, 80, 2000);
  } else if (type === 'charge') {
    note.chargeMs = DEFAULT_CHARGE_MS;
  }

  if (raw.toneSeq !== undefined) {
    if (!Array.isArray(raw.toneSeq)) {
      throw new Error(`toneSeq 必须为四声数组 / Expected array at ${prefix}.toneSeq`);
    }
    const toneSeq: ToneDirection[] = raw.toneSeq.map((t, tIdx) => {
      if (typeof t !== 'number' || !VALID_TONES.has(t)) {
        throw new Error(
          `滑调四声方向无效 / ${prefix}.toneSeq[${tIdx}] must be 1|2|3|4 (got ${String(t)})`,
        );
      }
      return t as ToneDirection;
    });
    if (toneSeq.length > 0) {
      note.toneSeq = toneSeq;
    }
  }
  if (type === 'gliss' && (!note.toneSeq || note.toneSeq.length === 0)) {
    const first = note.tone ?? 4;
    const second: ToneDirection = first === 4 ? 2 : 4;
    note.toneSeq = [first, second];
  }

  if (raw.polarity !== undefined) {
    if (typeof raw.polarity !== 'string' || !VALID_POLARITIES.has(raw.polarity)) {
      throw new Error(`平仄极性无效 / ${prefix}.polarity must be 'ping' | 'ze' (got ${String(raw.polarity)})`);
    }
    note.polarity = raw.polarity as PingZePolarity;
  } else if (type === 'pingze') {
    note.polarity = note.tone === 3 || note.tone === 4 ? 'ze' : 'ping';
  }

  const corruptText = readOptionalNonEmptyString(raw.corruptText, `${prefix}.corruptText`);
  if (corruptText !== undefined) note.corruptText = corruptText;

  if (raw.branches !== undefined) {
    if (!Array.isArray(raw.branches)) {
      throw new Error(`branches 必须为数组 / Expected array at ${prefix}.branches`);
    }
    const seenBranchIds = new Set<string>();
    const branches: ChoiceBranch[] = raw.branches.map((item, bIdx) => {
      const bPrefix = `${prefix}.branches[${bIdx}]`;
      if (!isRecord(item)) {
        throw new Error(`分歧选项无效 / Expected object at ${bPrefix}`);
      }
      const bId = requireNonEmptyString(item.id, `${bPrefix}.id`);
      if (seenBranchIds.has(bId)) {
        throw new Error(`分歧选项 ID 重复 / Duplicate branch id "${bId}" at ${bPrefix}`);
      }
      seenBranchIds.add(bId);
      const bText = requireNonEmptyString(item.text, `${bPrefix}.text`);
      if (typeof item.side !== 'string' || !VALID_SIDES.has(item.side)) {
        throw new Error(`分歧方向无效 / ${bPrefix}.side must be 'L' | 'R' (got ${String(item.side)})`);
      }
      const branch: ChoiceBranch = { id: bId, text: bText, side: item.side as 'L' | 'R' };
      const label = readOptionalString(item.label, `${bPrefix}.label`);
      if (label !== undefined) branch.label = label;
      if (item.theme !== undefined) branch.theme = readTheme(item.theme, `${bPrefix}.theme`);
      return branch;
    });
    if (branches.length > 0) {
      note.branches = branches;
    }
  }
  if (type === 'choice' && (!note.branches || note.branches.length < 2)) {
    throw new Error(`择字分歧音符至少需要 2 个分支 / ${prefix} (choice) requires at least 2 branches`);
  }

  if (raw.bends !== undefined) {
    if (!Array.isArray(raw.bends)) {
      throw new Error(`bends 必须为数组 / Expected array at ${prefix}.bends`);
    }
    const bends: HoldBend[] = raw.bends.map((item, bIdx) => {
      const bPrefix = `${prefix}.bends[${bIdx}]`;
      if (!isRecord(item)) {
        throw new Error(`折笔点无效 / Expected {progress, tone} at ${bPrefix}`);
      }
      const progress = requireFiniteNumber(item.progress, `${bPrefix}.progress`);
      if (progress <= 0 || progress >= 1) {
        throw new Error(`折笔进度必须在 (0, 1) 内 / ${bPrefix}.progress must be in (0, 1) (got ${progress})`);
      }
      if (typeof item.tone !== 'number' || !VALID_TONES.has(item.tone)) {
        throw new Error(`折笔四声方向无效 / ${bPrefix}.tone must be 1|2|3|4 (got ${String(item.tone)})`);
      }
      return { progress: clamp(progress, 0.02, 0.98), tone: item.tone as ToneDirection };
    });
    if (bends.length > 0) {
      bends.sort((a, b) => a.progress - b.progress);
      note.bends = bends;
    }
  }

  if (raw.releaseTip !== undefined) {
    if (typeof raw.releaseTip !== 'string' || !VALID_RELEASE_TIPS.has(raw.releaseTip)) {
      throw new Error(`releaseTip 无效 / Invalid ${prefix}.releaseTip: ${String(raw.releaseTip)}`);
    }
    note.releaseTip = raw.releaseTip as HoldReleaseTip;
  }

  const allowOverlap = readOptionalBoolean(raw.allowOverlap, `${prefix}.allowOverlap`);
  if (allowOverlap !== undefined) note.allowOverlap = allowOverlap;

  if (raw.mashMode !== undefined) {
    if (typeof raw.mashMode !== 'string' || !VALID_MASH_MODES.has(raw.mashMode)) {
      throw new Error(`mashMode 无效 / Invalid ${prefix}.mashMode: ${String(raw.mashMode)}`);
    }
    note.mashMode = raw.mashMode as MashMode;
  }

  const pinyinInitial = readOptionalNonEmptyString(raw.pinyinInitial, `${prefix}.pinyinInitial`);
  if (pinyinInitial !== undefined) note.pinyinInitial = pinyinInitial.toLowerCase();

  const inner = readOptionalBoolean(raw.inner, `${prefix}.inner`);
  if (inner !== undefined) note.inner = inner;

  const branchId = readOptionalNonEmptyString(raw.branchId, `${prefix}.branchId`);
  if (branchId !== undefined) note.branchId = branchId;

  if (raw.player !== undefined) {
    if (raw.player !== 1 && raw.player !== 2 && raw.player !== 'both') {
      throw new Error(`player 无效 / ${prefix}.player must be 1 | 2 | 'both' (got ${String(raw.player)})`);
    }
    note.player = raw.player as PlayerSlot;
  }

  if (raw.semantic !== undefined) {
    if (typeof raw.semantic !== 'string' || !VALID_SEMANTIC_TAGS.has(raw.semantic)) {
      throw new Error(`semantic 无效 / Invalid ${prefix}.semantic: ${String(raw.semantic)}`);
    }
    note.semantic = raw.semantic as SemanticTag;
  }

  const scrambleOnApproach = readOptionalBoolean(
    raw.scrambleOnApproach,
    `${prefix}.scrambleOnApproach`,
  );
  if (scrambleOnApproach !== undefined) note.scrambleOnApproach = scrambleOnApproach;

  const duel = readOptionalBoolean(raw.duel, `${prefix}.duel`);
  if (duel !== undefined) note.duel = duel;

  const feihuaBonus = readOptionalBoolean(raw.feihuaBonus, `${prefix}.feihuaBonus`);
  if (feihuaBonus !== undefined) note.feihuaBonus = feihuaBonus;

  return note;
}

function validateEvent(raw: unknown, index: number): ChartEvent {
  const prefix = `events[${index}]`;
  if (!isRecord(raw)) {
    throw new Error(`事件必须是对象 / Expected object at ${prefix}`);
  }

  const timeMs = requireFiniteNumber(raw.timeMs, `${prefix}.timeMs`);
  if (timeMs < 0) {
    throw new Error(`事件时间不能为负 / ${prefix}.timeMs must be >= 0 (got ${timeMs})`);
  }

  const branchId = readOptionalNonEmptyString(raw.branchId, `${prefix}.branchId`);

  switch (raw.type) {
    case 'theme': {
      const theme = readTheme(raw.theme, `${prefix}.theme`);
      const ev: Extract<ChartEvent, { type: 'theme' }> = { timeMs, type: 'theme', theme };
      if (raw.transitionMs !== undefined) {
        const transitionMs = requireFiniteNumber(raw.transitionMs, `${prefix}.transitionMs`);
        if (transitionMs < 0) {
          throw new Error(`${prefix}.transitionMs 不能为负 / must be >= 0`);
        }
        ev.transitionMs = transitionMs;
      }
      if (branchId !== undefined) ev.branchId = branchId;
      return ev;
    }
    case 'fx': {
      const fx = readFxTag(raw.fx, `${prefix}.fx`);
      const ev: Extract<ChartEvent, { type: 'fx' }> = { timeMs, type: 'fx', fx };
      if (raw.intensity !== undefined) {
        const intensity = requireFiniteNumber(raw.intensity, `${prefix}.intensity`);
        if (intensity < 0) {
          throw new Error(`${prefix}.intensity 不能为负 / must be >= 0`);
        }
        ev.intensity = intensity;
      }
      if (raw.x !== undefined) {
        ev.x = clamp(requireFiniteNumber(raw.x, `${prefix}.x`), COORD_MIN, COORD_MAX);
      }
      if (raw.y !== undefined) {
        ev.y = clamp(requireFiniteNumber(raw.y, `${prefix}.y`), COORD_MIN, COORD_MAX);
      }
      if (branchId !== undefined) ev.branchId = branchId;
      return ev;
    }
    case 'section': {
      if (typeof raw.label !== 'string') {
        throw new Error(`section.label 必须为字符串 / Expected string at ${prefix}.label`);
      }
      const ev: Extract<ChartEvent, { type: 'section' }> = { timeMs, type: 'section', label: raw.label };
      if (branchId !== undefined) ev.branchId = branchId;
      return ev;
    }
    case 'lyric': {
      const lineId = requireNonEmptyString(raw.lineId, `${prefix}.lineId`);
      if (typeof raw.text !== 'string') {
        throw new Error(`lyric.text 必须为字符串 / Expected string at ${prefix}.text`);
      }
      const endTimeMs = requireFiniteNumber(raw.endTimeMs, `${prefix}.endTimeMs`);
      if (endTimeMs < timeMs) {
        throw new Error(
          `lyric.endTimeMs 不能早于 timeMs / ${prefix}.endTimeMs (${endTimeMs}) < timeMs (${timeMs})`,
        );
      }
      const ev: Extract<ChartEvent, { type: 'lyric' }> = {
        timeMs,
        type: 'lyric',
        lineId,
        text: raw.text,
        endTimeMs,
      };
      const orientation = readOptionalOrientation(raw.orientation, `${prefix}.orientation`);
      if (orientation !== undefined) ev.orientation = orientation;
      if (branchId !== undefined) ev.branchId = branchId;
      return ev;
    }
    case 'camera': {
      const ev: Extract<ChartEvent, { type: 'camera' }> = { timeMs, type: 'camera' };
      if (raw.x !== undefined) {
        ev.x = clamp(requireFiniteNumber(raw.x, `${prefix}.x`), -1, 1);
      }
      if (raw.y !== undefined) {
        ev.y = clamp(requireFiniteNumber(raw.y, `${prefix}.y`), -1, 1);
      }
      if (raw.zoom !== undefined) {
        const zoom = requireFiniteNumber(raw.zoom, `${prefix}.zoom`);
        if (zoom <= 0) {
          throw new Error(`${prefix}.zoom 必须大于 0 / must be > 0 (got ${zoom})`);
        }
        ev.zoom = clamp(zoom, 0.5, 2.5);
      }
      if (raw.rotationDeg !== undefined) {
        ev.rotationDeg = clamp(
          requireFiniteNumber(raw.rotationDeg, `${prefix}.rotationDeg`),
          -180,
          180,
        );
      }
      if (raw.durationMs !== undefined) {
        const durationMs = requireFiniteNumber(raw.durationMs, `${prefix}.durationMs`);
        if (durationMs < 0) {
          throw new Error(`${prefix}.durationMs 不能为负 / must be >= 0`);
        }
        ev.durationMs = durationMs;
      }
      if (branchId !== undefined) ev.branchId = branchId;
      return ev;
    }
    case 'branchEnd':
      return { timeMs, type: 'branchEnd' };
    case 'duel': {
      const durationMs = requireFiniteNumber(raw.durationMs, `${prefix}.durationMs`);
      if (durationMs <= 0) {
        throw new Error(`${prefix}.durationMs 必须大于 0 / must be > 0 (got ${durationMs})`);
      }
      const ev: Extract<ChartEvent, { type: 'duel' }> = { timeMs, type: 'duel', durationMs };
      const label = readOptionalString(raw.label, `${prefix}.label`);
      if (label !== undefined) ev.label = label;
      return ev;
    }
    default:
      throw new Error(`事件类型无效 / Invalid ${prefix}.type: ${String(raw.type)}`);
  }
}

export function isAccentNote(note: ChartNote): boolean {
  return note.accent === true || note.keyHint === 'SPACE';
}

/**
 * Validates and normalizes a raw chart payload into a strict, sorted `ChartData` (version 1).
 */
export function validateChart(raw: unknown): ChartData {
  if (!isRecord(raw)) {
    throw new Error('谱面根节点必须为 JSON 对象 / Chart root must be an object');
  }

  if (raw.version !== 1) {
    throw new Error(`不支持的谱面版本 / Unsupported chart version: ${String(raw.version)} (expected 1)`);
  }

  const meta = validateMeta(raw.meta);

  if (!Array.isArray(raw.notes)) {
    throw new Error('谱面缺少 notes 数组 / Missing or invalid chart.notes array');
  }
  const seenIds = new Set<string>();
  const indexedNotes = raw.notes.map((item, idx) => ({
    note: validateNote(item, idx, seenIds),
    idx,
  }));
  indexedNotes.sort((a, b) => a.note.timeMs - b.note.timeMs || a.idx - b.idx);

  if (!Array.isArray(raw.events)) {
    throw new Error('谱面缺少 events 数组 / Missing or invalid chart.events array');
  }
  const indexedEvents = raw.events.map((item, idx) => ({
    event: validateEvent(item, idx),
    idx,
  }));
  indexedEvents.sort(
    (a, b) =>
      a.event.timeMs - b.event.timeMs ||
      CHART_EVENT_PRIORITY[a.event.type] - CHART_EVENT_PRIORITY[b.event.type] ||
      a.idx - b.idx,
  );

  return {
    version: 1,
    meta,
    notes: indexedNotes.map((entry) => entry.note),
    events: indexedEvents.map((entry) => entry.event),
  };
}
