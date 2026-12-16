import { TUTORIAL_COUNTIN_BEATS, TUTORIAL_STEPS, isAccentNote } from '../chart';
import type { ToneDirection, TutorialStepSpec } from '../chart';
import { ACCURACY_WEIGHT, computeGrade } from '../engine';
import type { FrameSnapshot, NoteRuntimeState, ScoreStats } from '../engine';

export interface TutorialEvaluation {
  readonly passed: boolean;
  readonly summary: string;
  readonly retryTip: string;
}

export interface TutorialLiveProgress {
  readonly label: string;
  readonly cleared: boolean;
  readonly nextTone?: ToneDirection;
  readonly toneStates?: ReadonlyMap<ToneDirection, 'hit' | 'missed'>;
}

export interface TutorialCallbacks {
  onStartStep: () => void;
  onRetryStep: () => void;
  onSkipStep: () => void;
  onSelectStep: (stepIndex: number) => void;
  onExit: () => void;
}

type TutorialModalMode = 'briefing' | 'retry';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function evaluateTutorialStep(
  step: TutorialStepSpec,
  notes: readonly NoteRuntimeState[],
): TutorialEvaluation {
  const total = notes.length;
  let hitCount = 0;
  let accentHits = 0;
  let accentTotal = 0;
  let holdEarlyReleases = 0;
  let earlyBias = 0;
  let lateBias = 0;

  for (const st of notes) {
    const isHit = st.status === 'hit';
    if (isHit) hitCount += 1;

    if (isAccentNote(st.note)) {
      accentTotal += 1;
      if (isHit) accentHits += 1;
    }

    if (st.note.type === 'hold' && st.status === 'missed' && st.hitTimeMs !== undefined && !st.holdCompleted) {
      holdEarlyReleases += 1;
    }

    if (st.hitDeltaMs !== undefined && Math.abs(st.hitDeltaMs) > 35) {
      if (st.hitDeltaMs < 0) earlyBias += 1;
      else lateBias += 1;
    }
  }

  if (step.kind === 'mash') {
    const mashNote = notes.find((n) => n.note.type === 'mash');
    const count = mashNote?.mashCount ?? 0;
    const target = mashNote?.mashTarget ?? 6;
    const passed = mashNote?.status === 'hit';
    return {
      passed,
      summary: `连打 ${count} / ${target}`,
      retryTip: `本次连打 ${count} 次，还差一点。汉字出现后快速交替敲击 F / J（或 D / K）即可轻松击破。`,
    };
  }

  if (step.requireAccentHits !== undefined) {
    const passed = accentHits >= step.requireAccentHits;
    const allNormalHit = hitCount - accentHits >= total - accentTotal;
    return {
      passed,
      summary: `重音 ${accentHits} / ${accentTotal} · 总命中 ${hitCount} / ${total}`,
      retryTip: allNormalHit
        ? '普通音符已经很稳啦！遇到朱砂/霓虹方框的重音字时，记得改按空格键（Space）。'
        : '前两字按 F / J，后两字带方框的重音按空格键（Space），跟着木鱼节拍再试一次。',
    };
  }

  const passed = hitCount >= step.requiredHits;

  if (step.kind === 'hold') {
    return {
      passed,
      summary: `完成 ${hitCount} / ${total}`,
      retryTip:
        holdEarlyReleases > 0
          ? '松手稍早了：命中字头后请持续按住，直到笔迹完全划到末端再放开。'
          : '先在收缩圈贴合字头时按下 F 或 J，然后按住不放沿着轨迹滑至尾端。',
    };
  }

  if (step.kind === 'tone') {
    return {
      passed,
      summary: `词眼 ${hitCount} / ${total}`,
      retryTip: '留意字旁箭头与顶部提示：风 →(D)、流 ↑(W)、影 ←(A)、落 ↓(S)，在缩圈重合时按下即可。',
    };
  }

  let timingHint = '听着节拍木鱼声，等收缩圈刚好贴合汉字边缘时再落键。';
  if (earlyBias > lateBias && earlyBias >= 1) {
    timingHint = '本次略微偏早：稍微多等一拍，让收缩圈贴紧汉字再按下。';
  } else if (lateBias > earlyBias && lateBias >= 1) {
    timingHint = '本次略微偏晚：提前一点点顺着木鱼鼓点落键会更精准。';
  }

  return {
    passed,
    summary: `命中 ${hitCount} / ${total}`,
    retryTip:
      step.kind === 'finale'
        ? `本次命中 ${hitCount} / ${total}，再练一次就能流畅拿下双主题切换！`
        : timingHint,
  };
}

