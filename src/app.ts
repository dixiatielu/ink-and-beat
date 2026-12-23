import { AudioManager, DEFAULT_SFX_VOLUME, SYNTH_TRACK_SPECS, StageRecorder, analyzeAudioBuffer } from './audio';
import type { DecodedAudio } from './audio';
import {
  BUILT_IN_SONGS,
  CHART_EVENT_PRIORITY,
  FEIHUA_THEMES,
  LrcDurationMismatchError,
  TUTORIAL_STEPS,
  createBuiltInChart,
  createFeihualingMedley,
  generateChartFromLrc,
  getCharTone,
  getDailyFeihuaChar,
  getPinyinInitial,
  validateChart,
} from './chart';
import type {
  AudioAnalysis,
  ChartData,
  ChartEvent,
  ChartNote,
  GameMode,
  SynthTrackId,
  ThemeId,
} from './chart';
import {
  GameEngine,
  InputController,
  MODIFIER_MAP,
  MultiplayerSession,
  PointerInputController,
  cloneKeyBindings,
  findCoopKeyConflicts,
  findKeyConflicts,
  formatKeyCode,
  getPresetBindings,
  loadKeyBindings,
  loadSealText,
  resetKeyBindings,
  resolveModifierEffects,
  saveKeyBindings,
  saveSealText,
} from './engine';
import type {
  EngineEvent,
  FrameSnapshot,
  GamePhase,
  Grade,
  KeyBindings,
  ModifierEffects,
  ModifierId,
  MultiplayerSessionState,
  PointerGesture,
  ScoreStats,
} from './engine';
import {
  StageRenderer,
  computeBrushCritique,
  exportScrollPng,
  renderCalligraphyScroll,
} from './render';
import {
  STORY_CHAPTERS,
  completeStoryChapter,
  getDefaultBranchForChapter,
  getStoryMenuBadge,
  loadStoryProgress,
  recordStoryDialogueChoice,
  resetStoryProgress,
  setStoryPreferredDifficulty,
  unlockStoryEnding,
} from './story';
import type {
  StoryBgmId,
  StoryChapterId,
  StoryEndingId,
  StoryPostSongContext,
  StoryProgress,
  StoryResonanceDelta,
} from './story';
import {
  ChartEditorView,
  DEFAULT_EDITOR_TRACKS,
  HudView,
  KeybindModal,
  MenuView,
  MultiplayerModal,
  PauseView,
  ResultView,
  StoryView,
  TutorialView,
  combineTutorialStats,
  evaluateTutorialStep,
  preloadDivaAssets,
} from './ui';
import type {
  EditorTrackOption,
  HudBranchLabelMap,
  MenuDifficulty,
  MenuSelection,
  MenuSongItem,
  MultiplayerConnectRequest,
  MultiplayerModalState,
  ResultDisplayOptions,
  ResultDuelSummary,
} from './ui';

const STORAGE_OFFSET_KEY = 'ink_and_beat_offset_ms';
const STORAGE_MUSIC_VOL_KEY = 'ink_and_beat_music_volume';
const STORAGE_SFX_VOL_KEY = 'ink_and_beat_sfx_volume';
const STORAGE_TUTORIAL_DONE_KEY = 'ink_and_beat_tutorial_done';

const DEFAULT_OFFSET_MS = 0;
const DEFAULT_MUSIC_VOLUME = 0.72;
const TUTORIAL_TAIL_SETTLE_MS = 900;
const DUEL_INTERFERENCE_MS = 2200;

const GRADE_CAPTIONS: Readonly<Record<Grade, string>> = {
  S: '神品',
  A: '妙品',
  B: '佳品',
  C: '初印',
};

const VALID_SYNTH_IDS = new Set<string>(['moren', 'chixia', 'saibo']);

const MENU_SONGS: readonly MenuSongItem[] = BUILT_IN_SONGS.map((s) => ({
  id: s.id,
  synthTrackId: s.id,
  title: s.title,
  subtitle: s.subtitle,
  artist: s.artist,
  bpm: s.bpm,
  durationMs: s.durationMs,
  tag: s.tags.slice(0, 2).join(' · '),
  initialTheme: s.initialTheme,
  difficulties: ['easy', 'normal', 'master'],
}));

interface TutorialSession {
  stepIndex: number;
  stage: 'briefing' | 'playing' | 'retry' | 'complete';
  passedIndices: Set<number>;
  stepResults: (ScoreStats | null)[];
  allResolvedAtMs: number | null;
}

interface RunConfig {
  mode: GameMode;
  modifiers: ModifierId[];
  feihuaChar: string | null;
  recordPv: boolean;
}

export interface InkAndBeatDebugState {
  phase: GamePhase;
  theme: ThemeId;
  songTimeMs: number;
  stats: ScoreStats | null;
  noteCount: number;
  tutorialStep: number | null;
}

export interface InkAndBeatDebug {
  startDemo: () => Promise<void>;
  startTutorial: (stepIndex?: number) => Promise<void>;
  openStory: (chapterId?: StoryChapterId) => Promise<void>;
  seek: (ms: number) => void;
  setAutoplay: (on: boolean) => void;
  triggerCutin: (theme?: ThemeId) => void;
  getState: () => InkAndBeatDebugState;
}

type WindowWithDebug = Window & { __inkAndBeat?: InkAndBeatDebug };

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function clampOffset(value: number): number {
  return clamp(Math.round(value / 5) * 5, -150, 150);
}

function toSynthTrackId(value: string | undefined, fallback: SynthTrackId = 'moren'): SynthTrackId {
  return value && VALID_SYNTH_IDS.has(value) ? (value as SynthTrackId) : fallback;
}

function sanitizeFilename(raw: string): string {
  return raw.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'ink-and-beat';
}

