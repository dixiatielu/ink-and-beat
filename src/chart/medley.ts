import { getDailyFeihuaChar, matchesFeihualing } from './chineseDict';
import { CHIXIA_BPM, SAIBO_BPM, createBuiltInChart } from './extraCharts';
import { DEMO_BPM } from './demoChart';
import type { ChartData, ChartDifficulty, ChartEvent, ChartNote, SynthTrackId, ThemeId } from './types';
import { validateChart } from './validator';

export interface MedleySegment {
  songId: SynthTrackId;
  title: string;
  srcStartMs: number;
  srcEndMs: number;
  destStartMs: number;
}

export interface MedleyBundle {
  chart: ChartData;
  segments: MedleySegment[];
  feihuaChar: string;
}

const MEDLEY_GAP_MS = 600;
const FIRST_SLICE_LEAD_MARGIN_MS = 900;
const SLICE_LEAD_MARGIN_MS = 220;
const SLICE_TAIL_MARGIN_MS = 240;

interface SliceWindow {
  startMs: number;
  endMs: number;
}

function beatRange(bpm: number, startBeat: number, endBeat: number): SliceWindow {
  const beatMs = 60000 / bpm;
  return {
    startMs: Math.round(startBeat * beatMs),
    endMs: Math.round(endBeat * beatMs),
  };
}

/** Exact bar-boundary ~18.6–19.3s highlight candidates for each built-in track. */
const CANDIDATE_WINDOWS: Record<SynthTrackId, readonly SliceWindow[]> = {
  moren: [
    beatRange(DEMO_BPM, 16, 56), // bars 5–14 (18750ms)
    beatRange(DEMO_BPM, 32, 72), // bars 9–18 (18750ms)
    beatRange(DEMO_BPM, 40, 80), // bars 11–20 (18750ms)
    beatRange(DEMO_BPM, 48, 88), // bars 13–22 (18750ms)
  ],
  chixia: [
    beatRange(CHIXIA_BPM, 16, 52), // bars 5–13 (19286ms)
    beatRange(CHIXIA_BPM, 32, 68), // bars 9–17 (19286ms)
    beatRange(CHIXIA_BPM, 44, 80), // bars 12–20 (19286ms)
    beatRange(CHIXIA_BPM, 48, 84), // bars 13–21 (19286ms)
  ],
  saibo: [
    beatRange(SAIBO_BPM, 16, 60), // bars 5–15 (18591ms)
    beatRange(SAIBO_BPM, 32, 76), // bars 9–19 (18592ms)
    beatRange(SAIBO_BPM, 40, 84), // bars 11–21 (18592ms)
    beatRange(SAIBO_BPM, 48, 92), // bars 13–23 (18591ms)
  ],
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function firstChar(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const cp = trimmed.codePointAt(0);
  return cp === undefined ? '' : String.fromCodePoint(cp);
}

function noteActiveSpan(note: ChartNote): { startMs: number; endMs: number } {
  if (note.type === 'charge') {
    return {
      startMs: note.timeMs - (note.chargeMs ?? 300),
      endMs: note.timeMs,
    };
  }
  if (note.type === 'hold' || note.type === 'mash') {
    return {
      startMs: note.timeMs,
      endMs: note.timeMs + (note.durationMs ?? 500),
    };
  }
  if (note.type === 'split') {
    const steps = Math.max(0, (note.parts?.length ?? 2) - 1);
    return { startMs: note.timeMs, endMs: note.timeMs + steps * (note.stepMs ?? 180) };
  }
  if (note.type === 'gliss') {
    const steps = Math.max(0, (note.toneSeq?.length ?? 2) - 1);
    return { startMs: note.timeMs, endMs: note.timeMs + steps * (note.stepMs ?? 180) };
  }
  return { startMs: note.timeMs, endMs: note.timeMs };
}

interface BranchPick {
  choiceNoteId: string;
  pickedId: string;
  pickedText: string;
  pickedTheme?: ThemeId;
}

/**
 * Resolves every `choice` note in `chart` to a single deterministic branch ID,
 * preferring the branch with more `feihuaChar` matches inside `[startMs, endMs]`.
 */
function pickBranchesForSlice(
  chart: ChartData,
  startMs: number,
  endMs: number,
  feihuaChar: string,
  rng: () => number,
): { keptBranchIds: Set<string>; picks: Map<string, BranchPick> } {
  const keptBranchIds = new Set<string>();
  const picks = new Map<string, BranchPick>();

  for (const note of chart.notes) {
    if (note.type !== 'choice' || !note.branches || note.branches.length === 0) continue;
    let best = note.branches[0]!;
    let bestScore = -1;
    for (const branch of note.branches) {
      let score = 0;
      for (const n of chart.notes) {
        if (n.branchId === branch.id && n.timeMs >= startMs && n.timeMs <= endMs) {
          if (matchesFeihualing(n.text, feihuaChar)) score += 10;
          score += 0.1;
        }
      }
      score += rng() * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = branch;
      }
    }
    keptBranchIds.add(best.id);
    picks.set(note.id, {
      choiceNoteId: note.id,
      pickedId: best.id,
      pickedText: best.text,
      pickedTheme: best.theme,
    });
  }

  return { keptBranchIds, picks };
}

