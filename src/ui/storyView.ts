import type { ChartDifficulty, ThemeId } from '../chart';
import {
  STORY_BACKDROPS,
  STORY_CHAPTERS,
  STORY_ENDINGS,
  buildEpilogueLines,
  buildPostSongLines,
  computeResonanceTotals,
  findBranchInfo,
  getChapterBranchTrail,
  getNextStoryChapterId,
  preloadStoryAssets,
} from '../story';
import type {
  StoryBackdropId,
  StoryBgmId,
  StoryBranchInfo,
  StoryChapterId,
  StoryChapterSpec,
  StoryChoiceOption,
  StoryEndingId,
  StoryFxCue,
  StoryLine,
  StoryLogEntry,
  StoryPostSongContext,
  StoryProgress,
  StoryResonanceDelta,
  StorySpriteAnim,
  StorySpriteId,
} from '../story';
import { DIVA_PROFILE, getSongVisual } from './divaAssets';

export interface StoryViewCallbacks {
  onExitToMenu: () => void;
  onThemeChange: (theme: ThemeId) => void;
  onBgmChange: (bgm: StoryBgmId, theme: ThemeId) => void;
  onPlaySfx: (kind: string, theme: ThemeId) => void;
  onDialogueChoice: (choiceId: string, optionId: string, delta?: StoryResonanceDelta) => void;
  onChapterStoryComplete: (chapterId: StoryChapterId) => void;
  onStartStage: (chapterId: StoryChapterId, difficulty: ChartDifficulty) => void;
  onSkipStageWithBranch: (chapterId: StoryChapterId, branchId: string) => void;
  onEndingComplete: (endingId: StoryEndingId) => void;
  onDifficultyChange: (difficulty: ChartDifficulty) => void;
  onResetProgress: () => void;
}

type StoryScreenMode = 'hub' | 'vn';
type StoryHubTab = 'chapters' | 'gallery';
type StorySceneKind = 'pre' | 'post' | 'epilogue';

const DIFFICULTY_LABELS: Readonly<Record<ChartDifficulty, string>> = {
  easy: '入门',
  normal: '标准',
  master: '大师',
};

const SPRITE_URLS: Readonly<Record<Exclude<StorySpriteId, 'none'>, string>> = {
  ink: DIVA_PROFILE.sprites.ink,
  glitch: DIVA_PROFILE.sprites.glitch,
  resultS: DIVA_PROFILE.sprites.resultS,
  resultCheer: DIVA_PROFILE.sprites.resultCheer,
};

const TYPEWRITER_CHAR_MS = 24;
const AUTO_ADVANCE_BASE_MS = 1400;
const AUTO_ADVANCE_PER_CHAR_MS = 45;

export class StoryView {
  public readonly el: HTMLElement;

  private readonly callbacks: StoryViewCallbacks;

  private progress: StoryProgress;
  private screenMode: StoryScreenMode = 'hub';
  private hubTab: StoryHubTab = 'chapters';
  private visible = false;
  private currentTheme: ThemeId = 'ink';

  // Active VN playback state
  private activeChapterId: StoryChapterId = 'prologue';
  private activeSceneKind: StorySceneKind = 'pre';
  private activeEndingId: StoryEndingId | null = null;
  private lineQueue: StoryLine[] = [];
  private lineCursor = -1;
  private currentLine: StoryLine | null = null;
  private fullText = '';
  private revealedChars = 0;
  private typingTimer: number | null = null;
  private autoTimer: number | null = null;
  private autoPlay = false;
  private uiHidden = false;
  private logOpen = false;
  private awaitingChoice = false;
  private bridgeVisible = false;
  private endingCardVisible = false;
  private skipChooserOpen = false;
  private resetArmed = false;
  private resetTimer: number | null = null;
  private activeBackdropId: StoryBackdropId | null = null;
  private activeBgSlot: 0 | 1 = 0;
  private activeSpriteId: StorySpriteId = 'none';
  private activeBgm: StoryBgmId = 'none';
  private fxTimer: number | null = null;
  private stageShakeTimer: number | null = null;
  private logEntries: StoryLogEntry[] = [];
  private lightboxBackdrop: StoryBackdropId | null = null;

  // Hub DOM refs
  private readonly hubEl: HTMLElement;
  private readonly hubInkMeterEl: HTMLElement;
  private readonly hubGlitchMeterEl: HTMLElement;
  private readonly hubResonanceLabelEl: HTMLElement;
  private readonly hubEndingsCountEl: HTMLElement;
  private readonly hubTabChaptersBtn: HTMLButtonElement;
  private readonly hubTabGalleryBtn: HTMLButtonElement;
  private readonly hubChaptersPane: HTMLElement;
  private readonly hubGalleryPane: HTMLElement;
  private readonly hubChaptersGrid: HTMLElement;
  private readonly hubGalleryGrid: HTMLElement;
  private readonly hubContinueBtn: HTMLButtonElement;
  private readonly hubContinueLabelEl: HTMLElement;
  private readonly hubResetBtn: HTMLButtonElement;
  private readonly hubBackBtn: HTMLButtonElement;
  private readonly hubDiffButtons = new Map<ChartDifficulty, HTMLButtonElement>();

  // VN DOM refs
  private readonly vnEl: HTMLElement;
  private readonly bgFallbackEl: HTMLElement;
  private readonly bgLayers: readonly [HTMLImageElement, HTMLImageElement];
  private readonly atmosphereEl: HTMLElement;
  private readonly fxOverlayEl: HTMLElement;
  private readonly spriteStageEl: HTMLElement;
  private readonly spriteImgEl: HTMLImageElement;
  private readonly cgBannerEl: HTMLElement;
  private readonly cgBannerKickerEl: HTMLElement;
  private readonly cgBannerTitleEl: HTMLElement;
  private readonly cgBannerSubEl: HTMLElement;
  private readonly vnTopBarEl: HTMLElement;
  private readonly vnChapterPillEl: HTMLElement;
  private readonly vnLocationEl: HTMLElement;
  private readonly vnProgressEl: HTMLElement;
  private readonly vnAutoBtn: HTMLButtonElement;
  private readonly vnLogBtn: HTMLButtonElement;
  private readonly vnHideBtn: HTMLButtonElement;
  private readonly vnSkipBtn: HTMLButtonElement;
  private readonly vnMapBtn: HTMLButtonElement;
  private readonly vnDialogueDockEl: HTMLElement;
  private readonly vnSpeakerRowEl: HTMLElement;
  private readonly vnSpeakerNameEl: HTMLElement;
  private readonly vnSpeakerTagEl: HTMLElement;
  private readonly vnTextEl: HTMLElement;
  private readonly vnAdvanceHintEl: HTMLElement;
  private readonly vnChoicesEl: HTMLElement;
  private readonly vnBridgeEl: HTMLElement;
  private readonly vnEndingEl: HTMLElement;
  private readonly vnLogModalEl: HTMLElement;
  private readonly vnLogListEl: HTMLElement;
  private readonly vnLogCloseBtn: HTMLButtonElement;
  private readonly vnRestoreHintEl: HTMLElement;

  // Lightbox DOM refs
  private readonly lightboxEl: HTMLElement;
  private readonly lightboxImgEl: HTMLImageElement;
  private readonly lightboxKickerEl: HTMLElement;
  private readonly lightboxTitleEl: HTMLElement;
  private readonly lightboxQuoteEl: HTMLElement;
  private readonly lightboxCloseBtn: HTMLButtonElement;