export function getTutorialLiveProgress(
  step: TutorialStepSpec,
  notes: readonly NoteRuntimeState[],
): TutorialLiveProgress {
  if (step.kind === 'mash') {
    const mashNote = notes.find((n) => n.note.type === 'mash');
    const count = mashNote?.mashCount ?? 0;
    const target = mashNote?.mashTarget ?? 6;
    const cleared = mashNote?.status === 'hit' || count >= target;
    return {
      label: cleared ? `✓ 击破 ${Math.min(count, target)}/${target}` : `连打 ${count} / ${target}`,
      cleared,
    };
  }

  if (step.requireAccentHits !== undefined) {
    let accentHits = 0;
    for (const st of notes) {
      if (isAccentNote(st.note) && st.status === 'hit') accentHits += 1;
    }
    const cleared = accentHits >= step.requireAccentHits;
    return {
      label: cleared
        ? `✓ 重音 ${accentHits}/${step.requireAccentHits}`
        : `重音 ${accentHits} / ${step.requireAccentHits}`,
      cleared,
    };
  }

  let hitCount = 0;
  for (const st of notes) {
    if (st.status === 'hit') hitCount += 1;
  }
  const cleared = hitCount >= step.requiredHits;
  const label = cleared
    ? `✓ 达成 ${hitCount}/${notes.length}`
    : `命中 ${hitCount} / ${step.requiredHits}`;

  if (step.kind === 'tone') {
    const toneStates = new Map<ToneDirection, 'hit' | 'missed'>();
    let nextTone: ToneDirection | undefined;
    for (const st of notes) {
      if (st.note.type !== 'tone') continue;
      const t = st.note.tone ?? 1;
      if (st.status === 'hit') {
        toneStates.set(t, 'hit');
      } else if (st.status === 'missed') {
        toneStates.set(t, 'missed');
      } else if (nextTone === undefined) {
        nextTone = t;
      }
    }
    return { label, cleared, nextTone, toneStates };
  }

  return { label, cleared };
}

export function combineTutorialStats(results: readonly (ScoreStats | null)[]): {
  stats: ScoreStats;
  passedCount: number;
} {
  let score = 0;
  let maxCombo = 0;
  let perfect = 0;
  let great = 0;
  let good = 0;
  let miss = 0;
  let totalJudged = 0;
  let totalExpected = 0;
  let passedCount = 0;

  for (const r of results) {
    if (!r) continue;
    passedCount += 1;
    score += r.score;
    maxCombo = Math.max(maxCombo, r.maxCombo);
    perfect += r.perfect;
    great += r.great;
    good += r.good;
    miss += r.miss;
    totalJudged += r.totalJudged;
    totalExpected += r.totalExpected;
  }

  const rawAccuracy =
    totalJudged === 0
      ? 0
      : ((perfect * ACCURACY_WEIGHT.PERFECT +
          great * ACCURACY_WEIGHT.GREAT +
          good * ACCURACY_WEIGHT.GOOD) /
          totalJudged) *
        100;
  const accuracy = Math.round(rawAccuracy * 100) / 100;
  const isFullCombo = miss === 0 && totalJudged > 0;
  const isAllPerfect = isFullCombo && great === 0 && good === 0;

  return {
    passedCount,
    stats: {
      score,
      combo: 0,
      maxCombo,
      accuracy,
      grade: computeGrade(accuracy),
      perfect,
      great,
      good,
      miss,
      totalJudged,
      totalExpected,
      isFullCombo,
      isAllPerfect,
    },
  };
}

