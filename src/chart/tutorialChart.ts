import { getCorruptGlyph, splitChar } from './chineseDict';
import type { ChartData, ChartEvent, ChartNote, ThemeId, ToneDirection } from './types';
import { validateChart } from './validator';

export const TUTORIAL_BPM = 96;
export const TUTORIAL_BEAT_MS = 60000 / TUTORIAL_BPM; // 625ms
export const TUTORIAL_COUNTIN_BEATS = 4;

export type TutorialAudioVariant = 'ink' | 'glitch' | 'finale';

export type TutorialStepKind =
  | 'tap_accent'
  | 'hold_adv'
  | 'tone_pingze'
  | 'gliss'
  | 'fuse_split'
  | 'charge'
  | 'mash_charge'
  | 'corrupt_rest'
  | 'finale';

export interface TutorialStepSpec {
  readonly id: string;
  readonly index: number;
  readonly shortLabel: string;
  readonly codeLabel: string;
  readonly title: string;
  readonly instruction: string;
  readonly dockCue: string;
  readonly tip: string;
  readonly goalLabel: string;
  readonly kind: TutorialStepKind;
  readonly initialTheme: ThemeId;
  readonly audioVariant: TutorialAudioVariant;
  readonly requiredHits: number;
  readonly requireAccentHits?: number;
  readonly requireBendsHit?: number;
  readonly requirePingzeHits?: number;
  readonly requireFuseHits?: number;
  readonly requireSplitHits?: number;
  readonly requireCorruptHits?: number;
  readonly requireRestPassed?: number;
  readonly enableOverdrive?: boolean;
  readonly initialInkGauge?: number;
  readonly toneSequence?: readonly {
    tone: ToneDirection;
    text: string;
    pinyin: string;
    arrow: string;
    altKey: string;
    label: string;
  }[];
  readonly chart: ChartData;
}

function beat(b: number): number {
  return Math.round(b * TUTORIAL_BEAT_MS);
}

function partsOf(ch: string): { parts: string[]; structure: 'lr' | 'tb' | 'tri' } {
  const sp = splitChar(ch);
  if (!sp) throw new Error(`Missing splitChar entry for "${ch}"`);
  return sp;
}

function makeStepChart(
  id: string,
  durationBeats: number,
  approachMs: number,
  initialTheme: ThemeId,
  notes: ChartNote[],
  events: ChartEvent[],
): ChartData {
  return validateChart({
    version: 1,
    meta: {
      id,
      title: '初墨试笔',
      subtitle: '新手教程 · Tutorial',
      artist: '程序合成 / 96 BPM',
      bpm: TUTORIAL_BPM,
      durationMs: beat(durationBeats),
      approachMs,
      initialTheme,
      difficulty: '入门 · Tutorial',
      difficultyTier: 'easy',
    },
    notes,
    events,
  });
}

