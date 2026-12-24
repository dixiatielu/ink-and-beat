import type { ChartData, GameMode } from '../chart';
import { MODIFIER_MAP, resolveModifierEffects } from '../engine';
import type { ModifierId, ScoreStats } from '../engine';
import { getResultDivaPresentation, getSongVisual } from './divaAssets';

export interface ResultDuelSummary {
  opponentName: string;
  opponentScore: number;
  opponentAccuracy?: number;
  outcome?: 'win' | 'loss' | 'draw';
  localName?: string;
}

export interface ResultDisplayOptions {
  mode?: 'standard' | 'tutorial' | 'story';
  storyContinueLabel?: string;
  passedCount?: number;
  totalSteps?: number;
  gameMode?: GameMode;
  sealText?: string;
  critiqueTitle?: string;
  critiqueDetail?: string;
  videoReady?: boolean;
  showScroll?: boolean;
  feihuaChar?: string | null;
  branchLabels?: Readonly<Record<string, string>>;
  duelSummary?: ResultDuelSummary | null;
}

export interface ResultCallbacks {
  onRestart: () => void;
  onReturnMenu: () => void;
  onStartDemo?: () => void;
  onContinueStory?: () => void;
  onSealChange?: (text: string, canvas: HTMLCanvasElement) => void;
  onExportScroll?: (canvas: HTMLCanvasElement) => void;
  onExportVideo?: () => void;
}

const DEFAULT_SEAL_TEXT = '初墨之印';

const GRADE_CAPTIONS: Record<ScoreStats['grade'], string> = {
  S: '神品',
  A: '妙品',
  B: '佳品',
  C: '初印',
};

const MODE_LABELS: Readonly<Record<GameMode, string>> = {
  solo: '单人',
  medley: '飞花令',
  coop: '双人联句',
  duel: '斗诗对战',
};

const FALLBACK_BRANCH_LABELS: Readonly<Record<string, string>> = {
  shou: '表 · 守',
  guard: '表 · 守',
  po: '里 · 破',
  break: '里 · 破',
};

function sanitizeSealInput(raw: string): string {
  const compact = raw.replace(/\s+/g, '');
  return Array.from(compact).slice(0, 4).join('');
}

function localizeDifficulty(raw: string): string {
  return raw
    .replace(/\beasy\b/gi, '入门')
    .replace(/\bnormal\b/gi, '标准')
    .replace(/\bmaster\b/gi, '大师');
}

function buildFallbackCritique(stats: ScoreStats): { title: string; detail: string } {
  const early = stats.early ?? 0;
  const late = stats.late ?? 0;
  const exact = stats.exact ?? 0;
  const miss = stats.miss ?? 0;
  const hits = early + late + exact;
  if (stats.isAllPerfect) {
    return { title: '神来之笔 · 一气呵成', detail: '字字珠玑，毫厘不差，如天成法帖。' };
  }
  if (stats.totalJudged === 0) {
    return { title: '素笺初展 · 待落首墨', detail: '纸墨已备，静候下一曲挥毫。' };
  }
  if (stats.accuracy < 62 || (hits + miss > 0 && miss / (hits + miss) >= 0.22)) {
    return { title: '残篇断简 · 留白犹存', detail: '偶有断墨失笔，然尺素留白，别具苍古余韵。' };
  }
  if (hits >= 4 && early - late >= Math.max(2, hits * 0.18)) {
    return { title: '锋芒毕露 · 落笔偏急', detail: '气势凌厉，意先于拍；略缓呼吸，则骨肉更匀。' };
  }
  if (hits >= 4 && late - early >= Math.max(2, hits * 0.18)) {
    return { title: '沉稳厚重 · 意在笔后', detail: '蓄势深沉，落毫微迟；稍提笔锋，则神采飞扬。' };
  }
  if (stats.isFullCombo && stats.accuracy >= 92) {
    return { title: '一挥而就 · 气脉贯通', detail: '通篇连绵不断，笔意相承，收放自如。' };
  }
  if (stats.accuracy >= 93) {
    return { title: '气韵生动 · 铁画银钩', detail: '起承转合谨严有度，墨色浓淡皆合律吕。' };
  }
  return { title: '行云流水 · 从容不迫', detail: '快慢得宜，张弛有度，自有一派潇洒风骨。' };
}

