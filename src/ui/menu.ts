import type { DifficultyTier, GameMode, SynthTrackId, ThemeId } from '../chart';
import { MODIFIERS, MODIFIER_MAP, resolveModifierEffects } from '../engine';
import type { ModifierId, ModifierSpec } from '../engine';
import { DIVA_LINES, DIVA_PROFILE, getSongVisual } from './divaAssets';

export type MenuDifficulty = 'easy' | 'normal' | 'master';
export type MenuTab = 'songs' | 'local' | 'settings';

export interface MenuSongItem {
  id: string;
  title: string;
  subtitle?: string;
  artist?: string;
  bpm: number;
  durationMs: number;
  tag?: string;
  initialTheme?: ThemeId;
  synthTrackId?: SynthTrackId;
  difficulties?: readonly MenuDifficulty[];
  difficultyTier?: DifficultyTier;
}

export interface MenuSelection {
  songId: string;
  difficulty: MenuDifficulty;
  mode: GameMode;
  modifiers: ModifierId[];
  feihuaChar: string;
  recordPv: boolean;
}

export interface MenuMultiplayerStatus {
  connected: boolean;
  roomId?: string;
  playerCount?: number;
  isHost?: boolean;
  ready?: boolean;
}

export interface MenuInitialState {
  theme: ThemeId;
  offsetMs: number;
  musicVolume: number;
  sfxVolume: number;
  autoSwitchTheme: boolean;
  tutorialCompleted: boolean;
  songs?: readonly MenuSongItem[];
  songId?: string;
  difficulty?: MenuDifficulty;
  mode?: GameMode;
  modifiers?: readonly ModifierId[];
  feihuaChar?: string;
  feihuaChars?: readonly string[];
  beatSnap?: boolean;
  recordSupported?: boolean;
  recordPv?: boolean;
  multiplayer?: MenuMultiplayerStatus;
  storyBadge?: { text: string; completed: boolean };
}

export interface MenuCallbacks {
  onThemeChange: (theme: ThemeId) => void;
  onStartDemo: (selection: MenuSelection) => void;
  onStartTutorial: () => void;
  onAudioFileSelected: (file: File) => void;
  onLrcFileSelected: (file: File) => void;
  onAutoSwitchThemeChange: (enabled: boolean) => void;
  onStartLocal: (selection: MenuSelection) => void;
  onOffsetChange: (offsetMs: number) => void;
  onMusicVolumeChange: (volume: number) => void;
  onSfxVolumeChange: (volume: number) => void;

  // Extended optional callbacks for Wave 3 integration (backwards-compatible with v1 app.ts)
  onSongChange?: (songId: string) => void;
  onSongPreview?: (id: SynthTrackId | null) => void;
  onDifficultyChange?: (difficulty: MenuDifficulty) => void;
  onModeChange?: (mode: GameMode) => void;
  onModifiersChange?: (modifiers: ModifierId[]) => void;
  onFeihuaCharChange?: (char: string) => void;
  onBeatSnapChange?: (enabled: boolean) => void;
  onChartFileSelected?: (file: File, text: string) => void;
  onRecordPvChange?: (enabled: boolean) => void;
  onOpenKeybinds?: () => void;
  onOpenEditor?: () => void;
  onOpenMultiplayer?: () => void;
  onStartStory?: () => void;
  onDivaPoke?: () => void;
}

const DEFAULT_SONGS: readonly MenuSongItem[] = [
  {
    id: 'moren',
    synthTrackId: 'moren',
    title: '墨刃惊鸿',
    subtitle: '筝笛流行',
    bpm: 128,
    durationMs: 46000,
    tag: '演武 · 经典',
    initialTheme: 'ink',
    difficulties: ['easy', 'normal', 'master'],
  },
  {
    id: 'chixia',
    synthTrackId: 'chixia',
    title: '赤霞戏梦',
    subtitle: '弦乐叙事',
    bpm: 112,
    durationMs: 52500,
    tag: '戏韵 · 择字',
    initialTheme: 'ink',
    difficulties: ['easy', 'normal', 'master'],
  },
  {
    id: 'saibo',
    synthTrackId: 'saibo',
    title: '赛博残卷',
    subtitle: '霓虹碎拍',
    bpm: 142,
    durationMs: 41600,
    tag: '霓虹 · 疾走',
    initialTheme: 'glitch',
    difficulties: ['easy', 'normal', 'master'],
  },
];

const DEFAULT_FEIHUA_CHARS: readonly string[] = [
  '风',
  '月',
  '刃',
  '墨',
  '光',
  '夜',
  '花',
  '水',
  '霜',
  '心',
];

const MODE_META: ReadonlyArray<{ id: GameMode; label: string; en: string }> = [
  { id: 'solo', label: '单人', en: 'SOLO' },
  { id: 'medley', label: '飞花令', en: 'MEDLEY' },
  { id: 'coop', label: '双人联句', en: 'CO-OP' },
  { id: 'duel', label: '斗诗对战', en: 'DUEL' },
];

const MODE_SHORT_LABEL: Readonly<Record<GameMode, string>> = {
  solo: '单人',
  medley: '飞花令',
  coop: '双人联句',
  duel: '斗诗对战',
};

const DIFFICULTY_LABEL: Readonly<Record<MenuDifficulty, string>> = {
  easy: '入门',
  normal: '标准',
  master: '大师',
};

function formatOffset(ms: number): string {
  if (ms > 0) return `+${ms} ms`;
  return `${ms} ms`;
}