function resolveThemeAt(
  chart: ChartData,
  timeMs: number,
  keptBranchIds: ReadonlySet<string>,
  picks: ReadonlyMap<string, BranchPick>,
): ThemeId {
  const changes: Array<{ timeMs: number; theme: ThemeId }> = [];
  for (const note of chart.notes) {
    if (note.type === 'choice' && note.timeMs <= timeMs) {
      const pick = picks.get(note.id);
      if (pick?.pickedTheme) {
        changes.push({ timeMs: note.timeMs, theme: pick.pickedTheme });
      }
    }
  }
  for (const ev of chart.events) {
    if (ev.type !== 'theme' || ev.timeMs > timeMs) continue;
    if (ev.branchId !== undefined && !keptBranchIds.has(ev.branchId)) continue;
    changes.push({ timeMs: ev.timeMs, theme: ev.theme });
  }
  changes.sort((a, b) => a.timeMs - b.timeMs);

  let active = chart.meta.initialTheme;
  for (const ch of changes) {
    active = ch.theme;
  }
  return active;
}

function chooseBestWindow(
  chart: ChartData,
  windows: readonly SliceWindow[],
  feihuaChar: string,
  rng: () => number,
): SliceWindow {
  let best = windows[0]!;
  let bestScore = -1;
  for (const win of windows) {
    let matches = 0;
    let total = 0;
    for (const note of chart.notes) {
      if (note.inner || note.type === 'rest') continue;
      if (note.timeMs >= win.startMs && note.timeMs <= win.endMs) {
        total += 1;
        if (matchesFeihualing(note.text, feihuaChar)) matches += 1;
      }
    }
    // Favor windows rich in 飞花令 matches while staying lively and seed-varied.
    const score = matches * 4 + Math.min(total, 50) * 0.1 + rng() * 3.5;
    if (score > bestScore) {
      bestScore = score;
      best = win;
    }
  }
  return best;
}

function cloneShiftedEvent(
  ev: ChartEvent,
  offsetMs: number,
  srcEndMs: number,
  prefix: string,
): ChartEvent | null {
  const shiftedTime = Math.max(0, ev.timeMs + offsetMs);
  const shiftedSliceEnd = srcEndMs + offsetMs;

  switch (ev.type) {
    case 'branchEnd':
      return null;
    case 'theme':
      return {
        timeMs: shiftedTime,
        type: 'theme',
        theme: ev.theme,
        ...(ev.transitionMs !== undefined ? { transitionMs: ev.transitionMs } : {}),
      };
    case 'fx':
      return {
        timeMs: shiftedTime,
        type: 'fx',
        fx: ev.fx,
        ...(ev.intensity !== undefined ? { intensity: ev.intensity } : {}),
        ...(ev.x !== undefined ? { x: ev.x } : {}),
        ...(ev.y !== undefined ? { y: ev.y } : {}),
      };
    case 'section':
      return {
        timeMs: shiftedTime,
        type: 'section',
        label: ev.label,
      };
    case 'lyric': {
      const clampedEnd = Math.min(ev.endTimeMs + offsetMs, shiftedSliceEnd);
      if (clampedEnd - shiftedTime < 120) return null;
      return {
        timeMs: shiftedTime,
        type: 'lyric',
        lineId: `${prefix}${ev.lineId}`,
        text: ev.text,
        endTimeMs: clampedEnd,
        ...(ev.orientation !== undefined ? { orientation: ev.orientation } : {}),
      };
    }
    case 'camera':
      return {
        timeMs: shiftedTime,
        type: 'camera',
        ...(ev.x !== undefined ? { x: ev.x } : {}),
        ...(ev.y !== undefined ? { y: ev.y } : {}),
        ...(ev.zoom !== undefined ? { zoom: ev.zoom } : {}),
        ...(ev.rotationDeg !== undefined ? { rotationDeg: ev.rotationDeg } : {}),
        ...(ev.durationMs !== undefined ? { durationMs: ev.durationMs } : {}),
      };
    case 'duel': {
      const clampedDur = Math.min(ev.durationMs, shiftedSliceEnd - shiftedTime - 200);
      if (clampedDur < 1200) return null;
      return {
        timeMs: shiftedTime,
        type: 'duel',
        durationMs: clampedDur,
        ...(ev.label !== undefined ? { label: ev.label } : {}),
      };
    }
  }
}

