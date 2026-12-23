import {
  getCharTone,
  getCorruptGlyph,
  getPinyinInitial,
  getSemanticTag,
  matchesFeihualing,
  splitChar,
} from './chineseDict';
import { parseLyrics, type LyricFormat, type TimedToken } from './lyricFormats';
import type {
  AudioAnalysis,
  ChartData,
  ChartEvent,
  ChartNote,
  KeyHint,
  LayoutOrientation,
  LrcChartOptions,
  LrcLine,
  ThemeId,
  ToneDirection,
  Vec2,
} from './types';
import { validateChart } from './validator';

const SAFE_MIN_X = 0.16;
const SAFE_MAX_X = 0.84;
const SAFE_MIN_Y = 0.22;
const SAFE_MAX_Y = 0.74;
const MIN_NOTE_GAP_NORMAL_MS = 180;
const MIN_NOTE_GAP_MASTER_MS = 140;
const MIN_HOLD_GAP_MS = 1200;
const MIN_TIMED_HOLD_MS = 480;
const MIN_ACCENT_PAUSE_MS = 3200;
const MIN_ANALYSIS_PAUSE_MS = 1800;
const MIN_MASH_PAUSE_MS = 5000;
const MIN_ANALYSIS_MASH_PAUSE_MS = 4200;
const MAX_GAP_FILL_NOTES = 8;
const SNAP_ONSET_WINDOW_MS = 140;
const SNAP_BEAT_WINDOW_MS = 160;
const MIN_VISUAL_DIST = 0.095;
const VISIBLE_WINDOW_MS = 1100;
const MIN_HOLD_DURATION_MS = 120;
const MIN_MASH_DURATION_MS = 200;
const END_TAIL_BUFFER_MS = 100;

export class LrcDurationMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LrcDurationMismatchError';
  }
}

const VERTICAL_COLUMNS = [0.74, 0.5, 0.26] as const;
const HORIZONTAL_ROWS = [0.34, 0.52, 0.66] as const;
const ACCENT_MARKS = ['◆', '拍', '落'] as const;
const INK_GAP_MARKS = ['咚', '拍', '铮', '◆'] as const;
const GLITCH_GAP_MARKS = ['锵', '⚡', '◆', '咚'] as const;

const TOKEN_RE =
  /[\u3400-\u4dbf\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|[A-Za-z0-9]+(?:'[A-Za-z0-9]+)*/g;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Parses an LRC (or eLRC/YRC/QRC) lyric string into sorted, deduplicated timestamped lines.
 * Supports UTF-8 BOM, CRLF/LF, `[mm:ss.xx]`, `[mm:ss.xxx]`, `[mm:ss:xx]`, `[mm:ss]`,
 * multiple timestamps per line, metadata skipping, and standard `[offset:±ms]`
 * (positive offset shifts lyrics earlier: `max(0, timeMs - offsetMs)`).
 */
export function parseLrc(lrcText: string): LrcLine[] {
  return parseLyrics(lrcText).lines.map((line) => ({
    timeMs: line.timeMs,
    text: line.text,
  }));
}

function tokenizeLyric(text: string): string[] {
  const matches = text.match(TOKEN_RE);
  if (!matches) return [];
  return matches.map((tok) => (tok.length > 10 ? tok.slice(0, 10) : tok));
}

interface ExpandedToken {
  text: string;
  startMs: number;
  endMs?: number;
}

function expandTimedTokens(tokens: readonly TimedToken[], lineEndMs?: number): ExpandedToken[] {
  const out: ExpandedToken[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    const pieces = tokenizeLyric(tok.text);
    if (pieces.length === 0) continue;

    const nextStart = i + 1 < tokens.length ? tokens[i + 1]!.startMs : lineEndMs;
    const rawEnd = tok.endMs ?? nextStart;

    if (pieces.length === 1) {
      out.push({
        text: pieces[0]!,
        startMs: tok.startMs,
        endMs: rawEnd !== undefined && rawEnd > tok.startMs ? rawEnd : undefined,
      });
      continue;
    }

    const span =
      rawEnd !== undefined && rawEnd > tok.startMs
        ? rawEnd - tok.startMs
        : pieces.length * 240;
    const step = span / pieces.length;
    for (let p = 0; p < pieces.length; p += 1) {
      const s = Math.round(tok.startMs + p * step);
      const e = Math.round(tok.startMs + (p + 1) * step);
      out.push({ text: pieces[p]!, startMs: s, endMs: e > s ? e : undefined });
    }
  }
  return out;
}

function sampleEvenly<T>(items: readonly T[], count: number): T[] {
  if (count >= items.length) return [...items];
  if (count <= 0) return [];
  if (count === 1) return [items[0]!];
  const result: T[] = [];
  const lastIdx = items.length - 1;
  for (let i = 0; i < count; i += 1) {
    const idx = Math.round((i * lastIdx) / (count - 1));
    result.push(items[idx]!);
  }
  return result;
}

function findNearestSorted(sorted: readonly number[], targetMs: number, maxDistMs: number): number | null {
  const len = sorted.length;
  if (len === 0) return null;
  let lo = 0;
  let hi = len - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < targetMs) lo = mid + 1;
    else hi = mid;
  }
  let best: number | null = null;
  let bestDiff = maxDistMs + 1;
  for (let idx = Math.max(0, lo - 1); idx <= Math.min(len - 1, lo + 1); idx += 1) {
    const val = sorted[idx]!;
    const diff = Math.abs(val - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = val;
    }
  }
  return bestDiff <= maxDistMs ? best : null;
}

function snapToAnalysis(
  idealMs: number,
  onsets: readonly number[],
  beats: readonly number[],
): number {
  const onset = findNearestSorted(onsets, idealMs, SNAP_ONSET_WINDOW_MS);
  if (onset !== null) return Math.round(onset);
  const beat = findNearestSorted(beats, idealMs, SNAP_BEAT_WINDOW_MS);
  if (beat !== null) return Math.round(beat);
  return Math.round(idealMs);
}

