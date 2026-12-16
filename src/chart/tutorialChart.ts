import type { ChartData, ChartEvent, ChartNote, ThemeId, ToneDirection } from './types';
import { validateChart } from './validator';

export const TUTORIAL_BPM = 96;
export const TUTORIAL_BEAT_MS = 60000 / TUTORIAL_BPM; // 625ms
export const TUTORIAL_COUNTIN_BEATS = 4;

export type TutorialAudioVariant = 'ink' | 'finale';

export type TutorialStepKind = 'tap' | 'accent' | 'hold' | 'tone' | 'mash' | 'finale';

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
  readonly toneSequence?: readonly { tone: ToneDirection; text: string; pinyin: string; arrow: string; altKey: string; label: string }[];
  readonly chart: ChartData;
}

function beat(b: number): number {
  return Math.round(b * TUTORIAL_BEAT_MS);
}

function makeStepChart(
  id: string,
  durationBeats: number,
  approachMs: number,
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
      initialTheme: 'ink',
      difficulty: '入门 · Tutorial',
    },
    notes,
    events,
  });
}

function createTutorialSteps(): readonly TutorialStepSpec[] {
  // 01. 落印 (Tap) — 4 gentle taps, 2 beats apart, horizontal line at y = 0.54
  const stepTap = makeStepChart(
    'tutorial-01-tap',
    12,
    1450,
    [
      { id: 't1-1', timeMs: beat(4), type: 'tap', text: '点', x: 0.24, y: 0.54, keyHint: 'F', lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-2', timeMs: beat(6), type: 'tap', text: '墨', x: 0.41, y: 0.54, keyHint: 'J', lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-3', timeMs: beat(8), type: 'tap', text: '落', x: 0.59, y: 0.54, keyHint: 'F', lineId: 'tl1', orientation: 'horizontal' },
      { id: 't1-4', timeMs: beat(10), type: 'tap', text: '印', x: 0.76, y: 0.54, keyHint: 'J', fx: ['burst'], lineId: 'tl1', orientation: 'horizontal' },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(10.8), type: 'lyric', lineId: 'tl1', text: '点墨落印', orientation: 'horizontal' },
    ],
  );

  // 02. 重音 (Accent) — 2 standard taps + 2 bold Space accents
  const stepAccent = makeStepChart(
    'tutorial-02-accent',
    12,
    1450,
    [
      { id: 't2-1', timeMs: beat(4), type: 'tap', text: '起', x: 0.23, y: 0.54, keyHint: 'F', lineId: 'tl2', orientation: 'horizontal' },
      { id: 't2-2', timeMs: beat(6), type: 'tap', text: '势', x: 0.4, y: 0.54, keyHint: 'J', lineId: 'tl2', orientation: 'horizontal' },
      { id: 't2-3', timeMs: beat(8), type: 'tap', text: '斩', x: 0.58, y: 0.54, keyHint: 'SPACE', accent: true, scale: 1.32, fx: ['slash', 'shake'], lineId: 'tl2', orientation: 'horizontal' },
      { id: 't2-4', timeMs: beat(10), type: 'tap', text: '印', x: 0.77, y: 0.54, keyHint: 'SPACE', accent: true, scale: 1.32, fx: ['burst', 'shake'], lineId: 'tl2', orientation: 'horizontal' },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(10.8), type: 'lyric', lineId: 'tl2', text: '起势斩印', orientation: 'horizontal' },
    ],
  );

  // 03. 行草 (Hold) — 2 sweeping 3-beat brush holds
  const stepHold = makeStepChart(
    'tutorial-03-hold',
    14,
    1450,
    [
      {
        id: 't3-1',
        timeMs: beat(4),
        type: 'hold',
        text: '行',
        x: 0.22,
        y: 0.54,
        keyHint: 'F',
        durationMs: beat(3),
        path: [
          { x: 0.34, y: 0.48 },
          { x: 0.46, y: 0.58 },
        ],
        lineId: 'tl3',
        orientation: 'horizontal',
      },
      {
        id: 't3-2',
        timeMs: beat(9),
        type: 'hold',
        text: '云',
        x: 0.65,
        y: 0.46,
        keyHint: 'J',
        durationMs: beat(3),
        path: [
          { x: 0.62, y: 0.58 },
          { x: 0.74, y: 0.68 },
        ],
        fx: ['burst'],
        lineId: 'tl3',
        orientation: 'vertical',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(12.6), type: 'lyric', lineId: 'tl3', text: '行云', orientation: 'horizontal' },
    ],
  );

  // 04. 四声词眼 (Tone) — all 4 Mandarin tones with accurate pinyin & generous 1650ms approach
  const stepTone = makeStepChart(
    'tutorial-04-tone',
    16,
    1650,
    [
      { id: 't4-1', timeMs: beat(4), type: 'tone', text: '风', x: 0.22, y: 0.55, tone: 1, scale: 1.16, lineId: 'tl4', orientation: 'horizontal' }, // fēng
      { id: 't4-2', timeMs: beat(7), type: 'tone', text: '流', x: 0.41, y: 0.55, tone: 2, scale: 1.16, lineId: 'tl4', orientation: 'horizontal' }, // liú
      { id: 't4-3', timeMs: beat(10), type: 'tone', text: '影', x: 0.59, y: 0.55, tone: 3, scale: 1.16, lineId: 'tl4', orientation: 'horizontal' }, // yǐng
      { id: 't4-4', timeMs: beat(13), type: 'tone', text: '落', x: 0.78, y: 0.55, tone: 4, scale: 1.16, fx: ['rain'], lineId: 'tl4', orientation: 'horizontal' }, // luò
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(13.8), type: 'lyric', lineId: 'tl4', text: '风流影落', orientation: 'horizontal' },
    ],
  );

  // 05. 拆字连打 (Mash) — 1 generous 4-beat mash glyph with 6 target hits
  const stepMash = makeStepChart(
    'tutorial-05-mash',
    10,
    1400,
    [
      {
        id: 't5-1',
        timeMs: beat(4),
        type: 'mash',
        text: '破',
        x: 0.5,
        y: 0.56,
        durationMs: beat(4),
        targetHits: 6,
        scale: 1.5,
        fx: ['burst', 'shake'],
        lineId: 'tl5',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(3.4), endTimeMs: beat(8.6), type: 'lyric', lineId: 'tl5', text: '破', orientation: 'horizontal' },
    ],
  );

  // 06. 综合演练 (Finale) — blends all mechanics with an ink -> glitch theme drop at beat 12
  const stepFinale = makeStepChart(
    'tutorial-06-finale',
    26,
    1450,
    [
      { id: 't6-1', timeMs: beat(4), type: 'tap', text: '清', x: 0.22, y: 0.54, keyHint: 'F', lineId: 'tl6-1', orientation: 'horizontal' },
      { id: 't6-2', timeMs: beat(6), type: 'tone', text: '风', x: 0.39, y: 0.54, tone: 1, scale: 1.14, lineId: 'tl6-1', orientation: 'horizontal' },
      {
        id: 't6-3',
        timeMs: beat(8),
        type: 'hold',
        text: '行',
        x: 0.56,
        y: 0.52,
        keyHint: 'J',
        durationMs: beat(2),
        path: [
          { x: 0.68, y: 0.48 },
          { x: 0.78, y: 0.58 },
        ],
        lineId: 'tl6-1',
        orientation: 'horizontal',
      },
      {
        id: 't6-4',
        timeMs: beat(12),
        type: 'tap',
        text: '斩',
        x: 0.5,
        y: 0.54,
        keyHint: 'SPACE',
        accent: true,
        scale: 1.48,
        fx: ['slash', 'shake'],
        lineId: 'tl6-2',
        orientation: 'horizontal',
      },
      { id: 't6-5', timeMs: beat(14), type: 'tap', text: '霓', x: 0.26, y: 0.54, keyHint: 'F', lineId: 'tl6-3', orientation: 'horizontal' },
      { id: 't6-6', timeMs: beat(15), type: 'tap', text: '虹', x: 0.48, y: 0.54, keyHint: 'J', lineId: 'tl6-3', orientation: 'horizontal' },
      { id: 't6-7', timeMs: beat(16), type: 'tone', text: '落', x: 0.7, y: 0.54, tone: 4, scale: 1.14, fx: ['rain'], lineId: 'tl6-3', orientation: 'horizontal' },
      {
        id: 't6-8',
        timeMs: beat(19),
        type: 'mash',
        text: '绽',
        x: 0.5,
        y: 0.56,
        durationMs: beat(4),
        targetHits: 6,
        scale: 1.5,
        approachMs: 1200,
        fx: ['burst', 'shake'],
        lineId: 'tl6-4',
        orientation: 'horizontal',
      },
    ],
    [
      { timeMs: beat(12), type: 'theme', theme: 'glitch', transitionMs: 520 },
      { timeMs: beat(12), type: 'fx', fx: 'burst', intensity: 1.15, x: 0.5, y: 0.54 },
      { timeMs: beat(3.4), endTimeMs: beat(10.6), type: 'lyric', lineId: 'tl6-1', text: '清风行', orientation: 'horizontal' },
      { timeMs: beat(11.4), endTimeMs: beat(13.2), type: 'lyric', lineId: 'tl6-2', text: '斩', orientation: 'horizontal' },
      { timeMs: beat(13.4), endTimeMs: beat(16.8), type: 'lyric', lineId: 'tl6-3', text: '霓虹落', orientation: 'horizontal' },
      { timeMs: beat(18.4), endTimeMs: beat(23.6), type: 'lyric', lineId: 'tl6-4', text: '绽', orientation: 'horizontal' },
    ],
  );

  return [
    {
      id: 'tap',
      index: 0,
      shortLabel: '落印',
      codeLabel: 'TAP',
      title: '落印 · 单键敲击',
      instruction: '当外侧收缩圈与汉字重合的瞬间，按下 F 或 J 完成落印。',
      dockCue: '缩圈贴合汉字时按 F 或 J',
      tip: 'F / J 仅为左右手交替提示，D / F / J / K 任意键皆可命中；无音符时空敲不会判 MISS。',
      goalLabel: '命中 3 / 4',
      kind: 'tap',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 3,
      chart: stepTap,
    },
    {
      id: 'accent',
      index: 1,
      shortLabel: '重音',
      codeLabel: 'ACCENT',
      title: '重音 · 空格爆发',
      instruction: '遇到醒目的方框重音汉字时，用空格键（Space）重重敲下。',
      dockCue: '普通字按 F / J，重音字按 Space',
      tip: '重音音符必须按 Space 才能命中，同时享有 1.25× 得分与斩击/泼墨演出。',
      goalLabel: '命中 2 / 2 个重音',
      kind: 'accent',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 2,
      requireAccentHits: 2,
      chart: stepAccent,
    },
    {
      id: 'hold',
      index: 2,
      shortLabel: '行草',
      codeLabel: 'HOLD',
      title: '行草 · 持续长按',
      instruction: '命中字头后不要松手，沿着墨迹轨迹一直按住直到尾端。',
      dockCue: '命中字头后持续按住至墨迹末端',
      tip: '尾端自带 115ms 宽容度；但若按住进度不足 55% 就提前松手，会改判为 MISS。',
      goalLabel: '完成 2 / 2 条长按',
      kind: 'hold',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 2,
      chart: stepHold,
    },
    {
      id: 'tone',
      index: 3,
      shortLabel: '词眼',
      codeLabel: 'TONE ×2',
      title: '四声词眼 · 方向声调',
      instruction: '根据普通话声调与字旁箭头，按下对应方向键（或 WASD）。',
      dockCue: '按对应声调方向键（×2 连击）',
      tip: '命中触发全屏高光、×2 连击与 ×2 得分；出现一声词眼时，D 键会自动优先判定为一声。',
      goalLabel: '命中 3 / 4 个词眼',
      kind: 'tone',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 3,
      toneSequence: [
        { tone: 1, text: '风', pinyin: 'fēng', arrow: '→', altKey: 'D', label: '一声' },
        { tone: 2, text: '流', pinyin: 'liú', arrow: '↑', altKey: 'W', label: '二声' },
        { tone: 3, text: '影', pinyin: 'yǐng', arrow: '←', altKey: 'A', label: '三声' },
        { tone: 4, text: '落', pinyin: 'luò', arrow: '↓', altKey: 'S', label: '四声' },
      ],
      chart: stepTone,
    },
    {
      id: 'mash',
      index: 4,
      shortLabel: '连打',
      codeLabel: 'MASH',
      title: '拆字连打 · 急速击破',
      instruction: '连打汉字出现期间，快速连续敲击 F / J 直到击碎字印。',
      dockCue: '快速交替连按 F / J 击破汉字',
      tip: '左右手（D/F 与 J/K）交替击打得分更高；达到目标次数即刻以 PERFECT 击破。',
      goalLabel: '击破汉字（6 次）',
      kind: 'mash',
      initialTheme: 'ink',
      audioVariant: 'ink',
      requiredHits: 1,
      chart: stepMash,
    },
    {
      id: 'finale',
      index: 5,
      shortLabel: '演练',
      codeLabel: 'FINALE',
      title: '综合演练 · 双韵流转',
      instruction: '串联刚才学会的全部技巧，并在「斩」字落下时跃入故障霓虹舞台。',
      dockCue: '清(F) 风(→) 行(长按) 斩(Space) 霓虹落(↓) 绽(连打)',
      tip: '随时可按 ESC 暂停并微调音频延迟校准，按 R 可立即重练本节。',
      goalLabel: '命中 5 / 8',
      kind: 'finale',
      initialTheme: 'ink',
      audioVariant: 'finale',
      requiredHits: 5,
      chart: stepFinale,
    },
  ];
}

export const TUTORIAL_STEPS: readonly TutorialStepSpec[] = createTutorialSteps();