function buildVisualMarkup(step: TutorialStepSpec): string {
  switch (step.kind) {
    case 'tap':
      return `
        <div class="tut-demo tut-demo--tap">
          <div class="tut-glyph-stage" aria-hidden="true">
            <span class="tut-ring-outer"></span>
            <span class="tut-ring-target"></span>
            <span class="tut-glyph">墨</span>
          </div>
          <div class="tut-keys-group">
            <div class="tut-key-row">
              <kbd class="tut-key" data-codes="KeyD,KeyF">F</kbd>
              <span class="tut-key-or">或</span>
              <kbd class="tut-key" data-codes="KeyJ,KeyK">J</kbd>
            </div>
            <span class="tut-key-caption">亦支持 D / K · 试着按下看看</span>
          </div>
        </div>
      `;
    case 'accent':
      return `
        <div class="tut-demo tut-demo--accent">
          <div class="tut-glyph-stage tut-glyph-stage--accent" aria-hidden="true">
            <span class="tut-stamp-outer"></span>
            <span class="tut-stamp-target"></span>
            <span class="tut-glyph tut-glyph--accent">斩</span>
          </div>
          <div class="tut-keys-group">
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="Space">Space</kbd>
            </div>
            <span class="tut-key-caption">重音方框字专用 · 1.25× 得分</span>
          </div>
        </div>
      `;
    case 'hold':
      return `
        <div class="tut-demo tut-demo--hold">
          <div class="tut-hold-track" aria-hidden="true">
            <span class="tut-glyph tut-glyph--sm">行</span>
            <div class="tut-hold-bar">
              <span class="tut-hold-fill"></span>
              <span class="tut-hold-head"></span>
            </div>
            <span class="tut-hold-end">末</span>
          </div>
          <div class="tut-keys-group">
            <div class="tut-key-row">
              <kbd class="tut-key" data-codes="KeyD,KeyF">F</kbd>
              <kbd class="tut-key" data-codes="KeyJ,KeyK">J</kbd>
              <span class="tut-hold-pill">按住不放 → 尾端</span>
            </div>
            <span class="tut-key-caption">低于 55% 提前松手将判 MISS</span>
          </div>
        </div>
      `;
    case 'tone': {
      const seq = step.toneSequence ?? [];
      const items = seq
        .map(
          (item) => `
            <div class="tut-tone-chip" data-codes="${toneToCodes(item.tone)}">
              <span class="tut-tone-arrow">${item.arrow}</span>
              <span class="tut-tone-char">${item.text}</span>
              <span class="tut-tone-meta">${item.pinyin} · ${item.label}</span>
              <span class="tut-tone-alt">${item.altKey}</span>
            </div>
          `,
        )
        .join('');
      return `
        <div class="tut-demo tut-demo--tone">
          <div class="tut-tone-grid">${items}</div>
          <span class="tut-key-caption">方向键或 WASD 均可 · 命中享 <strong>×2 连击与得分</strong></span>
        </div>
      `;
    }
    case 'mash':
      return `
        <div class="tut-demo tut-demo--mash">
          <div class="tut-glyph-stage tut-glyph-stage--mash" aria-hidden="true">
            <span class="tut-ring-target tut-ring-target--mash"></span>
            <span class="tut-glyph tut-glyph--mash">破</span>
          </div>
          <div class="tut-keys-group">
            <div class="tut-key-row">
              <kbd class="tut-key tut-key--alt-l" data-codes="KeyD,KeyF">F</kbd>
              <span class="tut-key-or">⇄</span>
              <kbd class="tut-key tut-key--alt-r" data-codes="KeyJ,KeyK">J</kbd>
            </div>
            <span class="tut-key-caption">快速连打 6 次击破 · 左右交替加分</span>
          </div>
        </div>
      `;
    case 'finale':
      return `
        <div class="tut-demo tut-demo--finale">
          <div class="tut-theme-split" aria-hidden="true">
            <span class="tut-split-pill tut-split-pill--ink">水墨戏台</span>
            <span class="tut-split-arrow">⇄</span>
            <span class="tut-split-pill tut-split-pill--glitch">故障霓虹</span>
          </div>
          <div class="tut-key-row">
            <kbd class="tut-key" data-codes="KeyD,KeyF">F</kbd>
            <kbd class="tut-key" data-codes="KeyJ,KeyK">J</kbd>
            <kbd class="tut-key tut-key--wide tut-key--accent" data-codes="Space">Space</kbd>
            <kbd class="tut-key tut-key--sm" data-codes="ArrowRight,KeyD">→</kbd>
            <kbd class="tut-key tut-key--sm" data-codes="ArrowDown,KeyS">↓</kbd>
          </div>
          <span class="tut-key-caption">96 BPM · 约 15 秒完整串联四类音符</span>
        </div>
      `;
  }
}

