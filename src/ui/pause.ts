import { DEFAULT_SFX_VOLUME } from '../audio/sfx';
import type { GameMode } from '../chart';
import { MODIFIER_MAP, resolveModifierEffects } from '../engine';
import type { ModifierId } from '../engine';

export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onSkipStep?: () => void;
  onReturnMenu: () => void;
  onOffsetChange: (offsetMs: number) => void;
  onMusicVolumeChange?: (volume: number) => void;
  onSfxVolumeChange?: (volume: number) => void;
  onOpenKeybinds?: () => void;
}

export interface PauseInitialAudio {
  musicVolume?: number;
  sfxVolume?: number;
}

export interface PauseSessionContext {
  gameMode?: GameMode;
  modifiers?: readonly ModifierId[];
  feihuaChar?: string | null;
  branchLabel?: string | null;
}

const MODE_LABELS: Readonly<Record<GameMode, string>> = {
  solo: '单人演奏',
  medley: '飞花令',
  coop: '双人联句',
  duel: '斗诗对战',
};

function formatOffset(ms: number): string {
  if (ms > 0) return `+${ms} ms`;
  return `${ms} ms`;
}

export class PauseView {
  public readonly el: HTMLElement;

  private readonly songEl: HTMLElement;
  private readonly contextEl: HTMLElement;
  private readonly offsetSlider: HTMLInputElement;
  private readonly offsetBadge: HTMLElement;
  private readonly offsetResetBtn: HTMLButtonElement;
  private readonly volumeGridEl: HTMLElement;
  private readonly musicBlockEl: HTMLElement;
  private readonly musicSlider: HTMLInputElement;
  private readonly musicValEl: HTMLElement;
  private readonly sfxBlockEl: HTMLElement;
  private readonly sfxSlider: HTMLInputElement;
  private readonly sfxValEl: HTMLElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly resumeLabelEl: HTMLElement;
  private readonly restartBtn: HTMLButtonElement;
  private readonly restartLabelEl: HTMLElement;
  private readonly keybindsBtn: HTMLButtonElement;
  private readonly skipStepBtn: HTMLButtonElement;
  private readonly menuBtn: HTMLButtonElement;
  private readonly menuLabelEl: HTMLElement;

