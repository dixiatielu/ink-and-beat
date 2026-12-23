import type { ChartDifficulty, ThemeId } from '../chart';
import type { Grade } from '../engine';
import { STORY_CHAPTERS } from './storyData';
import type {
  StoryBranchInfo,
  StoryBranchTrailItem,
  StoryChapterId,
  StoryChapterRecord,
  StoryEndingId,
  StoryProgress,
  StoryResonanceDelta,
} from './types';

const STORAGE_STORY_PROGRESS_KEY = 'ink_and_beat_story_progress_v1';

const VALID_CHAPTER_IDS = new Set<StoryChapterId>([
  'prologue',
  'ch1',
  'ch2',
  'ch3',
  'epilogue',
]);

const VALID_ENDING_IDS = new Set<StoryEndingId>(['true', 'ink', 'glitch']);

const VALID_GRADES = new Set<Grade>(['S', 'A', 'B', 'C']);

const GRADE_RANK: Readonly<Record<Grade, number>> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

export function createDefaultStoryProgress(
  preferredDifficulty: ChartDifficulty = 'easy',
): StoryProgress {
  return {
    version: 1,
    unlockedChapterIndex: 0,
    chapters: {},
    dialogueChoices: {},
    inkResonance: 0,
    glitchResonance: 0,
    unlockedEndings: [],
    lastEndingId: null,
    preferredDifficulty,
  };
}

export function cloneStoryProgress(progress: StoryProgress): StoryProgress {
  const chapters: Partial<Record<StoryChapterId, StoryChapterRecord>> = {};
  for (const id of VALID_CHAPTER_IDS) {
    const rec = progress.chapters[id];
    if (rec) {
      chapters[id] = { ...rec };
    }
  }
  return {
    version: 1,
    unlockedChapterIndex: progress.unlockedChapterIndex,
    chapters,
    dialogueChoices: { ...progress.dialogueChoices },
    inkResonance: progress.inkResonance,
    glitchResonance: progress.glitchResonance,
    unlockedEndings: [...progress.unlockedEndings],
    lastEndingId: progress.lastEndingId,
    preferredDifficulty: progress.preferredDifficulty,
  };
}