function buildDockKeysMarkup(step: TutorialStepSpec): string {
  switch (step.kind) {
    case 'tap':
    case 'hold':
    case 'mash':
      return `
        <kbd class="tut-dock-key" data-codes="KeyD,KeyF">F</kbd>
        <kbd class="tut-dock-key" data-codes="KeyJ,KeyK">J</kbd>
      `;
    case 'accent':
      return `
        <kbd class="tut-dock-key" data-codes="KeyD,KeyF">F</kbd>
        <kbd class="tut-dock-key" data-codes="KeyJ,KeyK">J</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide tut-dock-key--accent" data-codes="Space">Space</kbd>
      `;
    case 'tone': {
      const seq = step.toneSequence ?? [];
      return seq
        .map(
          (item) =>
            `<span class="tut-dock-tone" data-tone="${item.tone}" data-codes="${toneToCodes(item.tone)}">${item.arrow}${item.text}</span>`,
        )
        .join('');
    }
    case 'finale':
      return `
        <kbd class="tut-dock-key" data-codes="KeyD,KeyF">F</kbd>
        <kbd class="tut-dock-key" data-codes="KeyJ,KeyK">J</kbd>
        <kbd class="tut-dock-key tut-dock-key--wide tut-dock-key--accent" data-codes="Space">Space</kbd>
        <kbd class="tut-dock-key" data-codes="ArrowRight,KeyD">→</kbd>
        <kbd class="tut-dock-key" data-codes="ArrowDown,KeyS">↓</kbd>
      `;
  }
}

function toneToCodes(tone: ToneDirection): string {
  switch (tone) {
    case 1:
      return 'ArrowRight,KeyD';
    case 2:
      return 'ArrowUp,KeyW';
    case 3:
      return 'ArrowLeft,KeyA';
    case 4:
      return 'ArrowDown,KeyS';
  }
}

interface KeyCapBinding {
  readonly el: HTMLElement;
  readonly codes: readonly string[];
}

export class TutorialView {
  public readonly el: HTMLElement;

  private readonly modalWrapEl: HTMLElement;
  private readonly modalCardEl: HTMLElement;
  private readonly stepperEl: HTMLElement;
  private readonly passBannerEl: HTMLElement;
  private readonly kickerEl: HTMLElement;
  private readonly goalBadgeEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly descEl: HTMLElement;
  private readonly visualEl: HTMLElement;
  private readonly tipEl: HTMLElement;
  private readonly actionsEl: HTMLElement;
  private readonly primaryBtn: HTMLButtonElement;
  private readonly primaryLabelEl: HTMLElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly exitBtn: HTMLButtonElement;

  private readonly dockWrapEl: HTMLElement;
  private readonly dockStepEl: HTMLElement;
  private readonly dockCueEl: HTMLElement;
  private readonly dockKeysEl: HTMLElement;
  private readonly dockCountInEl: HTMLElement;
  private readonly dockPips: HTMLElement[];
  private readonly dockProgressEl: HTMLElement;

  private modalMode: TutorialModalMode = 'briefing';
  private activeStepId = '';
  private keyNodes: KeyCapBinding[] = [];
  private toneDockNodes: Map<ToneDirection, HTMLElement> = new Map();
  private lastCountInActive: boolean | null = null;
  private lastCountInBeat = -1;
  private lastProgressLabel = '';
  private lastProgressCleared: boolean | null = null;
  private lastToneSig = '';