function layoutPositions(
  count: number,
  orientation: LayoutOrientation,
  trackIndex: number,
  tokens: readonly string[],
): Vec2[] {
  const hasLatin = tokens.some((tok) => tok.length > 1);
  if (orientation === 'vertical') {
    const x = VERTICAL_COLUMNS[trackIndex % VERTICAL_COLUMNS.length]!;
    if (count === 1) return [{ x, y: 0.46 }];
    const maxSpan = SAFE_MAX_Y - SAFE_MIN_Y;
    const idealStep = clamp(0.115, MIN_VISUAL_DIST, maxSpan / (count - 1));
    const totalSpan = idealStep * (count - 1);
    const startY = clamp(0.46 - totalSpan / 2, SAFE_MIN_Y, SAFE_MAX_Y - totalSpan);
    return Array.from({ length: count }, (_, i) => ({
      x,
      y: clamp(Number((startY + i * idealStep).toFixed(3)), SAFE_MIN_Y, SAFE_MAX_Y),
    }));
  }

  const y = HORIZONTAL_ROWS[trackIndex % HORIZONTAL_ROWS.length]!;
  if (count === 1) return [{ x: 0.5, y }];
  const maxSpan = SAFE_MAX_X - SAFE_MIN_X;
  const preferredStep = hasLatin ? 0.15 : 0.115;
  const idealStep = clamp(preferredStep, MIN_VISUAL_DIST, maxSpan / (count - 1));
  const totalSpan = idealStep * (count - 1);
  const startX = clamp(0.5 - totalSpan / 2, SAFE_MIN_X, SAFE_MAX_X - totalSpan);
  return Array.from({ length: count }, (_, i) => ({
    x: clamp(Number((startX + i * idealStep).toFixed(3)), SAFE_MIN_X, SAFE_MAX_X),
    y,
  }));
}

function avoidRecentOverlap(
  pos: Vec2,
  timeMs: number,
  existingNotes: readonly ChartNote[],
): Vec2 {
  const tooClose = (candidate: Vec2): boolean => {
    for (let i = existingNotes.length - 1; i >= 0; i -= 1) {
      const other = existingNotes[i]!;
      if (timeMs - other.timeMs > VISIBLE_WINDOW_MS) break;
      if (Math.hypot(candidate.x - other.x, candidate.y - other.y) < MIN_VISUAL_DIST) {
        return true;
      }
    }
    return false;
  };

  if (!tooClose(pos)) return pos;

  const offsets: readonly Vec2[] = [
    { x: 0, y: -0.11 },
    { x: 0, y: 0.11 },
    { x: -0.11, y: 0 },
    { x: 0.11, y: 0 },
    { x: -0.1, y: -0.1 },
    { x: 0.1, y: 0.1 },
    { x: 0.1, y: -0.1 },
    { x: -0.1, y: 0.1 },
  ];
  for (const offset of offsets) {
    const candidate: Vec2 = {
      x: clamp(Number((pos.x + offset.x).toFixed(3)), SAFE_MIN_X, SAFE_MAX_X),
      y: clamp(Number((pos.y + offset.y).toFixed(3)), SAFE_MIN_Y, SAFE_MAX_Y),
    };
    if (!tooClose(candidate)) return candidate;
  }
  return pos;
}

function buildClampedHoldPath(head: Vec2, orientation: LayoutOrientation): Vec2[] {
  if (orientation === 'vertical') {
    const downY = head.y + 0.16;
    const endY = downY <= SAFE_MAX_Y ? downY : clamp(head.y - 0.16, SAFE_MIN_Y, SAFE_MAX_Y);
    const sway = head.x > 0.5 ? -0.04 : 0.04;
    return [
      {
        x: clamp(Number((head.x + sway).toFixed(3)), SAFE_MIN_X, SAFE_MAX_X),
        y: clamp(Number(((head.y + endY) * 0.5).toFixed(3)), SAFE_MIN_Y, SAFE_MAX_Y),
      },
      {
        x: clamp(Number((head.x + sway * 1.35).toFixed(3)), SAFE_MIN_X, SAFE_MAX_X),
        y: Number(endY.toFixed(3)),
      },
    ];
  }

  const rightX = head.x + 0.18;
  const endX = rightX <= SAFE_MAX_X ? rightX : clamp(head.x - 0.18, SAFE_MIN_X, SAFE_MAX_X);
  const sway = head.y > 0.5 ? -0.04 : 0.04;
  return [
    {
      x: clamp(Number(((head.x + endX) * 0.5).toFixed(3)), SAFE_MIN_X, SAFE_MAX_X),
      y: clamp(Number((head.y + sway).toFixed(3)), SAFE_MIN_Y, SAFE_MAX_Y),
    },
    {
      x: Number(endX.toFixed(3)),
      y: clamp(Number((head.y + sway * 1.25).toFixed(3)), SAFE_MIN_Y, SAFE_MAX_Y),
    },
  ];
}

function findNearestLineTime(lines: ReadonlyArray<{ timeMs: number }>, targetMs: number): number {
  let best = lines[0]!.timeMs;
  let bestDiff = Math.abs(best - targetMs);
  for (let i = 1; i < lines.length; i += 1) {
    const t = lines[i]!.timeMs;
    const diff = Math.abs(t - targetMs);
    if (diff < bestDiff) {
      best = t;
      bestDiff = diff;
    }
  }
  return best;
}

function formatSubtitle(format: LyricFormat, hasAnalysis: boolean): string {
  switch (format) {
    case 'yrc':
      return hasAnalysis ? '逐字 YRC · 起音吸附编谱' : '逐字 YRC 自动编谱';
    case 'qrc':
      return hasAnalysis ? '逐字 QRC · 起音吸附编谱' : '逐字 QRC 自动编谱';
    case 'elrc':
      return hasAnalysis ? '逐字 eLRC · 起音吸附编谱' : '逐字 eLRC 自动编谱';
    case 'lrc':
      return hasAnalysis ? 'LRC 起音吸附编谱' : 'LRC 自动编谱';
  }
}

