import '../editor.css';
import { CHART_EVENT_PRIORITY, getHoldPoints, validateChart } from '../chart';
import type {
  CharStructure,
  ChartData,
  ChartEvent,
  ChartNote,
  ChoiceBranch,
  FxTag,
  LayoutOrientation,
  NoteType,
  PingZePolarity,
  PlayerSlot,
  SemanticTag,
  SynthTrackId,
  ThemeId,
  ToneDirection,
  Vec2,
} from '../chart';
import type { ChartEditorHooks } from '../engine';

export type EditorTagId = NoteType | 'accent';
export type EditorOrientationMode = 'auto' | 'vertical' | 'horizontal';

export interface EditorTrackOption {
  readonly id: string;
  readonly label: string;
  readonly audioSource: 'demo' | 'local' | 'synth';
  readonly synthTrackId?: SynthTrackId;
  readonly bpm: number;
  readonly durationMs: number;
  readonly initialTheme: ThemeId;
}

export interface ChartEditorCallbacks {
  onSelectTrack: (
    track: EditorTrackOption,
  ) => Promise<{ durationMs: number; bpm?: number; title?: string; artist?: string } | void> | void;
  onPickLocalAudio: (
    file: File,
  ) => Promise<{ durationMs: number; name?: string } | void> | void;
  onPlay: (songTimeMs: number, playbackRate: number) => void;
  onPause: () => void;
  onSeek: (songTimeMs: number) => void;
  onPlaybackRateChange: (rate: number) => void;
  onTestPlay: (chart: ChartData) => void;
  onReturnMenu: () => void;
  onThemePreview?: (theme: ThemeId) => void;
  onRenderPreview?: (chart: ChartData, songTimeMs: number, selectedNoteId: string | null) => void;
  hooks?: ChartEditorHooks;
}

export const DEFAULT_EDITOR_TRACKS: readonly EditorTrackOption[] = [
  {
    id: 'moren',
    label: '《墨刃惊鸿》· 128 BPM',
    audioSource: 'demo',
    synthTrackId: 'moren',
    bpm: 128,
    durationMs: 46000,
    initialTheme: 'ink',
  },
  {
    id: 'chixia',
    label: '《赤霞戏梦》· 112 BPM',
    audioSource: 'synth',
    synthTrackId: 'chixia',
    bpm: 112,
    durationMs: 52500,
    initialTheme: 'ink',
  },
  {
    id: 'saibo',
    label: '《赛博残卷》· 142 BPM',
    audioSource: 'synth',
    synthTrackId: 'saibo',
    bpm: 142,
    durationMs: 41600,
    initialTheme: 'glitch',
  },
];