  constructor(callbacks: TutorialCallbacks) {
    this.el = document.createElement('section');
    this.el.className = 'screen tutorial-screen';
    this.el.setAttribute('aria-label', '新手教程');
    this.el.hidden = true;

    const stepperHtml = TUTORIAL_STEPS.map(
      (step) => `
        <button type="button" class="tut-step-pill" data-step-idx="${step.index}">
          <span class="tut-step-num">${pad2(step.index + 1)}</span>
          <span class="tut-step-name">${step.shortLabel}</span>
        </button>
      `,
    ).join('');

    this.el.innerHTML = `
      <div class="tutorial-modal" role="dialog" aria-modal="true" aria-labelledby="tutorial-modal-title" hidden>
        <div class="editorial-card tutorial-card">
          <span class="card-corners" aria-hidden="true"></span>

          <nav class="tutorial-stepper" aria-label="教程章节">${stepperHtml}</nav>

          <div class="tutorial-pass-banner" data-role="pass-banner" hidden></div>

          <header class="tutorial-header">
            <div class="tutorial-kicker-row">
              <span class="tutorial-kicker" data-role="kicker"></span>
              <span class="tutorial-goal-badge" data-role="goal-badge"></span>
            </div>
            <h2 id="tutorial-modal-title" class="tutorial-title" data-role="title"></h2>
            <p class="tutorial-desc" data-role="desc"></p>
          </header>

          <div class="tutorial-visual" data-role="visual"></div>

          <p class="tutorial-tip" data-role="tip"></p>

          <footer class="tutorial-actions">
            <button type="button" class="btn btn--primary" data-role="primary">
              <span data-role="primary-label">开始本节</span>
              <kbd class="kbd kbd--subtle">Enter</kbd>
            </button>
            <button type="button" class="btn" data-role="skip">跳过本节</button>
            <button type="button" class="btn btn--ghost" data-role="exit">
              <span>退出教程</span>
              <kbd class="kbd kbd--subtle">ESC</kbd>
            </button>
          </footer>
        </div>
      </div>

      <div class="tutorial-dock-wrap" hidden>
        <div class="tutorial-dock" role="status" aria-live="polite">
          <span class="tut-dock-step" data-role="dock-step"></span>
          <span class="tut-dock-sep" aria-hidden="true"></span>
          <span class="tut-dock-cue" data-role="dock-cue"></span>
          <div class="tut-dock-keys" data-role="dock-keys"></div>
          <div class="tut-dock-status">
            <div class="tut-countin" data-role="dock-countin" aria-label="预备拍">
              <span class="tut-countin-label">预备</span>
              <span class="tut-pip" data-pip="0"></span>
              <span class="tut-pip" data-pip="1"></span>
              <span class="tut-pip" data-pip="2"></span>
              <span class="tut-pip" data-pip="3"></span>
            </div>
            <span class="tut-dock-progress" data-role="dock-progress" hidden></span>
          </div>
        </div>
      </div>
    `;

    this.modalWrapEl = this.query<HTMLElement>('.tutorial-modal');
    this.modalCardEl = this.query<HTMLElement>('.tutorial-card');
    this.stepperEl = this.query<HTMLElement>('.tutorial-stepper');
    this.passBannerEl = this.query<HTMLElement>('[data-role="pass-banner"]');
    this.kickerEl = this.query<HTMLElement>('[data-role="kicker"]');
    this.goalBadgeEl = this.query<HTMLElement>('[data-role="goal-badge"]');
    this.titleEl = this.query<HTMLElement>('[data-role="title"]');
    this.descEl = this.query<HTMLElement>('[data-role="desc"]');
    this.visualEl = this.query<HTMLElement>('[data-role="visual"]');
    this.tipEl = this.query<HTMLElement>('[data-role="tip"]');
    this.actionsEl = this.query<HTMLElement>('.tutorial-actions');
    this.primaryBtn = this.query<HTMLButtonElement>('[data-role="primary"]');
    this.primaryLabelEl = this.query<HTMLElement>('[data-role="primary-label"]');
    this.skipBtn = this.query<HTMLButtonElement>('[data-role="skip"]');
    this.exitBtn = this.query<HTMLButtonElement>('[data-role="exit"]');

    this.dockWrapEl = this.query<HTMLElement>('.tutorial-dock-wrap');
    this.dockStepEl = this.query<HTMLElement>('[data-role="dock-step"]');
    this.dockCueEl = this.query<HTMLElement>('[data-role="dock-cue"]');
    this.dockKeysEl = this.query<HTMLElement>('[data-role="dock-keys"]');
    this.dockCountInEl = this.query<HTMLElement>('[data-role="dock-countin"]');
    this.dockPips = Array.from(this.dockCountInEl.querySelectorAll<HTMLElement>('.tut-pip'));
    this.dockProgressEl = this.query<HTMLElement>('[data-role="dock-progress"]');

    this.primaryBtn.addEventListener('click', () => {
      this.primaryBtn.blur();
      if (this.modalMode === 'retry') {
        callbacks.onRetryStep();
      } else {
        callbacks.onStartStep();
      }
    });

    this.skipBtn.addEventListener('click', () => {
      this.skipBtn.blur();
      callbacks.onSkipStep();
    });

    this.exitBtn.addEventListener('click', () => {
      this.exitBtn.blur();
      callbacks.onExit();
    });

    this.stepperEl.addEventListener('click', (event) => {
      const target = event.target instanceof HTMLElement ? event.target.closest<HTMLButtonElement>('.tut-step-pill') : null;
      if (!target) return;
      const idx = Number(target.dataset.stepIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < TUTORIAL_STEPS.length) {
        target.blur();
        callbacks.onSelectStep(idx);
      }
    });
  }

