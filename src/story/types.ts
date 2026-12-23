import type { ChartDifficulty, SynthTrackId, ThemeId } from '../chart';
import type { Grade } from '../engine';

export type StoryChapterId = 'prologue' | 'ch1' | 'ch2' | 'ch3' | 'epilogue';

export type StoryEndingId = 'true' | 'ink' | 'glitch';

export type StoryBackdropId =
  | 'studio'
  | 'ink-river'
  | 'crimson-theater'
  | 'cyber-city'
  | 'cg-true'
  | 'cg-ink'
  | 'cg-glitch'
  | 'cutin-ink'
  | 'cutin-glitch'
  | 'jacket-moren'
  | 'jacket-chixia'
  | 'jacket-saibo';

export type StorySpriteId = 'none' | 'ink' | 'glitch' | 'resultS' | 'resultCheer';

export type StorySpriteAnim = 'idle' | 'enter' | 'hop' | 'tilt' | 'glow' | 'shiver' | 'exit';

export type StoryFxCue =
  | 'none'
  | 'flash-ink'
  | 'flash-glitch'
  | 'shake'
  | 'glitch-tear'
  | 'petals'
  | 'starlight'
  | 'seal-stamp';

export type StoryBgmId = 'none' | SynthTrackId;

export interface StoryResonanceDelta {
  readonly ink?: number;
  readonly glitch?: number;
}

export interface StoryChoiceOption {
  readonly id: string;
  readonly label: string;
  readonly sublabel?: string;
  readonly tone: ThemeId;
  readonly resonanceDelta?: StoryResonanceDelta;
  readonly responseLines: readonly StoryLine[];
}

export interface StoryCgBanner {
  readonly kicker: string;
  readonly title: string;
  readonly subtitle: string;
}

export interface StoryLine {
  readonly id: string;
  readonly speaker: string;
  readonly speakerRole?: 'diva' | 'player' | 'narrator' | 'system';
  readonly speakerTag?: string;
  readonly text: string;
  readonly theme?: ThemeId;
  readonly backdrop?: StoryBackdropId;
  readonly sprite?: StorySpriteId;
  readonly spriteAnim?: StorySpriteAnim;
  readonly spritePos?: 'center' | 'left' | 'right';
  readonly fx?: StoryFxCue;
  readonly bgm?: StoryBgmId;
  readonly sfx?: string;
  readonly choiceId?: string;
  readonly choices?: readonly StoryChoiceOption[];
  readonly cgBanner?: StoryCgBanner;
}

export interface StoryBranchInfo {
  readonly id: string;
  readonly char: string;
  readonly label: string;
  readonly realm: ThemeId;
  readonly description: string;
}

export interface StoryChapterSpec {
  readonly id: StoryChapterId;
  readonly index: number;
  readonly numeral: string;
  readonly chapterCode: string;
  readonly title: string;
  readonly subtitle: string;
  readonly summary: string;
  readonly theme: ThemeId;
  readonly backdrop: StoryBackdropId;
  readonly songId?: SynthTrackId;
  readonly songTitle?: string;
  readonly songBranches?: readonly [StoryBranchInfo, StoryBranchInfo];
  readonly preLines: readonly StoryLine[];
}

export interface StoryEndingSpec {
  readonly id: StoryEndingId;
  readonly code: string;
  readonly badge: string;
  readonly title: string;
  readonly subtitle: string;
  readonly epigraph: string;
  readonly unlockHint: string;
  readonly theme: ThemeId;
  readonly backdrop: StoryBackdropId;
  readonly bgm: StoryBgmId;
}

export interface StoryChapterRecord {
  completed: boolean;
  chosenBranchId?: string;
  bestGrade?: Grade;
  bestScore?: number;
  bestAccuracy?: number;
}

export interface StoryProgress {
  version: 1;
  unlockedChapterIndex: number;
  chapters: Partial<Record<StoryChapterId, StoryChapterRecord>>;
  dialogueChoices: Record<string, string>;
  inkResonance: number;
  glitchResonance: number;
  unlockedEndings: StoryEndingId[];
  lastEndingId: StoryEndingId | null;
  preferredDifficulty: ChartDifficulty;
}

export interface StoryPostSongContext {
  readonly branchId: string | null;
  readonly grade?: Grade;
  readonly accuracy?: number;
  readonly isFullCombo?: boolean;
  readonly isAllPerfect?: boolean;
  readonly skipped?: boolean;
}

export interface StoryBranchTrailItem {
  readonly chapterId: 'ch1' | 'ch2' | 'ch3';
  readonly songTitle: string;
  readonly branch: StoryBranchInfo | null;
}

export interface StoryLogEntry {
  readonly speaker: string;
  readonly speakerRole?: StoryLine['speakerRole'];
  readonly text: string;
  readonly isChoice?: boolean;
}
