import type { ChartData, GameMode, ThemeId } from '../chart';
import {
  DEFAULT_INK_STATE,
  INK_GAUGE_MAX,
  MODIFIER_MAP,
  OVERDRIVE_DURATION_MS,
} from '../engine';
import type { FrameSnapshot, InterferenceKind, ModifierId } from '../engine';
import { OVERDRIVE_CUTIN_COPY } from './divaAssets';

export type HudBannerTone =
  | 'default'
  | 'accent'
  | 'overdrive'
  | 'branch'
  | 'duel'
  | 'warn'
  | 'glitch';

export interface HudOpponentInfo {
  displayName: string;
  score: number;
  accuracy?: number;
  finished?: boolean;
}

export type HudBranchLabelMap = Readonly<Record<string, string>>;

export interface HudCallbacks {
  onPauseClick: () => void;
  onOverdriveClick?: () => void;
}

const FALLBACK_BRANCH_LABELS: Readonly<Record<string, string>> = {
  shou: '表 · 守',
  guard: '表 · 守',
  surface: '表 · 守',
  left: '表 · 守',
  a: '表 · 守',
  po: '里 · 破',
  break: '里 · 破',
  inner: '里 · 破',
  right: '里 · 破',
  b: '里 · 破',
};

const DRY_INK_THRESHOLD = 0.35;
const DRY_INK_SEVERE = 0.7;

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function formatSpeed(speed: number): string {
  return `${Number(speed.toFixed(2))}×`;
}

function buildChartBranchMap(chart: ChartData): Map<string, string> {
  const map = new Map<string, string>();
  for (const note of chart.notes) {
    if (note.type === 'choice' && note.branches) {
      for (const br of note.branches) {
        if (!map.has(br.id)) {
          map.set(br.id, br.label?.trim() || br.text.trim() || br.id);
        }
      }
    }
  }
  return map;
}

export class HudView {
  public readonly el: HTMLElement;

  private readonly callbacks: HudCallbacks;

  private readonly titleEl: HTMLElement;
  private readonly autoPillEl: HTMLElement;
  private readonly recPillEl: HTMLElement;
  private readonly dryPillEl: HTMLElement;
  private readonly sectionEl: HTMLElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly contextRowEl: HTMLElement;
  private readonly branchPillEl: HTMLElement;
  private readonly feihuaPillEl: HTMLElement;
  private readonly speedPillEl: HTMLElement;
  private readonly modSealsEl: HTMLElement;
  private readonly coopP1El: HTMLElement;
  private readonly coopP1ScoreEl: HTMLElement;
  private readonly coopP1ComboEl: HTMLElement;

  private readonly comboWrapEl: HTMLElement;
  private readonly comboValueEl: HTMLElement;

  private readonly scoreEl: HTMLElement;
  private readonly accEl: HTMLElement;
  private readonly coopP2El: HTMLElement;
  private readonly coopP2ScoreEl: HTMLElement;
  private readonly coopP2ComboEl: HTMLElement;
  private readonly oppChipEl: HTMLElement;
  private readonly oppNameEl: HTMLElement;
  private readonly oppDiffEl: HTMLElement;
  private readonly oppScoreEl: HTMLElement;
  private readonly oppAccEl: HTMLElement;

  private readonly duelBannerEl: HTMLElement;
  private readonly duelLabelEl: HTMLElement;
  private readonly duelCountEl: HTMLElement;
  private readonly duelTimeEl: HTMLElement;
  private readonly duelFillEl: HTMLElement;

  private readonly interferenceEl: HTMLElement;
  private readonly interferenceTextEl: HTMLElement;
  private readonly interferenceFillEl: HTMLElement;

  private readonly bannerEl: HTMLElement;
  private readonly bannerTextEl: HTMLElement;

  private readonly cutinEl: HTMLElement;
  private readonly cutinImgEl: HTMLImageElement;
  private readonly cutinKickerEl: HTMLElement;
  private readonly cutinTitleEl: HTMLElement;
  private readonly cutinQuoteEl: HTMLElement;
  private readonly cutinTagEl: HTMLElement;
  private cutinTimer: number | null = null;
  private cutinToggle = false;

  private readonly inkwellBtn: HTMLButtonElement;
  private readonly inkwellFillEl: HTMLElement;
  private readonly inkwellStatusEl: HTMLElement;
  private readonly bottomHintEl: HTMLElement;
  private readonly timeNowEl: HTMLElement;
  private readonly timeTotalEl: HTMLElement;
  private readonly progressFillEl: HTMLElement;

  // Chart/branch metadata cache
  private lastChartRef: ChartData | null = null;
  private chartBranchMap = new Map<string, string>();
  private customBranchLabels: HudBranchLabelMap = {};

  // External / transient state
  private opponent: HudOpponentInfo | null = null;
  private overdriveReady = false;
  private overdriveActive = false;
  private overdriveVisible = true;
  private manualInterferenceKind: InterferenceKind | null = null;
  private manualInterferenceLabel = '';
  private manualInterferenceTimer: number | null = null;
  private bannerTimer: number | null = null;
  private bannerToggle = false;
  private popToggle = false;
  private doubleTimer: number | null = null;
  private lastOverdriveKeyHint = 'SHIFT';