  public setVisible(visible: boolean): void {
    this.el.hidden = !visible;
  }

  public showBriefing(
    step: TutorialStepSpec,
    passedIndices: ReadonlySet<number>,
    prevPassNote: string | null,
    totalSteps: number,
  ): void {
    this.modalMode = 'briefing';
    this.modalCardEl.classList.remove('is-retry');
    this.updateStepper(step.index, passedIndices);
    this.mountStepVisuals(step);

    if (prevPassNote) {
      this.passBannerEl.textContent = prevPassNote;
      this.passBannerEl.hidden = false;
    } else {
      this.passBannerEl.textContent = '';
      this.passBannerEl.hidden = true;
    }

    this.kickerEl.textContent = `STEP ${pad2(step.index + 1)} / ${pad2(totalSteps)} · ${step.codeLabel}`;
    this.goalBadgeEl.textContent = `目标：${step.goalLabel}`;
    this.titleEl.textContent = step.title;
    this.descEl.textContent = step.instruction;
    this.tipEl.textContent = step.tip;
    this.primaryBtn.disabled = false;
    this.primaryLabelEl.textContent = '开始本节';

    this.updateSkipButton(step.index, passedIndices.size, totalSteps);

    this.dockWrapEl.hidden = true;
    this.modalWrapEl.hidden = false;
    this.el.hidden = false;
    this.restartCardAnimation();
    this.primaryBtn.focus({ preventScroll: true });
  }

  public showRetry(
    step: TutorialStepSpec,
    passedIndices: ReadonlySet<number>,
    evaluation: TutorialEvaluation,
    totalSteps: number,
  ): void {
    this.modalMode = 'retry';
    this.modalCardEl.classList.add('is-retry');
    this.updateStepper(step.index, passedIndices);
    this.mountStepVisuals(step);

    this.passBannerEl.textContent = '';
    this.passBannerEl.hidden = true;

    this.kickerEl.textContent = `STEP ${pad2(step.index + 1)} / ${pad2(totalSteps)} · 再试一次`;
    this.goalBadgeEl.textContent = evaluation.summary;
    this.titleEl.textContent = `差一点就掌握「${step.shortLabel}」了`;
    this.descEl.textContent = evaluation.retryTip;
    this.tipEl.textContent = step.tip;
    this.primaryBtn.disabled = false;
    this.primaryLabelEl.textContent = '重试本节';

    this.updateSkipButton(step.index, passedIndices.size, totalSteps);

    this.dockWrapEl.hidden = true;
    this.modalWrapEl.hidden = false;
    this.el.hidden = false;
    this.restartCardAnimation();
    this.primaryBtn.focus({ preventScroll: true });
  }

  public showPlaying(step: TutorialStepSpec, totalSteps: number): void {
    this.mountStepVisuals(step);
    this.dockStepEl.textContent = `${pad2(step.index + 1)}/${pad2(totalSteps)} · ${step.shortLabel}`;
    this.dockCueEl.textContent = step.dockCue;

    this.lastCountInActive = null;
    this.lastCountInBeat = -1;
    this.lastProgressLabel = '';
    this.lastProgressCleared = null;
    this.lastToneSig = '';
    this.dockProgressEl.classList.remove('is-cleared');

    this.modalWrapEl.hidden = true;
    this.dockWrapEl.hidden = false;
    this.el.hidden = false;
  }

  public setStartLoading(loading: boolean): void {
    this.primaryBtn.disabled = loading;
    if (loading) {
      this.primaryLabelEl.textContent = '准备音频…';
    } else {
      this.primaryLabelEl.textContent = this.modalMode === 'retry' ? '重试本节' : '开始本节';
    }
  }