function readStoredNumber(key: string, fallback: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredNumber(key: string, value: number): void {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function readStoredFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeStoredFlag(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function stripExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx > 0 ? filename.slice(0, idx) : filename;
}

function readAutoplayQueryParam(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('autoplay');
    return val === '1' || val === 'true';
  } catch {
    return false;
  }
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

function buildKeySummary(kb: KeyBindings): {
  base: string[];
  accent: string[];
  tone: string[];
  overdrive: string[];
} {
  return {
    base: [...kb.baseLeft, ...kb.baseRight].slice(0, 4).map(formatKeyCode),
    accent: kb.accent.map(formatKeyCode),
    tone: ([1, 2, 3, 4] as const).map((t) => formatKeyCode(kb.tone[t]?.[0] ?? '')).filter(Boolean),
    overdrive: kb.overdrive.map(formatKeyCode),
  };
}

function getOverdriveHint(kb: KeyBindings): string {
  const first = kb.overdrive[0];
  return first ? formatKeyCode(first) : 'SHIFT';
}

function extractBranchLabels(chart: ChartData): HudBranchLabelMap {
  const map: Record<string, string> = {};
  for (const note of chart.notes) {
    if (note.type === 'choice' && note.branches) {
      for (const br of note.branches) {
        if (!map[br.id]) {
          map[br.id] = br.label?.trim() || br.text.trim() || br.id;
        }
      }
    }
  }
  return map;
}

function cloneChartShallow(chart: ChartData): ChartData {
  const notes: ChartNote[] = chart.notes.map((n) => ({
    ...n,
    ...(n.path ? { path: n.path.map((pt) => ({ ...pt })) } : {}),
    ...(n.fx ? { fx: [...n.fx] } : {}),
    ...(n.parts ? { parts: [...n.parts] } : {}),
    ...(n.toneSeq ? { toneSeq: [...n.toneSeq] } : {}),
    ...(n.branches ? { branches: n.branches.map((b) => ({ ...b })) } : {}),
    ...(n.bends ? { bends: n.bends.map((b) => ({ ...b })) } : {}),
  }));
  const events: ChartEvent[] = chart.events.map((e) => ({ ...e }));
  return { version: 1, meta: { ...chart.meta }, notes, events };
}

function prepareChartForRun(
  rawChart: ChartData,
  mode: GameMode,
  effects: ModifierEffects,
): ChartData {
  const chart = cloneChartShallow(rawChart);

  if (effects.allTone || effects.pinyinHint) {
    for (const note of chart.notes) {
      if (
        effects.allTone &&
        note.type === 'tap' &&
        note.tone === undefined &&
        note.polarity === undefined
      ) {
        const verifiedTone = getCharTone(note.text);
        if (verifiedTone !== null) {
          note.tone = verifiedTone;
        }
      }
      if (
        effects.pinyinHint &&
        (note.type === 'tone' || note.type === 'pingze') &&
        !note.pinyinInitial
      ) {
        const initial = getPinyinInitial(note.text);
        if (initial !== null) {
          note.pinyinInitial = initial;
        }
      }
    }
  }

  if (
    mode === 'duel' &&
    !chart.events.some((e) => e.type === 'duel') &&
    chart.meta.durationMs >= 16000
  ) {
    const dur = chart.meta.durationMs;
    const winDur = Math.min(4500, Math.max(2400, Math.round(dur * 0.12)));
    chart.events.push(
      { timeMs: Math.round(dur * 0.35), type: 'duel', durationMs: winDur, label: '争词 · 上阕' },
      { timeMs: Math.round(dur * 0.7), type: 'duel', durationMs: winDur, label: '争词 · 下阕' },
    );
    chart.events.sort(
      (a, b) => a.timeMs - b.timeMs || CHART_EVENT_PRIORITY[a.type] - CHART_EVENT_PRIORITY[b.type],
    );
  }

  return chart;
}

function getSongTitleById(songId: string): string {
  return BUILT_IN_SONGS.find((s) => s.id === songId)?.title ?? songId;
}

export class InkAndBeatApp {
  private readonly root: HTMLElement;
  private readonly shell: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly uiLayer: HTMLDivElement;

  private readonly renderer: StageRenderer;
  private readonly audio: AudioManager;
  private readonly input: InputController;
  private readonly pointer: PointerInputController;
  private readonly recorder: StageRecorder | null;
  private readonly mp: MultiplayerSession;

  private readonly menuView: MenuView;
  private readonly hudView: HudView;
  private readonly tutorialView: TutorialView;
  private readonly storyView: StoryView;
  private readonly pauseView: PauseView;
  private readonly resultView: ResultView;
  private readonly keybindModal: KeybindModal;
  private readonly multiplayerModal: MultiplayerModal;
  private readonly editorView: ChartEditorView;

  private phase: GamePhase = 'menu';
  private previewTheme: ThemeId = 'ink';
  private currentTheme: ThemeId = 'ink';
  private offsetMs: number;
  private musicVolume: number;
  private sfxVolume: number;
  private tutorialCompleted: boolean;
  private autoSwitchTheme = true;
  private beatSnap = true;
  private autoplay: boolean;
  private keyBindings: KeyBindings;
  private sealText: string;
  private menuSelection: MenuSelection;
  private activeRun: RunConfig;
  private storyProgress: StoryProgress;
  private activeStoryStage: { chapterId: StoryChapterId; difficulty: MenuDifficulty } | null = null;
  private pendingStoryPost: { chapterId: StoryChapterId; context: StoryPostSongContext } | null = null;
  private storyBgmSeq = 0;

  private tutorialSession: TutorialSession | null = null;
  private readonly tutorialPressedKeys = new Set<string>();

  private engine: GameEngine | null = null;
  private activeChart: ChartData | null = null;
  private activeBuffer: AudioBuffer | null = null;
  private lastSnapshot: FrameSnapshot | null = null;
  private lastDryInk = -1;
  private lastOverdrive: boolean | null = null;

  private localAudio: DecodedAudio | null = null;
  private localLrcText: string | null = null;
  private localLrcName: string | null = null;
  private localChart: ChartData | null = null;
  private localImportedChart: ChartData | null = null;
  private readonly analysisCache = new WeakMap<AudioBuffer, AudioAnalysis>();
  private isAudioLoading = false;
  private isLrcLoading = false;
  private audioErrorMessage: string | null = null;
  private blurredWhilePaused = false;
  private audioLoadSeq = 0;
  private lrcLoadSeq = 0;
  private analysisSeq = 0;
  private startSeq = 0;
  private previewSeq = 0;
  private recordGen = 0;
  private matchStartTimer: ReturnType<typeof setTimeout> | null = null;

  private lastResultChart: ChartData | null = null;
  private lastResultStats: ScoreStats | null = null;
  private lastResultOptions: ResultDisplayOptions | null = null;
  private lastDuelOpponentSig = '';

  private editorInitialized = false;
  private editorTestPlay = false;
  private editorTrackId = DEFAULT_EDITOR_TRACKS[0]!.id;
  private editorLocalBuffer: AudioBuffer | null = null;
  private editorSeekMs = 0;
  private editorPlaySeq = 0;

  private rafId: number | null = null;
  private lastRafMs = 0;
  private mounted = false;
  private audioUnlocked = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.offsetMs = clampOffset(readStoredNumber(STORAGE_OFFSET_KEY, DEFAULT_OFFSET_MS));
    this.musicVolume = clamp(readStoredNumber(STORAGE_MUSIC_VOL_KEY, DEFAULT_MUSIC_VOLUME), 0, 1);
    this.sfxVolume = clamp(readStoredNumber(STORAGE_SFX_VOL_KEY, DEFAULT_SFX_VOLUME), 0, 1);
    this.tutorialCompleted = readStoredFlag(STORAGE_TUTORIAL_DONE_KEY);
    this.autoplay = readAutoplayQueryParam();
    this.keyBindings = loadKeyBindings();
    this.sealText = loadSealText();
    this.storyProgress = loadStoryProgress(this.tutorialCompleted ? 'normal' : 'easy');

    const dailyFeihua = getDailyFeihuaChar();
    this.menuSelection = {
      songId: 'moren',
      difficulty: this.tutorialCompleted ? 'normal' : 'easy',
      mode: 'solo',
      modifiers: [],
      feihuaChar: dailyFeihua,
      recordPv: false,
    };
    this.activeRun = {
      mode: 'solo',
      modifiers: [],
      feihuaChar: null,
      recordPv: false,
    };

    this.shell = document.createElement('div');
    this.shell.className = 'app-shell';
    this.shell.dataset.theme = this.currentTheme;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'stage-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');

    this.uiLayer = document.createElement('div');
    this.uiLayer.className = 'ui-layer';

    this.shell.append(this.canvas, this.uiLayer);

    this.renderer = new StageRenderer(this.canvas);
    this.renderer.setKeyBindings(this.keyBindings);

    this.audio = new AudioManager();
    this.audio.setOffsetMs(this.offsetMs);
    this.audio.setMusicVolume(this.musicVolume);
    this.audio.setSfxVolume(this.sfxVolume);

    this.recorder = StageRecorder.isSupported() ? new StageRecorder(this.canvas) : null;

    this.pointer = new PointerInputController({
      canvas: this.canvas,
      enabled: false,
      onGesture: (gesture) => this.handlePointerGesture(gesture),
    });

    this.mp = new MultiplayerSession({
      onStateChange: (state) => this.handleMultiplayerStateChange(state),
      onStartMatch: (ev) => {
        void this.handleIncomingStartMatch(ev.chartId, ev.startAtServerTimeMs);
      },
      onDuelClaim: () => {
        if (this.phase === 'playing' && this.engine) {
          this.processEngineEvents(this.engine.markDuelClaimedByOpponent());
        }
      },
      onInterference: (ev) => {
        if (this.phase === 'playing' && this.engine) {
          const sender = this.mp.players.find((p) => p.playerId === ev.fromPlayerId)?.displayName;
          this.processEngineEvents(this.engine.applyInterference(ev.kind, ev.durationMs, sender));
        }
      },
      onMatchConfig: (ev) => {
        if (!this.mp.isHost) {
          const { songId, difficulty } = this.parseMatchChartId(ev.chartId, ev.synthTrackId);
          this.menuSelection = {
            ...this.menuSelection,
            songId,
            difficulty,
            modifiers: [...ev.modifiers],
            feihuaChar: ev.feihuaChar ?? this.menuSelection.feihuaChar,
          };
          this.menuView.setSelection({
            songId,
            difficulty,
            modifiers: [...ev.modifiers],
            feihuaChar: this.menuSelection.feihuaChar,
          });
        }
      },
      onAbortMatch: (ev) => {
        this.cancelPendingMatchStart();
        if (this.multiplayerModal.isOpen()) {
          this.multiplayerModal.setError(ev.reason);
        } else if (this.phase === 'playing' && this.activeRun.mode === 'duel') {
          this.hudView.showBanner(`联机中断：${ev.reason}`, 'warn', 2400);
        }
      },
    });

    this.menuView = new MenuView(
      {
        onThemeChange: (theme) => this.handlePreviewThemeChange(theme),
        onStartDemo: (selection) => {
          void this.handleStartDemoClick(selection);
        },
        onStartTutorial: () => {
          void this.startTutorial();
        },
        onAudioFileSelected: (file) => {
          void this.handleAudioFileSelected(file);
        },
        onLrcFileSelected: (file) => {
          void this.handleLrcFileSelected(file);
        },
        onChartFileSelected: (file, text) => {
          this.handleChartFileSelected(file, text);
        },
        onAutoSwitchThemeChange: (enabled) => this.handleAutoSwitchThemeChange(enabled),
        onBeatSnapChange: (enabled) => this.handleBeatSnapChange(enabled),
        onStartLocal: (selection) => {
          void this.startLocal(selection);
        },
        onOffsetChange: (ms) => this.handleOffsetChange(ms),
        onMusicVolumeChange: (vol) => this.handleMusicVolumeChange(vol),
        onSfxVolumeChange: (vol) => this.handleSfxVolumeChange(vol),
        onSongPreview: (id) => {
          if (id) void this.previewSong(id);
          else this.stopSongPreview();
        },
        onSongChange: (songId) => {
          this.menuSelection.songId = songId;
          this.syncMultiplayerMatchConfig();
        },
        onDifficultyChange: (difficulty) => {
          this.menuSelection.difficulty = difficulty;
          this.syncMultiplayerMatchConfig();
          if (this.localLrcText !== null && !this.localImportedChart) this.rebuildLocalChart();
        },
        onModeChange: (mode) => {
          this.menuSelection.mode = mode;
          if (this.localLrcText !== null && !this.localImportedChart) this.rebuildLocalChart();
        },
        onModifiersChange: (modifiers) => {
          this.menuSelection.modifiers = [...modifiers];
          this.syncMultiplayerMatchConfig();
        },
        onFeihuaCharChange: (char) => {
          this.menuSelection.feihuaChar = char;
          this.syncMultiplayerMatchConfig();
          if (this.localLrcText !== null && !this.localImportedChart) this.rebuildLocalChart();
        },
        onRecordPvChange: (enabled) => {
          this.menuSelection.recordPv = Boolean(enabled && this.recorder !== null);
        },
        onOpenKeybinds: () => this.openKeybindModal(),
        onOpenEditor: () => {
          void this.openEditor(true);
        },
        onOpenMultiplayer: () => this.openMultiplayerModal(),
        onStartStory: () => {
          void this.openStory();
        },
        onDivaPoke: () => this.playUiSfx(),
      },
      {
        theme: this.previewTheme,
        offsetMs: this.offsetMs,
        musicVolume: this.musicVolume,
        sfxVolume: this.sfxVolume,
        autoSwitchTheme: this.autoSwitchTheme,
        beatSnap: this.beatSnap,
        tutorialCompleted: this.tutorialCompleted,
        songs: MENU_SONGS,
        songId: this.menuSelection.songId,
        difficulty: this.menuSelection.difficulty,
        mode: this.menuSelection.mode,
        modifiers: this.menuSelection.modifiers,
        feihuaChars: FEIHUA_THEMES,
        feihuaChar: dailyFeihua,
        recordSupported: this.recorder !== null,
        recordPv: false,
        multiplayer: { connected: false },
        storyBadge: getStoryMenuBadge(this.storyProgress),
      },
    );
    this.menuView.setKeySummary(buildKeySummary(this.keyBindings));

    this.hudView = new HudView({
      onPauseClick: () => this.pause(),
      onOverdriveClick: () => this.handleOverdriveClick(),
    });
    this.hudView.setAutoplay(this.autoplay);
    this.hudView.setOverdriveKeyHint(getOverdriveHint(this.keyBindings));

    this.tutorialView = new TutorialView({
      onStartStep: () => {
        void this.beginTutorialStep();
      },
      onRetryStep: () => {
        void this.beginTutorialStep();
      },
      onSkipStep: () => this.skipTutorialStep(),
      onSelectStep: (idx) => this.selectTutorialStep(idx),
      onExit: () => this.returnToMenu(),
    });
    this.tutorialView.setKeyBindings(this.keyBindings);

    this.storyView = new StoryView(
      {
        onExitToMenu: () => {
          this.activeStoryStage = null;
          this.pendingStoryPost = null;
          this.stopStoryBgm();
          this.returnToMenu();
        },
        onThemeChange: (theme) => {
          if (this.phase === 'story') {
            this.applyTheme(theme);
            this.renderer.setPreviewTheme(theme);
          }
        },
        onBgmChange: (bgm, theme) => {
          void this.handleStoryBgmChange(bgm, theme);
        },
        onPlaySfx: (kind, theme) => {
          this.playStorySfx(kind, theme);
        },
        onDialogueChoice: (choiceId, optionId, delta) => {
          this.handleStoryDialogueChoice(choiceId, optionId, delta);
        },
        onChapterStoryComplete: (chapterId) => {
          this.handleStoryChapterComplete(chapterId);
        },
        onStartStage: (chapterId, difficulty) => {
          void this.startStoryStage(chapterId, difficulty);
        },
        onSkipStageWithBranch: (chapterId, branchId) => {
          this.handleStorySkipStage(chapterId, branchId);
        },
        onEndingComplete: (endingId) => {
          this.handleStoryEndingComplete(endingId);
        },
        onDifficultyChange: (difficulty) => {
          this.storyProgress = setStoryPreferredDifficulty(this.storyProgress, difficulty);
          this.storyView.setProgress(this.storyProgress);
        },
        onResetProgress: () => {
          this.storyProgress = resetStoryProgress(this.storyProgress.preferredDifficulty);
          this.syncStoryProgressViews();
          this.playStorySfx('ui', this.currentTheme);
        },
      },
      this.storyProgress,
    );

    this.pauseView = new PauseView(
      {
        onResume: () => this.resume(),
        onRestart: () => this.restart(),
        onSkipStep: () => this.skipTutorialStep(),
        onReturnMenu: () => this.returnToMenu(),
        onOffsetChange: (ms) => this.handleOffsetChange(ms),
        onMusicVolumeChange: (vol) => this.handleMusicVolumeChange(vol),
        onSfxVolumeChange: (vol) => this.handleSfxVolumeChange(vol),
        onOpenKeybinds: () => this.openKeybindModal(),
      },
      this.offsetMs,
      { musicVolume: this.musicVolume, sfxVolume: this.sfxVolume },
    );

    this.resultView = new ResultView({
      onRestart: () => this.restart(),
      onReturnMenu: () => this.returnToMenu(),
      onStartDemo: () => {
        void this.startDemo();
      },
      onContinueStory: () => this.handleContinueStoryFromResult(),
      onSealChange: (text, canvas) => this.handleSealChange(text, canvas),
      onExportScroll: (canvas) => this.handleExportScroll(canvas),
      onExportVideo: () => this.handleExportVideo(),
    });

    this.keybindModal = new KeybindModal({
      onSave: (bindings) => this.handleKeybindingsSaved(bindings),
      onClose: () => this.syncInputEnabled(),
      onSelectPreset: (preset) => getPresetBindings(preset),
      onResetDefault: () => resetKeyBindings(),
      findConflicts: (b) => findKeyConflicts(b),
      findCoopConflicts: (b) => findCoopKeyConflicts(b),
      formatKeyCode: (code) => formatKeyCode(code),
    });

    this.multiplayerModal = new MultiplayerModal({
      onConnect: (req) => this.handleMultiplayerConnect(req),
      onDisconnect: () => this.handleMultiplayerDisconnect(),
      onToggleReady: () => {
        this.mp.toggleReady();
      },
      onStartMatch: () => this.handleHostStartMatch(),
      onClose: () => this.syncInputEnabled(),
    });

    this.editorView = new ChartEditorView({
      onSelectTrack: (track) => this.handleEditorSelectTrack(track),
      onPickLocalAudio: (file) => this.handleEditorPickAudio(file),
      onPlay: (songTimeMs, rate) => {
        void this.handleEditorPlay(songTimeMs, rate);
      },
      onPause: () => {
        this.editorPlaySeq += 1;
        this.editorSeekMs = this.audio.getSongTimeMs();
        this.audio.pause();
      },
      onSeek: (songTimeMs) => {
        this.editorPlaySeq += 1;
        this.editorSeekMs = songTimeMs;
        if (this.audio.getCurrentBuffer()) {
          this.audio.seek(songTimeMs);
        }
      },
      onPlaybackRateChange: (rate) => {
        this.audio.setPlaybackRate(rate);
      },
      onTestPlay: (chart) => {
        void this.handleEditorTestPlay(chart);
      },
      onReturnMenu: () => {
        this.editorPlaySeq += 1;
        this.editorTestPlay = false;
        this.audio.stop();
        this.audio.setPlaybackRate(1);
        this.returnToMenu();
      },
      onThemePreview: (theme) => {
        if (this.phase === 'editor') {
          this.applyTheme(theme);
          this.renderer.setPreviewTheme(theme);
        }
      },
      hooks: {
        onPreviewEvents: (events) => {
          for (const ev of events) {
            if (ev.kind === 'sfx') {
              this.audio.playSfx(ev.sfx, ev.theme, ev.tone, ev.intensity);
            }
          }
        },
      },
    });

    this.uiLayer.append(
      this.menuView.el,
      this.hudView.el,
      this.tutorialView.el,
      this.storyView.el,
      this.pauseView.el,
      this.resultView.el,
      this.editorView.el,
      this.keybindModal.el,
      this.multiplayerModal.el,
    );

    this.input = new InputController({
      isActive: () =>
        this.phase === 'playing' &&
        !this.keybindModal.isOpen() &&
        !this.multiplayerModal.isOpen(),
      getSongTimeMs: () => this.audio.getSongTimeMs(),
      keyBindings: this.keyBindings,
      mode: 'solo',
      allowAlphaKeys: false,
      enabled: true,
      onKeyDown: (code, repeat) => this.handleGameKeyDown(code, repeat),
      onKeyUp: (code) => this.handleGameKeyUp(code),
      onBlur: () => this.handleWindowBlur(),
      onPause: () => this.handlePauseToggle(),
      onRestart: () => this.restart(),
    });
  }

  public mount(): void {
    if (this.mounted) return;
    this.mounted = true;

    this.root.replaceChildren(this.shell);
    preloadDivaAssets();
    this.renderer.resize();
    this.renderer.reset(this.previewTheme);
    this.renderer.setPreviewTheme(this.previewTheme);
    this.setPhase('menu');

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('keydown', this.handleTutorialKeyDown);
    window.addEventListener('keyup', this.handleTutorialKeyUp);
    window.addEventListener('blur', this.handleTutorialBlur);
    this.input.attach();
    this.pointer.attach();
    this.syncInputEnabled();
    this.attachDebugHelper();

    this.lastRafMs = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  public dispose(): void {
    if (!this.mounted) return;
    this.mounted = false;

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.cancelPendingMatchStart();
    this.cancelRecording();

    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.stopSongPreview();
    window.removeEventListener('keydown', this.handleTutorialKeyDown);
    window.removeEventListener('keyup', this.handleTutorialKeyUp);
    window.removeEventListener('blur', this.handleTutorialBlur);
    this.tutorialPressedKeys.clear();
    this.input.detach();
    this.pointer.dispose();
    this.recorder?.dispose();
    this.mp.dispose();
    this.keybindModal.dispose();
    this.multiplayerModal.dispose();
    this.editorView.dispose();
    this.storyView.dispose();
    this.hudView.dispose();
    this.resultView.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    delete (window as WindowWithDebug).__inkAndBeat;
    this.shell.remove();
  }

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden && this.phase === 'menu') this.stopSongPreview();
  };

  private stopSongPreview(): void {
    ++this.previewSeq;
    this.audio.stopPreview();
    this.menuView.setPreviewState('idle');
  }

  private async previewSong(id: SynthTrackId): Promise<void> {
    if (this.phase !== 'menu' || this.menuView.getActiveTab() !== 'songs') return;
    this.stopSongPreview();
    const seq = this.previewSeq;
    this.menuView.setPreviewState('loading');
    try {
      const [, buffer] = await Promise.all([this.unlockAudio(), this.audio.loadSynthTrack(id)]);
      // Rapid switching or leaving the menu can invalidate a pending decode.
      if (seq !== this.previewSeq) return;
      const { startSec, durationSec } = SYNTH_TRACK_SPECS[id].preview;
      this.audio.playPreview(buffer, startSec, durationSec, () => this.menuView.setPreviewState('idle'));
      this.menuView.setPreviewState('playing', durationSec);
    } catch {
      if (seq === this.previewSeq) this.menuView.setPreviewState('error');
    }
  }

  public async startDemo(selection?: MenuSelection): Promise<void> {
    this.stopSongPreview();
    this.activeStoryStage = null;
    this.pendingStoryPost = null;
    const sel: MenuSelection = selection
      ? { ...selection, modifiers: [...selection.modifiers] }
      : { ...this.menuView.getSelection(), modifiers: [...this.menuView.getSelection().modifiers] };
    this.menuSelection = sel;
    this.editorTestPlay = false;

    const seq = ++this.startSeq;
    this.cancelPendingMatchStart();
    this.menuView.setError(null);
    this.menuView.setTutorialLoading(false);
    this.menuView.setDemoLoading(true);
    this.resultView.setDemoLoading(true);

    try {
      await this.unlockAudio();
      let chart: ChartData;
      let buffer: AudioBuffer;
      let feihuaChar: string | null = null;

      if (sel.mode === 'medley') {
        feihuaChar = sel.feihuaChar || getDailyFeihuaChar();
        const bundle = createFeihualingMedley(feihuaChar, sel.difficulty);
        chart = bundle.chart;
        feihuaChar = bundle.feihuaChar;
        buffer = await this.audio.loadMedley(bundle.segments, bundle.chart.meta.durationMs);
      } else {
        const songId = toSynthTrackId(sel.songId, 'moren');
        chart = createBuiltInChart(songId, sel.difficulty);
        buffer = await this.audio.loadSynthTrack(songId);
      }

      if (seq !== this.startSeq || !this.mounted) return;
      this.clearTutorialSession();
      this.beginPlay(chart, buffer, {
        mode: sel.mode,
        modifiers: sel.modifiers,
        feihuaChar,
        recordPv: sel.recordPv,
      });
    } catch (err) {
      if (seq !== this.startSeq || !this.mounted) return;
      this.menuView.setError(getErrorMessage(err, '内置曲目音频初始化失败，请重试。'));
    } finally {
      if (seq === this.startSeq && this.mounted) {
        this.menuView.setDemoLoading(false);
        this.resultView.setDemoLoading(false);
      }
    }
  }

  public async startTutorial(initialStepIndex = 0): Promise<void> {
    this.stopSongPreview();
    this.activeStoryStage = null;
    this.pendingStoryPost = null;
    const stepIndex = clamp(Math.floor(initialStepIndex), 0, TUTORIAL_STEPS.length - 1);
    const seq = ++this.startSeq;
    this.editorTestPlay = false;
    this.cancelPendingMatchStart();
    this.menuView.setError(null);
    this.menuView.setDemoLoading(false);
    this.resultView.setDemoLoading(false);
    this.menuView.setTutorialLoading(true);

    try {
      await this.unlockAudio();
      const step = TUTORIAL_STEPS[stepIndex]!;
      await this.audio.getTutorialBuffer(step.audioVariant);
      for (const variant of ['ink', 'glitch', 'finale'] as const) {
        if (variant !== step.audioVariant) {
          void this.audio.getTutorialBuffer(variant).catch(() => {});
        }
      }
      if (seq !== this.startSeq || !this.mounted) return;

      this.audio.stop();
      this.audio.setPlaybackRate(1);
      this.audio.setDryInk(0);
      this.audio.setOverdrive(false);
      this.engine?.clearHeldKeys();
      this.lastSnapshot = null;
      this.tutorialSession = {
        stepIndex,
        stage: 'briefing',
        passedIndices: new Set<number>(),
        stepResults: Array<ScoreStats | null>(TUTORIAL_STEPS.length).fill(null),
        allResolvedAtMs: null,
      };
      this.openTutorialBriefing(stepIndex, null);
    } catch (err) {
      if (seq !== this.startSeq || !this.mounted) return;
      this.menuView.setError(getErrorMessage(err, '新手教程音频初始化失败，请重试。'));
    } finally {
      if (seq === this.startSeq && this.mounted) {
        this.menuView.setTutorialLoading(false);
      }
    }
  }

  public async startLocal(selection?: MenuSelection): Promise<void> {
    this.activeStoryStage = null;
    this.pendingStoryPost = null;
    const sel: MenuSelection = selection
      ? { ...selection, modifiers: [...selection.modifiers] }
      : { ...this.menuView.getSelection(), modifiers: [...this.menuView.getSelection().modifiers] };
    this.menuSelection = sel;
    this.editorTestPlay = false;

    if (this.isAudioLoading || this.isLrcLoading) return;

    const seq = ++this.startSeq;
    this.cancelPendingMatchStart();

    if (this.localImportedChart) {
      const imported = this.localImportedChart;
      try {
        await this.unlockAudio();
        let buffer: AudioBuffer;
        if (this.localAudio) {
          buffer = this.localAudio.buffer;
        } else if (imported.meta.synthTrackId) {
          buffer = await this.audio.loadSynthTrack(imported.meta.synthTrackId);
        } else {
          this.menuView.setError('该自定义谱面需要搭配本地音频文件。');
          return;
        }
        if (seq !== this.startSeq || !this.mounted) return;
        this.clearTutorialSession();
        this.beginPlay(imported, buffer, {
          mode: sel.mode,
          modifiers: sel.modifiers,
          feihuaChar: sel.mode === 'medley' ? sel.feihuaChar : null,
          recordPv: sel.recordPv,
        });
      } catch (err) {
        if (seq !== this.startSeq || !this.mounted) return;
        this.menuView.setError(getErrorMessage(err, '启动自定义谱面失败，请重试。'));
      }
      return;
    }

    if (!this.localAudio || !this.localLrcText) return;
    if (this.beatSnap && !this.analysisCache.has(this.localAudio.buffer)) {
      await this.ensureLocalAnalysis(this.localAudio.buffer);
      if (seq !== this.startSeq || !this.mounted) return;
    }
    this.rebuildLocalChart();
    if (!this.localChart || this.localChart.notes.length === 0) return;

    const chartSnapshot = this.localChart;
    const bufferSnapshot = this.localAudio.buffer;
    const audioSeq = this.audioLoadSeq;
    const lrcSeq = this.lrcLoadSeq;

    try {
      await this.unlockAudio();
      if (
        seq !== this.startSeq ||
        audioSeq !== this.audioLoadSeq ||
        lrcSeq !== this.lrcLoadSeq ||
        !this.mounted
      ) {
        return;
      }
      this.clearTutorialSession();
      this.beginPlay(chartSnapshot, bufferSnapshot, {
        mode: sel.mode,
        modifiers: sel.modifiers,
        feihuaChar: sel.mode === 'medley' ? sel.feihuaChar : null,
        recordPv: sel.recordPv,
      });
    } catch (err) {
      if (seq !== this.startSeq || !this.mounted) return;
      this.menuView.setError(getErrorMessage(err, '启动本地曲目失败，请重试。'));
    }
  }

  public pause(): void {
    if (this.phase !== 'playing' || !this.engine || !this.activeChart) return;
    this.playUiSfx();
    this.blurredWhilePaused = false;
    this.audio.pause();
    if (this.recorder?.isRecording()) {
      this.recorder.pause();
    }

    const songTimeMs = this.audio.getSongTimeMs();
    const snapshot = this.engine.getSnapshot(songTimeMs);
    this.lastSnapshot = snapshot;
    this.hudView.update(snapshot);
    if (this.tutorialSession) {
      const step = TUTORIAL_STEPS[this.tutorialSession.stepIndex]!;
      const label = `${String(step.index + 1).padStart(2, '0')}/${String(TUTORIAL_STEPS.length).padStart(2, '0')} · ${step.shortLabel}`;
      this.pauseView.setMode('tutorial', {
        canSkip: this.tutorialSession.stepIndex < TUTORIAL_STEPS.length - 1,
      });
      this.pauseView.setSongInfo(this.activeChart.meta.title, label);
      this.pauseView.setSessionContext(null);
    } else if (this.activeStoryStage) {
      const spec = STORY_CHAPTERS.find((c) => c.id === this.activeStoryStage!.chapterId);
      const label = spec
        ? `第${spec.numeral}章 · ${snapshot.sectionLabel || spec.title}`
        : snapshot.sectionLabel;
      this.pauseView.setMode('story');
      this.pauseView.setSongInfo(this.activeChart.meta.title, label);
      this.pauseView.setSessionContext(null);
    } else {
      const branchId = snapshot.ink?.activeBranchId;
      const branchLabels = extractBranchLabels(this.activeChart);
      this.pauseView.setMode('standard');
      this.pauseView.setSongInfo(this.activeChart.meta.title, snapshot.sectionLabel);
      this.pauseView.setSessionContext({
        gameMode: this.activeRun.mode,
        modifiers: this.activeRun.modifiers,
        feihuaChar: this.activeRun.feihuaChar,
        branchLabel: branchId ? branchLabels[branchId] ?? branchId : null,
      });
    }
    this.pauseView.setOffsetMs(this.offsetMs);
    this.pauseView.setMusicVolume(this.musicVolume);
    this.pauseView.setSfxVolume(this.sfxVolume);
    this.setPhase('paused');
  }

  public resume(): void {
    if (this.phase !== 'paused' || !this.engine) return;
    if (this.keybindModal.isOpen() || this.multiplayerModal.isOpen()) return;
    this.playUiSfx();
    const resumeSongTimeMs = this.audio.getSongTimeMs();
    const reacquireGraceMs = this.blurredWhilePaused ? 250 : 0;
    this.blurredWhilePaused = false;
    this.engine.syncHeldKeys(this.input.getPhysicalKeys(), resumeSongTimeMs, reacquireGraceMs);
    this.audio.resume();
    if (this.recorder?.getState() === 'paused') {
      this.recorder.resume();
    }
    this.lastRafMs = performance.now();
    this.setPhase('playing');
  }

  public restart(): void {
    if (this.keybindModal.isOpen() || this.multiplayerModal.isOpen()) return;
    if (this.tutorialSession) {
      if (this.phase === 'playing' || this.phase === 'paused') {
        void this.beginTutorialStep();
      } else if (this.phase === 'tutorial' && this.tutorialSession.stage === 'retry') {
        void this.beginTutorialStep();
      } else if (this.phase === 'result') {
        void this.startTutorial(0);
      }
      return;
    }
    if (!this.activeChart || !this.activeBuffer) return;
    if (this.phase !== 'playing' && this.phase !== 'paused' && this.phase !== 'result') return;
    this.beginPlay(this.activeChart, this.activeBuffer, this.activeRun);
  }

  public returnToMenu(): void {
    this.startSeq += 1;
    this.cancelPendingMatchStart();
    this.cancelRecording();
    this.blurredWhilePaused = false;
    this.menuView.setDemoLoading(false);
    this.menuView.setTutorialLoading(false);
    this.resultView.setDemoLoading(false);
    this.clearTutorialSession();
    this.playUiSfx();
    this.audio.stop();
    this.audio.setPlaybackRate(1);
    this.audio.setDryInk(0);
    this.audio.setOverdrive(false);
    this.lastDryInk = -1;
    this.lastOverdrive = null;
    this.engine?.clearHeldKeys();
    this.pointer.clearTrails();
    this.renderer.setPointerTrails([]);
    this.lastSnapshot = null;

    if (this.activeStoryStage && this.phase !== 'story') {
      this.activeStoryStage = null;
      this.pendingStoryPost = null;
      this.setPhase('story');
      this.storyView.showHub(this.storyProgress);
      return;
    }

    if (this.editorTestPlay && this.phase !== 'editor') {
      this.editorTestPlay = false;
      const editorTheme = this.editorView.getChart().meta.initialTheme;
      this.applyTheme(editorTheme);
      this.renderer.reset(editorTheme);
      this.renderer.setPreviewTheme(editorTheme);
      void this.openEditor(false);
      return;
    }

    this.applyTheme(this.previewTheme);
    this.renderer.reset(this.previewTheme);
    this.renderer.setPreviewTheme(this.previewTheme);
    this.setPhase('menu');
  }

  public seek(ms: number): void {
    if (!this.activeChart || !this.engine) return;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    if (!Number.isFinite(ms)) return;

    const durationMs = this.activeChart.meta.durationMs;
    const audioDurMs = this.audio.getDurationMs();
    const maxSeekMs = audioDurMs > 0 ? Math.min(durationMs, audioDurMs) : durationMs;
    const clamped = clamp(ms, 0, maxSeekMs);
    this.audio.seek(clamped);

    const syncedMs = this.audio.getSongTimeMs();
    const engineSeekMs =
      this.phase === 'playing' ? Math.max(clamped - this.offsetMs, syncedMs) : syncedMs;
    this.engine.seekTo(engineSeekMs);
    this.pointer.clearTrails();
    this.renderer.setPointerTrails([]);
    if (this.tutorialSession) {
      this.tutorialSession.allResolvedAtMs = null;
    }

    const nextTheme = this.engine.getTheme();
    this.applyTheme(nextTheme);
    this.renderer.reset(nextTheme);

    const snapshot = this.engine.getSnapshot(engineSeekMs);
    this.lastSnapshot = snapshot;
    this.hudView.clearDoubleHighlight();
    this.hudView.update(snapshot);
    this.renderer.render(snapshot, 0);

    if (this.phase === 'paused') {
      if (this.tutorialSession) {
        const step = TUTORIAL_STEPS[this.tutorialSession.stepIndex]!;
        const label = `${String(step.index + 1).padStart(2, '0')}/${String(TUTORIAL_STEPS.length).padStart(2, '0')} · ${step.shortLabel}`;
        this.pauseView.setSongInfo(this.activeChart.meta.title, label);
      } else {
        this.pauseView.setSongInfo(this.activeChart.meta.title, snapshot.sectionLabel);
      }
    }
  }

  public setAutoplay(enabled: boolean): void {
    this.autoplay = Boolean(enabled);
    this.engine?.setAutoplay(this.autoplay);
    this.hudView.setAutoplay(this.autoplay);
  }

  // ---------- Play & Lifecycle Helpers ----------
  private async handleStartDemoClick(selection: MenuSelection): Promise<void> {
    this.menuSelection = { ...selection, modifiers: [...selection.modifiers] };
    if (selection.mode === 'duel' && this.mp.connected) {
      if (this.mp.isHost) {
        this.handleHostStartMatch();
      } else {
        this.openMultiplayerModal('等待房主开始斗诗。');
      }
      return;
    }
    await this.startDemo(selection);
  }

  private async unlockAudio(): Promise<void> {
    const unlockPromise = this.audio.unlock();
    let timerId: number | null = null;
    try {
      await Promise.race([
        unlockPromise.then(() => {
          this.audioUnlocked = true;
        }),
        new Promise<void>((resolve) => {
          timerId = window.setTimeout(resolve, 250);
        }),
      ]);
    } finally {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    }
    unlockPromise
      .then(() => {
        this.audioUnlocked = true;
      })
      .catch(() => {});
  }

  private playUiSfx(): void {
    if (!this.audioUnlocked) return;
    try {
      this.audio.playSfx('ui', this.currentTheme);
    } catch {
      // Ignore UI SFX failures if audio context is unavailable
    }
  }

  private beginPlay(chart: ChartData, buffer: AudioBuffer, run?: RunConfig): void {
    const isTutorial = this.tutorialSession !== null;
    const tutStep = isTutorial ? TUTORIAL_STEPS[this.tutorialSession!.stepIndex] ?? null : null;
    const config: RunConfig = isTutorial
      ? { mode: 'solo', modifiers: [], feihuaChar: null, recordPv: false }
      : run
        ? { ...run, modifiers: [...run.modifiers] }
        : { mode: 'solo', modifiers: [], feihuaChar: null, recordPv: false };

    const effects = resolveModifierEffects(config.modifiers);
    const preparedChart = isTutorial ? chart : prepareChartForRun(chart, config.mode, effects);

    this.cancelRecording();
    this.audio.stop();
    this.blurredWhilePaused = false;
    this.activeRun = config;
    this.activeChart = chart;
    this.activeBuffer = buffer;
    this.lastResultChart = null;
    this.lastResultStats = null;
    this.lastResultOptions = null;
    this.lastDuelOpponentSig = '';
    this.lastDryInk = -1;
    this.lastOverdrive = null;

    this.audio.setPlaybackRate(isTutorial ? 1 : effects.speedMultiplier);
    this.audio.setDryInk(0);
    this.audio.setOverdrive(false);

    this.engine = new GameEngine(preparedChart, {
      autoplay: this.autoplay,
      mode: config.mode,
      modifiers: config.modifiers,
      keyBindings: this.keyBindings,
      feihuaChar: config.mode === 'medley' ? config.feihuaChar : null,
      initialInkGauge: tutStep?.initialInkGauge,
      onPauseRequest: () => this.handlePauseToggle(),
      onRestartRequest: () => this.restart(),
    });

    this.input.setKeyBindings(this.keyBindings);
    this.input.setMode(isTutorial ? 'solo' : config.mode);
    this.input.setAllowAlphaKeys(!isTutorial && effects.pinyinHint);
    this.pointer.clearTrails();
    this.renderer.setPointerTrails([]);
    this.renderer.setKeyBindings(this.keyBindings);

    const initialTheme = this.engine.getTheme();
    this.applyTheme(initialTheme);
    this.renderer.reset(initialTheme);
    this.hudView.reset();
    this.hudView.setAutoplay(this.autoplay);
    this.hudView.setOverdriveVisible(!isTutorial || Boolean(tutStep?.enableOverdrive));
    this.hudView.setOverdriveKeyHint(getOverdriveHint(this.keyBindings));
    this.hudView.setBranchLabels(extractBranchLabels(preparedChart));
    if (!isTutorial && config.mode === 'duel' && this.mp.opponent) {
      this.syncHudOpponent(this.mp.getState());
    } else {
      this.hudView.setOpponent(null);
    }

    this.audio.play(buffer, 0);

    const shouldRecord = !isTutorial && config.recordPv && this.recorder !== null;
    if (shouldRecord && this.recorder) {
      try {
        this.recorder.clear();
        this.recorder.setAudioStream(this.audio.getCaptureStream());
        this.recorder.start(30);
        this.hudView.setRecording(this.recorder.isRecording());
      } catch {
        this.hudView.setRecording(false);
      }
    } else {
      this.hudView.setRecording(false);
    }

    this.setPhase('playing');

    const snapshot = this.engine.getSnapshot(this.audio.getSongTimeMs());
    this.lastSnapshot = snapshot;
    this.hudView.update(snapshot);
    this.renderer.render(snapshot, 0);
  }

  private setPhase(phase: GamePhase): void {
    if (this.phase === 'menu' && phase !== 'menu') this.stopSongPreview();
    if (this.phase === 'story' && phase !== 'story') this.stopStoryBgm();
    this.phase = phase;
    this.shell.dataset.phase = phase;
    const showTutorial =
      this.tutorialSession !== null && (phase === 'tutorial' || phase === 'playing');
    this.menuView.setVisible(phase === 'menu');
    this.hudView.setVisible(phase === 'playing' || phase === 'paused');
    this.tutorialView.setVisible(showTutorial);
    this.storyView.setVisible(phase === 'story');
    this.pauseView.setVisible(phase === 'paused');
    this.resultView.setVisible(phase === 'result');
    this.editorView.setVisible(phase === 'editor');

    const effects = resolveModifierEffects(this.activeRun.modifiers);
    this.input.setAllowAlphaKeys(
      phase === 'playing' && this.tutorialSession === null && effects.pinyinHint,
    );
    this.syncInputEnabled();
  }

  private syncInputEnabled(): void {
    const modalOpen = this.keybindModal.isOpen() || this.multiplayerModal.isOpen();
    this.input.setEnabled(!modalOpen && this.phase !== 'editor' && this.phase !== 'story');
    const allowPointer = !modalOpen && this.phase === 'playing';
    this.pointer.setEnabled(allowPointer);
    if (!allowPointer) {
      this.pointer.clearTrails();
    }
  }

  private cancelRecording(): void {
    this.recordGen += 1;
    this.hudView.setRecording(false);
    if (!this.recorder) return;
    this.recorder.abort();
    this.recorder.clear();
  }

  private clearTutorialSession(): void {
    this.tutorialSession = null;
    this.tutorialPressedKeys.clear();
    this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
    this.tutorialView.setVisible(false);
    this.pauseView.setMode('standard');
  }

  private openTutorialBriefing(stepIndex: number, prevPassNote: string | null): void {
    const session = this.tutorialSession;
    if (!session) return;
    const step = TUTORIAL_STEPS[stepIndex]!;
    session.stepIndex = stepIndex;
    session.stage = 'briefing';
    session.allResolvedAtMs = null;

    this.audio.stop();
    this.audio.setPlaybackRate(1);
    this.audio.setDryInk(0);
    this.audio.setOverdrive(false);
    this.engine?.clearHeldKeys();
    this.blurredWhilePaused = false;

    this.applyTheme(step.initialTheme);
    this.renderer.setPreviewTheme(step.initialTheme);
    this.setPhase('tutorial');
    this.tutorialView.showBriefing(step, session.passedIndices, prevPassNote, TUTORIAL_STEPS.length);
    this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
  }

  private async beginTutorialStep(): Promise<void> {
    const session = this.tutorialSession;
    if (!session) return;
    const step = TUTORIAL_STEPS[session.stepIndex]!;
    const seq = ++this.startSeq;

    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.tutorialView.setStartLoading(true);
    this.playUiSfx();

    try {
      await this.unlockAudio();
      const buffer = await this.audio.getTutorialBuffer(step.audioVariant);
      if (seq !== this.startSeq || !this.mounted || this.tutorialSession !== session) return;

      session.stage = 'playing';
      session.allResolvedAtMs = null;
      this.tutorialView.setStartLoading(false);
      this.tutorialView.showPlaying(step, TUTORIAL_STEPS.length);
      this.beginPlay(step.chart, buffer);
      if (this.lastSnapshot) {
        this.tutorialView.updatePlaying(step, this.lastSnapshot);
      }
      this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
    } catch (err) {
      if (seq !== this.startSeq || !this.mounted || this.tutorialSession !== session) return;
      this.tutorialView.setStartLoading(false);
      this.menuView.setError(getErrorMessage(err, '教程音频加载失败，请重试。'));
      this.returnToMenu();
    }
  }

  private skipTutorialStep(): void {
    const session = this.tutorialSession;
    if (!session) return;
    this.startSeq += 1;
    this.playUiSfx();
    this.audio.stop();
    this.engine?.clearHeldKeys();
    this.blurredWhilePaused = false;

    const nextIndex = session.stepIndex + 1;
    if (nextIndex < TUTORIAL_STEPS.length) {
      this.openTutorialBriefing(nextIndex, null);
    } else if (session.passedIndices.size > 0) {
      this.finishTutorial();
    } else {
      this.returnToMenu();
    }
  }

  private selectTutorialStep(stepIndex: number): void {
    const session = this.tutorialSession;
    if (!session) return;
    if (stepIndex < 0 || stepIndex >= TUTORIAL_STEPS.length) return;
    if (stepIndex === session.stepIndex && session.stage === 'briefing') return;
    this.startSeq += 1;
    this.playUiSfx();
    this.openTutorialBriefing(stepIndex, null);
  }

  private finalizeTutorialStep(stats: ScoreStats): void {
    const session = this.tutorialSession;
    if (!session || session.stage !== 'playing' || this.phase !== 'playing' || !this.engine) return;

    const step = TUTORIAL_STEPS[session.stepIndex]!;
    const snapshot = this.engine.getSnapshot(this.audio.getSongTimeMs());
    const evaluation = evaluateTutorialStep(step, snapshot.notes);

    this.audio.stop();
    this.engine.clearHeldKeys();
    session.allResolvedAtMs = null;

    if (evaluation.passed) {
      session.passedIndices.add(step.index);
      session.stepResults[step.index] = stats;
      this.playUiSfx();
      const nextIndex = step.index + 1;
      if (nextIndex < TUTORIAL_STEPS.length) {
        const passNote = `✓ 已掌握第 ${String(step.index + 1).padStart(2, '0')} 节「${step.shortLabel}」 · ${evaluation.summary}`;
        this.openTutorialBriefing(nextIndex, passNote);
      } else {
        this.finishTutorial();
      }
      return;
    }

    session.stage = 'retry';
    this.applyTheme(step.initialTheme);
    this.renderer.setPreviewTheme(step.initialTheme);
    this.setPhase('tutorial');
    this.tutorialView.showRetry(step, session.passedIndices, evaluation, TUTORIAL_STEPS.length);
    this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
  }

  private finishTutorial(): void {
    const session = this.tutorialSession;
    if (!session) return;
    session.stage = 'complete';
    session.allResolvedAtMs = null;

    if (!this.tutorialCompleted) {
      this.tutorialCompleted = true;
      writeStoredFlag(STORAGE_TUTORIAL_DONE_KEY, true);
      this.menuView.setTutorialCompleted(true);
    }

    const { stats, passedCount } = combineTutorialStats(session.stepResults);
    const displayChart = TUTORIAL_STEPS[TUTORIAL_STEPS.length - 1]!.chart;
    this.audio.stop();
    this.engine?.clearHeldKeys();
    this.resultView.showResult(displayChart, stats, this.autoplay, {
      mode: 'tutorial',
      passedCount,
      totalSteps: TUTORIAL_STEPS.length,
    });
    this.renderer.setPreviewTheme(this.currentTheme);
    this.setPhase('result');
  }

  private applyTheme(theme: ThemeId): void {
    if (this.currentTheme === theme) return;
    this.currentTheme = theme;
    this.shell.dataset.theme = theme;
  }

  private handlePreviewThemeChange(theme: ThemeId): void {
    this.previewTheme = theme;
    this.playUiSfx();
    if (this.phase === 'menu') {
      this.applyTheme(theme);
      this.renderer.setPreviewTheme(theme);
    }
    if (this.localLrcText !== null && !this.localImportedChart) {
      this.rebuildLocalChart();
    }
  }

  // ---------- Local Import & Offline Analysis ----------
  private async handleAudioFileSelected(file: File): Promise<void> {
    const seq = ++this.audioLoadSeq;
    this.startSeq += 1;
    this.menuView.setDemoLoading(false);
    this.menuView.setTutorialLoading(false);
    this.localAudio = null;
    this.localChart = null;
    this.isAudioLoading = true;
    this.audioErrorMessage = null;
    this.menuView.setError(null);
    this.menuView.setAudioStatus({ kind: 'loading', name: file.name });
    this.menuView.setLocalReady(false);

    try {
      const decoded = await this.audio.loadLocalFile(file);
      if (seq !== this.audioLoadSeq || !this.mounted) return;
      this.isAudioLoading = false;
      this.localAudio = decoded;
      this.menuView.setAudioStatus({
        kind: 'ready',
        name: decoded.name || file.name,
        durationMs: decoded.durationMs,
      });
      if (this.beatSnap && this.localLrcText !== null && !this.localImportedChart) {
        await this.ensureLocalAnalysis(decoded.buffer);
        if (seq !== this.audioLoadSeq || !this.mounted) return;
      }
      this.rebuildLocalChart();
    } catch (err) {
      if (seq !== this.audioLoadSeq || !this.mounted) return;
      this.isAudioLoading = false;
      this.localAudio = null;
      this.localChart = null;
      this.audioErrorMessage = getErrorMessage(err, '无法解码该音频文件，请确认格式有效。');
      this.menuView.setAudioStatus({ kind: 'empty' });
      this.refreshLocalImportedReady();
      this.menuView.setError(this.audioErrorMessage);
    }
  }

  private async handleLrcFileSelected(file: File): Promise<void> {
    const seq = ++this.lrcLoadSeq;
    this.startSeq += 1;
    this.menuView.setDemoLoading(false);
    this.menuView.setTutorialLoading(false);
    this.localImportedChart = null;
    this.menuView.setChartStatus({ kind: 'empty' });
    this.localLrcText = null;
    this.localLrcName = null;
    this.localChart = null;
    this.isLrcLoading = true;
    this.menuView.setError(null);
    this.menuView.setLrcStatus({ kind: 'loading', name: file.name });
    this.menuView.setLocalReady(false);

    try {
      const text = await file.text();
      if (seq !== this.lrcLoadSeq || !this.mounted) return;
      this.isLrcLoading = false;
      this.localLrcText = text;
      this.localLrcName = file.name;
      if (this.beatSnap && this.localAudio && !this.analysisCache.has(this.localAudio.buffer)) {
        await this.ensureLocalAnalysis(this.localAudio.buffer);
        if (seq !== this.lrcLoadSeq || !this.mounted) return;
      }
      this.rebuildLocalChart();
    } catch (err) {
      if (seq !== this.lrcLoadSeq || !this.mounted) return;
      this.isLrcLoading = false;
      this.localLrcText = null;
      this.localLrcName = null;
      this.localChart = null;
      this.menuView.setLrcStatus({ kind: 'empty' });
      this.menuView.setLocalReady(false);
      this.menuView.setError(getErrorMessage(err, '读取歌词文件失败。'));
    }
  }

  private handleChartFileSelected(file: File, text: string): void {
    this.startSeq += 1;
    this.menuView.setError(null);
    try {
      const parsed: unknown = JSON.parse(text);
      const validated = validateChart(parsed);
      this.localImportedChart = validated;
      this.localChart = validated;
      this.menuView.setChartStatus({
        kind: 'ready',
        name: file.name,
        noteCount: validated.notes.length,
      });
      this.refreshLocalImportedReady();
      if (!this.localAudio && !validated.meta.synthTrackId) {
        this.menuView.setError('已导入谱面，请再选择对应的本地音频文件。', 'warning');
      }
    } catch (err) {
      this.localImportedChart = null;
      this.menuView.setChartStatus({ kind: 'empty' });
      this.menuView.setError(getErrorMessage(err, '谱面 JSON 解析或校验失败。'));
      this.rebuildLocalChart();
    }
  }

  private refreshLocalImportedReady(): void {
    if (this.localImportedChart) {
      const ready =
        !this.isAudioLoading &&
        (this.localAudio !== null || this.localImportedChart.meta.synthTrackId !== undefined);
      this.menuView.setLocalReady(ready);
      return;
    }
    this.menuView.setLocalReady(false);
  }

  private async ensureLocalAnalysis(buffer: AudioBuffer): Promise<AudioAnalysis | undefined> {
    const cached = this.analysisCache.get(buffer);
    if (cached) return cached;
    const seq = ++this.analysisSeq;
    try {
      const result = await analyzeAudioBuffer(buffer);
      if (seq !== this.analysisSeq || !this.mounted) return undefined;
      this.analysisCache.set(buffer, result);
      return result;
    } catch {
      return undefined;
    }
  }

  private handleAutoSwitchThemeChange(enabled: boolean): void {
    this.autoSwitchTheme = enabled;
    if (this.localLrcText !== null && !this.localImportedChart) {
      this.rebuildLocalChart();
    }
  }

  private handleBeatSnapChange(enabled: boolean): void {
    this.beatSnap = enabled;
    if (this.localImportedChart || this.localLrcText === null) return;
    if (enabled && this.localAudio && !this.analysisCache.has(this.localAudio.buffer)) {
      const buf = this.localAudio.buffer;
      void this.ensureLocalAnalysis(buf).then(() => {
        if (this.localAudio?.buffer === buf && this.beatSnap && !this.localImportedChart) {
          this.rebuildLocalChart();
        }
      });
      return;
    }
    this.rebuildLocalChart();
  }

  private rebuildLocalChart(): void {
    if (this.localImportedChart) {
      this.localChart = this.localImportedChart;
      this.refreshLocalImportedReady();
      return;
    }
    if (this.isLrcLoading || this.localLrcText === null) {
      this.localChart = null;
      this.menuView.setLocalReady(false);
      return;
    }

    const baseName = this.localAudio?.name || this.localLrcName || '本地曲目';
    const title = stripExtension(baseName);
    const durationMs = this.localAudio?.durationMs ?? 0;
    const analysis =
      this.beatSnap && this.localAudio ? this.analysisCache.get(this.localAudio.buffer) : undefined;
    const warnings: string[] = [];

    try {
      const chart = generateChartFromLrc(this.localLrcText, {
        title,
        durationMs,
        initialTheme: this.previewTheme,
        autoSwitchTheme: this.autoSwitchTheme,
        analysis,
        mode: this.menuSelection.mode,
        feihuaChar:
          this.menuSelection.mode === 'medley' ? this.menuSelection.feihuaChar : undefined,
        difficulty: this.menuSelection.difficulty,
        onWarning: (msg) => warnings.push(msg),
      });
      this.localChart = chart;
      this.menuView.setLrcStatus({
        kind: 'ready',
        name: this.localLrcName ?? 'lyrics.lrc',
        noteCount: chart.notes.length,
      });
      const ready =
        !this.isAudioLoading &&
        !this.isLrcLoading &&
        this.localAudio !== null &&
        chart.notes.length > 0;
      this.menuView.setLocalReady(ready);
      if (chart.notes.length === 0) {
        this.menuView.setError('歌词文件未生成任何可演奏音符，请检查文件内容。');
      } else if (this.localAudio !== null && warnings.length > 0) {
        this.menuView.setError(warnings[0]!, 'warning');
      } else if (this.audioErrorMessage !== null) {
        this.menuView.setError(this.audioErrorMessage);
      } else {
        this.menuView.setError(null);
      }
    } catch (err) {
      this.localChart = null;
      this.menuView.setLocalReady(false);
      if (err instanceof LrcDurationMismatchError) {
        this.menuView.setLrcStatus({
          kind: 'mismatch',
          name: this.localLrcName ?? 'lyrics.lrc',
        });
      } else {
        this.localLrcText = null;
        this.localLrcName = null;
        this.menuView.setLrcStatus({ kind: 'empty' });
      }
      this.menuView.setError(getErrorMessage(err, '解析歌词失败，请检查时间轴格式。'));
    }
  }

  // ---------- Settings, Keybindings & Modals ----------
  private handleOffsetChange(rawMs: number): void {
    const clamped = clampOffset(rawMs);
    this.offsetMs = clamped;
    this.audio.setOffsetMs(clamped);
    this.menuView.setOffsetMs(clamped);
    this.pauseView.setOffsetMs(clamped);
    writeStoredNumber(STORAGE_OFFSET_KEY, clamped);

    if (this.phase === 'paused' && this.engine) {
      const snapshot = this.engine.getSnapshot(this.audio.getSongTimeMs());
      this.lastSnapshot = snapshot;
      this.hudView.update(snapshot);
      this.renderer.render(snapshot, 0);
    }
  }

  private handleMusicVolumeChange(rawVol: number): void {
    const clamped = clamp(rawVol, 0, 1);
    this.musicVolume = clamped;
    this.audio.setMusicVolume(clamped);
    this.menuView.setMusicVolume(clamped);
    this.pauseView.setMusicVolume(clamped);
    writeStoredNumber(STORAGE_MUSIC_VOL_KEY, Number(clamped.toFixed(3)));
  }

  private handleSfxVolumeChange(rawVol: number): void {
    const clamped = clamp(rawVol, 0, 1);
    this.sfxVolume = clamped;
    this.audio.setSfxVolume(clamped);
    this.menuView.setSfxVolume(clamped);
    this.pauseView.setSfxVolume(clamped);
    writeStoredNumber(STORAGE_SFX_VOL_KEY, Number(clamped.toFixed(3)));
  }

  private openKeybindModal(): void {
    this.playUiSfx();
    this.keybindModal.open(cloneKeyBindings(this.keyBindings));
    this.syncInputEnabled();
  }

  private handleKeybindingsSaved(nextBindings: KeyBindings): void {
    this.keyBindings = cloneKeyBindings(nextBindings);
    saveKeyBindings(this.keyBindings);
    this.input.setKeyBindings(this.keyBindings);
    this.engine?.setKeyBindings(this.keyBindings);
    this.renderer.setKeyBindings(this.keyBindings);
    this.hudView.setOverdriveKeyHint(getOverdriveHint(this.keyBindings));
    this.menuView.setKeySummary(buildKeySummary(this.keyBindings));
    this.tutorialView.setKeyBindings(this.keyBindings);
    this.playUiSfx();
    this.syncInputEnabled();
  }

  // ---------- Multiplayer ----------
  private openMultiplayerModal(statusNote?: string): void {
    this.playUiSfx();
    this.multiplayerModal.open(this.toModalState(this.mp.getState(), statusNote));
    this.syncInputEnabled();
  }

  private toModalState(state: MultiplayerSessionState, statusNote?: string): MultiplayerModalState {
    const { songId } = this.parseMatchChartId(
      state.matchConfig?.chartId ?? this.menuSelection.songId,
      state.matchConfig?.synthTrackId,
    );
    return {
      connected: state.connected,
      connecting: state.connecting,
      roomId: state.roomId,
      hostId: state.hostId || null,
      localPlayerId: state.localPlayerId,
      isHost: state.isHost,
      localReady: state.localReady,
      transport: state.transportKind,
      wsUrl: state.endpoint,
      clockOffsetMs: state.clockOffsetMs,
      players: state.players,
      chartTitle: getSongTitleById(songId),
      error: state.error,
      ...(statusNote !== undefined ? { statusNote } : {}),
    };
  }

  private parseMatchChartId(
    rawChartId: string,
    synthTrackId?: SynthTrackId,
  ): { songId: SynthTrackId; difficulty: MenuDifficulty } {
    const [base, diff] = rawChartId.split(':');
    const songId = toSynthTrackId(synthTrackId ?? base, toSynthTrackId(this.menuSelection.songId));
    const difficulty: MenuDifficulty =
      diff === 'master' ? 'master' : diff === 'easy' ? 'easy' : 'normal';
    return { songId, difficulty };
  }

  private syncMultiplayerMatchConfig(): void {
    if (!this.mp.connected || !this.mp.isHost) return;
    const songId = toSynthTrackId(this.menuSelection.songId, 'moren');
    this.mp.setMatchConfig({
      chartId: `${songId}:${this.menuSelection.difficulty}`,
      mode: 'duel',
      modifiers: [...this.menuSelection.modifiers],
      feihuaChar: this.menuSelection.feihuaChar,
      synthTrackId: songId,
    });
  }

  private async handleMultiplayerConnect(req: MultiplayerConnectRequest): Promise<void> {
    try {
      await this.mp.connect({
        roomId: req.roomId,
        displayName: req.displayName,
        transport: req.transport,
        endpoint: req.wsUrl,
      });
      this.syncMultiplayerMatchConfig();
    } catch (err) {
      this.multiplayerModal.setError(getErrorMessage(err, '加入房间失败。'));
    }
  }

  private async handleMultiplayerDisconnect(): Promise<void> {
    this.cancelPendingMatchStart();
    await this.mp.disconnect();
  }

  private handleHostStartMatch(): void {
    if (!this.mp.connected || !this.mp.isHost) return;
    const songId = toSynthTrackId(this.menuSelection.songId, 'moren');
    const chartId = `${songId}:${this.menuSelection.difficulty}`;
    try {
      this.mp.startMatch(chartId, 1500, {
        mode: 'duel',
        modifiers: [...this.menuSelection.modifiers],
        feihuaChar: this.menuSelection.feihuaChar,
        synthTrackId: songId,
      });
    } catch (err) {
      this.multiplayerModal.setError(getErrorMessage(err, '发起斗诗失败。'));
    }
  }

  private handleMultiplayerStateChange(state: MultiplayerSessionState): void {
    this.menuView.setMultiplayerStatus({
      connected: state.connected,
      roomId: state.roomId || undefined,
      playerCount: state.players.length,
      isHost: state.isHost,
      ready: state.localReady,
    });
    if (this.multiplayerModal.isOpen()) {
      this.multiplayerModal.updateState(this.toModalState(state));
    }
    if (this.phase === 'playing' && this.activeRun.mode === 'duel') {
      this.syncHudOpponent(state);
    }
    if (this.phase === 'result' && this.activeRun.mode === 'duel') {
      this.maybeRefreshResultDuelSummary(state);
    }
  }

  private syncHudOpponent(state: MultiplayerSessionState): void {
    const opp = state.opponent;
    if (!opp) {
      this.hudView.setOpponent(null);
      return;
    }
    this.hudView.setOpponent({
      displayName: opp.displayName,
      score: opp.stats.score,
      accuracy: opp.stats.accuracy,
      finished: opp.finished,
    });
  }

  private async handleIncomingStartMatch(
    chartId: string,
    startAtServerTimeMs: number,
  ): Promise<void> {
    this.multiplayerModal.close();
    this.keybindModal.close();
    this.syncInputEnabled();
    this.cancelPendingMatchStart();

    const seq = ++this.startSeq;
    const cfg = this.mp.matchConfig;
    const { songId, difficulty } = this.parseMatchChartId(chartId, cfg?.synthTrackId);
    const modifiers = cfg ? [...cfg.modifiers] : [...this.menuSelection.modifiers];

    this.menuView.setMode('duel');
    this.menuView.setError('斗诗同步中，即将开局…', 'warning');

    try {
      await this.unlockAudio();
      const chart = createBuiltInChart(songId, difficulty);
      const buffer = await this.audio.loadSynthTrack(songId);
      if (seq !== this.startSeq || !this.mounted) return;

      const launch = (): void => {
        if (seq !== this.startSeq || !this.mounted) return;
        this.matchStartTimer = null;
        this.menuView.setError(null);
        this.editorTestPlay = false;
        this.clearTutorialSession();
        this.beginPlay(chart, buffer, {
          mode: 'duel',
          modifiers,
          feihuaChar: null,
          recordPv: this.menuSelection.recordPv,
        });
      };

      const delayMs = this.mp.getLocalStartDelayMs(startAtServerTimeMs);
      if (delayMs > 20) {
        this.matchStartTimer = setTimeout(launch, delayMs);
      } else {
        launch();
      }
    } catch (err) {
      if (seq !== this.startSeq || !this.mounted) return;
      this.menuView.setError(getErrorMessage(err, '斗诗曲目准备失败。'));
    }
  }

  private cancelPendingMatchStart(): void {
    if (this.matchStartTimer !== null) {
      clearTimeout(this.matchStartTimer);
      this.matchStartTimer = null;
    }
  }

  // ---------- Story Mode (墨韵双境录) ----------
  public async openStory(chapterId?: StoryChapterId): Promise<void> {
    this.stopSongPreview();
    this.startSeq += 1;
    this.cancelPendingMatchStart();
    this.cancelRecording();
    this.clearTutorialSession();
    this.activeStoryStage = null;
    this.pendingStoryPost = null;
    this.editorTestPlay = false;
    this.audio.stop();
    this.audio.setPlaybackRate(1);
    this.audio.setDryInk(0);
    this.audio.setOverdrive(false);
    this.engine?.clearHeldKeys();
    this.pointer.clearTrails();
    this.renderer.setPointerTrails([]);

    await this.unlockAudio();
    if (!this.mounted) return;
    this.playUiSfx();
    this.setPhase('story');
    if (chapterId) {
      this.storyView.openChapter(chapterId);
    } else {
      this.storyView.showHub(this.storyProgress);
    }
  }

  private syncStoryProgressViews(): void {
    this.storyView.setProgress(this.storyProgress);
    const badge = getStoryMenuBadge(this.storyProgress);
    this.menuView.setStoryBadge(badge.text, badge.completed);
  }

  private playStorySfx(kind: string, theme: ThemeId): void {
    if (!this.audioUnlocked) {
      void this.unlockAudio().then(() => {
        try {
          this.audio.playSfx(kind, theme);
        } catch {
          // Ignore SFX errors
        }
      });
      return;
    }
    try {
      this.audio.playSfx(kind, theme);
    } catch {
      // Ignore SFX errors
    }
  }

  private stopStoryBgm(): void {
    this.storyBgmSeq += 1;
    this.audio.stopStoryBgm(0.2);
  }

  private async handleStoryBgmChange(bgm: StoryBgmId, theme: ThemeId): Promise<void> {
    const seq = ++this.storyBgmSeq;
    if (bgm === 'none') {
      this.audio.stopStoryBgm(0.3);
      return;
    }
    try {
      await this.unlockAudio();
      const buffer = await this.audio.loadSynthTrack(bgm);
      if (seq !== this.storyBgmSeq || !this.mounted || this.phase !== 'story') return;
      this.audio.playStoryBgm(buffer, theme);
    } catch {
      // Story scenes remain playable without ambient BGM if decode fails
    }
  }

  private handleStoryDialogueChoice(
    choiceId: string,
    optionId: string,
    delta?: StoryResonanceDelta,
  ): void {
    this.storyProgress = recordStoryDialogueChoice(this.storyProgress, choiceId, optionId, delta);
    this.syncStoryProgressViews();
  }

  private handleStoryChapterComplete(chapterId: StoryChapterId): void {
    this.storyProgress = completeStoryChapter(this.storyProgress, chapterId);
    this.syncStoryProgressViews();
  }

  private handleStoryEndingComplete(endingId: StoryEndingId): void {
    this.storyProgress = unlockStoryEnding(this.storyProgress, endingId);
    this.syncStoryProgressViews();
  }

  private handleStorySkipStage(chapterId: StoryChapterId, branchId: string): void {
    this.storyProgress = completeStoryChapter(this.storyProgress, chapterId, {
      chosenBranchId: branchId,
    });
    this.syncStoryProgressViews();
    this.storyView.startPostSongScene(chapterId, {
      branchId,
      skipped: true,
    });
  }

  private async startStoryStage(
    chapterId: StoryChapterId,
    difficulty: MenuDifficulty,
  ): Promise<void> {
    const spec = STORY_CHAPTERS.find((c) => c.id === chapterId);
    if (!spec?.songId) return;

    const seq = ++this.startSeq;
    this.stopStoryBgm();
    this.editorTestPlay = false;
    this.clearTutorialSession();

    try {
      await this.unlockAudio();
      const chart = createBuiltInChart(spec.songId, difficulty);
      const buffer = await this.audio.loadSynthTrack(spec.songId);
      if (seq !== this.startSeq || !this.mounted) return;

      this.activeStoryStage = { chapterId, difficulty };
      this.pendingStoryPost = null;
      this.beginPlay(chart, buffer, {
        mode: 'solo',
        modifiers: [],
        feihuaChar: null,
        recordPv: false,
      });
    } catch (err) {
      if (seq !== this.startSeq || !this.mounted) return;
      this.activeStoryStage = null;
      this.setPhase('story');
      this.storyView.showHub(this.storyProgress);
      this.menuView.setError(getErrorMessage(err, '剧情曲目加载失败，请重试。'));
    }
  }

  private handleContinueStoryFromResult(): void {
    const pending = this.pendingStoryPost;
    this.activeStoryStage = null;
    this.pendingStoryPost = null;
    this.playUiSfx();
    this.setPhase('story');
    if (pending) {
      this.storyView.startPostSongScene(pending.chapterId, pending.context);
    } else {
      this.storyView.showHub(this.storyProgress);
    }
  }

  // ---------- Result & Long Scroll ----------
  private buildDuelSummary(
    localStats: ScoreStats,
    state: MultiplayerSessionState = this.mp.getState(),
  ): ResultDuelSummary | null {
    if (this.activeRun.mode !== 'duel') return null;
    const opp = state.opponent;
    if (!opp) return null;
    const localScore = Math.round(localStats.score);
    const oppScore = Math.round(opp.stats.score);
    const outcome: 'win' | 'loss' | 'draw' | undefined = opp.finished
      ? localScore > oppScore
        ? 'win'
        : localScore < oppScore
          ? 'loss'
          : 'draw'
      : undefined;
    return {
      opponentName: opp.displayName,
      opponentScore: oppScore,
      opponentAccuracy: opp.stats.accuracy,
      localName: state.displayName,
      ...(outcome !== undefined ? { outcome } : {}),
    };
  }

  private showStandardResult(chart: ChartData, stats: ScoreStats): void {
    const early = stats.early ?? 0;
    const late = stats.late ?? 0;
    const exact = stats.exact ?? 0;
    const critique = computeBrushCritique({
      early,
      late,
      exact,
      miss: stats.miss,
      accuracy: stats.accuracy,
      isAllPerfect: stats.isAllPerfect,
      isFullCombo: stats.isFullCombo,
    });
    const duelSummary = this.buildDuelSummary(stats);
    const opp = this.mp.opponent;
    this.lastDuelOpponentSig = opp ? `${opp.playerId}:${opp.finished}:${opp.stats.score}` : '';

    const storyStage = this.activeStoryStage;
    let storyContinueLabel: string | undefined;
    if (storyStage) {
      const spec = STORY_CHAPTERS.find((c) => c.id === storyStage.chapterId);
      const pickedBranch =
        stats.chosenBranches?.[0] ??
        getDefaultBranchForChapter(storyStage.chapterId, this.storyProgress)?.id ??
        null;
      this.storyProgress = completeStoryChapter(this.storyProgress, storyStage.chapterId, {
        chosenBranchId: pickedBranch,
        grade: stats.grade,
        score: stats.score,
        accuracy: stats.accuracy,
      });
      this.syncStoryProgressViews();
      this.pendingStoryPost = {
        chapterId: storyStage.chapterId,
        context: {
          branchId: pickedBranch,
          grade: stats.grade,
          accuracy: stats.accuracy,
          isFullCombo: stats.isFullCombo,
          isAllPerfect: stats.isAllPerfect,
        },
      };
      storyContinueLabel = spec ? `继续剧情 · 第${spec.numeral}章后篇 ▸` : '继续剧情 ▸';
    }

    const options: ResultDisplayOptions = {
      mode: storyStage ? 'story' : 'standard',
      storyContinueLabel,
      gameMode: this.activeRun.mode,
      sealText: this.sealText,
      critiqueTitle: critique.title,
      critiqueDetail: critique.detail,
      videoReady: false,
      showScroll: true,
      feihuaChar: this.activeRun.feihuaChar,
      branchLabels: extractBranchLabels(chart),
      duelSummary,
    };

    this.lastResultChart = chart;
    this.lastResultStats = stats;
    this.lastResultOptions = options;

    this.resultView.showResult(chart, stats, this.autoplay, options);
    this.renderResultScroll(chart, stats, this.sealText, this.resultView.getScrollCanvas());

    if (this.recorder && this.recorder.getState() !== 'inactive') {
      const gen = this.recordGen;
      void this.recorder
        .stop()
        .then((blob) => {
          this.hudView.setRecording(false);
          if (gen === this.recordGen && this.mounted && this.phase === 'result') {
            this.resultView.setVideoReady(blob !== null);
            if (this.lastResultOptions) this.lastResultOptions.videoReady = blob !== null;
          }
        })
        .catch(() => {
          this.hudView.setRecording(false);
        });
    } else {
      this.hudView.setRecording(false);
    }

    this.renderer.setPreviewTheme(this.currentTheme);
    this.setPhase('result');
  }

  private renderResultScroll(
    chart: ChartData,
    stats: ScoreStats,
    sealText: string,
    canvas: HTMLCanvasElement,
  ): void {
    const modLabels = (stats.modifiers ?? this.activeRun.modifiers).map(
      (id) => MODIFIER_MAP[id]?.name ?? id,
    );
    renderCalligraphyScroll(
      stats.judgedRecords ?? [],
      {
        title: chart.meta.title,
        subtitle: chart.meta.subtitle,
        artist: chart.meta.artist,
        grade: stats.grade,
        gradeCaption: GRADE_CAPTIONS[stats.grade],
        accuracy: stats.accuracy,
        score: stats.score,
        maxCombo: stats.maxCombo,
        sealText,
        initialTheme: chart.meta.initialTheme,
        early: stats.early ?? 0,
        late: stats.late ?? 0,
        exact: stats.exact ?? 0,
        miss: stats.miss,
        isFullCombo: stats.isFullCombo,
        isAllPerfect: stats.isAllPerfect,
        feihuaChar: this.activeRun.feihuaChar,
        modifiers: modLabels,
      },
      canvas,
    );
  }

  private maybeRefreshResultDuelSummary(state: MultiplayerSessionState): void {
    if (this.tutorialSession !== null || !this.lastResultStats) {
      return;
    }
    const opp = state.opponent;
    const sig = opp ? `${opp.playerId}:${opp.finished}:${opp.stats.score}` : '';
    if (sig === this.lastDuelOpponentSig) return;
    this.lastDuelOpponentSig = sig;
    const summary = this.buildDuelSummary(this.lastResultStats, state);
    if (this.lastResultOptions) {
      this.lastResultOptions.duelSummary = summary;
    }
    this.resultView.setDuelSummary(summary ?? undefined);
  }

  private handleSealChange(text: string, canvas: HTMLCanvasElement): void {
    this.sealText = saveSealText(text);
    if (this.lastResultChart && this.lastResultStats) {
      this.renderResultScroll(this.lastResultChart, this.lastResultStats, this.sealText, canvas);
    }
    if (this.audioUnlocked) {
      try {
        this.audio.playSfx('seal', this.currentTheme);
      } catch {
        // Ignore seal SFX failure
      }
    }
  }

  private handleExportScroll(canvas: HTMLCanvasElement): void {
    const title = sanitizeFilename(this.lastResultChart?.meta.title ?? 'ink-and-beat');
    exportScrollPng(canvas, `${title}-长卷.png`);
  }

  private handleExportVideo(): void {
    if (!this.recorder) return;
    const title = sanitizeFilename(this.lastResultChart?.meta.title ?? 'ink-and-beat');
    this.recorder.download(`${title}-pv.webm`);
  }

  // ---------- Editor ----------
  private buildEditorTracks(): EditorTrackOption[] {
    const list: EditorTrackOption[] = [...DEFAULT_EDITOR_TRACKS];
    if (this.localAudio) {
      list.push({
        id: 'local',
        label: `本地 · ${this.localAudio.name}`,
        audioSource: 'local',
        bpm: 120,
        durationMs: this.localAudio.durationMs,
        initialTheme: this.previewTheme,
      });
    }
    return list;
  }

  private async openEditor(refreshChart: boolean): Promise<void> {
    this.startSeq += 1;
    this.editorPlaySeq += 1;
    this.activeStoryStage = null;
    this.pendingStoryPost = null;
    this.playUiSfx();
    this.editorView.setError(null);
    this.audio.stop();
    this.audio.setPlaybackRate(1);
    this.audio.setDryInk(0);
    this.audio.setOverdrive(false);
    this.engine?.clearHeldKeys();
    this.pointer.clearTrails();
    this.renderer.setPointerTrails([]);
    this.editorSeekMs = 0;

    const tracks = this.buildEditorTracks();
    const defaultTrackId = toSynthTrackId(this.menuSelection.songId, 'moren');
    if (this.localAudio && !this.editorLocalBuffer) {
      this.editorLocalBuffer = this.localAudio.buffer;
    }

    if (!this.editorInitialized || refreshChart) {
      const sourceChart = this.localImportedChart ?? this.localChart;
      if (sourceChart && !this.editorInitialized) {
        const trackId =
          sourceChart.meta.audioSource === 'local' && this.localAudio
            ? 'local'
            : toSynthTrackId(sourceChart.meta.synthTrackId, defaultTrackId);
        this.editorTrackId = trackId;
        this.editorView.setTracks(tracks, trackId);
        this.editorView.loadChart(sourceChart, {
          trackId,
          audioLabel: this.localAudio?.name,
        });
      } else if (!this.editorInitialized) {
        this.editorTrackId = defaultTrackId;
        this.editorView.setTracks(tracks, defaultTrackId);
        const track = tracks.find((t) => t.id === defaultTrackId);
        if (track) {
          this.editorView.setDurationMs(track.durationMs, track.label);
        }
      } else {
        this.editorView.setTracks(tracks, this.editorTrackId);
      }
      this.editorInitialized = true;
    } else {
      this.editorView.setTracks(tracks, this.editorTrackId);
    }

    const editorTheme = this.editorView.getChart().meta.initialTheme;
    this.applyTheme(editorTheme);
    this.renderer.reset(editorTheme);
    this.renderer.setPreviewTheme(editorTheme);
    this.setPhase('editor');
  }

  private async ensureEditorBuffer(): Promise<AudioBuffer> {
    if (this.editorTrackId === 'local') {
      const buf = this.editorLocalBuffer ?? this.localAudio?.buffer;
      if (buf) return buf;
      throw new Error('请先选择本地音频文件。');
    }
    const synthId = toSynthTrackId(this.editorTrackId, 'moren');
    return this.audio.loadSynthTrack(synthId);
  }

  private async handleEditorSelectTrack(
    track: EditorTrackOption,
  ): Promise<{ durationMs: number; bpm?: number; title?: string; artist?: string }> {
    this.editorPlaySeq += 1;
    this.editorView.setError(null);
    this.audio.stop();
    this.editorSeekMs = 0;
    this.editorTrackId = track.id;
    await this.unlockAudio();
    const buffer = await this.ensureEditorBuffer();
    const builtIn = BUILT_IN_SONGS.find((s) => s.id === track.synthTrackId);
    return {
      durationMs: Math.round(buffer.duration * 1000),
      bpm: builtIn?.bpm ?? track.bpm,
      title: builtIn?.title,
      artist: builtIn?.artist,
    };
  }

  private async handleEditorPickAudio(file: File): Promise<{ durationMs: number; name: string }> {
    this.editorPlaySeq += 1;
    this.editorView.setError(null);
    this.audio.stop();
    this.editorSeekMs = 0;
    await this.unlockAudio();
    const decoded = await this.audio.loadLocalFile(file);
    this.editorLocalBuffer = decoded.buffer;
    this.editorTrackId = 'local';
    return { durationMs: decoded.durationMs, name: decoded.name || file.name };
  }

  private async handleEditorPlay(songTimeMs: number, playbackRate: number): Promise<void> {
    const playSeq = ++this.editorPlaySeq;
    const runSeq = this.startSeq;
    this.editorView.setError(null);
    try {
      await this.unlockAudio();
      const buffer = await this.ensureEditorBuffer();
      if (
        playSeq !== this.editorPlaySeq ||
        runSeq !== this.startSeq ||
        !this.mounted ||
        this.phase !== 'editor'
      ) {
        return;
      }
      this.audio.setPlaybackRate(playbackRate);
      this.audio.play(buffer, Math.max(0, songTimeMs) / 1000);
    } catch (err) {
      if (playSeq === this.editorPlaySeq && this.mounted && this.phase === 'editor') {
        this.editorView.setPlaybackState(false, songTimeMs);
        this.editorView.setError(getErrorMessage(err, '无法加载播放音频。'));
      }
    }
  }

  private async handleEditorTestPlay(chart: ChartData): Promise<void> {
    const seq = ++this.startSeq;
    this.editorPlaySeq += 1;
    this.editorView.setError(null);
    try {
      await this.unlockAudio();
      let buffer: AudioBuffer;
      if (chart.meta.audioSource === 'local') {
        const buf = this.editorLocalBuffer ?? this.localAudio?.buffer;
        if (!buf) {
          this.editorView.setError('请先在编辑器中加载本地音频。');
          return;
        }
        buffer = buf;
      } else if (chart.meta.synthTrackId) {
        buffer = await this.audio.loadSynthTrack(chart.meta.synthTrackId);
      } else {
        buffer = await this.ensureEditorBuffer();
      }
      if (seq !== this.startSeq || !this.mounted || this.phase !== 'editor') return;
      this.editorTestPlay = true;
      this.clearTutorialSession();
      this.beginPlay(chart, buffer, {
        mode: 'solo',
        modifiers: [],
        feihuaChar: null,
        recordPv: false,
      });
    } catch (err) {
      if (seq === this.startSeq && this.mounted && this.phase === 'editor') {
        this.editorView.setError(getErrorMessage(err, '无法启动试玩音频。'));
      }
    }
  }

  // ---------- Input & Engine Events ----------
  private handlePauseToggle(): void {
    if (this.keybindModal.isOpen() || this.multiplayerModal.isOpen()) return;
    if (this.phase === 'playing') {
      this.pause();
    } else if (this.phase === 'paused') {
      this.resume();
    } else if (this.phase === 'tutorial' && this.tutorialSession !== null) {
      this.returnToMenu();
    }
  }

  private handleGameKeyDown(code: string, repeat: boolean): void {
    if (this.phase !== 'playing' || !this.engine) return;
    const events = this.engine.handleKeyDown(code, this.audio.getSongTimeMs(), repeat);
    this.processEngineEvents(events);
  }

  private handleGameKeyUp(code: string): void {
    if (this.phase !== 'playing' || !this.engine) return;
    const events = this.engine.handleKeyUp(code, this.audio.getSongTimeMs());
    this.processEngineEvents(events);
  }

  private handlePointerGesture(gesture: PointerGesture): void {
    if (this.phase !== 'playing' || !this.engine) return;
    const events = this.engine.handlePointerAction(gesture, this.audio.getSongTimeMs());
    this.processEngineEvents(events);
  }

  private handleOverdriveClick(): void {
    if (this.phase !== 'playing' || !this.engine) return;
    const tutStep = this.tutorialSession ? TUTORIAL_STEPS[this.tutorialSession.stepIndex] : null;
    if (this.tutorialSession !== null && !tutStep?.enableOverdrive) return;
    const events = this.engine.handlePointerAction(
      { kind: 'overdrive' },
      this.audio.getSongTimeMs(),
    );
    this.processEngineEvents(events);
  }

  private handleWindowBlur(): void {
    this.engine?.clearHeldKeys();
    this.pointer.clearTrails();
    if (this.phase === 'paused') {
      this.blurredWhilePaused = true;
    }
  }

  private processEngineEvents(events: readonly EngineEvent[]): boolean {
    if (events.length === 0) return false;
    this.renderer.pushEvents(events);

    let completedStats: ScoreStats | null = null;
    for (const ev of events) {
      switch (ev.kind) {
        case 'sfx':
          this.audio.playSfx(ev.sfx, ev.theme, ev.tone, ev.intensity);
          break;
        case 'themeChange':
          this.applyTheme(ev.to);
          break;
        case 'overdriveStart':
          this.applyTheme(ev.theme);
          this.hudView.showBanner(
            ev.theme === 'glitch' ? '破境 · 星虹共鸣！' : '破境 · 墨韵流光！',
            'overdrive',
          );
          this.hudView.triggerOverdriveCutin(ev.theme);
          break;
        case 'overdriveEnd':
          this.applyTheme(ev.theme);
          break;
        case 'branchSelect':
          this.hudView.showBanner(`择字 · ${ev.branch.label?.trim() || ev.branch.text}`, 'branch');
          break;
        case 'duelClaim':
          if (ev.winner === 'local') {
            this.hudView.showBanner(`夺魁 · ${ev.label}`, 'duel');
            if (this.activeRun.mode === 'duel' && this.mp.connected) {
              const hits =
                this.engine?.getSnapshot(ev.timeMs).ink?.duelWindow?.localHits ??
                this.lastSnapshot?.ink?.duelWindow?.localHits ??
                1;
              this.mp.sendDuelClaim(ev.label, ev.timeMs, hits);
              this.mp.sendInterference(
                this.currentTheme === 'ink' ? 'ink' : 'glitch',
                DUEL_INTERFERENCE_MS,
              );
            }
          } else {
            this.hudView.showBanner(`失魁 · ${ev.label}`, 'warn');
          }
          break;
        case 'interference':
          this.hudView.showInterference(ev.effect, ev.fromPlayer, ev.durationMs);
          break;
        case 'judge':
          if (ev.isDouble && ev.judgement !== 'MISS') {
            this.hudView.triggerDoubleCombo();
          }
          break;
        case 'fail':
        case 'complete':
          completedStats = ev.stats;
          break;
        default:
          break;
      }
    }

    if (completedStats && this.phase === 'playing' && this.activeChart) {
      if (this.tutorialSession && this.tutorialSession.stage === 'playing') {
        this.finalizeTutorialStep(completedStats);
        return true;
      }
      const endTimeMs = this.audio.getSongTimeMs();
      this.audio.stop();
      this.audio.setDryInk(0);
      this.audio.setOverdrive(false);
      this.lastDryInk = -1;
      this.lastOverdrive = null;
      this.engine?.clearHeldKeys();
      this.pointer.clearTrails();
      this.renderer.setPointerTrails([]);

      if (this.activeRun.mode === 'duel' && this.mp.connected) {
        this.mp.sendFinished(completedStats, endTimeMs);
      }

      this.showStandardResult(this.activeChart, completedStats);
      return true;
    }

    return false;
  }

  private readonly handleResize = (): void => {
    this.renderer.resize();
    if (this.phase === 'paused' && this.lastSnapshot) {
      this.renderer.render(this.lastSnapshot, 0);
    }
  };

  private readonly handleTutorialKeyDown = (event: KeyboardEvent): void => {
    if (!this.tutorialSession || (this.phase !== 'tutorial' && this.phase !== 'playing')) {
      return;
    }
    if (this.keybindModal.isOpen() || this.multiplayerModal.isOpen()) return;
    if (event.metaKey || event.ctrlKey || event.altKey || isEditableElement(event.target)) {
      return;
    }

    if (!event.repeat && !this.tutorialPressedKeys.has(event.code)) {
      this.tutorialPressedKeys.add(event.code);
      this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
    }

    if (this.phase === 'tutorial' && this.tutorialView.isModalVisible()) {
      const isButtonFocused = event.target instanceof HTMLButtonElement;
      if (
        event.code === 'ArrowUp' ||
        event.code === 'ArrowDown' ||
        event.code === 'ArrowLeft' ||
        event.code === 'ArrowRight' ||
        (event.code === 'Space' && !isButtonFocused)
      ) {
        event.preventDefault();
      } else if (event.code === 'Enter' && !event.repeat && !isButtonFocused) {
        event.preventDefault();
        void this.beginTutorialStep();
      }
    }
  };

  private readonly handleTutorialKeyUp = (event: KeyboardEvent): void => {
    if (this.tutorialPressedKeys.delete(event.code) && this.tutorialSession) {
      this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
    }
  };

  private readonly handleTutorialBlur = (): void => {
    if (this.tutorialPressedKeys.size > 0) {
      this.tutorialPressedKeys.clear();
      this.tutorialView.setPressedKeys(this.tutorialPressedKeys);
    }
  };

  private readonly tick = (nowMs: number): void => {
    if (!this.mounted) return;
    const dtMs = clamp(nowMs - this.lastRafMs, 0, 50);
    this.lastRafMs = nowMs;

    if (this.phase === 'editor') {
      this.renderer.renderIdle(nowMs, this.currentTheme);
      const isPlaying = this.audio.isPlaying();
      const songTimeMs =
        isPlaying || this.audio.isPaused() ? this.audio.getSongTimeMs() : this.editorSeekMs;
      this.editorView.setPlaybackState(isPlaying, songTimeMs);
    } else if (
      this.phase === 'menu' ||
      this.phase === 'result' ||
      this.phase === 'tutorial' ||
      this.phase === 'story'
    ) {
      const idleTheme = this.phase === 'menu' ? this.previewTheme : this.currentTheme;
      this.renderer.renderIdle(nowMs, idleTheme);
    } else if (this.phase === 'playing' && this.engine) {
      const songTimeMs = this.audio.getSongTimeMs();
      const events = this.engine.update(songTimeMs);
      const completed = this.processEngineEvents(events);
      if (!completed && this.phase === 'playing') {
        const snapshot = this.engine.getSnapshot(songTimeMs);
        this.lastSnapshot = snapshot;

        this.renderer.setPointerTrails(this.pointer.getActiveTrails());
        const ink = snapshot.ink;
        if (ink) {
          if (this.tutorialSession === null && Math.abs(ink.dryInk - this.lastDryInk) > 0.005) {
            this.lastDryInk = ink.dryInk;
            this.audio.setDryInk(ink.dryInk);
          }
          if (ink.overdriveActive !== this.lastOverdrive) {
            this.lastOverdrive = ink.overdriveActive;
            this.audio.setOverdrive(ink.overdriveActive);
          }
        }
        if (this.tutorialSession === null && this.activeRun.mode === 'duel' && this.mp.connected) {
          this.mp.broadcastScore(snapshot.stats, songTimeMs, false);
        }

        this.hudView.update(snapshot);
        this.renderer.render(snapshot, dtMs);

        if (this.tutorialSession && this.tutorialSession.stage === 'playing') {
          const step = TUTORIAL_STEPS[this.tutorialSession.stepIndex]!;
          this.tutorialView.updatePlaying(step, snapshot);
          const allResolved = snapshot.notes.every(
            (n) => n.active === false || n.status === 'hit' || n.status === 'missed',
          );
          if (allResolved) {
            if (this.tutorialSession.allResolvedAtMs === null) {
              this.tutorialSession.allResolvedAtMs = songTimeMs;
            } else if (songTimeMs - this.tutorialSession.allResolvedAtMs >= TUTORIAL_TAIL_SETTLE_MS) {
              this.finalizeTutorialStep(snapshot.stats);
            }
          } else {
            this.tutorialSession.allResolvedAtMs = null;
          }
        }
      }
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };

  private attachDebugHelper(): void {
    (window as WindowWithDebug).__inkAndBeat = {
      startDemo: () => this.startDemo(),
      startTutorial: (stepIndex?: number) => this.startTutorial(stepIndex),
      openStory: (chapterId?: StoryChapterId) => this.openStory(chapterId),
      seek: (ms: number) => this.seek(ms),
      setAutoplay: (on: boolean) => this.setAutoplay(on),
      triggerCutin: (theme?: ThemeId) => {
        const target = theme ?? this.currentTheme;
        this.hudView.setVisible(true);
        this.hudView.triggerOverdriveCutin(target, 2400);
      },
      getState: () => ({
        phase: this.phase,
        theme: this.currentTheme,
        songTimeMs:
          this.phase === 'playing' || this.phase === 'paused'
            ? this.audio.getSongTimeMs()
            : 0,
        stats: this.engine ? this.engine.getStats() : null,
        noteCount: this.activeChart ? this.activeChart.notes.length : 0,
        tutorialStep: this.tutorialSession ? this.tutorialSession.stepIndex : null,
      }),
    };
  }
}
