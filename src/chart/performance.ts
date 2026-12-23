import scores from '../../music/scores.json';
import { SYNTH_TRACK_SPECS } from './tracks';
import { getCharToneRelaxed, getCorruptGlyph, getPinyinInitial, getSemanticTag, splitChar } from './chineseDict';
import type { ChartData, ChartDifficulty, ChartEvent, ChartNote, ChoiceBranch, SynthTrackId } from './types';
import { validateChart } from './validator';

// Each character in a difficulty part corresponds to one attack in scores.json.
// . omit, x tap, a accent, i inner, t tone, p pingze, g gliss, f fuse, s split,
// h hold, b bent hold, o overlapping hold, m mash, c corrupt, q charge, ? choice.
type Bar = [lyric: string, easy: string, normal: string, master: string];
export interface Arrangement {
  id: string;
  levels: [string, string, string];
  approaches: [number, number, number];
  branches: [ChoiceBranch, ChoiceBranch];
  verse: Bar[];
  left: Bar[];
  right: Bar[];
  finale: Bar[];
}

const levels = ['easy', 'normal', 'master'] as const;

export function buildPerformance(id: SynthTrackId, part: Arrangement, difficulty: ChartDifficulty): ChartData {
  const score = scores[id];
  const spec = SYNTH_TRACK_SPECS[id];
  const level = levels.indexOf(difficulty);
  const ms = (beats: number) => Math.round(beats * 60000 / score.bpm);
  const notes: ChartNote[] = [];
  const events: ChartEvent[] = spec.sections.map(({ timeMs, label }) => ({ timeMs, type: 'section', label }));
  const master = difficulty === 'master';
  const easy = difficulty === 'easy';
  const duelStart = id === 'saibo' ? 32 : 64;

  let hand = 0;

  function phrase([lyric, ...parts]: Bar, bar: number, route?: ChoiceBranch) {
    const grid = score.bars[bar - 1][1].trim().split(/\s+/);
    const step = 4 / grid.length;
    const starts = grid.flatMap((pitch, index) => pitch === '-' || pitch === '.' ? [] : [index]);
    const cues = parts[level];
    if (starts.length !== lyric.length || starts.length !== cues.length) {
      throw new Error(`${id} 第 ${bar} 小节字数或谱面与旋律不符 · ${lyric} / ${cues}`);
    }

    const base = (bar - 1) * 4;
    const lineId = `${id}-${bar}-${route?.id ?? 'main'}`;
    const vertical = (bar <= 4 || bar >= 21) && lyric.length <= 4;
    const orientation = vertical ? 'vertical' : 'horizontal';
    const branchId = route?.id;
    events.push({
      type: 'lyric', lineId, branchId, orientation, text: lyric,
      timeMs: ms(base + (bar === 13 ? 1 : -.35)),
      endTimeMs: ms(base + (bar === 24 ? 3.4 : 3.65)),
    });

    // Each path starts on the same hand, then alternates across bar lines.
    if (bar === 13 || bar === 17) hand = 0;
    for (const [i, tick] of starts.entries()) {
      const cue = cues[i];
      if (cue === '.' || (cue === '?' && route?.side === 'R')) continue;
      const beat = base + tick * step;
      const text = lyric[i];
      const u = lyric.length === 1 ? .5 : i / (lyric.length - 1);
      const x = vertical ? .74 - ((bar - 1) % 4) * .16 : .21 + .58 * u;
      const y = vertical ? .27 + .42 * u : (bar % 2 ? .35 : .61) + .064 * Math.sin(Math.PI * (u * 2 + bar / 2));
      const note: ChartNote = {
        id: `${lineId}-${i}`, lineId, orientation, timeMs: ms(beat), type: 'tap', text, x, y,
        branchId, player: bar % 2 ? 2 : 1,
        semantic: getSemanticTag(text) ?? undefined,
        pinyinInitial: getPinyinInitial(text) ?? undefined,
      };
      if (beat >= duelStart && beat < duelStart + 8 && !easy) note.duel = true;

      switch (cue) {
        case '?':
          Object.assign(note, {
            type: 'choice', text: '择', x: .5, y: .47, branchId: undefined, branches: part.branches,
            scale: 1.48, player: 'both', pinyinInitial: undefined, semantic: undefined, fx: ['burst'],
          });
          break;
        case 'a':
        case 'q':
          note.type = cue === 'q' ? 'charge' : 'tap';
          if (cue === 'q') note.chargeMs = ms(.5);
          note.keyHint = 'SPACE';
          note.accent = true;
          note.scale = 1.35;
          note.fx = ['burst', 'inkSplatter'];
          note.player = 'both';
          if (bar === 24) Object.assign(note, { x: .5, y: .48, scale: 1.65 });
          break;
        case 'x':
        case 'i':
          note.keyHint = hand++ % 2 ? 'J' : 'F';
          if (cue === 'i') note.inner = true;
          break;
        case 'f':
        case 's': {
          const split = splitChar(text);
          if (!split) throw new Error(`缺少拆字 · ${text}`);
          note.type = cue === 'f' ? 'fuse' : 'split';
          note.parts = split.parts;
          note.structure = split.structure;
          note.scale = 1.12;
          note.fx = ['slash'];
          if (cue === 'f') note.player = 'both';
          else note.stepMs = ms(id === 'saibo' && (bar === 3 || bar === 17) ? .75 : .5);
          break;
        }
        case 'g':
        case 'p':
        case 't': {
          const tone = getCharToneRelaxed(text);
          if (!tone) throw new Error(`未标注声调 · ${text}`);
          note.tone = tone;
          note.type = cue === 'g' ? 'gliss' : cue === 'p' ? 'pingze' : 'tone';
          if (cue === 'p') note.polarity = tone < 3 ? 'ping' : 'ze';
          if (cue === 'g') {
            note.toneSeq = [tone, tone === 4 ? 2 : 4];
            note.stepMs = ms(2 / 3);
          }
          break;
        }
        case 'h':
        case 'b':
        case 'o': {
          note.type = 'hold';
          note.keyHint = hand++ % 2 ? 'J' : 'F';
          const next = starts.find((pos, j) => pos > tick && cues[j] !== '.') ?? grid.length;
          const rest = grid.indexOf('.', tick + 1);
          const gap = ((rest < 0 ? next : Math.min(rest, next)) - tick) * step;
          const overlap = cues.startsWith('oh') && i <= 1;
          const duration = cue === 'o' ? 2.5 : gap - .5;
          note.durationMs = ms(duration);
          if (overlap) note.allowOverlap = true;
          const dir = y > .48 ? -1 : 1;
          const across = x > .7 ? -1 : 1;
          note.path = [
            { x: x + across * .075, y: y + dir * .13 },
            { x: x + across * .16, y: y + dir * .18 },
            { x: x + across * .22, y: y + dir * .08 },
          ];
          if (cue === 'b') {
            note.bends = [{ progress: .5, tone: dir > 0 ? 4 : 2 }];
            note.releaseTip = 'release';
          }
          break;
        }
        case 'c':
          note.type = 'corrupt';
          note.corruptText = getCorruptGlyph(text);
          note.keyHint = 'SPACE';
          note.fx = ['glitchBurst'];
          break;
        case 'm':
          note.type = 'mash';
          // Match the tom roll, triplet frame drums or snare build.
          note.durationMs = ms({ moren: 2, chixia: 5 / 3, saibo: 1.5 }[id]);
          note.targetHits = [3, 4, 5][level];
          note.mashMode = master && (bar === 20 || id === 'saibo') ? 'chargeSeq' : 'rapid';
          note.player = 'both';
          note.scale = 1.34;
          note.x = i === 0 ? .37 : .65;
          note.fx = ['shake', 'burst'];
          break;
        default:
          throw new Error(`未知演奏记号 · ${cue}`);
      }
      notes.push(note);
    }
  }

  // Bar 1 is a count-in. The downbeat of bar 13 is shared by both routes.
  part.verse.forEach((row, i) => phrase(row, i + 2));
  part.left.forEach((row, i) => phrase(row, i + 13, part.branches[0]));
  part.right.forEach((row, i) => phrase(row, i + 13, part.branches[1]));
  part.finale.forEach((row, i) => phrase(row, i + 17));

  events.push(
    { type: 'branchEnd', timeMs: ms(64) },
    { type: 'theme', timeMs: ms(64), theme: id === 'chixia' ? 'ink' : 'glitch', transitionMs: 450 },
    { type: 'theme', timeMs: ms(88), theme: 'ink', transitionMs: 600 },
    { type: 'fx', timeMs: ms(92), fx: 'inkSplatter', intensity: 1.2 },
  );
  for (const beat of [16, 32, 48, 64, 80]) {
    events.push(
      { type: 'fx', timeMs: ms(beat), fx: beat === 80 ? 'rain' : 'burst', intensity: beat === 64 ? 1.2 : .7 },
      { type: 'camera', timeMs: ms(beat), zoom: beat === 64 ? 1.08 : 1.04, durationMs: ms(.5) },
      { type: 'camera', timeMs: ms(beat + .5), zoom: 1, durationMs: ms(2) },
    );
  }
  if (!easy) {
    events.push({ type: 'duel', timeMs: ms(duelStart), durationMs: ms(8), label: '争词 · ' + score.title });
  }
  if (master) {
    const rest = { moren: 62, chixia: 62, saibo: 14.5 }[id];
    notes.push({ id: id + '-rest', timeMs: ms(rest), type: 'rest', text: '休', x: .5, y: .42 });
  }

  return validateChart({
    version: 1,
    meta: {
      id: part.id + (difficulty === 'normal' ? '' : '-' + difficulty),
      title: score.title, subtitle: spec.subtitle, artist: 'Ink & Beat · ' + score.style,
      bpm: score.bpm, durationMs: score.durationMs, initialTheme: spec.initialTheme,
      difficulty: part.levels[level] + ' · ' + ['Easy', 'Normal', 'Master'][level],
      difficultyTier: difficulty, approachMs: part.approaches[level],
      audioSource: id === 'moren' ? 'demo' : 'synth', synthTrackId: id,
    },
    notes, events,
  });
}