function sanitizeSortedTimes(values: readonly number[] | undefined): number[] {
  if (!values || values.length === 0) return [];
  const filtered = values.filter((v) => Number.isFinite(v) && v >= 0);
  filtered.sort((a, b) => a - b);
  return filtered;
}

function pickToneCandidateIndex(
  tokens: readonly string[],
  excludeLast: boolean,
): { index: number; tone: ToneDirection } | null {
  const limit = excludeLast ? tokens.length - 1 : tokens.length;
  if (limit <= 0) return null;
  const center = Math.floor(limit / 2);
  // Scan outward from the middle of the phrase for a strictly verified tone.
  for (let offset = 0; offset < limit; offset += 1) {
    const candidates = offset === 0 ? [center] : [center + offset, center - offset];
    for (const idx of candidates) {
      if (idx < 0 || idx >= limit) continue;
      const tone = getCharTone(tokens[idx]!);
      if (tone !== null) {
        return { index: idx, tone };
      }
    }
  }
  return null;
}

function collectGapBeats(
  pauseStart: number,
  pauseEnd: number,
  bpm: number,
  isMaster: boolean,
  onsets: readonly number[],
  beats: readonly number[],
): number[] {
  const windowStart = pauseStart + 500;
  const windowEnd = pauseEnd - 500;
  if (windowEnd <= windowStart) return [];

  const beatMs = clamp(60_000 / Math.max(40, bpm), 300, 1000);
  const strideMs = isMaster ? beatMs : beatMs * (bpm >= 130 ? 2 : 1.5);
  const minStep = Math.max(320, strideMs * 0.78);

  const chosen: number[] = [];
  if (beats.length > 0) {
    for (const b of beats) {
      if (b < windowStart) continue;
      if (b > windowEnd) break;
      if (chosen.length === 0 || b - chosen[chosen.length - 1]! >= minStep) {
        const snapped = findNearestSorted(onsets, b, 110) ?? b;
        if (snapped >= windowStart && snapped <= windowEnd) {
          chosen.push(Math.round(snapped));
          if (chosen.length >= MAX_GAP_FILL_NOTES) break;
        }
      }
    }
  }

  if (chosen.length === 0) {
    for (let t = windowStart + beatMs * 0.5; t <= windowEnd; t += strideMs) {
      const snapped = snapToAnalysis(t, onsets, beats);
      if (
        snapped >= windowStart &&
        snapped <= windowEnd &&
        (chosen.length === 0 || snapped - chosen[chosen.length - 1]! >= minStep)
      ) {
        chosen.push(snapped);
        if (chosen.length >= MAX_GAP_FILL_NOTES) break;
      }
    }
  }

  return chosen;
}

interface ThemePoint {
  timeMs: number;
  theme: ThemeId;
}

function getThemeAt(timeline: readonly ThemePoint[], timeMs: number): ThemeId {
  let active = timeline[0]!.theme;
  for (let i = 1; i < timeline.length; i += 1) {
    if (timeline[i]!.timeMs <= timeMs) active = timeline[i]!.theme;
    else break;
  }
  return active;
}

function isInsideDuelWindow(
  windows: ReadonlyArray<{ startMs: number; endMs: number }>,
  timeMs: number,
): boolean {
  for (const w of windows) {
    if (timeMs >= w.startMs && timeMs <= w.endMs) return true;
  }
  return false;
}

function attachCommonMetadata(
  note: ChartNote,
  token: string,
  feihuaChar: string | null,
  player: 1 | 2 | 'both' | undefined,
  inDuel: boolean,
): void {
  const initial = getPinyinInitial(token);
  if (
    initial !== null &&
    (note.type === 'tone' || note.type === 'tap' || note.type === 'pingze' || note.type === 'hold')
  ) {
    note.pinyinInitial = initial;
  }
  const semantic = getSemanticTag(token);
  if (semantic !== null) {
    note.semantic = semantic;
  }
  if (feihuaChar !== null && matchesFeihualing(token, feihuaChar)) {
    note.feihuaBonus = true;
  }
  if (player !== undefined) {
    note.player = player;
  }
  if (inDuel) {
    note.duel = true;
  }
}

/**
 * Generates a playable, dynamic PV-style chart from LRC, eLRC, YRC, or QRC lyrics
 * with optional offline audio analysis (onset/beat snapping, chorus switching, gap fills),
 * strict verified Mandarin tones, radical splits, semantic tags, co-op, duel, and 飞花令 support.
 */
