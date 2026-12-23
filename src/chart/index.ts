export type {
  ThemeId,
  NoteType,
  KeyHint,
  ToneDirection,
  CharStructure,
  PingZePolarity,
  HoldReleaseTip,
  MashMode,
  SemanticTag,
  FxTag,
  LayoutOrientation,
  PlayerSlot,
  SynthTrackId,
  ChartDifficulty,
  DifficultyTier,
  GameMode,
  Vec2,
  HoldBend,
  ChoiceBranch,
  AudioAnalysis,
  ChartNote,
  ChartEvent,
  ChartMeta,
  ChartData,
  LrcLine,
  LrcChartOptions,
} from './types';

export { getHoldPoints, sampleHoldPath, sampleHoldBends } from './path';
export type { SampledHoldBend } from './path';

export { validateChart, isAccentNote, CHART_EVENT_PRIORITY } from './validator';

export {
  DICT_CHAR_COUNT,
  FEIHUA_THEMES,
  SPLIT_CHAR_COUNT,
  getCharTone,
  getCharToneRelaxed,
  getCorruptGlyph,
  getDailyFeihuaChar,
  getPinyinInitial,
  getSemanticTag,
  isPolyphone,
  matchesFeihualing,
  splitChar,
} from './chineseDict';
export type { CharSplit, FeihuaTheme } from './chineseDict';

export { detectLyricFormat, parseLyrics } from './lyricFormats';
export type {
  LyricFormat,
  ParsedLyricLine,
  ParsedLyricsResult,
  TimedToken,
} from './lyricFormats';

export { parseLrc, generateChartFromLrc, LrcDurationMismatchError } from './lrcParser';

export {
  DEMO_CHART,
  createDemoChart,
  DEMO_BPM,
  DEMO_BEAT_MS,
  DEMO_DURATION_MS,
} from './demoChart';

export {
  BUILT_IN_SONGS,
  CHIXIA_BEAT_MS,
  CHIXIA_BPM,
  CHIXIA_DURATION_MS,
  SAIBO_BEAT_MS,
  SAIBO_BPM,
  SAIBO_DURATION_MS,
  createBuiltInChart,
  createChixiaChart,
  createSaiboChart,
} from './extraCharts';
export type { BuiltInSongEntry } from './extraCharts';

export { createFeihualingMedley } from './medley';
export type { MedleyBundle, MedleySegment } from './medley';

export {
  TUTORIAL_STEPS,
  TUTORIAL_BPM,
  TUTORIAL_BEAT_MS,
  TUTORIAL_COUNTIN_BEATS,
} from './tutorialChart';
export type {
  TutorialAudioVariant,
  TutorialStepKind,
  TutorialStepSpec,
} from './tutorialChart';
