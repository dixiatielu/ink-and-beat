import {
  getCharTone,
  getCharToneRelaxed,
  getCorruptGlyph,
  getPinyinInitial,
  getSemanticTag,
  splitChar,
} from './chineseDict';
import { DEMO_BPM, DEMO_DURATION_MS, createDemoChart } from './demoChart';
import type {
  CharStructure,
  ChartData,
  ChartEvent,
  ChartNote,
  SynthTrackId,
  ThemeId,
  ToneDirection,
} from './types';
import { validateChart } from './validator';

export const CHIXIA_BPM = 112;
export const CHIXIA_BEAT_MS = 60000 / CHIXIA_BPM;
/** 24 bars (96 beats = 51429ms) + 1071ms resonance tail (matches `src/audio/extraSynths.ts`). */
export const CHIXIA_DURATION_MS = 52500;

export const SAIBO_BPM = 142;
export const SAIBO_BEAT_MS = 60000 / SAIBO_BPM;
/** 24 bars (96 beats = 40563ms) + 1037ms resonance tail (matches `src/audio/extraSynths.ts`). */
export const SAIBO_DURATION_MS = 41600;

export interface BuiltInSongEntry {
  id: SynthTrackId;
  title: string;
  subtitle: string;
  artist: string;
  bpm: number;
  durationMs: number;
  initialTheme: ThemeId;
  tags: string[];
  description: string;
}

export const BUILT_IN_SONGS: readonly BuiltInSongEntry[] = [
  {
    id: 'moren',
    title: '墨刃惊鸿',
    subtitle: '水墨电音 · 128 BPM',
    artist: '程序合成 / 128 BPM',
    bpm: DEMO_BPM,
    durationMs: DEMO_DURATION_MS,
    initialTheme: 'ink',
    tags: ['合字', '拆字', '择字分歧', '双境切换'],
    description: '招牌水墨与霓虹双境对撞，副歌「守 / 破」四小节择字分歧，涵盖全套核心笔法。',
  },
  {
    id: 'chixia',
    title: '赤霞戏梦',
    subtitle: '戏腔国风 · 112 BPM',
    artist: '程序合成 / 112 BPM',
    bpm: CHIXIA_BPM,
    durationMs: CHIXIA_DURATION_MS,
    initialTheme: 'ink',
    tags: ['戏腔滑调', '平仄', '双人联句', '折笔长按'],
    description: '古筝与二胡戏腔缠绵对唱，专精滑调连扫、折笔长按与「留梦 / 惊醒」双人联句编排。',
  },
  {
    id: 'saibo',
    title: '赛博残卷',
    subtitle: '电墨疾行 · 142 BPM',
    artist: '程序合成 / 142 BPM',
    bpm: SAIBO_BPM,
    durationMs: SAIBO_DURATION_MS,
    initialTheme: 'glitch',
    tags: ['三部拆字', '勘误字', '重叠长按', '高速故障'],
    description: '高速电墨与故障节拍疾行，收录「晶/焱/轰」三部叠字拆解、勘误净化与「覆写 / 归墨」分歧。',
  },
];

function partsOf(ch: string): { parts: string[]; structure: CharStructure } {
  const sp = splitChar(ch);
  if (!sp) throw new Error(`Missing splitChar entry for "${ch}"`);
  return sp;
}

function strictToneOf(ch: string): ToneDirection {
  const t = getCharTone(ch);
  if (t === null) throw new Error(`Expected unambiguous strict tone for "${ch}"`);
  return t;
}

function relaxedToneOf(ch: string): ToneDirection {
  const t = getCharToneRelaxed(ch);
  if (t === null) throw new Error(`Expected verified tone for "${ch}"`);
  return t;
}

function enrich(note: ChartNote): ChartNote {
  if (
    note.pinyinInitial === undefined &&
    (note.type === 'tone' ||
      note.type === 'tap' ||
      note.type === 'pingze' ||
      note.type === 'hold' ||
      note.type === 'gliss')
  ) {
    const ini = getPinyinInitial(note.text);
    if (ini !== null) note.pinyinInitial = ini;
  }
  if (note.semantic === undefined && note.type !== 'rest' && note.type !== 'choice') {
    const sem = getSemanticTag(note.text);
    if (sem !== null) note.semantic = sem;
  }
  return note;
}

function makeBeatHelpers(beatMs: number): { beat: (b: number) => number; dur: (b: number) => number } {
  return {
    beat: (b: number) => Math.round(b * beatMs),
    dur: (b: number) => Math.round(b * beatMs),
  };
}

/**
 * Handcrafted 24-bar Chinese opera / guzheng duet showcase 《赤霞戏梦》 (112 BPM, 52.5s).
 * Features expressive `gliss`, `pingze`, `hold` bends + releaseTip, `fuse`/`charge`,
 * `choice` branch (`留梦` ink vs `惊醒` glitch), sweeping scroll camera, and P1/P2 co-op choreography.
 */