  constructor(callbacks: StoryViewCallbacks, initialProgress: StoryProgress) {
    this.callbacks = callbacks;
    this.progress = initialProgress;

    this.el = document.createElement('section');
    this.el.className = 'screen story-screen';
    this.el.setAttribute('aria-label', '剧情模式 · 墨韵双境录');
    this.el.hidden = true;

    this.el.innerHTML = `
      <!-- 1. Story Hub (Chapters + Gallery) -->
      <div class="story-hub" data-role="hub">
        <div class="editorial-card story-hub-shell">
          <span class="card-corners" aria-hidden="true"></span>

          <header class="story-hub-header">
            <div class="story-hub-title-group">
              <div class="story-hub-eyebrow">
                <span class="story-hub-eyebrow-rule" aria-hidden="true"></span>
                <span>INK &amp; BEAT CHRONICLE // 剧情物语</span>
              </div>
              <div class="story-hub-title-row">
                <h2 class="story-hub-title">墨韵双境录</h2>
                <span class="story-hub-seal" aria-hidden="true">卷</span>
              </div>
              <p class="story-hub-sub">伴随歌姬墨璃穿越三首乐卷，以曲中「择字分歧」决定她的双境归宿。</p>
            </div>

            <div class="story-hub-status">
              <div class="story-resonance-card">
                <div class="story-resonance-head">
                  <span>双境共鸣</span>
                  <span class="story-resonance-label" data-role="res-label">初墨未定</span>
                </div>
                <div class="story-resonance-bar" aria-hidden="true">
                  <span class="story-res-ink" data-role="res-ink" style="width: 50%"></span>
                  <span class="story-res-glitch" data-role="res-glitch" style="width: 50%"></span>
                </div>
                <div class="story-resonance-legend">
                  <span>水墨心印</span>
                  <span>星虹声频</span>
                </div>
              </div>

              <div class="story-hub-header-actions">
                <div class="story-diff-group" role="group" aria-label="剧情演奏难度">
                  <span class="story-diff-label">演奏难度</span>
                  <button type="button" class="diff-pill" data-story-diff="easy">入门</button>
                  <button type="button" class="diff-pill" data-story-diff="normal">标准</button>
                  <button type="button" class="diff-pill" data-story-diff="master">大师</button>
                </div>
                <button type="button" class="btn btn--primary btn--compact" data-role="hub-continue">
                  <span data-role="hub-continue-label">开始序章 ▸</span>
                </button>
                <button type="button" class="btn btn--ghost btn--compact" data-role="hub-back">
                  <span>返回主页</span>
                </button>
              </div>
            </div>
          </header>

          <div class="story-hub-nav">
            <div class="story-hub-tabs" role="tablist">
              <button type="button" class="story-hub-tab is-active" role="tab" aria-selected="true" data-hub-tab="chapters">
                <span>章节卷轴</span>
                <span class="story-hub-tab-en">CHAPTERS</span>
              </button>
              <button type="button" class="story-hub-tab" role="tab" aria-selected="false" data-hub-tab="gallery">
                <span>结局绘卷</span>
                <span class="story-hub-tab-badge" data-role="endings-count">0/3</span>
              </button>
            </div>
            <button type="button" class="btn-link story-reset-btn" data-role="hub-reset">重置剧情进度</button>
          </div>

          <div class="story-hub-body">
            <div class="story-chapters-pane" data-role="chapters-pane">
              <div class="story-chapters-grid" data-role="chapters-grid"></div>
            </div>
            <div class="story-gallery-pane" data-role="gallery-pane" hidden>
              <div class="story-gallery-grid" data-role="gallery-grid"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- 2. Fullscreen AVG Visual Novel Stage -->
      <div class="story-vn" data-role="vn" hidden>
        <div class="story-bg-stack" aria-hidden="true">
          <div class="story-bg-fallback" data-role="bg-fallback"></div>
          <img class="story-bg-img" data-role="bg-img-0" alt="" draggable="false" />
          <img class="story-bg-img" data-role="bg-img-1" alt="" draggable="false" />
          <div class="story-bg-vignette"></div>
          <div class="story-atmosphere" data-role="atmosphere"></div>
          <div class="story-fx-overlay" data-role="fx-overlay"></div>
        </div>

        <div class="story-sprite-stage" data-role="sprite-stage" data-pos="center">
          <img class="story-sprite-img" data-role="sprite-img" alt="墨璃立绘" draggable="false" />
        </div>

        <div class="story-cg-banner" data-role="cg-banner" hidden>
          <span class="story-cg-kicker" data-role="cg-kicker"></span>
          <h3 class="story-cg-title" data-role="cg-title"></h3>
          <p class="story-cg-sub" data-role="cg-sub"></p>
        </div>

        <header class="story-vn-topbar" data-role="vn-topbar">
          <div class="story-vn-meta">
            <span class="story-vn-pill" data-role="vn-chapter-pill">序 · 研墨初醒</span>
            <span class="story-vn-loc" data-role="vn-loc"></span>
            <span class="story-vn-progress" data-role="vn-progress">1 / 1</span>
          </div>
          <div class="story-vn-controls">
            <button type="button" class="story-ctrl-btn" data-role="vn-auto" aria-pressed="false" title="自动播放 (A)">自动</button>
            <button type="button" class="story-ctrl-btn" data-role="vn-log" title="对话记录 (L)">记录</button>
            <button type="button" class="story-ctrl-btn" data-role="vn-hide" title="隐藏界面 (H)">藏幕</button>
            <button type="button" class="story-ctrl-btn" data-role="vn-skip" title="跳过当前段落">跳过</button>
            <button type="button" class="story-ctrl-btn story-ctrl-btn--map" data-role="vn-map" title="返回章节录 (ESC)">章节录</button>
          </div>
        </header>

        <div class="story-choices-overlay" data-role="vn-choices" hidden></div>

        <div class="story-dialogue-dock" data-role="vn-dialogue-dock">
          <div class="editorial-card story-dialogue-box" data-role="vn-dialogue-box">
            <span class="card-corners" aria-hidden="true"></span>
            <div class="story-speaker-row" data-role="vn-speaker-row">
              <span class="story-speaker-name" data-role="vn-speaker-name">墨璃</span>
              <span class="story-speaker-tag" data-role="vn-speaker-tag"></span>
            </div>
            <p class="story-dialogue-text" data-role="vn-text"></p>
            <div class="story-dialogue-footer">
              <span class="story-key-hint">点击画面或按 <kbd class="kbd kbd--subtle">Space</kbd> / <kbd class="kbd kbd--subtle">Enter</kbd> 继续</span>
              <span class="story-advance-caret" data-role="vn-advance" aria-hidden="true">▾</span>
            </div>
          </div>
        </div>

        <div class="story-restore-hint" data-role="vn-restore-hint" hidden>点击任意位置或按 H 恢复界面</div>

        <div class="story-overlay-center" data-role="vn-bridge" hidden></div>
        <div class="story-overlay-center" data-role="vn-ending" hidden></div>

        <div class="story-log-modal" data-role="vn-log-modal" hidden role="dialog" aria-modal="true" aria-label="对话记录">
          <div class="editorial-card story-log-card">
            <span class="card-corners" aria-hidden="true"></span>
            <div class="story-log-header">
              <div>
                <span class="story-log-kicker">DIALOGUE LOG</span>
                <h3 class="story-log-title">词句回溯</h3>
              </div>
              <button type="button" class="btn btn--compact" data-role="vn-log-close">关闭</button>
            </div>
            <div class="story-log-list" data-role="vn-log-list"></div>
          </div>
        </div>
      </div>

      <!-- 3. Fullscreen CG Gallery Lightbox -->
      <div class="story-lightbox" data-role="lightbox" hidden role="dialog" aria-modal="true" aria-label="结局绘卷鉴赏">
        <div class="story-lightbox-backdrop" data-role="lightbox-close-area"></div>
        <figure class="story-lightbox-frame">
          <img class="story-lightbox-img" data-role="lightbox-img" alt="结局 CG" draggable="false" />
          <figcaption class="story-lightbox-caption">
            <div>
              <span class="story-lightbox-kicker" data-role="lightbox-kicker"></span>
              <strong class="story-lightbox-title" data-role="lightbox-title"></strong>
              <p class="story-lightbox-quote" data-role="lightbox-quote"></p>
            </div>
            <button type="button" class="btn btn--compact" data-role="lightbox-close">关闭鉴赏</button>
          </figcaption>
        </figure>
      </div>
    `;

    // Hub refs
    this.hubEl = this.query('[data-role="hub"]');
    this.hubInkMeterEl = this.query('[data-role="res-ink"]');
    this.hubGlitchMeterEl = this.query('[data-role="res-glitch"]');
    this.hubResonanceLabelEl = this.query('[data-role="res-label"]');
    this.hubEndingsCountEl = this.query('[data-role="endings-count"]');
    this.hubTabChaptersBtn = this.query('[data-hub-tab="chapters"]');
    this.hubTabGalleryBtn = this.query('[data-hub-tab="gallery"]');
    this.hubChaptersPane = this.query('[data-role="chapters-pane"]');
    this.hubGalleryPane = this.query('[data-role="gallery-pane"]');
    this.hubChaptersGrid = this.query('[data-role="chapters-grid"]');
    this.hubGalleryGrid = this.query('[data-role="gallery-grid"]');
    this.hubContinueBtn = this.query('[data-role="hub-continue"]');
    this.hubContinueLabelEl = this.query('[data-role="hub-continue-label"]');
    this.hubResetBtn = this.query('[data-role="hub-reset"]');
    this.hubBackBtn = this.query('[data-role="hub-back"]');
    for (const diff of ['easy', 'normal', 'master'] as const) {
      this.hubDiffButtons.set(diff, this.query(`[data-story-diff="${diff}"]`));
    }

    // VN refs
    this.vnEl = this.query('[data-role="vn"]');
    this.bgFallbackEl = this.query('[data-role="bg-fallback"]');
    this.bgLayers = [
      this.query<HTMLImageElement>('[data-role="bg-img-0"]'),
      this.query<HTMLImageElement>('[data-role="bg-img-1"]'),
    ];
    this.atmosphereEl = this.query('[data-role="atmosphere"]');
    this.fxOverlayEl = this.query('[data-role="fx-overlay"]');
    this.spriteStageEl = this.query('[data-role="sprite-stage"]');
    this.spriteImgEl = this.query('[data-role="sprite-img"]');
    this.cgBannerEl = this.query('[data-role="cg-banner"]');
    this.cgBannerKickerEl = this.query('[data-role="cg-kicker"]');
    this.cgBannerTitleEl = this.query('[data-role="cg-title"]');
    this.cgBannerSubEl = this.query('[data-role="cg-sub"]');
    this.vnTopBarEl = this.query('[data-role="vn-topbar"]');
    this.vnChapterPillEl = this.query('[data-role="vn-chapter-pill"]');
    this.vnLocationEl = this.query('[data-role="vn-loc"]');
    this.vnProgressEl = this.query('[data-role="vn-progress"]');
    this.vnAutoBtn = this.query('[data-role="vn-auto"]');
    this.vnLogBtn = this.query('[data-role="vn-log"]');
    this.vnHideBtn = this.query('[data-role="vn-hide"]');
    this.vnSkipBtn = this.query('[data-role="vn-skip"]');
    this.vnMapBtn = this.query('[data-role="vn-map"]');
    this.vnDialogueDockEl = this.query('[data-role="vn-dialogue-dock"]');
    this.vnSpeakerRowEl = this.query('[data-role="vn-speaker-row"]');
    this.vnSpeakerNameEl = this.query('[data-role="vn-speaker-name"]');
    this.vnSpeakerTagEl = this.query('[data-role="vn-speaker-tag"]');
    this.vnTextEl = this.query('[data-role="vn-text"]');
    this.vnAdvanceHintEl = this.query('[data-role="vn-advance"]');
    this.vnChoicesEl = this.query('[data-role="vn-choices"]');
    this.vnBridgeEl = this.query('[data-role="vn-bridge"]');
    this.vnEndingEl = this.query('[data-role="vn-ending"]');
    this.vnLogModalEl = this.query('[data-role="vn-log-modal"]');
    this.vnLogListEl = this.query('[data-role="vn-log-list"]');
    this.vnLogCloseBtn = this.query('[data-role="vn-log-close"]');
    this.vnRestoreHintEl = this.query('[data-role="vn-restore-hint"]');

    // Lightbox refs
    this.lightboxEl = this.query('[data-role="lightbox"]');
    this.lightboxImgEl = this.query('[data-role="lightbox-img"]');
    this.lightboxKickerEl = this.query('[data-role="lightbox-kicker"]');
    this.lightboxTitleEl = this.query('[data-role="lightbox-title"]');
    this.lightboxQuoteEl = this.query('[data-role="lightbox-quote"]');
    this.lightboxCloseBtn = this.query('[data-role="lightbox-close"]');

    this.bindEvents();
    this.renderHub();
  }

