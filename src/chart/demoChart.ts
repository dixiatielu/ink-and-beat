import { getCorruptGlyph, getPinyinInitial, getSemanticTag, splitChar } from './chineseDict';
import type { ChartData, ChartEvent, ChartNote } from './types';
import { validateChart } from './validator';

export const DEMO_BPM = 128;
export const DEMO_BEAT_MS = 60000 / DEMO_BPM;
/** 24 bars (96 beats = 45000ms) + 1000ms resonance tail. */
export const DEMO_DURATION_MS = 46000;

function beat(b: number): number {
  return Math.round(b * DEMO_BEAT_MS);
}

function dur(beats: number): number {
  return Math.round(beats * DEMO_BEAT_MS);
}

function partsOf(ch: string): { parts: string[]; structure: 'lr' | 'tb' | 'tri' } {
  const sp = splitChar(ch);
  if (!sp) throw new Error(`Missing splitChar entry for "${ch}"`);
  return sp;
}

function enrich(note: ChartNote): ChartNote {
  if (
    note.pinyinInitial === undefined &&
    (note.type === 'tone' || note.type === 'tap' || note.type === 'pingze' || note.type === 'hold')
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

/**
 * Creates the hand-crafted 24-bar showcase chart 《墨刃惊鸿》 (128 BPM, 46s),
 * choreographed to match the procedural Web Audio demo arrangement.
 * Supports `'normal'` (readable, weaves in all core mechanics + chorus branch)
 * and `'master'` (denser hold bends, overlapping holds, extra splits/gliss/duel markers).
 */
export function createDemoChart(difficulty: 'normal' | 'master' = 'normal'): ChartData {
  const isMaster = difficulty === 'master';

  const notes: ChartNote[] = [
    // =========================================================================
    // Bars 1–4 (beats 0–16, 0–7500ms) — 序 · 墨卷初开 (ink)
    // Right-to-left traditional vertical calligraphy; first note at beat 4.
    // =========================================================================
    { id: 'd01', timeMs: beat(4), type: 'tap', text: '提', x: 0.78, y: 0.34, keyHint: 'F', lineId: 'l1', orientation: 'vertical' },
    { id: 'd02', timeMs: beat(6), type: 'tap', text: '笔', x: 0.78, y: 0.52, keyHint: 'J', lineId: 'l1', orientation: 'vertical' },

    { id: 'd03', timeMs: beat(8), type: 'tap', text: '落', x: 0.62, y: 0.38, keyHint: 'F', lineId: 'l2', orientation: 'vertical' },
    { id: 'd04', timeMs: beat(9), type: 'tap', text: '纸', x: 0.62, y: 0.56, keyHint: 'J', lineId: 'l2', orientation: 'vertical' },

    { id: 'd05', timeMs: beat(10), type: 'tap', text: '墨', x: 0.46, y: 0.34, keyHint: 'F', lineId: 'l3', orientation: 'vertical' },
    { id: 'd06', timeMs: beat(11), type: 'tap', text: '起', x: 0.46, y: 0.52, keyHint: 'J', lineId: 'l3', orientation: 'vertical' },

    { id: 'd07', timeMs: beat(12), type: 'tap', text: '微', x: 0.3, y: 0.36, keyHint: 'F', lineId: 'l4', orientation: 'vertical' },
    {
      id: 'd08',
      timeMs: beat(13),
      type: 'hold',
      text: '澜',
      x: 0.3,
      y: 0.52,
      keyHint: 'J',
      durationMs: dur(2), // ends beat 15 (7031ms)
      path: [
        { x: 0.28, y: 0.62 },
        { x: 0.22, y: 0.72 },
      ],
      bends: isMaster ? [{ progress: 0.55, tone: 4 }] : undefined,
      releaseTip: isMaster ? 'release' : undefined,
      semantic: 'water',
      lineId: 'l4',
      orientation: 'vertical',
    },

    // =========================================================================
    // Bars 5–8 (beats 16–32, 7500–15000ms) — 主歌 · 字落生花 (ink)
    // Introduces fuse (锋) and charge (开).
    // =========================================================================
    { id: 'd09', timeMs: beat(16), type: 'tap', text: '字', x: 0.26, y: 0.3, keyHint: 'F', lineId: 'l5', orientation: 'horizontal' },
    { id: 'd10', timeMs: beat(17), type: 'tap', text: '落', x: 0.4, y: 0.3, keyHint: 'J', lineId: 'l5', orientation: 'horizontal' },
    { id: 'd11', timeMs: beat(18), type: 'tap', text: '生', x: 0.54, y: 0.3, keyHint: 'F', lineId: 'l5', orientation: 'horizontal' },
    isMaster
      ? { id: 'd12', timeMs: beat(19), type: 'fuse', text: '花', ...partsOf('花'), x: 0.68, y: 0.3, scale: 1.2, fx: ['burst'], player: 'both', lineId: 'l5', orientation: 'horizontal' }
      : { id: 'd12', timeMs: beat(19), type: 'tap', text: '花', x: 0.68, y: 0.3, keyHint: 'J', fx: ['burst'], lineId: 'l5', orientation: 'horizontal' },

    { id: 'd13', timeMs: beat(20), type: 'tap', text: '素', x: 0.24, y: 0.48, keyHint: 'F', lineId: 'l6', orientation: 'vertical' },
    { id: 'd14', timeMs: beat(21), type: 'tap', text: '笺', x: 0.24, y: 0.64, keyHint: 'J', lineId: 'l6', orientation: 'vertical' },
    {
      id: 'd15',
      timeMs: beat(22),
      type: 'hold',
      text: '行',
      x: 0.36,
      y: 0.68,
      keyHint: 'F',
      durationMs: dur(1.5), // ends beat 23.5 (11016ms)
      path: [
        { x: 0.48, y: 0.74 },
        { x: 0.6, y: 0.56 },
        { x: 0.74, y: 0.62 },
      ],
      bends: isMaster ? [{ progress: 0.5, tone: 2 }] : undefined,
      releaseTip: isMaster ? 'space' : undefined,
      lineId: 'l6',
      orientation: 'horizontal',
    },
    { id: 'd16', timeMs: beat(24), type: 'tap', text: '草', x: 0.78, y: 0.46, keyHint: 'J', lineId: 'l6', orientation: 'horizontal' },

    isMaster
      ? { id: 'd17', timeMs: beat(25), type: 'pingze', text: '青', tone: 1, polarity: 'ping', x: 0.62, y: 0.32, scale: 1.15, lineId: 'l7', orientation: 'vertical' }
      : { id: 'd17', timeMs: beat(25), type: 'tap', text: '青', x: 0.62, y: 0.32, keyHint: 'F', lineId: 'l7', orientation: 'vertical' },
    {
      id: 'd18',
      timeMs: beat(26),
      type: 'fuse',
      text: '锋',
      ...partsOf('锋'),
      x: 0.62,
      y: 0.48,
      scale: 1.25,
      fx: ['slash', 'burst'],
      semantic: 'blade',
      player: 'both',
      lineId: 'l7',
      orientation: 'vertical',
    },
    { id: 'd19', timeMs: beat(27), type: 'tap', text: '点', x: 0.48, y: 0.48, keyHint: 'F', lineId: 'l7', orientation: 'horizontal' },
    { id: 'd20', timeMs: beat(28), type: 'tap', text: '墨', x: 0.34, y: 0.36, keyHint: 'J', lineId: 'l7', orientation: 'horizontal' },

    {
      id: 'd21',
      timeMs: beat(30),
      type: 'charge',
      text: '开',
      x: 0.5,
      y: 0.5,
      chargeMs: isMaster ? 320 : 360,
      accent: true,
      scale: 1.5,
      fx: ['shake', 'burst', 'inkSplatter'],
      player: 'both',
      lineId: 'l8',
      orientation: 'horizontal',
    },

    // =========================================================================
    // Bars 9–12 (beats 32–48, 15000–22500ms) — 疾言 · 声律破空 (ink)
    // All 4 verified Mandarin tones (风1→ 流2↑ 笔3← 夜4↓) + mash 破.
    // =========================================================================
    isMaster
      ? { id: 'd22', timeMs: beat(32), type: 'fuse', text: '清', ...partsOf('清'), x: 0.24, y: 0.3, scale: 1.18, semantic: 'water', lineId: 'l9', orientation: 'horizontal' }
      : { id: 'd22', timeMs: beat(32), type: 'tap', text: '清', x: 0.24, y: 0.3, keyHint: 'F', semantic: 'water', lineId: 'l9', orientation: 'horizontal' },
    { id: 'd23', timeMs: beat(33), type: 'tone', text: '风', x: 0.42, y: 0.3, tone: 1, pinyinInitial: 'f', semantic: 'wind', scale: 1.2, lineId: 'l9', orientation: 'horizontal' },
    { id: 'd24', timeMs: beat(34), type: 'tap', text: '扫', x: 0.6, y: 0.3, keyHint: 'J', lineId: 'l9', orientation: 'horizontal' },
    { id: 'd25', timeMs: beat(34.5), type: 'tap', text: '墨', x: 0.76, y: 0.3, keyHint: 'F', lineId: 'l9', orientation: 'horizontal' },

    // Overdrive hidden 「里句」 note
    { id: 'di01', timeMs: beat(35.25), type: 'tap', text: '痕', x: 0.5, y: 0.22, inner: true, scale: 1.1, lineId: 'l9i', orientation: 'horizontal' },

    isMaster
      ? { id: 'd26', timeMs: beat(36), type: 'pingze', text: '声', tone: 1, polarity: 'ping', x: 0.26, y: 0.58, scale: 1.15, lineId: 'l10', orientation: 'horizontal' }
      : { id: 'd26', timeMs: beat(36), type: 'tap', text: '声', x: 0.26, y: 0.58, keyHint: 'J', lineId: 'l10', orientation: 'horizontal' },
    { id: 'd27', timeMs: beat(37), type: 'tone', text: '流', x: 0.42, y: 0.52, tone: 2, pinyinInitial: 'l', semantic: 'water', scale: 1.2, lineId: 'l10', orientation: 'horizontal' },
    { id: 'd28', timeMs: beat(38), type: 'tone', text: '笔', x: 0.58, y: 0.58, tone: 3, pinyinInitial: 'b', scale: 1.2, lineId: 'l10', orientation: 'horizontal' },
    { id: 'd29', timeMs: beat(38.5), type: 'tap', text: '下', x: 0.74, y: 0.64, keyHint: 'F', semantic: 'fall', lineId: 'l10', orientation: 'horizontal' },

    isMaster
      ? { id: 'd30', timeMs: beat(40), type: 'pingze', text: '寒', tone: 2, polarity: 'ping', x: 0.28, y: 0.34, scale: 1.15, lineId: 'l11', orientation: 'horizontal' }
      : { id: 'd30', timeMs: beat(40), type: 'tap', text: '寒', x: 0.28, y: 0.34, keyHint: 'J', lineId: 'l11', orientation: 'horizontal' },
    { id: 'd31', timeMs: beat(40.5), type: 'tap', text: '光', x: 0.44, y: 0.32, keyHint: 'F', semantic: 'fire', lineId: 'l11', orientation: 'horizontal' },
    { id: 'd32', timeMs: beat(41), type: 'tap', text: '穿', x: 0.6, y: 0.34, keyHint: 'J', lineId: 'l11', orientation: 'horizontal' },
    { id: 'd33', timeMs: beat(41.5), type: 'tone', text: '夜', x: 0.76, y: 0.44, tone: 4, pinyinInitial: 'y', scale: 1.2, lineId: 'l11', orientation: 'horizontal' },

    {
      id: 'd34',
      timeMs: beat(43), // 20156ms
      type: 'mash',
      text: '破',
      x: 0.5,
      y: 0.48,
      durationMs: dur(3.5), // ends beat 46.5 (21797ms), 703ms before chorus choice
      targetHits: isMaster ? 12 : 8,
      scale: 1.75,
      fx: ['shake', 'burst'],
      semantic: 'blade',
      player: 'both',
      lineId: 'l12',
      orientation: 'horizontal',
    },

    // =========================================================================
    // Bars 13–16 (beats 48–64, 22500–30000ms) — 副歌 · 择字分歧
    // Choice at beat 48: 守 (ink) vs 破 (glitch), rejoining at beat 64.
    // =========================================================================
    {
      id: 'd35',
      timeMs: beat(48), // 22500ms
      type: 'choice',
      text: '择',
      x: 0.5,
      y: 0.48,
      scale: 1.65,
      fx: ['slash', 'shake', 'burst'],
      branches: [
        { id: 'shou', text: '守', side: 'L', label: '表 · 守墨', theme: 'ink' },
        { id: 'po', text: '破', side: 'R', label: '里 · 破境', theme: 'glitch' },
      ],
      player: 'both',
      lineId: 'l13',
      orientation: 'horizontal',
    },

    // --- Branch A: 守 (ink, bars 13–16) ---
    { id: 'ds36', timeMs: beat(50), type: 'fuse', text: '明', ...partsOf('明'), x: 0.24, y: 0.6, scale: 1.25, fx: ['burst'], semantic: 'fire', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls14', orientation: 'horizontal' },
    { id: 'ds37', timeMs: beat(51), type: 'tap', text: '月', x: 0.42, y: 0.52, keyHint: 'J', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls14', orientation: 'horizontal' },
    { id: 'ds38', timeMs: beat(51.5), type: 'tap', text: '照', x: 0.58, y: 0.44, keyHint: 'F', semantic: 'mirror', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls14', orientation: 'horizontal' },
    isMaster
      ? { id: 'ds39', timeMs: beat(52), type: 'gliss', text: '影', tone: 3, toneSeq: [3, 2], stepMs: 180, pinyinInitial: 'y', x: 0.74, y: 0.34, scale: 1.24, fx: ['burst'], semantic: 'mirror', branchId: 'shou', duel: true, lineId: 'ls14', orientation: 'horizontal' }
      : { id: 'ds39', timeMs: beat(52), type: 'tone', text: '影', tone: 3, pinyinInitial: 'y', x: 0.74, y: 0.34, scale: 1.2, fx: ['burst'], semantic: 'mirror', branchId: 'shou', lineId: 'ls14', orientation: 'horizontal' },

    { id: 'ds40', timeMs: beat(53.5), type: 'tap', text: '清', x: 0.26, y: 0.34, keyHint: 'J', semantic: 'water', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls15', orientation: 'horizontal' },
    { id: 'ds41', timeMs: beat(54.25), type: 'tone', text: '风', tone: 1, pinyinInitial: 'f', x: 0.42, y: 0.34, scale: 1.18, semantic: 'wind', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls15', orientation: 'horizontal' },
    { id: 'ds42', timeMs: beat(55.25), type: 'tap', text: '拂', x: 0.58, y: 0.34, keyHint: 'J', semantic: 'wind', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls15', orientation: 'horizontal' },
    {
      id: 'ds43',
      timeMs: beat(56),
      type: 'hold',
      text: '霜',
      x: 0.72,
      y: 0.42,
      keyHint: 'F',
      durationMs: dur(1.5),
      path: [
        { x: 0.8, y: 0.54 },
        { x: 0.72, y: 0.68 },
        { x: 0.58, y: 0.7 },
      ],
      bends: isMaster ? [{ progress: 0.5, tone: 1 }] : undefined,
      releaseTip: isMaster ? 'release' : undefined,
      semantic: 'water',
      branchId: 'shou',
      duel: isMaster || undefined,
      lineId: 'ls15',
      orientation: 'vertical',
    },

    { id: 'ds44', timeMs: beat(58), type: 'tap', text: '孤', x: 0.24, y: 0.52, keyHint: 'J', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls16', orientation: 'horizontal' },
    { id: 'ds45', timeMs: beat(58.5), type: 'tap', text: '舟', x: 0.38, y: 0.52, keyHint: 'F', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls16', orientation: 'horizontal' },
    { id: 'ds46', timeMs: beat(59.5), type: 'fuse', text: '渡', ...partsOf('渡'), x: 0.52, y: 0.5, scale: 1.2, semantic: 'water', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls16', orientation: 'horizontal' },
    { id: 'ds47', timeMs: beat(60.5), type: 'tap', text: '星', x: 0.66, y: 0.42, keyHint: 'F', semantic: 'fire', branchId: 'shou', duel: isMaster || undefined, lineId: 'ls16', orientation: 'horizontal' },
    { id: 'ds48', timeMs: beat(61.5), type: 'tone', text: '河', tone: 2, pinyinInitial: 'h', x: 0.78, y: 0.34, scale: 1.22, fx: ['burst'], semantic: 'water', branchId: 'shou', lineId: 'ls16', orientation: 'horizontal' },

    { id: 'ds49', timeMs: beat(62.25), type: 'tap', text: '静', x: 0.36, y: 0.64, keyHint: 'J', branchId: 'shou', lineId: 'ls17', orientation: 'horizontal' },
    { id: 'ds50', timeMs: beat(63), type: 'tap', text: '燃', x: 0.5, y: 0.5, keyHint: 'SPACE', accent: true, scale: 1.45, fx: ['burst', 'shake'], semantic: 'fire', branchId: 'shou', player: 'both', lineId: 'ls17', orientation: 'horizontal' },

    // --- Branch B: 破 (glitch, bars 13–16) ---
    { id: 'd36', timeMs: beat(50), type: 'tap', text: '霓', x: 0.24, y: 0.64, keyHint: 'F', branchId: 'po', duel: isMaster || undefined, lineId: 'l14', orientation: 'horizontal' },
    { id: 'd37', timeMs: beat(50.5), type: 'tap', text: '虹', x: 0.4, y: 0.56, keyHint: 'J', branchId: 'po', duel: isMaster || undefined, lineId: 'l14', orientation: 'horizontal' },
    { id: 'd38', timeMs: beat(51), type: 'tap', text: '逐', x: 0.58, y: 0.44, keyHint: 'F', branchId: 'po', duel: isMaster || undefined, lineId: 'l14', orientation: 'horizontal' },
    isMaster
      ? { id: 'd39', timeMs: beat(52), type: 'split', text: '影', ...partsOf('影'), stepMs: 170, x: 0.74, y: 0.32, scale: 1.24, fx: ['burst', 'slash'], semantic: 'mirror', branchId: 'po', duel: true, lineId: 'l14', orientation: 'horizontal' }
      : { id: 'd39', timeMs: beat(52), type: 'tone', text: '影', x: 0.74, y: 0.32, tone: 3, pinyinInitial: 'y', scale: 1.2, fx: ['burst'], semantic: 'mirror', branchId: 'po', lineId: 'l14', orientation: 'horizontal' },

    { id: 'd40', timeMs: beat(53.5), type: 'tap', text: '惊', x: 0.24, y: 0.32, keyHint: 'J', branchId: 'po', duel: isMaster || undefined, lineId: 'l15', orientation: 'horizontal' },
    {
      id: 'd41',
      timeMs: beat(54.25),
      type: 'corrupt',
      text: '鸿',
      corruptText: getCorruptGlyph('鸿'), // '洪'
      x: 0.4,
      y: 0.32,
      keyHint: 'SPACE',
      scale: 1.28,
      fx: ['glitchBurst'],
      branchId: 'po',
      duel: isMaster || undefined,
      lineId: 'l15',
      orientation: 'horizontal',
    },
    { id: 'd42', timeMs: beat(55.25), type: 'tap', text: '掠', x: 0.56, y: 0.32, keyHint: 'J', fx: ['slash'], rotationDeg: -6, branchId: 'po', duel: isMaster || undefined, lineId: 'l15', orientation: 'horizontal' },
    {
      id: 'd43',
      timeMs: beat(56),
      type: 'hold',
      text: '宵',
      x: 0.72,
      y: 0.42,
      keyHint: 'F',
      durationMs: dur(1.5),
      path: [
        { x: 0.82, y: 0.54 },
        { x: 0.74, y: 0.68 },
        { x: 0.58, y: 0.7 },
      ],
      bends: isMaster ? [{ progress: 0.52, tone: 4 }] : undefined,
      releaseTip: isMaster ? 'space' : undefined,
      semantic: 'wind',
      branchId: 'po',
      duel: isMaster || undefined,
      lineId: 'l15',
      orientation: 'vertical',
    },

    { id: 'd44', timeMs: beat(58), type: 'tap', text: '电', x: 0.22, y: 0.52, keyHint: 'J', scrambleOnApproach: isMaster || undefined, branchId: 'po', duel: isMaster || undefined, lineId: 'l16', orientation: 'horizontal' },
    { id: 'd45', timeMs: beat(58.5), type: 'tap', text: '光', x: 0.36, y: 0.52, keyHint: 'F', semantic: 'fire', scrambleOnApproach: isMaster || undefined, branchId: 'po', duel: isMaster || undefined, lineId: 'l16', orientation: 'horizontal' },
    {
      id: 'd46',
      timeMs: beat(59.5),
      type: 'split',
      text: '破',
      ...partsOf('破'),
      stepMs: isMaster ? 160 : 190,
      x: 0.52,
      y: 0.48,
      scale: 1.28,
      fx: ['slash'],
      semantic: 'blade',
      branchId: 'po',
      duel: isMaster || undefined,
      lineId: 'l16',
      orientation: 'horizontal',
    },
    { id: 'd48', timeMs: beat(61), type: 'tone', text: '飞', x: 0.78, y: 0.34, tone: 1, pinyinInitial: 'f', semantic: 'wind', scale: 1.25, fx: ['burst'], branchId: 'po', duel: isMaster || undefined, lineId: 'l16', orientation: 'horizontal' },

    { id: 'd49', timeMs: beat(62), type: 'tap', text: '跃', x: 0.34, y: 0.64, keyHint: 'J', branchId: 'po', lineId: 'l17', orientation: 'horizontal' },
    {
      id: 'd50',
      timeMs: beat(63),
      type: 'tap',
      text: '燃',
      x: 0.5,
      y: 0.5,
      keyHint: 'SPACE',
      accent: true,
      scale: 1.45,
      fx: ['burst', 'shake'],
      semantic: 'fire',
      branchId: 'po',
      player: 'both',
      lineId: 'l17',
      orientation: 'horizontal',
    },

    // Overdrive hidden 「里句」 inside chorus
    { id: 'di02', timeMs: beat(57.25), type: 'tap', text: '映', x: 0.24, y: 0.22, inner: true, semantic: 'mirror', scale: 1.1 },
    { id: 'di03', timeMs: beat(62.5), type: 'tap', text: '心', x: 0.72, y: 0.64, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 17–20 (beats 64–80, 30000–37500ms) — 高潮 · 裂墨焚光 (glitch)
    // =========================================================================
    {
      id: 'd51',
      timeMs: beat(64),
      type: 'split',
      text: '裂',
      ...partsOf('裂'),
      stepMs: isMaster ? 155 : 185,
      x: 0.24,
      y: 0.3,
      scale: 1.32,
      fx: ['slash', 'shake'],
      semantic: 'blade',
      rotationDeg: -8,
      duel: isMaster || undefined,
      lineId: 'l18',
      orientation: 'horizontal',
    },
    { id: 'd52', timeMs: beat(65), type: 'tap', text: '墨', x: 0.42, y: 0.36, keyHint: 'J', duel: isMaster || undefined, lineId: 'l18', orientation: 'horizontal' },
    { id: 'd53', timeMs: beat(65.5), type: 'tap', text: '成', x: 0.58, y: 0.36, keyHint: 'F', duel: isMaster || undefined, lineId: 'l18', orientation: 'horizontal' },
    isMaster
      ? { id: 'd54', timeMs: beat(66.25), type: 'split', text: '斩', ...partsOf('斩'), stepMs: 155, x: 0.74, y: 0.3, scale: 1.32, fx: ['slash', 'burst'], semantic: 'blade', rotationDeg: 8, duel: true, lineId: 'l18', orientation: 'horizontal' }
      : { id: 'd54', timeMs: beat(66.25), type: 'tap', text: '刃', x: 0.74, y: 0.3, keyHint: 'J', scale: 1.3, fx: ['slash', 'burst'], semantic: 'blade', rotationDeg: 8, lineId: 'l18', orientation: 'horizontal' },

    isMaster
      ? { id: 'd55', timeMs: beat(67.25), type: 'split', text: '焚', ...partsOf('焚'), stepMs: 155, x: 0.22, y: 0.62, scale: 1.22, semantic: 'fire', scrambleOnApproach: true, duel: true, lineId: 'l19', orientation: 'horizontal' }
      : { id: 'd55', timeMs: beat(67.25), type: 'tap', text: '焚', x: 0.22, y: 0.62, keyHint: 'F', semantic: 'fire', lineId: 'l19', orientation: 'horizontal' },
    { id: 'd56', timeMs: beat(68), type: 'tap', text: '光', x: 0.36, y: 0.62, keyHint: 'J', semantic: 'fire', scrambleOnApproach: isMaster || undefined, duel: isMaster || undefined, lineId: 'l19', orientation: 'horizontal' },
    { id: 'd57', timeMs: beat(68.5), type: 'tap', text: '耀', x: 0.5, y: 0.62, keyHint: 'F', fx: ['burst'], semantic: 'fire', scrambleOnApproach: isMaster || undefined, duel: isMaster || undefined, lineId: 'l19', orientation: 'horizontal' },
    { id: 'd58', timeMs: beat(69), type: 'tap', text: '星', x: 0.64, y: 0.56, keyHint: 'J', semantic: 'fire', duel: isMaster || undefined, lineId: 'l19', orientation: 'horizontal' },
    { id: 'd59', timeMs: beat(69.5), type: 'tone', text: '河', x: 0.76, y: 0.46, tone: 2, pinyinInitial: 'h', semantic: 'water', scale: 1.25, fx: ['burst'], duel: isMaster || undefined, lineId: 'l19', orientation: 'horizontal' },

    // Breathing-room rest (留白): 703ms after 河 (69.5), 469ms before mash (72.0)
    {
      id: 'd59r',
      timeMs: beat(71),
      type: 'rest',
      text: '留',
      x: 0.5,
      y: 0.34,
      scale: 1.25,
      lineId: 'l19r',
      orientation: 'horizontal',
    },

    {
      id: 'd60',
      timeMs: beat(72), // 33750ms
      type: 'mash',
      text: '字里行间',
      x: 0.5,
      y: 0.48,
      durationMs: dur(4), // ends beat 76 (35625ms)
      targetHits: isMaster ? 8 : 4,
      mashMode: 'chargeSeq',
      scale: 2.0,
      fx: ['shake', 'burst', 'slash'],
      player: 'both',
      lineId: 'l20',
      orientation: 'vertical',
    },

    {
      id: 'd61',
      timeMs: beat(78), // 36563ms
      type: 'tap',
      text: '绽',
      x: 0.5,
      y: 0.48,
      keyHint: 'SPACE',
      accent: true,
      scale: 1.75,
      fx: ['burst', 'slash', 'shake'],
      semantic: 'fire',
      player: 'both',
      lineId: 'l21',
      orientation: 'horizontal',
    },

    // =========================================================================
    // Bars 21–22 (beats 80–88, 37500–41250ms) — 尾声 · 电雨残章 (glitch)
    // Master features overlapping dual-line hold on 空 + 霜.
    // =========================================================================
    { id: 'd62', timeMs: beat(80), type: 'tap', text: '电', x: 0.28, y: 0.3, keyHint: 'F', scrambleOnApproach: isMaster || undefined, lineId: 'l22', orientation: 'horizontal' },
    { id: 'd63', timeMs: beat(81), type: 'tap', text: '雨', x: 0.38, y: 0.42, keyHint: 'J', fx: ['rain'], semantic: 'water', lineId: 'l22', orientation: 'horizontal' },
    { id: 'd64', timeMs: beat(82), type: 'tap', text: '微', x: 0.5, y: 0.5, keyHint: 'F', lineId: 'l22', orientation: 'horizontal' },
    { id: 'd65', timeMs: beat(83), type: 'tone', text: '落', x: 0.62, y: 0.58, tone: 4, pinyinInitial: 'l', semantic: 'fall', scale: 1.18, fx: ['rain'], lineId: 'l22', orientation: 'horizontal' }, // 电雨微落 -> luò (4)

    isMaster
      ? {
          id: 'd66',
          timeMs: beat(84),
          type: 'hold',
          text: '空',
          x: 0.74,
          y: 0.36,
          keyHint: 'F',
          durationMs: dur(3), // overlaps with 霜 (86..87.5)
          allowOverlap: true,
          path: [
            { x: 0.72, y: 0.5 },
            { x: 0.68, y: 0.66 },
          ],
          lineId: 'l23',
          orientation: 'vertical',
        }
      : { id: 'd66', timeMs: beat(84), type: 'tap', text: '空', x: 0.74, y: 0.36, keyHint: 'J', lineId: 'l23', orientation: 'vertical' },
    { id: 'd67', timeMs: beat(85), type: 'tap', text: '余', x: 0.58, y: 0.38, keyHint: isMaster ? 'J' : 'F', lineId: 'l23', orientation: 'vertical' },
    {
      id: 'd68',
      timeMs: beat(86),
      type: 'hold',
      text: '霜',
      x: 0.42,
      y: 0.48,
      keyHint: 'J',
      durationMs: dur(1.5), // ends beat 87.5 (41016ms)
      allowOverlap: isMaster || undefined,
      releaseTip: 'release',
      path: [
        { x: 0.4, y: 0.6 },
        { x: 0.34, y: 0.7 },
      ],
      bends: isMaster ? [{ progress: 0.55, tone: 4 }] : undefined,
      fx: ['rain'],
      semantic: 'water',
      lineId: 'l23',
      orientation: 'vertical',
    },

    // Overdrive hidden 「里句」 in outro
    { id: 'di04', timeMs: beat(79.25), type: 'tap', text: '梦', x: 0.74, y: 0.24, inner: true, semantic: 'mirror', scale: 1.1 },
    { id: 'di05', timeMs: beat(91.25), type: 'tap', text: '归', x: 0.5, y: 0.68, inner: true, scale: 1.1 },

    // =========================================================================
    // Bars 23–24 (beats 88–96, 41250–45000ms) — 终章 · 落印余韵 (ink)
    // =========================================================================
    { id: 'd69', timeMs: beat(88), type: 'tap', text: '收', x: 0.72, y: 0.36, keyHint: 'F', lineId: 'l24', orientation: 'vertical' },
    { id: 'd70', timeMs: beat(89), type: 'tap', text: '笔', x: 0.72, y: 0.54, keyHint: 'J', lineId: 'l24', orientation: 'vertical' },

    { id: 'd71', timeMs: beat(90), type: 'tap', text: '余', x: 0.28, y: 0.36, keyHint: 'F', lineId: 'l25', orientation: 'vertical' },
    isMaster
      ? { id: 'd72', timeMs: beat(91), type: 'gliss', text: '韵', tone: 4, toneSeq: [4, 2], stepMs: 180, pinyinInitial: 'y', x: 0.28, y: 0.54, scale: 1.18, lineId: 'l25', orientation: 'vertical' }
      : { id: 'd72', timeMs: beat(91), type: 'tap', text: '韵', x: 0.28, y: 0.54, keyHint: 'J', lineId: 'l25', orientation: 'vertical' },

    {
      id: 'd73',
      timeMs: beat(92), // 43125ms
      type: 'tap',
      text: '印',
      x: 0.5,
      y: 0.48,
      keyHint: 'SPACE',
      accent: true,
      scale: 1.6,
      fx: ['burst', 'rain', 'shake', 'inkSplatter'],
      player: 'both',
      lineId: 'l26',
      orientation: 'vertical',
    },
  ];
  notes.forEach(enrich);

  const events: ChartEvent[] = [
    // Sections, theme transitions, and subtle camera choreography
    { timeMs: beat(0), type: 'section', label: '序 · 墨卷初开' },
    { timeMs: beat(0), type: 'camera', x: 0.02, y: 0, zoom: 1.03, durationMs: 1200 },
    { timeMs: beat(16), type: 'section', label: '主歌 · 字落生花' },
    { timeMs: beat(16), type: 'camera', x: -0.02, y: 0, zoom: 1.0, durationMs: 900 },
    { timeMs: beat(30), type: 'camera', x: 0, y: 0, zoom: 1.06, durationMs: 360 },
    { timeMs: beat(32), type: 'section', label: '疾言 · 声律破空' },
    { timeMs: beat(32), type: 'camera', x: 0, y: -0.01, zoom: 1.02, durationMs: 650 },
    { timeMs: beat(43), type: 'camera', x: 0, y: 0, zoom: 1.08, durationMs: 1400 },

    // Chorus choice branches (22500ms)
    { timeMs: 22500, type: 'theme', theme: 'ink', transitionMs: 450, branchId: 'shou' },
    { timeMs: 22500, type: 'section', label: '副歌 · 守墨清音', branchId: 'shou' },
    { timeMs: 22500, type: 'camera', x: 0.02, y: 0, zoom: 1.04, rotationDeg: 1, durationMs: 500, branchId: 'shou' },

    { timeMs: 22500, type: 'theme', theme: 'glitch', transitionMs: 450, branchId: 'po' },
    { timeMs: 22500, type: 'section', label: '副歌 · 破境惊鸿', branchId: 'po' },
    { timeMs: 22500, type: 'camera', x: -0.02, y: 0, zoom: 1.07, rotationDeg: -1.5, durationMs: 420, branchId: 'po' },

    { timeMs: 22500, type: 'fx', fx: 'shake', intensity: 1.1 },
    { timeMs: 22500, type: 'fx', fx: 'burst', intensity: 1.15, x: 0.5, y: 0.48 },

    // Rejoin at bar 17 climax (30000ms)
    { timeMs: beat(64), type: 'branchEnd' },
    { timeMs: beat(64), type: 'theme', theme: 'glitch', transitionMs: 450 },
    { timeMs: beat(64), type: 'section', label: '高潮 · 裂墨焚光' },
    { timeMs: beat(64), type: 'fx', fx: 'shake', intensity: 0.8 },
    { timeMs: beat(64), type: 'camera', x: 0, y: 0, zoom: 1.08, rotationDeg: -1.5, durationMs: 360 },
    { timeMs: beat(72), type: 'camera', x: 0, y: 0, zoom: 1.1, rotationDeg: 0, durationMs: 900 },
    { timeMs: beat(78), type: 'camera', x: 0, y: 0, zoom: 1.03, durationMs: 450 },

    { timeMs: beat(80), type: 'section', label: '尾声 · 电雨残章' },
    { timeMs: beat(80), type: 'camera', x: 0, y: 0.02, zoom: 1.01, durationMs: 800 },

    { timeMs: 41250, type: 'theme', theme: 'ink', transitionMs: 650 },
    { timeMs: 41250, type: 'section', label: '终章 · 落印余韵' },
    { timeMs: 41250, type: 'camera', x: 0, y: 0, zoom: 1.0, rotationDeg: 0, durationMs: 700 },

    // Matching lyric subtitle & ghost PV flow events
    { timeMs: beat(3.5), endTimeMs: beat(7.5), type: 'lyric', lineId: 'l1', text: '提笔', orientation: 'vertical' },
    { timeMs: beat(7.5), endTimeMs: beat(9.6), type: 'lyric', lineId: 'l2', text: '落纸', orientation: 'vertical' },
    { timeMs: beat(9.6), endTimeMs: beat(11.6), type: 'lyric', lineId: 'l3', text: '墨起', orientation: 'vertical' },
    { timeMs: beat(11.6), endTimeMs: beat(15.4), type: 'lyric', lineId: 'l4', text: '微澜', orientation: 'vertical' },

    { timeMs: beat(15.6), endTimeMs: beat(19.6), type: 'lyric', lineId: 'l5', text: '字落生花', orientation: 'horizontal' },
    { timeMs: beat(19.6), endTimeMs: beat(24.6), type: 'lyric', lineId: 'l6', text: '素笺行草', orientation: 'horizontal' },
    { timeMs: beat(24.6), endTimeMs: beat(29.2), type: 'lyric', lineId: 'l7', text: '青锋点墨', orientation: 'vertical' },
    { timeMs: beat(29.4), endTimeMs: beat(31.4), type: 'lyric', lineId: 'l8', text: '开', orientation: 'horizontal' },

    { timeMs: beat(31.6), endTimeMs: beat(35.5), type: 'lyric', lineId: 'l9', text: '清风扫墨', orientation: 'horizontal' },
    { timeMs: beat(35.6), endTimeMs: beat(39.5), type: 'lyric', lineId: 'l10', text: '声流笔下', orientation: 'horizontal' },
    { timeMs: beat(39.6), endTimeMs: beat(42.4), type: 'lyric', lineId: 'l11', text: '寒光穿夜', orientation: 'horizontal' },
    { timeMs: beat(42.6), endTimeMs: beat(46.8), type: 'lyric', lineId: 'l12', text: '破', orientation: 'horizontal' },

    { timeMs: beat(47.6), endTimeMs: beat(49.4), type: 'lyric', lineId: 'l13', text: '守 · 破', orientation: 'horizontal' },

    // Branch A lyrics (守)
    { timeMs: beat(49.6), endTimeMs: beat(53), type: 'lyric', lineId: 'ls14', text: '明月照影', orientation: 'horizontal', branchId: 'shou' },
    { timeMs: beat(53.2), endTimeMs: beat(57.6), type: 'lyric', lineId: 'ls15', text: '清风拂霜', orientation: 'horizontal', branchId: 'shou' },
    { timeMs: beat(57.7), endTimeMs: beat(61.9), type: 'lyric', lineId: 'ls16', text: '孤舟渡星河', orientation: 'horizontal', branchId: 'shou' },
    { timeMs: beat(62.0), endTimeMs: beat(63.6), type: 'lyric', lineId: 'ls17', text: '静燃', orientation: 'horizontal', branchId: 'shou' },

    // Branch B lyrics (破)
    { timeMs: beat(49.6), endTimeMs: beat(53), type: 'lyric', lineId: 'l14', text: '霓虹逐影', orientation: 'horizontal', branchId: 'po' },
    { timeMs: beat(53.2), endTimeMs: beat(57.6), type: 'lyric', lineId: 'l15', text: '惊鸿掠宵', orientation: 'horizontal', branchId: 'po' },
    { timeMs: beat(57.7), endTimeMs: beat(61.6), type: 'lyric', lineId: 'l16', text: '电光破飞', orientation: 'horizontal', branchId: 'po' },
    { timeMs: beat(61.7), endTimeMs: beat(63.6), type: 'lyric', lineId: 'l17', text: '跃燃', orientation: 'horizontal', branchId: 'po' },

    { timeMs: beat(63.7), endTimeMs: beat(66.9), type: 'lyric', lineId: 'l18', text: isMaster ? '裂墨成斩' : '裂墨成刃', orientation: 'horizontal' },
    { timeMs: beat(67.0), endTimeMs: beat(70.6), type: 'lyric', lineId: 'l19', text: '焚光耀星河', orientation: 'horizontal' },
    { timeMs: beat(71.5), endTimeMs: beat(76.4), type: 'lyric', lineId: 'l20', text: '字里行间', orientation: 'vertical' },
    { timeMs: beat(77.4), endTimeMs: beat(79.4), type: 'lyric', lineId: 'l21', text: '绽', orientation: 'horizontal' },

    { timeMs: beat(79.6), endTimeMs: beat(83.6), type: 'lyric', lineId: 'l22', text: '电雨微落', orientation: 'horizontal' },
    { timeMs: beat(83.7), endTimeMs: beat(87.6), type: 'lyric', lineId: 'l23', text: '空余霜', orientation: 'vertical' },

    { timeMs: beat(87.7), endTimeMs: beat(89.6), type: 'lyric', lineId: 'l24', text: '收笔', orientation: 'vertical' },
    { timeMs: beat(89.7), endTimeMs: beat(91.5), type: 'lyric', lineId: 'l25', text: '余韵', orientation: 'vertical' },
    { timeMs: beat(91.6), endTimeMs: beat(95), type: 'lyric', lineId: 'l26', text: '印', orientation: 'vertical' },
  ];

  if (isMaster) {
    events.push(
      { timeMs: beat(50), type: 'duel', durationMs: dur(11.5), label: '争词 · 惊鸿' },
      { timeMs: beat(64), type: 'duel', durationMs: dur(6.2), label: '争词 · 焚光' },
    );
  }

  return validateChart({
    version: 1,
    meta: {
      id: isMaster ? 'demo-moren-jinghong-master' : 'demo-moren-jinghong',
      title: '墨刃惊鸿',
      subtitle: isMaster ? 'Ink & Beat · Master' : 'Ink & Beat · Demo',
      artist: '程序合成 / 128 BPM',
      bpm: DEMO_BPM,
      durationMs: DEMO_DURATION_MS,
      approachMs: isMaster ? 920 : 1100,
      initialTheme: 'ink',
      difficulty: isMaster ? '宗师 · Master' : '演武 · Normal',
      difficultyTier: difficulty,
      audioSource: 'demo',
      synthTrackId: 'moren',
    },
    notes,
    events,
  });
}

export const DEMO_CHART: ChartData = createDemoChart();