export function loadStoryProgress(fallbackDifficulty: ChartDifficulty = 'easy'): StoryProgress {
  const defaults = createDefaultStoryProgress(fallbackDifficulty);
  try {
    const raw = window.localStorage.getItem(STORAGE_STORY_PROGRESS_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const obj = parsed as Record<string, unknown>;

    const unlockedChapterIndex =
      typeof obj.unlockedChapterIndex === 'number' && Number.isFinite(obj.unlockedChapterIndex)
        ? Math.max(0, Math.min(STORY_CHAPTERS.length - 1, Math.floor(obj.unlockedChapterIndex)))
        : 0;

    const chapters: Partial<Record<StoryChapterId, StoryChapterRecord>> = {};
    if (obj.chapters && typeof obj.chapters === 'object') {
      const rawChapters = obj.chapters as Record<string, unknown>;
      for (const id of VALID_CHAPTER_IDS) {
        const entry = rawChapters[id];
        if (!entry || typeof entry !== 'object') continue;
        const r = entry as Record<string, unknown>;
        const rec: StoryChapterRecord = {
          completed: Boolean(r.completed),
        };
        if (typeof r.chosenBranchId === 'string' && r.chosenBranchId.trim()) {
          rec.chosenBranchId = r.chosenBranchId.trim();
        }
        if (typeof r.bestGrade === 'string' && VALID_GRADES.has(r.bestGrade as Grade)) {
          rec.bestGrade = r.bestGrade as Grade;
        }
        if (typeof r.bestScore === 'number' && Number.isFinite(r.bestScore)) {
          rec.bestScore = Math.max(0, Math.round(r.bestScore));
        }
        if (typeof r.bestAccuracy === 'number' && Number.isFinite(r.bestAccuracy)) {
          rec.bestAccuracy = Math.max(0, Math.min(100, r.bestAccuracy));
        }
        chapters[id] = rec;
      }
    }

    const dialogueChoices: Record<string, string> = {};
    if (obj.dialogueChoices && typeof obj.dialogueChoices === 'object') {
      for (const [k, v] of Object.entries(obj.dialogueChoices as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) {
          dialogueChoices[k] = v.trim();
        }
      }
    }

    const unlockedEndings: StoryEndingId[] = [];
    if (Array.isArray(obj.unlockedEndings)) {
      for (const item of obj.unlockedEndings) {
        if (
          typeof item === 'string' &&
          VALID_ENDING_IDS.has(item as StoryEndingId) &&
          !unlockedEndings.includes(item as StoryEndingId)
        ) {
          unlockedEndings.push(item as StoryEndingId);
        }
      }
    }

    const lastEndingId =
      typeof obj.lastEndingId === 'string' && VALID_ENDING_IDS.has(obj.lastEndingId as StoryEndingId)
        ? (obj.lastEndingId as StoryEndingId)
        : null;

    const preferredDifficulty: ChartDifficulty =
      obj.preferredDifficulty === 'easy' ||
      obj.preferredDifficulty === 'normal' ||
      obj.preferredDifficulty === 'master'
        ? obj.preferredDifficulty
        : fallbackDifficulty;

    const inkResonance =
      typeof obj.inkResonance === 'number' && Number.isFinite(obj.inkResonance)
        ? Math.max(0, Math.round(obj.inkResonance))
        : 0;
    const glitchResonance =
      typeof obj.glitchResonance === 'number' && Number.isFinite(obj.glitchResonance)
        ? Math.max(0, Math.round(obj.glitchResonance))
        : 0;

    return {
      version: 1,
      unlockedChapterIndex,
      chapters,
      dialogueChoices,
      inkResonance,
      glitchResonance,
      unlockedEndings,
      lastEndingId,
      preferredDifficulty,
    };
  } catch {
    return defaults;
  }
}

export function saveStoryProgress(progress: StoryProgress): void {
  try {
    window.localStorage.setItem(STORAGE_STORY_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function resetStoryProgress(preferredDifficulty: ChartDifficulty = 'easy'): StoryProgress {
  const fresh = createDefaultStoryProgress(preferredDifficulty);
  saveStoryProgress(fresh);
  return fresh;
}

export function recordStoryDialogueChoice(
  progress: StoryProgress,
  choiceId: string,
  optionId: string,
  delta?: StoryResonanceDelta,
): StoryProgress {
  const next = cloneStoryProgress(progress);
  const alreadyPicked = next.dialogueChoices[choiceId];
  next.dialogueChoices[choiceId] = optionId;
  // Avoid inflating resonance indefinitely when replaying the same choice with the same option
  if (!alreadyPicked || alreadyPicked !== optionId) {
    if (delta?.ink) next.inkResonance = Math.max(0, next.inkResonance + delta.ink);
    if (delta?.glitch) next.glitchResonance = Math.max(0, next.glitchResonance + delta.glitch);
  }
  saveStoryProgress(next);
  return next;
}

export function completeStoryChapter(
  progress: StoryProgress,
  chapterId: StoryChapterId,
  outcome?: {
    chosenBranchId?: string | null;
    grade?: Grade;
    score?: number;
    accuracy?: number;
  },
): StoryProgress {
  const next = cloneStoryProgress(progress);
  const chapter = STORY_CHAPTERS.find((c) => c.id === chapterId);
  const prev = next.chapters[chapterId] ?? { completed: false };

  const updated: StoryChapterRecord = {
    ...prev,
    completed: true,
  };

  if (outcome?.chosenBranchId) {
    updated.chosenBranchId = outcome.chosenBranchId;
  }
  if (outcome?.grade) {
    if (!prev.bestGrade || GRADE_RANK[outcome.grade] >= GRADE_RANK[prev.bestGrade]) {
      updated.bestGrade = outcome.grade;
    }
  }
  if (typeof outcome?.score === 'number' && Number.isFinite(outcome.score)) {
    const rounded = Math.max(0, Math.round(outcome.score));
    updated.bestScore = prev.bestScore !== undefined ? Math.max(prev.bestScore, rounded) : rounded;
  }
  if (typeof outcome?.accuracy === 'number' && Number.isFinite(outcome.accuracy)) {
    updated.bestAccuracy =
      prev.bestAccuracy !== undefined
        ? Math.max(prev.bestAccuracy, outcome.accuracy)
        : outcome.accuracy;
  }

  next.chapters[chapterId] = updated;

  if (chapter) {
    const nextIdx = Math.min(STORY_CHAPTERS.length - 1, chapter.index + 1);
    if (nextIdx > next.unlockedChapterIndex) {
      next.unlockedChapterIndex = nextIdx;
    }
  }

  // Recompute resonance baseline cleanly from dialogue choices + chapter branches so replays never skew totals
  const { ink, glitch } = computeResonanceTotals(next);
  next.inkResonance = ink;
  next.glitchResonance = glitch;

  saveStoryProgress(next);
  return next;
}

export function unlockStoryEnding(progress: StoryProgress, endingId: StoryEndingId): StoryProgress {
  const next = cloneStoryProgress(progress);
  if (!next.unlockedEndings.includes(endingId)) {
    next.unlockedEndings.push(endingId);
  }
  next.lastEndingId = endingId;
  const ep = next.chapters.epilogue ?? { completed: false };
  next.chapters.epilogue = { ...ep, completed: true };
  next.unlockedChapterIndex = STORY_CHAPTERS.length - 1;
  saveStoryProgress(next);
  return next;
}

export function setStoryPreferredDifficulty(
  progress: StoryProgress,
  difficulty: ChartDifficulty,
): StoryProgress {
  const next = cloneStoryProgress(progress);
  next.preferredDifficulty = difficulty;
  saveStoryProgress(next);
  return next;
}

export function findBranchInfo(
  chapterId: StoryChapterId,
  branchId: string | null | undefined,
): StoryBranchInfo | null {
  if (!branchId) return null;
  const spec = STORY_CHAPTERS.find((c) => c.id === chapterId);
  if (!spec?.songBranches) return null;
  return spec.songBranches.find((b) => b.id === branchId) ?? null;
}

export function getChapterBranchTrail(progress: StoryProgress): StoryBranchTrailItem[] {
  const songChapters: readonly ('ch1' | 'ch2' | 'ch3')[] = ['ch1', 'ch2', 'ch3'];
  return songChapters.map((id) => {
    const spec = STORY_CHAPTERS.find((c) => c.id === id)!;
    const rec = progress.chapters[id];
    return {
      chapterId: id,
      songTitle: spec.songTitle ?? spec.title,
      branch: findBranchInfo(id, rec?.chosenBranchId),
    };
  });
}

export function computeResonanceTotals(progress: StoryProgress): { ink: number; glitch: number } {
  let ink = 0;
  let glitch = 0;

  // Dialogue choices contribute 1 point each
  if (progress.dialogueChoices['prologue_greet'] === 'greet_ink') ink += 1;
  if (progress.dialogueChoices['prologue_greet'] === 'greet_glitch') glitch += 1;
  if (progress.dialogueChoices['ch2_promise'] === 'promise_stay') ink += 1;
  if (progress.dialogueChoices['ch2_promise'] === 'promise_song') glitch += 1;

  // Song branches contribute 2 points each
  for (const item of getChapterBranchTrail(progress)) {
    if (!item.branch) continue;
    if (item.branch.realm === 'ink') ink += 2;
    else glitch += 2;
  }

  return { ink, glitch };
}

/**
 * Resolves which of the 3 endings the player reaches based on their 3 song branches:
 * - All 3 Ink (`守 + 留 + 墨`) -> `'ink'` (水墨结局 · 长卷归墨)
 * - All 3 Glitch (`破 + 醒 + 覆`) -> `'glitch'` (星虹结局 · 星海新章)
 * - Balanced / Mixed Ink & Glitch -> `'true'` (真结局 · 字里行间)
 */
export function resolveStoryEnding(progress: StoryProgress): StoryEndingId {
  const trail = getChapterBranchTrail(progress);
  let inkBranches = 0;
  let glitchBranches = 0;
  for (const item of trail) {
    if (!item.branch) continue;
    if (item.branch.realm === 'ink') inkBranches += 1;
    else glitchBranches += 1;
  }

  if (inkBranches > 0 && glitchBranches > 0) {
    return 'true';
  }
  if (inkBranches >= 2 && glitchBranches === 0) {
    return 'ink';
  }
  if (glitchBranches >= 2 && inkBranches === 0) {
    return 'glitch';
  }

  // Fallback when fewer than 2 song branches are recorded (e.g. missed choice notes)
  const { ink, glitch } = computeResonanceTotals(progress);
  if (ink > 0 && glitch > 0) return 'true';
  if (glitch > ink) return 'glitch';
  if (ink > glitch) return 'ink';
  return 'true';
}

export function getDefaultBranchForChapter(
  chapterId: StoryChapterId,
  progress: StoryProgress,
): StoryBranchInfo | null {
  const spec = STORY_CHAPTERS.find((c) => c.id === chapterId);
  if (!spec?.songBranches) return null;
  const preferredRealm: ThemeId =
    progress.glitchResonance > progress.inkResonance ? 'glitch' : 'ink';
  return spec.songBranches.find((b) => b.realm === preferredRealm) ?? spec.songBranches[0];
}

export function getNextStoryChapterId(progress: StoryProgress): StoryChapterId {
  for (const ch of STORY_CHAPTERS) {
    if (ch.index > progress.unlockedChapterIndex) break;
    if (!progress.chapters[ch.id]?.completed) {
      return ch.id;
    }
  }
  return 'epilogue';
}

export function getStoryMenuBadge(progress: StoryProgress): {
  text: string;
  completed: boolean;
} {
  const endings = progress.unlockedEndings.length;
  if (endings >= 3) {
    return { text: '全结局 3/3 ★', completed: true };
  }
  if (endings > 0) {
    return { text: `结局 ${endings}/3`, completed: true };
  }
  const completedCount = STORY_CHAPTERS.filter((c) => progress.chapters[c.id]?.completed).length;
  if (completedCount === 0) {
    return { text: '双境物语 · NEW', completed: false };
  }
  return { text: `第 ${Math.min(completedCount + 1, STORY_CHAPTERS.length)}/5 章`, completed: false };
}