  // Cached values to prevent redundant DOM writes at 60fps
  private lastTitle = '';
  private lastSection = '';
  private lastAutoplay: boolean | null = null;
  private lastRecording: boolean | null = null;
  private lastDryInkVisible = false;
  private lastDryInkGlitch = false;
  private lastDryInkSevere = false;
  private lastBranchId: string | null = null;
  private lastFeihuaChar: string | null = null;
  private lastSpeedQ = 100;
  private lastModsKey = '';
  private lastMode: GameMode | null = null;
  private lastScore = -1;
  private lastAccStr = '';
  private lastCombo = -1;
  private lastComboVisible = false;
  private lastP1Score = -1;
  private lastP1Combo = -1;
  private lastP2Score = -1;
  private lastP2Combo = -1;
  private lastOppKey = '';
  private lastDuelKey = '';
  private lastDuelFillQ = -1;
  private lastInterfKey = '';
  private lastInterfFillQ = -1;
  private lastInkStateKey = '';
  private lastInkFillQ = -1;
  private lastElapsedSec = -1;
  private lastDurationSec = -1;
  private lastProgressQ = -1;

  constructor(callbacks: HudCallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('section');
    this.el.className = 'screen hud-screen';
    this.el.setAttribute('aria-label', '演奏信息');
    this.el.hidden = true;

    this.el.innerHTML = `
      <header class="hud-top">
        <div class="hud-left">
          <div class="hud-title-row">
            <span class="hud-diva-chip">墨璃 V5</span>
            <span class="hud-song-title"></span>
            <span class="hud-auto-pill" hidden>AUTO</span>
            <span class="hud-rec-pill" hidden><span class="hud-rec-dot" aria-hidden="true"></span>REC</span>
            <span class="hud-dry-pill" hidden>枯墨</span>
          </div>
          <div class="hud-sub-row">
            <span class="hud-section-label"></span>
            <button type="button" class="hud-pause-btn" aria-label="暂停演奏">
              <svg viewBox="0 0 10 10" aria-hidden="true">
                <rect x="1.5" y="1" width="2.5" height="8" rx="0.5"></rect>
                <rect x="6" y="1" width="2.5" height="8" rx="0.5"></rect>
              </svg>
              <span>ESC 暂停</span>
            </button>
          </div>
          <div class="hud-context-row" hidden>
            <span class="hud-ctx-pill hud-ctx-pill--branch" hidden></span>
            <span class="hud-ctx-pill hud-ctx-pill--feihua" hidden></span>
            <span class="hud-ctx-pill hud-ctx-pill--speed" hidden></span>
            <span class="hud-mod-seals" hidden></span>
          </div>
          <div class="hud-coop-chip hud-coop-chip--p1" hidden>
            <span class="hud-coop-tag">P1</span>
            <span class="hud-coop-score" data-role="p1-score">0</span>
            <span class="hud-coop-combo" data-role="p1-combo"></span>
          </div>
        </div>

        <div class="hud-center" aria-live="off">
          <div class="hud-combo">
            <span class="hud-combo-value">0</span>
            <div class="hud-combo-meta">
              <span class="hud-combo-label">COMBO</span>
              <span class="hud-combo-double">×2</span>
            </div>
          </div>
        </div>

        <div class="hud-right">
          <span class="hud-score">0</span>
          <div class="hud-acc-row">
            <span class="hud-acc-tag">ACC</span>
            <span class="hud-acc">100.00%</span>
          </div>
          <div class="hud-coop-chip hud-coop-chip--p2" hidden>
            <span class="hud-coop-combo" data-role="p2-combo"></span>
            <span class="hud-coop-score" data-role="p2-score">0</span>
            <span class="hud-coop-tag">P2</span>
          </div>
          <div class="hud-opp-chip" hidden>
            <div class="hud-opp-head">
              <span class="hud-opp-vs">VS</span>
              <span class="hud-opp-name" data-role="opp-name"></span>
              <span class="hud-opp-diff" data-role="opp-diff"></span>
            </div>
            <div class="hud-opp-vals">
              <span class="hud-opp-score" data-role="opp-score">0</span>
              <span class="hud-opp-acc" data-role="opp-acc"></span>
            </div>
          </div>
        </div>
      </header>

      <div class="hud-alerts" aria-live="polite">
        <div class="hud-duel-banner" hidden>
          <div class="hud-duel-head">
            <span class="hud-duel-tag">争词抢夺</span>
            <span class="hud-duel-label" data-role="duel-label"></span>
            <span class="hud-duel-count" data-role="duel-count">0 / 0</span>
            <span class="hud-duel-time" data-role="duel-time">0.0s</span>
          </div>
          <div class="hud-duel-track">
            <div class="hud-duel-fill" data-role="duel-fill"></div>
          </div>
        </div>

        <div class="hud-interference-alert" hidden>
          <span class="hud-interference-text" data-role="interf-text">墨污来袭!</span>
          <div class="hud-interference-track">
            <div class="hud-interference-fill" data-role="interf-fill"></div>
          </div>
        </div>

        <div class="hud-banner" data-tone="default" hidden>
          <span class="hud-banner-text" data-role="banner-text"></span>
        </div>
      </div>

      <div class="overdrive-cutin" data-role="overdrive-cutin" data-theme="ink" hidden aria-hidden="true">
        <div class="overdrive-cutin-strip">
          <img class="overdrive-cutin-img" data-role="cutin-img" src="${OVERDRIVE_CUTIN_COPY.ink.image}" alt="" draggable="false" />
          <div class="overdrive-cutin-scrim"></div>
          <div class="overdrive-cutin-speedlines"></div>
          <div class="overdrive-cutin-copy">
            <span class="overdrive-cutin-tag" data-role="cutin-tag">${OVERDRIVE_CUTIN_COPY.ink.voiceTag}</span>
            <span class="overdrive-cutin-kicker" data-role="cutin-kicker">${OVERDRIVE_CUTIN_COPY.ink.kicker}</span>
            <strong class="overdrive-cutin-title" data-role="cutin-title">${OVERDRIVE_CUTIN_COPY.ink.title}</strong>
            <span class="overdrive-cutin-quote" data-role="cutin-quote">${OVERDRIVE_CUTIN_COPY.ink.quote}</span>
          </div>
          <div class="overdrive-cutin-rail overdrive-cutin-rail--top"></div>
          <div class="overdrive-cutin-rail overdrive-cutin-rail--bot"></div>
        </div>
      </div>

      <footer class="hud-bottom">
        <div class="hud-bottom-bar">
          <button
            type="button"
            class="hud-inkwell"
            data-role="inkwell"
            aria-label="砚台墨韵破境槽"
            aria-disabled="true"
          >
            <span class="hud-inkwell-gem" aria-hidden="true"></span>
            <span class="hud-inkwell-name">墨韵</span>
            <span class="hud-inkwell-track" aria-hidden="true">
              <span class="hud-inkwell-fill" data-role="inkwell-fill"></span>
            </span>
            <span class="hud-inkwell-status" data-role="inkwell-status">0%</span>
          </button>

          <span class="hud-bottom-hint">ESC 暂停 · R 重开</span>
        </div>

        <div class="hud-progress-meta">
          <span class="hud-time-now">00:00</span>
          <span class="hud-time-end">00:00</span>
        </div>
        <div class="hud-progress-track">
          <div class="hud-progress-fill"></div>
        </div>
      </footer>
    `;

    this.titleEl = this.query<HTMLElement>('.hud-song-title');
    this.autoPillEl = this.query<HTMLElement>('.hud-auto-pill');
    this.recPillEl = this.query<HTMLElement>('.hud-rec-pill');
    this.dryPillEl = this.query<HTMLElement>('.hud-dry-pill');
    this.sectionEl = this.query<HTMLElement>('.hud-section-label');
    this.pauseBtn = this.query<HTMLButtonElement>('.hud-pause-btn');
    this.contextRowEl = this.query<HTMLElement>('.hud-context-row');
    this.branchPillEl = this.query<HTMLElement>('.hud-ctx-pill--branch');
    this.feihuaPillEl = this.query<HTMLElement>('.hud-ctx-pill--feihua');
    this.speedPillEl = this.query<HTMLElement>('.hud-ctx-pill--speed');
    this.modSealsEl = this.query<HTMLElement>('.hud-mod-seals');
    this.coopP1El = this.query<HTMLElement>('.hud-coop-chip--p1');
    this.coopP1ScoreEl = this.query<HTMLElement>('[data-role="p1-score"]');
    this.coopP1ComboEl = this.query<HTMLElement>('[data-role="p1-combo"]');

    this.comboWrapEl = this.query<HTMLElement>('.hud-combo');
    this.comboValueEl = this.query<HTMLElement>('.hud-combo-value');

    this.scoreEl = this.query<HTMLElement>('.hud-score');
    this.accEl = this.query<HTMLElement>('.hud-acc');
    this.coopP2El = this.query<HTMLElement>('.hud-coop-chip--p2');
    this.coopP2ScoreEl = this.query<HTMLElement>('[data-role="p2-score"]');
    this.coopP2ComboEl = this.query<HTMLElement>('[data-role="p2-combo"]');
    this.oppChipEl = this.query<HTMLElement>('.hud-opp-chip');
    this.oppNameEl = this.query<HTMLElement>('[data-role="opp-name"]');
    this.oppDiffEl = this.query<HTMLElement>('[data-role="opp-diff"]');
    this.oppScoreEl = this.query<HTMLElement>('[data-role="opp-score"]');
    this.oppAccEl = this.query<HTMLElement>('[data-role="opp-acc"]');

    this.duelBannerEl = this.query<HTMLElement>('.hud-duel-banner');
    this.duelLabelEl = this.query<HTMLElement>('[data-role="duel-label"]');
    this.duelCountEl = this.query<HTMLElement>('[data-role="duel-count"]');
    this.duelTimeEl = this.query<HTMLElement>('[data-role="duel-time"]');
    this.duelFillEl = this.query<HTMLElement>('[data-role="duel-fill"]');

    this.interferenceEl = this.query<HTMLElement>('.hud-interference-alert');
    this.interferenceTextEl = this.query<HTMLElement>('[data-role="interf-text"]');
    this.interferenceFillEl = this.query<HTMLElement>('[data-role="interf-fill"]');

    this.bannerEl = this.query<HTMLElement>('.hud-banner');
    this.bannerTextEl = this.query<HTMLElement>('[data-role="banner-text"]');

    this.cutinEl = this.query<HTMLElement>('[data-role="overdrive-cutin"]');
    this.cutinImgEl = this.query<HTMLImageElement>('[data-role="cutin-img"]');
    this.cutinKickerEl = this.query<HTMLElement>('[data-role="cutin-kicker"]');
    this.cutinTitleEl = this.query<HTMLElement>('[data-role="cutin-title"]');
    this.cutinQuoteEl = this.query<HTMLElement>('[data-role="cutin-quote"]');
    this.cutinTagEl = this.query<HTMLElement>('[data-role="cutin-tag"]');

    this.inkwellBtn = this.query<HTMLButtonElement>('[data-role="inkwell"]');
    this.inkwellFillEl = this.query<HTMLElement>('[data-role="inkwell-fill"]');
    this.inkwellStatusEl = this.query<HTMLElement>('[data-role="inkwell-status"]');
    this.bottomHintEl = this.query<HTMLElement>('.hud-bottom-hint');
    this.timeNowEl = this.query<HTMLElement>('.hud-time-now');
    this.timeTotalEl = this.query<HTMLElement>('.hud-time-end');
    this.progressFillEl = this.query<HTMLElement>('.hud-progress-fill');

    this.pauseBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.pauseBtn.addEventListener('click', () => {
      this.pauseBtn.blur();
      this.callbacks.onPauseClick();
    });

    this.inkwellBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.inkwellBtn.addEventListener('click', () => {
      this.inkwellBtn.blur();
      if (this.overdriveReady && !this.overdriveActive) {
        this.callbacks.onOverdriveClick?.();
      }
    });
  }