function collectChartBranchLabels(chart: ChartData): Map<string, string> {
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

export class ResultView {
  public readonly el: HTMLElement;

  private readonly callbacks: ResultCallbacks;
  private readonly kickerEl: HTMLElement;
  private readonly jacketImgEl: HTMLImageElement;
  private readonly titleEl: HTMLElement;
  private readonly subtitleEl: HTMLElement;
  private readonly badgesRowEl: HTMLElement;
  private readonly ribbonEl: HTMLElement;
  private readonly tagsRowEl: HTMLElement;
  private readonly divaStripEl: HTMLElement;
  private readonly divaImgEl: HTMLImageElement;
  private readonly divaBadgeEl: HTMLElement;
  private readonly divaQuoteEl: HTMLElement;
  private readonly gradeWrapEl: HTMLElement;
  private readonly gradeLetterEl: HTMLElement;
  private readonly gradeCaptionEl: HTMLElement;

  private readonly modeSummaryEl: HTMLElement;

  private readonly scoreEl: HTMLElement;
  private readonly accEl: HTMLElement;
  private readonly maxComboEl: HTMLElement;
  private readonly segPerfectEl: HTMLElement;
  private readonly segGreatEl: HTMLElement;
  private readonly segGoodEl: HTMLElement;
  private readonly segMissEl: HTMLElement;
  private readonly countPerfectEl: HTMLElement;
  private readonly countGreatEl: HTMLElement;
  private readonly countGoodEl: HTMLElement;
  private readonly countMissEl: HTMLElement;

  private readonly timingRowEl: HTMLElement;
  private readonly earlyValEl: HTMLElement;
  private readonly exactValEl: HTMLElement;
  private readonly lateValEl: HTMLElement;
  private readonly meanValEl: HTMLElement;
  private readonly timingSegEarlyEl: HTMLElement;
  private readonly timingSegExactEl: HTMLElement;
  private readonly timingSegLateEl: HTMLElement;

  private readonly scrollSectionEl: HTMLElement;
  private readonly critiqueTitleEl: HTMLElement;
  private readonly critiqueDetailEl: HTMLElement;
  private readonly scrollHeadBtn: HTMLButtonElement;
  private readonly scrollTailBtn: HTMLButtonElement;
  private readonly scrollFrameEl: HTMLElement;
  private readonly scrollCanvas: HTMLCanvasElement;
  private readonly sealInput: HTMLInputElement;
  private readonly restampBtn: HTMLButtonElement;
  private readonly exportScrollBtn: HTMLButtonElement;
  private readonly exportVideoBtn: HTMLButtonElement;

  private readonly actionsEl: HTMLElement;
  private readonly continueStoryBtn: HTMLButtonElement;
  private readonly continueStoryLabelEl: HTMLElement;
  private readonly startDemoBtn: HTMLButtonElement;
  private readonly startDemoLabelEl: HTMLElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly restartLabelEl: HTMLElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly menuLabelEl: HTMLElement;

  private defaultSealText = DEFAULT_SEAL_TEXT;
  private sealComposing = false;
  private lastStats: ScoreStats | null = null;
  private lastIsTutorial = false;
  private scrollRaf1: number | null = null;
  private scrollRaf2: number | null = null;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartScrollLeft = 0;
  private activeDragPointerId: number | null = null;

  constructor(callbacks: ResultCallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('section');
    this.el.className = 'screen result-screen';
    this.el.setAttribute('aria-label', '演奏结算');
    this.el.hidden = true;

    this.el.innerHTML = `
      <div class="editorial-card result-card">
        <span class="card-corners" aria-hidden="true"></span>

        <header class="result-header">
          <div class="result-header-lead">
            <div class="result-jacket-wrap">
              <img class="result-jacket-img" data-role="result-jacket" src="./assets/jacket-moren.png" alt="曲绘封面" draggable="false" />
            </div>
            <div class="result-meta">
              <span class="result-kicker">RESULT · 演武结算</span>
              <h2 class="result-title"></h2>
              <div class="result-subtitle"></div>
              <div class="result-badges-row" hidden>
                <div class="result-ribbon" hidden></div>
                <div class="result-tags" data-role="result-tags" hidden></div>
              </div>
            </div>
          </div>
          <div class="result-grade" data-grade="S" aria-label="评级">
            <span class="result-grade-letter">S</span>
            <span class="result-grade-caption">神品</span>
          </div>
        </header>

        <div class="result-diva-strip" data-role="result-diva" data-mood="celebrate">
          <div class="result-diva-art">
            <span class="result-diva-halo" aria-hidden="true"></span>
            <img class="result-diva-img" data-role="result-diva-img" src="./assets/diva-result-s.png" alt="墨璃结算表情" draggable="false" />
          </div>
          <div class="result-diva-speech">
            <span class="result-diva-badge" data-role="result-diva-badge">墨璃 · 神品礼赞</span>
            <p class="result-diva-quote" data-role="result-diva-quote"></p>
          </div>
        </div>

        <div class="result-mode-summary" data-role="mode-summary" hidden></div>

        <div class="result-stats-band">
          <div class="result-metrics">
            <div class="metric-cell">
              <span class="metric-label">总分 · SCORE</span>
              <span class="metric-value" data-role="score">0</span>
            </div>
            <div class="metric-cell">
              <span class="metric-label">准确率 · ACC</span>
              <span class="metric-value" data-role="acc">0.00%</span>
            </div>
            <div class="metric-cell">
              <span class="metric-label">最大连击 · MAX</span>
              <span class="metric-value" data-role="combo">0</span>
            </div>
          </div>

          <div class="result-breakdown">
            <div class="judge-bar" aria-hidden="true">
              <div class="judge-bar-seg judge-bar-seg--perfect" data-seg="perfect"></div>
              <div class="judge-bar-seg judge-bar-seg--great" data-seg="great"></div>
              <div class="judge-bar-seg judge-bar-seg--good" data-seg="good"></div>
              <div class="judge-bar-seg judge-bar-seg--miss" data-seg="miss"></div>
            </div>

            <div class="judge-grid">
              <div class="judge-card judge-card--perfect">
                <span class="judge-card-label">PERFECT</span>
                <span class="judge-card-count" data-count="perfect">0</span>
              </div>
              <div class="judge-card judge-card--great">
                <span class="judge-card-label">GREAT</span>
                <span class="judge-card-count" data-count="great">0</span>
              </div>
              <div class="judge-card judge-card--good">
                <span class="judge-card-label">GOOD</span>
                <span class="judge-card-count" data-count="good">0</span>
              </div>
              <div class="judge-card judge-card--miss">
                <span class="judge-card-label">MISS</span>
                <span class="judge-card-count" data-count="miss">0</span>
              </div>
            </div>

            <div class="timing-row" data-role="timing-row">
              <div class="timing-bar" aria-hidden="true">
                <div class="timing-bar-seg timing-bar-seg--early" data-tseg="early"></div>
                <div class="timing-bar-seg timing-bar-seg--exact" data-tseg="exact"></div>
                <div class="timing-bar-seg timing-bar-seg--late" data-tseg="late"></div>
              </div>
              <div class="timing-stats">
                <span class="timing-item timing-item--early">EARLY <strong data-role="early-val">0</strong></span>
                <span class="timing-item timing-item--exact">EXACT <strong data-role="exact-val">0</strong></span>
                <span class="timing-item timing-item--late">LATE <strong data-role="late-val">0</strong></span>
                <span class="timing-mean" data-role="mean-val" hidden></span>
              </div>
            </div>
          </div>
        </div>

        <section class="result-scroll-section" data-role="scroll-section" aria-label="演奏书法长卷">
          <div class="scroll-header">
            <div class="critique-badge">
              <span class="critique-tag">笔力判词</span>
              <span class="critique-title" data-role="critique-title">素笺初展 · 待落首墨</span>
              <span class="critique-detail" data-role="critique-detail">纸墨已备，静候下一曲挥毫。</span>
            </div>
            <div class="scroll-nav">
              <span class="scroll-hint">拖动 / 滚轮展卷</span>
              <button type="button" class="btn-link" data-role="scroll-head" title="定位至右侧卷首题字">卷首</button>
              <button type="button" class="btn-link" data-role="scroll-tail" title="定位至左侧落款印章">落款</button>
            </div>
          </div>

          <div class="result-scroll-frame" data-role="scroll-frame" tabindex="0" aria-label="横向滚动预览长卷">
            <canvas class="result-scroll-canvas" data-role="scroll-canvas" width="960" height="540"></canvas>
          </div>

          <div class="scroll-toolbar">
            <div class="seal-editor">
              <label class="seal-editor-label" for="result-seal-input">落款印章</label>
              <input
                id="result-seal-input"
                class="seal-input"
                type="text"
                maxlength="4"
                data-role="seal-input"
                placeholder="初墨之印"
                autocomplete="off"
                spellcheck="false"
              />
              <button type="button" class="btn btn--compact" data-role="restamp-seal">重新落印</button>
            </div>
            <div class="scroll-exports">
              <button type="button" class="btn btn--compact" data-role="export-scroll">导出长卷 PNG</button>
              <button type="button" class="btn btn--compact" data-role="export-video" hidden disabled>导出 PV 录像</button>
            </div>
          </div>
        </section>

        <footer class="result-actions">
          <button type="button" class="btn btn--primary" data-role="continue-story" hidden>
            <span data-role="continue-story-label">继续剧情 ▸</span>
          </button>
          <button type="button" class="btn btn--primary" data-role="start-demo" hidden>
            <span data-role="start-demo-label">开始《墨刃惊鸿》 ▸</span>
          </button>
          <button type="button" class="btn btn--primary" data-role="restart">
            <span data-role="restart-label">再来一局</span>
            <kbd class="kbd kbd--subtle">R</kbd>
          </button>
          <button type="button" class="btn" data-role="menu">
            <span data-role="menu-label">返回主页</span>
          </button>
        </footer>
      </div>
    `;

    this.kickerEl = this.query<HTMLElement>('.result-kicker');
    this.jacketImgEl = this.query<HTMLImageElement>('[data-role="result-jacket"]');
    this.titleEl = this.query<HTMLElement>('.result-title');
    this.subtitleEl = this.query<HTMLElement>('.result-subtitle');
    this.badgesRowEl = this.query<HTMLElement>('.result-badges-row');
    this.ribbonEl = this.query<HTMLElement>('.result-ribbon');
    this.tagsRowEl = this.query<HTMLElement>('[data-role="result-tags"]');
    this.divaStripEl = this.query<HTMLElement>('[data-role="result-diva"]');
    this.divaImgEl = this.query<HTMLImageElement>('[data-role="result-diva-img"]');
    this.divaBadgeEl = this.query<HTMLElement>('[data-role="result-diva-badge"]');
    this.divaQuoteEl = this.query<HTMLElement>('[data-role="result-diva-quote"]');
    this.gradeWrapEl = this.query<HTMLElement>('.result-grade');
    this.gradeLetterEl = this.query<HTMLElement>('.result-grade-letter');
    this.gradeCaptionEl = this.query<HTMLElement>('.result-grade-caption');
    this.modeSummaryEl = this.query<HTMLElement>('[data-role="mode-summary"]');

    this.scoreEl = this.query<HTMLElement>('[data-role="score"]');
    this.accEl = this.query<HTMLElement>('[data-role="acc"]');
    this.maxComboEl = this.query<HTMLElement>('[data-role="combo"]');
    this.segPerfectEl = this.query<HTMLElement>('[data-seg="perfect"]');
    this.segGreatEl = this.query<HTMLElement>('[data-seg="great"]');
    this.segGoodEl = this.query<HTMLElement>('[data-seg="good"]');
    this.segMissEl = this.query<HTMLElement>('[data-seg="miss"]');
    this.countPerfectEl = this.query<HTMLElement>('[data-count="perfect"]');
    this.countGreatEl = this.query<HTMLElement>('[data-count="great"]');
    this.countGoodEl = this.query<HTMLElement>('[data-count="good"]');
    this.countMissEl = this.query<HTMLElement>('[data-count="miss"]');

    this.timingRowEl = this.query<HTMLElement>('[data-role="timing-row"]');
    this.earlyValEl = this.query<HTMLElement>('[data-role="early-val"]');
    this.exactValEl = this.query<HTMLElement>('[data-role="exact-val"]');
    this.lateValEl = this.query<HTMLElement>('[data-role="late-val"]');
    this.meanValEl = this.query<HTMLElement>('[data-role="mean-val"]');
    this.timingSegEarlyEl = this.query<HTMLElement>('[data-tseg="early"]');
    this.timingSegExactEl = this.query<HTMLElement>('[data-tseg="exact"]');
    this.timingSegLateEl = this.query<HTMLElement>('[data-tseg="late"]');

    this.scrollSectionEl = this.query<HTMLElement>('[data-role="scroll-section"]');
    this.critiqueTitleEl = this.query<HTMLElement>('[data-role="critique-title"]');
    this.critiqueDetailEl = this.query<HTMLElement>('[data-role="critique-detail"]');
    this.scrollHeadBtn = this.query<HTMLButtonElement>('[data-role="scroll-head"]');
    this.scrollTailBtn = this.query<HTMLButtonElement>('[data-role="scroll-tail"]');
    this.scrollFrameEl = this.query<HTMLElement>('[data-role="scroll-frame"]');
    this.scrollCanvas = this.query<HTMLCanvasElement>('[data-role="scroll-canvas"]');
    this.sealInput = this.query<HTMLInputElement>('[data-role="seal-input"]');
    this.restampBtn = this.query<HTMLButtonElement>('[data-role="restamp-seal"]');
    this.exportScrollBtn = this.query<HTMLButtonElement>('[data-role="export-scroll"]');
    this.exportVideoBtn = this.query<HTMLButtonElement>('[data-role="export-video"]');

    this.actionsEl = this.query<HTMLElement>('.result-actions');
    this.continueStoryBtn = this.query<HTMLButtonElement>('[data-role="continue-story"]');
    this.continueStoryLabelEl = this.query<HTMLElement>('[data-role="continue-story-label"]');
    this.startDemoBtn = this.query<HTMLButtonElement>('[data-role="start-demo"]');
    this.startDemoLabelEl = this.query<HTMLElement>('[data-role="start-demo-label"]');
    this.restartBtn = this.query<HTMLButtonElement>('[data-role="restart"]');
    this.restartLabelEl = this.query<HTMLElement>('[data-role="restart-label"]');
    this.menuBtn = this.query<HTMLButtonElement>('[data-role="menu"]');
    this.menuLabelEl = this.query<HTMLElement>('[data-role="menu-label"]');

    this.sealInput.value = this.defaultSealText;
    this.exportScrollBtn.disabled = !callbacks.onExportScroll;
    this.restampBtn.disabled = !callbacks.onSealChange;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.continueStoryBtn.addEventListener('click', () => {
      this.continueStoryBtn.blur();
      this.callbacks.onContinueStory?.();
    });

    this.startDemoBtn.addEventListener('click', () => {
      this.startDemoBtn.blur();
      this.callbacks.onStartDemo?.();
    });

    this.restartBtn.addEventListener('click', () => {
      this.restartBtn.blur();
      this.callbacks.onRestart();
    });

    this.menuBtn.addEventListener('click', () => {
      this.menuBtn.blur();
      this.callbacks.onReturnMenu();
    });

    this.scrollHeadBtn.addEventListener('click', () => this.scrollToOpening(true));
    this.scrollTailBtn.addEventListener('click', () => this.scrollToColophon(true));

    // Prevent typing 'R' or 'Space' inside seal input from triggering game hotkeys
    this.sealInput.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter' && !this.sealComposing) {
        this.emitSealChange(true);
      }
    });
    this.sealInput.addEventListener('keyup', (event) => event.stopPropagation());
    this.sealInput.addEventListener('compositionstart', () => {
      this.sealComposing = true;
    });
    this.sealInput.addEventListener('compositionend', () => {
      this.sealComposing = false;
      this.emitSealChange(false);
    });
    this.sealInput.addEventListener('input', () => {
      if (this.sealComposing) return;
      this.emitSealChange(false);
    });

    this.restampBtn.addEventListener('click', () => {
      this.restampBtn.blur();
      this.emitSealChange(true);
    });

    this.exportScrollBtn.addEventListener('click', () => {
      this.exportScrollBtn.blur();
      this.callbacks.onExportScroll?.(this.scrollCanvas);
    });

    this.exportVideoBtn.addEventListener('click', () => {
      this.exportVideoBtn.blur();
      this.callbacks.onExportVideo?.();
    });

    // Drag-to-scroll on calligraphy handscroll viewport
    this.scrollFrameEl.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      this.isDragging = true;
      this.activeDragPointerId = event.pointerId;
      this.dragStartX = event.clientX;
      this.dragStartScrollLeft = this.scrollFrameEl.scrollLeft;
      this.scrollFrameEl.classList.add('is-dragging');
      try {
        this.scrollFrameEl.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
    });
    this.scrollFrameEl.addEventListener('pointermove', (event) => {
      if (!this.isDragging || event.pointerId !== this.activeDragPointerId) return;
      const dx = event.clientX - this.dragStartX;
      this.scrollFrameEl.scrollLeft = this.dragStartScrollLeft - dx;
    });
    const endDrag = (event: PointerEvent): void => {
      if (!this.isDragging || event.pointerId !== this.activeDragPointerId) return;
      this.isDragging = false;
      this.activeDragPointerId = null;
      this.scrollFrameEl.classList.remove('is-dragging');
      try {
        this.scrollFrameEl.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore release errors
      }
    };
    this.scrollFrameEl.addEventListener('pointerup', endDrag);
    this.scrollFrameEl.addEventListener('pointercancel', endDrag);

    // Map vertical wheel scrolling over the scroll preview to horizontal handscroll panning
    this.scrollFrameEl.addEventListener(
      'wheel',
      (event) => {
        const canScrollX = this.scrollFrameEl.scrollWidth > this.scrollFrameEl.clientWidth + 1;
        if (!canScrollX) return;
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
          event.preventDefault();
          this.scrollFrameEl.scrollLeft += event.deltaY;
        }
      },
      { passive: false },
    );
  }

  private emitSealChange(focusColophon: boolean): void {
    const cleaned = sanitizeSealInput(this.sealInput.value);
    if (this.sealInput.value !== cleaned && cleaned.length > 0) {
      this.sealInput.value = cleaned;
    }
    const effective = cleaned.length > 0 ? cleaned : this.defaultSealText;
    this.callbacks.onSealChange?.(effective, this.scrollCanvas);
    if (focusColophon) {
      this.scrollToColophon(true);
    }
  }

  public setVisible(visible: boolean): void {
    this.el.hidden = !visible;
    if (visible && !this.scrollSectionEl.hidden) {
      this.scheduleScrollToOpening();
    } else if (!visible) {
      this.cancelPendingScroll();
    }
  }

  public getScrollCanvas(): HTMLCanvasElement {
    return this.scrollCanvas;
  }

  public setCritique(title: string, detail: string): void {
    this.critiqueTitleEl.textContent = title;
    this.critiqueDetailEl.textContent = detail;
  }

  public setSealText(text: string): void {
    const cleaned = sanitizeSealInput(text) || DEFAULT_SEAL_TEXT;
    this.defaultSealText = cleaned;
    this.sealInput.value = cleaned;
    this.sealInput.placeholder = cleaned;
  }

  public setVideoReady(ready: boolean, label = '导出 PV 录像'): void {
    const canExport = Boolean(ready && this.callbacks.onExportVideo);
    this.exportVideoBtn.hidden = !canExport;
    this.exportVideoBtn.disabled = !canExport;
    this.exportVideoBtn.textContent = label;
  }

  public setExportingVideo(exporting: boolean): void {
    this.exportVideoBtn.disabled = exporting;
    this.exportVideoBtn.textContent = exporting ? '正在导出…' : '导出 PV 录像';
  }

  /** Traditional Chinese handscrolls begin on the right side (title header). */
  public scrollToOpening(smooth = false): void {
    const maxLeft = Math.max(0, this.scrollFrameEl.scrollWidth - this.scrollFrameEl.clientWidth);
    if (smooth && typeof this.scrollFrameEl.scrollTo === 'function') {
      this.scrollFrameEl.scrollTo({ left: maxLeft, behavior: 'smooth' });
    } else {
      this.scrollFrameEl.scrollLeft = maxLeft;
    }
  }

  /** Colophon and custom vermilion seal live on the left side of the handscroll. */
  public scrollToColophon(smooth = true): void {
    if (smooth && typeof this.scrollFrameEl.scrollTo === 'function') {
      this.scrollFrameEl.scrollTo({ left: 0, behavior: 'smooth' });
    } else {
      this.scrollFrameEl.scrollLeft = 0;
    }
  }

  private scheduleScrollToOpening(): void {
    this.cancelPendingScroll();
    this.scrollRaf1 = window.requestAnimationFrame(() => {
      this.scrollRaf1 = null;
      this.scrollRaf2 = window.requestAnimationFrame(() => {
        this.scrollRaf2 = null;
        this.scrollToOpening(false);
      });
    });
  }

  private cancelPendingScroll(): void {
    if (this.scrollRaf1 !== null) {
      window.cancelAnimationFrame(this.scrollRaf1);
      this.scrollRaf1 = null;
    }
    if (this.scrollRaf2 !== null) {
      window.cancelAnimationFrame(this.scrollRaf2);
      this.scrollRaf2 = null;
    }
  }

  public setDemoLoading(loading: boolean): void {
    this.startDemoBtn.disabled = loading;
    this.startDemoLabelEl.textContent = loading ? '加载中…' : '开始《墨刃惊鸿》 ▸';
  }

  /** Updates only the duel summary strip without touching seal input, scroll position, or canvas. */
  public setDuelSummary(summary: ResultDuelSummary | undefined): void {
    if (!summary || !this.lastStats || this.lastIsTutorial) {
      this.modeSummaryEl.replaceChildren();
      this.modeSummaryEl.className = 'result-mode-summary';
      this.modeSummaryEl.hidden = true;
      return;
    }
    this.renderModeSummary('duel', this.lastStats, summary);
  }

  public showResult(
    chart: ChartData,
    stats: ScoreStats,
    autoplay = false,
    options?: ResultDisplayOptions,
  ): void {
    const isTutorial = options?.mode === 'tutorial';
    const isStory = options?.mode === 'story';
    this.lastStats = stats;
    this.lastIsTutorial = isTutorial;
    const failed = Boolean(stats.failed);
    const gameMode: GameMode = options?.gameMode ?? stats.mode ?? 'solo';

    this.kickerEl.textContent = isTutorial
      ? 'TUTORIAL COMPLETE · 入门结业'
      : isStory
        ? 'STORY STAGE · 乐卷演奏完成'
        : failed
          ? 'FAILED · 演奏中止'
          : 'RESULT · 演武结算';
    this.titleEl.textContent = `《${chart.meta.title}》`;

    // Jacket cover thumbnail
    const songVis = getSongVisual(chart.meta.synthTrackId ?? chart.meta.id);
    this.jacketImgEl.src = songVis.jacket;
    this.jacketImgEl.alt = `《${chart.meta.title}》曲绘封面`;

    // Moli expression differential & vocaloid voicebank commentary
    const passedTutorial = isTutorial
      ? (options?.passedCount ?? 0) >= (options?.totalSteps ?? 9)
      : true;
    const divaPres = getResultDivaPresentation({
      grade: stats.grade,
      isAllPerfect: stats.isAllPerfect,
      isFullCombo: stats.isFullCombo,
      failed,
      isTutorial,
      passedTutorial,
    });
    this.divaStripEl.dataset.mood = divaPres.mood;
    this.divaImgEl.src = divaPres.sprite;
    this.divaBadgeEl.textContent = divaPres.badge;
    this.divaQuoteEl.textContent = divaPres.quote;

    if (isTutorial) {
      const passed = options?.passedCount ?? 0;
      const totalSteps = options?.totalSteps ?? 9;
      const summaryText =
        passed >= totalSteps ? '已掌握全部音符与玩法' : '可随时从主页重温未完成章节';
      const parts = [`已完成 ${passed} / ${totalSteps} 节`, summaryText];
      if (autoplay) parts.push('AUTO 演示');
      this.subtitleEl.textContent = parts.join(' · ');
    } else {
      const subParts: string[] = [];
      if (chart.meta.subtitle) subParts.push(chart.meta.subtitle);
      else if (chart.meta.artist) subParts.push(chart.meta.artist);
      if (chart.meta.difficulty) subParts.push(localizeDifficulty(chart.meta.difficulty));
      if (gameMode !== 'solo') {
        subParts.push(
          gameMode === 'medley' && options?.feihuaChar
            ? `飞花令「${options.feihuaChar}」`
            : MODE_LABELS[gameMode],
        );
      }
      if (autoplay) subParts.push('AUTO 演示');
      this.subtitleEl.textContent = subParts.join(' · ') || `${chart.meta.bpm} BPM`;
    }

    this.continueStoryBtn.hidden = !isStory;
    this.continueStoryLabelEl.textContent = options?.storyContinueLabel ?? '继续剧情 ▸';
    this.startDemoBtn.hidden = !isTutorial;
    this.actionsEl.classList.toggle('is-triple', isTutorial || isStory);
    this.restartBtn.classList.toggle('btn--primary', !isTutorial && !isStory);
    this.restartLabelEl.textContent = isTutorial ? '再练一遍' : isStory ? '重奏本曲' : '再来一局';
    this.menuLabelEl.textContent = isStory ? '返回章节录' : '返回主页';
    this.setDemoLoading(false);

    // Ribbon (AP / FC / Failed)
    this.ribbonEl.classList.remove('result-ribbon--ap', 'result-ribbon--fc', 'result-ribbon--fail');
    if (failed) {
      this.ribbonEl.textContent = '✕ 演奏中止';
      this.ribbonEl.classList.add('result-ribbon--fail');
      this.ribbonEl.hidden = false;
    } else if (stats.isAllPerfect) {
      this.ribbonEl.textContent = '★ ALL PERFECT';
      this.ribbonEl.classList.add('result-ribbon--ap');
      this.ribbonEl.hidden = false;
    } else if (stats.isFullCombo) {
      this.ribbonEl.textContent = '◆ FULL COMBO';
      this.ribbonEl.classList.add('result-ribbon--fc');
      this.ribbonEl.hidden = false;
    } else {
      this.ribbonEl.hidden = true;
    }

    // Chosen branches, modifiers, overdrive tags
    this.renderTags(chart, stats, options);
    this.badgesRowEl.hidden = this.ribbonEl.hidden && this.tagsRowEl.hidden;

    // Grade seal
    this.gradeWrapEl.dataset.failed = failed ? 'true' : 'false';
    if (isTutorial && stats.totalJudged === 0) {
      this.gradeWrapEl.dataset.grade = 'A';
      this.gradeWrapEl.setAttribute('aria-label', '结业');
      this.gradeLetterEl.textContent = '通';
      this.gradeCaptionEl.textContent = '结业';
    } else if (failed) {
      this.gradeWrapEl.dataset.grade = stats.grade;
      this.gradeWrapEl.setAttribute('aria-label', '演奏中止');
      this.gradeLetterEl.textContent = '断';
      this.gradeCaptionEl.textContent = '止步';
    } else {
      this.gradeWrapEl.dataset.grade = stats.grade;
      this.gradeWrapEl.setAttribute('aria-label', `评级 ${stats.grade}`);
      this.gradeLetterEl.textContent = stats.grade;
      this.gradeCaptionEl.textContent = GRADE_CAPTIONS[stats.grade];
    }

    // Co-op / Duel summary strip
    this.renderModeSummary(isTutorial ? 'solo' : gameMode, stats, options?.duelSummary ?? null);

    // Primary metrics
    this.scoreEl.textContent = Math.max(0, Math.round(stats.score)).toLocaleString('en-US');
    this.accEl.textContent = `${stats.accuracy.toFixed(2)}%`;
    this.maxComboEl.textContent = String(stats.maxCombo);

    // Judgement counts & bar
    this.countPerfectEl.textContent = String(stats.perfect);
    this.countGreatEl.textContent = String(stats.great);
    this.countGoodEl.textContent = String(stats.good);
    this.countMissEl.textContent = String(stats.miss);

    const total = stats.perfect + stats.great + stats.good + stats.miss;
    this.setSegment(this.segPerfectEl, stats.perfect, total);
    this.setSegment(this.segGreatEl, stats.great, total);
    this.setSegment(this.segGoodEl, stats.good, total);
    this.setSegment(this.segMissEl, stats.miss, total);

    // Timing distribution readout (guarded for v1 tutorial stats)
    const early = Math.max(0, stats.early ?? 0);
    const exact = Math.max(0, stats.exact ?? 0);
    const late = Math.max(0, stats.late ?? 0);
    const timingTotal = early + exact + late;
    this.earlyValEl.textContent = String(early);
    this.exactValEl.textContent = String(exact);
    this.lateValEl.textContent = String(late);
    this.setSegment(this.timingSegEarlyEl, early, timingTotal);
    this.setSegment(this.timingSegExactEl, exact, timingTotal);
    this.setSegment(this.timingSegLateEl, late, timingTotal);

    const mean = stats.meanDeltaMs;
    if (typeof mean === 'number' && Number.isFinite(mean) && timingTotal > 0) {
      const sign = mean > 0.05 ? '+' : '';
      this.meanValEl.textContent = `均值 ${sign}${mean.toFixed(1)} ms`;
      this.meanValEl.hidden = false;
    } else {
      this.meanValEl.hidden = true;
    }
    this.timingRowEl.hidden =
      isTutorial && stats.early === undefined && stats.exact === undefined && stats.late === undefined;

    // Calligraphy Scroll showcase
    const showScroll = options?.showScroll ?? !isTutorial;
    this.scrollSectionEl.hidden = !showScroll;
    if (showScroll) {
      if (options?.sealText !== undefined) {
        this.setSealText(options.sealText);
      }
      if (options?.critiqueTitle) {
        this.setCritique(options.critiqueTitle, options.critiqueDetail ?? '');
      } else {
        const fb = buildFallbackCritique(stats);
        this.setCritique(fb.title, fb.detail);
      }
      this.setVideoReady(Boolean(options?.videoReady));
      this.scheduleScrollToOpening();
    } else {
      this.setVideoReady(false);
    }
  }

  private renderTags(
    chart: ChartData,
    stats: ScoreStats,
    options?: ResultDisplayOptions,
  ): void {
    this.tagsRowEl.replaceChildren();
    const chartBranches = collectChartBranchLabels(chart);
    const chosenBranches = stats.chosenBranches ?? [];
    for (const id of chosenBranches) {
      const label =
        options?.branchLabels?.[id] ??
        chartBranches.get(id) ??
        FALLBACK_BRANCH_LABELS[id.toLowerCase()] ??
        id;
      const chip = document.createElement('span');
      chip.className = 'result-tag result-tag--branch';
      chip.textContent = `择字 · ${label}`;
      this.tagsRowEl.appendChild(chip);
    }

    const odCount = stats.overdriveCount ?? 0;
    if (odCount > 0) {
      const chip = document.createElement('span');
      chip.className = 'result-tag result-tag--od';
      chip.textContent = `破境 ×${odCount}`;
      this.tagsRowEl.appendChild(chip);
    }

    const modifiers: readonly ModifierId[] = stats.modifiers ?? [];
    const validMods: ModifierId[] = [];
    for (const id of modifiers) {
      const spec = MODIFIER_MAP[id];
      if (!spec) continue;
      validMods.push(id);
      const seal = document.createElement('span');
      seal.className = 'result-tag result-tag--mod';
      seal.textContent = spec.name;
      seal.title = `${spec.name} · ${spec.subtitle}`;
      this.tagsRowEl.appendChild(seal);
    }

    const mult =
      stats.scoreMultiplier ??
      (validMods.length > 0 ? resolveModifierEffects(validMods).scoreMultiplier : 1);
    if (Math.abs(mult - 1) >= 0.005) {
      const chip = document.createElement('span');
      chip.className = 'result-tag result-tag--mult';
      chip.textContent = `${mult.toFixed(2)}×`;
      this.tagsRowEl.appendChild(chip);
    }

    this.tagsRowEl.hidden = this.tagsRowEl.childElementCount === 0;
  }

  private renderModeSummary(
    gameMode: GameMode,
    stats: ScoreStats,
    duel: ResultDuelSummary | null,
  ): void {
    this.modeSummaryEl.replaceChildren();
    this.modeSummaryEl.className = 'result-mode-summary';

    if (gameMode === 'coop') {
      this.modeSummaryEl.classList.add('result-mode-summary--coop');
      const p1Score = Math.max(0, Math.round(stats.p1Score ?? 0));
      const p1Combo = Math.max(0, Math.round(stats.p1Combo ?? 0));
      const p2Score = Math.max(0, Math.round(stats.p2Score ?? 0));
      const p2Combo = Math.max(0, Math.round(stats.p2Combo ?? 0));
      const sum = Math.max(1, p1Score + p2Score);
      const p1Pct = Math.round((p1Score / sum) * 100);

      const p1 = this.createSideSummary('P1 · 青墨', p1Score, `连击 ${p1Combo}`, 'is-p1');
      const mid = document.createElement('div');
      mid.className = 'coop-summary-mid';
      const title = document.createElement('span');
      title.className = 'coop-summary-label';
      title.textContent = '双人联句贡献';
      const bar = document.createElement('div');
      bar.className = 'coop-summary-bar';
      const fill = document.createElement('div');
      fill.className = 'coop-summary-fill';
      fill.style.width = `${p1Score === 0 && p2Score === 0 ? 50 : p1Pct}%`;
      bar.appendChild(fill);
      mid.append(title, bar);
      const p2 = this.createSideSummary('P2 · 朱砂', p2Score, `连击 ${p2Combo}`, 'is-p2');

      this.modeSummaryEl.append(p1, mid, p2);
      this.modeSummaryEl.hidden = false;
      return;
    }

    if (gameMode === 'duel' && duel) {
      this.modeSummaryEl.classList.add('result-mode-summary--duel');
      const localScore = Math.max(0, Math.round(stats.score));
      const oppScore = Math.max(0, Math.round(duel.opponentScore));
      const outcome =
        duel.outcome ?? (localScore > oppScore ? 'win' : localScore < oppScore ? 'loss' : 'draw');
      const diff = localScore - oppScore;

      const left = this.createSideSummary(
        duel.localName?.trim() || '本方',
        localScore,
        `${stats.accuracy.toFixed(2)}%`,
        outcome === 'win' ? 'is-winner' : '',
      );

      const center = document.createElement('div');
      center.className = `duel-outcome duel-outcome--${outcome}`;
      const badge = document.createElement('span');
      badge.className = 'duel-outcome-badge';
      badge.textContent =
        outcome === 'win' ? '胜 · 夺魁' : outcome === 'loss' ? '负 · 惜败' : '平 · 旗鼓相当';
      const diffEl = document.createElement('span');
      diffEl.className = 'duel-outcome-diff';
      diffEl.textContent =
        diff > 0 ? `+${diff.toLocaleString('en-US')}` : diff === 0 ? '±0' : diff.toLocaleString('en-US');
      center.append(badge, diffEl);

      const right = this.createSideSummary(
        duel.opponentName,
        oppScore,
        duel.opponentAccuracy !== undefined ? `${duel.opponentAccuracy.toFixed(2)}%` : '对手',
        outcome === 'loss' ? 'is-winner' : '',
      );

      this.modeSummaryEl.append(left, center, right);
      this.modeSummaryEl.hidden = false;
      return;
    }

    this.modeSummaryEl.hidden = true;
  }

  private createSideSummary(
    name: string,
    score: number,
    meta: string,
    extraClass: string,
  ): HTMLElement {
    const box = document.createElement('div');
    box.className = `summary-side ${extraClass}`.trim();
    const n = document.createElement('span');
    n.className = 'summary-side-name';
    n.textContent = name;
    const s = document.createElement('span');
    s.className = 'summary-side-score';
    s.textContent = score.toLocaleString('en-US');
    const m = document.createElement('span');
    m.className = 'summary-side-meta';
    m.textContent = meta;
    box.append(n, s, m);
    return box;
  }

  private setSegment(el: HTMLElement, count: number, total: number): void {
    if (total <= 0 || count <= 0) {
      el.style.width = '0%';
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.style.width = `${((count / total) * 100).toFixed(2)}%`;
  }

  public dispose(): void {
    this.cancelPendingScroll();
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`ResultView missing element: ${selector}`);
    }
    return node;
  }
}
