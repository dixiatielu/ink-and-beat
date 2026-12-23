import scores from '../../music/scores.json';
import type { SynthTrackId, ThemeId } from './types';

export type { SynthTrackId };
export type ExtraSynthTrackId = Exclude<SynthTrackId, 'moren'>;

export interface SynthSectionMarker {
  readonly bar: number;
  readonly beat: number;
  readonly timeMs: number;
  readonly label: string;
}

export interface SynthTrackSpec {
  readonly id: SynthTrackId;
  readonly title: string;
  readonly subtitle: string;
  readonly bpm: number;
  readonly bars: number;
  readonly durationMs: number;
  readonly musicDurationMs: number;
  readonly tailMs: number;
  readonly initialTheme: ThemeId;
  readonly key: string;
  readonly preview: { startSec: number; durationSec: number };
  readonly sections: readonly SynthSectionMarker[];
}

function trackSpec(id: SynthTrackId): SynthTrackSpec {
  const { title, style, bpm, durationMs, key, bars, sections } = scores[id];
  const { firstBar, lastBar } = scores[id].preview;
  const barSec = 4 * 60 / bpm;
  const musicDurationMs = Math.round(bars.length * 4 * 60000 / bpm);
  return {
    id, title, subtitle: `${style} · ${bpm} BPM`, bpm, durationMs, key,
    bars: bars.length, musicDurationMs, tailMs: durationMs - musicDurationMs,
    initialTheme: id === 'saibo' ? 'glitch' : 'ink',
    preview: { startSec: (firstBar - 1) * barSec, durationSec: (lastBar - firstBar + 1) * barSec },
    sections: Object.entries(sections).map(([bar, label]) => {
      const beat = (Number(bar) - 1) * 4;
      return { bar: Number(bar), beat, timeMs: Math.round(beat * 60000 / bpm), label };
    }),
  };
}

export const EXTRA_SYNTH_SPECS = { chixia: trackSpec('chixia'), saibo: trackSpec('saibo') };
export const SYNTH_TRACK_SPECS = { moren: trackSpec('moren'), ...EXTRA_SYNTH_SPECS };