  public setVisible(visible: boolean): void {
    this.el.hidden = !visible;
    if (!visible) {
      this.clearDoubleHighlight();
      this.hideOverdriveCutin();
    }
  }

  public triggerOverdriveCutin(theme: ThemeId, durationMs = 1480): void {
    const copy = OVERDRIVE_CUTIN_COPY[theme];
    this.cutinEl.dataset.theme = theme;
    this.cutinImgEl.src = copy.image;
    this.cutinTagEl.textContent = copy.voiceTag;
    this.cutinKickerEl.textContent = copy.kicker;
    this.cutinTitleEl.textContent = copy.title;
    this.cutinQuoteEl.textContent = copy.quote;

    this.cutinEl.hidden = false;
    this.cutinToggle = !this.cutinToggle;
    this.cutinEl.classList.toggle('is-play-a', this.cutinToggle);
    this.cutinEl.classList.toggle('is-play-b', !this.cutinToggle);

    if (this.cutinTimer !== null) {
      window.clearTimeout(this.cutinTimer);
    }
    this.cutinTimer = window.setTimeout(() => {
      this.cutinTimer = null;
      this.hideOverdriveCutin();
    }, Math.max(600, durationMs));
  }

  public hideOverdriveCutin(): void {
    if (this.cutinTimer !== null) {
      window.clearTimeout(this.cutinTimer);
      this.cutinTimer = null;
    }
    this.cutinEl.hidden = true;
    this.cutinEl.classList.remove('is-play-a', 'is-play-b');
  }