export function generateChartFromLrc(lrcText: string, options: LrcChartOptions): ChartData {
  const parsed = parseLyrics(lrcText);
  const lines = parsed.lines;
  if (lines.length === 0) {
    throw new Error('未在歌词文件中解析到有效时间轴');
  }

  const analysis: AudioAnalysis | undefined = options.analysis;
  const onsets = sanitizeSortedTimes(analysis?.onsetsMs);
  const beats = sanitizeSortedTimes(analysis?.beatsMs);
  const chorusCandidates = sanitizeSortedTimes(analysis?.chorusMs);
  const hasAnalysis = analysis !== undefined && (onsets.length > 0 || beats.length > 0 || chorusCandidates.length > 0 || analysis.bpm > 0);

  const isEasy = options.difficulty === 'easy';
  const isMaster = options.difficulty === 'master';
  const mode = options.mode ?? 'solo';
  const isCoop = mode === 'coop';
  const isDuel = mode === 'duel';
  const minNoteGapMs = isMaster
    ? MIN_NOTE_GAP_MASTER_MS
    : isEasy
      ? Math.round(MIN_NOTE_GAP_NORMAL_MS * 1.5)
      : MIN_NOTE_GAP_NORMAL_MS;
  const feihuaChar =
    options.feihuaChar && options.feihuaChar.trim().length > 0
      ? options.feihuaChar.trim()
      : null;

  const title = options.title.trim() || parsed.title || '本地曲目';
  const artist = parsed.artist || '本地导入';
  const bpm =
    options.bpm !== undefined && Number.isFinite(options.bpm) && options.bpm > 0
      ? Math.round(options.bpm)
      : analysis !== undefined && Number.isFinite(analysis.bpm) && analysis.bpm > 0
        ? Math.round(analysis.bpm)
        : 120;

  const lastLineTime = lines[lines.length - 1]!.timeMs;
  const hasAudioDuration = Number.isFinite(options.durationMs) && options.durationMs > 0;
  const durationMs = hasAudioDuration
    ? Math.max(1, Math.round(options.durationMs))
    : Math.max(lastLineTime + 2500, 5000);
  const tailMarginMs = Math.min(200, Math.floor(durationMs * 0.1));
  const maxNoteTimeMs = hasAudioDuration
    ? durationMs <= 200
      ? 0
      : Math.max(0, durationMs - Math.max(150, tailMarginMs))
    : Math.max(0, durationMs - 250);

  const activeLines = hasAudioDuration
    ? lines.filter((line) => line.timeMs <= maxNoteTimeMs)
    : lines;
  const droppedLines = lines.length - activeLines.length;
  if (hasAudioDuration && activeLines.length === 0) {
    throw new LrcDurationMismatchError(
      `LRC 歌词时间轴全部超出音频时长（${formatDuration(durationMs)}），请检查文件是否匹配`,
    );
  }

  const initialTheme: ThemeId = options.initialTheme ?? 'ink';
  const oppositeTheme: ThemeId = initialTheme === 'ink' ? 'glitch' : 'ink';

  const notes: ChartNote[] = [];
  const events: ChartEvent[] = [{ timeMs: 0, type: 'section', label: '引 · 词起' }];
  const themeTimeline: ThemePoint[] = [{ timeMs: 0, theme: initialTheme }];

  if (options.autoSwitchTheme !== false && durationMs >= 16_000) {
    const validChorus = chorusCandidates.filter(
      (t) => t >= 6000 && t <= maxNoteTimeMs - 3000,
    );

    if (validChorus.length > 0) {
      const switchTimes: number[] = [];
      for (const rawT of validChorus) {
        const nearest = findNearestLineTime(activeLines, rawT);
        const switchMs = Math.round(Math.abs(nearest - rawT) <= 2500 ? nearest : rawT);
        if (switchMs < 4000 || switchMs > maxNoteTimeMs - 2000) continue;
        if (switchTimes.length === 0 || switchMs - switchTimes[switchTimes.length - 1]! >= 16_000) {
          switchTimes.push(switchMs);
        }
      }
      let nextTheme: ThemeId = oppositeTheme;
      const labels = ['副歌 · 境转', '间奏 · 归境', '终潮 · 破境', '尾章 · 墨收'];
      for (let s = 0; s < switchTimes.length; s += 1) {
        const switchMs = switchTimes[s]!;
        themeTimeline.push({ timeMs: switchMs, theme: nextTheme });
        events.push(
          { timeMs: switchMs, type: 'theme', theme: nextTheme, transitionMs: 550 },
          { timeMs: switchMs, type: 'section', label: labels[s % labels.length]! },
          { timeMs: switchMs, type: 'fx', fx: 'burst', intensity: 1.0, x: 0.5, y: 0.48 },
          { timeMs: switchMs, type: 'fx', fx: 'shake', intensity: 0.9 },
          { timeMs: switchMs, type: 'camera', zoom: 1.07, durationMs: 420 },
        );
        if (switchMs + 1400 < durationMs - 1000) {
          events.push({ timeMs: switchMs + 1400, type: 'camera', zoom: 1, durationMs: 650 });
        }
        nextTheme = nextTheme === 'ink' ? 'glitch' : 'ink';
      }
    } else if (durationMs >= 20_000) {
      const targetSwitch = durationMs * 0.47;
      const nearest = findNearestLineTime(activeLines, targetSwitch);
      const inBand = nearest >= durationMs * 0.35 && nearest <= durationMs * 0.65;
      const switchMs = Math.round(inBand ? nearest : durationMs * 0.48);
      if (switchMs >= 0 && switchMs <= maxNoteTimeMs) {
        themeTimeline.push({ timeMs: switchMs, theme: oppositeTheme });
        events.push(
          { timeMs: switchMs, type: 'theme', theme: oppositeTheme, transitionMs: 550 },
          { timeMs: switchMs, type: 'section', label: '副歌 · 境转' },
          { timeMs: switchMs, type: 'fx', fx: 'burst', intensity: 1.0, x: 0.5, y: 0.48 },
          { timeMs: switchMs, type: 'fx', fx: 'shake', intensity: 0.9 },
          { timeMs: switchMs, type: 'camera', zoom: 1.06, durationMs: 420 },
        );
        if (switchMs + 1400 < durationMs - 1000) {
          events.push({ timeMs: switchMs + 1400, type: 'camera', zoom: 1, durationMs: 650 });
        }
      }
    }
  }

  if (durationMs >= 40_000 && activeLines.length >= 6) {
    const outroTime = findNearestLineTime(activeLines, durationMs * 0.84);
    if (outroTime > durationMs * 0.68 && outroTime <= maxNoteTimeMs && outroTime < durationMs - 2000) {
      events.push({ timeMs: outroTime, type: 'section', label: '尾声 · 余韵' });
    }
  }

  // Periodic duel windows when generating directly for duel mode.
  const duelWindows: Array<{ startMs: number; endMs: number }> = [];
  if (isDuel && durationMs >= 20_000) {
    const duelLabels = ['争词 · 抢韵', '争词 · 夺魁', '争词 · 破阵'];
    let duelIdx = 0;
    for (let t = Math.max(12_000, Math.round(durationMs * 0.25)); t + 5000 < maxNoteTimeMs; t += 20_000) {
      const startMs = Math.round(findNearestLineTime(activeLines, t));
      const duelDur = Math.min(4800, maxNoteTimeMs - startMs);
      if (duelDur < 2800) continue;
      if (duelWindows.length > 0 && startMs < duelWindows[duelWindows.length - 1]!.endMs + 8000) {
        continue;
      }
      duelWindows.push({ startMs, endMs: startMs + duelDur });
      events.push({
        timeMs: startMs,
        type: 'duel',
        durationMs: duelDur,
        label: duelLabels[duelIdx % duelLabels.length]!,
      });
      duelIdx += 1;
    }
  }

  // Identify the longest instrumental pause to reserve a single dramatic mash when using analysis.
  let longestPauseIdx = -1;
  let longestPauseMs = 0;
  for (let i = 0; i < activeLines.length - 1; i += 1) {
    const gap = activeLines[i + 1]!.timeMs - activeLines[i]!.timeMs;
    if (gap > longestPauseMs) {
      longestPauseMs = gap;
      longestPauseIdx = i;
    }
  }

  let noteSeq = 0;
  let handToggle = 0;
  let verticalIdx = 0;
  let horizontalIdx = 0;
  let playableLineCount = 0;
  let accentCounter = 0;
  let gapMarkCounter = 0;
  let lastSplitLine = -10;
  let lastCorruptLine = -10;
  let lastMashMs = -Infinity;
  let lastOccupiedEndMs = -minNoteGapMs;
  let masterSplitToggle = 0;

  const nextHand = (): KeyHint => {
    const key: KeyHint = handToggle % 2 === 0 ? 'F' : 'J';
    handToggle += 1;
    return key;
  };

  for (let i = 0; i < activeLines.length; i += 1) {
    const line = activeLines[i]!;
    const lineId = `lrc-line-${i + 1}`;
    const hasNextLine = i + 1 < activeLines.length;
    const nextLineTime = hasNextLine
      ? activeLines[i + 1]!.timeMs
      : hasAudioDuration
        ? durationMs
        : durationMs - 450;
    const orientation: LayoutOrientation = i % 2 === 0 ? 'vertical' : 'horizontal';
    const linePlayer: 1 | 2 | undefined = isCoop ? ((i % 2 === 0 ? 1 : 2) as 1 | 2) : undefined;

    const expandedTimed =
      line.tokens && line.tokens.length > 0 ? expandTimedTokens(line.tokens, line.endMs) : null;
    const rawTokens = expandedTimed ? expandedTimed.map((t) => t.text) : tokenizeLyric(line.text);

    const startMs = Math.max(line.timeMs, lastOccupiedEndMs + minNoteGapMs);
    const hardLineEnd = hasNextLine
      ? Math.min(nextLineTime - 220, hasAudioDuration ? maxNoteTimeMs : durationMs - 300)
      : hasAudioDuration
        ? maxNoteTimeMs
        : Math.min(nextLineTime - 220, durationMs - 300);
    const gapToNext = nextLineTime - line.timeMs;

    const rawLyricEndMs = Math.max(
      line.timeMs + 400,
      Math.min(
        line.endMs !== undefined && line.endMs > line.timeMs
          ? Math.min(line.endMs + 180, nextLineTime > line.timeMs + 120 ? nextLineTime - 60 : durationMs)
          : nextLineTime > line.timeMs + 120
            ? nextLineTime - 80
            : line.timeMs + 400,
        line.timeMs + Math.max(1200, Math.min(gapToNext, rawTokens.length * 420 + 600)),
        durationMs,
      ),
    );
    const lyricEndMs = clamp(rawLyricEndMs, line.timeMs, durationMs);

    events.push({
      timeMs: line.timeMs,
      type: 'lyric',
      lineId,
      text: line.text,
      endTimeMs: lyricEndMs,
      orientation,
    });

    if (rawTokens.length === 0 || (!expandedTimed && startMs > hardLineEnd)) {
      continue;
    }

    const hasLatin = rawTokens.some((tok) => tok.length > 1);
    const maxByLayout = orientation === 'vertical' ? 6 : hasLatin ? 5 : 8;

    let tokens: string[];
    let noteTimes: number[];
    let tokenEnds: Array<number | undefined>;
    let basePositions: Vec2[];

    if (expandedTimed && expandedTimed.length > 0) {
      // Exact per-token timings from eLRC / YRC / QRC, min-gap protected.
      const filtered: ExpandedToken[] = [];
      let cursor = lastOccupiedEndMs;
      for (const et of expandedTimed) {
        const clampedStart = clamp(Math.round(et.startMs), 0, maxNoteTimeMs);
        const safeStart = Math.max(clampedStart, cursor + minNoteGapMs);
        if (safeStart > hardLineEnd) continue;
        // Skip if pushing forward collided past the next timed token.
        filtered.push({
          text: et.text,
          startMs: safeStart,
          endMs: et.endMs !== undefined ? Math.min(Math.round(et.endMs), maxNoteTimeMs) : undefined,
        });
        cursor = safeStart;
      }
      if (filtered.length === 0) continue;

      tokens = filtered.map((t) => t.text);
      noteTimes = filtered.map((t) => t.startMs);
      tokenEnds = filtered.map((t) => t.endMs);

      // Wrap long timed lines cleanly across adjacent columns/rows.
      basePositions = [];
      for (let off = 0; off < tokens.length; off += maxByLayout) {
        const slice = tokens.slice(off, off + maxByLayout);
        const trackIdx = orientation === 'vertical' ? verticalIdx++ : horizontalIdx++;
        basePositions.push(...layoutPositions(slice.length, orientation, trackIdx, slice));
      }
    } else {
      const availableSpan = Math.max(0, hardLineEnd - startMs);
      const singingSpan = Math.min(availableSpan, Math.max(700, rawTokens.length * 360));
      const maxByTime = Math.max(1, Math.floor(availableSpan / minNoteGapMs) + 1);
      const targetCount = Math.min(rawTokens.length, maxByLayout, maxByTime);
      tokens = sampleEvenly(rawTokens, targetCount);
      tokenEnds = tokens.map(() => undefined);

      const trackIdx = orientation === 'vertical' ? verticalIdx++ : horizontalIdx++;
      basePositions = layoutPositions(tokens.length, orientation, trackIdx, tokens);

      noteTimes = [];
      if (tokens.length === 1) {
        const raw = hasAnalysis ? snapToAnalysis(startMs, onsets, beats) : Math.round(startMs);
        noteTimes.push(clamp(Math.max(raw, lastOccupiedEndMs + minNoteGapMs), 0, hardLineEnd));
      } else {
        const effectiveSpan = Math.max(singingSpan, minNoteGapMs * (tokens.length - 1));
        const clampedSpan = Math.min(effectiveSpan, availableSpan);
        const step = clampedSpan / (tokens.length - 1);
        for (let k = 0; k < tokens.length; k += 1) {
          const prevT = k === 0 ? lastOccupiedEndMs : noteTimes[k - 1]!;
          const idealT = startMs + k * step;
          const snapped = hasAnalysis ? snapToAnalysis(idealT, onsets, beats) : Math.round(idealT);
          const minAllowed = prevT + minNoteGapMs;
          const remainingCount = tokens.length - 1 - k;
          const maxAllowed = Math.max(minAllowed, hardLineEnd - remainingCount * minNoteGapMs);
          noteTimes.push(clamp(snapped, minAllowed, maxAllowed));
        }
      }
    }

    playableLineCount += 1;
    const toneEvery = isMaster ? 2 : isEasy ? 4 : 3;
    const tonePick =
      playableLineCount % toneEvery === 0 && tokens.length >= 2
        ? pickToneCandidateIndex(tokens, tokens.length >= 3)
        : null;

    // Optional master pingze highlight on non-tone lines.
    const pingzePick =
      isMaster && tonePick === null && playableLineCount % 3 === 1 && tokens.length >= 3
        ? pickToneCandidateIndex(tokens, true)
        : null;

    let lineSpecialUsed = false;
    let lineLastEndMs = lastOccupiedEndMs;
    const splitCooldown = isMaster ? 2 : isEasy ? 6 : 4;
    const corruptCooldown = isMaster ? 3 : 5;

    for (let k = 0; k < tokens.length; k += 1) {
      const token = tokens[k]!;
      const timeMs = noteTimes[k]!;
      if (timeMs > maxNoteTimeMs) break;
      if (timeMs < lineLastEndMs + Math.min(minNoteGapMs, 110)) continue;

      const isLast = k === tokens.length - 1;
      const nextEventMs = isLast ? nextLineTime : noteTimes[k + 1]!;
      const gapAfterMs = nextEventMs - timeMs;
      const theme = getThemeAt(themeTimeline, timeMs);
      const inDuel = isDuel && isInsideDuelWindow(duelWindows, timeMs);
      const pos = avoidRecentOverlap(basePositions[k]!, timeMs, notes);
      noteSeq += 1;
      const id = `lrc-n-${noteSeq}`;

      // 1. Timed per-token hold (eLRC/YRC/QRC >= 480ms)
      const tokEnd = tokenEnds[k];
      const timedDur = tokEnd !== undefined ? tokEnd - timeMs : 0;
      const maxSafeHoldDur = Math.min(
        gapAfterMs - 160,
        durationMs - END_TAIL_BUFFER_MS - timeMs,
      );
      if (expandedTimed && timedDur >= MIN_TIMED_HOLD_MS && maxSafeHoldDur >= MIN_HOLD_DURATION_MS) {
        const holdDur = Math.round(clamp(Math.min(timedDur, maxSafeHoldDur), MIN_HOLD_DURATION_MS, 2000));
        const holdNote: ChartNote = {
          id,
          timeMs,
          type: 'hold',
          text: token,
          x: pos.x,
          y: pos.y,
          keyHint: nextHand(),
          durationMs: holdDur,
          path: buildClampedHoldPath(pos, orientation),
          lineId,
          orientation,
        };
        if (isMaster && holdDur >= 750) holdNote.releaseTip = 'release';
        attachCommonMetadata(holdNote, token, feihuaChar, linePlayer, inDuel);
        notes.push(holdNote);
        lineLastEndMs = timeMs + holdDur;
        continue;
      }

      // 2. End-of-line trailing hold for line-level LRC (or long-gap last timed token)
      const remainingAfterNote = nextLineTime - timeMs;
      const holdCandidate =
        isLast &&
        remainingAfterNote >= MIN_HOLD_GAP_MS &&
        (hasAudioDuration || timeMs + 650 < durationMs - 300);
      const holdDur = holdCandidate
        ? Math.min(
            Math.round(
              clamp(Math.min(remainingAfterNote * 0.45, remainingAfterNote - 360), 460, 1200),
            ),
            durationMs - END_TAIL_BUFFER_MS - timeMs,
          )
        : 0;
      if (holdCandidate && holdDur >= MIN_HOLD_DURATION_MS) {
        const holdNote: ChartNote = {
          id,
          timeMs,
          type: 'hold',
          text: token,
          x: pos.x,
          y: pos.y,
          keyHint: nextHand(),
          durationMs: holdDur,
          path: buildClampedHoldPath(pos, orientation),
          lineId,
          orientation,
        };
        if (isMaster && holdDur >= 750) holdNote.releaseTip = 'release';
        attachCommonMetadata(holdNote, token, feihuaChar, linePlayer, inDuel);
        notes.push(holdNote);
        lineLastEndMs = timeMs + holdDur;
        continue;
      }

      // 3. Strictly verified Mandarin tone note (NO polyphones, NO % 4 fallback!)
      if (tonePick !== null && k === tonePick.index) {
        const toneNote: ChartNote = {
          id,
          timeMs,
          type: 'tone',
          text: token,
          x: pos.x,
          y: pos.y,
          tone: tonePick.tone,
          scale: 1.15,
          lineId,
          orientation,
        };
        attachCommonMetadata(toneNote, token, feihuaChar, linePlayer, inDuel);
        notes.push(toneNote);
        lineLastEndMs = timeMs;
        continue;
      }

      // 4. Master-mode verified pingze highlight
      if (pingzePick !== null && k === pingzePick.index) {
        const pzNote: ChartNote = {
          id,
          timeMs,
          type: 'pingze',
          text: token,
          x: pos.x,
          y: pos.y,
          tone: pingzePick.tone,
          polarity: pingzePick.tone <= 2 ? 'ping' : 'ze',
          scale: 1.12,
          lineId,
          orientation,
        };
        attachCommonMetadata(pzNote, token, feihuaChar, linePlayer, inDuel);
        notes.push(pzNote);
        lineLastEndMs = timeMs;
        continue;
      }

      // 5. Tasteful radical fuse/split enrichment (skip very first line)
      const isHighlightSlot = k === 0 || k === Math.floor(tokens.length / 2) || isLast;
      if (
        !lineSpecialUsed &&
        playableLineCount >= 2 &&
        isHighlightSlot &&
        playableLineCount - lastSplitLine >= splitCooldown &&
        token.length === 1
      ) {
        const sp = splitChar(token);
        if (sp && (isEasy ? sp.structure === 'lr' : isMaster || sp.structure !== 'tri')) {
          const wantSplit =
            !isEasy && (theme === 'glitch' || (isMaster && masterSplitToggle++ % 2 === 1));
          const stepMs = isMaster ? 160 : 200;
          const neededGap = wantSplit ? (sp.parts.length - 1) * stepMs + 260 : 280;
          if (gapAfterMs >= neededGap) {
            const specialNote: ChartNote = wantSplit
              ? {
                  id,
                  timeMs,
                  type: 'split',
                  text: token,
                  x: pos.x,
                  y: pos.y,
                  parts: sp.parts,
                  structure: sp.structure,
                  stepMs,
                  scale: 1.22,
                  fx: ['slash'],
                  lineId,
                  orientation,
                }
              : {
                  id,
                  timeMs,
                  type: 'fuse',
                  text: token,
                  x: pos.x,
                  y: pos.y,
                  parts: sp.parts,
                  structure: sp.structure,
                  scale: 1.22,
                  fx: ['burst'],
                  lineId,
                  orientation,
                };
            attachCommonMetadata(
              specialNote,
              token,
              feihuaChar,
              isCoop && specialNote.type === 'fuse' ? 'both' : linePlayer,
              inDuel,
            );
            notes.push(specialNote);
            lineSpecialUsed = true;
            lastSplitLine = playableLineCount;
            lineLastEndMs = wantSplit ? timeMs + (sp.parts.length - 1) * stepMs : timeMs;
            continue;
          }
        }
      }

      // 6. Glitch-section corrupt (勘误字) enrichment
      if (
        !isEasy &&
        !lineSpecialUsed &&
        theme === 'glitch' &&
        playableLineCount >= 3 &&
        isHighlightSlot &&
        playableLineCount - lastCorruptLine >= corruptCooldown &&
        token.length === 1 &&
        timeMs - lineLastEndMs >= 320 &&
        gapAfterMs >= 380
      ) {
        const corruptNote: ChartNote = {
          id,
          timeMs,
          type: 'corrupt',
          text: token,
          corruptText: getCorruptGlyph(token),
          x: pos.x,
          y: pos.y,
          keyHint: 'SPACE',
          scale: 1.2,
          fx: ['glitchBurst'],
          lineId,
          orientation,
        };
        attachCommonMetadata(corruptNote, token, feihuaChar, linePlayer, inDuel);
        notes.push(corruptNote);
        lineSpecialUsed = true;
        lastCorruptLine = playableLineCount;
        lineLastEndMs = timeMs;
        continue;
      }

      // 7. Standard tap note (with subtle scramble on dramatic glitch beats)
      const tapNote: ChartNote = {
        id,
        timeMs,
        type: 'tap',
        text: token,
        x: pos.x,
        y: pos.y,
        keyHint: nextHand(),
        lineId,
        orientation,
      };
      if (theme === 'glitch' && k === 0 && (isMaster || playableLineCount % 3 === 0)) {
        tapNote.scrambleOnApproach = true;
      }
      attachCommonMetadata(tapNote, token, feihuaChar, linePlayer, inDuel);
      notes.push(tapNote);
      lineLastEndMs = timeMs;
    }

    lastOccupiedEndMs = lineLastEndMs;

    // 8. Instrumental pause filling
    if (hasNextLine) {
      const pauseStart = lastOccupiedEndMs;
      const pauseEnd = nextLineTime;
      const pauseMs = pauseEnd - pauseStart;
      const pauseMid = (pauseStart + pauseEnd) * 0.5;
      const pauseLimit = hasAudioDuration ? maxNoteTimeMs : durationMs - 300;
      const theme = getThemeAt(themeTimeline, pauseMid);
      const nearMidpoint = pauseMid >= durationMs * 0.35 && pauseMid <= durationMs * 0.72;

      const allowMash =
        pauseEnd <= pauseLimit &&
        pauseMid - lastMashMs >= 45_000 &&
        ((pauseMs >= MIN_MASH_PAUSE_MS && nearMidpoint) ||
          (hasAnalysis && i === longestPauseIdx && pauseMs >= MIN_ANALYSIS_MASH_PAUSE_MS));

      if (allowMash) {
        const rawMashDur = 1600;
        const mashStart = hasAnalysis
          ? snapToAnalysis(pauseMid - rawMashDur * 0.5, onsets, beats)
          : Math.round(pauseMid - rawMashDur * 0.5);
        const mashDur = hasAudioDuration
          ? Math.min(rawMashDur, durationMs - END_TAIL_BUFFER_MS - mashStart)
          : rawMashDur;
        if (
          mashStart <= maxNoteTimeMs &&
          mashDur >= MIN_MASH_DURATION_MS &&
          mashStart >= pauseStart + 700 &&
          mashStart + mashDur + 400 <= pauseEnd
        ) {
          noteSeq += 1;
          const pos = avoidRecentOverlap({ x: 0.5, y: 0.48 }, mashStart, notes);
          const mashNote: ChartNote = {
            id: `lrc-n-${noteSeq}`,
            timeMs: mashStart,
            type: 'mash',
            text: isMaster ? '破境' : '连',
            x: pos.x,
            y: pos.y,
            durationMs: mashDur,
            targetHits: isMaster ? 10 : 8,
            mashMode: isMaster ? 'chargeSeq' : 'rapid',
            scale: 1.5,
            fx: ['burst', 'shake'],
          };
          if (isCoop) mashNote.player = 'both';
          if (isDuel && isInsideDuelWindow(duelWindows, mashStart)) mashNote.duel = true;
          notes.push(mashNote);
          lastOccupiedEndMs = mashStart + mashDur + 220;
          lastMashMs = pauseMid;
        }
      } else if (hasAnalysis && pauseMs >= MIN_ANALYSIS_PAUSE_MS && pauseEnd <= pauseLimit) {
        const gapTimes = collectGapBeats(pauseStart, pauseEnd, bpm, isMaster, onsets, beats);
        const marks = theme === 'glitch' ? GLITCH_GAP_MARKS : INK_GAP_MARKS;
        const gapCount = gapTimes.length;
        for (let g = 0; g < gapCount; g += 1) {
          const gt = gapTimes[g]!;
          if (gt > maxNoteTimeMs) break;
          const frac = gapCount === 1 ? 0.5 : g / (gapCount - 1);
          const gx = clamp(Number((0.28 + frac * 0.44).toFixed(3)), SAFE_MIN_X, SAFE_MAX_X);
          const gy = clamp(Number((0.48 - Math.sin(frac * Math.PI) * 0.08).toFixed(3)), SAFE_MIN_Y, SAFE_MAX_Y);
          const pos = avoidRecentOverlap({ x: gx, y: gy }, gt, notes);
          const isStrong = g === gapCount - 1 || (gapCount >= 4 && g === 0);
          noteSeq += 1;
          const glyph = marks[gapMarkCounter++ % marks.length]!;
          const gapNote: ChartNote = {
            id: `lrc-n-${noteSeq}`,
            timeMs: gt,
            type: 'tap',
            text: glyph,
            x: pos.x,
            y: pos.y,
            keyHint: isStrong ? 'SPACE' : nextHand(),
            accent: isStrong || undefined,
            scale: isStrong ? 1.25 : 1.0,
            fx: isStrong ? ['burst', theme === 'glitch' ? 'glitchBurst' : 'inkSplatter'] : undefined,
          };
          if (isCoop) gapNote.player = isStrong ? 'both' : ((g % 2 === 0 ? 1 : 2) as 1 | 2);
          if (isDuel && isInsideDuelWindow(duelWindows, gt)) gapNote.duel = true;
          notes.push(gapNote);
          lastOccupiedEndMs = gt;
        }
      } else if (pauseMs >= MIN_ACCENT_PAUSE_MS && pauseEnd <= pauseLimit) {
        const accentTime = Math.round(pauseMid);
        if (
          accentTime <= maxNoteTimeMs &&
          accentTime >= pauseStart + 600 &&
          accentTime <= pauseEnd - 600
        ) {
          noteSeq += 1;
          const pos = avoidRecentOverlap({ x: 0.5, y: 0.48 }, accentTime, notes);
          const accentNote: ChartNote = {
            id: `lrc-n-${noteSeq}`,
            timeMs: accentTime,
            type: 'tap',
            text: ACCENT_MARKS[accentCounter++ % ACCENT_MARKS.length]!,
            x: pos.x,
            y: pos.y,
            keyHint: 'SPACE',
            accent: true,
            scale: 1.3,
            fx: ['burst', 'shake'],
          };
          if (isCoop) accentNote.player = 'both';
          if (isDuel && isInsideDuelWindow(duelWindows, accentTime)) accentNote.duel = true;
          notes.push(accentNote);
          lastOccupiedEndMs = accentTime;
        }
      }
    }
  }

  if (notes.length === 0) {
    const fallbackTime = hasAudioDuration
      ? Math.min(Math.max(1200, activeLines[0]!.timeMs), maxNoteTimeMs)
      : Math.min(Math.max(1200, activeLines[0]!.timeMs), durationMs - 500);
    if (hasAudioDuration && (fallbackTime < 0 || fallbackTime > maxNoteTimeMs || durationMs < 150)) {
      throw new LrcDurationMismatchError(
        `LRC 歌词时间轴全部超出音频时长（${formatDuration(durationMs)}），请检查文件是否匹配`,
      );
    }
    notes.push({
      id: 'lrc-n-1',
      timeMs: Math.max(0, fallbackTime),
      type: 'tap',
      text: '拍',
      x: 0.5,
      y: 0.48,
      keyHint: 'SPACE',
      accent: true,
      fx: ['burst'],
    });
  }

  if (hasAudioDuration && droppedLines > 0) {
    options.onWarning?.(`已忽略 ${droppedLines} 句超出音频时长（${formatDuration(durationMs)}）的歌词`);
  }

  return validateChart({
    version: 1,
    meta: {
      id: `local-${title}`,
      title,
      subtitle: formatSubtitle(parsed.format, hasAnalysis),
      artist,
      bpm,
      durationMs,
      approachMs: isMaster ? 940 : isEasy ? 1360 : 1100,
      initialTheme,
      difficulty: isMaster ? '大师 · Auto' : isEasy ? '入门 · Auto' : '自由 · Auto',
      difficultyTier: isCoop ? 'coop' : isMaster ? 'master' : isEasy ? 'easy' : 'normal',
      audioSource: 'local',
    },
    notes,
    events,
  });
}
