import scores from '../../music/scores.json';
import { SYNTH_TRACK_SPECS } from './tracks';
import { createDemoChart } from './demoChart';
import { buildPerformance, type Arrangement } from './performance';
import type { ChartData, ChartDifficulty, SynthTrackId, ThemeId } from './types';

export const CHIXIA_BPM = scores.chixia.bpm;
export const CHIXIA_BEAT_MS = 60000 / CHIXIA_BPM;
export const CHIXIA_DURATION_MS = scores.chixia.durationMs;
export const SAIBO_BPM = scores.saibo.bpm;
export const SAIBO_BEAT_MS = 60000 / SAIBO_BPM;
export const SAIBO_DURATION_MS = scores.saibo.durationMs;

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
    ...SYNTH_TRACK_SPECS.moren,
    artist: 'Ink & Beat · 筝与长笛',
    tags: ['合字', '拆字', '择字分歧', '双境切换'],
    description: '筝声起笔，长笛应答。副歌四小节可选「守墨」或「破境」。',
  },
  {
    ...SYNTH_TRACK_SPECS.chixia,
    artist: 'Ink & Beat · 钢琴与弦乐',
    tags: ['戏腔滑调', '平仄', '双人联句', '折笔长按'],
    description: '钢琴三连音托起弦乐与长笛，以滑调、平仄和折笔演绎「留梦 / 惊醒」。',
  },
  {
    ...SYNTH_TRACK_SPECS.saibo,
    artist: 'Ink & Beat · 电子碎拍',
    tags: ['三部拆字', '勘误字', '重叠长按', '星虹疾走'],
    description: '合成器、钟音和切分低音交错，含三部拆字、勘误净化与「覆写 / 归墨」分歧。',
  },
];

const chixia: Arrangement = {
  id: 'synth-chixia-ximeng',
  levels: ['初韵', '雅韵', '宗师'],
  approaches: [1420, 1150, 960],
  branches: [
    { id: 'liumeng', text: '留', side: 'L', label: '表 · 留梦', theme: 'ink' },
    { id: 'jingxing', text: '醒', side: 'R', label: '里 · 惊醒', theme: 'glitch' },
  ],
  // Phrasing in 12/8. The short pickup lifts into the following downbeat.
  verse: [
    ['帘外听雨', 'h.x.', 'h.x.', 'bxx.'],
    ['灯下描眉', 'x.xx', 'q.xx', 'qxxx'],
    ['故人何处', 'h.x.', 'h.xx', 'bxxx'],
    ['一袖春风', 'x.xt', 'x.xp', 'xxxp'],
    ['半面桃花', 'x.xx', 'g.xx', 'gxxf'],
    ['台前明月', 'h.x.', 'h.fx', 'bxxx'],
    ['照谁人家', 'x.x.', 'p.x.', 'gxxx'],
    ['弦上秋声', 'x.x.', 'f.x.', 'sxxx'],
    ['声声如诉', 'h.xx', 'g.xx', 'gxxp'],
    ['唱到当年', 'x.xx', 'g.xx', 'fxxx'],
    ['花落满城', 'h.x.', 'h.m.', 'b.m.'],
  ],
  left: [
    ['留我一梦', '?.x.', '?.x.', '?xxx'],
    ['梦里相逢', 'x.xx', 'g.xp', 'gxxx'],
    ['执手看花', 'h.xx', 'h.xf', 'bxxf'],
    ['花开如旧', 'x.x.', 'xix.', 'sxxx'],
  ],
  right: [
    ['醒在今宵', '?.x.', '?.x.', '?xxx'],
    ['卸下红妆', 'x.xx', 'h.fx', 'gxxx'],
    ['推窗看月', 'h.xx', 'g.xt', 'bxxp'],
    ['月冷如霜', 'x.x.', 'p.x.', 'gxxf'],
  ],
  finale: [
    ['赤霞满天', 'a.xx', 'aixp', 'axxp'],
    ['水袖翻飞', 'h.x.', 'g.xx', 'gxxx'],
    ['一曲还未尽', 'x.xx.', 'h.xx.', 'bxxxx'],
    ['四座皆空', 'h.x.', 'h.x.', 'bxxx'],
    ['台前明月', 'x.xx', 'p.fx', 'pxxp'],
    ['台后春风', 'h.x.', 'g.xt', 'gxxx'],
    ['谁还记得', 'x.xx', 'h.xx', 'bxxx'],
    ['梦',       'a',    'f',    'q'],
  ],
};