  constructor(
    callbacks: PauseCallbacks,
    initialOffsetMs = 0,
    initialAudio?: PauseInitialAudio,
  ) {
    this.el = document.createElement('section');
    this.el.className = 'screen pause-screen';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', '已暂停');
    this.el.hidden = true;

    this.el.innerHTML = `
      <div class="editorial-card pause-card">
        <span class="card-corners" aria-hidden="true"></span>
        <header class="pause-header">
          <span class="pause-kicker">PAUSED</span>
          <h2 class="pause-title">已暂停</h2>
          <div class="pause-song"></div>
          <div class="pause-context" data-role="pause-context" hidden></div>
        </header>

        <div class="hairline-divider"></div>

        <div class="pause-controls">
          <div class="control-block">
            <div class="control-head">
              <label class="control-title" for="pause-offset-slider">音频延迟校准</label>
              <div class="control-right">
                <span class="mono-badge" data-role="offset-badge">0 ms</span>
                <button type="button" class="btn-link" data-role="offset-reset">重置</button>
              </div>
            </div>
            <input
              id="pause-offset-slider"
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

          <div class="volume-grid pause-volume-grid" data-role="volume-grid" hidden>
            <div class="control-block" data-role="music-block">
              <div class="control-head">
                <label class="control-title" for="pause-music-vol">音乐</label>
                <span class="volume-val" data-role="music-val">72%</span>
              </div>
              <input
                id="pause-music-vol"
                class="range-input"
                type="range"
                min="0"
                max="100"
                step="1"
                value="72"
              />
            </div>

            <div class="control-block" data-role="sfx-block">
              <div class="control-head">
                <label class="control-title" for="pause-sfx-vol">打击音</label>
                <span class="volume-val" data-role="sfx-val">50%</span>
              </div>
              <input
                id="pause-sfx-vol"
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

        <div class="pause-actions">
          <button type="button" class="btn btn--primary" data-role="resume">
            <span data-role="resume-label">继续演奏</span>
            <kbd class="kbd kbd--subtle">ESC</kbd>
          </button>
          <button type="button" class="btn" data-role="restart">
            <span data-role="restart-label">重新开始</span>
            <kbd class="kbd kbd--subtle">R</kbd>
          </button>
          <button type="button" class="btn" data-role="keybinds" hidden>
            <span>改键设置</span>
          </button>
          <button type="button" class="btn" data-role="skip-step" hidden>
            <span>跳过本节</span>
          </button>
          <button type="button" class="btn btn--ghost" data-role="menu">
            <span data-role="menu-label">返回主页</span>
          </button>
        </div>
      </div>
    `;

    this.songEl = this.query<HTMLElement>('.pause-song');
    this.contextEl = this.query<HTMLElement>('[data-role="pause-context"]');
    this.offsetSlider = this.query<HTMLInputElement>('#pause-offset-slider');
    this.offsetBadge = this.query<HTMLElement>('[data-role="offset-badge"]');
    this.offsetResetBtn = this.query<HTMLButtonElement>('[data-role="offset-reset"]');
    this.volumeGridEl = this.query<HTMLElement>('[data-role="volume-grid"]');
    this.musicBlockEl = this.query<HTMLElement>('[data-role="music-block"]');
    this.musicSlider = this.query<HTMLInputElement>('#pause-music-vol');
    this.musicValEl = this.query<HTMLElement>('[data-role="music-val"]');
    this.sfxBlockEl = this.query<HTMLElement>('[data-role="sfx-block"]');
    this.sfxSlider = this.query<HTMLInputElement>('#pause-sfx-vol');
    this.sfxValEl = this.query<HTMLElement>('[data-role="sfx-val"]');
    this.resumeBtn = this.query<HTMLButtonElement>('[data-role="resume"]');
    this.resumeLabelEl = this.query<HTMLElement>('[data-role="resume-label"]');
    this.restartBtn = this.query<HTMLButtonElement>('[data-role="restart"]');
    this.restartLabelEl = this.query<HTMLElement>('[data-role="restart-label"]');
    this.keybindsBtn = this.query<HTMLButtonElement>('[data-role="keybinds"]');
    this.skipStepBtn = this.query<HTMLButtonElement>('[data-role="skip-step"]');
    this.menuBtn = this.query<HTMLButtonElement>('[data-role="menu"]');
    this.menuLabelEl = this.query<HTMLElement>('[data-role="menu-label"]');

    const hasMusic = Boolean(callbacks.onMusicVolumeChange);
    const hasSfx = Boolean(callbacks.onSfxVolumeChange);
    this.musicBlockEl.hidden = !hasMusic;
    this.sfxBlockEl.hidden = !hasSfx;
    this.volumeGridEl.hidden = !hasMusic && !hasSfx;
    this.volumeGridEl.classList.toggle('is-single', hasMusic !== hasSfx);
    this.keybindsBtn.hidden = !callbacks.onOpenKeybinds;

    this.setOffsetMs(initialOffsetMs);
    this.setMusicVolume(initialAudio?.musicVolume ?? 0.72);
    this.setSfxVolume(initialAudio?.sfxVolume ?? DEFAULT_SFX_VOLUME);

    this.offsetSlider.addEventListener('input', () => {
      const value = Number(this.offsetSlider.value);
      this.setOffsetMs(value);
      callbacks.onOffsetChange(value);
    });

    this.offsetResetBtn.addEventListener('click', () => {
      this.setOffsetMs(0);
      callbacks.onOffsetChange(0);
    });

    this.musicSlider.addEventListener('input', () => {
      const vol = Number(this.musicSlider.value) / 100;
      this.setMusicVolume(vol);
      callbacks.onMusicVolumeChange?.(vol);
    });

    this.sfxSlider.addEventListener('input', () => {
      const vol = Number(this.sfxSlider.value) / 100;
      this.setSfxVolume(vol);
      callbacks.onSfxVolumeChange?.(vol);
    });

    this.resumeBtn.addEventListener('click', () => {
      this.resumeBtn.blur();
      callbacks.onResume();
    });

    this.restartBtn.addEventListener('click', () => {
      this.restartBtn.blur();
      callbacks.onRestart();
    });

    this.keybindsBtn.addEventListener('click', () => {
      this.keybindsBtn.blur();
      callbacks.onOpenKeybinds?.();
    });

    this.skipStepBtn.addEventListener('click', () => {
      this.skipStepBtn.blur();
      callbacks.onSkipStep?.();
    });

    this.menuBtn.addEventListener('click', () => {
      this.menuBtn.blur();
      callbacks.onReturnMenu();
    });
  }