  public updatePlaying(step: TutorialStepSpec, snapshot: FrameSnapshot): void {
    const beatFloor = Math.floor(snapshot.beat);
    const inCountIn = snapshot.beat < TUTORIAL_COUNTIN_BEATS;

    if (inCountIn !== this.lastCountInActive) {
      this.lastCountInActive = inCountIn;
      this.dockCountInEl.hidden = !inCountIn;
      this.dockProgressEl.hidden = inCountIn;
    }

    const progress = !inCountIn || step.kind === 'tone'
      ? getTutorialLiveProgress(step, snapshot.notes)
      : null;

    if (inCountIn) {
      if (beatFloor !== this.lastCountInBeat) {
        this.lastCountInBeat = beatFloor;
        for (let i = 0; i < this.dockPips.length; i += 1) {
          this.dockPips[i].classList.toggle('is-lit', beatFloor >= 0 && i <= beatFloor);
          this.dockPips[i].classList.toggle('is-now', i === beatFloor);
        }
      }
    } else if (progress) {
      if (progress.label !== this.lastProgressLabel) {
        this.lastProgressLabel = progress.label;
        this.dockProgressEl.textContent = progress.label;
      }
      if (progress.cleared !== this.lastProgressCleared) {
        this.lastProgressCleared = progress.cleared;
        this.dockProgressEl.classList.toggle('is-cleared', progress.cleared);
      }
    }

    if (step.kind === 'tone' && this.toneDockNodes.size > 0 && progress) {
      const sig = `${progress.nextTone ?? 0}:${progress.toneStates?.get(1) ?? ''}:${progress.toneStates?.get(2) ?? ''}:${progress.toneStates?.get(3) ?? ''}:${progress.toneStates?.get(4) ?? ''}`;
      if (sig !== this.lastToneSig) {
        this.lastToneSig = sig;
        for (const [tone, node] of this.toneDockNodes.entries()) {
          const st = progress.toneStates?.get(tone);
          node.classList.toggle('is-next', progress.nextTone === tone);
          node.classList.toggle('is-done', st === 'hit');
          node.classList.toggle('is-missed', st === 'missed');
        }
      }
    }
  }

  public setPressedKeys(pressedCodes: ReadonlySet<string>): void {
    for (let i = 0; i < this.keyNodes.length; i += 1) {
      const { el, codes } = this.keyNodes[i];
      let down = false;
      for (let j = 0; j < codes.length; j += 1) {
        if (pressedCodes.has(codes[j])) {
          down = true;
          break;
        }
      }
      el.classList.toggle('is-pressed', down);
    }
  }

  public isModalVisible(): boolean {
    return !this.el.hidden && !this.modalWrapEl.hidden;
  }

  private mountStepVisuals(step: TutorialStepSpec): void {
    if (this.activeStepId === step.id) return;
    this.activeStepId = step.id;
    this.visualEl.innerHTML = buildVisualMarkup(step);
    this.dockKeysEl.innerHTML = buildDockKeysMarkup(step);
    this.keyNodes = Array.from(this.el.querySelectorAll<HTMLElement>('[data-codes]'))
      .map((el) => ({ el, codes: (el.dataset.codes ?? '').split(',').filter(Boolean) }))
      .filter((item) => item.codes.length > 0);
    this.toneDockNodes.clear();
    const toneNodes = this.dockKeysEl.querySelectorAll<HTMLElement>('[data-tone]');
    for (const node of toneNodes) {
      const t = Number(node.dataset.tone) as ToneDirection;
      if (t >= 1 && t <= 4) {
        this.toneDockNodes.set(t, node);
      }
    }
  }

  private updateSkipButton(stepIndex: number, passedCount: number, totalSteps: number): void {
    const isLast = stepIndex >= totalSteps - 1;
    if (isLast && passedCount === 0) {
      this.skipBtn.hidden = true;
      this.actionsEl.classList.add('is-double');
      return;
    }
    this.skipBtn.hidden = false;
    this.actionsEl.classList.remove('is-double');
    this.skipBtn.textContent = isLast ? '跳过并结业' : '跳过本节';
  }

  private updateStepper(activeIndex: number, passedIndices: ReadonlySet<number>): void {
    const pills = this.stepperEl.querySelectorAll<HTMLButtonElement>('.tut-step-pill');
    for (const pill of pills) {
      const idx = Number(pill.dataset.stepIdx);
      const isActive = idx === activeIndex;
      const isPassed = passedIndices.has(idx);
      pill.classList.toggle('is-active', isActive);
      pill.classList.toggle('is-passed', isPassed);
      pill.setAttribute('aria-current', isActive ? 'step' : 'false');
      const numEl = pill.querySelector<HTMLElement>('.tut-step-num');
      if (numEl) {
        numEl.textContent = isPassed ? '✓' : pad2(idx + 1);
      }
    }
  }

  private restartCardAnimation(): void {
    this.modalCardEl.style.animation = 'none';
    void this.modalCardEl.offsetWidth;
    this.modalCardEl.style.animation = '';
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`TutorialView missing element: ${selector}`);
    }
    return node;
  }
}