const HOLD_CONVERT_MS = 220;
const REWIND_STEP_MS = 2000;
const FALLBACK_GLYPHS = ['字', '里', '行', '间', '墨', '韵', '风', '声'];
const VERTICAL_COLS = [0.78, 0.64, 0.5, 0.36, 0.22];
const HORIZONTAL_ROWS = [0.36, 0.5, 0.64, 0.42, 0.58];
const PUNCTUATION_RE = /^[\s，。！？、；：,.!?;:'"“”‘’（）()【】[\]—…·\-~`《》<>|/\\]+$/;
const LRC_TAG_PREFIX_RE = /^\s*(\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+\s*/;

const NOTE_TAGS: readonly { id: EditorTagId; label: string }[] = [
  { id: 'tap', label: '落印' },
  { id: 'accent', label: '重音' },
  { id: 'hold', label: '行草' },
  { id: 'tone', label: '词眼' },
  { id: 'fuse', label: '合字' },
  { id: 'split', label: '拆字' },
  { id: 'charge', label: '顿笔' },
  { id: 'gliss', label: '滑调' },
  { id: 'pingze', label: '平仄' },
  { id: 'corrupt', label: '勘误' },
  { id: 'rest', label: '留白' },
  { id: 'choice', label: '分歧' },
];

const ALL_NOTE_TYPES: readonly { id: NoteType; label: string }[] = [
  { id: 'tap', label: 'tap · 落印' },
  { id: 'hold', label: 'hold · 行草' },
  { id: 'mash', label: 'mash · 连打' },
  { id: 'tone', label: 'tone · 四声词眼' },
  { id: 'fuse', label: 'fuse · 合字' },
  { id: 'split', label: 'split · 拆字' },
  { id: 'charge', label: 'charge · 顿笔' },
  { id: 'gliss', label: 'gliss · 戏腔滑调' },
  { id: 'pingze', label: 'pingze · 平仄' },
  { id: 'corrupt', label: 'corrupt · 勘误字' },
  { id: 'rest', label: 'rest · 留白' },
  { id: 'choice', label: 'choice · 择字分歧' },
];

const ALL_FX_TAGS: readonly FxTag[] = [
  'shake',
  'slash',
  'rain',
  'burst',
  'wind',
  'water',
  'mirror',
  'fall',
  'fire',
  'blade',
  'glitchBurst',
  'inkSplatter',
];

const ALL_SEMANTIC_TAGS: readonly SemanticTag[] = [
  'wind',
  'water',
  'mirror',
  'fall',
  'fire',
  'blade',
];

const TONE_ARROWS: Readonly<Record<ToneDirection, string>> = {
  1: '→',
  2: '↑',
  3: '←',
  4: '↓',
};

const ARROW_TO_TONE: Readonly<Record<string, ToneDirection>> = {
  ArrowRight: 1,
  ArrowUp: 2,
  ArrowLeft: 3,
  ArrowDown: 4,
};

interface LyricToken {
  char: string;
  lineIndex: number;
  charIndex: number;
  lineLength: number;
  lineText: string;
}

interface ActiveStampHold {
  code: string;
  noteId: string;
  startedAtMs: number;
  startedWallMs: number;
}

interface UndoEntry {
  noteId: string;
  usedQueue: boolean;
  createdLyricLineId?: string;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return value < min ? min : value > max ? max : value;
}

function roundCoord(value: number): number {
  return Math.round(clamp(value, 0.06, 0.94) * 1000) / 1000;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTimeLong(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const min = Math.floor(safe / 60000);
  const sec = Math.floor((safe % 60000) / 1000);
  const frac = safe % 1000;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(frac).padStart(3, '0')}`;
}

function formatTimeShort(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const min = Math.floor(safe / 60000);
  const sec = Math.floor((safe % 60000) / 1000);
  const cs = Math.floor((safe % 1000) / 10);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function cloneChart(chart: ChartData): ChartData {
  return {
    version: 1,
    meta: { ...chart.meta },
    notes: chart.notes.map((n) => ({
      ...n,
      ...(n.path ? { path: n.path.map((pt) => ({ ...pt })) } : {}),
      ...(n.fx ? { fx: [...n.fx] } : {}),
      ...(n.parts ? { parts: [...n.parts] } : {}),
      ...(n.toneSeq ? { toneSeq: [...n.toneSeq] } : {}),
      ...(n.branches ? { branches: n.branches.map((b) => ({ ...b })) } : {}),
      ...(n.bends ? { bends: n.bends.map((b) => ({ ...b })) } : {}),
    })),
    events: chart.events.map((e) => ({ ...e })),
  };
}

function tokenizeLyrics(raw: string): LyricToken[] {
  const tokens: LyricToken[] = [];
  const rawLines = raw.split(/\r?\n/);
  let lineIndex = 0;
  for (const rawLine of rawLines) {
    const stripped = rawLine.replace(LRC_TAG_PREFIX_RE, '').trim();
    if (!stripped) continue;
    const chars = Array.from(stripped).filter((ch) => !PUNCTUATION_RE.test(ch));
    if (chars.length === 0) continue;
    for (let i = 0; i < chars.length; i += 1) {
      tokens.push({
        char: chars[i]!,
        lineIndex,
        charIndex: i,
        lineLength: chars.length,
        lineText: stripped,
      });
    }
    lineIndex += 1;
  }
  return tokens;
}

function defaultChoiceBranches(text: string): ChoiceBranch[] {
  return [
    { id: 'branch-l', text: text || '守', side: 'L', label: '表 · 守', theme: 'ink' },
    { id: 'branch-r', text: '破', side: 'R', label: '里 · 破', theme: 'glitch' },
  ];
}

function buildAutoHoldPath(note: ChartNote, durationMs: number): Vec2[] {
  const scale = clamp(durationMs / 650, 0.75, 1.85);
  const headX = note.x;
  const headY = note.y;
  if (note.orientation === 'vertical') {
    const down = headY + 0.16 * scale <= 0.84;
    const endY = roundCoord(down ? Math.min(0.84, headY + 0.16 * scale) : Math.max(0.16, headY - 0.16 * scale));
    const sway = (headX > 0.5 ? -0.032 : 0.032) * Math.min(1.4, scale);
    return [
      { x: roundCoord(headX + sway), y: roundCoord((headY + endY) * 0.5) },
      { x: roundCoord(headX + sway * 0.4), y: endY },
    ];
  }
  const right = headX + 0.18 * scale <= 0.88;
  const endX = roundCoord(right ? Math.min(0.88, headX + 0.18 * scale) : Math.max(0.12, headX - 0.18 * scale));
  const sway = (headY > 0.5 ? -0.032 : 0.032) * Math.min(1.4, scale);
  return [
    { x: roundCoord((headX + endX) * 0.5), y: roundCoord(headY + sway) },
    { x: endX, y: roundCoord(headY + sway * 0.4) },
  ];
}

function summarizeEvent(ev: ChartEvent): string {
  switch (ev.type) {
    case 'theme':
      return ev.theme === 'ink' ? '水墨 (ink)' : '故障 (glitch)';
    case 'section':
      return ev.label || '(空段落)';
    case 'camera':
      return `zoom ${ev.zoom ?? 1} · ${ev.rotationDeg ?? 0}°`;
    case 'duel':
      return `${ev.label || '争词'} (${ev.durationMs}ms)`;
    case 'fx':
      return ev.fx;
    case 'lyric':
      return ev.text.slice(0, 10);
    case 'branchEnd':
      return '分歧合流';
  }
}

function createInitialChart(track: EditorTrackOption): ChartData {
  return {
    version: 1,
    meta: {
      id: `custom-${Date.now().toString(36)}`,
      title: '未命名残卷',
      artist: '吟诵录谱',
      bpm: track.bpm,
      durationMs: track.durationMs,
      approachMs: 1100,
      initialTheme: track.initialTheme,
      difficulty: '自制 · Custom',
      audioSource: track.audioSource,
      ...(track.synthTrackId ? { synthTrackId: track.synthTrackId } : {}),
    },
    notes: [],
    events: [],
  };
}

/**
 * 「吟诵录谱」 minimal tap-to-chart visual editor decoupled from AudioManager & StageRenderer.
 */
export class ChartEditorView implements ChartEditorHooks {
  public readonly el: HTMLElement;

  private readonly callbacks: ChartEditorCallbacks;
  private tracks: EditorTrackOption[] = [...DEFAULT_EDITOR_TRACKS];
  private activeTrackId = DEFAULT_EDITOR_TRACKS[0]!.id;
  private chart: ChartData = createInitialChart(DEFAULT_EDITOR_TRACKS[0]!);

  private visible = false;
  private playing = false;
  private armed = true;
  private playbackRate = 1;
  private songTimeMs = 0;
  private orientationMode: EditorOrientationMode = 'auto';
  private activeTag: EditorTagId = 'tap';
  private selectedNoteId: string | null = null;
  private noteSeq = 1;
  private fallbackIndex = 0;

  private lyricTokens: LyricToken[] = [];
  private cursorIndex = 0;
  private readonly undoStack: UndoEntry[] = [];
  private activeHold: ActiveStampHold | null = null;
  private draggingNote = false;
  private statusTimer: ReturnType<typeof setTimeout> | null = null;
  private lastScrubberQuant = -1;
  private lastTimeText = '';

  // DOM refs
  private readonly trackSelect: HTMLSelectElement;
  private readonly audioFileInput: HTMLInputElement;
  private readonly audioPillEl: HTMLElement;
  private readonly titleInput: HTMLInputElement;
  private readonly artistInput: HTMLInputElement;
  private readonly bpmInput: HTMLInputElement;
  private readonly themeSelect: HTMLSelectElement;
  private readonly importFileInput: HTMLInputElement;
  private readonly statusEl: HTMLElement;
  private readonly statusTextEl: HTMLElement;

  private readonly queueCountEl: HTMLElement;
  private readonly peekPrevEl: HTMLElement;
  private readonly nextCharEl: HTMLElement;
  private readonly peekNextEl: HTMLElement;
  private readonly lyricsTextarea: HTMLTextAreaElement;
  private readonly queueEl: HTMLElement;

  private readonly previewCanvas: HTMLCanvasElement;
  private readonly previewCtx: CanvasRenderingContext2D | null;
  private readonly stageBadgeEl: HTMLElement;
  private readonly tagBarEl: HTMLElement;
  private readonly armBtn: HTMLButtonElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly timecodeEl: HTMLElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly orientBtn: HTMLButtonElement;
  private readonly markerCanvas: HTMLCanvasElement;
  private readonly markerCtx: CanvasRenderingContext2D | null;
  private readonly scrubber: HTMLInputElement;

  private readonly tabNotesBtn: HTMLButtonElement;
  private readonly tabEventsBtn: HTMLButtonElement;
  private readonly notesPane: HTMLElement;
  private readonly eventsPane: HTMLElement;
  private readonly noteListEl: HTMLElement;
  private readonly inspectorEl: HTMLElement;
  private readonly eventListEl: HTMLElement;
  private readonly evThemeSelect: HTMLSelectElement;
  private readonly evSectionInput: HTMLInputElement;
  private readonly evFxSelect: HTMLSelectElement;
  private readonly evZoomInput: HTMLInputElement;

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.visible) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableElement(event.target)) return;

    const { code, repeat } = event;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Backspace'
    ) {
      event.preventDefault();
    }

    if (repeat) return;

    if (code === 'Backspace') {
      this.undoLastStamp();
      return;
    }

    if (code === 'KeyP' || (code === 'Space' && !this.armed)) {
      this.togglePlay();
      return;
    }

    if (!this.armed) return;
    if (!this.playing) return;

    if (code === 'KeyT') {
      const currentTheme = this.getThemeAt(this.songTimeMs);
      const nextTheme: ThemeId = currentTheme === 'ink' ? 'glitch' : 'ink';
      this.addEvent({
        timeMs: Math.round(this.songTimeMs),
        type: 'theme',
        theme: nextTheme,
        transitionMs: 420,
      });
      this.showStatus(`已在 ${formatTimeShort(this.songTimeMs)} 插入主题切换 → ${nextTheme}`, 'ok');
      return;
    }

    if (code === 'KeyF' || code === 'KeyJ') {
      const note = this.stampNote(this.activeTag, undefined, code === 'KeyF' ? 'F' : 'J');
      if (this.activeTag === 'tap' || this.activeTag === 'accent') {
        this.activeHold = {
          code,
          noteId: note.id,
          startedAtMs: note.timeMs,
          startedWallMs: performance.now(),
        };
      }
      return;
    }

    if (code === 'Space') {
      const tag: EditorTagId = this.activeTag === 'corrupt' ? 'corrupt' : 'accent';
      this.stampNote(tag, undefined, 'SPACE');
      return;
    }

    const arrowTone = ARROW_TO_TONE[code];
    if (arrowTone !== undefined) {
      const tag: EditorTagId = this.activeTag === 'gliss' ? 'gliss' : 'tone';
      this.stampNote(tag, arrowTone);
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!this.visible || !this.activeHold) return;
    if (event.code !== this.activeHold.code) return;

    const held = this.activeHold;
    this.activeHold = null;

    const wallDelta = performance.now() - held.startedWallMs;
    const songDelta = this.songTimeMs - held.startedAtMs;
    const heldMs = Math.max(songDelta, wallDelta * this.playbackRate);
    if (wallDelta > HOLD_CONVERT_MS) {
      const note = this.chart.notes.find((n) => n.id === held.noteId);
      if (note && note.type === 'tap') {
        const dur = Math.max(HOLD_CONVERT_MS, Math.round(heldMs));
        note.type = 'hold';
        note.durationMs = dur;
        note.path = buildAutoHoldPath(note, dur);
        this.onNoteUpsert(note);
        this.emitChartChange();
        this.renderNoteList();
        if (this.selectedNoteId === note.id) {
          this.renderInspector();
        }
        this.drawPreview();
        this.drawMarkers();
      }
    }
  };

  private readonly handleBlur = (): void => {
    this.activeHold = null;
    this.draggingNote = false;
  };

  private readonly handleResize = (): void => {
    if (!this.visible) return;
    this.drawPreview();
    this.drawMarkers();
  };

  constructor(callbacks: ChartEditorCallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('section');
    this.el.className = 'screen editor-screen';
    this.el.setAttribute('aria-label', '吟诵录谱编辑器');
    this.el.hidden = true;

    const tagButtonsHtml = NOTE_TAGS.map(
      (t) =>
        `<button type="button" class="ed-tag${t.id === this.activeTag ? ' is-active' : ''}" data-tag="${t.id}">${t.label}</button>`,
    ).join('');

    const fxOptionsHtml = ALL_FX_TAGS.map((fx) => `<option value="${fx}">${fx}</option>`).join('');

    this.el.innerHTML = `
      <header class="ed-topbar">
        <div class="ed-brand">
          <span class="ed-brand-title">吟诵录谱</span>
          <span class="ed-brand-kicker">CHART STUDIO</span>
        </div>

        <div class="ed-meta-row">
          <select class="ed-select" data-role="track-select" aria-label="音源曲目"></select>
          <button type="button" class="ed-btn" data-role="pick-audio">本地音频</button>
          <input type="file" accept="audio/*" hidden data-role="audio-file" />
          <span class="ed-audio-pill" data-role="audio-pill" hidden></span>

          <label class="ed-field-inline">
            <span>曲名</span>
            <input type="text" class="ed-input ed-input--md" data-role="meta-title" maxlength="40" />
          </label>
          <label class="ed-field-inline">
            <span>作者</span>
            <input type="text" class="ed-input ed-input--md" data-role="meta-artist" maxlength="32" />
          </label>
          <label class="ed-field-inline">
            <span>BPM</span>
            <input type="number" class="ed-input ed-input--sm" data-role="meta-bpm" min="40" max="300" step="1" />
          </label>
          <label class="ed-field-inline">
            <span>主题</span>
            <select class="ed-select" data-role="meta-theme">
              <option value="ink">水墨</option>
              <option value="glitch">故障</option>
            </select>
          </label>
        </div>

        <div class="ed-actions">
          <button type="button" class="ed-btn" data-role="import-json">导入 JSON</button>
          <input type="file" accept=".json,.inkchart.json,application/json" hidden data-role="import-file" />
          <button type="button" class="ed-btn" data-role="export-json">导出 .inkchart.json</button>
          <button type="button" class="ed-btn ed-btn--primary" data-role="test-play">立即试玩</button>
          <button type="button" class="ed-btn ed-btn--ghost" data-role="return-menu">返回主页</button>
        </div>
      </header>

      <div class="ed-status" data-role="status" data-kind="ok" hidden>
        <span data-role="status-text"></span>
        <button type="button" class="ed-btn ed-btn--xs ed-btn--ghost" data-role="status-close">×</button>
      </div>

      <div class="ed-body">
        <aside class="ed-panel ed-lyrics-panel">
          <div class="ed-panel-head">
            <span>歌词队列</span>
            <span class="ed-panel-sub" data-role="queue-count">0 / 0</span>
            <button type="button" class="ed-btn ed-btn--xs" data-role="reset-cursor">回首</button>
          </div>

          <div class="ed-spotlight">
            <button type="button" class="ed-btn ed-btn--xs ed-btn--ghost" data-role="cursor-prev" aria-label="上一字">‹</button>
            <span class="ed-spotlight-peek" data-role="peek-prev"></span>
            <div class="ed-spotlight-main">
              <span class="ed-spotlight-char" data-role="next-char">字</span>
              <span class="ed-spotlight-label">NEXT · 下一落印</span>
            </div>
            <span class="ed-spotlight-peek" data-role="peek-next"></span>
            <button type="button" class="ed-btn ed-btn--xs ed-btn--ghost" data-role="cursor-next" aria-label="下一字">›</button>
          </div>

          <div class="ed-lyrics-wrap">
            <textarea
              class="ed-textarea"
              data-role="lyrics-input"
              placeholder="每行粘贴一句歌词（支持纯文本或 LRC，自动忽略时间戳与标点）…"
            ></textarea>
          </div>

          <div class="ed-queue" data-role="lyrics-queue"></div>
        </aside>

        <main class="ed-panel ed-center-panel">
          <div class="ed-stage-wrap">
            <canvas class="ed-preview-canvas" data-role="preview-canvas"></canvas>
            <div class="ed-stage-badge" data-role="stage-badge">待机</div>
            <div class="ed-stage-hint">
              F/J 落印（长按转行草）· Space 重音/勘误 · 方向键 声调 · T 切主题 · Backspace 撤销 · 拖动微调字位
            </div>
          </div>

          <div class="ed-tag-bar" data-role="tag-bar">
            <span class="ed-tag-label">下一音符:</span>
            ${tagButtonsHtml}
          </div>

          <div class="ed-transport">
            <div class="ed-transport-row">
              <button type="button" class="ed-btn ed-btn--armed" data-role="arm-btn">● 录谱武装</button>
              <button type="button" class="ed-btn ed-btn--primary" data-role="play-btn">▶ 播放</button>
              <button type="button" class="ed-btn" data-role="rewind-btn">↺ -2s</button>
              <span class="ed-timecode" data-role="timecode">00:00.000 / 00:46.000</span>
              <button type="button" class="ed-btn" data-role="speed-btn">1× 速</button>
              <button type="button" class="ed-btn" data-role="orient-btn">自动交替纵/横</button>
            </div>
            <div class="ed-scrubber-wrap">
              <canvas class="ed-marker-canvas" data-role="marker-canvas"></canvas>
              <input type="range" class="ed-scrubber" data-role="scrubber" min="0" max="46000" step="10" value="0" aria-label="播放进度" />
            </div>
          </div>
        </main>

        <aside class="ed-panel ed-right-panel">
          <div class="ed-tabs">
            <button type="button" class="ed-tab is-active" data-role="tab-notes">音符 (0)</button>
            <button type="button" class="ed-tab" data-role="tab-events">事件 (0)</button>
          </div>

          <div class="ed-tab-pane" data-role="pane-notes">
            <div class="ed-list" data-role="note-list"></div>
            <div class="ed-inspector" data-role="inspector"></div>
          </div>

          <div class="ed-tab-pane" data-role="pane-events" hidden>
            <div class="ed-event-builder">
              <div class="ed-form-grid">
                <label class="ed-form-field">
                  <span>主题值</span>
                  <select class="ed-select" data-role="ev-theme">
                    <option value="ink">ink · 水墨</option>
                    <option value="glitch">glitch · 故障</option>
                  </select>
                </label>
                <label class="ed-form-field">
                  <span>段落 / 斗诗名</span>
                  <input type="text" class="ed-input" data-role="ev-section" placeholder="副歌 · 破阵" />
                </label>
                <label class="ed-form-field">
                  <span>特效 FX</span>
                  <select class="ed-select" data-role="ev-fx">${fxOptionsHtml}</select>
                </label>
                <label class="ed-form-field">
                  <span>镜头缩放</span>
                  <input type="number" class="ed-input" data-role="ev-zoom" value="1.08" min="0.5" max="2.5" step="0.02" />
                </label>
              </div>
              <div class="ed-event-add-row">
                <button type="button" class="ed-btn ed-btn--xs" data-add-ev="theme">+ 主题</button>
                <button type="button" class="ed-btn ed-btn--xs" data-add-ev="section">+ 段落</button>
                <button type="button" class="ed-btn ed-btn--xs" data-add-ev="camera">+ 镜头</button>
                <button type="button" class="ed-btn ed-btn--xs" data-add-ev="duel">+ 斗诗</button>
                <button type="button" class="ed-btn ed-btn--xs" data-add-ev="fx">+ 特效</button>
                <button type="button" class="ed-btn ed-btn--xs" data-add-ev="branchEnd">+ 合流</button>
              </div>
            </div>
            <div class="ed-list" data-role="event-list"></div>
          </div>
        </aside>
      </div>
    `;

    this.trackSelect = this.query<HTMLSelectElement>('[data-role="track-select"]');
    this.audioFileInput = this.query<HTMLInputElement>('[data-role="audio-file"]');
    this.audioPillEl = this.query<HTMLElement>('[data-role="audio-pill"]');
    this.titleInput = this.query<HTMLInputElement>('[data-role="meta-title"]');
    this.artistInput = this.query<HTMLInputElement>('[data-role="meta-artist"]');
    this.bpmInput = this.query<HTMLInputElement>('[data-role="meta-bpm"]');
    this.themeSelect = this.query<HTMLSelectElement>('[data-role="meta-theme"]');
    this.importFileInput = this.query<HTMLInputElement>('[data-role="import-file"]');
    this.statusEl = this.query<HTMLElement>('[data-role="status"]');
    this.statusTextEl = this.query<HTMLElement>('[data-role="status-text"]');

    this.queueCountEl = this.query<HTMLElement>('[data-role="queue-count"]');
    this.peekPrevEl = this.query<HTMLElement>('[data-role="peek-prev"]');
    this.nextCharEl = this.query<HTMLElement>('[data-role="next-char"]');
    this.peekNextEl = this.query<HTMLElement>('[data-role="peek-next"]');
    this.lyricsTextarea = this.query<HTMLTextAreaElement>('[data-role="lyrics-input"]');
    this.queueEl = this.query<HTMLElement>('[data-role="lyrics-queue"]');

    this.previewCanvas = this.query<HTMLCanvasElement>('[data-role="preview-canvas"]');
    this.previewCtx = this.previewCanvas.getContext('2d');
    this.stageBadgeEl = this.query<HTMLElement>('[data-role="stage-badge"]');
    this.tagBarEl = this.query<HTMLElement>('[data-role="tag-bar"]');
    this.armBtn = this.query<HTMLButtonElement>('[data-role="arm-btn"]');
    this.playBtn = this.query<HTMLButtonElement>('[data-role="play-btn"]');
    this.timecodeEl = this.query<HTMLElement>('[data-role="timecode"]');
    this.speedBtn = this.query<HTMLButtonElement>('[data-role="speed-btn"]');
    this.orientBtn = this.query<HTMLButtonElement>('[data-role="orient-btn"]');
    this.markerCanvas = this.query<HTMLCanvasElement>('[data-role="marker-canvas"]');
    this.markerCtx = this.markerCanvas.getContext('2d');
    this.scrubber = this.query<HTMLInputElement>('[data-role="scrubber"]');

    this.tabNotesBtn = this.query<HTMLButtonElement>('[data-role="tab-notes"]');
    this.tabEventsBtn = this.query<HTMLButtonElement>('[data-role="tab-events"]');
    this.notesPane = this.query<HTMLElement>('[data-role="pane-notes"]');
    this.eventsPane = this.query<HTMLElement>('[data-role="pane-events"]');
    this.noteListEl = this.query<HTMLElement>('[data-role="note-list"]');
    this.inspectorEl = this.query<HTMLElement>('[data-role="inspector"]');
    this.eventListEl = this.query<HTMLElement>('[data-role="event-list"]');
    this.evThemeSelect = this.query<HTMLSelectElement>('[data-role="ev-theme"]');
    this.evSectionInput = this.query<HTMLInputElement>('[data-role="ev-section"]');
    this.evFxSelect = this.query<HTMLSelectElement>('[data-role="ev-fx"]');
    this.evZoomInput = this.query<HTMLInputElement>('[data-role="ev-zoom"]');

    this.bindEvents();
    this.renderTrackOptions();
    this.syncMetaInputs();
    this.renderLyricsQueue();
    this.renderNoteList();
    this.renderInspector();
    this.renderEventList();
    this.updateTransportUi();
  }

  // ---------- ChartEditorHooks ----------
  public onChartChange(chart: ChartData): void {
    this.callbacks.hooks?.onChartChange?.(chart);
  }

  public onSeek(songTimeMs: number): void {
    this.callbacks.hooks?.onSeek?.(songTimeMs);
  }

  public onNoteSelect(noteId: string | null): void {
    this.callbacks.hooks?.onNoteSelect?.(noteId);
  }

  public onNoteUpsert(note: ChartNote): void {
    this.callbacks.hooks?.onNoteUpsert?.(note);
  }

  public onNoteDelete(noteId: string): void {
    this.callbacks.hooks?.onNoteDelete?.(noteId);
  }

  public onEventUpsert(event: ChartEvent): void {
    this.callbacks.hooks?.onEventUpsert?.(event);
  }

  public onPreviewEvents(events: readonly import('../engine').EngineEvent[]): void {
    this.callbacks.hooks?.onPreviewEvents?.(events);
  }

  // ---------- Public API ----------
  public setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.el.hidden = !visible;
    this.activeHold = null;
    this.draggingNote = false;

    if (typeof window !== 'undefined') {
      if (visible) {
        window.addEventListener('keydown', this.handleKeyDown);
        window.addEventListener('keyup', this.handleKeyUp);
        window.addEventListener('blur', this.handleBlur);
        window.addEventListener('resize', this.handleResize);
        this.callbacks.onThemePreview?.(this.getThemeAt(this.songTimeMs));
        this.drawPreview();
        this.drawMarkers();
      } else {
        window.removeEventListener('keydown', this.handleKeyDown);
        window.removeEventListener('keyup', this.handleKeyUp);
        window.removeEventListener('blur', this.handleBlur);
        window.removeEventListener('resize', this.handleResize);
      }
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setTracks(tracks: readonly EditorTrackOption[], activeTrackId?: string): void {
    if (tracks.length === 0) return;
    this.tracks = [...tracks];
    if (activeTrackId && this.tracks.some((t) => t.id === activeTrackId)) {
      this.activeTrackId = activeTrackId;
    } else if (!this.tracks.some((t) => t.id === this.activeTrackId)) {
      this.activeTrackId = this.tracks[0]!.id;
    }
    this.renderTrackOptions();
  }

  public loadChart(chart: ChartData, options?: { trackId?: string; audioLabel?: string }): void {
    this.chart = cloneChart(chart);
    this.sortChart();
    this.selectedNoteId = this.chart.notes[0]?.id ?? null;
    this.undoStack.length = 0;
    this.activeHold = null;
    this.songTimeMs = 0;
    this.noteSeq = Math.max(this.noteSeq, this.chart.notes.length + 1);

    if (options?.trackId && this.tracks.some((t) => t.id === options.trackId)) {
      this.activeTrackId = options.trackId;
      this.trackSelect.value = options.trackId;
    }
    if (options?.audioLabel !== undefined) {
      this.setAudioPill(chart.meta.audioSource === 'local' ? options.audioLabel : null);
    }

    if (this.lyricsTextarea.value.trim().length === 0) {
      const lyricLines = this.chart.events
        .filter((e): e is Extract<ChartEvent, { type: 'lyric' }> => e.type === 'lyric')
        .map((e) => e.text.trim())
        .filter(Boolean);
      if (lyricLines.length > 0) {
        this.lyricsTextarea.value = lyricLines.join('\n');
      }
    }

    this.syncMetaInputs();
    this.lyricTokens = tokenizeLyrics(this.lyricsTextarea.value);
    this.cursorIndex = clamp(this.chart.notes.length, 0, this.lyricTokens.length);
    this.renderLyricsQueue();
    this.renderNoteList();
    this.renderInspector();
    this.renderEventList();
    this.updateTransportUi();
    this.drawMarkers();
    this.drawPreview();
    this.callbacks.onThemePreview?.(this.chart.meta.initialTheme);
  }

  public setDurationMs(durationMs: number, audioLabel?: string): void {
    if (Number.isFinite(durationMs) && durationMs > 0) {
      this.chart.meta.durationMs = Math.round(durationMs);
      this.scrubber.max = String(this.chart.meta.durationMs);
      if (this.songTimeMs > this.chart.meta.durationMs) {
        this.songTimeMs = this.chart.meta.durationMs;
      }
      this.updateTransportUi(true);
      this.drawMarkers();
    }
    if (audioLabel !== undefined) {
      const selectedLabel = this.tracks.find((t) => t.id === this.activeTrackId)?.label;
      this.setAudioPill(audioLabel === selectedLabel ? null : audioLabel);
    }
  }

  public setError(message: string | null): void {
    if (message === null || message.trim().length === 0) {
      if (this.statusEl.dataset.kind === 'error') {
        this.statusEl.hidden = true;
      }
      return;
    }
    this.showStatus(message, 'error');
  }

  public setPlaybackState(playing: boolean, songTimeMs: number): void {
    const playChanged = this.playing !== playing;
    this.playing = playing;
    if (Number.isFinite(songTimeMs)) {
      this.songTimeMs = clamp(songTimeMs, 0, this.chart.meta.durationMs);
    }
    if (playChanged) {
      if (!playing) this.activeHold = null;
      this.updateTransportUi(true);
    } else {
      this.updateTransportUi(false);
    }
    if (this.visible) {
      this.drawPreview();
      if (this.callbacks.onRenderPreview) {
        this.callbacks.onRenderPreview(this.chart, this.songTimeMs, this.selectedNoteId);
      }
    }
  }

  public getChart(): ChartData {
    this.sortChart();
    return cloneChart(this.chart);
  }

  public validate(): { ok: true; chart: ChartData } | { ok: false; error: string } {
    try {
      const validated = validateChart(this.getChart());
      return { ok: true, chart: validated };
    } catch (err) {
      const message = err instanceof Error ? err.message : '谱面校验失败。';
      this.showStatus(message, 'error');
      return { ok: false, error: message };
    }
  }

  public dispose(): void {
    this.setVisible(false);
    if (this.statusTimer !== null) {
      clearTimeout(this.statusTimer);
      this.statusTimer = null;
    }
  }

  // ---------- Event Binding ----------
  private bindEvents(): void {
    this.trackSelect.addEventListener('change', () => {
      const track = this.tracks.find((t) => t.id === this.trackSelect.value);
      if (!track) return;
      this.activeTrackId = track.id;
      this.chart.meta.audioSource = track.audioSource;
      this.chart.meta.synthTrackId = track.synthTrackId;
      this.chart.meta.bpm = track.bpm;
      this.chart.meta.durationMs = track.durationMs;
      this.chart.meta.initialTheme = track.initialTheme;
      this.syncMetaInputs();
      this.setAudioPill('加载音源中…');
      Promise.resolve(this.callbacks.onSelectTrack(track))
        .then((res) => {
          if (res) {
            if (res.durationMs > 0) this.chart.meta.durationMs = Math.round(res.durationMs);
            if (res.bpm && res.bpm > 0) this.chart.meta.bpm = Math.round(res.bpm);
            if (res.title && this.chart.meta.title === '未命名残卷') this.chart.meta.title = res.title;
            if (res.artist) this.chart.meta.artist = res.artist;
          }
          this.setAudioPill(null);
          this.syncMetaInputs();
          this.updateTransportUi(true);
          this.drawMarkers();
          this.drawPreview();
          this.emitChartChange();
        })
        .catch((err: unknown) => {
          this.setAudioPill(null);
          this.showStatus(err instanceof Error ? err.message : '加载曲目失败。', 'error');
        });
    });

    this.query('[data-role="pick-audio"]').addEventListener('click', () => {
      this.audioFileInput.click();
    });

    this.audioFileInput.addEventListener('change', () => {
      const file = this.audioFileInput.files?.[0];
      this.audioFileInput.value = '';
      if (!file) return;
      this.setAudioPill(`解码 ${file.name}…`);
      Promise.resolve(this.callbacks.onPickLocalAudio(file))
        .then((res) => {
          this.chart.meta.audioSource = 'local';
          delete this.chart.meta.synthTrackId;
          if (res?.durationMs && res.durationMs > 0) {
            this.chart.meta.durationMs = Math.round(res.durationMs);
          }
          this.setAudioPill(res?.name ?? file.name);
          if (this.chart.meta.title === '未命名残卷') {
            this.chart.meta.title = file.name.replace(/\.[^.]+$/, '');
          }
          this.syncMetaInputs();
          this.updateTransportUi(true);
          this.drawMarkers();
          this.emitChartChange();
          this.showStatus(`已载入本地音频：${file.name}`, 'ok');
        })
        .catch((err: unknown) => {
          this.setAudioPill(null);
          this.showStatus(err instanceof Error ? err.message : '解码本地音频失败。', 'error');
        });
    });

    this.titleInput.addEventListener('input', () => {
      this.chart.meta.title = this.titleInput.value.trim() || '未命名残卷';
      this.emitChartChange();
    });

    this.artistInput.addEventListener('input', () => {
      const val = this.artistInput.value.trim();
      if (val) this.chart.meta.artist = val;
      else delete this.chart.meta.artist;
      this.emitChartChange();
    });

    this.bpmInput.addEventListener('change', () => {
      const parsed = Number(this.bpmInput.value);
      if (Number.isFinite(parsed) && parsed > 0) {
        this.chart.meta.bpm = clamp(Math.round(parsed), 40, 300);
        this.bpmInput.value = String(this.chart.meta.bpm);
        this.emitChartChange();
      }
    });

    this.themeSelect.addEventListener('change', () => {
      const theme: ThemeId = this.themeSelect.value === 'glitch' ? 'glitch' : 'ink';
      this.chart.meta.initialTheme = theme;
      this.callbacks.onThemePreview?.(this.getThemeAt(this.songTimeMs));
      this.drawPreview();
      this.emitChartChange();
    });

    this.query('[data-role="import-json"]').addEventListener('click', () => {
      this.importFileInput.click();
    });

    this.importFileInput.addEventListener('change', () => {
      const file = this.importFileInput.files?.[0];
      this.importFileInput.value = '';
      if (!file) return;
      void file
        .text()
        .then((text) => {
          const parsed: unknown = JSON.parse(text);
          const validated = validateChart(parsed);
          this.lyricsTextarea.value = '';
          this.loadChart(validated, { trackId: validated.meta.synthTrackId });
          this.emitChartChange();
          this.showStatus(`已导入谱面《${validated.meta.title}》（${validated.notes.length} 音符）`, 'ok');
        })
        .catch((err: unknown) => {
          this.showStatus(err instanceof Error ? err.message : '导入 JSON 谱面失败。', 'error');
        });
    });

    this.query('[data-role="export-json"]').addEventListener('click', () => {
      const result = this.validate();
      if (!result.ok) return;
      const safeName = result.chart.meta.title.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'chart';
      const filename = `${safeName}.inkchart.json`;
      const blob = new Blob([JSON.stringify(result.chart, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.showStatus(`已导出 ${filename}（${result.chart.notes.length} 音符）`, 'ok');
    });

    this.query('[data-role="test-play"]').addEventListener('click', () => {
      const result = this.validate();
      if (!result.ok) return;
      if (result.chart.notes.length === 0) {
        this.showStatus('请先录制或添加至少 1 个音符再试玩。', 'warn');
        return;
      }
      this.callbacks.onPause();
      this.callbacks.onTestPlay(result.chart);
    });

    this.query('[data-role="return-menu"]').addEventListener('click', () => {
      this.callbacks.onPause();
      this.callbacks.onReturnMenu();
    });

    this.query('[data-role="status-close"]').addEventListener('click', () => {
      this.statusEl.hidden = true;
    });

    // Lyrics queue controls
    this.lyricsTextarea.addEventListener('input', () => {
      this.lyricTokens = tokenizeLyrics(this.lyricsTextarea.value);
      this.cursorIndex = clamp(this.cursorIndex, 0, this.lyricTokens.length);
      this.renderLyricsQueue();
    });

    this.query('[data-role="reset-cursor"]').addEventListener('click', () => {
      this.cursorIndex = 0;
      this.renderLyricsQueue();
    });

    this.query('[data-role="cursor-prev"]').addEventListener('click', () => {
      this.cursorIndex = Math.max(0, this.cursorIndex - 1);
      this.renderLyricsQueue();
    });

    this.query('[data-role="cursor-next"]').addEventListener('click', () => {
      this.cursorIndex = Math.min(this.lyricTokens.length, this.cursorIndex + 1);
      this.renderLyricsQueue();
    });

    this.queueEl.addEventListener('click', (event) => {
      const chip = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-qidx]') : null;
      if (!chip) return;
      const idx = Number(chip.dataset.qidx);
      if (Number.isInteger(idx) && idx >= 0 && idx <= this.lyricTokens.length) {
        this.cursorIndex = idx;
        this.renderLyricsQueue();
      }
    });

    // Tag bar
    this.tagBarEl.addEventListener('click', (event) => {
      const btn = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>('[data-tag]') : null;
      if (!btn) return;
      this.activeTag = btn.dataset.tag as EditorTagId;
      for (const node of this.tagBarEl.querySelectorAll<HTMLButtonElement>('[data-tag]')) {
        node.classList.toggle('is-active', node === btn);
      }
      btn.blur();
    });

    // Transport
    this.armBtn.addEventListener('click', () => {
      this.armed = !this.armed;
      this.armBtn.blur();
      this.updateTransportUi(true);
    });

    this.playBtn.addEventListener('click', () => {
      this.playBtn.blur();
      this.togglePlay();
    });

    this.query<HTMLButtonElement>('[data-role="rewind-btn"]').addEventListener('click', (ev) => {
      (ev.currentTarget as HTMLButtonElement).blur();
      this.seekTo(Math.max(0, this.songTimeMs - REWIND_STEP_MS));
    });

    this.speedBtn.addEventListener('click', () => {
      this.playbackRate = this.playbackRate === 1 ? 0.75 : 1;
      this.speedBtn.blur();
      this.callbacks.onPlaybackRateChange(this.playbackRate);
      this.updateTransportUi(true);
    });

    this.orientBtn.addEventListener('click', () => {
      this.orientationMode =
        this.orientationMode === 'auto'
          ? 'vertical'
          : this.orientationMode === 'vertical'
            ? 'horizontal'
            : 'auto';
      this.orientBtn.blur();
      this.updateTransportUi(true);
    });

    this.scrubber.addEventListener('input', () => {
      const target = Number(this.scrubber.value);
      if (Number.isFinite(target)) {
        this.seekTo(target);
      }
    });

    // Right panel tabs
    this.tabNotesBtn.addEventListener('click', () => this.setActiveTab('notes'));
    this.tabEventsBtn.addEventListener('click', () => this.setActiveTab('events'));

    // Event quick-add buttons
    this.eventsPane.addEventListener('click', (event) => {
      const addBtn = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>('[data-add-ev]') : null;
      if (addBtn) {
        this.handleAddEventClick(addBtn.dataset.addEv ?? '');
        return;
      }
      const delBtn = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>('[data-del-ev]') : null;
      if (delBtn) {
        const idx = Number(delBtn.dataset.delEv);
        if (Number.isInteger(idx) && idx >= 0 && idx < this.chart.events.length) {
          this.chart.events.splice(idx, 1);
          this.renderEventList();
          this.drawMarkers();
          this.drawPreview();
          this.emitChartChange();
        }
        return;
      }
      const row = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-ev-idx]') : null;
      if (row) {
        const idx = Number(row.dataset.evIdx);
        const ev = this.chart.events[idx];
        if (ev) this.seekTo(ev.timeMs);
      }
    });

    // Note list clicks
    this.noteListEl.addEventListener('click', (event) => {
      const row = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[data-note-id]') : null;
      if (!row) return;
      const id = row.dataset.noteId;
      if (!id) return;
      const note = this.chart.notes.find((n) => n.id === id);
      if (!note) return;
      this.selectNote(id);
      this.seekTo(note.timeMs);
    });

    // Canvas drag to reposition selected note (or pick nearest visible note)
    this.previewCanvas.addEventListener('pointerdown', (event) => {
      const rect = this.previewCanvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (event.clientX - rect.left) / rect.width;
      const ny = (event.clientY - rect.top) / rect.height;

      const hit = this.findVisibleNoteNear(nx, ny);
      if (hit) {
        this.selectNote(hit.id);
        this.draggingNote = true;
        this.previewCanvas.setPointerCapture(event.pointerId);
      } else if (this.selectedNoteId) {
        const selected = this.chart.notes.find((n) => n.id === this.selectedNoteId);
        if (selected) {
          this.moveNoteWithPath(selected, nx, ny);
          this.draggingNote = true;
          this.previewCanvas.setPointerCapture(event.pointerId);
        }
      }
    });

    this.previewCanvas.addEventListener('pointermove', (event) => {
      if (!this.draggingNote || !this.selectedNoteId) return;
      const rect = this.previewCanvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const selected = this.chart.notes.find((n) => n.id === this.selectedNoteId);
      if (!selected) return;
      this.moveNoteWithPath(
        selected,
        (event.clientX - rect.left) / rect.width,
        (event.clientY - rect.top) / rect.height,
      );
    });

    const endDrag = (): void => {
      if (!this.draggingNote) return;
      this.draggingNote = false;
      const selected = this.chart.notes.find((n) => n.id === this.selectedNoteId);
      if (selected) {
        this.onNoteUpsert(selected);
        this.renderInspector();
        this.renderNoteList();
        this.emitChartChange();
      }
    };
    this.previewCanvas.addEventListener('pointerup', endDrag);
    this.previewCanvas.addEventListener('pointercancel', endDrag);
  }

  // ---------- Chart Mutation ----------
  private stampNote(
    tag: EditorTagId,
    explicitTone?: ToneDirection,
    keyHint?: 'F' | 'J' | 'SPACE',
  ): ChartNote {
    const token = this.lyricTokens[this.cursorIndex];
    const usedQueue = token !== undefined;
    const text = token ? token.char : FALLBACK_GLYPHS[this.fallbackIndex % FALLBACK_GLYPHS.length]!;
    const lineIndex = token ? token.lineIndex : Math.floor(this.fallbackIndex / 6);
    const charIndex = token ? token.charIndex : this.fallbackIndex % 6;
    const lineLength = token ? token.lineLength : 6;
    const lineId = `ed-l-${lineIndex}`;

    if (usedQueue) {
      this.cursorIndex += 1;
    } else {
      this.fallbackIndex += 1;
    }

    const orientation: LayoutOrientation =
      this.orientationMode === 'auto'
        ? lineIndex % 2 === 0
          ? 'vertical'
          : 'horizontal'
        : this.orientationMode;

    let x: number;
    let y: number;
    if (orientation === 'vertical') {
      const colX = VERTICAL_COLS[lineIndex % VERTICAL_COLS.length]!;
      const span = Math.min(0.56, Math.max(0.1, (lineLength - 1) * 0.105));
      const startY = 0.5 - span / 2;
      const step = lineLength > 1 ? span / (lineLength - 1) : 0;
      x = roundCoord(colX);
      y = roundCoord(startY + charIndex * step);
    } else {
      const rowY = HORIZONTAL_ROWS[lineIndex % HORIZONTAL_ROWS.length]!;
      const span = Math.min(0.68, Math.max(0.1, (lineLength - 1) * 0.105));
      const startX = 0.5 - span / 2;
      const step = lineLength > 1 ? span / (lineLength - 1) : 0;
      x = roundCoord(startX + charIndex * step);
      y = roundCoord(rowY);
    }

    const timeMs = Math.max(0, Math.round(this.songTimeMs));
    const noteType: NoteType = tag === 'accent' ? 'tap' : tag;
    const id = this.nextNoteId();

    const note: ChartNote = {
      id,
      timeMs,
      type: noteType,
      text,
      x,
      y,
      lineId,
      orientation,
    };

    if (tag === 'accent') {
      note.accent = true;
      note.keyHint = 'SPACE';
      note.scale = 1.24;
      note.fx = ['burst', 'shake'];
    } else if (keyHint && (noteType === 'tap' || noteType === 'hold')) {
      note.keyHint = keyHint;
    }

    if (noteType === 'hold') {
      const dur = Math.max(360, Math.round(60000 / Math.max(40, this.chart.meta.bpm)));
      note.durationMs = dur;
      note.path = buildAutoHoldPath(note, dur);
    } else if (noteType === 'mash') {
      note.durationMs = 1200;
      note.targetHits = 8;
    } else if (noteType === 'tone') {
      note.tone = explicitTone ?? 1;
      note.scale = 1.14;
    } else if (noteType === 'gliss') {
      const first = explicitTone ?? 4;
      note.toneSeq = [first, first === 4 ? 2 : 4];
      note.stepMs = 180;
    } else if (noteType === 'pingze') {
      note.polarity = explicitTone === 3 || explicitTone === 4 ? 'ze' : 'ping';
    } else if (noteType === 'fuse' || noteType === 'split') {
      note.structure = 'lr';
      note.parts = [text, text];
      if (noteType === 'split') note.stepMs = 180;
    } else if (noteType === 'charge') {
      note.chargeMs = 300;
    } else if (noteType === 'corrupt') {
      note.corruptText = '▓';
      note.fx = ['glitchBurst'];
    } else if (noteType === 'choice') {
      note.branches = defaultChoiceBranches(text);
    }

    let createdLyricLineId: string | undefined;
    if (token) {
      const existingLyric = this.chart.events.find(
        (e): e is Extract<ChartEvent, { type: 'lyric' }> =>
          e.type === 'lyric' && e.lineId === lineId,
      );
      if (existingLyric) {
        existingLyric.endTimeMs = Math.max(existingLyric.endTimeMs, timeMs + 700);
      } else {
        this.chart.events.push({
          timeMs: Math.max(0, timeMs - 250),
          type: 'lyric',
          lineId,
          text: token.lineText,
          endTimeMs: timeMs + 1400,
          orientation,
        });
        createdLyricLineId = lineId;
      }
    }

    this.chart.notes.push(note);
    this.sortChart();
    this.selectedNoteId = note.id;
    this.undoStack.push({ noteId: note.id, usedQueue, createdLyricLineId });

    this.onNoteUpsert(note);
    this.onNoteSelect(note.id);
    this.emitChartChange();
    this.renderLyricsQueue();
    this.renderNoteList();
    this.renderInspector();
    if (createdLyricLineId) this.renderEventList();
    this.drawMarkers();
    this.drawPreview();
    return note;
  }

  private undoLastStamp(): void {
    const entry = this.undoStack.pop();
    if (!entry) return;
    if (this.activeHold?.noteId === entry.noteId) {
      this.activeHold = null;
    }
    const idx = this.chart.notes.findIndex((n) => n.id === entry.noteId);
    if (idx >= 0) {
      this.chart.notes.splice(idx, 1);
      this.onNoteDelete(entry.noteId);
    }
    if (entry.usedQueue) {
      this.cursorIndex = Math.max(0, this.cursorIndex - 1);
    } else {
      this.fallbackIndex = Math.max(0, this.fallbackIndex - 1);
    }
    if (entry.createdLyricLineId) {
      const evIdx = this.chart.events.findIndex(
        (e) => e.type === 'lyric' && e.lineId === entry.createdLyricLineId,
      );
      if (evIdx >= 0) this.chart.events.splice(evIdx, 1);
      this.renderEventList();
    }
    if (this.selectedNoteId === entry.noteId) {
      this.selectedNoteId = this.chart.notes[this.chart.notes.length - 1]?.id ?? null;
      this.onNoteSelect(this.selectedNoteId);
    }
    this.renderLyricsQueue();
    this.renderNoteList();
    this.renderInspector();
    this.drawMarkers();
    this.drawPreview();
    this.emitChartChange();
  }

  private addEvent(event: ChartEvent): void {
    this.chart.events.push(event);
    this.sortChart();
    this.onEventUpsert(event);
    this.renderEventList();
    this.drawMarkers();
    this.drawPreview();
    if (event.type === 'theme') {
      this.callbacks.onThemePreview?.(this.getThemeAt(this.songTimeMs));
    }
    this.emitChartChange();
  }

  private handleAddEventClick(kind: string): void {
    const timeMs = Math.max(0, Math.round(this.songTimeMs));
    switch (kind) {
      case 'theme': {
        const theme: ThemeId = this.evThemeSelect.value === 'glitch' ? 'glitch' : 'ink';
        this.addEvent({ timeMs, type: 'theme', theme, transitionMs: 450 });
        break;
      }
      case 'section': {
        const label = this.evSectionInput.value.trim() || '段落';
        this.addEvent({ timeMs, type: 'section', label });
        break;
      }
      case 'camera': {
        const zoom = clamp(Number(this.evZoomInput.value) || 1, 0.5, 2.5);
        this.addEvent({ timeMs, type: 'camera', x: 0, y: 0, zoom, rotationDeg: 0, durationMs: 450 });
        break;
      }
      case 'duel': {
        const label = this.evSectionInput.value.trim() || '争词夺魁';
        this.addEvent({ timeMs, type: 'duel', durationMs: 4000, label });
        break;
      }
      case 'fx': {
        const fx = (this.evFxSelect.value as FxTag) || 'burst';
        this.addEvent({ timeMs, type: 'fx', fx, intensity: 1, x: 0.5, y: 0.5 });
        break;
      }
      case 'branchEnd':
        this.addEvent({ timeMs, type: 'branchEnd' });
        break;
      default:
        break;
    }
  }

  private deleteNote(noteId: string): void {
    const idx = this.chart.notes.findIndex((n) => n.id === noteId);
    if (idx < 0) return;
    this.chart.notes.splice(idx, 1);
    if (this.selectedNoteId === noteId) {
      this.selectedNoteId = this.chart.notes[Math.min(idx, this.chart.notes.length - 1)]?.id ?? null;
      this.onNoteSelect(this.selectedNoteId);
    }
    this.onNoteDelete(noteId);
    this.renderNoteList();
    this.renderInspector();
    this.drawMarkers();
    this.drawPreview();
    this.emitChartChange();
  }

  private moveNoteWithPath(note: ChartNote, nx: number, ny: number): void {
    const nextX = roundCoord(nx);
    const nextY = roundCoord(ny);
    const dx = nextX - note.x;
    const dy = nextY - note.y;
    note.x = nextX;
    note.y = nextY;
    if (note.path && note.path.length > 0) {
      note.path = note.path.map((pt) => ({
        x: roundCoord(pt.x + dx),
        y: roundCoord(pt.y + dy),
      }));
    }
    this.drawPreview();
  }

  private selectNote(noteId: string | null): void {
    if (this.selectedNoteId === noteId) return;
    this.selectedNoteId = noteId;
    this.onNoteSelect(noteId);
    for (const row of this.noteListEl.querySelectorAll<HTMLElement>('[data-note-id]')) {
      row.classList.toggle('is-selected', row.dataset.noteId === noteId);
    }
    this.renderInspector();
    this.drawPreview();
  }

  private togglePlay(): void {
    if (this.playing) {
      this.callbacks.onPause();
    } else {
      if (this.songTimeMs >= this.chart.meta.durationMs - 50) {
        this.songTimeMs = 0;
      }
      this.callbacks.onPlay(this.songTimeMs, this.playbackRate);
    }
  }

  private seekTo(ms: number): void {
    const clamped = clamp(Math.round(ms), 0, this.chart.meta.durationMs);
    this.songTimeMs = clamped;
    this.callbacks.onSeek(clamped);
    this.onSeek(clamped);
    this.callbacks.onThemePreview?.(this.getThemeAt(clamped));
    this.updateTransportUi(true);
    this.drawPreview();
  }

  private setActiveTab(tab: 'notes' | 'events'): void {
    this.tabNotesBtn.classList.toggle('is-active', tab === 'notes');
    this.tabEventsBtn.classList.toggle('is-active', tab === 'events');
    this.notesPane.hidden = tab !== 'notes';
    this.eventsPane.hidden = tab !== 'events';
  }

  private nextNoteId(): string {
    const used = new Set(this.chart.notes.map((n) => n.id));
    let id = `ed-${this.noteSeq}`;
    while (used.has(id)) {
      this.noteSeq += 1;
      id = `ed-${this.noteSeq}`;
    }
    this.noteSeq += 1;
    return id;
  }

  private sortChart(): void {
    this.chart.notes.sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id));
    this.chart.events.sort(
      (a, b) => a.timeMs - b.timeMs || CHART_EVENT_PRIORITY[a.type] - CHART_EVENT_PRIORITY[b.type],
    );
  }

  private getThemeAt(timeMs: number): ThemeId {
    let theme: ThemeId = this.chart.meta.initialTheme;
    for (const ev of this.chart.events) {
      if (ev.timeMs > timeMs) break;
      if (ev.type === 'theme') theme = ev.theme;
    }
    return theme;
  }

  private findVisibleNoteNear(nx: number, ny: number): ChartNote | null {
    const approach = this.chart.meta.approachMs ?? 1100;
    let best: ChartNote | null = null;
    let bestDist = 0.055;
    for (const note of this.chart.notes) {
      const end = note.timeMs + (note.durationMs ?? 0);
      if (this.songTimeMs < note.timeMs - approach || this.songTimeMs > end + 320) continue;
      const dist = Math.hypot(note.x - nx, note.y - ny);
      if (dist < bestDist) {
        bestDist = dist;
        best = note;
      }
    }
    return best;
  }

  private emitChartChange(): void {
    this.onChartChange(this.getChart());
  }

  private showStatus(message: string, kind: 'ok' | 'warn' | 'error'): void {
    this.statusEl.dataset.kind = kind;
    this.statusTextEl.textContent = message;
    this.statusEl.hidden = false;
    if (this.statusTimer !== null) {
      clearTimeout(this.statusTimer);
      this.statusTimer = null;
    }
    if (kind !== 'error') {
      this.statusTimer = setTimeout(() => {
        this.statusEl.hidden = true;
      }, 3600);
    }
  }

  private setAudioPill(text: string | null): void {
    const clean = text?.trim() ?? '';
    this.audioPillEl.textContent = clean;
    this.audioPillEl.hidden = clean.length === 0;
  }

  // ---------- UI Rendering ----------
  private renderTrackOptions(): void {
    this.trackSelect.innerHTML = this.tracks
      .map(
        (t) =>
          `<option value="${escapeHtml(t.id)}"${t.id === this.activeTrackId ? ' selected' : ''}>${escapeHtml(t.label)}</option>`,
      )
      .join('');
  }

  private syncMetaInputs(): void {
    this.titleInput.value = this.chart.meta.title;
    this.artistInput.value = this.chart.meta.artist ?? '';
    this.bpmInput.value = String(this.chart.meta.bpm);
    this.themeSelect.value = this.chart.meta.initialTheme;
    this.scrubber.max = String(Math.max(1000, this.chart.meta.durationMs));
  }

  private renderLyricsQueue(): void {
    const total = this.lyricTokens.length;
    const cur = this.lyricTokens[this.cursorIndex];
    const prev = this.lyricTokens[this.cursorIndex - 1];
    const next = this.lyricTokens[this.cursorIndex + 1];

    this.queueCountEl.textContent = `${Math.min(this.cursorIndex, total)} / ${total}`;
    this.peekPrevEl.textContent = prev?.char ?? '';
    this.nextCharEl.textContent = cur?.char ?? FALLBACK_GLYPHS[this.fallbackIndex % FALLBACK_GLYPHS.length]!;
    this.peekNextEl.textContent = next?.char ?? '';

    if (total === 0) {
      this.queueEl.innerHTML =
        '<div class="ed-list-empty">在上方粘贴歌词后将拆分为待录字符队列；空队列时默认使用示例汉字。</div>';
      return;
    }

    const parts: string[] = [];
    let lastLine = -1;
    for (let i = 0; i < total; i += 1) {
      const tok = this.lyricTokens[i]!;
      if (lastLine !== -1 && tok.lineIndex !== lastLine) {
        parts.push('<span class="ed-queue-break"></span>');
      }
      lastLine = tok.lineIndex;
      const cls =
        i === this.cursorIndex ? 'ed-qchip is-current' : i < this.cursorIndex ? 'ed-qchip is-done' : 'ed-qchip';
      parts.push(`<button type="button" class="${cls}" data-qidx="${i}">${escapeHtml(tok.char)}</button>`);
    }
    this.queueEl.innerHTML = parts.join('');
    const currentEl = this.queueEl.querySelector<HTMLElement>('.is-current');
    currentEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private renderNoteList(): void {
    this.tabNotesBtn.textContent = `音符 (${this.chart.notes.length})`;
    if (this.chart.notes.length === 0) {
      this.noteListEl.innerHTML = '<div class="ed-list-empty">尚无音符 · 播放并按 F / J / Space / 方向键录谱</div>';
      return;
    }
    this.noteListEl.innerHTML = this.chart.notes
      .map((n) => {
        const selected = n.id === this.selectedNoteId ? ' is-selected' : '';
        const flags: string[] = [];
        if (n.accent) flags.push('重');
        if (n.inner) flags.push('里');
        if (n.branchId) flags.push(n.branchId);
        if (n.tone) flags.push(TONE_ARROWS[n.tone]);
        if (n.player) flags.push(`P${n.player}`);
        return `
          <button type="button" class="ed-note-row${selected}" data-note-id="${escapeHtml(n.id)}">
            <span class="ed-row-time">${formatTimeShort(n.timeMs)}</span>
            <span class="ed-row-badge">${escapeHtml(n.type)}</span>
            <span class="ed-row-glyph">${escapeHtml(n.text)}</span>
            <span class="ed-row-meta">${escapeHtml(flags.join(' '))}</span>
          </button>
        `;
      })
      .join('');
  }

  private renderEventList(): void {
    this.tabEventsBtn.textContent = `事件 (${this.chart.events.length})`;
    if (this.chart.events.length === 0) {
      this.eventListEl.innerHTML = '<div class="ed-list-empty">尚无事件 · 可按 T 切主题或点击上方按钮添加</div>';
      return;
    }
    this.eventListEl.innerHTML = this.chart.events
      .map(
        (ev, idx) => `
          <div class="ed-event-row" data-ev-idx="${idx}">
            <span class="ed-row-time">${formatTimeShort(ev.timeMs)}</span>
            <span class="ed-row-badge">${escapeHtml(ev.type)}</span>
            <span class="ed-row-meta">${escapeHtml(summarizeEvent(ev))}</span>
            <button type="button" class="ed-btn ed-btn--xs ed-btn--danger" data-del-ev="${idx}" aria-label="删除事件">×</button>
          </div>
        `,
      )
      .join('');
  }

  private renderInspector(): void {
    const note = this.chart.notes.find((n) => n.id === this.selectedNoteId);
    if (!note) {
      this.inspectorEl.innerHTML = '<div class="ed-list-empty">点击上方音符以编辑属性</div>';
      return;
    }

    const typeOptions = ALL_NOTE_TYPES.map(
      (t) => `<option value="${t.id}"${t.id === note.type ? ' selected' : ''}>${t.label}</option>`,
    ).join('');

    const semanticOptions = [
      `<option value=""${!note.semantic ? ' selected' : ''}>无</option>`,
      ...ALL_SEMANTIC_TAGS.map(
        (s) => `<option value="${s}"${note.semantic === s ? ' selected' : ''}>${s}</option>`,
      ),
    ].join('');

    const fxSet = new Set(note.fx ?? []);
    const fxChips = ALL_FX_TAGS.map(
      (fx) =>
        `<button type="button" class="ed-fx-chip${fxSet.has(fx) ? ' is-on' : ''}" data-fx="${fx}">${fx}</button>`,
    ).join('');

    const leftBranch = note.branches?.[0];
    const rightBranch = note.branches?.[1];

    this.inspectorEl.innerHTML = `
      <div class="ed-form-grid">
        <label class="ed-form-field">
          <span>文本 (text)</span>
          <input type="text" class="ed-input" data-field="text" value="${escapeHtml(note.text)}" />
        </label>
        <label class="ed-form-field">
          <span>时间 (ms)</span>
          <input type="number" class="ed-input" data-field="timeMs" min="0" step="5" value="${Math.round(note.timeMs)}" />
        </label>
        <label class="ed-form-field ed-form-field--full">
          <span>类型 (type)</span>
          <select class="ed-select" data-field="type">${typeOptions}</select>
        </label>
        <label class="ed-form-field">
          <span>X (0.06–0.94)</span>
          <input type="number" class="ed-input" data-field="x" min="0.06" max="0.94" step="0.01" value="${note.x}" />
        </label>
        <label class="ed-form-field">
          <span>Y (0.06–0.94)</span>
          <input type="number" class="ed-input" data-field="y" min="0.06" max="0.94" step="0.01" value="${note.y}" />
        </label>
        <label class="ed-form-field">
          <span>缩放 (scale)</span>
          <input type="number" class="ed-input" data-field="scale" min="0.4" max="3.5" step="0.05" value="${note.scale ?? ''}" placeholder="1.0" />
        </label>
        <label class="ed-form-field">
          <span>排版方向</span>
          <select class="ed-select" data-field="orientation">
            <option value=""${!note.orientation ? ' selected' : ''}>默认</option>
            <option value="vertical"${note.orientation === 'vertical' ? ' selected' : ''}>vertical · 纵</option>
            <option value="horizontal"${note.orientation === 'horizontal' ? ' selected' : ''}>horizontal · 横</option>
          </select>
        </label>
        <label class="ed-form-field">
          <span>四声 (tone)</span>
          <select class="ed-select" data-field="tone">
            <option value=""${!note.tone ? ' selected' : ''}>无</option>
            <option value="1"${note.tone === 1 ? ' selected' : ''}>1 → 一声</option>
            <option value="2"${note.tone === 2 ? ' selected' : ''}>2 ↑ 二声</option>
            <option value="3"${note.tone === 3 ? ' selected' : ''}>3 ← 三声</option>
            <option value="4"${note.tone === 4 ? ' selected' : ''}>4 ↓ 四声</option>
          </select>
        </label>
        <label class="ed-form-field">
          <span>语义意象</span>
          <select class="ed-select" data-field="semantic">${semanticOptions}</select>
        </label>
        <label class="ed-form-field">
          <span>部件 (parts)</span>
          <input type="text" class="ed-input" data-field="parts" value="${escapeHtml((note.parts ?? []).join(','))}" placeholder="日,月" />
        </label>
        <label class="ed-form-field">
          <span>勘误字 (corruptText)</span>
          <input type="text" class="ed-input" data-field="corruptText" value="${escapeHtml(note.corruptText ?? '')}" placeholder="错/▓" />
        </label>
        ${
          note.type === 'hold' || note.type === 'mash' || note.type === 'rest'
            ? `<label class="ed-form-field">
                <span>时长 (durationMs)</span>
                <input type="number" class="ed-input" data-field="durationMs" min="120" step="20" value="${note.durationMs ?? ''}" />
              </label>`
            : ''
        }
        ${
          note.type === 'charge'
            ? `<label class="ed-form-field">
                <span>蓄力 (chargeMs)</span>
                <input type="number" class="ed-input" data-field="chargeMs" min="80" max="2000" step="20" value="${note.chargeMs ?? 300}" />
              </label>`
            : ''
        }
        ${
          note.type === 'pingze'
            ? `<label class="ed-form-field">
                <span>平仄 (polarity)</span>
                <select class="ed-select" data-field="polarity">
                  <option value="ping"${note.polarity !== 'ze' ? ' selected' : ''}>ping · 平 (→/↑)</option>
                  <option value="ze"${note.polarity === 'ze' ? ' selected' : ''}>ze · 仄 (←/↓)</option>
                </select>
              </label>`
            : ''
        }
        ${
          note.type === 'fuse' || note.type === 'split'
            ? `<label class="ed-form-field">
                <span>结构 (structure)</span>
                <select class="ed-select" data-field="structure">
                  <option value="lr"${note.structure !== 'tb' && note.structure !== 'tri' ? ' selected' : ''}>lr · 左右</option>
                  <option value="tb"${note.structure === 'tb' ? ' selected' : ''}>tb · 上下</option>
                  <option value="tri"${note.structure === 'tri' ? ' selected' : ''}>tri · 三部</option>
                </select>
              </label>`
            : ''
        }
        ${
          note.type === 'choice'
            ? `<label class="ed-form-field">
                <span>左分支字 / ID</span>
                <input type="text" class="ed-input" data-field="branchL" value="${escapeHtml(`${leftBranch?.text ?? '守'}:${leftBranch?.id ?? 'branch-l'}`)}" />
              </label>
              <label class="ed-form-field">
                <span>右分支字 / ID</span>
                <input type="text" class="ed-input" data-field="branchR" value="${escapeHtml(`${rightBranch?.text ?? '破'}:${rightBranch?.id ?? 'branch-r'}`)}" />
              </label>`
            : ''
        }
        <label class="ed-form-field">
          <span>分支 ID (branchId)</span>
          <input type="text" class="ed-input" data-field="branchId" value="${escapeHtml(note.branchId ?? '')}" placeholder="branch-l" />
        </label>
        <label class="ed-form-field">
          <span>双人归属 (player)</span>
          <select class="ed-select" data-field="player">
            <option value=""${!note.player ? ' selected' : ''}>默认</option>
            <option value="1"${note.player === 1 ? ' selected' : ''}>P1 (左)</option>
            <option value="2"${note.player === 2 ? ' selected' : ''}>P2 (右)</option>
            <option value="both"${note.player === 'both' ? ' selected' : ''}>both (合奏)</option>
          </select>
        </label>
      </div>

      <div class="ed-check-row">
        <label><input type="checkbox" data-field="inner"${note.inner ? ' checked' : ''} /> 里句 (inner)</label>
        <label><input type="checkbox" data-field="accent"${note.accent ? ' checked' : ''} /> 重音 (accent)</label>
      </div>

      <div class="ed-form-field">
        <span>字效 (fx)</span>
        <div class="ed-fx-chips">${fxChips}</div>
      </div>

      <button type="button" class="ed-btn ed-btn--danger" data-role="delete-note">删除此音符</button>
    `;

    this.inspectorEl.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-field]').forEach((el) => {
      const eventName = el.type === 'checkbox' || el.tagName === 'SELECT' || el.type === 'number' ? 'change' : 'input';
      el.addEventListener(eventName, () => this.applyInspectorField(note.id, el));
    });

    this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-fx]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const target = this.chart.notes.find((n) => n.id === note.id);
        if (!target) return;
        const fx = chip.dataset.fx as FxTag;
        const next = new Set(target.fx ?? []);
        if (next.has(fx)) next.delete(fx);
        else next.add(fx);
        if (next.size > 0) target.fx = Array.from(next);
        else delete target.fx;
        chip.classList.toggle('is-on', next.has(fx));
        this.onNoteUpsert(target);
        this.emitChartChange();
      });
    });

    this.inspectorEl.querySelector('[data-role="delete-note"]')?.addEventListener('click', () => {
      this.deleteNote(note.id);
    });
  }

  private applyInspectorField(noteId: string, el: HTMLInputElement | HTMLSelectElement): void {
    const note = this.chart.notes.find((n) => n.id === noteId);
    if (!note) return;
    const field = el.dataset.field;
    let rerenderInspector = false;
    let resort = false;

    switch (field) {
      case 'text':
        if (el.value.trim().length > 0) note.text = el.value.trim();
        break;
      case 'timeMs': {
        const v = Number(el.value);
        if (Number.isFinite(v) && v >= 0) {
          note.timeMs = Math.round(v);
          resort = true;
        }
        break;
      }
      case 'type': {
        note.type = el.value as NoteType;
        if (note.type === 'hold' && !note.durationMs) {
          note.durationMs = 500;
          note.path = buildAutoHoldPath(note, 500);
        } else if (note.type === 'mash') {
          note.durationMs = note.durationMs ?? 1200;
          note.targetHits = note.targetHits ?? 8;
        } else if (note.type === 'tone' && !note.tone) {
          note.tone = 1;
        } else if (note.type === 'gliss' && (!note.toneSeq || note.toneSeq.length === 0)) {
          note.toneSeq = [4, 2];
          note.stepMs = note.stepMs ?? 180;
        } else if (note.type === 'pingze' && !note.polarity) {
          note.polarity = 'ping';
        } else if (note.type === 'charge' && !note.chargeMs) {
          note.chargeMs = 300;
        } else if (note.type === 'choice' && (!note.branches || note.branches.length < 2)) {
          note.branches = defaultChoiceBranches(note.text);
        }
        rerenderInspector = true;
        break;
      }
      case 'x': {
        const v = Number(el.value);
        if (Number.isFinite(v)) note.x = roundCoord(v);
        break;
      }
      case 'y': {
        const v = Number(el.value);
        if (Number.isFinite(v)) note.y = roundCoord(v);
        break;
      }
      case 'scale': {
        if (el.value.trim() === '') delete note.scale;
        else {
          const v = Number(el.value);
          if (Number.isFinite(v) && v > 0) note.scale = clamp(v, 0.4, 3.5);
        }
        break;
      }
      case 'orientation':
        if (el.value === 'vertical' || el.value === 'horizontal') note.orientation = el.value;
        else delete note.orientation;
        break;
      case 'tone': {
        const v = Number(el.value);
        if (v === 1 || v === 2 || v === 3 || v === 4) note.tone = v;
        else delete note.tone;
        break;
      }
      case 'semantic':
        if (el.value) note.semantic = el.value as SemanticTag;
        else delete note.semantic;
        break;
      case 'parts': {
        const list = el.value
          .split(/[,，\s]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (list.length > 0) {
          note.parts = list;
          if (!note.structure) note.structure = list.length >= 3 ? 'tri' : 'lr';
        } else {
          delete note.parts;
        }
        break;
      }
      case 'structure':
        note.structure = el.value as CharStructure;
        break;
      case 'corruptText':
        if (el.value.trim()) note.corruptText = el.value.trim();
        else delete note.corruptText;
        break;
      case 'durationMs': {
        const v = Number(el.value);
        if (Number.isFinite(v) && v >= 120) note.durationMs = Math.round(v);
        break;
      }
      case 'chargeMs': {
        const v = Number(el.value);
        if (Number.isFinite(v) && v >= 80) note.chargeMs = clamp(Math.round(v), 80, 2000);
        break;
      }
      case 'polarity':
        note.polarity = el.value as PingZePolarity;
        break;
      case 'branchL':
      case 'branchR': {
        const branches = note.branches && note.branches.length >= 2
          ? note.branches.map((b) => ({ ...b }))
          : defaultChoiceBranches(note.text);
        const [bText, bId] = el.value.split(':').map((s) => s.trim());
        const idx = field === 'branchL' ? 0 : 1;
        branches[idx] = {
          ...branches[idx]!,
          text: bText || branches[idx]!.text,
          id: bId || branches[idx]!.id,
          side: idx === 0 ? 'L' : 'R',
        };
        note.branches = branches;
        break;
      }
      case 'branchId':
        if (el.value.trim()) note.branchId = el.value.trim();
        else delete note.branchId;
        break;
      case 'player':
        if (el.value === '1') note.player = 1;
        else if (el.value === '2') note.player = 2;
        else if (el.value === 'both') note.player = 'both' as PlayerSlot;
        else delete note.player;
        break;
      case 'inner': {
        const checked = (el as HTMLInputElement).checked;
        if (checked) note.inner = true;
        else delete note.inner;
        break;
      }
      case 'accent': {
        const checked = (el as HTMLInputElement).checked;
        if (checked) {
          note.accent = true;
          note.keyHint = 'SPACE';
        } else {
          delete note.accent;
          if (note.keyHint === 'SPACE') delete note.keyHint;
        }
        break;
      }
      default:
        break;
    }

    if (resort) this.sortChart();
    this.onNoteUpsert(note);
    this.renderNoteList();
    if (rerenderInspector) this.renderInspector();
    this.drawMarkers();
    this.drawPreview();
    this.emitChartChange();
  }

  private updateTransportUi(force = false): void {
    const timeText = `${formatTimeLong(this.songTimeMs)} / ${formatTimeLong(this.chart.meta.durationMs)}`;
    if (force || timeText !== this.lastTimeText) {
      this.lastTimeText = timeText;
      this.timecodeEl.textContent = timeText;
    }

    const quant = Math.round(this.songTimeMs / 10);
    if (force || quant !== this.lastScrubberQuant) {
      this.lastScrubberQuant = quant;
      this.scrubber.value = String(Math.round(this.songTimeMs));
    }

    if (force) {
      this.playBtn.textContent = this.playing ? '❚❚ 暂停' : '▶ 播放';
      this.armBtn.classList.toggle('ed-btn--armed', this.armed);
      this.armBtn.textContent = this.armed ? '● 录谱武装' : '○ 仅预览';
      this.speedBtn.textContent = this.playbackRate === 1 ? '1× 速' : '0.75× 速';
      this.orientBtn.textContent =
        this.orientationMode === 'auto'
          ? '自动交替纵/横'
          : this.orientationMode === 'vertical'
            ? '纵排'
            : '横排';
      const recording = this.playing && this.armed;
      this.stageBadgeEl.classList.toggle('is-recording', recording);
      this.stageBadgeEl.textContent = recording
        ? '● REC · 敲击录谱中'
        : this.playing
          ? '▶ 预览播放中'
          : this.armed
            ? '待机 · 按播放开始录谱'
            : '待机 · 仅预览';
    }
  }

  // ---------- Built-in Canvas Preview & Marker Strip ----------
  private drawPreview(): void {
    const ctx = this.previewCtx;
    if (!ctx) return;
    const rect = this.previewCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.previewCanvas.width !== w || this.previewCanvas.height !== h) {
      this.previewCanvas.width = w;
      this.previewCanvas.height = h;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    const cw = rect.width;
    const ch = rect.height;
    const theme = this.getThemeAt(this.songTimeMs);
    const isGlitch = theme === 'glitch';

    ctx.fillStyle = isGlitch ? '#0c0a1d' : '#f4ece0';
    ctx.fillRect(0, 0, cw, ch);

    // Subtle typography ruling grid
    ctx.strokeStyle = isGlitch ? 'rgba(0, 240, 255, 0.1)' : 'rgba(27, 25, 23, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 6; i += 1) {
      const gx = (cw * i) / 6;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, ch);
      ctx.stroke();
    }
    for (let j = 1; j < 4; j += 1) {
      const gy = (ch * j) / 4;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(cw, gy);
      ctx.stroke();
    }

    const approach = this.chart.meta.approachMs ?? 1100;
    const baseR = Math.min(cw, ch) * 0.068;

    for (const note of this.chart.notes) {
      const end = note.timeMs + (note.durationMs ?? 0);
      const isSelected = note.id === this.selectedNoteId;
      if (!isSelected && (this.songTimeMs < note.timeMs - approach || this.songTimeMs > end + 300)) {
        continue;
      }

      const px = note.x * cw;
      const py = note.y * ch;
      const scale = note.scale ?? 1;
      const r = baseR * scale;
      const progress = clamp(1 - (note.timeMs - this.songTimeMs) / approach, 0, 1);
      const alpha = isSelected
        ? 1
        : this.songTimeMs > end
          ? clamp(1 - (this.songTimeMs - end) / 300, 0.12, 1)
          : clamp(progress * 2.2, 0.2, 1);

      ctx.save();
      ctx.globalAlpha = note.inner ? alpha * 0.72 : alpha;

      // Hold tail
      if (note.type === 'hold') {
        const pts = getHoldPoints(note);
        if (pts.length >= 2) {
          ctx.beginPath();
          ctx.moveTo(pts[0]!.x * cw, pts[0]!.y * ch);
          if (pts.length === 3) {
            ctx.quadraticCurveTo(pts[1]!.x * cw, pts[1]!.y * ch, pts[2]!.x * cw, pts[2]!.y * ch);
          } else {
            for (let k = 1; k < pts.length; k += 1) {
              ctx.lineTo(pts[k]!.x * cw, pts[k]!.y * ch);
            }
          }
          ctx.strokeStyle = isGlitch ? 'rgba(0, 240, 255, 0.55)' : 'rgba(27, 25, 23, 0.42)';
          ctx.lineWidth = r * 0.42;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // Approach ring
      if (this.songTimeMs <= note.timeMs) {
        const ringR = r * (1 + (1 - progress) * 1.15);
        ctx.beginPath();
        ctx.arc(px, py, ringR, 0, Math.PI * 2);
        ctx.strokeStyle =
          note.type === 'rest'
            ? 'rgba(130, 115, 100, 0.65)'
            : note.accent || note.type === 'corrupt'
              ? isGlitch
                ? '#ff247f'
                : '#c82d26'
              : isGlitch
                ? '#00f0ff'
                : '#1b1917';
        ctx.lineWidth = 2;
        if (note.type === 'rest' || note.inner) ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Target circle / frame
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = isGlitch ? 'rgba(18, 15, 42, 0.84)' : 'rgba(251, 246, 237, 0.88)';
      ctx.fill();
      ctx.lineWidth = isSelected ? 3 : 1.5;
      ctx.strokeStyle = isSelected
        ? isGlitch
          ? '#ffe14d'
          : '#c82d26'
        : isGlitch
          ? 'rgba(0, 240, 255, 0.7)'
          : 'rgba(27, 25, 23, 0.5)';
      ctx.stroke();

      // Glyph
      const glyph = note.type === 'corrupt' && note.corruptText ? note.corruptText : note.text;
      ctx.fillStyle =
        note.accent || note.type === 'corrupt'
          ? isGlitch
            ? '#ff247f'
            : '#c82d26'
          : isGlitch
            ? '#f3f6ff'
            : '#1b1917';
      ctx.font = `700 ${Math.round(r * 1.05)}px "Kaiti SC", "STKaiti", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, px, py + 1);

      // Sub badge (tone / type)
      const sub = note.tone
        ? TONE_ARROWS[note.tone]
        : note.type === 'tap'
          ? ''
          : note.type;
      if (sub) {
        ctx.font = `600 ${Math.max(10, Math.round(r * 0.36))}px ui-monospace, monospace`;
        ctx.fillStyle = isGlitch ? '#ffe14d' : '#b87c18';
        ctx.fillText(sub, px, py + r + 10);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  private drawMarkers(): void {
    const ctx = this.markerCtx;
    if (!ctx) return;
    const rect = this.markerCanvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.markerCanvas.width !== w || this.markerCanvas.height !== h) {
      this.markerCanvas.width = w;
      this.markerCanvas.height = h;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);
    const dur = Math.max(1, this.chart.meta.durationMs);

    for (const ev of this.chart.events) {
      if (ev.type === 'lyric') continue;
      const x = (ev.timeMs / dur) * rect.width;
      ctx.fillStyle = ev.type === 'theme' ? '#00c4d4' : ev.type === 'duel' ? '#d98a12' : '#7b6f60';
      ctx.fillRect(x - 1, 0, 2, rect.height);
    }

    for (const note of this.chart.notes) {
      const x = (note.timeMs / dur) * rect.width;
      const nw = note.durationMs ? Math.max(2, (note.durationMs / dur) * rect.width) : 2;
      ctx.fillStyle = note.accent || note.type === 'corrupt' ? '#c82d26' : '#5e5548';
      ctx.fillRect(x, rect.height * 0.32, nw, rect.height * 0.56);
    }

    ctx.restore();
  }

  private query<T extends Element = HTMLElement>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`ChartEditorView missing element: ${selector}`);
    }
    return node;
  }
}