  public setAutoplay(enabled: boolean): void {
    if (this.lastAutoplay === enabled) return;
    this.lastAutoplay = enabled;
    this.autoPillEl.hidden = !enabled;
  }

  public setRecording(recording: boolean): void {
    if (this.lastRecording === recording) return;
    this.lastRecording = recording;
    this.recPillEl.hidden = !recording;
  }

  public setOverdriveVisible(visible: boolean): void {
    this.overdriveVisible = visible;
    this.inkwellBtn.hidden = !visible;
  }

  public setOverdriveKeyHint(label: string): void {
    const cleaned = label.trim() || 'SHIFT';
    if (cleaned === this.lastOverdriveKeyHint) return;
    this.lastOverdriveKeyHint = cleaned;
    this.lastInkStateKey = '';
  }

  public setBranchLabels(labels: HudBranchLabelMap): void {
    this.customBranchLabels = { ...labels };
    this.lastBranchId = null;
  }

  public setOpponent(opponent: HudOpponentInfo | null): void {
    this.opponent = opponent ? { ...opponent } : null;
    this.lastOppKey = '';
  }

  public showBanner(text: string, tone: HudBannerTone = 'default', durationMs = 1700): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.bannerTextEl.textContent = trimmed;
    this.bannerEl.dataset.tone = tone;
    this.bannerEl.hidden = false;
    this.bannerToggle = !this.bannerToggle;
    this.bannerEl.classList.toggle('is-enter-a', this.bannerToggle);
    this.bannerEl.classList.toggle('is-enter-b', !this.bannerToggle);
    this.bannerEl.classList.remove('is-leaving');

    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
    }
    this.bannerTimer = window.setTimeout(() => {
      this.bannerTimer = null;
      this.bannerEl.hidden = true;
      this.bannerEl.classList.remove('is-enter-a', 'is-enter-b');
    }, Math.max(400, durationMs));
  }

  public showInterference(kind: InterferenceKind, fromPlayer?: string, durationMs = 2600): void {
    const base = kind === 'glitch' ? '故障干扰!' : '墨污来袭!';
    this.manualInterferenceKind = kind;
    this.manualInterferenceLabel = fromPlayer ? `${base} · ${fromPlayer}` : base;
    this.lastInterfKey = '';

    if (this.manualInterferenceTimer !== null) {
      window.clearTimeout(this.manualInterferenceTimer);
    }
    this.manualInterferenceTimer = window.setTimeout(() => {
      this.manualInterferenceTimer = null;
      this.manualInterferenceKind = null;
      this.manualInterferenceLabel = '';
      this.lastInterfKey = '';
    }, Math.max(400, durationMs));
  }

  public reset(): void {
    this.lastChartRef = null;
    this.chartBranchMap.clear();
    this.lastTitle = '';
    this.lastSection = '';
    this.lastDryInkVisible = false;
    this.lastDryInkGlitch = false;
    this.lastDryInkSevere = false;
    this.lastBranchId = null;
    this.lastFeihuaChar = null;
    this.lastSpeedQ = 100;
    this.lastModsKey = '';
    this.lastMode = null;
    this.lastScore = -1;
    this.lastAccStr = '';
    this.lastCombo = -1;
    this.lastComboVisible = false;
    this.lastP1Score = -1;
    this.lastP1Combo = -1;
    this.lastP2Score = -1;
    this.lastP2Combo = -1;
    this.lastOppKey = '';
    this.lastDuelKey = '';
    this.lastDuelFillQ = -1;
    this.lastInterfKey = '';
    this.lastInterfFillQ = -1;
    this.lastInkStateKey = '';
    this.lastInkFillQ = -1;
    this.lastElapsedSec = -1;
    this.lastDurationSec = -1;
    this.lastProgressQ = -1;
    this.overdriveReady = false;
    this.overdriveActive = false;

    this.dryPillEl.hidden = true;
    this.dryPillEl.textContent = '枯墨';
    this.dryPillEl.classList.remove('is-severe');
    this.branchPillEl.hidden = true;
    this.feihuaPillEl.hidden = true;
    this.speedPillEl.hidden = true;
    this.modSealsEl.hidden = true;
    this.modSealsEl.replaceChildren();
    this.contextRowEl.hidden = true;
    this.coopP1El.hidden = true;
    this.coopP2El.hidden = true;
    this.oppChipEl.hidden = true;
    this.duelBannerEl.hidden = true;
    this.interferenceEl.hidden = true;
    this.bannerEl.hidden = true;

    this.inkwellBtn.hidden = !this.overdriveVisible;
    this.inkwellBtn.classList.remove('is-ready', 'is-active');
    this.inkwellBtn.setAttribute('aria-disabled', 'true');
    this.inkwellFillEl.style.transform = 'scaleX(0)';
    this.inkwellStatusEl.textContent = '0%';
    this.bottomHintEl.textContent = 'ESC 暂停 · R 重开';

    this.comboWrapEl.classList.remove('is-visible', 'is-double', 'is-tier-20', 'is-tier-50');
    this.comboValueEl.classList.remove('pop-a', 'pop-b');
    this.progressFillEl.style.transform = 'scaleX(0)';

    this.clearDoubleHighlight();
    this.hideOverdriveCutin();
    this.clearTimers();
  }

  public triggerDoubleCombo(): void {
    this.comboWrapEl.classList.add('is-double');
    if (this.doubleTimer !== null) {
      window.clearTimeout(this.doubleTimer);
    }
    this.doubleTimer = window.setTimeout(() => {
      this.doubleTimer = null;
      this.comboWrapEl.classList.remove('is-double');
    }, 520);
  }

  public update(snapshot: FrameSnapshot): void {
    if (snapshot.chart !== this.lastChartRef) {
      this.lastChartRef = snapshot.chart;
      this.chartBranchMap = buildChartBranchMap(snapshot.chart);
      this.lastBranchId = null;
    }

    const ink = snapshot.ink ?? DEFAULT_INK_STATE;
    const mode: GameMode = snapshot.mode ?? 'solo';

    const title = snapshot.chart.meta.title;
    if (title !== this.lastTitle) {
      this.lastTitle = title;
      this.titleEl.textContent = title;
    }

    const section = snapshot.sectionLabel;
    if (section !== this.lastSection) {
      this.lastSection = section;
      this.sectionEl.textContent = section;
      this.sectionEl.hidden = section.length === 0;
    }

    // Dry-ink indicator
    const dryVisible = ink.dryInk >= DRY_INK_THRESHOLD;
    const dryGlitch = snapshot.theme === 'glitch';
    const drySevere = ink.dryInk >= DRY_INK_SEVERE;
    if (dryVisible !== this.lastDryInkVisible) {
      this.lastDryInkVisible = dryVisible;
      this.dryPillEl.hidden = !dryVisible;
    }
    if (dryVisible && dryGlitch !== this.lastDryInkGlitch) {
      this.lastDryInkGlitch = dryGlitch;
      this.dryPillEl.textContent = dryGlitch ? '断讯' : '枯墨';
    } else if (dryVisible && this.dryPillEl.textContent === '') {
      this.dryPillEl.textContent = dryGlitch ? '断讯' : '枯墨';
    }
    if (dryVisible && drySevere !== this.lastDryInkSevere) {
      this.lastDryInkSevere = drySevere;
      this.dryPillEl.classList.toggle('is-severe', drySevere);
    }

    // Context pills (branch, feihua, speed, modifiers)
    let contextChanged = false;
    const branchId = ink.activeBranchId ?? null;
    if (branchId !== this.lastBranchId) {
      this.lastBranchId = branchId;
      contextChanged = true;
      if (branchId) {
        this.branchPillEl.textContent = this.resolveBranchLabel(branchId);
        this.branchPillEl.hidden = false;
      } else {
        this.branchPillEl.hidden = true;
      }
    }

    const feihuaChar = ink.feihuaChar ?? null;
    if (feihuaChar !== this.lastFeihuaChar) {
      this.lastFeihuaChar = feihuaChar;
      contextChanged = true;
      if (feihuaChar) {
        this.feihuaPillEl.textContent = `令 · ${feihuaChar}`;
        this.feihuaPillEl.hidden = false;
      } else {
        this.feihuaPillEl.hidden = true;
      }
    }

    const speed = snapshot.speedMultiplier ?? 1;
    const speedQ = Math.round(speed * 100);
    if (speedQ !== this.lastSpeedQ) {
      this.lastSpeedQ = speedQ;
      contextChanged = true;
      if (Math.abs(speedQ - 100) >= 2) {
        this.speedPillEl.textContent = formatSpeed(speed);
        this.speedPillEl.hidden = false;
      } else {
        this.speedPillEl.hidden = true;
      }
    }

    const modifiers = snapshot.modifiers ?? [];
    const modsKey = modifiers.length > 0 ? modifiers.join(',') : '';
    if (modsKey !== this.lastModsKey) {
      this.lastModsKey = modsKey;
      contextChanged = true;
      this.renderModifierSeals(modifiers);
    }

    if (contextChanged) {
      this.contextRowEl.hidden =
        this.branchPillEl.hidden &&
        this.feihuaPillEl.hidden &&
        this.speedPillEl.hidden &&
        this.modSealsEl.hidden;
    }

    // Score & accuracy
    const score = Math.max(0, Math.round(snapshot.stats.score));
    if (score !== this.lastScore) {
      this.lastScore = score;
      this.scoreEl.textContent = score.toLocaleString('en-US');
    }

    const accStr = `${snapshot.stats.accuracy.toFixed(2)}%`;
    if (accStr !== this.lastAccStr) {
      this.lastAccStr = accStr;
      this.accEl.textContent = accStr;
    }

    // Combo
    const combo = snapshot.stats.combo;
    const comboVisible = combo >= 2;
    if (comboVisible !== this.lastComboVisible) {
      this.lastComboVisible = comboVisible;
      this.comboWrapEl.classList.toggle('is-visible', comboVisible);
      if (!comboVisible) {
        this.clearDoubleHighlight();
      }
    }
    if (combo !== this.lastCombo) {
      const increased = combo > this.lastCombo && combo >= 2;
      this.lastCombo = combo;
      if (comboVisible) {
        this.comboValueEl.textContent = String(combo);
        this.comboWrapEl.classList.toggle('is-tier-20', combo >= 20 && combo < 50);
        this.comboWrapEl.classList.toggle('is-tier-50', combo >= 50);
        if (increased) {
          this.popToggle = !this.popToggle;
          this.comboValueEl.classList.toggle('pop-a', this.popToggle);
          this.comboValueEl.classList.toggle('pop-b', !this.popToggle);
        }
      } else {
        this.comboWrapEl.classList.remove('is-tier-20', 'is-tier-50');
      }
    }

    // Mode-specific overlays (Co-op / Duel)
    if (mode !== this.lastMode) {
      this.lastMode = mode;
      const isCoop = mode === 'coop';
      this.coopP1El.hidden = !isCoop;
      this.coopP2El.hidden = !isCoop;
      if (mode !== 'duel') {
        this.oppChipEl.hidden = true;
        this.lastOppKey = '';
      }
    }

    if (mode === 'coop') {
      const p1Score = Math.max(0, Math.round(snapshot.stats.p1Score ?? 0));
      const p1Combo = Math.max(0, Math.round(snapshot.stats.p1Combo ?? 0));
      const p2Score = Math.max(0, Math.round(snapshot.stats.p2Score ?? 0));
      const p2Combo = Math.max(0, Math.round(snapshot.stats.p2Combo ?? 0));

      if (p1Score !== this.lastP1Score) {
        this.lastP1Score = p1Score;
        this.coopP1ScoreEl.textContent = p1Score.toLocaleString('en-US');
      }
      if (p1Combo !== this.lastP1Combo) {
        this.lastP1Combo = p1Combo;
        this.coopP1ComboEl.textContent = p1Combo >= 2 ? `${p1Combo} 连` : '';
      }
      if (p2Score !== this.lastP2Score) {
        this.lastP2Score = p2Score;
        this.coopP2ScoreEl.textContent = p2Score.toLocaleString('en-US');
      }
      if (p2Combo !== this.lastP2Combo) {
        this.lastP2Combo = p2Combo;
        this.coopP2ComboEl.textContent = p2Combo >= 2 ? `${p2Combo} 连` : '';
      }
    } else if (mode === 'duel') {
      this.updateOpponentChip(score);
    }

    // Duel 争词抢夺 banner
    const duel = ink.duelWindow;
    if (duel) {
      const secStr = `${Math.max(0, duel.remainingMs / 1000).toFixed(1)}s`;
      const countStr = duel.claimed ? '已夺魁 ✓' : `${duel.localHits} / ${duel.targetHits}`;
      const duelKey = `${duel.label}|${countStr}|${secStr}|${duel.claimed ? 1 : 0}`;
      if (duelKey !== this.lastDuelKey) {
        this.lastDuelKey = duelKey;
        this.duelBannerEl.hidden = false;
        this.duelBannerEl.classList.toggle('is-claimed', duel.claimed);
        this.duelLabelEl.textContent = duel.label;
        this.duelCountEl.textContent = countStr;
        this.duelTimeEl.textContent = secStr;
      }
      const target = Math.max(1, duel.targetHits);
      const fillRatio = duel.claimed ? 1 : Math.max(0, Math.min(1, duel.localHits / target));
      const fillQ = Math.round(fillRatio * 1000);
      if (fillQ !== this.lastDuelFillQ) {
        this.lastDuelFillQ = fillQ;
        this.duelFillEl.style.transform = `scaleX(${(fillQ / 1000).toFixed(3)})`;
      }
    } else if (this.lastDuelKey !== '') {
      this.lastDuelKey = '';
      this.lastDuelFillQ = -1;
      this.duelBannerEl.hidden = true;
    }

    // Interference flash alert
    const interf = ink.interference;
    if (interf) {
      const text = interf.kind === 'glitch' ? '故障干扰!' : '墨污来袭!';
      const key = `snap|${interf.kind}|${text}`;
      if (key !== this.lastInterfKey) {
        this.lastInterfKey = key;
        this.interferenceEl.dataset.kind = interf.kind;
        this.interferenceTextEl.textContent = text;
        this.interferenceEl.hidden = false;
      }
      const ratio =
        interf.durationMs > 0
          ? Math.max(0, Math.min(1, interf.remainingMs / interf.durationMs))
          : 0;
      const fillQ = Math.round(ratio * 1000);
      if (fillQ !== this.lastInterfFillQ) {
        this.lastInterfFillQ = fillQ;
        this.interferenceFillEl.style.transform = `scaleX(${(fillQ / 1000).toFixed(3)})`;
      }
    } else if (this.manualInterferenceKind) {
      const key = `man|${this.manualInterferenceKind}|${this.manualInterferenceLabel}`;
      if (key !== this.lastInterfKey) {
        this.lastInterfKey = key;
        this.interferenceEl.dataset.kind = this.manualInterferenceKind;
        this.interferenceTextEl.textContent = this.manualInterferenceLabel;
        this.interferenceFillEl.style.transform = 'scaleX(1)';
        this.lastInterfFillQ = 1000;
        this.interferenceEl.hidden = false;
      }
    } else if (this.lastInterfKey !== '') {
      this.lastInterfKey = '';
      this.lastInterfFillQ = -1;
      this.interferenceEl.hidden = true;
    }

    // Overdrive inkwell gauge
    const active = Boolean(ink.overdriveActive);
    const gaugePct = Math.max(0, Math.min(100, (ink.gauge / INK_GAUGE_MAX) * 100));
    const ready = !active && gaugePct >= 100 - 1e-4;
    this.overdriveActive = active;
    this.overdriveReady = ready;

    const statusText = active
      ? '破境中 ×1.5'
      : ready
        ? `${this.lastOverdriveKeyHint} 破境`
        : `${Math.floor(gaugePct)}%`;
    const inkStateKey = `${active ? 'A' : ready ? 'R' : 'C'}|${statusText}`;
    if (inkStateKey !== this.lastInkStateKey) {
      this.lastInkStateKey = inkStateKey;
      this.inkwellBtn.classList.toggle('is-active', active);
      this.inkwellBtn.classList.toggle('is-ready', ready);
      this.inkwellBtn.setAttribute('aria-disabled', String(!ready));
      this.inkwellStatusEl.textContent = statusText;
      this.bottomHintEl.textContent = ready
        ? `${this.lastOverdriveKeyHint} 破境 · ESC 暂停 · R 重开`
        : 'ESC 暂停 · R 重开';
    }

    const inkRatio = active
      ? Math.max(
          0,
          Math.min(1, ink.overdriveRemainingMs / Math.max(1, ink.overdriveDurationMs || OVERDRIVE_DURATION_MS)),
        )
      : gaugePct / 100;
    const inkFillQ = Math.round(inkRatio * 1000);
    if (inkFillQ !== this.lastInkFillQ) {
      this.lastInkFillQ = inkFillQ;
      this.inkwellFillEl.style.transform = `scaleX(${(inkFillQ / 1000).toFixed(3)})`;
    }

    // Progress & clock
    const durationMs = Math.max(0, snapshot.durationMs);
    const clampedTimeMs = Math.max(0, Math.min(durationMs, snapshot.songTimeMs));
    const elapsedSec = Math.floor(clampedTimeMs / 1000);
    if (elapsedSec !== this.lastElapsedSec) {
      this.lastElapsedSec = elapsedSec;
      this.timeNowEl.textContent = formatClock(clampedTimeMs);
    }

    const durationSec = Math.floor(durationMs / 1000);
    if (durationSec !== this.lastDurationSec) {
      this.lastDurationSec = durationSec;
      this.timeTotalEl.textContent = formatClock(durationMs);
    }

    const ratio = durationMs > 0 ? clampedTimeMs / durationMs : 0;
    const progressQ = Math.round(ratio * 2000);
    if (progressQ !== this.lastProgressQ) {
      this.lastProgressQ = progressQ;
      this.progressFillEl.style.transform = `scaleX(${(progressQ / 2000).toFixed(4)})`;
    }
  }

  private updateOpponentChip(localScore: number): void {
    const opp = this.opponent;
    if (!opp) {
      if (this.lastOppKey !== 'none') {
        this.lastOppKey = 'none';
        this.oppChipEl.hidden = true;
      }
      return;
    }
    const oppScore = Math.max(0, Math.round(opp.score));
    const diff = localScore - oppScore;
    const accStr = opp.accuracy !== undefined ? `${opp.accuracy.toFixed(1)}%` : '';
    const key = `${opp.displayName}|${oppScore}|${diff}|${accStr}|${opp.finished ? 1 : 0}`;
    if (key === this.lastOppKey) return;
    this.lastOppKey = key;

    this.oppChipEl.hidden = false;
    this.oppNameEl.textContent = opp.finished ? `${opp.displayName} (完)` : opp.displayName;
    this.oppScoreEl.textContent = oppScore.toLocaleString('en-US');
    this.oppAccEl.textContent = accStr;
    this.oppDiffEl.textContent = diff > 0 ? `+${diff.toLocaleString('en-US')}` : diff === 0 ? '±0' : diff.toLocaleString('en-US');
    this.oppDiffEl.classList.toggle('is-lead', diff > 0);
    this.oppDiffEl.classList.toggle('is-trail', diff < 0);
  }

  private resolveBranchLabel(branchId: string): string {
    const custom = this.customBranchLabels[branchId];
    if (custom) return custom;
    const fromChart = this.chartBranchMap.get(branchId);
    if (fromChart) return fromChart;
    const lowered = branchId.toLowerCase();
    return FALLBACK_BRANCH_LABELS[lowered] ?? branchId;
  }

  private renderModifierSeals(modifiers: readonly ModifierId[]): void {
    this.modSealsEl.replaceChildren();
    let count = 0;
    for (const id of modifiers) {
      const spec = MODIFIER_MAP[id];
      if (!spec) continue;
      const seal = document.createElement('span');
      seal.className = 'hud-mod-seal';
      seal.textContent = spec.sealChar;
      seal.title = spec.name;
      this.modSealsEl.appendChild(seal);
      count += 1;
    }
    this.modSealsEl.hidden = count === 0;
  }

  private clearTimers(): void {
    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    if (this.manualInterferenceTimer !== null) {
      window.clearTimeout(this.manualInterferenceTimer);
      this.manualInterferenceTimer = null;
    }
    this.manualInterferenceKind = null;
    this.manualInterferenceLabel = '';
  }

  public dispose(): void {
    this.clearDoubleHighlight();
    this.hideOverdriveCutin();
    this.clearTimers();
  }

  public clearDoubleHighlight(): void {
    if (this.doubleTimer !== null) {
      window.clearTimeout(this.doubleTimer);
      this.doubleTimer = null;
    }
    this.comboWrapEl.classList.remove('is-double');
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`HudView missing element: ${selector}`);
    }
    return node;
  }
}