function formatDurationShort(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

function formatMultiplier(mult: number): string {
  return `${mult.toFixed(2)}×`;
}

function stripDuplicateBpm(subtitle: string): string {
  return subtitle
    .split(/\s*[·•|]\s*/)
    .filter((seg) => seg.length > 0 && !/^\d+(?:\.\d+)?\s*bpm$/i.test(seg))
    .join(' · ')
    .trim();
}

function pickDailyFeihuaChar(chars: readonly string[]): string {
  if (chars.length === 0) return '风';
  const now = new Date();
  const dayKey = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
  return chars[Math.abs(dayKey) % chars.length];
}

export class MenuView {
  public readonly el: HTMLElement;

  private readonly callbacks: MenuCallbacks;

  private songs: MenuSongItem[] = [...DEFAULT_SONGS];
  private selectedSongId: string;
  private difficulty: MenuDifficulty;
  private mode: GameMode;
  private readonly selectedModifiers = new Set<ModifierId>();
  private feihuaChars: string[];
  private feihuaChar: string;
  private beatSnap: boolean;
  private recordSupported: boolean;
  private recordPv: boolean;
  private mpStatus: MenuMultiplayerStatus;
  private activeTab: MenuTab = 'songs';
  private demoLoading = false;
  private tutorialCompleted = false;
  private tutorialLoading = false;
  private hoveredModifierId: ModifierId | null = null;
  private previewTheme: ThemeId = 'ink';
  private divaLineIdx = 0;
  private divaPokeTimer: number | null = null;

  private readonly themeInkBtn: HTMLButtonElement;
  private readonly themeGlitchBtn: HTMLButtonElement;
  private readonly divaStageEl: HTMLElement;
  private readonly divaSpriteBtn: HTMLButtonElement;
  private readonly divaBubbleTextEl: HTMLElement;
  private readonly divaFormEl: HTMLElement;
  private readonly previewBtn: HTMLButtonElement;
  private readonly jacketHeroImgEl: HTMLImageElement;
  private readonly jacketHeroTitleEl: HTMLElement;
  private readonly jacketHeroVoiceEl: HTMLElement;
  private readonly jacketHeroBadgeEl: HTMLElement;
  private readonly jacketHeroMetaEl: HTMLElement;
  private readonly modGridEl: HTMLElement;
  private readonly modMultEl: HTMLElement;
  private readonly modClearBtn: HTMLButtonElement;
  private readonly modDescEl: HTMLElement;
  private readonly modButtons = new Map<ModifierId, HTMLButtonElement>();
  private readonly keyLegendEditBtn: HTMLButtonElement;
  private readonly keySummaryBaseEl: HTMLElement;
  private readonly keySummaryAccentEl: HTMLElement;
  private readonly keySummaryToneEl: HTMLElement;
  private readonly keySummaryOdEl: HTMLElement;

  private readonly tabButtons = new Map<MenuTab, HTMLButtonElement>();
  private readonly tabPanels = new Map<MenuTab, HTMLElement>();
  private readonly settingsTabBadgeEl: HTMLElement;
  private readonly localTabDotEl: HTMLElement;

  private readonly modeButtons = new Map<GameMode, HTMLButtonElement>();
  private readonly modeContextEl: HTMLElement;
  private readonly songListEl: HTMLElement;
  private readonly songButtons = new Map<string, HTMLButtonElement>();
  private readonly diffEasyBtn: HTMLButtonElement;
  private readonly diffNormalBtn: HTMLButtonElement;
  private readonly diffMasterBtn: HTMLButtonElement;
  private readonly demoBtn: HTMLButtonElement;
  private readonly demoKickerEl: HTMLElement;
  private readonly demoTitleEl: HTMLElement;
  private readonly demoMetaEl: HTMLElement;
  private readonly demoActionEl: HTMLElement;
  private readonly storyBtn: HTMLButtonElement;
  private readonly storyBadgeEl: HTMLElement;
  private readonly tutorialBtn: HTMLButtonElement;
  private readonly tutorialBadgeEl: HTMLElement;
  private readonly tutorialActionEl: HTMLElement;

  private readonly audioPickerEl: HTMLElement;
  private readonly audioInput: HTMLInputElement;
  private readonly audioStatusEl: HTMLElement;
  private readonly lrcPickerEl: HTMLElement;
  private readonly lrcInput: HTMLInputElement;
  private readonly lrcStatusEl: HTMLElement;
  private readonly chartPickerEl: HTMLElement;
  private readonly chartInput: HTMLInputElement;
  private readonly chartStatusEl: HTMLElement;
  private readonly beatSnapCheckbox: HTMLInputElement;
  private readonly autoSwitchCheckbox: HTMLInputElement;
  private readonly localStartBtn: HTMLButtonElement;
  private readonly localErrorEl: HTMLElement;

  private readonly offsetSlider: HTMLInputElement;
  private readonly offsetBadge: HTMLElement;
  private readonly offsetResetBtn: HTMLButtonElement;
  private readonly musicSlider: HTMLInputElement;
  private readonly musicValEl: HTMLElement;
  private readonly sfxSlider: HTMLInputElement;
  private readonly sfxValEl: HTMLElement;
  private readonly recordNoteEl: HTMLElement;

  private readonly toolsStripEl: HTMLElement;
  private readonly recordToggleBtn: HTMLButtonElement;
  private readonly recordLabelEl: HTMLElement;
  private readonly keybindsBtn: HTMLButtonElement;
  private readonly editorBtn: HTMLButtonElement;

  constructor(callbacks: MenuCallbacks, initial: MenuInitialState) {
    this.callbacks = callbacks;

    if (initial.songs && initial.songs.length > 0) {
      this.songs = initial.songs.map((s) => ({ ...s }));
    }
    this.selectedSongId =
      initial.songId && this.songs.some((s) => s.id === initial.songId)
        ? initial.songId
        : this.songs[0].id;
    this.difficulty = initial.difficulty ?? 'normal';
    this.mode = initial.mode ?? 'solo';
    if (initial.modifiers) {
      for (const id of initial.modifiers) {
        if (MODIFIER_MAP[id]) {
          this.selectedModifiers.add(id);
        }
      }
    }
    this.feihuaChars =
      initial.feihuaChars && initial.feihuaChars.length > 0
        ? Array.from(new Set(initial.feihuaChars.filter((c) => c.trim().length > 0)))
        : [...DEFAULT_FEIHUA_CHARS];
    if (this.feihuaChars.length === 0) {
      this.feihuaChars = [...DEFAULT_FEIHUA_CHARS];
    }
    this.feihuaChar =
      initial.feihuaChar && initial.feihuaChar.trim().length > 0
        ? initial.feihuaChar.trim()
        : pickDailyFeihuaChar(this.feihuaChars);
    if (!this.feihuaChars.includes(this.feihuaChar)) {
      this.feihuaChars.unshift(this.feihuaChar);
    }
    this.beatSnap = initial.beatSnap ?? true;
    this.recordSupported = initial.recordSupported ?? false;
    this.recordPv = this.recordSupported && Boolean(initial.recordPv);
    this.mpStatus = initial.multiplayer ? { ...initial.multiplayer } : { connected: false };
    this.previewTheme = initial.theme;

    this.el = document.createElement('section');
    this.el.className = 'screen menu-screen';
    this.el.setAttribute('aria-label', '主界面');

    this.el.innerHTML = `
      <span class="menu-colophon" aria-hidden="true">墨璃乐集 · 以字为谱 · 踏墨成声</span>

      <div class="menu-grid">
        <div class="menu-showcase">
          <div class="menu-eyebrow">
            <span class="menu-eyebrow-rule" aria-hidden="true"></span>
            <span class="menu-eyebrow-chip">CN-V5</span>
            <span>MOLI VOICEBANK · KINETIC LYRIC PV</span>
          </div>

          <div class="menu-title-lockup">
            <div class="menu-title-row">
              <h1 class="menu-title">字里行间</h1>
              <span class="menu-seal" aria-label="墨律印章">墨律</span>
            </div>
            <div class="menu-subtitle-en">INK &amp; BEAT // 中V动态歌词演出音游</div>
            <p class="menu-tagline">虚拟歌姬 <strong>墨璃 MOLI</strong> 领奏 · 汉字即音符 · 键盘 / 触控双持</p>
          </div>

          <div class="menu-showcase-bar">
            <div class="theme-switcher" role="group" aria-label="舞台主题与歌姬形态预览">
              <button type="button" class="theme-btn" data-theme-opt="ink" aria-pressed="true">
                <span class="theme-dot theme-dot--ink" aria-hidden="true"></span>
                <span>水墨流光</span>
              </button>
              <button type="button" class="theme-btn" data-theme-opt="glitch" aria-pressed="false">
                <span class="theme-dot theme-dot--glitch" aria-hidden="true"></span>
                <span>星虹电墨</span>
              </button>
            </div>
          </div>

          <div class="editorial-card menu-modifiers-card" aria-label="笔法印章修饰器">
            <span class="card-corners" aria-hidden="true"></span>
            <div class="menu-mod-head">
              <div class="section-label menu-mod-label">
                <span>笔法 / 印章</span>
                <span class="section-label-line" aria-hidden="true"></span>
                <span>SEALS</span>
              </div>
              <div class="menu-mod-meta">
                <button type="button" class="btn-link menu-mod-clear" data-role="mod-clear" hidden>卸印</button>
                <span class="mod-mult-badge" data-role="mod-mult" title="当前得分倍率">1.00×</span>
              </div>
            </div>
            <div class="mod-seal-grid" data-role="mod-grid" role="group" aria-label="选择笔法印章"></div>
            <p class="mod-desc" data-role="mod-desc">点击印章切换演奏词条，悬停查看笔法效果。</p>
          </div>

          <div class="editorial-card key-legend key-legend--compact" aria-label="键位速览">
            <span class="card-corners" aria-hidden="true"></span>
            <div class="key-legend-head">
              <div class="section-label">
                <span>键位速览</span>
                <span class="section-label-line" aria-hidden="true"></span>
                <span>KEYS</span>
              </div>
              <button type="button" class="btn-link" data-role="legend-keybinds">改键 ▸</button>
            </div>
            <div class="key-legend-grid">
              <div class="key-chip-item">
                <span class="key-chip-caps" data-role="ks-base"><kbd class="kbd">F</kbd><kbd class="kbd">J</kbd></span>
                <span class="key-chip-desc"><strong>落印</strong> · 行草 · 合拆</span>
              </div>
              <div class="key-chip-item">
                <span class="key-chip-caps" data-role="ks-accent"><kbd class="kbd kbd--wide kbd--accent">Space</kbd></span>
                <span class="key-chip-desc"><strong>重音</strong> · 勘误 · 爆发</span>
              </div>
              <div class="key-chip-item">
                <span class="key-chip-caps" data-role="ks-tone"><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd><kbd class="kbd">←</kbd><kbd class="kbd">→</kbd></span>
                <span class="key-chip-desc"><strong>四声词眼</strong> <span class="key-tag-double">×2</span></span>
              </div>
              <div class="key-chip-item">
                <span class="key-chip-caps" data-role="ks-od"><kbd class="kbd kbd--wide">Shift</kbd></span>
                <span class="key-chip-desc"><strong>破境</strong> · 墨满释放</span>
              </div>
            </div>
          </div>
        </div>

        <div class="menu-diva-stage" data-role="diva-stage" data-form="ink" aria-label="虚拟歌姬墨璃看板">
          <div class="diva-aura" aria-hidden="true"></div>
          <div class="diva-ring" aria-hidden="true"></div>
          <div class="diva-sparkles" aria-hidden="true">
            <span class="diva-star diva-star--1">✦</span>
            <span class="diva-star diva-star--2">♪</span>
            <span class="diva-star diva-star--3">✦</span>
            <span class="diva-star diva-star--4">♫</span>
          </div>

          <div class="diva-bubble" role="status" aria-live="polite">
            <span class="diva-bubble-tag">♪ 墨璃</span>
            <span class="diva-bubble-text" data-role="diva-bubble-text">${DIVA_LINES.ink[0]}</span>
          </div>

          <button type="button" class="diva-sprite-btn" data-role="diva-sprite-btn" title="轻戳墨璃触发互动台词♪">
            <img
              class="diva-sprite diva-sprite--ink"
              src="${DIVA_PROFILE.sprites.ink}"
              alt="虚拟歌姬墨璃 · 水墨流光形态"
              draggable="false"
            />
            <img
              class="diva-sprite diva-sprite--glitch"
              src="${DIVA_PROFILE.sprites.glitch}"
              alt="虚拟歌姬墨璃 · 星虹歌姬形态"
              draggable="false"
            />
          </button>

          <div class="diva-nameplate">
            <span class="diva-nameplate-id">${DIVA_PROFILE.voicebankId}</span>
            <span class="diva-nameplate-main">
              <strong>${DIVA_PROFILE.name}</strong>
              <span class="diva-nameplate-en">${DIVA_PROFILE.romaji}</span>
            </span>
            <span class="diva-nameplate-form" data-role="diva-form">${DIVA_PROFILE.inkFormTitle}</span>
          </div>
        </div>

        <aside class="editorial-card menu-panel" aria-label="曲目与设置">
          <span class="card-corners" aria-hidden="true"></span>

          <nav class="menu-tabs" role="tablist" aria-label="主界面分区">
            <button type="button" class="menu-tab is-active" role="tab" id="menu-tab-songs" aria-selected="true" aria-controls="menu-panel-songs" data-tab="songs">
              <span class="menu-tab-zh">选曲演奏</span>
              <span class="menu-tab-en">PLAY</span>
            </button>
            <button type="button" class="menu-tab" role="tab" id="menu-tab-local" aria-selected="false" aria-controls="menu-panel-local" data-tab="local">
              <span class="menu-tab-zh">本地导入</span>
              <span class="menu-tab-dot" data-role="local-dot" hidden aria-hidden="true"></span>
              <span class="menu-tab-en">LRC</span>
            </button>
            <button type="button" class="menu-tab" role="tab" id="menu-tab-settings" aria-selected="false" aria-controls="menu-panel-settings" data-tab="settings">
              <span class="menu-tab-zh">校准音量</span>
              <span class="menu-tab-badge" data-role="settings-badge">0ms</span>
            </button>
          </nav>

          <div class="menu-tab-body">
            <!-- Tab 1: Built-in Songs & Modes -->
            <div class="menu-tab-pane" id="menu-panel-songs" role="tabpanel" aria-labelledby="menu-tab-songs" data-pane="songs">
              <div class="mode-selector" role="group" aria-label="游戏模式" data-role="mode-selector"></div>
              <div class="mode-context" data-role="mode-context" hidden></div>

              <div class="song-jacket-hero" data-role="song-jacket-hero">
                <div class="song-jacket-art-wrap">
                  <img
                    class="song-jacket-hero-img"
                    data-role="jacket-hero-img"
                    src="${getSongVisual('moren').jacket}"
                    alt="当前曲目封面"
                    draggable="false"
                  />
                  <span class="song-jacket-shine" aria-hidden="true"></span>
                </div>
                <div class="song-jacket-hero-info">
                  <div class="song-jacket-hero-top">
                    <span class="song-jacket-badge" data-role="jacket-hero-badge">${getSongVisual('moren').genreBadge}</span>
                    <span class="song-jacket-voice" data-role="jacket-hero-voice">${getSongVisual('moren').voicebank}</span>
                  </div>
                  <div class="song-jacket-hero-title" data-role="jacket-hero-title">《墨刃惊鸿》</div>
                  <div class="song-jacket-hero-meta" data-role="jacket-hero-meta">128 BPM · 0:46 · 筝笛流行</div>
                </div>
                <button type="button" class="song-preview" data-role="song-preview" data-state="idle" aria-live="polite">试听</button>
              </div>

              <div class="song-list" data-role="song-list" role="listbox" aria-label="内置曲目"></div>

              <div class="diff-row">
                <span class="diff-label">谱面难度</span>
                <div class="diff-switcher" role="group" aria-label="难度选择">
                  <button type="button" class="diff-pill" data-diff="easy" aria-pressed="false">入门</button>
                  <button type="button" class="diff-pill is-active" data-diff="normal" aria-pressed="true">标准</button>
                  <button type="button" class="diff-pill" data-diff="master" aria-pressed="false">大师</button>
                </div>
              </div>

              <button type="button" class="demo-cta" data-role="start-demo">
                <div class="demo-cta-info">
                  <span class="demo-cta-kicker" data-role="demo-kicker">INK &amp; BEAT OST · 演武</span>
                  <span class="demo-cta-title" data-role="demo-title">《墨刃惊鸿》</span>
                  <span class="demo-cta-meta" data-role="demo-meta">128 BPM · 0:46 · 标准 · 单人</span>
                </div>
                <span class="demo-cta-action" data-role="demo-action">开始演奏 ▸</span>
              </button>

              <button type="button" class="story-cta" data-role="start-story">
                <div class="story-cta-info">
                  <div class="story-cta-head">
                    <span class="story-cta-title">剧情模式 · 《墨韵双境录》</span>
                    <span class="story-cta-badge" data-role="story-badge">双境物语 · NEW</span>
                  </div>
                  <span class="story-cta-meta">AVG 对话演出 · 串联三曲择字分歧 · 3 结局专属绘卷</span>
                </div>
                <span class="story-cta-action">开启物语 ▸</span>
              </button>

              <button type="button" class="tutorial-cta" data-role="start-tutorial">
                <div class="tutorial-cta-info">
                  <div class="tutorial-cta-head">
                    <span class="tutorial-cta-title">新手教程 · 《初墨试笔》</span>
                    <span class="tutorial-cta-badge" data-role="tutorial-badge">初次推荐</span>
                  </div>
                  <span class="tutorial-cta-meta">9 节全机制互动 · 折笔 / 滑调 / 合拆 / 顿笔 / 蓄力 / 勘误 / 破境</span>
                </div>
                <span class="tutorial-cta-action" data-role="tutorial-action">开始教程 ▸</span>
              </button>
            </div>

            <!-- Tab 2: Local Import -->
            <div class="menu-tab-pane" id="menu-panel-local" role="tabpanel" aria-labelledby="menu-tab-local" data-pane="local" hidden>
              <div class="section-label">
                <span>导入音频与歌词</span>
                <span class="section-label-line" aria-hidden="true"></span>
                <span>AUDIO + LYRIC</span>
              </div>

              <div class="local-import">
                <div class="file-picker-grid">
                  <label class="file-picker" data-role="audio-picker">
                    <input type="file" accept=".mp3,.wav,.ogg,audio/*" data-role="audio-input" />
                    <span class="file-picker-head">
                      <span>选择音频</span>
                      <span class="file-picker-ext">MP3/WAV/OGG</span>
                    </span>
                    <span class="file-picker-status" data-role="audio-status">未选择文件</span>
                  </label>

                  <label class="file-picker" data-role="lrc-picker">
                    <input type="file" accept=".lrc,.elrc,.yrc,.qrc,.txt,text/plain" data-role="lrc-input" />
                    <span class="file-picker-head">
                      <span>选择歌词</span>
                      <span class="file-picker-ext">LRC/eLRC/YRC/QRC</span>
                    </span>
                    <span class="file-picker-status" data-role="lrc-status">未选择文件</span>
                  </label>
                </div>

                <p class="local-format-hint">
                  支持标准 LRC、逐字 eLRC、网易云逐字 YRC 与 QQ 音乐 QRC 歌词自动生成动态谱面。
                </p>

                <label class="file-picker file-picker--chart" data-role="chart-picker">
                  <input type="file" accept=".json,.inkchart.json,application/json" data-role="chart-input" />
                  <span class="file-picker-head">
                    <span>导入 .inkchart.json 谱面</span>
                    <span class="file-picker-ext">点击或拖拽 JSON</span>
                  </span>
                  <span class="file-picker-status" data-role="chart-status">未导入自定义谱面（可选）</span>
                </label>

                <div class="local-checks">
                  <label class="checkbox-label">
                    <input type="checkbox" data-role="beat-snap" checked />
                    <span>离线节拍/副歌起音吸附</span>
                  </label>
                  <label class="checkbox-label">
                    <input type="checkbox" data-role="auto-switch" checked />
                    <span>副歌自动切换双主题</span>
                  </label>
                </div>

                <button type="button" class="btn btn--primary local-start-btn" data-role="start-local" disabled>
                  试玩本地曲目 ▸
                </button>
              </div>
            </div>

            <!-- Tab 3: Calibration & Volume -->
            <div class="menu-tab-pane" id="menu-panel-settings" role="tabpanel" aria-labelledby="menu-tab-settings" data-pane="settings" hidden>
              <div class="section-label">
                <span>延迟校准与音量</span>
                <span class="section-label-line" aria-hidden="true"></span>
                <span>AUDIO</span>
              </div>

              <div class="settings-group">
                <div class="control-block">
                  <div class="control-head">
                    <label class="control-title" for="menu-offset-slider">音频延迟校准</label>
                    <div class="control-right">
                      <span class="mono-badge" data-role="offset-badge">0 ms</span>
                      <button type="button" class="btn-link" data-role="offset-reset">重置</button>
                    </div>
                  </div>
                  <input
                    id="menu-offset-slider"
                    class="range-input"
                    type="range"
                    min="-150"
                    max="150"
                    step="5"
                    value="0"
                  />
                  <div class="control-hint">
                    <span>-150 ms</span>
                    <span>音频偏晚调 +，偏早调 -</span>
                    <span>+150 ms</span>
                  </div>
                </div>

                <div class="volume-grid">
                  <div class="control-block">
                    <div class="control-head">
                      <label class="control-title" for="menu-music-vol">音乐</label>
                      <span class="volume-val" data-role="music-val">72%</span>
                    </div>
                    <input
                      id="menu-music-vol"
                      class="range-input"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value="72"
                    />
                  </div>

                  <div class="control-block">
                    <div class="control-head">
                      <label class="control-title" for="menu-sfx-vol">打击音</label>
                      <span class="volume-val" data-role="sfx-val">50%</span>
                    </div>
                    <input
                      id="menu-sfx-vol"
                      class="range-input"
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value="50"
                    />
                  </div>
                </div>
              </div>

              <div class="hairline-divider"></div>

              <p class="settings-note" data-role="record-note">
                开启下方「录制 PV 录像」后，结算界面可直接导出本局演出的 WebM 录像文件。
              </p>
            </div>
          </div>

          <div class="inline-error menu-error" data-role="local-error" role="alert" hidden></div>

          <div class="menu-tools-strip" data-role="tools-strip" aria-label="快捷工具">
            <button type="button" class="tool-pill tool-pill--record" data-role="toggle-record" aria-pressed="false" hidden>
              <span class="tool-rec-dot" aria-hidden="true"></span>
              <span data-role="record-label">录制 PV 录像</span>
            </button>
            <button type="button" class="tool-pill" data-role="open-keybinds">
              <span>改键设置</span>
            </button>
            <button type="button" class="tool-pill" data-role="open-editor">
              <span>吟诵录谱</span>
            </button>
          </div>
        </aside>
      </div>
    `;

    this.themeInkBtn = this.query<HTMLButtonElement>('[data-theme-opt="ink"]');
    this.themeGlitchBtn = this.query<HTMLButtonElement>('[data-theme-opt="glitch"]');
    this.divaStageEl = this.query<HTMLElement>('[data-role="diva-stage"]');
    this.divaSpriteBtn = this.query<HTMLButtonElement>('[data-role="diva-sprite-btn"]');
    this.divaBubbleTextEl = this.query<HTMLElement>('[data-role="diva-bubble-text"]');
    this.divaFormEl = this.query<HTMLElement>('[data-role="diva-form"]');
    this.previewBtn = this.query<HTMLButtonElement>('[data-role="song-preview"]');
    this.jacketHeroImgEl = this.query<HTMLImageElement>('[data-role="jacket-hero-img"]');
    this.jacketHeroTitleEl = this.query<HTMLElement>('[data-role="jacket-hero-title"]');
    this.jacketHeroVoiceEl = this.query<HTMLElement>('[data-role="jacket-hero-voice"]');
    this.jacketHeroBadgeEl = this.query<HTMLElement>('[data-role="jacket-hero-badge"]');
    this.jacketHeroMetaEl = this.query<HTMLElement>('[data-role="jacket-hero-meta"]');
    this.modGridEl = this.query<HTMLElement>('[data-role="mod-grid"]');
    this.modMultEl = this.query<HTMLElement>('[data-role="mod-mult"]');
    this.modClearBtn = this.query<HTMLButtonElement>('[data-role="mod-clear"]');
    this.modDescEl = this.query<HTMLElement>('[data-role="mod-desc"]');
    this.keyLegendEditBtn = this.query<HTMLButtonElement>('[data-role="legend-keybinds"]');
    this.keySummaryBaseEl = this.query<HTMLElement>('[data-role="ks-base"]');
    this.keySummaryAccentEl = this.query<HTMLElement>('[data-role="ks-accent"]');
    this.keySummaryToneEl = this.query<HTMLElement>('[data-role="ks-tone"]');
    this.keySummaryOdEl = this.query<HTMLElement>('[data-role="ks-od"]');

    this.settingsTabBadgeEl = this.query<HTMLElement>('[data-role="settings-badge"]');
    this.localTabDotEl = this.query<HTMLElement>('[data-role="local-dot"]');
    for (const tab of ['songs', 'local', 'settings'] as const) {
      const btn = this.query<HTMLButtonElement>(`[data-tab="${tab}"]`);
      const pane = this.query<HTMLElement>(`[data-pane="${tab}"]`);
      this.tabButtons.set(tab, btn);
      this.tabPanels.set(tab, pane);
      btn.addEventListener('click', () => this.setActiveTab(tab));
    }

    const modeSelectorEl = this.query<HTMLElement>('[data-role="mode-selector"]');
    for (const meta of MODE_META) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-chip';
      btn.dataset.mode = meta.id;
      btn.setAttribute('aria-pressed', 'false');

      const zh = document.createElement('span');
      zh.className = 'mode-chip-zh';
      zh.textContent = meta.label;
      const en = document.createElement('span');
      en.className = 'mode-chip-en';
      en.textContent = meta.en;
      btn.append(zh, en);

      btn.addEventListener('click', () => {
        if (this.mode !== meta.id) {
          this.setMode(meta.id);
          this.callbacks.onModeChange?.(meta.id);
        }
      });
      modeSelectorEl.appendChild(btn);
      this.modeButtons.set(meta.id, btn);
    }

    this.modeContextEl = this.query<HTMLElement>('[data-role="mode-context"]');
    this.songListEl = this.query<HTMLElement>('[data-role="song-list"]');
    this.diffEasyBtn = this.query<HTMLButtonElement>('[data-diff="easy"]');
    this.diffNormalBtn = this.query<HTMLButtonElement>('[data-diff="normal"]');
    this.diffMasterBtn = this.query<HTMLButtonElement>('[data-diff="master"]');
    this.demoBtn = this.query<HTMLButtonElement>('[data-role="start-demo"]');
    this.demoKickerEl = this.query<HTMLElement>('[data-role="demo-kicker"]');
    this.demoTitleEl = this.query<HTMLElement>('[data-role="demo-title"]');
    this.demoMetaEl = this.query<HTMLElement>('[data-role="demo-meta"]');
    this.demoActionEl = this.query<HTMLElement>('[data-role="demo-action"]');
    this.storyBtn = this.query<HTMLButtonElement>('[data-role="start-story"]');
    this.storyBadgeEl = this.query<HTMLElement>('[data-role="story-badge"]');
    this.tutorialBtn = this.query<HTMLButtonElement>('[data-role="start-tutorial"]');
    this.tutorialBadgeEl = this.query<HTMLElement>('[data-role="tutorial-badge"]');
    this.tutorialActionEl = this.query<HTMLElement>('[data-role="tutorial-action"]');

    this.audioPickerEl = this.query<HTMLElement>('[data-role="audio-picker"]');
    this.audioInput = this.query<HTMLInputElement>('[data-role="audio-input"]');
    this.audioStatusEl = this.query<HTMLElement>('[data-role="audio-status"]');
    this.lrcPickerEl = this.query<HTMLElement>('[data-role="lrc-picker"]');
    this.lrcInput = this.query<HTMLInputElement>('[data-role="lrc-input"]');
    this.lrcStatusEl = this.query<HTMLElement>('[data-role="lrc-status"]');
    this.chartPickerEl = this.query<HTMLElement>('[data-role="chart-picker"]');
    this.chartInput = this.query<HTMLInputElement>('[data-role="chart-input"]');
    this.chartStatusEl = this.query<HTMLElement>('[data-role="chart-status"]');
    this.beatSnapCheckbox = this.query<HTMLInputElement>('[data-role="beat-snap"]');
    this.autoSwitchCheckbox = this.query<HTMLInputElement>('[data-role="auto-switch"]');
    this.localStartBtn = this.query<HTMLButtonElement>('[data-role="start-local"]');
    this.localErrorEl = this.query<HTMLElement>('[data-role="local-error"]');

    this.offsetSlider = this.query<HTMLInputElement>('#menu-offset-slider');
    this.offsetBadge = this.query<HTMLElement>('[data-role="offset-badge"]');
    this.offsetResetBtn = this.query<HTMLButtonElement>('[data-role="offset-reset"]');
    this.musicSlider = this.query<HTMLInputElement>('#menu-music-vol');
    this.musicValEl = this.query<HTMLElement>('[data-role="music-val"]');
    this.sfxSlider = this.query<HTMLInputElement>('#menu-sfx-vol');
    this.sfxValEl = this.query<HTMLElement>('[data-role="sfx-val"]');
    this.recordNoteEl = this.query<HTMLElement>('[data-role="record-note"]');

    this.toolsStripEl = this.query<HTMLElement>('[data-role="tools-strip"]');
    this.recordToggleBtn = this.query<HTMLButtonElement>('[data-role="toggle-record"]');
    this.recordLabelEl = this.query<HTMLElement>('[data-role="record-label"]');
    this.keybindsBtn = this.query<HTMLButtonElement>('[data-role="open-keybinds"]');
    this.editorBtn = this.query<HTMLButtonElement>('[data-role="open-editor"]');

    this.setPreviewState('idle');
    this.buildModifierStamps();
    this.renderSongList();
    this.setPreviewTheme(initial.theme);
    this.setOffsetMs(initial.offsetMs);
    this.setMusicVolume(initial.musicVolume);
    this.setSfxVolume(initial.sfxVolume);
    this.beatSnapCheckbox.checked = this.beatSnap;
    this.autoSwitchCheckbox.checked = initial.autoSwitchTheme;
    this.setTutorialCompleted(initial.tutorialCompleted);
    if (initial.storyBadge) {
      this.setStoryBadge(initial.storyBadge.text, initial.storyBadge.completed);
    }
    this.storyBtn.hidden = !callbacks.onStartStory;
    this.refreshModifiersUI();
    this.refreshModeUI();
    this.refreshDifficultyUI();
    this.refreshRecordUI();
    this.refreshDemoCta();

    this.bindEvents();
  }

  private bindEvents(): void {
    this.themeInkBtn.addEventListener('click', () => {
      this.setPreviewTheme('ink');
      this.callbacks.onThemeChange('ink');
    });

    this.themeGlitchBtn.addEventListener('click', () => {
      this.setPreviewTheme('glitch');
      this.callbacks.onThemeChange('glitch');
    });

    this.divaSpriteBtn.addEventListener('click', () => {
      this.pokeDiva();
    });

    this.modClearBtn.addEventListener('click', () => {
      if (this.selectedModifiers.size === 0) return;
      this.selectedModifiers.clear();
      this.refreshModifiersUI();
      this.refreshDemoCta();
      this.callbacks.onModifiersChange?.([]);
    });

    this.diffEasyBtn.addEventListener('click', () => this.selectDifficulty('easy'));
    this.diffNormalBtn.addEventListener('click', () => this.selectDifficulty('normal'));
    this.diffMasterBtn.addEventListener('click', () => this.selectDifficulty('master'));

    this.previewBtn.addEventListener('click', () => {
      const state = this.previewBtn.dataset.state;
      this.callbacks.onSongPreview?.(state === 'playing' || state === 'loading'
        ? null : this.getSelectedSong().synthTrackId ?? null);
    });

    this.demoBtn.addEventListener('click', () => {
      this.demoBtn.blur();
      if (this.mode === 'duel' && !this.mpStatus.connected && this.callbacks.onOpenMultiplayer) {
        this.callbacks.onOpenMultiplayer();
        return;
      }
      this.callbacks.onStartDemo(this.getSelection());
    });

    this.storyBtn.addEventListener('click', () => {
      this.storyBtn.blur();
      this.callbacks.onStartStory?.();
    });

    this.tutorialBtn.addEventListener('click', () => {
      this.tutorialBtn.blur();
      this.callbacks.onStartTutorial();
    });

    this.audioInput.addEventListener('change', () => {
      const file = this.audioInput.files?.[0];
      if (file) {
        this.callbacks.onAudioFileSelected(file);
      }
      this.audioInput.value = '';
    });

    this.lrcInput.addEventListener('change', () => {
      const file = this.lrcInput.files?.[0];
      if (file) {
        this.callbacks.onLrcFileSelected(file);
      }
      this.lrcInput.value = '';
    });

    this.chartInput.addEventListener('change', () => {
      const file = this.chartInput.files?.[0];
      if (file) {
        void this.handleChartFile(file);
      }
      this.chartInput.value = '';
    });

    this.chartPickerEl.addEventListener('dragover', (event) => {
      event.preventDefault();
      this.chartPickerEl.classList.add('is-dragover');
    });
    this.chartPickerEl.addEventListener('dragleave', () => {
      this.chartPickerEl.classList.remove('is-dragover');
    });
    this.chartPickerEl.addEventListener('drop', (event) => {
      event.preventDefault();
      this.chartPickerEl.classList.remove('is-dragover');
      const file = event.dataTransfer?.files?.[0];
      if (file) {
        void this.handleChartFile(file);
      }
    });

    this.beatSnapCheckbox.addEventListener('change', () => {
      this.beatSnap = this.beatSnapCheckbox.checked;
      this.callbacks.onBeatSnapChange?.(this.beatSnap);
    });

    this.autoSwitchCheckbox.addEventListener('change', () => {
      this.callbacks.onAutoSwitchThemeChange(this.autoSwitchCheckbox.checked);
    });

    this.localStartBtn.addEventListener('click', () => {
      this.localStartBtn.blur();
      this.callbacks.onStartLocal(this.getSelection());
    });

    this.offsetSlider.addEventListener('input', () => {
      const value = Number(this.offsetSlider.value);
      this.setOffsetMs(value);
      this.callbacks.onOffsetChange(value);
    });

    this.offsetResetBtn.addEventListener('click', () => {
      this.setOffsetMs(0);
      this.callbacks.onOffsetChange(0);
    });

    this.musicSlider.addEventListener('input', () => {
      const vol = Number(this.musicSlider.value) / 100;
      this.setMusicVolume(vol);
      this.callbacks.onMusicVolumeChange(vol);
    });

    this.sfxSlider.addEventListener('input', () => {
      const vol = Number(this.sfxSlider.value) / 100;
      this.setSfxVolume(vol);
      this.callbacks.onSfxVolumeChange(vol);
    });

    this.recordToggleBtn.addEventListener('click', () => {
      if (!this.recordSupported) return;
      this.recordPv = !this.recordPv;
      this.refreshRecordUI();
      this.callbacks.onRecordPvChange?.(this.recordPv);
    });

    const openKeybinds = (): void => {
      this.callbacks.onOpenKeybinds?.();
    };
    this.keybindsBtn.addEventListener('click', () => {
      this.keybindsBtn.blur();
      openKeybinds();
    });
    this.keyLegendEditBtn.addEventListener('click', () => {
      this.keyLegendEditBtn.blur();
      openKeybinds();
    });

    this.editorBtn.addEventListener('click', () => {
      this.editorBtn.blur();
      this.callbacks.onOpenEditor?.();
    });

    if (!this.callbacks.onOpenKeybinds) {
      this.keybindsBtn.disabled = true;
      this.keyLegendEditBtn.hidden = true;
    }
    if (!this.callbacks.onOpenEditor) {
      this.editorBtn.disabled = true;
    }
  }

  private async handleChartFile(file: File): Promise<void> {
    this.setChartStatus({ kind: 'loading', name: file.name });
    try {
      const text = await file.text();
      if (this.callbacks.onChartFileSelected) {
        this.callbacks.onChartFileSelected(file, text);
      } else {
        this.setChartStatus({ kind: 'ready', name: file.name });
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim().length > 0
          ? err.message
          : '读取谱面 JSON 文件失败。';
      this.setChartStatus({ kind: 'empty' });
      this.setError(message);
    }
  }

  private buildModifierStamps(): void {
    this.modGridEl.replaceChildren();
    this.modButtons.clear();

    for (const spec of MODIFIERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mod-seal-btn';
      btn.dataset.modId = spec.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.title = `${spec.name}（${spec.subtitle} · ${formatMultiplier(spec.scoreMultiplier)}）：${spec.description}`;

      const stamp = document.createElement('span');
      stamp.className = 'mod-seal-stamp';
      stamp.setAttribute('aria-hidden', 'true');
      stamp.textContent = spec.sealChar;

      const name = document.createElement('span');
      name.className = 'mod-seal-name';
      name.textContent = spec.name;

      const mult = document.createElement('span');
      mult.className = 'mod-seal-mult';
      mult.textContent = formatMultiplier(spec.scoreMultiplier);
      if (spec.scoreMultiplier > 1) {
        mult.classList.add('is-bonus');
      } else if (spec.scoreMultiplier < 1) {
        mult.classList.add('is-assist');
      }

      btn.append(stamp, name, mult);

      btn.addEventListener('click', () => this.toggleModifier(spec.id));
      btn.addEventListener('mouseenter', () => {
        this.hoveredModifierId = spec.id;
        this.refreshModifierDesc();
      });
      btn.addEventListener('mouseleave', () => {
        if (this.hoveredModifierId === spec.id) {
          this.hoveredModifierId = null;
          this.refreshModifierDesc();
        }
      });
      btn.addEventListener('focus', () => {
        this.hoveredModifierId = spec.id;
        this.refreshModifierDesc();
      });
      btn.addEventListener('blur', () => {
        if (this.hoveredModifierId === spec.id) {
          this.hoveredModifierId = null;
          this.refreshModifierDesc();
        }
      });

      this.modGridEl.appendChild(btn);
      this.modButtons.set(spec.id, btn);
    }
  }

  private toggleModifier(id: ModifierId): void {
    if (this.selectedModifiers.has(id)) {
      this.selectedModifiers.delete(id);
    } else {
      this.selectedModifiers.add(id);
    }
    this.refreshModifiersUI();
    this.refreshDemoCta();
    this.callbacks.onModifiersChange?.(this.getOrderedModifiers());
  }

  private getOrderedModifiers(): ModifierId[] {
    return MODIFIERS.filter((m) => this.selectedModifiers.has(m.id)).map((m) => m.id);
  }

  private refreshModifiersUI(): void {
    for (const [id, btn] of this.modButtons) {
      const active = this.selectedModifiers.has(id);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const activeIds = this.getOrderedModifiers();
    const effects = resolveModifierEffects(activeIds);
    this.modMultEl.textContent = formatMultiplier(effects.scoreMultiplier);
    this.modMultEl.classList.toggle('is-bonus', effects.scoreMultiplier > 1);
    this.modMultEl.classList.toggle('is-assist', effects.scoreMultiplier < 1);
    this.modClearBtn.hidden = activeIds.length === 0;
    this.refreshModifierDesc();
  }

  private refreshModifierDesc(): void {
    let spec: ModifierSpec | undefined;
    if (this.hoveredModifierId) {
      spec = MODIFIER_MAP[this.hoveredModifierId];
    }
    if (spec) {
      this.modDescEl.textContent = `${spec.name} · ${spec.subtitle} — ${spec.description}`;
      this.modDescEl.classList.add('is-focused');
      return;
    }

    const activeIds = this.getOrderedModifiers();
    this.modDescEl.classList.remove('is-focused');
    if (activeIds.length === 0) {
      this.modDescEl.textContent = '点击印章切换演奏词条，悬停查看笔法效果。';
      return;
    }
    const names = activeIds.map((id) => MODIFIER_MAP[id].name).join(' · ');
    const effects = resolveModifierEffects(activeIds);
    const extras: string[] = [];
    if (effects.speedMultiplier !== 1) extras.push(`曲速 ${effects.speedMultiplier}×`);
    if (effects.approachMultiplier !== 1) extras.push(`缩圈 ${effects.approachMultiplier}×`);
    this.modDescEl.textContent =
      extras.length > 0
        ? `已盖印：${names}（${extras.join('，')}）`
        : `已盖印：${names}`;
  }

  private renderSongList(): void {
    this.songListEl.replaceChildren();
    this.songButtons.clear();

    this.songs.forEach((song, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'song-item';
      btn.setAttribute('role', 'option');
      btn.dataset.songId = song.id;
      if (song.initialTheme) {
        btn.dataset.songTheme = song.initialTheme;
      }

      const visual = getSongVisual(song.id);

      const thumbWrap = document.createElement('span');
      thumbWrap.className = 'song-item-thumb-wrap';
      const thumbImg = document.createElement('img');
      thumbImg.className = 'song-item-thumb';
      thumbImg.src = visual.jacket;
      thumbImg.alt = '';
      thumbImg.draggable = false;
      const idxBadge = document.createElement('span');
      idxBadge.className = 'song-item-index';
      idxBadge.textContent = String(index + 1).padStart(2, '0');
      thumbWrap.append(thumbImg, idxBadge);

      const mainEl = document.createElement('span');
      mainEl.className = 'song-item-main';

      const headEl = document.createElement('span');
      headEl.className = 'song-item-head';

      const titleEl = document.createElement('span');
      titleEl.className = 'song-item-title';
      titleEl.textContent = `《${song.title}》`;
      headEl.appendChild(titleEl);

      if (song.tag) {
        const tagEl = document.createElement('span');
        tagEl.className = 'song-item-tag';
        tagEl.textContent = song.tag;
        headEl.appendChild(tagEl);
      }

      const metaEl = document.createElement('span');
      metaEl.className = 'song-item-meta';
      const metaParts = [`${Math.round(song.bpm)} BPM`, formatDurationShort(song.durationMs)];
      if (song.subtitle) {
        const cleanedSubtitle = stripDuplicateBpm(song.subtitle);
        if (cleanedSubtitle) metaParts.push(cleanedSubtitle);
      } else if (song.artist) {
        metaParts.push(song.artist);
      }
      metaEl.textContent = metaParts.join(' · ');

      mainEl.append(headEl, metaEl);

      const markEl = document.createElement('span');
      markEl.className = 'song-item-mark';
      markEl.setAttribute('aria-hidden', 'true');
      markEl.textContent = '▸';

      btn.append(thumbWrap, mainEl, markEl);
      btn.addEventListener('click', () => {
        if (this.selectedSongId !== song.id) {
          this.selectedSongId = song.id;
          this.ensureValidDifficulty();
          this.refreshSongSelectionUI();
          this.refreshDifficultyUI();
          this.refreshDemoCta();
          this.sayDivaLine(visual.line, true);
          this.callbacks.onSongChange?.(song.id);
        }
        // The initially selected song and repeat clicks should also play the chorus.
        this.callbacks.onSongPreview?.(song.synthTrackId ?? null);
      });

      this.songListEl.appendChild(btn);
      this.songButtons.set(song.id, btn);
    });

    this.refreshSongSelectionUI();
  }

  private refreshSongSelectionUI(): void {
    for (const [id, btn] of this.songButtons) {
      const selected = id === this.selectedSongId;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-selected', String(selected));
    }
    const song = this.getSelectedSong();
    const visual = getSongVisual(song.id);
    this.previewBtn.hidden = !song.synthTrackId || !this.callbacks.onSongPreview;
    this.jacketHeroImgEl.src = visual.jacket;
    this.jacketHeroImgEl.alt = `《${song.title}》曲绘封面`;
    this.jacketHeroBadgeEl.textContent = visual.genreBadge;
    this.jacketHeroVoiceEl.textContent = song.artist || visual.voicebank;
    this.jacketHeroTitleEl.textContent = `《${song.title}》`;
    const metaParts = [`${Math.round(song.bpm)} BPM`, formatDurationShort(song.durationMs)];
    if (song.subtitle) {
      const cleaned = stripDuplicateBpm(song.subtitle);
      if (cleaned) metaParts.push(cleaned);
    }
    this.jacketHeroMetaEl.textContent = metaParts.join(' · ');
  }

  private sayDivaLine(text: string, bounce = false): void {
    this.divaBubbleTextEl.textContent = text;
    if (bounce) {
      this.divaStageEl.classList.remove('is-poked');
      void this.divaStageEl.offsetWidth;
      this.divaStageEl.classList.add('is-poked');
      if (this.divaPokeTimer !== null) {
        window.clearTimeout(this.divaPokeTimer);
      }
      this.divaPokeTimer = window.setTimeout(() => {
        this.divaPokeTimer = null;
        this.divaStageEl.classList.remove('is-poked');
      }, 540);
    }
  }

  private pokeDiva(): void {
    const lines = DIVA_LINES[this.previewTheme];
    this.divaLineIdx = (this.divaLineIdx + 1) % lines.length;
    this.sayDivaLine(lines[this.divaLineIdx]!, true);
    this.callbacks.onDivaPoke?.();
  }

  private getSelectedSong(): MenuSongItem {
    return this.songs.find((s) => s.id === this.selectedSongId) ?? this.songs[0];
  }

  private ensureValidDifficulty(): void {
    const allowed = this.getSelectedSong()?.difficulties;
    if (allowed && allowed.length > 0 && !allowed.includes(this.difficulty)) {
      this.difficulty = allowed[0];
    }
  }

  private selectDifficulty(diff: MenuDifficulty): void {
    const allowed = this.getSelectedSong()?.difficulties;
    if (allowed && allowed.length > 0 && !allowed.includes(diff)) return;
    if (this.difficulty === diff) return;
    this.difficulty = diff;
    this.refreshDifficultyUI();
    this.refreshDemoCta();
    this.callbacks.onDifficultyChange?.(diff);
  }

  private refreshDifficultyUI(): void {
    const allowed = this.getSelectedSong()?.difficulties;
    const canEasy = !allowed || allowed.length === 0 || allowed.includes('easy');
    const canNormal = !allowed || allowed.length === 0 || allowed.includes('normal');
    const canMaster = !allowed || allowed.length === 0 || allowed.includes('master');

    this.diffEasyBtn.disabled = !canEasy;
    this.diffNormalBtn.disabled = !canNormal;
    this.diffMasterBtn.disabled = !canMaster;
    this.diffEasyBtn.classList.toggle('is-active', this.difficulty === 'easy');
    this.diffEasyBtn.setAttribute('aria-pressed', String(this.difficulty === 'easy'));
    this.diffNormalBtn.classList.toggle('is-active', this.difficulty === 'normal');
    this.diffNormalBtn.setAttribute('aria-pressed', String(this.difficulty === 'normal'));
    this.diffMasterBtn.classList.toggle('is-active', this.difficulty === 'master');
    this.diffMasterBtn.setAttribute('aria-pressed', String(this.difficulty === 'master'));
  }

  private refreshModeUI(): void {
    for (const [id, btn] of this.modeButtons) {
      const active = id === this.mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    this.modeContextEl.replaceChildren();
    if (this.mode === 'solo') {
      this.modeContextEl.hidden = true;
      return;
    }

    this.modeContextEl.hidden = false;
    if (this.mode === 'medley') {
      const row = document.createElement('div');
      row.className = 'feihua-bar';

      const label = document.createElement('span');
      label.className = 'feihua-label';
      label.textContent = '令字';

      const pillsWrap = document.createElement('div');
      pillsWrap.className = 'feihua-pills';
      pillsWrap.setAttribute('role', 'group');
      pillsWrap.setAttribute('aria-label', '选择飞花令令字');

      for (const ch of this.feihuaChars) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'feihua-pill';
        pill.textContent = ch;
        const active = ch === this.feihuaChar;
        pill.classList.toggle('is-active', active);
        pill.setAttribute('aria-pressed', String(active));
        pill.addEventListener('click', () => {
          if (this.feihuaChar === ch) return;
          this.feihuaChar = ch;
          this.refreshModeUI();
          this.refreshDemoCta();
          this.callbacks.onFeihuaCharChange?.(ch);
        });
        pillsWrap.appendChild(pill);
      }

      const randBtn = document.createElement('button');
      randBtn.type = 'button';
      randBtn.className = 'btn-link feihua-rand-btn';
      randBtn.textContent = '随机';
      randBtn.title = '随机抽取今日令字';
      randBtn.addEventListener('click', () => {
        if (this.feihuaChars.length <= 1) return;
        const pool = this.feihuaChars.filter((c) => c !== this.feihuaChar);
        const next = pool[Math.floor(Math.random() * pool.length)];
        this.feihuaChar = next;
        this.refreshModeUI();
        this.refreshDemoCta();
        this.callbacks.onFeihuaCharChange?.(next);
      });

      row.append(label, pillsWrap, randBtn);
      this.modeContextEl.appendChild(row);
      return;
    }

    if (this.mode === 'coop') {
      const hint = document.createElement('div');
      hint.className = 'coop-hint-bar';

      const p1 = document.createElement('span');
      p1.className = 'coop-tag coop-tag--p1';
      p1.textContent = 'P1 青墨左侧';

      const sep = document.createElement('span');
      sep.className = 'coop-sep';
      sep.textContent = '×';

      const p2 = document.createElement('span');
      p2.className = 'coop-tag coop-tag--p2';
      p2.textContent = 'P2 朱砂右侧';

      const note = document.createElement('span');
      note.className = 'coop-note';
      note.textContent = '同屏联句';

      hint.append(p1, sep, p2, note);
      this.modeContextEl.appendChild(hint);
      return;
    }

    // duel mode
    const bar = document.createElement('div');
    bar.className = 'duel-status-bar';

    const statusWrap = document.createElement('span');
    statusWrap.className = 'duel-status-text';
    const dot = document.createElement('span');
    dot.className = 'duel-status-dot';
    dot.classList.toggle('is-online', this.mpStatus.connected);
    const txt = document.createElement('span');
    if (this.mpStatus.connected) {
      const count = this.mpStatus.playerCount ?? 1;
      const room = this.mpStatus.roomId ? `房间 ${this.mpStatus.roomId}` : '已连接';
      const role = this.mpStatus.isHost ? '房主' : this.mpStatus.ready ? '已准备' : '未准备';
      txt.textContent = `${room} · ${count} 人 · ${role}`;
    } else {
      txt.textContent = '尚未加入房间 · 支持跨标签页即开对战';
    }
    statusWrap.append(dot, txt);

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn-link duel-lobby-btn';
    openBtn.textContent = this.mpStatus.connected ? '房间大厅 ▸' : '加入 / 创建 ▸';
    openBtn.disabled = !this.callbacks.onOpenMultiplayer;
    openBtn.addEventListener('click', () => {
      openBtn.blur();
      this.callbacks.onOpenMultiplayer?.();
    });

    bar.append(statusWrap, openBtn);
    this.modeContextEl.appendChild(bar);
  }

  private refreshRecordUI(): void {
    this.recordToggleBtn.hidden = !this.recordSupported;
    this.recordToggleBtn.classList.toggle('is-active', this.recordPv);
    this.recordToggleBtn.setAttribute('aria-pressed', String(this.recordPv));
    this.recordLabelEl.textContent = this.recordPv ? 'PV 录制已开启' : '录制 PV 录像';
    this.toolsStripEl.classList.toggle('has-record', this.recordSupported);
    this.recordNoteEl.textContent = this.recordSupported
      ? this.recordPv
        ? '已开启 PV 录制：本局演奏结束后可在结算界面直接导出 WebM 录像。'
        : '开启下方「录制 PV 录像」后，结算界面可直接导出本局演出的 WebM 录像文件。'
      : '当前浏览器环境不支持画布视频录制（MediaRecorder），已自动隐藏录制开关。';
  }

  private refreshDemoCta(): void {
    const song = this.getSelectedSong();
    const diffLabel = DIFFICULTY_LABEL[this.difficulty];
    const mult = resolveModifierEffects(this.getOrderedModifiers()).scoreMultiplier;

    if (this.mode === 'medley') {
      this.demoKickerEl.textContent = 'FEIHUALING · 飞花令';
      this.demoTitleEl.textContent = '飞花令 · 三曲联唱';
      const metaParts = [`飞花令「${this.feihuaChar}」`, '三曲联唱', '0:57', diffLabel];
      if (mult !== 1) {
        metaParts.push(formatMultiplier(mult));
      }
      this.demoMetaEl.textContent = metaParts.join(' · ');
    } else {
      const kickerParts = ['INK & BEAT OST'];
      if (song.tag) kickerParts.push(song.tag);
      this.demoKickerEl.textContent = kickerParts.join(' · ');
      this.demoTitleEl.textContent = `《${song.title}》`;

      const metaParts = [
        `${Math.round(song.bpm)} BPM`,
        formatDurationShort(song.durationMs),
        diffLabel,
        MODE_SHORT_LABEL[this.mode],
      ];
      if (mult !== 1) {
        metaParts.push(formatMultiplier(mult));
      }
      this.demoMetaEl.textContent = metaParts.join(' · ');
    }

    if (this.demoLoading) {
      this.demoActionEl.textContent = '加载中…';
    } else if (this.mode === 'duel' && !this.mpStatus.connected && this.callbacks.onOpenMultiplayer) {
      this.demoActionEl.textContent = '斗诗大厅 ▸';
    } else if (this.mode === 'duel') {
      this.demoActionEl.textContent = '开始斗诗 ▸';
    } else {
      this.demoActionEl.textContent = '开始演奏 ▸';
    }
  }

  public setVisible(visible: boolean): void {
    this.el.hidden = !visible;
  }

  public setPreviewState(state: 'idle' | 'loading' | 'playing' | 'error', durationSec = 0): void {
    const labels = { idle: '试听', loading: '加载中', playing: '停止', error: '重试' };
    const hints = { idle: '试听副歌', loading: '取消加载', playing: '停止试听', error: '试听失败，点击重试' };
    this.previewBtn.dataset.state = state;
    this.previewBtn.textContent = labels[state];
    this.previewBtn.title = hints[state];
    this.previewBtn.setAttribute('aria-label', hints[state]);
    this.previewBtn.style.setProperty('--preview-duration', `${durationSec}s`);
  }

  public setActiveTab(tab: MenuTab): void {
    if (this.activeTab === 'songs' && tab !== 'songs') this.callbacks.onSongPreview?.(null);
    this.activeTab = tab;
    for (const [id, btn] of this.tabButtons) {
      const active = id === tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const [id, pane] of this.tabPanels) {
      pane.hidden = id !== tab;
    }
  }

  public getActiveTab(): MenuTab {
    return this.activeTab;
  }

  public getSelection(): MenuSelection {
    return {
      songId: this.selectedSongId,
      difficulty: this.difficulty,
      mode: this.mode,
      modifiers: this.getOrderedModifiers(),
      feihuaChar: this.feihuaChar,
      recordPv: this.recordSupported && this.recordPv,
    };
  }

  public setSongs(songs: readonly MenuSongItem[], selectedSongId?: string): void {
    this.callbacks.onSongPreview?.(null);
    this.songs = songs.length > 0 ? songs.map((s) => ({ ...s })) : [...DEFAULT_SONGS];
    if (selectedSongId && this.songs.some((s) => s.id === selectedSongId)) {
      this.selectedSongId = selectedSongId;
    } else if (!this.songs.some((s) => s.id === this.selectedSongId)) {
      this.selectedSongId = this.songs[0].id;
    }
    this.ensureValidDifficulty();
    this.renderSongList();
    this.refreshDifficultyUI();
    this.refreshDemoCta();
  }

  public setSelection(partial: Partial<MenuSelection>): void {
    if (partial.songId && this.songs.some((s) => s.id === partial.songId)) {
      if (partial.songId !== this.selectedSongId) this.callbacks.onSongPreview?.(null);
      this.selectedSongId = partial.songId;
      this.refreshSongSelectionUI();
    }
    if (partial.difficulty) {
      this.difficulty = partial.difficulty;
      this.ensureValidDifficulty();
      this.refreshDifficultyUI();
    }
    if (partial.mode) {
      this.mode = partial.mode;
      this.refreshModeUI();
    }
    if (partial.modifiers) {
      this.selectedModifiers.clear();
      for (const id of partial.modifiers) {
        if (MODIFIER_MAP[id]) this.selectedModifiers.add(id);
      }
      this.refreshModifiersUI();
    }
    if (partial.feihuaChar && partial.feihuaChar.trim().length > 0) {
      this.setFeihuaChar(partial.feihuaChar);
    }
    if (partial.recordPv !== undefined) {
      this.setRecordPv(partial.recordPv);
    }
    this.refreshDemoCta();
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    this.refreshModeUI();
    this.refreshDemoCta();
  }

  public setModifiers(modifiers: readonly ModifierId[]): void {
    this.selectedModifiers.clear();
    for (const id of modifiers) {
      if (MODIFIER_MAP[id]) this.selectedModifiers.add(id);
    }
    this.refreshModifiersUI();
    this.refreshDemoCta();
  }

  public setFeihuaChars(chars: readonly string[], selected?: string): void {
    const cleaned = Array.from(new Set(chars.map((c) => c.trim()).filter((c) => c.length > 0)));
    this.feihuaChars = cleaned.length > 0 ? cleaned : [...DEFAULT_FEIHUA_CHARS];
    if (selected && this.feihuaChars.includes(selected)) {
      this.feihuaChar = selected;
    } else if (!this.feihuaChars.includes(this.feihuaChar)) {
      this.feihuaChar = this.feihuaChars[0];
    }
    this.refreshModeUI();
    this.refreshDemoCta();
  }

  public setFeihuaChar(char: string): void {
    const trimmed = char.trim();
    if (!trimmed) return;
    if (!this.feihuaChars.includes(trimmed)) {
      this.feihuaChars.unshift(trimmed);
    }
    this.feihuaChar = trimmed;
    this.refreshModeUI();
    this.refreshDemoCta();
  }

  public setBeatSnap(enabled: boolean): void {
    this.beatSnap = Boolean(enabled);
    this.beatSnapCheckbox.checked = this.beatSnap;
  }

  public setRecordSupported(supported: boolean): void {
    this.recordSupported = Boolean(supported);
    if (!this.recordSupported) {
      this.recordPv = false;
    }
    this.refreshRecordUI();
  }

  public setRecordPv(enabled: boolean): void {
    this.recordPv = this.recordSupported && Boolean(enabled);
    this.refreshRecordUI();
  }

  public setMultiplayerStatus(status: MenuMultiplayerStatus): void {
    this.mpStatus = { ...status };
    this.refreshModeUI();
    this.refreshDemoCta();
  }

  public setKeySummary(summary: {
    base?: readonly string[];
    accent?: readonly string[];
    tone?: readonly string[];
    overdrive?: readonly string[];
  }): void {
    if (summary.base && summary.base.length > 0) {
      this.renderKeyCaps(this.keySummaryBaseEl, summary.base);
    }
    if (summary.accent && summary.accent.length > 0) {
      this.renderKeyCaps(this.keySummaryAccentEl, summary.accent, true);
    }
    if (summary.tone && summary.tone.length > 0) {
      this.renderKeyCaps(this.keySummaryToneEl, summary.tone);
    }
    if (summary.overdrive && summary.overdrive.length > 0) {
      this.renderKeyCaps(this.keySummaryOdEl, summary.overdrive);
    }
  }

  private renderKeyCaps(container: HTMLElement, labels: readonly string[], accent = false): void {
    container.replaceChildren();
    for (const label of labels.slice(0, 4)) {
      const kbd = document.createElement('kbd');
      kbd.className = 'kbd';
      if (label.length >= 4) kbd.classList.add('kbd--wide');
      if (accent) kbd.classList.add('kbd--accent');
      kbd.textContent = label;
      container.appendChild(kbd);
    }
  }

  public setPreviewTheme(theme: ThemeId): void {
    const changed = this.previewTheme !== theme;
    this.previewTheme = theme;
    const isInk = theme === 'ink';
    this.themeInkBtn.classList.toggle('is-active', isInk);
    this.themeInkBtn.setAttribute('aria-pressed', String(isInk));
    this.themeGlitchBtn.classList.toggle('is-active', !isInk);
    this.themeGlitchBtn.setAttribute('aria-pressed', String(!isInk));
    this.divaStageEl.dataset.form = theme;
    this.divaFormEl.textContent = isInk ? DIVA_PROFILE.inkFormTitle : DIVA_PROFILE.glitchFormTitle;
    if (changed) {
      this.divaLineIdx = 0;
      this.sayDivaLine(DIVA_LINES[theme][0]!, true);
    }
  }

  public setDemoLoading(loading: boolean): void {
    this.demoLoading = loading;
    this.demoBtn.disabled = loading;
    this.refreshDemoCta();
  }

  public setTutorialLoading(loading: boolean): void {
    this.tutorialLoading = loading;
    this.tutorialBtn.disabled = loading;
    this.refreshTutorialActionLabel();
  }

  public setStoryBadge(text: string, completed = false): void {
    this.storyBadgeEl.textContent = text;
    this.storyBadgeEl.classList.toggle('is-done', completed);
  }

  public setTutorialCompleted(completed: boolean): void {
    this.tutorialCompleted = completed;
    this.tutorialBadgeEl.textContent = completed ? '已通关 ✓' : '初次推荐';
    this.tutorialBadgeEl.classList.toggle('is-done', completed);
    this.refreshTutorialActionLabel();
  }

  private refreshTutorialActionLabel(): void {
    if (this.tutorialLoading) {
      this.tutorialActionEl.textContent = '准备中…';
    } else {
      this.tutorialActionEl.textContent = this.tutorialCompleted ? '重温教程 ▸' : '开始教程 ▸';
    }
  }

  public setAudioStatus(
    state:
      | { kind: 'empty' }
      | { kind: 'loading'; name: string }
      | { kind: 'ready'; name: string; durationMs: number },
  ): void {
    if (state.kind === 'empty') {
      this.audioPickerEl.classList.remove('is-loaded');
      this.audioStatusEl.textContent = '未选择文件';
      this.audioStatusEl.title = '';
    } else if (state.kind === 'loading') {
      this.audioPickerEl.classList.remove('is-loaded');
      this.audioStatusEl.textContent = `解码中：${state.name}`;
      this.audioStatusEl.title = state.name;
    } else {
      const dur = formatDurationShort(state.durationMs);
      this.audioPickerEl.classList.add('is-loaded');
      this.audioStatusEl.textContent = `${state.name} · ${dur}`;
      this.audioStatusEl.title = `${state.name} (${dur})`;
    }
    this.refreshLocalDot();
  }

  public setLrcStatus(
    state:
      | { kind: 'empty' }
      | { kind: 'loading'; name: string }
      | { kind: 'mismatch'; name: string }
      | { kind: 'ready'; name: string; noteCount: number },
  ): void {
    if (state.kind === 'empty') {
      this.lrcPickerEl.classList.remove('is-loaded');
      this.lrcStatusEl.textContent = '未选择文件';
      this.lrcStatusEl.title = '';
    } else if (state.kind === 'loading') {
      this.lrcPickerEl.classList.remove('is-loaded');
      this.lrcStatusEl.textContent = `解析中：${state.name}`;
      this.lrcStatusEl.title = state.name;
    } else if (state.kind === 'mismatch') {
      this.lrcPickerEl.classList.remove('is-loaded');
      this.lrcStatusEl.textContent = state.name;
      this.lrcStatusEl.title = state.name;
    } else {
      this.lrcPickerEl.classList.add('is-loaded');
      this.lrcStatusEl.textContent = `${state.name} · ${state.noteCount} 音符`;
      this.lrcStatusEl.title = `${state.name} (${state.noteCount} 音符)`;
    }
    this.refreshLocalDot();
  }

  public setChartStatus(
    state:
      | { kind: 'empty' }
      | { kind: 'loading'; name: string }
      | { kind: 'ready'; name: string; noteCount?: number },
  ): void {
    if (state.kind === 'empty') {
      this.chartPickerEl.classList.remove('is-loaded');
      this.chartStatusEl.textContent = '未导入自定义谱面（可选）';
      this.chartStatusEl.title = '';
    } else if (state.kind === 'loading') {
      this.chartPickerEl.classList.remove('is-loaded');
      this.chartStatusEl.textContent = `读取中：${state.name}`;
      this.chartStatusEl.title = state.name;
    } else {
      this.chartPickerEl.classList.add('is-loaded');
      this.chartStatusEl.textContent =
        state.noteCount !== undefined ? `${state.name} · ${state.noteCount} 音符` : state.name;
      this.chartStatusEl.title = this.chartStatusEl.textContent;
    }
    this.refreshLocalDot();
  }

  private refreshLocalDot(): void {
    const hasAny =
      this.audioPickerEl.classList.contains('is-loaded') ||
      this.lrcPickerEl.classList.contains('is-loaded') ||
      this.chartPickerEl.classList.contains('is-loaded');
    this.localTabDotEl.hidden = !hasAny;
  }

  public setLocalReady(ready: boolean): void {
    this.localStartBtn.disabled = !ready;
  }

  public setError(message: string | null, tone: 'error' | 'warning' = 'error'): void {
    if (!message) {
      this.localErrorEl.hidden = true;
      this.localErrorEl.textContent = '';
      this.localErrorEl.classList.remove('is-warning');
      this.localErrorEl.setAttribute('role', 'alert');
    } else {
      const isWarning = tone === 'warning';
      this.localErrorEl.textContent = message;
      this.localErrorEl.classList.toggle('is-warning', isWarning);
      this.localErrorEl.setAttribute('role', isWarning ? 'status' : 'alert');
      this.localErrorEl.hidden = false;
    }
  }

  public setOffsetMs(offsetMs: number): void {
    const clamped = Math.max(-150, Math.min(150, Math.round(offsetMs / 5) * 5));
    this.offsetSlider.value = String(clamped);
    this.offsetBadge.textContent = formatOffset(clamped);
    this.offsetResetBtn.disabled = clamped === 0;
    this.settingsTabBadgeEl.textContent = clamped > 0 ? `+${clamped}ms` : `${clamped}ms`;
  }

  public setMusicVolume(volume: number): void {
    const pct = Math.max(0, Math.min(100, Math.round(volume * 100)));
    this.musicSlider.value = String(pct);
    this.musicValEl.textContent = `${pct}%`;
  }

  public setSfxVolume(volume: number): void {
    const pct = Math.max(0, Math.min(100, Math.round(volume * 100)));
    this.sfxSlider.value = String(pct);
    this.sfxValEl.textContent = `${pct}%`;
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`MenuView missing element: ${selector}`);
    }
    return node;
  }
}