const saibo: Arrangement = {
  id: 'synth-saibo-canjuan',
  levels: ['初行', '疾行', '宗师'],
  approaches: [1320, 1040, 880],
  branches: [
    { id: 'fuxie', text: '覆', side: 'L', label: '表 · 覆写', theme: 'glitch' },
    { id: 'guimo', text: '墨', side: 'R', label: '里 · 归墨', theme: 'ink' },
  ],
  verse: [
    ['接通信号灯', 'x.xx.', 'x.xx.', 'xxxxx'],
    ['晶片在发光', 'x.xx.', 'f.x.x', 's..xx'],
    ['听见我吗',   'xxx.',  'h.xx',  'hxxx'],
    ['心跳变成码', 'x.xx.', 'xxx.x', 'cxxxx'],
    ['一闪又一闪', 'x.xx.', 'x.xx.', 'xxxxx'],
    ['谁在重写昨天', 'x.x.x.', 'x.x.xx', 'fxx.ix'],
    ['倒数三秒',   'm.x.',  'm.xx',  'mxxx'],
    ['电流穿过我', 'a.x.x', 'qxx.x', 'qxxxx'],
    ['像一束蓝色光', 'xx..x.', 'txx.x.', 'txx.xx'],
    ['残卷里藏着', 'x.x.x', 'f.t.x', 'fxtix'],
    ['未寄出的信', 'h.x..', 'h.xxf', 'bxxxf'],
  ],
  left: [
    ['覆写旧梦', '?.x.', '?xx.', '?xxc'],
    ['点燃星火', 'h.x.', 'h.cx', 'oh.c'],
    ['从零开始倒数', 'x..x..', 'x.xxx.', 'xxxxxf'],
    ['焱起重生', 'x.x.', 's..x', 's.xx'],
  ],
  right: [
    ['墨落成诗', '?.x.', '?xx.', '?xxf'],
    ['纸上生花', 'h.x.', 'h.xf', 'oh.f'],
    ['沿着笔画回家', 'x..x..', 'xxx.x.', 'xxxixx'],
    ['灯火重明', 'x.x.', 'f.xx', 'sxxx'],
  ],
  finale: [
    ['轰鸣越过海', 'a.x.x', 's..x.', 's..xx'],
    ['信号穿过人潮', 'x.x.x.', 'f.xxx.', 'fxxxxc'],
    ['你听见了吗', 'x.x.x', 'xxx.x', 'xcxxx'],
    ['我在这里等你', 'xx.x..', 'xx.xi.', 'xxxxxx'],
    ['余烬微光',   'h.x.',  'h.xt',  'bxxc'],
    ['照亮那封信', 'x.xx.', 'x.xx.', 'fxixf'],
    ['落款是明天', 'x.xx.', 'c.x.x', 'cxxfx'],
    ['印',         'a',     'a',     'a'],
  ],
};

export function createChixiaChart(difficulty: ChartDifficulty = 'normal'): ChartData {
  return buildPerformance('chixia', chixia, difficulty);
}

export function createSaiboChart(difficulty: ChartDifficulty = 'normal'): ChartData {
  return buildPerformance('saibo', saibo, difficulty);
}

export function createBuiltInChart(id: SynthTrackId, difficulty: ChartDifficulty = 'normal'): ChartData {
  return { moren: createDemoChart, chixia: createChixiaChart, saibo: createSaiboChart }[id](difficulty);
}