export function createChixiaChart(difficulty: 'normal' | 'master' = 'normal'): ChartData {
  const isMaster = difficulty === 'master';
  const { beat, dur } = makeBeatHelpers(CHIXIA_BEAT_MS);

  const notes: ChartNote[] = [
    // =========================================================================
    // Bars 1–4 (beats 0–16, 0–8571ms) — 序 · 幕启红妆 (ink)
    // =========================================================================
    { id: 'c01', timeMs: beat(4), type: 'tap', text: '红', x: 0.78, y: 0.3, keyHint: 'F', player: 1, lineId: 'cl1', orientation: 'vertical' },
    { id: 'c02', timeMs: beat(5.5), type: 'tap', text: '妆', x: 0.78, y: 0.44, keyHint: 'J', player: 1, lineId: 'cl1', orientation: 'vertical' },
    { id: 'c03', timeMs: beat(6.5), type: 'tap', text: '初', x: 0.78, y: 0.58, keyHint: 'F', player: 1, lineId: 'cl1', orientation: 'vertical' },
    { id: 'c04', timeMs: beat(8), type: 'charge', text: '启', x: 0.62, y: 0.46, chargeMs: isMaster ? 320 : 380, scale: 1.32, fx: ['burst', 'inkSplatter'], player: 'both', lineId: 'cl1', orientation: 'vertical' },

    { id: 'c05', timeMs: beat(10), type: 'tap', text: '玉', x: 0.46, y: 0.3, keyHint: 'J', player: 2, lineId: 'cl2', orientation: 'vertical' },
    isMaster
      ? { id: 'c06', timeMs: beat(11), type: 'fuse', text: '笛', ...partsOf('笛'), x: 0.46, y: 0.44, scale: 1.18, player: 2, lineId: 'cl2', orientation: 'vertical' }
      : { id: 'c06', timeMs: beat(11), type: 'tap', text: '笛', x: 0.46, y: 0.44, keyHint: 'F', player: 2, lineId: 'cl2', orientation: 'vertical' },
    { id: 'c07', timeMs: beat(12), type: 'gliss', text: '鸣', tone: strictToneOf('鸣'), toneSeq: [2, 1], stepMs: isMaster ? 180 : 220, x: 0.46, y: 0.6, scale: 1.24, fx: ['burst'], player: 2, lineId: 'cl2', orientation: 'vertical' },

    {
      id: 'c08',
      timeMs: beat(13.5),
      type: 'hold',
      text: '帘',
      x: 0.28,
      y: 0.38,
      keyHint: 'J',
      durationMs: dur(2), // ends beat 15.5
      path: [
        { x: 0.26, y: 0.54 },
        { x: 0.2, y: 0.68 },
      ],
      bends: [{ progress: 0.55, tone: 2 }],
      releaseTip: 'release',
      player: 1,
      lineId: 'cl3',
      orientation: 'vertical',
    },

    // =========================================================================
    // Bars 5–8 (beats 16–32, 8571–17143ms) — 主歌 · 水袖流云 (ink)
    // =========================================================================
    { id: 'c09', timeMs: beat(16), type: 'tap', text: '水', x: 0.24, y: 0.32, keyHint: 'F', player: 1, lineId: 'cl4', orientation: 'horizontal' },
    { id: 'c10', timeMs: beat(17), type: 'pingze', text: '袖', tone: strictToneOf('袖'), polarity: 'ze', x: 0.4, y: 0.32, scale: 1.16, player: 1, lineId: 'cl4', orientation: 'horizontal' },
    { id: 'c11', timeMs: beat(18), type: 'tap', text: '翻', x: 0.56, y: 0.32, keyHint: 'J', player: 1, lineId: 'cl4', orientation: 'horizontal' },
    { id: 'c12', timeMs: beat(19), type: 'gliss', text: '云', tone: strictToneOf('云'), toneSeq: [2, 4], stepMs: isMaster ? 175 : 210, x: 0.72, y: 0.34, scale: 1.24, fx: ['wind'], player: 1, lineId: 'cl4', orientation: 'horizontal' },

    { id: 'c13', timeMs: beat(21), type: 'tap', text: '眉', x: 0.76, y: 0.56, keyHint: 'F', player: 2, lineId: 'cl5', orientation: 'horizontal' },
    { id: 'c14', timeMs: beat(21.75), type: 'tap', text: '黛', x: 0.6, y: 0.56, keyHint: 'J', player: 2, lineId: 'cl5', orientation: 'horizontal' },
    { id: 'c15', timeMs: beat(22.5), type: 'tap', text: '生', x: 0.44, y: 0.56, keyHint: 'F', player: 2, lineId: 'cl5', orientation: 'horizontal' },
    { id: 'c16', timeMs: beat(23.25), type: 'fuse', text: '烟', ...partsOf('烟'), x: 0.26, y: 0.56, scale: 1.22, fx: ['burst'], player: 'both', lineId: 'cl5', orientation: 'horizontal' },

    { id: 'c17', timeMs: beat(24.5), type: 'pingze', text: '青', tone: strictToneOf('青'), polarity: 'ping', x: 0.28, y: 0.38, scale: 1.15, player: 1, lineId: 'cl6', orientation: 'horizontal' },
    { id: 'c18', timeMs: beat(25.25), type: 'tap', text: '衫', x: 0.44, y: 0.42, keyHint: 'J', player: 1, lineId: 'cl6', orientation: 'horizontal' },
    { id: 'c19', timeMs: beat(26), type: 'tap', text: '执', x: 0.6, y: 0.46, keyHint: 'F', player: 1, lineId: 'cl6', orientation: 'horizontal' },
    {
      id: 'c20',
      timeMs: beat(26.75),
      type: 'hold',
      text: '扇',
      x: 0.74,
      y: 0.5,
      keyHint: 'J',
      durationMs: dur(1.25),
      path: [
        { x: 0.68, y: 0.64 },
        { x: 0.54, y: 0.7 },
      ],
      bends: isMaster ? [{ progress: 0.5, tone: 3 }] : undefined,
      releaseTip: 'release',
      player: 2,
      lineId: 'cl6',
      orientation: 'vertical',
    },

    { id: 'c21', timeMs: beat(28.5), type: 'tap', text: '独', x: 0.66, y: 0.3, keyHint: 'F', player: 2, lineId: 'cl7', orientation: 'horizontal' },
    { id: 'c22', timeMs: beat(29), type: 'tone', text: '照', tone: strictToneOf('照'), x: 0.5, y: 0.34, scale: 1.18, player: 2, lineId: 'cl7', orientation: 'horizontal' },
    { id: 'c23', timeMs: beat(30), type: 'fuse', text: '灯', ...partsOf('灯'), x: 0.34, y: 0.48, scale: 1.28, fx: ['fire', 'burst'], player: 'both', lineId: 'cl7', orientation: 'horizontal' },

    // Overdrive hidden 「里句」
    { id: 'ci01', timeMs: beat(20.25), type: 'tap', text: '谁', x: 0.5, y: 0.22, inner: true, scale: 1.1 },
    { id: 'ci02', timeMs: beat(31.25), type: 'tap', text: '如', x: 0.68, y: 0.64, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 9–12 (beats 32–48, 17143–25714ms) — 过门 · 骤鼓催妆 (ink)
    // =========================================================================
    { id: 'c24', timeMs: beat(32), type: 'tap', text: '骤', x: 0.24, y: 0.34, keyHint: 'F', player: 1, lineId: 'cl8', orientation: 'horizontal' },
    { id: 'c25', timeMs: beat(32.5), type: 'tap', text: '鼓', x: 0.38, y: 0.34, keyHint: 'J', player: 1, lineId: 'cl8', orientation: 'horizontal' },
    { id: 'c26', timeMs: beat(33), type: 'pingze', text: '声', tone: strictToneOf('声'), polarity: 'ping', x: 0.54, y: 0.34, scale: 1.15, player: 1, lineId: 'cl8', orientation: 'horizontal' },
    { id: 'c27', timeMs: beat(34), type: 'tap', text: '急', x: 0.72, y: 0.34, keyHint: 'SPACE', accent: true, scale: 1.25, fx: ['shake'], player: 1, lineId: 'cl8', orientation: 'horizontal' },

    { id: 'c28', timeMs: beat(35), type: 'tap', text: '铜', x: 0.74, y: 0.58, keyHint: 'J', player: 2, lineId: 'cl9', orientation: 'horizontal' },
    { id: 'c29', timeMs: beat(35.5), type: 'tap', text: '锣', x: 0.58, y: 0.58, keyHint: 'F', player: 2, lineId: 'cl9', orientation: 'horizontal' },
    { id: 'c30', timeMs: beat(36), type: 'tap', text: '惊', x: 0.42, y: 0.58, keyHint: 'J', player: 2, lineId: 'cl9', orientation: 'horizontal' },
    { id: 'c31', timeMs: beat(37), type: 'tone', text: '夜', tone: strictToneOf('夜'), x: 0.26, y: 0.58, scale: 1.22, fx: ['burst'], player: 2, lineId: 'cl9', orientation: 'horizontal' },

    { id: 'c32', timeMs: beat(38.25), type: 'tap', text: '残', x: 0.28, y: 0.38, keyHint: 'F', player: 1, lineId: 'cl10', orientation: 'horizontal' },
    { id: 'c33', timeMs: beat(39), type: 'pingze', text: '霞', tone: strictToneOf('霞'), polarity: 'ping', x: 0.44, y: 0.38, scale: 1.18, player: 1, lineId: 'cl10', orientation: 'horizontal' },
    { id: 'c34', timeMs: beat(39.75), type: 'tap', text: '映', x: 0.6, y: 0.44, keyHint: 'J', player: 2, lineId: 'cl10', orientation: 'horizontal' },
    {
      id: 'c35',
      timeMs: beat(40.5),
      type: 'hold',
      text: '水',
      x: 0.74,
      y: 0.52,
      keyHint: 'F',
      durationMs: dur(1.25), // ends 41.75
      path: [
        { x: 0.64, y: 0.64 },
        { x: 0.46, y: 0.68 },
      ],
      bends: [{ progress: 0.52, tone: 4 }],
      releaseTip: 'space',
      player: 2,
      lineId: 'cl10',
      orientation: 'horizontal',
    },

    // Rest in quiet beat 42.5 (402ms after hold end 41.75, 536ms before mash 43.5)
    { id: 'c35r', timeMs: beat(42.5), type: 'rest', text: '静', x: 0.5, y: 0.3, scale: 1.2, lineId: 'cl10r', orientation: 'horizontal' },

    {
      id: 'c36',
      timeMs: beat(43.5),
      type: 'mash',
      text: '入戏',
      x: 0.5,
      y: 0.48,
      durationMs: dur(3), // ends 46.5 (804ms before chorus choice at 48)
      targetHits: isMaster ? 8 : 6,
      mashMode: isMaster ? 'chargeSeq' : 'rapid',
      scale: 1.65,
      fx: ['burst', 'shake'],
      player: 'both',
      lineId: 'cl11',
      orientation: 'vertical',
    },

    // =========================================================================
    // Bars 13–16 (beats 48–64, 25714–34286ms) — 副歌 · 择字分歧
    // 留梦 (ink) vs 惊醒 (glitch), rejoining at beat 64.
    // =========================================================================
    {
      id: 'c37',
      timeMs: beat(48),
      type: 'choice',
      text: '梦',
      x: 0.5,
      y: 0.48,
      scale: 1.65,
      fx: ['burst', 'shake', 'fire'],
      branches: [
        { id: 'liumeng', text: '留', side: 'L', label: '表 · 留梦', theme: 'ink' },
        { id: 'jingxing', text: '醒', side: 'R', label: '里 · 惊醒', theme: 'glitch' },
      ],
      player: 'both',
      lineId: 'cl12',
      orientation: 'horizontal',
    },

    // --- Branch A: 留梦 (ink, soaring opera gliss + fuse) ---
    { id: 'ca38', timeMs: beat(50), type: 'tap', text: '赤', x: 0.24, y: 0.34, keyHint: 'F', player: 1, branchId: 'liumeng', lineId: 'cla13', orientation: 'horizontal' },
    { id: 'ca39', timeMs: beat(50.75), type: 'gliss', text: '霞', tone: strictToneOf('霞'), toneSeq: [2, 4], stepMs: isMaster ? 175 : 210, x: 0.42, y: 0.32, scale: 1.26, fx: ['fire'], player: 1, branchId: 'liumeng', lineId: 'cla13', orientation: 'horizontal' },
    { id: 'ca40', timeMs: beat(52), type: 'tap', text: '满', x: 0.6, y: 0.36, keyHint: 'J', player: 1, branchId: 'liumeng', lineId: 'cla13', orientation: 'horizontal' },
    { id: 'ca41', timeMs: beat(52.75), type: 'tone', text: '天', tone: strictToneOf('天'), x: 0.76, y: 0.4, scale: 1.2, player: 1, branchId: 'liumeng', lineId: 'cla13', orientation: 'horizontal' },

    { id: 'ca42', timeMs: beat(54), type: 'tap', text: '绛', x: 0.74, y: 0.6, keyHint: 'F', player: 2, branchId: 'liumeng', lineId: 'cla14', orientation: 'horizontal' },
    { id: 'ca43', timeMs: beat(54.75), type: 'fuse', text: '纱', ...partsOf('纱'), x: 0.56, y: 0.58, scale: 1.22, player: 'both', branchId: 'liumeng', lineId: 'cla14', orientation: 'horizontal' },
    { id: 'ca44', timeMs: beat(55.75), type: 'tap', text: '翩', x: 0.4, y: 0.56, keyHint: 'J', player: 2, branchId: 'liumeng', lineId: 'cla14', orientation: 'horizontal' },
    { id: 'ca45', timeMs: beat(56.5), type: 'gliss', text: '舞', tone: strictToneOf('舞'), toneSeq: [3, 2], stepMs: isMaster ? 175 : 210, x: 0.24, y: 0.52, scale: 1.26, fx: ['wind', 'burst'], player: 2, branchId: 'liumeng', lineId: 'cla14', orientation: 'horizontal' },

    { id: 'ca46', timeMs: beat(58), type: 'tap', text: '檀', x: 0.26, y: 0.36, keyHint: 'F', player: 1, branchId: 'liumeng', lineId: 'cla15', orientation: 'horizontal' },
    { id: 'ca47', timeMs: beat(58.5), type: 'tap', text: '板', x: 0.4, y: 0.36, keyHint: 'J', player: 1, branchId: 'liumeng', lineId: 'cla15', orientation: 'horizontal' },
    { id: 'ca48', timeMs: beat(59.25), type: 'pingze', text: '轻', tone: strictToneOf('轻'), polarity: 'ping', x: 0.56, y: 0.38, scale: 1.15, player: 1, branchId: 'liumeng', lineId: 'cla15', orientation: 'horizontal' },
    {
      id: 'ca49',
      timeMs: beat(60),
      type: 'hold',
      text: '歌',
      x: 0.72,
      y: 0.44,
      keyHint: 'J',
      durationMs: dur(1.5),
      path: [
        { x: 0.66, y: 0.62 },
        { x: 0.48, y: 0.68 },
      ],
      bends: [{ progress: 0.5, tone: 1 }],
      releaseTip: 'release',
      player: 2,
      branchId: 'liumeng',
      lineId: 'cla15',
      orientation: 'vertical',
    },

    { id: 'ca50', timeMs: beat(62), type: 'tap', text: '同', x: 0.36, y: 0.5, keyHint: 'F', player: 1, branchId: 'liumeng', lineId: 'cla16', orientation: 'horizontal' },
    { id: 'ca51', timeMs: beat(63), type: 'fuse', text: '醉', ...partsOf('醉'), x: 0.5, y: 0.5, scale: 1.38, fx: ['burst', 'shake'], player: 'both', branchId: 'liumeng', lineId: 'cla16', orientation: 'horizontal' },

    // --- Branch B: 惊醒 (glitch, shattered mirror splits + corrupt) ---
    { id: 'cb38', timeMs: beat(50), type: 'tap', text: '赤', x: 0.24, y: 0.34, keyHint: 'F', player: 1, branchId: 'jingxing', scrambleOnApproach: isMaster || undefined, lineId: 'clb13', orientation: 'horizontal' },
    { id: 'cb39', timeMs: beat(50.75), type: 'split', text: '裂', ...partsOf('裂'), stepMs: isMaster ? 160 : 195, x: 0.42, y: 0.34, scale: 1.28, fx: ['slash', 'glitchBurst'], player: 1, branchId: 'jingxing', lineId: 'clb13', orientation: 'horizontal' },
    { id: 'cb40', timeMs: beat(52), type: 'tap', text: '长', x: 0.6, y: 0.36, keyHint: 'J', player: 1, branchId: 'jingxing', lineId: 'clb13', orientation: 'horizontal' },
    { id: 'cb41', timeMs: beat(52.75), type: 'tone', text: '空', tone: relaxedToneOf('空'), x: 0.76, y: 0.4, scale: 1.2, player: 1, branchId: 'jingxing', lineId: 'clb13', orientation: 'horizontal' },

    { id: 'cb42', timeMs: beat(54), type: 'split', text: '碎', ...partsOf('碎'), stepMs: isMaster ? 160 : 195, x: 0.74, y: 0.58, scale: 1.24, fx: ['slash'], player: 2, branchId: 'jingxing', lineId: 'clb14', orientation: 'horizontal' },
    { id: 'cb43', timeMs: beat(55.25), type: 'corrupt', text: '镜', corruptText: getCorruptGlyph('镜'), x: 0.54, y: 0.56, keyHint: 'SPACE', scale: 1.26, fx: ['mirror', 'glitchBurst'], player: 'both', branchId: 'jingxing', lineId: 'clb14', orientation: 'horizontal' },
    { id: 'cb44', timeMs: beat(56.25), type: 'tap', text: '映', x: 0.38, y: 0.56, keyHint: 'F', player: 2, branchId: 'jingxing', lineId: 'clb14', orientation: 'horizontal' },
    { id: 'cb45', timeMs: beat(57), type: 'corrupt', text: '影', corruptText: getCorruptGlyph('影'), x: 0.24, y: 0.52, keyHint: 'SPACE', scale: 1.24, fx: ['mirror'], player: 2, branchId: 'jingxing', lineId: 'clb14', orientation: 'horizontal' },

    { id: 'cb46', timeMs: beat(58), type: 'tap', text: '残', x: 0.26, y: 0.36, keyHint: 'F', player: 1, branchId: 'jingxing', scrambleOnApproach: true, lineId: 'clb15', orientation: 'horizontal' },
    { id: 'cb47', timeMs: beat(58.5), type: 'tap', text: '妆', x: 0.4, y: 0.36, keyHint: 'J', player: 1, branchId: 'jingxing', lineId: 'clb15', orientation: 'horizontal' },
    { id: 'cb48', timeMs: beat(59.25), type: 'tap', text: '电', x: 0.56, y: 0.38, keyHint: 'F', player: 1, branchId: 'jingxing', scrambleOnApproach: true, lineId: 'clb15', orientation: 'horizontal' },
    {
      id: 'cb49',
      timeMs: beat(60),
      type: 'hold',
      text: '闪',
      x: 0.72,
      y: 0.44,
      keyHint: 'J',
      durationMs: dur(1.5),
      path: [
        { x: 0.62, y: 0.6 },
        { x: 0.44, y: 0.66 },
      ],
      bends: [{ progress: 0.5, tone: 4 }],
      releaseTip: 'space',
      player: 2,
      branchId: 'jingxing',
      lineId: 'clb15',
      orientation: 'vertical',
    },

    { id: 'cb50', timeMs: beat(62), type: 'tap', text: '惊', x: 0.36, y: 0.5, keyHint: 'F', player: 1, branchId: 'jingxing', lineId: 'clb16', orientation: 'horizontal' },
    { id: 'cb51', timeMs: beat(63), type: 'tone', text: '醒', tone: strictToneOf('醒'), x: 0.5, y: 0.5, scale: 1.38, fx: ['burst', 'shake'], player: 'both', branchId: 'jingxing', lineId: 'clb16', orientation: 'horizontal' },

    // Overdrive hidden 「里句」 inside chorus
    { id: 'ci03', timeMs: beat(53.4), type: 'tap', text: '莫', x: 0.5, y: 0.24, inner: true, scale: 1.1 },
    { id: 'ci04', timeMs: beat(61.5), type: 'tap', text: '问', x: 0.26, y: 0.68, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 17–20 (beats 64–80, 34286–42857ms) — 高潮 · 绛纱翻浪 (ink)
    // =========================================================================
    { id: 'c52', timeMs: beat(64), type: 'tap', text: '绛', x: 0.24, y: 0.3, keyHint: 'F', scale: 1.24, player: 1, duel: true, lineId: 'cl17', orientation: 'horizontal' },
    { id: 'c53', timeMs: beat(64.5), type: 'tap', text: '纱', x: 0.4, y: 0.34, keyHint: 'J', player: 2, duel: true, lineId: 'cl17', orientation: 'horizontal' },
    { id: 'c54', timeMs: beat(65), type: 'tap', text: '翻', x: 0.56, y: 0.34, keyHint: 'F', player: 1, duel: true, lineId: 'cl17', orientation: 'horizontal' },
    { id: 'c55', timeMs: beat(66), type: 'gliss', text: '浪', tone: strictToneOf('浪'), toneSeq: [4, 2], stepMs: isMaster ? 165 : 200, x: 0.74, y: 0.3, scale: 1.32, fx: ['water', 'burst'], player: 'both', duel: true, lineId: 'cl17', orientation: 'horizontal' },

    { id: 'c56', timeMs: beat(67.25), type: 'pingze', text: '戏', tone: strictToneOf('戏'), polarity: 'ze', x: 0.24, y: 0.58, scale: 1.18, player: 2, duel: true, lineId: 'cl18', orientation: 'horizontal' },
    { id: 'c57', timeMs: beat(68), type: 'pingze', text: '腔', tone: strictToneOf('腔'), polarity: 'ping', x: 0.4, y: 0.58, scale: 1.18, player: 1, duel: true, lineId: 'cl18', orientation: 'horizontal' },
    { id: 'c58', timeMs: beat(68.75), type: 'tap', text: '穿', x: 0.56, y: 0.54, keyHint: 'J', player: 2, duel: true, lineId: 'cl18', orientation: 'horizontal' },
    { id: 'c59', timeMs: beat(69.5), type: 'fuse', text: '霄', ...partsOf('霄'), x: 0.74, y: 0.46, scale: 1.28, fx: ['wind', 'burst'], player: 'both', duel: true, lineId: 'cl18', orientation: 'horizontal' },

    {
      id: 'c60',
      timeMs: beat(72),
      type: 'mash',
      text: '赤霞戏梦',
      x: 0.5,
      y: 0.48,
      durationMs: dur(4), // ends beat 76
      targetHits: isMaster ? 8 : 4,
      mashMode: 'chargeSeq',
      scale: 2.0,
      fx: ['fire', 'burst', 'shake'],
      player: 'both',
      lineId: 'cl19',
      orientation: 'vertical',
    },

    {
      id: 'c61',
      timeMs: beat(78),
      type: 'charge',
      text: '霞',
      x: 0.5,
      y: 0.48,
      chargeMs: isMaster ? 320 : 380,
      accent: true,
      scale: 1.75,
      fx: ['fire', 'burst', 'shake'],
      player: 'both',
      lineId: 'cl20',
      orientation: 'horizontal',
    },

    // =========================================================================
    // Bars 21–24 (beats 80–96, 42857–51429ms) — 尾声 · 残灯散席 (ink)
    // =========================================================================
    { id: 'c62', timeMs: beat(80), type: 'tap', text: '残', x: 0.72, y: 0.3, keyHint: 'F', player: 1, lineId: 'cl21', orientation: 'vertical' },
    { id: 'c63', timeMs: beat(81), type: 'tap', text: '灯', x: 0.72, y: 0.46, keyHint: 'J', player: 1, lineId: 'cl21', orientation: 'vertical' },
    { id: 'c64', timeMs: beat(82), type: 'tap', text: '微', x: 0.72, y: 0.62, keyHint: 'F', player: 1, lineId: 'cl21', orientation: 'vertical' },

    { id: 'c65', timeMs: beat(84), type: 'tap', text: '曲', x: 0.28, y: 0.3, keyHint: 'J', player: 2, lineId: 'cl22', orientation: 'vertical' },
    { id: 'c66', timeMs: beat(85), type: 'tap', text: '终', x: 0.28, y: 0.46, keyHint: 'F', player: 2, lineId: 'cl22', orientation: 'vertical' },
    {
      id: 'c67',
      timeMs: beat(86),
      type: 'hold',
      text: '散',
      x: 0.28,
      y: 0.6,
      keyHint: 'J',
      durationMs: dur(2), // ends beat 88
      path: [
        { x: 0.36, y: 0.68 },
        { x: 0.48, y: 0.7 },
      ],
      bends: [{ progress: 0.55, tone: 4 }],
      releaseTip: 'release',
      player: 2,
      lineId: 'cl22',
      orientation: 'horizontal',
    },

    { id: 'c68', timeMs: beat(89), type: 'tap', text: '留', x: 0.4, y: 0.38, keyHint: 'F', player: 1, lineId: 'cl23', orientation: 'horizontal' },
    isMaster
      ? { id: 'c69', timeMs: beat(90), type: 'gliss', text: '香', tone: strictToneOf('香'), toneSeq: [1, 2], stepMs: 200, x: 0.6, y: 0.38, scale: 1.2, player: 2, lineId: 'cl23', orientation: 'horizontal' }
      : { id: 'c69', timeMs: beat(90), type: 'tap', text: '香', x: 0.6, y: 0.38, keyHint: 'J', player: 2, lineId: 'cl23', orientation: 'horizontal' },

    // Overdrive hidden 「里句」 in coda
    { id: 'ci05', timeMs: beat(83), type: 'tap', text: '归', x: 0.5, y: 0.5, inner: true, scale: 1.1 },
    { id: 'ci06', timeMs: beat(88.5), type: 'tap', text: '期', x: 0.62, y: 0.62, inner: true, scale: 1.1 },

    // Final stamp at beat 92 (49286ms, matching extraSynths.ts)
    {
      id: 'c70',
      timeMs: beat(92),
      type: 'charge',
      text: '梦',
      x: 0.5,
      y: 0.48,
      chargeMs: 380,
      accent: true,
      scale: 1.65,
      fx: ['burst', 'inkSplatter', 'shake'],
      player: 'both',
      lineId: 'cl24',
      orientation: 'vertical',
    },
  ];
  notes.forEach(enrich);

  const events: ChartEvent[] = [
    { timeMs: beat(0), type: 'section', label: '序 · 幕启红妆' },
    { timeMs: beat(0), type: 'camera', x: 0.03, y: 0, zoom: 1.03, durationMs: 1400 },
    { timeMs: beat(16), type: 'section', label: '主歌 · 水袖流云' },
    { timeMs: beat(16), type: 'camera', x: -0.03, y: 0, zoom: 1.01, durationMs: 1200 },
    { timeMs: beat(24), type: 'camera', x: 0.02, y: -0.01, zoom: 1.03, durationMs: 1000 },
    { timeMs: beat(32), type: 'section', label: '过门 · 骤鼓催妆' },
    { timeMs: beat(32), type: 'camera', x: 0, y: 0, zoom: 1.05, durationMs: 700 },
    { timeMs: beat(43.5), type: 'camera', x: 0, y: 0, zoom: 1.09, durationMs: 1200 },

    // Chorus choice branches (beat 48 = 25714ms)
    { timeMs: beat(48), type: 'theme', theme: 'ink', transitionMs: 450, branchId: 'liumeng' },
    { timeMs: beat(48), type: 'section', label: '副歌 · 留梦长歌', branchId: 'liumeng' },
    { timeMs: beat(48), type: 'camera', x: 0.025, y: 0, zoom: 1.06, rotationDeg: 1, durationMs: 600, branchId: 'liumeng' },

    { timeMs: beat(48), type: 'theme', theme: 'glitch', transitionMs: 450, branchId: 'jingxing' },
    { timeMs: beat(48), type: 'section', label: '副歌 · 惊醒碎镜', branchId: 'jingxing' },
    { timeMs: beat(48), type: 'camera', x: -0.025, y: 0, zoom: 1.07, rotationDeg: -1.5, durationMs: 450, branchId: 'jingxing' },
    { timeMs: beat(48), type: 'fx', fx: 'burst', intensity: 1.1, x: 0.5, y: 0.48 },

    // Rejoin at bar 17 peak opera chorus (beat 64 = 34286ms)
    { timeMs: beat(64), type: 'branchEnd' },
    { timeMs: beat(64), type: 'theme', theme: 'ink', transitionMs: 500 },
    { timeMs: beat(64), type: 'section', label: '高潮 · 绛纱翻浪' },
    { timeMs: beat(64), type: 'camera', x: 0, y: 0, zoom: 1.09, rotationDeg: 0, durationMs: 500 },
    { timeMs: beat(64), type: 'duel', durationMs: dur(6.5), label: '争词 · 绛纱' },
    { timeMs: beat(72), type: 'camera', x: 0, y: 0, zoom: 1.11, durationMs: 900 },

    { timeMs: beat(80), type: 'section', label: '尾声 · 残灯散席' },
    { timeMs: beat(80), type: 'camera', x: 0, y: 0.01, zoom: 1.0, rotationDeg: 0, durationMs: 1100 },
    { timeMs: beat(90), type: 'camera', x: 0, y: 0, zoom: 1.0, durationMs: 800 },

    // Lyrics
    { timeMs: beat(3.5), endTimeMs: beat(9.2), type: 'lyric', lineId: 'cl1', text: '红妆初启', orientation: 'vertical' },
    { timeMs: beat(9.5), endTimeMs: beat(13), type: 'lyric', lineId: 'cl2', text: '玉笛鸣', orientation: 'vertical' },
    { timeMs: beat(13.1), endTimeMs: beat(15.8), type: 'lyric', lineId: 'cl3', text: '珠帘轻卷', orientation: 'vertical' },
    { timeMs: beat(15.8), endTimeMs: beat(20.4), type: 'lyric', lineId: 'cl4', text: '水袖翻云', orientation: 'horizontal' },
    { timeMs: beat(20.6), endTimeMs: beat(24.2), type: 'lyric', lineId: 'cl5', text: '眉黛生烟', orientation: 'horizontal' },
    { timeMs: beat(24.3), endTimeMs: beat(28.2), type: 'lyric', lineId: 'cl6', text: '青衫执扇', orientation: 'horizontal' },
    { timeMs: beat(28.3), endTimeMs: beat(31.2), type: 'lyric', lineId: 'cl7', text: '独照孤灯', orientation: 'horizontal' },
    { timeMs: beat(31.7), endTimeMs: beat(34.7), type: 'lyric', lineId: 'cl8', text: '骤鼓声急', orientation: 'horizontal' },
    { timeMs: beat(34.8), endTimeMs: beat(37.9), type: 'lyric', lineId: 'cl9', text: '铜锣惊夜', orientation: 'horizontal' },
    { timeMs: beat(38), endTimeMs: beat(42), type: 'lyric', lineId: 'cl10', text: '残霞映水', orientation: 'horizontal' },
    { timeMs: beat(43), endTimeMs: beat(46.8), type: 'lyric', lineId: 'cl11', text: '入戏', orientation: 'vertical' },
    { timeMs: beat(47.5), endTimeMs: beat(49.5), type: 'lyric', lineId: 'cl12', text: '留梦 · 惊醒', orientation: 'horizontal' },

    { timeMs: beat(49.6), endTimeMs: beat(53.5), type: 'lyric', lineId: 'cla13', text: '赤霞满天', orientation: 'horizontal', branchId: 'liumeng' },
    { timeMs: beat(53.7), endTimeMs: beat(57.5), type: 'lyric', lineId: 'cla14', text: '绛纱翩舞', orientation: 'horizontal', branchId: 'liumeng' },
    { timeMs: beat(57.7), endTimeMs: beat(61.8), type: 'lyric', lineId: 'cla15', text: '檀板轻歌', orientation: 'horizontal', branchId: 'liumeng' },
    { timeMs: beat(61.8), endTimeMs: beat(63.8), type: 'lyric', lineId: 'cla16', text: '与君同醉', orientation: 'horizontal', branchId: 'liumeng' },

    { timeMs: beat(49.6), endTimeMs: beat(53.5), type: 'lyric', lineId: 'clb13', text: '赤裂长空', orientation: 'horizontal', branchId: 'jingxing' },
    { timeMs: beat(53.7), endTimeMs: beat(57.7), type: 'lyric', lineId: 'clb14', text: '碎镜映影', orientation: 'horizontal', branchId: 'jingxing' },
    { timeMs: beat(57.8), endTimeMs: beat(61.8), type: 'lyric', lineId: 'clb15', text: '残妆电闪', orientation: 'horizontal', branchId: 'jingxing' },
    { timeMs: beat(61.8), endTimeMs: beat(63.8), type: 'lyric', lineId: 'clb16', text: '一瞬惊醒', orientation: 'horizontal', branchId: 'jingxing' },

    { timeMs: beat(63.8), endTimeMs: beat(66.9), type: 'lyric', lineId: 'cl17', text: '绛纱翻浪', orientation: 'horizontal' },
    { timeMs: beat(67), endTimeMs: beat(70.8), type: 'lyric', lineId: 'cl18', text: '戏腔穿霄', orientation: 'horizontal' },
    { timeMs: beat(71.5), endTimeMs: beat(76.4), type: 'lyric', lineId: 'cl19', text: '赤霞戏梦', orientation: 'vertical' },
    { timeMs: beat(77.4), endTimeMs: beat(79.5), type: 'lyric', lineId: 'cl20', text: '霞', orientation: 'horizontal' },
    { timeMs: beat(79.7), endTimeMs: beat(83.2), type: 'lyric', lineId: 'cl21', text: '残灯微暗', orientation: 'vertical' },
    { timeMs: beat(83.6), endTimeMs: beat(88.2), type: 'lyric', lineId: 'cl22', text: '曲终人散', orientation: 'vertical' },
    { timeMs: beat(88.6), endTimeMs: beat(91), type: 'lyric', lineId: 'cl23', text: '墨落留香', orientation: 'horizontal' },
    { timeMs: beat(91.4), endTimeMs: beat(95), type: 'lyric', lineId: 'cl24', text: '梦', orientation: 'vertical' },
  ];

  return validateChart({
    version: 1,
    meta: {
      id: isMaster ? 'synth-chixia-ximeng-master' : 'synth-chixia-ximeng',
      title: '赤霞戏梦',
      subtitle: isMaster ? '戏腔国风 · Master' : '戏腔国风 · 112 BPM',
      artist: '程序合成 / 112 BPM',
      bpm: CHIXIA_BPM,
      durationMs: CHIXIA_DURATION_MS,
      approachMs: isMaster ? 960 : 1150,
      initialTheme: 'ink',
      difficulty: isMaster ? '宗师 · Master' : '雅韵 · Normal',
      difficultyTier: difficulty,
      audioSource: 'synth',
      synthTrackId: 'chixia',
    },
    notes,
    events,
  });
}

/**
 * Handcrafted 24-bar fast cyber-ink thrill ride 《赛博残卷》 (142 BPM, 41.6s).
 * Features `tri` 叠字 splits (`晶`, `焱`, `轰`), `corrupt`, `scrambleOnApproach`,
 * `rest` glitch traps, overlapping dual-line `hold`, `chargeSeq` mash, `choice` branch
 * (`覆写` glitch vs `归墨` ink), `inner` Overdrive commentary, and `duel` windows.
 */
export function createSaiboChart(difficulty: 'normal' | 'master' = 'normal'): ChartData {
  const isMaster = difficulty === 'master';
  const { beat, dur } = makeBeatHelpers(SAIBO_BEAT_MS);
  const splitStep = isMaster ? 130 : 155;

  const notes: ChartNote[] = [
    // =========================================================================
    // Bars 1–4 (beats 0–16, 0–6761ms) — 序 · 断码浮光 (glitch)
    // =========================================================================
    { id: 's01', timeMs: beat(4), type: 'tap', text: '断', x: 0.24, y: 0.34, keyHint: 'F', scrambleOnApproach: true, lineId: 'sl1', orientation: 'horizontal' },
    { id: 's02', timeMs: beat(5), type: 'tap', text: '码', x: 0.4, y: 0.34, keyHint: 'J', lineId: 'sl1', orientation: 'horizontal' },
    { id: 's03', timeMs: beat(6), type: 'tap', text: '浮', x: 0.56, y: 0.34, keyHint: 'F', lineId: 'sl1', orientation: 'horizontal' },
    { id: 's04', timeMs: beat(7), type: 'corrupt', text: '光', corruptText: getCorruptGlyph('光'), x: 0.74, y: 0.34, keyHint: 'SPACE', scale: 1.24, fx: ['glitchBurst'], lineId: 'sl1', orientation: 'horizontal' },

    { id: 's05', timeMs: beat(9), type: 'tap', text: '残', x: 0.72, y: 0.58, keyHint: 'J', lineId: 'sl2', orientation: 'horizontal' },
    { id: 's06', timeMs: beat(9.5), type: 'tap', text: '页', x: 0.56, y: 0.58, keyHint: 'F', lineId: 'sl2', orientation: 'horizontal' },
    { id: 's07', timeMs: beat(10.5), type: 'tap', text: '重', x: 0.4, y: 0.58, keyHint: 'J', lineId: 'sl2', orientation: 'horizontal' },
    { id: 's08', timeMs: beat(11), type: 'tap', text: '连', x: 0.26, y: 0.58, keyHint: 'F', lineId: 'sl2', orientation: 'horizontal' },

    { id: 's09', timeMs: beat(12.5), type: 'tap', text: '暗', x: 0.3, y: 0.36, keyHint: 'J', scrambleOnApproach: true, lineId: 'sl3', orientation: 'horizontal' },
    { id: 's10', timeMs: beat(13), type: 'tone', text: '夜', tone: strictToneOf('夜'), x: 0.48, y: 0.42, scale: 1.18, lineId: 'sl3', orientation: 'horizontal' },
    {
      id: 's11',
      timeMs: beat(14),
      type: 'hold',
      text: '醒',
      x: 0.66,
      y: 0.48,
      keyHint: 'F',
      durationMs: dur(1.5),
      path: [
        { x: 0.76, y: 0.58 },
        { x: 0.64, y: 0.7 },
      ],
      bends: isMaster ? [{ progress: 0.5, tone: 3 }] : undefined,
      releaseTip: isMaster ? 'space' : undefined,
      lineId: 'sl3',
      orientation: 'vertical',
    },

    // =========================================================================
    // Bars 5–8 (beats 16–32, 6761–13521ms) — 蓄 · 电墨奔涌 (glitch)
    // =========================================================================
    { id: 's12', timeMs: beat(16), type: 'tap', text: '电', x: 0.22, y: 0.3, keyHint: 'F', scrambleOnApproach: true, lineId: 'sl4', orientation: 'horizontal' },
    { id: 's13', timeMs: beat(16.5), type: 'tap', text: '墨', x: 0.38, y: 0.3, keyHint: 'J', lineId: 'sl4', orientation: 'horizontal' },
    { id: 's14', timeMs: beat(17), type: 'tap', text: '奔', x: 0.54, y: 0.3, keyHint: 'F', lineId: 'sl4', orientation: 'horizontal' },
    { id: 's15', timeMs: beat(18), type: 'split', text: '涌', ...partsOf('涌'), stepMs: splitStep, x: 0.72, y: 0.34, scale: 1.24, fx: ['slash'], lineId: 'sl4', orientation: 'horizontal' },

    { id: 's16', timeMs: beat(20), type: 'tap', text: '脉', x: 0.24, y: 0.6, keyHint: 'J', lineId: 'sl5', orientation: 'horizontal' },
    { id: 's17', timeMs: beat(20.5), type: 'tap', text: '冲', x: 0.4, y: 0.56, keyHint: 'F', lineId: 'sl5', orientation: 'horizontal' },
    { id: 's18', timeMs: beat(21.5), type: 'pingze', text: '如', tone: strictToneOf('如'), polarity: 'ping', x: 0.56, y: 0.52, scale: 1.15, lineId: 'sl5', orientation: 'horizontal' },
    { id: 's19', timeMs: beat(22.5), type: 'split', text: '潮', ...partsOf('潮'), stepMs: splitStep, x: 0.74, y: 0.46, scale: 1.24, fx: ['water', 'slash'], lineId: 'sl5', orientation: 'horizontal' },

    { id: 's20', timeMs: beat(24.5), type: 'tap', text: '锋', x: 0.26, y: 0.34, keyHint: 'F', lineId: 'sl6', orientation: 'horizontal' },
    { id: 's21', timeMs: beat(25), type: 'tap', text: '芒', x: 0.42, y: 0.34, keyHint: 'J', lineId: 'sl6', orientation: 'horizontal' },
    { id: 's22', timeMs: beat(26), type: 'split', text: '破', ...partsOf('破'), stepMs: splitStep, x: 0.6, y: 0.38, scale: 1.26, fx: ['blade', 'slash'], lineId: 'sl6', orientation: 'horizontal' },

    // Rest trap at beat 28.5 (after split finishes ~26.4 -> ~887ms gap before, 1056ms before charge release 31!)
    { id: 's22r', timeMs: beat(28.5), type: 'rest', text: '误', x: 0.5, y: 0.54, scale: 1.25, lineId: 'sl6r', orientation: 'horizontal' },

    { id: 's23', timeMs: beat(31), type: 'charge', text: '爆', x: 0.5, y: 0.46, chargeMs: isMaster ? 280 : 320, accent: true, scale: 1.5, fx: ['shake', 'glitchBurst'], player: 'both', lineId: 'sl7', orientation: 'horizontal' },

    // Overdrive hidden 「里句」
    { id: 'si01', timeMs: beat(19.25), type: 'tap', text: '真', x: 0.5, y: 0.22, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 9–12 (beats 32–48, 13521–20282ms) — 落 · 赛博残卷 (Drop 1, glitch)
    // Features tri splits 晶 (日,日,日) & 焱 (火,火,火) + overlapping dual hold + duel window.
    // =========================================================================
    { id: 's24', timeMs: beat(32), type: 'tap', text: '霓', x: 0.22, y: 0.32, keyHint: 'F', scale: 1.22, duel: true, lineId: 'sl8', orientation: 'horizontal' },
    { id: 's25', timeMs: beat(32.5), type: 'tap', text: '虹', x: 0.38, y: 0.32, keyHint: 'J', duel: true, lineId: 'sl8', orientation: 'horizontal' },
    { id: 's26', timeMs: beat(33.5), type: 'split', text: '晶', ...partsOf('晶'), stepMs: splitStep, x: 0.62, y: 0.34, scale: 1.38, fx: ['slash', 'burst', 'glitchBurst'], duel: true, lineId: 'sl8', orientation: 'horizontal' },
    // 2.5 beats after tri split 晶 (1056ms) -> beat 36
    { id: 's27', timeMs: beat(36), type: 'tap', text: '石', x: 0.24, y: 0.58, keyHint: 'F', duel: true, lineId: 'sl9', orientation: 'horizontal' },
    { id: 's28', timeMs: beat(36.5), type: 'tap', text: '崩', x: 0.4, y: 0.58, keyHint: 'J', duel: true, lineId: 'sl9', orientation: 'horizontal' },
    { id: 's29', timeMs: beat(37.5), type: 'split', text: '焱', ...partsOf('焱'), stepMs: splitStep, x: 0.64, y: 0.56, scale: 1.38, fx: ['fire', 'slash', 'glitchBurst'], duel: true, lineId: 'sl9', orientation: 'horizontal' },

    // Overlapping dual-line hold (beats 40..43 & 41.5..43.5)
    {
      id: 's30',
      timeMs: beat(40),
      type: 'hold',
      text: '焚',
      x: 0.24,
      y: 0.32,
      keyHint: 'F',
      durationMs: dur(3),
      allowOverlap: true,
      path: [
        { x: 0.24, y: 0.52 },
        { x: 0.24, y: 0.7 },
      ],
      bends: isMaster ? [{ progress: 0.5, tone: 2 }] : undefined,
      duel: true,
      lineId: 'sl10',
      orientation: 'vertical',
    },
    {
      id: 's31',
      timeMs: beat(41.5),
      type: 'hold',
      text: '宵',
      x: 0.76,
      y: 0.32,
      keyHint: 'J',
      durationMs: dur(2),
      allowOverlap: true,
      releaseTip: 'release',
      path: [
        { x: 0.76, y: 0.5 },
        { x: 0.76, y: 0.68 },
      ],
      duel: true,
      lineId: 'sl10',
      orientation: 'vertical',
    },

    { id: 's32', timeMs: beat(44.5), type: 'corrupt', text: '城', corruptText: getCorruptGlyph('城'), x: 0.36, y: 0.46, keyHint: 'SPACE', scale: 1.28, fx: ['glitchBurst'], lineId: 'sl11', orientation: 'horizontal' },
    { id: 's33', timeMs: beat(45.5), type: 'tap', text: '雷', x: 0.54, y: 0.46, keyHint: 'F', scrambleOnApproach: true, lineId: 'sl11', orientation: 'horizontal' },
    { id: 's34', timeMs: beat(46.25), type: 'tone', text: '鸣', tone: strictToneOf('鸣'), x: 0.7, y: 0.4, scale: 1.22, fx: ['burst'], lineId: 'sl11', orientation: 'horizontal' },

    // Overdrive hidden 「里句」
    { id: 'si02', timeMs: beat(35.25), type: 'tap', text: '痕', x: 0.38, y: 0.22, inner: true, scale: 1.1 },
    { id: 'si03', timeMs: beat(43.8), type: 'tap', text: '码', x: 0.5, y: 0.68, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 13–16 (beats 48–64, 20282–27042ms) — 隙 · 静默残页 / 聚 · 雷纹重构
    // Choice branch at beat 48: 覆写 (glitch) vs 归墨 (ink).
    // =========================================================================
    {
      id: 's35',
      timeMs: beat(48),
      type: 'choice',
      text: '卷',
      x: 0.5,
      y: 0.48,
      scale: 1.65,
      fx: ['glitchBurst', 'shake'],
      branches: [
        { id: 'fuxie', text: '覆', side: 'L', label: '表 · 覆写', theme: 'glitch' },
        { id: 'guimo', text: '墨', side: 'R', label: '里 · 归墨', theme: 'ink' },
      ],
      player: 'both',
      lineId: 'sl12',
      orientation: 'horizontal',
    },

    // --- Branch A: 覆写 (glitch) ---
    { id: 'sa36', timeMs: beat(50), type: 'tap', text: '覆', x: 0.28, y: 0.36, keyHint: 'F', branchId: 'fuxie', scrambleOnApproach: true, lineId: 'sla13', orientation: 'horizontal' },
    { id: 'sa37', timeMs: beat(51), type: 'tap', text: '写', x: 0.46, y: 0.36, keyHint: 'J', branchId: 'fuxie', lineId: 'sla13', orientation: 'horizontal' },
    { id: 'sa38', timeMs: beat(52), type: 'corrupt', text: '章', corruptText: getCorruptGlyph('章'), x: 0.66, y: 0.36, keyHint: 'SPACE', scale: 1.24, fx: ['glitchBurst'], branchId: 'fuxie', lineId: 'sla13', orientation: 'horizontal' },
    // Atmospheric break rest trap (beat 54 = 845ms after 52, 845ms before 56)
    { id: 'sa38r', timeMs: beat(54), type: 'rest', text: '伪', x: 0.5, y: 0.54, scale: 1.25, branchId: 'fuxie', lineId: 'sla13r', orientation: 'horizontal' },
    // Bar 15–16 rebuild
    { id: 'sa39', timeMs: beat(56), type: 'tap', text: '雷', x: 0.24, y: 0.58, keyHint: 'F', branchId: 'fuxie', lineId: 'sla14', orientation: 'horizontal' },
    { id: 'sa40', timeMs: beat(56.5), type: 'tap', text: '纹', x: 0.4, y: 0.54, keyHint: 'J', branchId: 'fuxie', lineId: 'sla14', orientation: 'horizontal' },
    { id: 'sa41', timeMs: beat(57.5), type: 'split', text: '锋', ...partsOf('锋'), stepMs: splitStep, x: 0.58, y: 0.48, scale: 1.26, fx: ['slash'], branchId: 'fuxie', lineId: 'sla14', orientation: 'horizontal' },
    { id: 'sa42', timeMs: beat(59.5), type: 'tone', text: '星', tone: strictToneOf('星'), x: 0.76, y: 0.38, scale: 1.22, branchId: 'fuxie', lineId: 'sla14', orientation: 'horizontal' },
    { id: 'sa43', timeMs: beat(61), type: 'tap', text: '重', x: 0.34, y: 0.44, keyHint: 'F', scrambleOnApproach: true, branchId: 'fuxie', lineId: 'sla15', orientation: 'horizontal' },
    { id: 'sa44', timeMs: beat(61.5), type: 'tap', text: '构', x: 0.5, y: 0.44, keyHint: 'J', branchId: 'fuxie', lineId: 'sla15', orientation: 'horizontal' },
    { id: 'sa45', timeMs: beat(62.5), type: 'tap', text: '燃', x: 0.66, y: 0.44, keyHint: 'SPACE', accent: true, scale: 1.4, fx: ['fire', 'burst'], branchId: 'fuxie', player: 'both', lineId: 'sla15', orientation: 'horizontal' },

    // --- Branch B: 归墨 (serene ink interlude) ---
    { id: 'sb36', timeMs: beat(50), type: 'fuse', text: '清', ...partsOf('清'), x: 0.72, y: 0.34, scale: 1.22, branchId: 'guimo', lineId: 'slb13', orientation: 'vertical' },
    { id: 'sb37', timeMs: beat(51), type: 'tap', text: '素', x: 0.72, y: 0.5, keyHint: 'J', branchId: 'guimo', lineId: 'slb13', orientation: 'vertical' },
    { id: 'sb38', timeMs: beat(52), type: 'tone', text: '纸', tone: strictToneOf('纸'), x: 0.72, y: 0.64, scale: 1.2, branchId: 'guimo', lineId: 'slb13', orientation: 'vertical' },
    { id: 'sb38r', timeMs: beat(54), type: 'rest', text: '空', x: 0.5, y: 0.48, scale: 1.22, branchId: 'guimo', lineId: 'slb13r', orientation: 'vertical' },
    { id: 'sb39', timeMs: beat(56), type: 'tap', text: '古', x: 0.28, y: 0.34, keyHint: 'F', branchId: 'guimo', lineId: 'slb14', orientation: 'vertical' },
    { id: 'sb40', timeMs: beat(57), type: 'fuse', text: '墨', ...partsOf('墨'), x: 0.28, y: 0.5, scale: 1.24, branchId: 'guimo', lineId: 'slb14', orientation: 'vertical' },
    {
      id: 'sb41',
      timeMs: beat(58.5),
      type: 'hold',
      text: '明',
      x: 0.44,
      y: 0.56,
      keyHint: 'J',
      durationMs: dur(2),
      path: [
        { x: 0.56, y: 0.48 },
        { x: 0.68, y: 0.38 },
      ],
      bends: [{ progress: 0.5, tone: 2 }],
      releaseTip: 'release',
      branchId: 'guimo',
      lineId: 'slb14',
      orientation: 'horizontal',
    },
    { id: 'sb42', timeMs: beat(61.5), type: 'tap', text: '重', x: 0.4, y: 0.46, keyHint: 'F', branchId: 'guimo', lineId: 'slb15', orientation: 'horizontal' },
    { id: 'sb43', timeMs: beat(62.5), type: 'tap', text: '燃', x: 0.56, y: 0.46, keyHint: 'SPACE', accent: true, scale: 1.4, fx: ['fire', 'burst'], branchId: 'guimo', player: 'both', lineId: 'slb15', orientation: 'horizontal' },

    // =========================================================================
    // Bars 17–20 (beats 64–80, 27042–33803ms) — 爆 · 千字崩裂 (Drop 2, glitch)
    // =========================================================================
    { id: 's46', timeMs: beat(64), type: 'split', text: '轰', ...partsOf('轰'), stepMs: splitStep, x: 0.3, y: 0.34, scale: 1.4, fx: ['shake', 'slash', 'glitchBurst'], duel: true, lineId: 'sl16', orientation: 'horizontal' },
    { id: 's47', timeMs: beat(66.25), type: 'tap', text: '千', x: 0.54, y: 0.34, keyHint: 'F', duel: true, scrambleOnApproach: true, lineId: 'sl16', orientation: 'horizontal' },
    { id: 's48', timeMs: beat(66.75), type: 'tap', text: '字', x: 0.68, y: 0.34, keyHint: 'J', duel: true, lineId: 'sl16', orientation: 'horizontal' },

    { id: 's49', timeMs: beat(67.5), type: 'split', text: '裂', ...partsOf('裂'), stepMs: splitStep, x: 0.24, y: 0.6, scale: 1.3, fx: ['blade', 'slash'], duel: true, lineId: 'sl17', orientation: 'horizontal' },
    { id: 's50', timeMs: beat(69), type: 'corrupt', text: '虚', corruptText: getCorruptGlyph('虚'), x: 0.46, y: 0.58, keyHint: 'SPACE', scale: 1.28, fx: ['glitchBurst'], duel: true, lineId: 'sl17', orientation: 'horizontal' },
    isMaster
      ? { id: 's51', timeMs: beat(70), type: 'split', text: '斩', ...partsOf('斩'), stepMs: splitStep, x: 0.68, y: 0.54, scale: 1.3, fx: ['blade', 'slash'], duel: true, lineId: 'sl17', orientation: 'horizontal' }
      : { id: 's51', timeMs: beat(70), type: 'tone', text: '斩', tone: strictToneOf('斩'), x: 0.68, y: 0.54, scale: 1.24, fx: ['blade'], duel: true, lineId: 'sl17', orientation: 'horizontal' },

    {
      id: 's52',
      timeMs: beat(72),
      type: 'mash',
      text: '赛博残卷',
      x: 0.5,
      y: 0.48,
      durationMs: dur(4), // ends beat 76
      targetHits: isMaster ? 8 : 4,
      mashMode: 'chargeSeq',
      scale: 2.0,
      fx: ['glitchBurst', 'shake', 'slash'],
      player: 'both',
      lineId: 'sl18',
      orientation: 'vertical',
    },

    {
      id: 's53',
      timeMs: beat(78),
      type: 'tap',
      text: '绽',
      x: 0.5,
      y: 0.48,
      keyHint: 'SPACE',
      accent: true,
      scale: 1.75,
      fx: ['burst', 'slash', 'shake', 'glitchBurst'],
      player: 'both',
      lineId: 'sl19',
      orientation: 'horizontal',
    },

    // Overdrive hidden 「里句」
    { id: 'si04', timeMs: beat(65.5), type: 'tap', text: '魂', x: 0.74, y: 0.22, inner: true, scale: 1.1 },
    { id: 'si05', timeMs: beat(79.25), type: 'tap', text: '墨', x: 0.24, y: 0.24, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 21–22 (beats 80–88, 33803–37183ms) — 收 · 余烬回响 (glitch)
    // =========================================================================
    { id: 's54', timeMs: beat(80), type: 'tap', text: '余', x: 0.26, y: 0.34, keyHint: 'F', lineId: 'sl20', orientation: 'horizontal' },
    { id: 's55', timeMs: beat(81), type: 'tap', text: '烬', x: 0.42, y: 0.38, keyHint: 'J', lineId: 'sl20', orientation: 'horizontal' },
    { id: 's56', timeMs: beat(82), type: 'tap', text: '微', x: 0.58, y: 0.42, keyHint: 'F', lineId: 'sl20', orientation: 'horizontal' },
    { id: 's57', timeMs: beat(83), type: 'tone', text: '光', tone: strictToneOf('光'), x: 0.74, y: 0.46, scale: 1.18, lineId: 'sl20', orientation: 'horizontal' },

    // Rest trap at beat 85 (845ms after 83, 634ms before hold 86.5)
    { id: 's57r', timeMs: beat(85), type: 'rest', text: '断', x: 0.5, y: 0.3, scale: 1.2, lineId: 'sl20r', orientation: 'horizontal' },

    {
      id: 's58',
      timeMs: beat(86.5),
      type: 'hold',
      text: '寂',
      x: 0.62,
      y: 0.58,
      keyHint: 'J',
      durationMs: dur(1.25),
      path: [
        { x: 0.48, y: 0.66 },
        { x: 0.34, y: 0.68 },
      ],
      bends: isMaster ? [{ progress: 0.55, tone: 4 }] : undefined,
      releaseTip: 'release',
      lineId: 'sl21',
      orientation: 'horizontal',
    },

    // =========================================================================
    // Bars 23–24 (beats 88–96, 37183–40563ms) — 终 · 归档封卷 (ink)
    // =========================================================================
    { id: 's59', timeMs: beat(88.5), type: 'tap', text: '归', x: 0.7, y: 0.36, keyHint: 'F', lineId: 'sl22', orientation: 'vertical' },
    { id: 's60', timeMs: beat(89.5), type: 'tap', text: '档', x: 0.7, y: 0.54, keyHint: 'J', lineId: 'sl22', orientation: 'vertical' },
    { id: 's61', timeMs: beat(90.5), type: 'tap', text: '封', x: 0.3, y: 0.46, keyHint: 'F', lineId: 'sl22', orientation: 'vertical' },

    { id: 'si06', timeMs: beat(91.25), type: 'tap', text: '醒', x: 0.5, y: 0.68, inner: true, scale: 1.1 },

    // Final stamp at beat 92 (38873ms, matching extraSynths.ts)
    {
      id: 's62',
      timeMs: beat(92),
      type: 'tap',
      text: '印',
      x: 0.5,
      y: 0.48,
      keyHint: 'SPACE',
      accent: true,
      scale: 1.65,
      fx: ['burst', 'inkSplatter', 'shake'],
      player: 'both',
      lineId: 'sl23',
      orientation: 'vertical',
    },
  ];
  notes.forEach(enrich);

  const events: ChartEvent[] = [
    { timeMs: beat(0), type: 'section', label: '序 · 断码浮光' },
    { timeMs: beat(0), type: 'camera', x: 0, y: 0, zoom: 1.02, durationMs: 800 },
    { timeMs: beat(16), type: 'section', label: '蓄 · 电墨奔涌' },
    { timeMs: beat(16), type: 'camera', x: -0.02, y: 0, zoom: 1.04, durationMs: 600 },
    { timeMs: beat(31), type: 'camera', x: 0, y: 0, zoom: 1.09, durationMs: 280 },

    // Drop 1 (beat 32 = 13521ms)
    { timeMs: beat(32), type: 'section', label: '落 · 赛博残卷' },
    { timeMs: beat(32), type: 'fx', fx: 'glitchBurst', intensity: 1.2, x: 0.5, y: 0.48 },
    { timeMs: beat(32), type: 'fx', fx: 'shake', intensity: 1.1 },
    { timeMs: beat(32), type: 'camera', x: 0.02, y: 0, zoom: 1.07, rotationDeg: -1.8, durationMs: 360 },
    { timeMs: beat(32), type: 'duel', durationMs: dur(11.5), label: '争词 · 残卷' },
    { timeMs: beat(40), type: 'camera', x: 0, y: 0, zoom: 1.04, rotationDeg: 1.2, durationMs: 500 },

    // Atmospheric break + choice (beat 48 = 20282ms)
    { timeMs: beat(48), type: 'theme', theme: 'glitch', transitionMs: 400, branchId: 'fuxie' },
    { timeMs: beat(48), type: 'section', label: '隙 · 覆写协议', branchId: 'fuxie' },
    { timeMs: beat(48), type: 'camera', x: 0, y: 0, zoom: 0.99, rotationDeg: 0, durationMs: 700, branchId: 'fuxie' },

    { timeMs: beat(48), type: 'theme', theme: 'ink', transitionMs: 450, branchId: 'guimo' },
    { timeMs: beat(48), type: 'section', label: '隙 · 归墨返璞', branchId: 'guimo' },
    { timeMs: beat(48), type: 'camera', x: 0, y: 0, zoom: 1.0, rotationDeg: 0, durationMs: 700, branchId: 'guimo' },

    { timeMs: beat(56), type: 'section', label: '聚 · 雷纹重构' },
    { timeMs: beat(56), type: 'camera', x: 0, y: -0.01, zoom: 1.05, durationMs: 650 },

    // Drop 2 (beat 64 = 27042ms)
    { timeMs: beat(64), type: 'branchEnd' },
    { timeMs: beat(64), type: 'theme', theme: 'glitch', transitionMs: 380 },
    { timeMs: beat(64), type: 'section', label: '爆 · 千字崩裂' },
    { timeMs: beat(64), type: 'fx', fx: 'glitchBurst', intensity: 1.3, x: 0.5, y: 0.48 },
    { timeMs: beat(64), type: 'fx', fx: 'shake', intensity: 1.2 },
    { timeMs: beat(64), type: 'camera', x: 0, y: 0, zoom: 1.09, rotationDeg: 1.6, durationMs: 340 },
    { timeMs: beat(64), type: 'duel', durationMs: dur(7), label: '争词 · 崩裂' },
    { timeMs: beat(72), type: 'camera', x: 0, y: 0, zoom: 1.12, rotationDeg: 0, durationMs: 800 },

    { timeMs: beat(80), type: 'section', label: '收 · 余烬回响' },
    { timeMs: beat(80), type: 'camera', x: 0, y: 0.01, zoom: 1.02, durationMs: 800 },

    { timeMs: beat(88), type: 'theme', theme: 'ink', transitionMs: 600 },
    { timeMs: beat(88), type: 'section', label: '终 · 归档封卷' },
    { timeMs: beat(88), type: 'camera', x: 0, y: 0, zoom: 1.0, rotationDeg: 0, durationMs: 700 },

    // Lyrics
    { timeMs: beat(3.5), endTimeMs: beat(8.2), type: 'lyric', lineId: 'sl1', text: '断码浮光', orientation: 'horizontal' },
    { timeMs: beat(8.6), endTimeMs: beat(12), type: 'lyric', lineId: 'sl2', text: '残页重连', orientation: 'horizontal' },
    { timeMs: beat(12.2), endTimeMs: beat(15.6), type: 'lyric', lineId: 'sl3', text: '暗夜觉醒', orientation: 'horizontal' },
    { timeMs: beat(15.7), endTimeMs: beat(19.5), type: 'lyric', lineId: 'sl4', text: '电墨奔涌', orientation: 'horizontal' },
    { timeMs: beat(19.7), endTimeMs: beat(24), type: 'lyric', lineId: 'sl5', text: '脉冲如潮', orientation: 'horizontal' },
    { timeMs: beat(24.2), endTimeMs: beat(27.5), type: 'lyric', lineId: 'sl6', text: '锋芒破', orientation: 'horizontal' },
    { timeMs: beat(30.4), endTimeMs: beat(31.8), type: 'lyric', lineId: 'sl7', text: '爆', orientation: 'horizontal' },
    { timeMs: beat(31.8), endTimeMs: beat(35.6), type: 'lyric', lineId: 'sl8', text: '霓虹晶裂', orientation: 'horizontal' },
    { timeMs: beat(35.8), endTimeMs: beat(39.6), type: 'lyric', lineId: 'sl9', text: '石崩焱起', orientation: 'horizontal' },
    { timeMs: beat(39.8), endTimeMs: beat(43.8), type: 'lyric', lineId: 'sl10', text: '焚宵', orientation: 'vertical' },
    { timeMs: beat(44), endTimeMs: beat(47.4), type: 'lyric', lineId: 'sl11', text: '城雷鸣', orientation: 'horizontal' },
    { timeMs: beat(47.5), endTimeMs: beat(49.5), type: 'lyric', lineId: 'sl12', text: '覆写 · 归墨', orientation: 'horizontal' },

    { timeMs: beat(49.6), endTimeMs: beat(53.2), type: 'lyric', lineId: 'sla13', text: '覆写旧章', orientation: 'horizontal', branchId: 'fuxie' },
    { timeMs: beat(55.7), endTimeMs: beat(60.5), type: 'lyric', lineId: 'sla14', text: '雷纹锋星', orientation: 'horizontal', branchId: 'fuxie' },
    { timeMs: beat(60.7), endTimeMs: beat(63.6), type: 'lyric', lineId: 'sla15', text: '重构燃', orientation: 'horizontal', branchId: 'fuxie' },

    { timeMs: beat(49.6), endTimeMs: beat(53.2), type: 'lyric', lineId: 'slb13', text: '清素纸', orientation: 'vertical', branchId: 'guimo' },
    { timeMs: beat(55.7), endTimeMs: beat(60.8), type: 'lyric', lineId: 'slb14', text: '古墨明', orientation: 'vertical', branchId: 'guimo' },
    { timeMs: beat(61), endTimeMs: beat(63.6), type: 'lyric', lineId: 'slb15', text: '重燃', orientation: 'horizontal', branchId: 'guimo' },

    { timeMs: beat(63.8), endTimeMs: beat(67.2), type: 'lyric', lineId: 'sl16', text: '轰鸣千字', orientation: 'horizontal' },
    { timeMs: beat(67.3), endTimeMs: beat(71.4), type: 'lyric', lineId: 'sl17', text: '裂虚斩', orientation: 'horizontal' },
    { timeMs: beat(71.5), endTimeMs: beat(76.4), type: 'lyric', lineId: 'sl18', text: '赛博残卷', orientation: 'vertical' },
    { timeMs: beat(77.4), endTimeMs: beat(79.4), type: 'lyric', lineId: 'sl19', text: '绽', orientation: 'horizontal' },
    { timeMs: beat(79.6), endTimeMs: beat(84), type: 'lyric', lineId: 'sl20', text: '余烬微光', orientation: 'horizontal' },
    { timeMs: beat(86), endTimeMs: beat(88), type: 'lyric', lineId: 'sl21', text: '残卷归寂', orientation: 'horizontal' },
    { timeMs: beat(88.2), endTimeMs: beat(91.4), type: 'lyric', lineId: 'sl22', text: '归档封卷', orientation: 'vertical' },
    { timeMs: beat(91.5), endTimeMs: beat(95), type: 'lyric', lineId: 'sl23', text: '印', orientation: 'vertical' },
  ];

  return validateChart({
    version: 1,
    meta: {
      id: isMaster ? 'synth-saibo-canjuan-master' : 'synth-saibo-canjuan',
      title: '赛博残卷',
      subtitle: isMaster ? '电墨疾行 · Master' : '电墨疾行 · 142 BPM',
      artist: '程序合成 / 142 BPM',
      bpm: SAIBO_BPM,
      durationMs: SAIBO_DURATION_MS,
      approachMs: isMaster ? 880 : 1040,
      initialTheme: 'glitch',
      difficulty: isMaster ? '宗师 · Master' : '疾行 · Normal',
      difficultyTier: difficulty,
      audioSource: 'synth',
      synthTrackId: 'saibo',
    },
    notes,
    events,
  });
}

/** Creates any of the three built-in showcase charts by track ID and difficulty. */
export function createBuiltInChart(
  songId: SynthTrackId,
  difficulty: 'normal' | 'master' = 'normal',
): ChartData {
  switch (songId) {
    case 'moren':
      return createDemoChart(difficulty);
    case 'chixia':
      return createChixiaChart(difficulty);
    case 'saibo':
      return createSaiboChart(difficulty);
  }
}