  private bindEvents(): void {
    // Graceful image fallback if an asset is still unavailable
    for (const img of this.bgLayers) {
      img.addEventListener('load', () => {
        img.classList.add('is-loaded');
      });
      img.addEventListener('error', () => {
        img.classList.remove('is-loaded');
      });
    }

    this.hubBackBtn.addEventListener('click', () => {
      this.hubBackBtn.blur();
      this.callbacks.onExitToMenu();
    });

    this.hubContinueBtn.addEventListener('click', () => {
      this.hubContinueBtn.blur();
      const nextId = getNextStoryChapterId(this.progress);
      this.openChapter(nextId);
    });

    this.hubTabChaptersBtn.addEventListener('click', () => this.setHubTab('chapters'));
    this.hubTabGalleryBtn.addEventListener('click', () => this.setHubTab('gallery'));

    for (const [diff, btn] of this.hubDiffButtons) {
      btn.addEventListener('click', () => {
        if (this.progress.preferredDifficulty === diff) return;
        this.callbacks.onDifficultyChange(diff);
      });
    }

    this.hubResetBtn.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.hubResetBtn.textContent = '再次点击确认重置';
        this.hubResetBtn.classList.add('is-armed');
        if (this.resetTimer !== null) window.clearTimeout(this.resetTimer);
        this.resetTimer = window.setTimeout(() => {
          this.resetArmed = false;
          this.hubResetBtn.textContent = '重置剧情进度';
          this.hubResetBtn.classList.remove('is-armed');
        }, 3200);
        return;
      }
      this.clearResetArm();
      this.callbacks.onResetProgress();
    });

    // VN click to advance (on stage or dialogue box, ignoring buttons/modals)
    this.vnEl.addEventListener('click', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (this.uiHidden) {
        this.setUiHidden(false);
        return;
      }
      if (
        this.logOpen ||
        this.bridgeVisible ||
        this.endingCardVisible ||
        this.awaitingChoice ||
        this.lightboxBackdrop !== null
      ) {
        return;
      }
      if (target.closest('button') || target.closest('.story-vn-topbar')) {
        return;
      }
      this.advanceLine();
    });

    this.vnAutoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setAutoPlay(!this.autoPlay);
    });

    this.vnLogBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setLogOpen(!this.logOpen);
    });

    this.vnLogCloseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setLogOpen(false);
    });

    this.vnLogModalEl.addEventListener('click', (e) => {
      if (e.target === this.vnLogModalEl) {
        this.setLogOpen(false);
      }
    });

    this.vnHideBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setUiHidden(!this.uiHidden);
    });

    this.vnSkipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skipCurrentSegment();
    });

    this.vnMapBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onPlaySfx('ui', this.currentTheme);
      this.showHub(this.progress);
    });

    this.lightboxCloseBtn.addEventListener('click', () => this.closeLightbox());
    this.query('[data-role="lightbox-close-area"]').addEventListener('click', () =>
      this.closeLightbox(),
    );

    window.addEventListener('keydown', this.handleKeyDown);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    this.clearTimers();
    this.clearResetArm();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.el.hidden = !visible;
    if (visible) {
      preloadStoryAssets();
    } else {
      this.clearTimers();
      this.closeLightbox();
      this.setLogOpen(false);
      this.setUiHidden(false);
      this.setAutoPlay(false);
    }
  }

  public setProgress(progress: StoryProgress): void {
    this.progress = progress;
    if (this.screenMode === 'hub') {
      this.renderHub();
    } else if (this.bridgeVisible) {
      this.renderStageBridge();
    } else if (this.endingCardVisible && this.activeEndingId) {
      this.renderEndingCard(this.activeEndingId);
    }
  }

  public showHub(progress?: StoryProgress, tab?: StoryHubTab): void {
    if (progress) this.progress = progress;
    if (tab) this.hubTab = tab;
    this.clearTimers();
    this.setAutoPlay(false);
    this.setLogOpen(false);
    this.setUiHidden(false);
    this.closeLightbox();
    this.awaitingChoice = false;
    this.bridgeVisible = false;
    this.endingCardVisible = false;
    this.screenMode = 'hub';
    this.hubEl.hidden = false;
    this.vnEl.hidden = true;
    this.vnBridgeEl.hidden = true;
    this.vnEndingEl.hidden = true;
    this.vnChoicesEl.hidden = true;
    this.cgBannerEl.hidden = true;

    const hubTheme: ThemeId =
      this.progress.glitchResonance > this.progress.inkResonance + 1 ? 'glitch' : 'ink';
    this.applySceneTheme(hubTheme);
    this.applySceneBgm(hubTheme === 'glitch' ? 'saibo' : 'chixia', hubTheme);
    this.renderHub();
  }

  public openChapter(chapterId: StoryChapterId): void {
    if (chapterId === 'epilogue') {
      this.startEpilogue(this.progress);
      return;
    }
    const spec = STORY_CHAPTERS.find((c) => c.id === chapterId);
    if (!spec) return;
    this.startScene(chapterId, 'pre', [...spec.preLines], null);
  }

  public startPostSongScene(chapterId: StoryChapterId, context: StoryPostSongContext): void {
    const lines = buildPostSongLines(chapterId, context);
    if (lines.length === 0) {
      this.showHub(this.progress);
      return;
    }
    this.startScene(chapterId, 'post', lines, null);
  }

  public startEpilogue(progress: StoryProgress, forcedEnding?: StoryEndingId): void {
    this.progress = progress;
    const { endingId, lines } = buildEpilogueLines(progress, forcedEnding);
    this.startScene('epilogue', 'epilogue', lines, endingId);
  }

  public isInVisualNovel(): boolean {
    return this.visible && this.screenMode === 'vn';
  }

  // ---------- Hub Rendering ----------
  private setHubTab(tab: StoryHubTab): void {
    this.hubTab = tab;
    this.callbacks.onPlaySfx('ui', this.currentTheme);
    this.hubTabChaptersBtn.classList.toggle('is-active', tab === 'chapters');
    this.hubTabChaptersBtn.setAttribute('aria-selected', String(tab === 'chapters'));
    this.hubTabGalleryBtn.classList.toggle('is-active', tab === 'gallery');
    this.hubTabGalleryBtn.setAttribute('aria-selected', String(tab === 'gallery'));
    this.hubChaptersPane.hidden = tab !== 'chapters';
    this.hubGalleryPane.hidden = tab !== 'gallery';
  }

  private renderHub(): void {
    const { ink, glitch } = computeResonanceTotals(this.progress);
    const total = ink + glitch;
    const inkPct = total > 0 ? Math.round((ink / total) * 100) : 50;
    const glitchPct = 100 - inkPct;
    this.hubInkMeterEl.style.width = `${inkPct}%`;
    this.hubGlitchMeterEl.style.width = `${glitchPct}%`;

    if (total === 0) {
      this.hubResonanceLabelEl.textContent = '初墨未定';
    } else if (ink > 0 && glitch > 0) {
      this.hubResonanceLabelEl.textContent = `双境交织 · 墨 ${ink} / 星 ${glitch}`;
    } else if (ink > glitch) {
      this.hubResonanceLabelEl.textContent = `水墨倾心 · 墨 ${ink}`;
    } else {
      this.hubResonanceLabelEl.textContent = `星虹共振 · 星 ${glitch}`;
    }

    this.hubEndingsCountEl.textContent = `${this.progress.unlockedEndings.length}/3`;

    for (const [diff, btn] of this.hubDiffButtons) {
      const active = this.progress.preferredDifficulty === diff;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    const nextId = getNextStoryChapterId(this.progress);
    const nextSpec = STORY_CHAPTERS.find((c) => c.id === nextId) ?? STORY_CHAPTERS[0]!;
    if (!this.progress.chapters.prologue?.completed) {
      this.hubContinueLabelEl.textContent = '开启序章 · 研墨初醒 ▸';
    } else if (nextId === 'epilogue' && this.progress.unlockedEndings.length > 0) {
      this.hubContinueLabelEl.textContent = '重温终章 · 字里行间 ▸';
    } else {
      this.hubContinueLabelEl.textContent = `继续第${nextSpec.numeral}章 · ${nextSpec.title.split(' · ')[0]} ▸`;
    }

    this.hubTabChaptersBtn.classList.toggle('is-active', this.hubTab === 'chapters');
    this.hubTabChaptersBtn.setAttribute('aria-selected', String(this.hubTab === 'chapters'));
    this.hubTabGalleryBtn.classList.toggle('is-active', this.hubTab === 'gallery');
    this.hubTabGalleryBtn.setAttribute('aria-selected', String(this.hubTab === 'gallery'));
    this.hubChaptersPane.hidden = this.hubTab !== 'chapters';
    this.hubGalleryPane.hidden = this.hubTab !== 'gallery';

    this.renderChaptersGrid();
    this.renderGalleryGrid();
  }

  private renderChaptersGrid(): void {
    this.hubChaptersGrid.replaceChildren();

    for (const ch of STORY_CHAPTERS) {
      const unlocked = ch.index <= this.progress.unlockedChapterIndex;
      const rec = this.progress.chapters[ch.id];
      const completed = Boolean(rec?.completed);
      const branch = findBranchInfo(ch.id, rec?.chosenBranchId);
      const backdrop = STORY_BACKDROPS[ch.backdrop];

      const card = document.createElement('article');
      card.className = 'story-chapter-card';
      card.dataset.themeHint = ch.theme;
      card.classList.toggle('is-locked', !unlocked);
      card.classList.toggle('is-completed', completed);

      const thumb = document.createElement('div');
      thumb.className = 'story-chapter-thumb';
      thumb.style.backgroundImage = backdrop.fallbackGradient;

      const img = document.createElement('img');
      img.className = 'story-chapter-thumb-img';
      img.src = backdrop.url;
      img.alt = ch.title;
      img.draggable = false;
      img.addEventListener('error', () => {
        img.hidden = true;
      });
      thumb.appendChild(img);

      const seal = document.createElement('span');
      seal.className = 'story-chapter-numeral';
      seal.textContent = ch.numeral;
      thumb.appendChild(seal);

      if (completed) {
        const stamp = document.createElement('span');
        stamp.className = 'story-chapter-stamp';
        stamp.textContent = ch.songId ? '已奏' : ch.id === 'epilogue' ? '已终' : '已阅';
        thumb.appendChild(stamp);
      } else if (!unlocked) {
        const lock = document.createElement('span');
        lock.className = 'story-chapter-lock';
        lock.textContent = '封印未启';
        thumb.appendChild(lock);
      }

      const body = document.createElement('div');
      body.className = 'story-chapter-body';

      const codeRow = document.createElement('div');
      codeRow.className = 'story-chapter-code-row';
      const code = document.createElement('span');
      code.className = 'story-chapter-code';
      code.textContent = ch.chapterCode;
      codeRow.appendChild(code);

      if (ch.songTitle) {
        const songPill = document.createElement('span');
        songPill.className = 'story-chapter-song-pill';
        songPill.textContent = `♪ 《${ch.songTitle}》`;
        codeRow.appendChild(songPill);
      }

      const title = document.createElement('h3');
      title.className = 'story-chapter-title';
      title.textContent = ch.title;

      const summary = document.createElement('p');
      summary.className = 'story-chapter-summary';
      summary.textContent = unlocked ? ch.summary : '完成上一章后即可揭开此卷封印。';

      const foot = document.createElement('div');
      foot.className = 'story-chapter-foot';

      const badges = document.createElement('div');
      badges.className = 'story-chapter-badges';
      if (branch) {
        const bPill = document.createElement('span');
        bPill.className = `story-branch-pill is-${branch.realm}`;
        bPill.textContent = `择「${branch.char}」· ${branch.label}`;
        badges.appendChild(bPill);
      }
      if (rec?.bestGrade) {
        const gPill = document.createElement('span');
        gPill.className = 'story-grade-pill';
        gPill.textContent = `最佳 ${rec.bestGrade}`;
        badges.appendChild(gPill);
      }
      if (ch.id === 'epilogue' && this.progress.unlockedEndings.length > 0) {
        const ePill = document.createElement('span');
        ePill.className = 'story-grade-pill';
        ePill.textContent = `已解锁 ${this.progress.unlockedEndings.length}/3 结局`;
        badges.appendChild(ePill);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = unlocked && !completed ? 'btn btn--primary btn--compact' : 'btn btn--compact';
      btn.disabled = !unlocked;
      btn.textContent = !unlocked
        ? '尚未解锁'
        : completed
          ? ch.id === 'epilogue'
            ? '再观终章 ▸'
            : '重温本章 ▸'
          : ch.id === 'epilogue'
            ? '揭晓终章 ▸'
            : '展开此卷 ▸';
      btn.addEventListener('click', () => {
        btn.blur();
        this.callbacks.onPlaySfx('ui', ch.theme);
        this.openChapter(ch.id);
      });

      foot.append(badges, btn);
      body.append(codeRow, title, summary, foot);
      card.append(thumb, body);
      this.hubChaptersGrid.appendChild(card);
    }
  }

  private renderGalleryGrid(): void {
    this.hubGalleryGrid.replaceChildren();
    const order: readonly StoryEndingId[] = ['true', 'ink', 'glitch'];

    for (const id of order) {
      const ending = STORY_ENDINGS[id];
      const unlocked = this.progress.unlockedEndings.includes(id);
      const backdrop = STORY_BACKDROPS[ending.backdrop];

      const card = document.createElement('article');
      card.className = 'story-gallery-card';
      card.classList.toggle('is-locked', !unlocked);

      const media = document.createElement('div');
      media.className = 'story-gallery-media';
      media.style.backgroundImage = backdrop.fallbackGradient;

      if (unlocked) {
        const img = document.createElement('img');
        img.className = 'story-gallery-img';
        img.src = backdrop.url;
        img.alt = ending.title;
        img.draggable = false;
        img.addEventListener('error', () => {
          img.hidden = true;
        });
        media.appendChild(img);
        media.addEventListener('click', () => this.openLightbox(id));
      } else {
        const veil = document.createElement('div');
        veil.className = 'story-gallery-veil';
        veil.innerHTML = `<span class="story-gallery-lock-seal">封</span><span>尚未收录此结局绘卷</span>`;
        media.appendChild(veil);
      }

      const info = document.createElement('div');
      info.className = 'story-gallery-info';

      const top = document.createElement('div');
      top.className = 'story-gallery-top';
      top.innerHTML = `<span class="story-gallery-code">${ending.code}</span><span class="story-gallery-badge is-${ending.theme}">${ending.badge}</span>`;

      const title = document.createElement('h3');
      title.className = 'story-gallery-title';
      title.textContent = unlocked ? `《${ending.title}》` : '《？？？》';

      const desc = document.createElement('p');
      desc.className = 'story-gallery-desc';
      desc.textContent = unlocked ? ending.epigraph : `解锁提示：${ending.unlockHint}`;

      const actions = document.createElement('div');
      actions.className = 'story-gallery-actions';
      if (unlocked) {
        const viewBtn = document.createElement('button');
        viewBtn.type = 'button';
        viewBtn.className = 'btn btn--primary btn--compact';
        viewBtn.textContent = '全屏鉴赏';
        viewBtn.addEventListener('click', () => this.openLightbox(id));

        const replayBtn = document.createElement('button');
        replayBtn.type = 'button';
        replayBtn.className = 'btn btn--compact';
        replayBtn.textContent = '重温终章 ▸';
        replayBtn.addEventListener('click', () => this.startEpilogue(this.progress, id));

        actions.append(viewBtn, replayBtn);
      }

      info.append(top, title, desc, actions);
      card.append(media, info);
      this.hubGalleryGrid.appendChild(card);
    }
  }

  private openLightbox(endingId: StoryEndingId): void {
    const ending = STORY_ENDINGS[endingId];
    const asset = STORY_BACKDROPS[ending.backdrop];
    this.lightboxBackdrop = ending.backdrop;
    this.lightboxImgEl.src = asset.url;
    this.lightboxImgEl.alt = ending.title;
    this.lightboxKickerEl.textContent = `${ending.code} · ${ending.badge}`;
    this.lightboxTitleEl.textContent = `《${ending.title}》`;
    this.lightboxQuoteEl.textContent = ending.epigraph;
    this.lightboxEl.hidden = false;
    this.callbacks.onPlaySfx('ui', ending.theme);
  }

  private closeLightbox(): void {
    this.lightboxBackdrop = null;
    this.lightboxEl.hidden = true;
  }

  // ---------- Visual Novel Stage Playback ----------
  private startScene(
    chapterId: StoryChapterId,
    kind: StorySceneKind,
    lines: StoryLine[],
    endingId: StoryEndingId | null,
  ): void {
    this.clearTimers();
    this.screenMode = 'vn';
    this.activeChapterId = chapterId;
    this.activeSceneKind = kind;
    this.activeEndingId = endingId;
    this.lineQueue = [...lines];
    this.lineCursor = -1;
    this.currentLine = null;
    this.logEntries = [];
    this.awaitingChoice = false;
    this.bridgeVisible = false;
    this.endingCardVisible = false;
    this.skipChooserOpen = false;
    this.setAutoPlay(false);
    this.setLogOpen(false);
    this.setUiHidden(false);

    this.hubEl.hidden = true;
    this.vnEl.hidden = false;
    this.vnBridgeEl.hidden = true;
    this.vnEndingEl.hidden = true;
    this.vnChoicesEl.hidden = true;
    this.cgBannerEl.hidden = true;
    this.vnDialogueDockEl.hidden = false;

    const spec = this.getChapterSpec(chapterId);
    const phaseLabel =
      kind === 'epilogue'
        ? '终章'
        : spec.songId
          ? kind === 'pre'
            ? '前篇'
            : '后篇'
          : '全篇';
    this.vnChapterPillEl.textContent = `${spec.numeral} · ${spec.title} · ${phaseLabel}`;

    this.activeBackdropId = null;
    this.activeSpriteId = 'none';
    this.spriteImgEl.classList.remove('is-visible');

    this.showNextLine();
  }

  private showNextLine(): void {
    this.clearTimers();
    this.awaitingChoice = false;
    this.vnChoicesEl.hidden = true;

    const nextIdx = this.lineCursor + 1;
    if (nextIdx >= this.lineQueue.length) {
      this.handleSceneEnd();
      return;
    }

    this.lineCursor = nextIdx;
    const line = this.lineQueue[nextIdx]!;
    this.currentLine = line;

    // Theme
    if (line.theme) {
      this.applySceneTheme(line.theme);
    }

    // Backdrop
    if (line.backdrop && line.backdrop !== this.activeBackdropId) {
      this.applyBackdrop(line.backdrop);
    }

    // BGM
    if (line.bgm !== undefined) {
      this.applySceneBgm(line.bgm, line.theme ?? this.currentTheme);
    }

    // Sprite
    if (line.sprite !== undefined) {
      this.applySprite(line.sprite, line.spriteAnim ?? 'idle', line.spritePos ?? 'center');
    } else if (line.spriteAnim && this.activeSpriteId !== 'none') {
      this.triggerSpriteAnim(line.spriteAnim);
    }

    // FX & SFX
    if (line.fx && line.fx !== 'none') {
      this.triggerFx(line.fx);
    }
    if (line.sfx) {
      this.callbacks.onPlaySfx(line.sfx, line.theme ?? this.currentTheme);
    }

    // CG Banner
    if (line.cgBanner) {
      this.cgBannerKickerEl.textContent = line.cgBanner.kicker;
      this.cgBannerTitleEl.textContent = `《${line.cgBanner.title}》`;
      this.cgBannerSubEl.textContent = line.cgBanner.subtitle;
      this.cgBannerEl.hidden = false;
      this.cgBannerEl.classList.remove('is-animating');
      void this.cgBannerEl.offsetWidth;
      this.cgBannerEl.classList.add('is-animating');
    } else if (this.activeBackdropId && !STORY_BACKDROPS[this.activeBackdropId]?.isCg) {
      this.cgBannerEl.hidden = true;
    }

    // Speaker & Text
    this.vnProgressEl.textContent = `${this.lineCursor + 1} / ${this.lineQueue.length}`;
    this.vnDialogueDockEl.dataset.roleType = line.speakerRole ?? 'diva';
    if (line.speakerRole === 'narrator') {
      this.vnSpeakerRowEl.hidden = true;
    } else {
      this.vnSpeakerRowEl.hidden = false;
      this.vnSpeakerNameEl.textContent = line.speaker;
      this.vnSpeakerTagEl.textContent = line.speakerTag ?? '';
      this.vnSpeakerTagEl.hidden = !line.speakerTag;
    }

    this.logEntries.push({
      speaker: line.speaker,
      speakerRole: line.speakerRole,
      text: line.text,
    });

    this.startTypewriter(line.text);
  }

  private startTypewriter(text: string): void {
    this.fullText = text;
    this.revealedChars = 0;
    this.vnTextEl.textContent = '';
    this.vnAdvanceHintEl.classList.remove('is-ready');

    const chars = Array.from(text);
    const step = (): void => {
      if (this.revealedChars >= chars.length) {
        this.finishTypewriter();
        return;
      }
      this.revealedChars += 1;
      this.vnTextEl.textContent = chars.slice(0, this.revealedChars).join('');
      this.typingTimer = window.setTimeout(step, TYPEWRITER_CHAR_MS);
    };
    step();
  }

  private finishTypewriter(): void {
    if (this.typingTimer !== null) {
      window.clearTimeout(this.typingTimer);
      this.typingTimer = null;
    }
    this.revealedChars = Array.from(this.fullText).length;
    this.vnTextEl.textContent = this.fullText;
    this.vnAdvanceHintEl.classList.add('is-ready');

    if (this.currentLine?.choices && this.currentLine.choices.length > 0) {
      this.presentChoices(this.currentLine);
      return;
    }

    if (this.autoPlay && !this.logOpen && !this.uiHidden) {
      const waitMs = Math.min(
        4600,
        AUTO_ADVANCE_BASE_MS + this.revealedChars * AUTO_ADVANCE_PER_CHAR_MS,
      );
      this.autoTimer = window.setTimeout(() => {
        this.autoTimer = null;
        if (this.autoPlay && !this.awaitingChoice && !this.logOpen) {
          this.showNextLine();
        }
      }, waitMs);
    }
  }

  private isTyping(): boolean {
    return this.typingTimer !== null;
  }

  private advanceLine(): void {
    if (this.awaitingChoice || this.bridgeVisible || this.endingCardVisible) return;
    if (this.isTyping()) {
      this.finishTypewriter();
      return;
    }
    this.callbacks.onPlaySfx('ui', this.currentTheme);
    this.showNextLine();
  }

  private presentChoices(line: StoryLine): void {
    const choices = line.choices;
    if (!choices || choices.length === 0) return;
    this.awaitingChoice = true;
    this.vnChoicesEl.replaceChildren();

    choices.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `story-choice-btn is-${opt.tone}`;
      btn.dataset.choiceIndex = String(idx + 1);

      const num = document.createElement('span');
      num.className = 'story-choice-key';
      num.textContent = String(idx + 1);

      const textWrap = document.createElement('span');
      textWrap.className = 'story-choice-copy';

      const main = document.createElement('strong');
      main.className = 'story-choice-label';
      main.textContent = opt.label;
      textWrap.appendChild(main);

      if (opt.sublabel) {
        const sub = document.createElement('span');
        sub.className = 'story-choice-sub';
        sub.textContent = opt.sublabel;
        textWrap.appendChild(sub);
      }

      btn.append(num, textWrap);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pickDialogueChoice(line.choiceId ?? line.id, opt);
      });
      this.vnChoicesEl.appendChild(btn);
    });

    this.vnChoicesEl.hidden = false;
  }

  private pickDialogueChoice(choiceId: string, option: StoryChoiceOption): void {
    if (!this.awaitingChoice) return;
    this.awaitingChoice = false;
    this.vnChoicesEl.hidden = true;
    this.callbacks.onPlaySfx('choice', option.tone);
    this.callbacks.onDialogueChoice(choiceId, option.id, option.resonanceDelta);

    this.logEntries.push({
      speaker: '执笔人 · 择言',
      speakerRole: 'player',
      text: option.label,
      isChoice: true,
    });

    if (option.responseLines.length > 0) {
      this.lineQueue.splice(this.lineCursor + 1, 0, ...option.responseLines);
    }
    this.showNextLine();
  }

  private skipCurrentSegment(): void {
    if (this.bridgeVisible || this.endingCardVisible) return;
    this.clearTimers();
    this.setAutoPlay(false);
    this.callbacks.onPlaySfx('ui', this.currentTheme);

    // Jump to the next interactive choice if one exists ahead; otherwise finish the current segment
    for (let i = Math.max(0, this.lineCursor); i < this.lineQueue.length; i += 1) {
      const candidate = this.lineQueue[i]!;
      if (i > this.lineCursor && candidate.choices && candidate.choices.length > 0) {
        this.lineCursor = i - 1;
        this.showNextLine();
        this.finishTypewriter();
        return;
      }
    }

    if (this.awaitingChoice) return;
    this.handleSceneEnd();
  }

  private handleSceneEnd(): void {
    this.clearTimers();
    this.setAutoPlay(false);
    const spec = this.getChapterSpec(this.activeChapterId);

    if (this.activeSceneKind === 'pre') {
      if (spec.songId) {
        this.bridgeVisible = true;
        this.skipChooserOpen = false;
        this.vnDialogueDockEl.hidden = true;
        this.renderStageBridge();
        this.vnBridgeEl.hidden = false;
        return;
      }
      // Prologue has no song -> mark complete and smoothly open Chapter 1
      this.callbacks.onChapterStoryComplete(this.activeChapterId);
      if (this.activeChapterId === 'prologue') {
        this.openChapter('ch1');
      } else {
        this.showHub(this.progress);
      }
      return;
    }

    if (this.activeSceneKind === 'post') {
      this.callbacks.onChapterStoryComplete(this.activeChapterId);
      const nextChapter = STORY_CHAPTERS.find((c) => c.index === spec.index + 1);
      if (nextChapter) {
        this.openChapter(nextChapter.id);
      } else {
        this.showHub(this.progress);
      }
      return;
    }

    // Epilogue finished -> record ending & show Ending Complete card
    if (this.activeSceneKind === 'epilogue' && this.activeEndingId) {
      this.callbacks.onEndingComplete(this.activeEndingId);
      this.endingCardVisible = true;
      this.vnDialogueDockEl.hidden = true;
      this.renderEndingCard(this.activeEndingId);
      this.vnEndingEl.hidden = false;
    }
  }

  private renderStageBridge(): void {
    const spec = this.getChapterSpec(this.activeChapterId);
    if (!spec.songId) return;
    const visual = getSongVisual(spec.songId);
    const diff = this.progress.preferredDifficulty;
    const branches = spec.songBranches ?? [];

    this.vnBridgeEl.innerHTML = `
      <div class="editorial-card story-bridge-card">
        <span class="card-corners" aria-hidden="true"></span>
        <div class="story-bridge-head">
          <div class="story-bridge-jacket-wrap">
            <img class="story-bridge-jacket" src="${visual.jacket}" alt="《${spec.songTitle ?? spec.title}》曲绘" draggable="false" />
          </div>
          <div class="story-bridge-info">
            <span class="story-bridge-kicker">${spec.chapterCode} · 乐卷演奏</span>
            <h3 class="story-bridge-title">《${spec.songTitle ?? spec.title}》</h3>
            <p class="story-bridge-sub">${spec.subtitle}</p>
            <div class="story-bridge-voice">${visual.genreBadge} · ${visual.voicebank}</div>
          </div>
        </div>

        <div class="story-bridge-forks" data-role="bridge-forks"></div>

        <div class="story-bridge-diff-row">
          <span class="story-diff-label">选择谱面难度</span>
          <div class="diff-switcher" data-role="bridge-diff-switcher">
            <button type="button" class="diff-pill ${diff === 'easy' ? 'is-active' : ''}" data-bridge-diff="easy">入门</button>
            <button type="button" class="diff-pill ${diff === 'normal' ? 'is-active' : ''}" data-bridge-diff="normal">标准</button>
            <button type="button" class="diff-pill ${diff === 'master' ? 'is-active' : ''}" data-bridge-diff="master">大师</button>
          </div>
        </div>

        <div class="story-bridge-actions">
          <button type="button" class="btn btn--primary story-bridge-play-btn" data-role="bridge-play">
            <span>开始演奏 · 《${spec.songTitle ?? spec.title}》（${DIFFICULTY_LABELS[diff]}） ▸</span>
          </button>
          <div class="story-bridge-sub-actions">
            <button type="button" class="btn-link" data-role="bridge-skip-toggle">
              ${this.skipChooserOpen ? '收起直接择字 ▴' : '仅看剧情（跳过演奏并直接择字） ▾'}
            </button>
            <button type="button" class="btn-link" data-role="bridge-back-hub">返回章节录</button>
          </div>
        </div>

        <div class="story-bridge-skip-box" data-role="bridge-skip-box" ${this.skipChooserOpen ? '' : 'hidden'}>
          <p class="story-bridge-skip-tip">直接选择本曲副歌的择字分歧，继续阅览曲后剧情：</p>
          <div class="story-bridge-skip-btns" data-role="bridge-skip-btns"></div>
        </div>
      </div>
    `;

    const forksEl = this.vnBridgeEl.querySelector<HTMLElement>('[data-role="bridge-forks"]')!;
    const skipBtnsEl = this.vnBridgeEl.querySelector<HTMLElement>('[data-role="bridge-skip-btns"]')!;

    for (const br of branches) {
      const forkCard = document.createElement('div');
      forkCard.className = `story-fork-preview is-${br.realm}`;
      forkCard.innerHTML = `
        <span class="story-fork-char">${br.char}</span>
        <div class="story-fork-copy">
          <strong>${br.label}</strong>
          <span>${br.description}</span>
        </div>
      `;
      forksEl.appendChild(forkCard);

      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = `btn btn--compact story-skip-branch-btn is-${br.realm}`;
      skipBtn.textContent = `择「${br.char}」· ${br.label} ▸`;
      skipBtn.addEventListener('click', () => {
        this.callbacks.onPlaySfx('choice', br.realm);
        this.bridgeVisible = false;
        this.vnBridgeEl.hidden = true;
        this.callbacks.onSkipStageWithBranch(this.activeChapterId, br.id);
      });
      skipBtnsEl.appendChild(skipBtn);
    }

    for (const d of ['easy', 'normal', 'master'] as const) {
      const btn = this.vnBridgeEl.querySelector<HTMLButtonElement>(`[data-bridge-diff="${d}"]`);
      btn?.addEventListener('click', () => {
        if (this.progress.preferredDifficulty === d) return;
        this.callbacks.onDifficultyChange(d);
      });
    }

    this.vnBridgeEl
      .querySelector<HTMLButtonElement>('[data-role="bridge-play"]')
      ?.addEventListener('click', () => {
        this.bridgeVisible = false;
        this.vnBridgeEl.hidden = true;
        this.callbacks.onPlaySfx('seal', this.currentTheme);
        this.callbacks.onStartStage(this.activeChapterId, this.progress.preferredDifficulty);
      });

    this.vnBridgeEl
      .querySelector<HTMLButtonElement>('[data-role="bridge-skip-toggle"]')
      ?.addEventListener('click', () => {
        this.skipChooserOpen = !this.skipChooserOpen;
        this.renderStageBridge();
      });

    this.vnBridgeEl
      .querySelector<HTMLButtonElement>('[data-role="bridge-back-hub"]')
      ?.addEventListener('click', () => {
        this.showHub(this.progress);
      });
  }

  private renderEndingCard(endingId: StoryEndingId): void {
    const ending = STORY_ENDINGS[endingId];
    const trail = getChapterBranchTrail(this.progress);
    const unlockedCount = this.progress.unlockedEndings.length;

    const trailHtml = trail
      .map((item) => {
        const br: StoryBranchInfo | null = item.branch;
        if (!br) {
          return `<span class="story-trail-chip">《${item.songTitle}》 · 未择</span>`;
        }
        return `<span class="story-trail-chip is-${br.realm}">《${item.songTitle}》 · 择「${br.char}」</span>`;
      })
      .join('<span class="story-trail-arrow" aria-hidden="true">→</span>');

    const remainingHint =
      unlockedCount < 3
        ? '提示：可在「章节卷轴」中重温任意曲目并选择不同「择字分歧」，收集全部 3 种结局绘卷！'
        : '恭喜达成《墨韵双境录》全结局 3/3 收集！所有绘卷均已永久收录于「结局绘卷」。';

    this.vnEndingEl.innerHTML = `
      <div class="editorial-card story-ending-card">
        <span class="card-corners" aria-hidden="true"></span>
        <div class="story-ending-head">
          <span class="story-ending-code">${ending.code}</span>
          <span class="story-ending-badge is-${ending.theme}">${ending.badge}</span>
        </div>
        <h3 class="story-ending-title">《${ending.title}》</h3>
        <p class="story-ending-epigraph">${ending.epigraph}</p>

        <div class="story-ending-trail">
          <span class="story-ending-trail-label">本轮三曲择字轨</span>
          <div class="story-ending-trail-chips">${trailHtml}</div>
        </div>

        <div class="story-ending-collect">
          <strong>结局绘卷收集进度：${unlockedCount} / 3</strong>
          <span>${remainingHint}</span>
        </div>

        <div class="story-ending-actions">
          <button type="button" class="btn btn--primary" data-role="ending-view-cg">全屏观赏绘卷</button>
          <button type="button" class="btn" data-role="ending-to-hub">返回章节录</button>
          <button type="button" class="btn btn--ghost" data-role="ending-to-menu">返回主页</button>
        </div>
      </div>
    `;

    this.vnEndingEl
      .querySelector<HTMLButtonElement>('[data-role="ending-view-cg"]')
      ?.addEventListener('click', () => this.openLightbox(endingId));
    this.vnEndingEl
      .querySelector<HTMLButtonElement>('[data-role="ending-to-hub"]')
      ?.addEventListener('click', () => this.showHub(this.progress, 'gallery'));
    this.vnEndingEl
      .querySelector<HTMLButtonElement>('[data-role="ending-to-menu"]')
      ?.addEventListener('click', () => this.callbacks.onExitToMenu());
  }

  // ---------- Visual & Audio Cue Helpers ----------
  private applySceneTheme(theme: ThemeId): void {
    this.currentTheme = theme;
    this.el.dataset.storyTheme = theme;
    this.atmosphereEl.dataset.theme = theme;
    this.callbacks.onThemeChange(theme);
  }

  private applySceneBgm(bgm: StoryBgmId, theme: ThemeId): void {
    if (this.activeBgm === bgm) return;
    this.activeBgm = bgm;
    this.callbacks.onBgmChange(bgm, theme);
  }

  private applyBackdrop(backdropId: StoryBackdropId): void {
    this.activeBackdropId = backdropId;
    const asset = STORY_BACKDROPS[backdropId];
    this.bgFallbackEl.style.backgroundImage = asset.fallbackGradient;
    this.vnLocationEl.textContent = asset.caption;

    const nextSlot: 0 | 1 = this.activeBgSlot === 0 ? 1 : 0;
    const nextImg = this.bgLayers[nextSlot];
    const prevImg = this.bgLayers[this.activeBgSlot];

    nextImg.classList.remove('is-loaded', 'is-active');
    nextImg.src = asset.url;
    if (nextImg.complete && nextImg.naturalWidth > 0) {
      nextImg.classList.add('is-loaded');
    }
    nextImg.classList.add('is-active');
    prevImg.classList.remove('is-active');
    this.activeBgSlot = nextSlot;
  }

  private applySprite(
    sprite: StorySpriteId,
    anim: StorySpriteAnim,
    pos: 'center' | 'left' | 'right',
  ): void {
    this.spriteStageEl.dataset.pos = pos;
    if (sprite === 'none') {
      this.activeSpriteId = 'none';
      this.spriteImgEl.classList.remove('is-visible');
      return;
    }

    const changed = this.activeSpriteId !== sprite;
    this.activeSpriteId = sprite;
    if (changed) {
      this.spriteImgEl.src = SPRITE_URLS[sprite];
    }
    this.spriteImgEl.classList.add('is-visible');
    this.triggerSpriteAnim(anim);
  }

  private triggerSpriteAnim(anim: StorySpriteAnim): void {
    this.spriteImgEl.dataset.anim = '';
    void this.spriteImgEl.offsetWidth;
    this.spriteImgEl.dataset.anim = anim;
  }

  private triggerFx(fx: StoryFxCue): void {
    if (this.fxTimer !== null) {
      window.clearTimeout(this.fxTimer);
      this.fxTimer = null;
    }
    if (fx === 'shake') {
      this.vnEl.classList.remove('is-shaking');
      void this.vnEl.offsetWidth;
      this.vnEl.classList.add('is-shaking');
      if (this.stageShakeTimer !== null) window.clearTimeout(this.stageShakeTimer);
      this.stageShakeTimer = window.setTimeout(() => {
        this.vnEl.classList.remove('is-shaking');
        this.stageShakeTimer = null;
      }, 420);
      return;
    }

    this.fxOverlayEl.dataset.fx = '';
    void this.fxOverlayEl.offsetWidth;
    this.fxOverlayEl.dataset.fx = fx;
    this.fxTimer = window.setTimeout(() => {
      this.fxOverlayEl.dataset.fx = '';
      this.fxTimer = null;
    }, 900);
  }

  private setAutoPlay(enabled: boolean): void {
    this.autoPlay = enabled;
    this.vnAutoBtn.classList.toggle('is-active', enabled);
    this.vnAutoBtn.setAttribute('aria-pressed', String(enabled));
    this.vnAutoBtn.textContent = enabled ? '自动 · 开' : '自动';
    if (!enabled && this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    } else if (enabled && !this.isTyping() && !this.awaitingChoice && !this.bridgeVisible) {
      this.autoTimer = window.setTimeout(() => {
        this.autoTimer = null;
        if (this.autoPlay && !this.awaitingChoice && !this.logOpen) {
          this.showNextLine();
        }
      }, 1100);
    }
  }

  private setUiHidden(hidden: boolean): void {
    this.uiHidden = hidden;
    this.vnTopBarEl.hidden = hidden;
    this.vnDialogueDockEl.hidden = hidden || this.bridgeVisible || this.endingCardVisible;
    this.vnRestoreHintEl.hidden = !hidden;
    if (hidden) {
      this.setAutoPlay(false);
    }
  }

  private setLogOpen(open: boolean): void {
    this.logOpen = open;
    this.vnLogModalEl.hidden = !open;
    if (open) {
      this.setAutoPlay(false);
      this.renderLogModal();
    }
  }

  private renderLogModal(): void {
    this.vnLogListEl.replaceChildren();
    for (const entry of this.logEntries) {
      const row = document.createElement('div');
      row.className = 'story-log-item';
      if (entry.isChoice) row.classList.add('is-choice');
      if (entry.speakerRole === 'narrator') row.classList.add('is-narrator');

      const speaker = document.createElement('div');
      speaker.className = 'story-log-speaker';
      speaker.textContent = entry.speaker;

      const text = document.createElement('p');
      text.className = 'story-log-text';
      text.textContent = entry.text;

      row.append(speaker, text);
      this.vnLogListEl.appendChild(row);
    }
    this.vnLogListEl.scrollTop = this.vnLogListEl.scrollHeight;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.visible) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (this.lightboxBackdrop !== null) {
      if (event.code === 'Escape' || event.code === 'Space' || event.code === 'Enter') {
        event.preventDefault();
        this.closeLightbox();
      }
      return;
    }

    if (this.screenMode === 'hub') {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.callbacks.onExitToMenu();
      }
      return;
    }

    // VN Mode shortcuts
    if (this.logOpen) {
      if (event.code === 'Escape' || event.code === 'KeyL') {
        event.preventDefault();
        this.setLogOpen(false);
      }
      return;
    }

    if (this.uiHidden) {
      if (event.code === 'KeyH' || event.code === 'Escape' || event.code === 'Space') {
        event.preventDefault();
        this.setUiHidden(false);
      }
      return;
    }

    if (this.awaitingChoice && this.currentLine?.choices) {
      if (event.code === 'Digit1' && this.currentLine.choices[0]) {
        event.preventDefault();
        this.pickDialogueChoice(
          this.currentLine.choiceId ?? this.currentLine.id,
          this.currentLine.choices[0],
        );
      } else if (event.code === 'Digit2' && this.currentLine.choices[1]) {
        event.preventDefault();
        this.pickDialogueChoice(
          this.currentLine.choiceId ?? this.currentLine.id,
          this.currentLine.choices[1],
        );
      }
      return;
    }

    if (this.bridgeVisible || this.endingCardVisible) {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.showHub(this.progress);
      }
      return;
    }

    if (event.code === 'Space' || event.code === 'Enter' || event.code === 'ArrowRight') {
      event.preventDefault();
      this.advanceLine();
    } else if (event.code === 'KeyA' && !event.repeat) {
      event.preventDefault();
      this.setAutoPlay(!this.autoPlay);
    } else if (event.code === 'KeyL' && !event.repeat) {
      event.preventDefault();
      this.setLogOpen(true);
    } else if (event.code === 'KeyH' && !event.repeat) {
      event.preventDefault();
      this.setUiHidden(true);
    } else if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      this.showHub(this.progress);
    }
  };

  private getChapterSpec(id: StoryChapterId): StoryChapterSpec {
    return STORY_CHAPTERS.find((c) => c.id === id) ?? STORY_CHAPTERS[0]!;
  }

  private clearTimers(): void {
    if (this.typingTimer !== null) {
      window.clearTimeout(this.typingTimer);
      this.typingTimer = null;
    }
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    if (this.fxTimer !== null) {
      window.clearTimeout(this.fxTimer);
      this.fxTimer = null;
    }
    if (this.stageShakeTimer !== null) {
      window.clearTimeout(this.stageShakeTimer);
      this.stageShakeTimer = null;
    }
  }

  private clearResetArm(): void {
    this.resetArmed = false;
    if (this.resetTimer !== null) {
      window.clearTimeout(this.resetTimer);
      this.resetTimer = null;
    }
    this.hubResetBtn.textContent = '重置剧情进度';
    this.hubResetBtn.classList.remove('is-armed');
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`StoryView missing element: ${selector}`);
    }
    return node;
  }
}