/**
 * Generates a 3-segment 「飞花令」 medley stitching one ~18.6–19.3s bar-aligned
 * highlight slice each from `moren`, `chixia`, and `saibo` with a 600ms breathing gap.
 * Open branches are deterministically resolved and flattened so no branch spans a join,
 * clipped boundary notes are dropped, and all `feihuaChar`-matching notes get `feihuaBonus: true`.
 */
export function createFeihualingMedley(
  feihuaChar?: string,
  difficulty: ChartDifficulty = 'normal',
  seed?: number,
): MedleyBundle {
  const resolvedChar =
    feihuaChar && firstChar(feihuaChar) ? firstChar(feihuaChar) : getDailyFeihuaChar();
  const effectiveSeed =
    seed !== undefined && Number.isFinite(seed)
      ? Math.trunc(seed) >>> 0
      : hashSeed(`${resolvedChar}|${difficulty}`);
  const rng = createRng(effectiveSeed);

  // Shuffle the 3 built-in tracks deterministically (Fisher-Yates).
  const order: SynthTrackId[] = ['moren', 'chixia', 'saibo'];
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = order[i]!;
    order[i] = order[j]!;
    order[j] = tmp;
  }

  const segments: MedleySegment[] = [];
  const mergedNotes: ChartNote[] = [];
  const mergedEvents: ChartEvent[] = [];

  let destCursorMs = 0;
  let initialTheme: ThemeId = 'ink';
  let firstBpm = DEMO_BPM;
  let firstApproachMs = difficulty === 'master' ? 920 : difficulty === 'easy' ? 1350 : 1080;

  for (let segIdx = 0; segIdx < order.length; segIdx += 1) {
    const songId = order[segIdx]!;
    const srcChart = createBuiltInChart(songId, difficulty);
    const win = chooseBestWindow(srcChart, CANDIDATE_WINDOWS[songId], resolvedChar, rng);
    const srcStartMs = Math.max(0, win.startMs);
    const srcEndMs = Math.min(srcChart.meta.durationMs, win.endMs);
    const destStartMs = destCursorMs;
    const offsetMs = destStartMs - srcStartMs;
    const prefix = `m${segIdx + 1}-`;

    const { keptBranchIds, picks } = pickBranchesForSlice(
      srcChart,
      srcStartMs,
      srcEndMs,
      resolvedChar,
      rng,
    );
    const segTheme = resolveThemeAt(srcChart, srcStartMs, keptBranchIds, picks);

    if (segIdx === 0) {
      initialTheme = segTheme;
      firstBpm = srcChart.meta.bpm;
      firstApproachMs = srcChart.meta.approachMs ?? firstApproachMs;
    }

    segments.push({
      songId,
      title: srcChart.meta.title,
      srcStartMs,
      srcEndMs,
      destStartMs,
    });

    // Segment join events (theme, section header, camera pulse, burst on joins)
    mergedEvents.push(
      {
        timeMs: destStartMs,
        type: 'theme',
        theme: segTheme,
        transitionMs: segIdx === 0 ? 0 : 450,
      },
      {
        timeMs: destStartMs,
        type: 'section',
        label: `令「${resolvedChar}」 · ${segIdx + 1}/3 ${srcChart.meta.title}`,
      },
      {
        timeMs: destStartMs,
        type: 'camera',
        x: 0,
        y: 0,
        zoom: segIdx === 0 ? 1.0 : 1.06,
        rotationDeg: 0,
        durationMs: segIdx === 0 ? 400 : 360,
      },
    );
    if (segIdx > 0) {
      mergedEvents.push(
        { timeMs: destStartMs, type: 'fx', fx: 'burst', intensity: 1.0, x: 0.5, y: 0.48 },
        { timeMs: destStartMs + 520, type: 'camera', x: 0, y: 0, zoom: 1.0, rotationDeg: 0, durationMs: 550 },
      );
    }

    // Copy & shift notes that fit cleanly inside [srcStartMs + lead, srcEndMs - tail]
    const leadMargin = segIdx === 0 ? FIRST_SLICE_LEAD_MARGIN_MS : SLICE_LEAD_MARGIN_MS;
    for (const note of srcChart.notes) {
      if (note.branchId !== undefined && !keptBranchIds.has(note.branchId)) continue;
      const span = noteActiveSpan(note);
      if (span.startMs < srcStartMs + leadMargin) continue;
      if (span.endMs > srcEndMs - SLICE_TAIL_MARGIN_MS) continue;

      if (note.type === 'choice') {
        // Flatten choice into a punchy accent tap of the chosen branch glyph.
        const pick = picks.get(note.id);
        const text = pick?.pickedText ?? note.text;
        const flat: ChartNote = {
          id: `${prefix}${note.id}`,
          timeMs: note.timeMs + offsetMs,
          type: 'tap',
          text,
          x: note.x,
          y: note.y,
          keyHint: 'SPACE',
          accent: true,
          scale: note.scale ?? 1.5,
          fx: note.fx ? [...note.fx] : ['burst'],
          ...(note.lineId !== undefined ? { lineId: `${prefix}${note.lineId}` } : {}),
          ...(note.orientation !== undefined ? { orientation: note.orientation } : {}),
          ...(matchesFeihualing(text, resolvedChar) ? { feihuaBonus: true } : {}),
        };
        mergedNotes.push(flat);
        continue;
      }

      const cloned: ChartNote = {
        ...note,
        id: `${prefix}${note.id}`,
        timeMs: note.timeMs + offsetMs,
      };
      delete cloned.branchId;
      delete cloned.branches;
      delete cloned.feihuaBonus;
      if (note.lineId !== undefined) cloned.lineId = `${prefix}${note.lineId}`;
      if (note.path !== undefined) cloned.path = note.path.map((pt) => ({ x: pt.x, y: pt.y }));
      if (note.fx !== undefined) cloned.fx = [...note.fx];
      if (note.parts !== undefined) cloned.parts = [...note.parts];
      if (note.toneSeq !== undefined) cloned.toneSeq = [...note.toneSeq];
      if (note.bends !== undefined) cloned.bends = note.bends.map((b) => ({ ...b }));
      if (note.type !== 'rest' && matchesFeihualing(note.text, resolvedChar)) {
        cloned.feihuaBonus = true;
      }
      mergedNotes.push(cloned);
    }

    // Copy & shift events (skip duplicate segment-start theme/section/camera right at srcStartMs)
    for (const ev of srcChart.events) {
      if (ev.timeMs < srcStartMs || ev.timeMs >= srcEndMs) continue;
      if ('branchId' in ev && ev.branchId !== undefined && !keptBranchIds.has(ev.branchId)) {
        continue;
      }
      if (
        ev.timeMs === srcStartMs &&
        (ev.type === 'theme' || ev.type === 'section' || ev.type === 'camera')
      ) {
        continue;
      }
      const shifted = cloneShiftedEvent(ev, offsetMs, srcEndMs, prefix);
      if (shifted !== null) mergedEvents.push(shifted);
    }

    destCursorMs += srcEndMs - srcStartMs;
    if (segIdx < order.length - 1) {
      destCursorMs += MEDLEY_GAP_MS;
    }
  }

  const totalDurationMs = destCursorMs;
  const chart = validateChart({
    version: 1,
    meta: {
      id: `medley-${resolvedChar}-${difficulty}`,
      title: `飞花令 · ${resolvedChar}`,
      subtitle: '三曲联奏 · 飞花令',
      artist: '墨刃惊鸿 / 赤霞戏梦 / 赛博残卷',
      bpm: firstBpm,
      durationMs: totalDurationMs,
      approachMs: firstApproachMs,
      initialTheme,
      difficulty:
        difficulty === 'master'
          ? '宗师 · Medley'
          : difficulty === 'easy'
            ? '初墨 · Medley'
            : '演武 · Medley',
      difficultyTier: difficulty,
      audioSource: 'synth',
      synthTrackId: order[0]!,
    },
    notes: mergedNotes,
    events: mergedEvents,
  });

  return { chart, segments, feihuaChar: resolvedChar };
}