  public setVisible(visible: boolean): void {
    this.el.hidden = !visible;
  }

  public setSongInfo(title: string, sectionLabel?: string): void {
    this.songEl.textContent = sectionLabel ? `《${title}》 · ${sectionLabel}` : `《${title}》`;
  }

  public setMode(
    mode: 'standard' | 'tutorial' | 'story',
    options?: { canSkip?: boolean; context?: PauseSessionContext },
  ): void {
    const isTutorial = mode === 'tutorial';
    const isStory = mode === 'story';
    this.resumeLabelEl.textContent = isTutorial ? '继续练习' : '继续演奏';
    this.restartLabelEl.textContent = isTutorial
      ? '重练本节'
      : isStory
        ? '重奏本曲'
        : '重新开始';
    this.menuLabelEl.textContent = isTutorial
      ? '退出教程'
      : isStory
        ? '返回章节录'
        : '返回主页';
    this.skipStepBtn.hidden = !(isTutorial && options?.canSkip);
    if (isTutorial) {
      this.contextEl.hidden = true;
      this.contextEl.replaceChildren();
    } else if (options?.context) {
      this.setSessionContext(options.context);
    }
  }

  public setSessionContext(context: PauseSessionContext | null): void {
    this.contextEl.replaceChildren();
    if (!context) {
      this.contextEl.hidden = true;
      return;
    }

    const mode = context.gameMode ?? 'solo';
    const modifiers = context.modifiers ?? [];
    const hasBranch = Boolean(context.branchLabel && context.branchLabel.trim().length > 0);
    if (mode === 'solo' && modifiers.length === 0 && !hasBranch) {
      this.contextEl.hidden = true;
      return;
    }

    const modePill = document.createElement('span');
    modePill.className = 'pause-ctx-pill pause-ctx-pill--mode';
    modePill.textContent =
      mode === 'medley' && context.feihuaChar
        ? `${MODE_LABELS[mode]} · 令「${context.feihuaChar}」`
        : MODE_LABELS[mode];
    this.contextEl.appendChild(modePill);

    if (hasBranch && context.branchLabel) {
      const brPill = document.createElement('span');
      brPill.className = 'pause-ctx-pill pause-ctx-pill--branch';
      brPill.textContent = context.branchLabel.trim();
      this.contextEl.appendChild(brPill);
    }

    const validMods: ModifierId[] = [];
    for (const id of modifiers) {
      const spec = MODIFIER_MAP[id];
      if (!spec) continue;
      validMods.push(id);
      const pill = document.createElement('span');
      pill.className = 'pause-ctx-seal';
      pill.textContent = spec.name;
      pill.title = `${spec.name} · ${spec.subtitle}`;
      this.contextEl.appendChild(pill);
    }

    if (validMods.length > 0) {
      const mult = resolveModifierEffects(validMods).scoreMultiplier;
      if (mult !== 1) {
        const multPill = document.createElement('span');
        multPill.className = 'pause-ctx-pill pause-ctx-pill--mult';
        multPill.textContent = `${mult.toFixed(2)}×`;
        this.contextEl.appendChild(multPill);
      }
    }

    this.contextEl.hidden = this.contextEl.childElementCount === 0;
  }

  public setOffsetMs(offsetMs: number): void {
    const clamped = Math.max(-150, Math.min(150, Math.round(offsetMs / 5) * 5));
    this.offsetSlider.value = String(clamped);
    this.offsetBadge.textContent = formatOffset(clamped);
    this.offsetResetBtn.disabled = clamped === 0;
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
      throw new Error(`PauseView missing element: ${selector}`);
    }
    return node;
  }
}