function createTutorialSteps(): readonly TutorialStepSpec[] {
  // 01. 落印与重音 (Tap + Accent)
  const stepTapAccent = makeStepChart(
    'tutorial-01-tap-accent',
    15,
    1450,
    'ink',
    [
      { id: 't1-1', timeMs: beat(4), type: 'tap', text: '点', x: 0.2, y: 0.54, keyHint: 'F', lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-2', timeMs: beat(6), type: 'tap', text: '墨', x: 0.35, y: 0.54, keyHint: 'J', lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-3', timeMs: beat(8), type: 'tap', text: '斩', x: 0.5, y: 0.54, keyHint: 'SPACE', accent: true, scale: 1.32, fx: ['slash', 'shake'], lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-4', timeMs: beat(10), type: 'tap', text: '落', x: 0.65, y: 0.54, keyHint: 'F', lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-5', timeMs: beat(12), type: 'tap', text: '印', x: 0.8, y: 0.54, keyHint: 'SPACE', accent: true, scale: 1.32, fx: ['burst', 'shake'], lineId: 'tl1', orientation: 'horizontal' },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(13), type: 'lyric', lineId: 'tl1', text: '点墨斩落印', orientation: 'horizontal' },
    ],
  );

  // 02. 行草、折笔与收笔 (Hold + Bend + Release Tip)
  const stepHoldAdv = makeStepChart(
    'tutorial-02-hold-adv',
    17,
    1450,
    'ink',
    [
      {
        id: 't2-1',
        timeMs: beat(4),
        type: 'hold',
        text: '行',
        x: 0.2,
        y: 0.54,
        keyHint: 'F',
        durationMs: beat(3),
        releaseTip: 'release',
        path: [
          { x: 0.31, y: 0.48 },
          { x: 0.42, y: 0.58 },
        ],
        lineId: 'tl2',
        orientation: 'horizontal',
      },
      {
        id: 't2-2',
        timeMs: beat(9.5),
        type: 'hold',
        text: '云',
        x: 0.56,
        y: 0.48,
        keyHint: 'J',
        durationMs: beat(5),
        bends: [{ progress: 0.5, tone: 2 }], // arrives right on beat 12.0
        releaseTip: 'space',
        path: [
          { x: 0.68, y: 0.42 },
          { x: 0.78, y: 0.62 },
        ],
        fx: ['burst'],
        lineId: 'tl2',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(15.5), type: 'lyric', lineId: 'tl2', text: '行云折笔', orientation: 'horizontal' },
    ],
  );

  // 03. 四声词眼与平仄 (Tone 1-4 + Ping/Ze)
  const stepTonePingze = makeStepChart(
    'tutorial-03-tone-pingze',
    19,
    1650,
    'ink',
    [
      { id: 't3-1', timeMs: beat(4), type: 'tone', text: '风', x: 0.2, y: 0.46, tone: 1, pinyinInitial: 'f', scale: 1.15, lineId: 'tl3-1', orientation: 'horizontal' },
      { id: 't3-2', timeMs: beat(6.5), type: 'tone', text: '流', x: 0.4, y: 0.46, tone: 2, pinyinInitial: 'l', scale: 1.15, lineId: 'tl3-1', orientation: 'horizontal' },
      { id: 't3-3', timeMs: beat(9), type: 'tone', text: '影', x: 0.6, y: 0.46, tone: 3, pinyinInitial: 'y', scale: 1.15, lineId: 'tl3-1', orientation: 'horizontal' },
      { id: 't3-4', timeMs: beat(11.5), type: 'tone', text: '落', x: 0.8, y: 0.46, tone: 4, pinyinInitial: 'l', scale: 1.15, fx: ['rain'], lineId: 'tl3-1', orientation: 'horizontal' },
      { id: 't3-5', timeMs: beat(14), type: 'pingze', text: '青', x: 0.36, y: 0.62, tone: 1, polarity: 'ping', pinyinInitial: 'q', scale: 1.18, lineId: 'tl3-2', orientation: 'horizontal' },
      { id: 't3-6', timeMs: beat(16.5), type: 'pingze', text: '夜', x: 0.64, y: 0.62, tone: 4, polarity: 'ze', pinyinInitial: 'y', scale: 1.18, fx: ['burst'], lineId: 'tl3-2', orientation: 'horizontal' },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(12.6), type: 'lyric', lineId: 'tl3-1', text: '风流影落', orientation: 'horizontal' },
      { timeMs: beat(13.2), endTimeMs: beat(17.6), type: 'lyric', lineId: 'tl3-2', text: '青平夜仄', orientation: 'horizontal' },
    ],
  );

  // 04. 戏腔滑调 (Gliss)
  const stepGliss = makeStepChart(
    'tutorial-04-gliss',
    17,
    1650,
    'ink',
    [
      {
        id: 't4-1',
        timeMs: beat(4),
        type: 'gliss',
        text: '鸣',
        tone: 2,
        toneSeq: [2, 1],
        stepMs: 280,
        pinyinInitial: 'm',
        x: 0.26,
        y: 0.54,
        scale: 1.24,
        fx: ['burst'],
        lineId: 'tl4',
        orientation: 'horizontal',
      },
      {
        id: 't4-2',
        timeMs: beat(8.5),
        type: 'gliss',
        text: '浪',
        tone: 4,
        toneSeq: [4, 2],
        stepMs: 280,
        pinyinInitial: 'l',
        x: 0.5,
        y: 0.54,
        scale: 1.24,
        fx: ['water', 'burst'],
        lineId: 'tl4',
        orientation: 'horizontal',
      },
      {
        id: 't4-3',
        timeMs: beat(13),
        type: 'gliss',
        text: '舞',
        tone: 3,
        toneSeq: [3, 2],
        stepMs: 280,
        pinyinInitial: 'w',
        x: 0.74,
        y: 0.54,
        scale: 1.24,
        fx: ['wind', 'burst'],
        lineId: 'tl4',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(15.2), type: 'lyric', lineId: 'tl4', text: '鸣浪舞滑调', orientation: 'horizontal' },
    ],
  );

  // 05. 合字与拆字 (Fuse lr/tb + Split lr/tb/tri)
  const stepFuseSplit = makeStepChart(
    'tutorial-05-fuse-split',
    19,
    1600,
    'ink',
    [
      {
        id: 't5-1',
        timeMs: beat(4),
        type: 'fuse',
        text: '明',
        ...partsOf('明'),
        x: 0.24,
        y: 0.44,
        scale: 1.24,
        fx: ['burst'],
        lineId: 'tl5-1',
        orientation: 'horizontal',
      },
      {
        id: 't5-2',
        timeMs: beat(7),
        type: 'fuse',
        text: '花',
        ...partsOf('花'),
        x: 0.5,
        y: 0.44,
        scale: 1.24,
        fx: ['burst'],
        lineId: 'tl5-1',
        orientation: 'horizontal',
      },
      {
        id: 't5-3',
        timeMs: beat(10),
        type: 'split',
        text: '破',
        ...partsOf('破'),
        stepMs: 260,
        x: 0.76,
        y: 0.44,
        scale: 1.24,
        fx: ['slash'],
        lineId: 'tl5-2',
        orientation: 'horizontal',
      },
      {
        id: 't5-4',
        timeMs: beat(13),
        type: 'split',
        text: '裂',
        ...partsOf('裂'),
        stepMs: 260,
        x: 0.34,
        y: 0.62,
        scale: 1.24,
        fx: ['slash'],
        lineId: 'tl5-2',
        orientation: 'horizontal',
      },
      {
        id: 't5-5',
        timeMs: beat(16),
        type: 'split',
        text: '晶',
        ...partsOf('晶'),
        stepMs: 260,
        x: 0.66,
        y: 0.62,
        scale: 1.32,
        fx: ['slash', 'burst'],
        lineId: 'tl5-2',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(8.6), type: 'lyric', lineId: 'tl5-1', text: '明花合字', orientation: 'horizontal' },
      { timeMs: beat(9.4), endTimeMs: beat(17.8), type: 'lyric', lineId: 'tl5-2', text: '破裂晶拆字', orientation: 'horizontal' },
    ],
  );

  // 06. 顿笔蓄墨 (Charge — press early & release on beat)
  const stepCharge = makeStepChart(
    'tutorial-06-charge',
    16,
    1650,
    'ink',
    [
      {
        id: 't6-1',
        timeMs: beat(5),
        type: 'charge',
        text: '起',
        x: 0.26,
        y: 0.54,
        keyHint: 'F',
        chargeMs: 500,
        scale: 1.28,
        fx: ['burst'],
        lineId: 'tl6',
        orientation: 'horizontal',
      },
      {
        id: 't6-2',
        timeMs: beat(9),
        type: 'charge',
        text: '墨',
        x: 0.5,
        y: 0.54,
        keyHint: 'J',
        chargeMs: 500,
        scale: 1.28,
        fx: ['burst'],
        lineId: 'tl6',
        orientation: 'horizontal',
      },
      {
        id: 't6-3',
        timeMs: beat(13),
        type: 'charge',
        text: '开',
        x: 0.74,
        y: 0.54,
        keyHint: 'SPACE',
        accent: true,
        chargeMs: 500,
        scale: 1.44,
        fx: ['burst', 'shake', 'inkSplatter'],
        lineId: 'tl6',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(3.6), endTimeMs: beat(14.5), type: 'lyric', lineId: 'tl6', text: '顿笔起墨开', orientation: 'horizontal' },
    ],
  );

  // 07. 急速连打与蓄力连打 (Rapid Mash + ChargeSeq Mash)
  const stepMashCharge = makeStepChart(
    'tutorial-07-mash-charge',
    18,
    1450,
    'ink',
    [
      {
        id: 't7-1',
        timeMs: beat(4),
        type: 'mash',
        text: '破',
        x: 0.32,
        y: 0.54,
        durationMs: beat(4),
        targetHits: 6,
        mashMode: 'rapid',
        scale: 1.48,
        fx: ['burst', 'shake'],
        lineId: 'tl7-1',
        orientation: 'horizontal',
      },
      {
        id: 't7-2',
        timeMs: beat(10.5),
        type: 'mash',
        text: '字里行间',
        x: 0.66,
        y: 0.52,
        durationMs: beat(5.5),
        targetHits: 4,
        mashMode: 'chargeSeq',
        scale: 1.85,
        fx: ['burst', 'shake', 'slash'],
        lineId: 'tl7-2',
        orientation: 'vertical',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(8.6), type: 'lyric', lineId: 'tl7-1', text: '急速连打 · 破', orientation: 'horizontal' },
      { timeMs: beat(9.6), endTimeMs: beat(16.6), type: 'lyric', lineId: 'tl7-2', text: '按住空格 · 字里行间', orientation: 'vertical' },
    ],
  );

  // 08. 勘误净化与留白 (Corrupt + Rest, glitch theme)
  const stepCorruptRest = makeStepChart(
    'tutorial-08-corrupt-rest',
    17,
    1550,
    'glitch',
    [
      { id: 't8-1', timeMs: beat(4), type: 'tap', text: '霓', x: 0.2, y: 0.54, keyHint: 'F', lineId: 'tl8', orientation: 'horizontal' },
      {
        id: 't8-2',
        timeMs: beat(6.5),
        type: 'corrupt',
        text: '鸿',
        corruptText: getCorruptGlyph('鸿'),
        x: 0.36,
        y: 0.54,
        keyHint: 'SPACE',
        scale: 1.28,
        fx: ['glitchBurst'],
        lineId: 'tl8',
        orientation: 'horizontal',
      },
      {
        id: 't8-3',
        timeMs: beat(9.5),
        type: 'rest',
        text: '留',
        x: 0.52,
        y: 0.54,
        scale: 1.26,
        lineId: 'tl8r1',
        orientation: 'horizontal',
      },
      {
        id: 't8-4',
        timeMs: beat(12),
        type: 'corrupt',
        text: '镜',
        corruptText: getCorruptGlyph('镜'),
        x: 0.68,
        y: 0.54,
        keyHint: 'SPACE',
        scale: 1.28,
        fx: ['glitchBurst'],
        lineId: 'tl8',
        orientation: 'horizontal',
      },
      {
        id: 't8-5',
        timeMs: beat(14.5),
        type: 'rest',
        text: '误',
        x: 0.82,
        y: 0.54,
        scale: 1.26,
        lineId: 'tl8r2',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(15.6), type: 'lyric', lineId: 'tl8', text: '勘误净化 · 留白勿按', orientation: 'horizontal' },
    ],
  );

  // 09. 择字分歧、破境与综合演练 (Choice + Overdrive + Finale)
  const stepFinale = makeStepChart(
    'tutorial-09-finale',
    28,
    1500,
    'ink',
    [
      { id: 't9-1', timeMs: beat(4), type: 'tap', text: '清', x: 0.22, y: 0.54, keyHint: 'F', lineId: 'tl9-1', orientation: 'horizontal' },
      { id: 't9-2', timeMs: beat(5.5), type: 'fuse', text: '明', ...partsOf('明'), x: 0.4, y: 0.54, scale: 1.2, fx: ['burst'], lineId: 'tl9-1', orientation: 'horizontal' },
      { id: 't9-3', timeMs: beat(7.5), type: 'tone', text: '风', x: 0.58, y: 0.54, tone: 1, pinyinInitial: 'f', scale: 1.16, lineId: 'tl9-1', orientation: 'horizontal' },
      {
        id: 't9-4',
        timeMs: beat(9.5),
        type: 'charge',
        text: '开',
        x: 0.76,
        y: 0.54,
        keyHint: 'SPACE',
        accent: true,
        chargeMs: 450,
        scale: 1.38,
        fx: ['burst', 'shake'],
        lineId: 'tl9-1',
        orientation: 'horizontal',
      },
      {
        id: 't9-5',
        timeMs: beat(12),
        type: 'choice',
        text: '择',
        x: 0.5,
        y: 0.52,
        scale: 1.6,
        fx: ['slash', 'shake', 'burst'],
        branches: [
          { id: 'tut_shou', text: '守', side: 'L', label: '表 · 守墨', theme: 'ink' },
          { id: 'tut_po', text: '破', side: 'R', label: '里 · 破境', theme: 'glitch' },
        ],
        lineId: 'tl9-2',
        orientation: 'horizontal',
      },

      // Branch A: 守 (ink)
      {
        id: 't9a-1',
        timeMs: beat(14),
        type: 'gliss',
        text: '云',
        tone: 2,
        toneSeq: [2, 1],
        stepMs: 260,
        pinyinInitial: 'y',
        x: 0.3,
        y: 0.52,
        scale: 1.22,
        branchId: 'tut_shou',
        lineId: 'tl9-a',
        orientation: 'horizontal',
      },
      {
        id: 't9a-2',
        timeMs: beat(16),
        type: 'hold',
        text: '行',
        x: 0.54,
        y: 0.52,
        keyHint: 'F',
        durationMs: beat(2),
        releaseTip: 'release',
        path: [
          { x: 0.68, y: 0.48 },
          { x: 0.78, y: 0.56 },
        ],
        branchId: 'tut_shou',
        lineId: 'tl9-a',
        orientation: 'horizontal',
      },

      // Branch B: 破 (glitch)
      {
        id: 't9b-1',
        timeMs: beat(14),
        type: 'split',
        text: '破',
        ...partsOf('破'),
        stepMs: 250,
        x: 0.28,
        y: 0.52,
        scale: 1.24,
        fx: ['slash'],
        branchId: 'tut_po',
        lineId: 'tl9-b',
        orientation: 'horizontal',
      },
      {
        id: 't9b-2',
        timeMs: beat(16),
        type: 'corrupt',
        text: '鸿',
        corruptText: getCorruptGlyph('鸿'),
        x: 0.54,
        y: 0.52,
        keyHint: 'SPACE',
        scale: 1.26,
        fx: ['glitchBurst'],
        branchId: 'tut_po',
        lineId: 'tl9-b',
        orientation: 'horizontal',
      },
      {
        id: 't9b-3',
        timeMs: beat(18),
        type: 'tone',
        text: '落',
        tone: 4,
        pinyinInitial: 'l',
        x: 0.76,
        y: 0.52,
        scale: 1.18,
        fx: ['rain'],
        branchId: 'tut_po',
        lineId: 'tl9-b',
        orientation: 'horizontal',
      },

      // Overdrive hidden 「里句」 revealed when Shift is pressed after gauge reaches 100%
      {
        id: 't9-inner',
        timeMs: beat(19.5),
        type: 'tap',
        text: '韵',
        x: 0.5,
        y: 0.28,
        keyHint: 'F',
        inner: true,
        scale: 1.16,
        fx: ['burst'],
        lineId: 'tl9-i',
        orientation: 'horizontal',
      },

      // Closing ChargeSeq mash
      {
        id: 't9-6',
        timeMs: beat(21),
        type: 'mash',
        text: '初墨试笔',
        x: 0.5,
        y: 0.52,
        durationMs: beat(4.5),
        targetHits: 4,
        mashMode: 'chargeSeq',
        scale: 1.8,
        fx: ['burst', 'shake', 'slash'],
        lineId: 'tl9-3',
        orientation: 'vertical',
      },
    ],
    [
      { timeMs: beat(12), type: 'theme', theme: 'ink', transitionMs: 420, branchId: 'tut_shou' },
      { timeMs: beat(12), type: 'theme', theme: 'glitch', transitionMs: 420, branchId: 'tut_po' },
      { timeMs: beat(12), type: 'fx', fx: 'burst', intensity: 1.1, x: 0.5, y: 0.52 },
      { timeMs: beat(19), type: 'branchEnd' },
      { timeMs: beat(3.4), endTimeMs: beat(10.6), type: 'lyric', lineId: 'tl9-1', text: '清明风开', orientation: 'horizontal' },
      { timeMs: beat(11.4), endTimeMs: beat(13.2), type: 'lyric', lineId: 'tl9-2', text: '守 · 破', orientation: 'horizontal' },
      { timeMs: beat(13.4), endTimeMs: beat(18.6), type: 'lyric', lineId: 'tl9-a', text: '云行守墨', orientation: 'horizontal', branchId: 'tut_shou' },
      { timeMs: beat(13.4), endTimeMs: beat(18.6), type: 'lyric', lineId: 'tl9-b', text: '破鸿落霓', orientation: 'horizontal', branchId: 'tut_po' },
      { timeMs: beat(20.4), endTimeMs: beat(26), type: 'lyric', lineId: 'tl9-3', text: '初墨试笔', orientation: 'vertical' },
    ],
  );

  return [
    {
      id: 'tap_accent',
      index: 0,
      shortLabel: '落印',
      codeLabel: 'TAP / ACCENT',
      title: '落印与重音 · 基础敲击',
      instruction: '外侧缩圈与圆环重合时按 F / J；遇到醒目的方框重音字时改按空格（Space）。',
      dockCue: '普通圆圈按 F / J · 方框重音按 Space',
      tip: 'F / J 仅提示左右手交替，D / F / J / K 皆可命中普通字；重音字必须按 Space 并享 1.25× 得分。',
      goalLabel: '命中 4 / 5（含 2 重音）',
      kind: 'tap_accent',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 4,
      requireAccentHits: 2,
      chart: stepTapAccent,
    },
    {
      id: 'hold_adv',
      index: 1,
      shortLabel: '行草',
      codeLabel: 'HOLD / BEND',
      title: '行草、折笔与收笔 · 进阶长按',
      instruction: '按住 F / J 沿墨迹滑向尾端；途中遇菱形箭头用另一手轻按方向键「折笔」，尾端依提示提笔或敲 Space 收笔。',
      dockCue: '长按不放 · 途中遇 ↑ 按方向键折笔 · 尾端提笔 / 敲 Space',
      tip: '提前松手不足 48% 会判 MISS；折笔与尾端收笔（○ 提笔 / ◆ Space）均为额外连击与加分，未触发不会断长按。',
      goalLabel: '完成 2 条长按 + 1 次折笔',
      kind: 'hold_adv',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 2,
      requireBendsHit: 1,
      chart: stepHoldAdv,
    },
    {
      id: 'tone_pingze',
      index: 2,
      shortLabel: '声律',
      codeLabel: 'TONE / 平仄',
      title: '四声词眼与平仄 · 方向声调',
      instruction: '圆形词眼按对应四声方向键（或 WASD）；圆角方框「平」按 →/↑ 任一，「仄」按 ←/↓ 任一。',
      dockCue: '四声按对应箭头 · 平(→/↑) · 仄(←/↓)（×2 连击）',
      tip: '四声与平仄命中均触发全屏高光、×2 连击与 ×2 得分；可在「改键设置」切换零冲突的「分指」键位。',
      goalLabel: '命中 4 / 6（含 1 平仄）',
      kind: 'tone_pingze',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 4,
      requirePingzeHits: 1,
      toneSequence: [
        { tone: 1, text: '风', pinyin: 'fēng', arrow: '→', altKey: 'D', label: '一声·平' },
        { tone: 2, text: '流', pinyin: 'liú', arrow: '↑', altKey: 'W', label: '二声·平' },
        { tone: 3, text: '影', pinyin: 'yǐng', arrow: '←', altKey: 'A', label: '三声·仄' },
        { tone: 4, text: '落', pinyin: 'luò', arrow: '↓', altKey: 'S', label: '四声·仄' },
      ],
      chart: stepTonePingze,
    },
    {
      id: 'gliss',
      index: 3,
      shortLabel: '滑调',
      codeLabel: 'GLISS',
      title: '戏腔滑调 · 连续方向扫弦',
      instruction: '看到字旁带弯弧箭头序列的「滑调」字时，顺着亮起的顺序依次按下多个方向键。',
      dockCue: '依亮起顺序连按方向键：鸣(↑→) · 浪(↓↑) · 舞(←↑)',
      tip: '第一个方向踩准缩圈，紧接着顺手按下第二个方向即可；触屏支持一笔划出 √ 手势直通「↓↑」。',
      goalLabel: '完成 2 / 3 个滑调',
      kind: 'gliss',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 2,
      chart: stepGliss,
    },
    {
      id: 'fuse_split',
      index: 4,
      shortLabel: '合拆',
      codeLabel: 'FUSE / SPLIT',
      title: '合字与拆字 · 偏旁同按与依次劈开',
      instruction: '「合字」部件聚拢时同时按下双键（左右 F+J，上下 Space+F）；「拆字」带裂纹，按字下提示依次敲击劈开。',
      dockCue: '合字同按：明(F+J) 花(Space+F) · 拆字依次：破(F→J) 裂(F→Space) 晶(F→J→Space)',
      tip: '合字双键同按容差达 120ms；三部叠字拆字（如「晶」）依次敲 F → J → Space 即可一气劈开。',
      goalLabel: '完成 ≥ 3 / 5（含合字与拆字）',
      kind: 'fuse_split',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 3,
      requireFuseHits: 1,
      requireSplitHits: 2,
      chart: stepFuseSplit,
    },
    {
      id: 'charge',
      index: 5,
      shortLabel: '顿笔',
      codeLabel: 'CHARGE',
      title: '顿笔蓄墨 · 提前按住、到点松手',
      instruction: '看到顶部带墨滴与内侧虚线圈的「顿笔」字时，提前按住对应键蓄满墨水，等实心缩圈重合的瞬间松手落印！',
      dockCue: '虚线圈到即按住蓄墨 · 实线圈贴合时松手落印！',
      tip: '这是和普通落印相反的手感：先按住再松手！起(F)、墨(J)、开(Space)，看墨水漫过圆环再放开。',
      goalLabel: '完成 2 / 3 个顿笔',
      kind: 'charge',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 2,
      chart: stepCharge,
    },
    {
      id: 'mash_charge',
      index: 6,
      shortLabel: '连打',
      codeLabel: 'MASH / 蓄力',
      title: '急速连打与蓄力连打 · 高潮爆发',
      instruction: '普通「连打!」交替狂按 F / J；遇到四字高潮「蓄力连打!」时，必须先按住 Space 不放，再连敲 F / J 点亮每个字！',
      dockCue: '破：交替连打 F/J · 字里行间：先按住 Space + 连敲 F/J 4 次再松开',
      tip: '正式曲高潮大字都是「蓄力连打」——如果不先按住 Space，单敲 F/J 不会点亮汉字；点满后松开 Space 触发额外爆发！',
      goalLabel: '击破 2 / 2 个连打',
      kind: 'mash_charge',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 2,
      chart: stepMashCharge,
    },
    {
      id: 'corrupt_rest',
      index: 7,
      shortLabel: '勘误',
      codeLabel: 'CORRUPT / REST',
      title: '勘误净化与留白 · 斩错避空',
      instruction: '红框抖动的错字「勘误」必须按 Space 一刀净化；带虚线红叉的「✕ 留白 · 勿按」切勿按任何键，静待其飘过！',
      dockCue: '红框错字按 Space 净化 · 虚线 ✕ 留白切勿按键！',
      tip: '勘误字净化后显现真字并享额外加分；留白避让成功直接送 PERFECT，误按则会断连。',
      goalLabel: '净化 2 勘误 + 避让 ≥ 1 留白',
      kind: 'corrupt_rest',
      initialTheme: 'glitch',
      audioVariant: 'glitch',
      requiredHits: 4,
      requireCorruptHits: 2,
      requireRestPassed: 1,
      chart: stepCorruptRest,
    },
    {
      id: 'finale',
      index: 8,
      shortLabel: '综合',
      codeLabel: 'CHOICE / OD',
      title: '择字分歧、破境与综合实战',
      instruction: '副歌出现双牌「择字」时按左键(F)守墨或右键(J)破境切换路线；左下角「墨韵」蓄满 100% 时可按 Shift 触发破境，显现隐藏〔里句〕！',
      dockCue: '合/调/顿 → 择字(F守/J破) → 满墨可按 Shift 破境 → 蓄力连打',
      tip: '结业后建议先从主界面「入门」难度开打《墨刃惊鸿》，熟悉后再挑战「标准」与「大师」；也可点选「一指禅」印章简化操作。',
      goalLabel: '命中 ≥ 5 个音符结业',
      kind: 'finale',
      initialTheme: 'ink',
      audioVariant: 'finale',
      requiredHits: 5,
      enableOverdrive: true,
      initialInkGauge: 75,
      chart: stepFinale,
    },
  ];
}

export const TUTORIAL_STEPS: readonly TutorialStepSpec[] = createTutorialSteps();
