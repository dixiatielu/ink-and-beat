import scores from '../../music/scores.json';
import { buildPerformance, type Arrangement } from './performance';
import type { ChartData, ChartDifficulty } from './types';

export const DEMO_BPM = scores.moren.bpm;
export const DEMO_BEAT_MS = 60000 / DEMO_BPM;
export const DEMO_DURATION_MS = scores.moren.durationMs;

const moren: Arrangement = {
  id: 'demo-moren-jinghong',
  levels: ['初墨', '演武', '宗师'],
  approaches: [1380, 1100, 920],
  branches: [
    { id: 'shou', text: '守', side: 'L', label: '表 · 守墨', theme: 'ink' },
    { id: 'po', text: '破', side: 'R', label: '里 · 破境', theme: 'glitch' },
  ],
  // One cue per melody attack. See performance.ts for the legend.
  //            入门      标准      大师
  verse: [
    ['风从纸上来', 'x.x..', 'x.xx.', 'xxxxx'],
    ['吹开半扇窗', 'xx..x', 'xxx.x', 'txxxx'],
    ['月落西江',   'h.x.',  'h.xx',  'bxxx'],
    ['谁借一支瘦笔', 'x..xx.', 'xxx.x.', 'xxxxxf'],
    ['写尽山河远', 'x.xx.', 'h.xxx', 'hxxfx'],
    ['一横是孤舟', 'xx.x.', 'xxix.', 'xxxtx'],
    ['渡秋水',     'h.x',   'hxq',   'bxq'],
    ['一竖是青锋', 'x.x.x', 'xxx.f', 'xxxif'],
    ['挑起满天星', 'xx..x', 'txx.x', 'txxxf'],
    ['落墨惊飞鸟', 'x.x.x', 'x.xtx', 'xxfxa'],
    ['一刃开天',   'm.x.',  'm.xx',  'mxxx'],
  ],
  left: [
    ['守一盏清灯', '?.x.x', '?.xxf', '?xxxf'],
    ['照夜归的人', 'h.x..', 'hxx.x', 'bxxxx'],
    ['江上风未停', 'xx.x.', 'f.t.x', 'fxtxx'],
    ['心如明镜',   'h.x.',  'h.xf',  'bxxf'],
  ],
  right: [
    ['破万里寒霜', '?.x.x', '?.xxt', '?xxxf'],
    ['踏碎旧星河', 'x.xx.', 's.x.x', 'sxxcx'],
    ['一剑掠长空', 'xx.x.', 'xfix.', 'xfxxx'],
    ['势如惊鸿',   'h.x.',  'h.cx',  'bcxx'],
  ],
  finale: [
    ['墨刃出鞘时', 'a.x.x', 'a.xxx', 'axxxf'],
    ['惊鸿照水飞', 'x.x.x', 'fxx.t', 'fxxtx'],
    ['风起千帆竞渡', 'xx.x..', 'tx.x.x', 'txxxix'],
    ['一字千钧',   'm.x.',  'm.xx',  'mxxx'],
    ['潮退山还在', 'h.x.x', 'h.xxx', 'bxxxx'],
    ['孤舟载月',   'x.xx',  'h.xt',  'sxxx'],
    ['风又从纸上来', 'x.x.x.', 'xxx.x.', 'xxxixx'],
    ['印',         'a',     'a',     'a'],
  ],
};

export function createDemoChart(difficulty: ChartDifficulty = 'normal'): ChartData {
  return buildPerformance('moren', moren, difficulty);
}

export const DEMO_CHART = createDemoChart();
