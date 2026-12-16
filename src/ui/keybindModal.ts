import type { ToneDirection } from '../chart';
import type { CoopKeyGroup, KeyBindings, KeyPresetId } from '../engine';

export interface KeybindModalCallbacks {
  onSave: (bindings: KeyBindings) => void;
  onClose?: () => void;
  onSelectPreset?: (preset: KeyPresetId) => KeyBindings;
  onResetDefault?: () => KeyBindings;
  findConflicts?: (bindings: KeyBindings) => readonly string[];
  findCoopConflicts?: (bindings: KeyBindings) => readonly string[];
  formatKeyCode?: (code: string) => string;
}

type ModalTab = 'solo' | 'coop';

type SoloLaneTarget =
  | { scope: 'solo'; field: 'baseLeft' | 'baseRight' | 'accent' | 'overdrive' }
  | { scope: 'solo'; field: 'tone'; tone: ToneDirection };

type CoopLaneTarget =
  | { scope: 'coopP1' | 'coopP2'; field: 'left' | 'right' | 'accent' }
  | { scope: 'coopP1' | 'coopP2'; field: 'tone'; tone: ToneDirection };

type LaneTarget = SoloLaneTarget | CoopLaneTarget;

interface CaptureState {
  target: LaneTarget;
  /** Slot index to replace, or -1 to append a new key. */
  index: number;
}

function sameLaneTarget(a: LaneTarget, b: LaneTarget): boolean {
  if (a.scope !== b.scope || a.field !== b.field) return false;
  if (a.field === 'tone' && b.field === 'tone') return a.tone === b.tone;
  return true;
}

interface PresetOption {
  id: KeyPresetId;
  label: string;
  subtitle: string;
  recommended?: boolean;
}

const PRESET_OPTIONS: readonly PresetOption[] = [
  {
    id: 'standard',
    label: '标准',
    subtitle: 'DF/JK 击打 + 方向键/WASD 声调（兼容经典）',
  },
  {
    id: 'split',
    label: '双手分离 (推荐)',
    subtitle: 'DF/JK 击打 + 方向键声调（零键位冲突）',
    recommended: true,
  },
  {
    id: 'wasd',
    label: 'WASD',
    subtitle: 'WASD/方向键声调 + J/KL 击打（零键位冲突）',
  },
  {
    id: 'onehand',
    label: '一指禅',
    subtitle: 'AF/DJ 击打 + WASD 声调（单手便携）',
  },
];

const SOLO_ROWS: ReadonlyArray<{ target: SoloLaneTarget; label: string; hint: string }> = [
  { target: { scope: 'solo', field: 'baseLeft' }, label: '左击', hint: '左侧落印 / 合字' },
  { target: { scope: 'solo', field: 'baseRight' }, label: '右击', hint: '右侧落印 / 合字' },
  { target: { scope: 'solo', field: 'accent' }, label: '重音', hint: '爆发 / 勘误 / 顿笔' },
  { target: { scope: 'solo', field: 'overdrive' }, label: '破境', hint: '墨韵满 100% 释放' },
  { target: { scope: 'solo', field: 'tone', tone: 1 }, label: '一声 →', hint: '阴平' },
  { target: { scope: 'solo', field: 'tone', tone: 2 }, label: '二声 ↑', hint: '阳平' },
  { target: { scope: 'solo', field: 'tone', tone: 3 }, label: '三声 ←', hint: '上声' },
  { target: { scope: 'solo', field: 'tone', tone: 4 }, label: '四声 ↓', hint: '去声' },
];

const COOP_ROW_DEFS: ReadonlyArray<{
  makeTarget: (scope: 'coopP1' | 'coopP2') => CoopLaneTarget;
  label: string;
}> = [
  { makeTarget: (scope) => ({ scope, field: 'left' }), label: '左击' },
  { makeTarget: (scope) => ({ scope, field: 'right' }), label: '右击' },
  { makeTarget: (scope) => ({ scope, field: 'accent' }), label: '重音' },
  { makeTarget: (scope) => ({ scope, field: 'tone', tone: 1 }), label: '一声 →' },
  { makeTarget: (scope) => ({ scope, field: 'tone', tone: 2 }), label: '二声 ↑' },
  { makeTarget: (scope) => ({ scope, field: 'tone', tone: 3 }), label: '三声 ←' },
  { makeTarget: (scope) => ({ scope, field: 'tone', tone: 4 }), label: '四声 ↓' },
];

const TONE_DIRS: readonly ToneDirection[] = [1, 2, 3, 4];
const MAX_KEYS_PER_LANE = 3;

const FALLBACK_COOP_P1: CoopKeyGroup = {
  left: ['KeyA', 'KeyF'],
  right: ['KeyD', 'KeyG'],
  accent: ['Space'],
  tone: { 1: ['KeyD'], 2: ['KeyW'], 3: ['KeyA'], 4: ['KeyS'] },
};

const FALLBACK_COOP_P2: CoopKeyGroup = {
  left: ['KeyJ', 'ArrowLeft'],
  right: ['KeyL', 'KeyK', 'ArrowRight'],
  accent: ['Enter', 'ArrowDown'],
  tone: { 1: ['ArrowRight'], 2: ['ArrowUp'], 3: ['ArrowLeft'], 4: ['ArrowDown'] },
};

const FALLBACK_PRESETS: Readonly<Record<KeyPresetId, Omit<KeyBindings, 'coopP1' | 'coopP2'>>> = {
  standard: {
    preset: 'standard',
    baseLeft: ['KeyF', 'KeyD'],
    baseRight: ['KeyJ', 'KeyK'],
    accent: ['Space'],
    overdrive: ['ShiftLeft', 'ShiftRight'],
    tone: {
      1: ['ArrowRight', 'KeyD'],
      2: ['ArrowUp', 'KeyW'],
      3: ['ArrowLeft', 'KeyA'],
      4: ['ArrowDown', 'KeyS'],
    },
  },
  split: {
    preset: 'split',
    baseLeft: ['KeyD', 'KeyF'],
    baseRight: ['KeyJ', 'KeyK'],
    accent: ['Space'],
    overdrive: ['ShiftLeft', 'ShiftRight', 'KeyE'],
    tone: {
      1: ['ArrowRight'],
      2: ['ArrowUp'],
      3: ['ArrowLeft'],
      4: ['ArrowDown'],
    },
  },
  wasd: {
    preset: 'wasd',
    baseLeft: ['KeyJ'],
    baseRight: ['KeyK', 'KeyL'],
    accent: ['Space'],
    overdrive: ['ShiftLeft', 'KeyU'],
    tone: {
      1: ['KeyD', 'ArrowRight'],
      2: ['KeyW', 'ArrowUp'],
      3: ['KeyA', 'ArrowLeft'],
      4: ['KeyS', 'ArrowDown'],
    },
  },
  onehand: {
    preset: 'onehand',
    baseLeft: ['KeyA', 'KeyF'],
    baseRight: ['KeyD', 'KeyJ'],
    accent: ['Space'],
    overdrive: ['ShiftLeft'],
    tone: {
      1: ['KeyD'],
      2: ['KeyW'],
      3: ['KeyA'],
      4: ['KeyS'],
    },
  },
};

const SPECIAL_LABELS: Readonly<Record<string, string>> = {
  ArrowRight: '→',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'SPACE',
  ShiftLeft: 'L-SHIFT',
  ShiftRight: 'R-SHIFT',
  ControlLeft: 'L-CTRL',
  ControlRight: 'R-CTRL',
  AltLeft: 'L-ALT',
  AltRight: 'R-ALT',
  Enter: 'ENTER',
  NumpadEnter: 'ENTER',
  Backspace: 'BKSP',
  Tab: 'TAB',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
};

function defaultFormatKeyCode(code: string): string {
  if (!code) return '—';
  if (SPECIAL_LABELS[code]) return SPECIAL_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `NUM${code.slice(6)}`;
  return code.toUpperCase();
}

function cloneTone(tone: Record<ToneDirection, string[]>): Record<ToneDirection, string[]> {
  return { 1: [...tone[1]], 2: [...tone[2]], 3: [...tone[3]], 4: [...tone[4]] };
}

function cloneCoop(group: CoopKeyGroup): CoopKeyGroup {
  return {
    left: [...group.left],
    right: [...group.right],
    accent: [...group.accent],
    tone: cloneTone(group.tone),
  };
}

function cloneBindings(b: KeyBindings): KeyBindings {
  return {
    preset: b.preset,
    baseLeft: [...b.baseLeft],
    baseRight: [...b.baseRight],
    accent: [...b.accent],
    overdrive: [...b.overdrive],
    tone: cloneTone(b.tone),
    coopP1: cloneCoop(b.coopP1),
    coopP2: cloneCoop(b.coopP2),
  };
}

function fallbackPreset(preset: KeyPresetId): KeyBindings {
  const def = FALLBACK_PRESETS[preset];
  return {
    preset: def.preset,
    baseLeft: [...def.baseLeft],
    baseRight: [...def.baseRight],
    accent: [...def.accent],
    overdrive: [...def.overdrive],
    tone: cloneTone(def.tone),
    coopP1: cloneCoop(FALLBACK_COOP_P1),
    coopP2: cloneCoop(FALLBACK_COOP_P2),
  };
}

function fallbackFindConflicts(b: KeyBindings): string[] {
  const groups: readonly (readonly string[])[] = [
    b.baseLeft,
    b.baseRight,
    b.accent,
    b.overdrive,
    ...TONE_DIRS.map((d) => b.tone[d]),
  ];
  const seen = new Set<string>();
  const conflicts = new Set<string>();
  for (const group of groups) {
    for (const code of new Set(group)) {
      if (!code) continue;
      if (seen.has(code)) conflicts.add(code);
      else seen.add(code);
    }
  }
  return Array.from(conflicts);
}

function fallbackFindCoopConflicts(b: KeyBindings): string[] {
  const collect = (g: CoopKeyGroup): Set<string> => {
    const out = new Set<string>([...g.left, ...g.right, ...g.accent]);
    for (const d of TONE_DIRS) {
      for (const c of g.tone[d]) out.add(c);
    }
    out.delete('');
    return out;
  };
  const p1 = collect(b.coopP1);
  const p2 = collect(b.coopP2);
  return Array.from(p1).filter((c) => p2.has(c));
}

export class KeybindModal {
  public readonly el: HTMLElement;

  private readonly callbacks: KeybindModalCallbacks;
  private draft: KeyBindings = fallbackPreset('standard');
  private activeTab: ModalTab = 'solo';
  private capture: CaptureState | null = null;
  private openState = false;

  private readonly closeBtn: HTMLButtonElement;
  private readonly presetBtns = new Map<KeyPresetId, HTMLButtonElement>();
  private readonly presetSubtitleEl: HTMLElement;
  private readonly tabSoloBtn: HTMLButtonElement;
  private readonly tabCoopBtn: HTMLButtonElement;
  private readonly conflictEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly cancelBtn: HTMLButtonElement;
  private readonly saveBtn: HTMLButtonElement;

  constructor(callbacks: KeybindModalCallbacks) {
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'modal-overlay keybind-modal';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', '改键设置');
    this.el.hidden = true;

    this.el.innerHTML = `
      <div class="editorial-card modal-card keybind-card">
        <span class="card-corners" aria-hidden="true"></span>

        <header class="modal-header">
          <div class="modal-header-main">
            <span class="modal-kicker">KEYBINDINGS · 键位方案</span>
            <h2 class="modal-title">改键设置</h2>
          </div>
          <button type="button" class="modal-close-btn" data-role="close" aria-label="关闭">×</button>
        </header>

        <div class="kb-presets-wrap">
          <div class="kb-presets" role="group" aria-label="键位预设" data-role="presets"></div>
          <p class="kb-preset-sub" data-role="preset-sub"></p>
        </div>

        <div class="kb-tabs" role="tablist" aria-label="键位分组">
          <button type="button" class="kb-tab is-active" role="tab" aria-selected="true" data-kb-tab="solo">单人键位</button>
          <button type="button" class="kb-tab" role="tab" aria-selected="false" data-kb-tab="coop">双人联句 (P1 / P2)</button>
        </div>

        <div class="inline-error is-warning kb-conflict" data-role="conflict" role="status" hidden></div>

        <div class="kb-body" data-role="body"></div>

        <footer class="modal-footer">
          <button type="button" class="btn btn--ghost btn--compact" data-role="reset">恢复默认</button>
          <div class="modal-footer-right">
            <button type="button" class="btn btn--compact" data-role="cancel">取消</button>
            <button type="button" class="btn btn--primary btn--compact" data-role="save">保存关闭</button>
          </div>
        </footer>
      </div>
    `;

    this.closeBtn = this.query<HTMLButtonElement>('[data-role="close"]');
    const presetsEl = this.query<HTMLElement>('[data-role="presets"]');
    this.presetSubtitleEl = this.query<HTMLElement>('[data-role="preset-sub"]');
    this.tabSoloBtn = this.query<HTMLButtonElement>('[data-kb-tab="solo"]');
    this.tabCoopBtn = this.query<HTMLButtonElement>('[data-kb-tab="coop"]');
    this.conflictEl = this.query<HTMLElement>('[data-role="conflict"]');
    this.bodyEl = this.query<HTMLElement>('[data-role="body"]');
    this.resetBtn = this.query<HTMLButtonElement>('[data-role="reset"]');
    this.cancelBtn = this.query<HTMLButtonElement>('[data-role="cancel"]');
    this.saveBtn = this.query<HTMLButtonElement>('[data-role="save"]');

    for (const opt of PRESET_OPTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kb-preset-btn';
      btn.dataset.preset = opt.id;
      btn.textContent = opt.label;
      if (opt.recommended) btn.classList.add('is-recommended');
      btn.addEventListener('click', () => {
        this.cancelCapture();
        const next = this.callbacks.onSelectPreset
          ? this.callbacks.onSelectPreset(opt.id)
          : fallbackPreset(opt.id);
        this.draft = cloneBindings(next);
        this.draft.preset = opt.id;
        this.render();
      });
      presetsEl.appendChild(btn);
      this.presetBtns.set(opt.id, btn);
    }

    this.tabSoloBtn.addEventListener('click', () => this.setTab('solo'));
    this.tabCoopBtn.addEventListener('click', () => this.setTab('coop'));

    this.closeBtn.addEventListener('click', () => this.close());
    this.cancelBtn.addEventListener('click', () => this.close());
    this.el.addEventListener('click', (event) => {
      if (event.target === this.el) {
        if (this.capture) {
          this.cancelCapture();
        } else {
          this.close();
        }
      }
    });

    this.resetBtn.addEventListener('click', () => {
      this.cancelCapture();
      const fresh = this.callbacks.onResetDefault
        ? this.callbacks.onResetDefault()
        : fallbackPreset('standard');
      this.draft = cloneBindings(fresh);
      this.render();
    });

    this.saveBtn.addEventListener('click', () => {
      this.cancelCapture();
      const committed = cloneBindings(this.draft);
      this.callbacks.onSave(committed);
      this.close();
    });
  }

  public open(currentBindings: KeyBindings): void {
    this.cancelCapture();
    this.draft = cloneBindings(currentBindings);
    this.activeTab = 'solo';
    this.openState = true;
    this.el.hidden = false;
    window.addEventListener('keydown', this.handleWindowKeyDown, true);
    this.render();
  }

  public close(): void {
    if (!this.openState) return;
    this.cancelCapture();
    this.openState = false;
    this.el.hidden = true;
    window.removeEventListener('keydown', this.handleWindowKeyDown, true);
    this.callbacks.onClose?.();
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public dispose(): void {
    this.cancelCapture();
    this.openState = false;
    window.removeEventListener('keydown', this.handleWindowKeyDown, true);
  }

  private setTab(tab: ModalTab): void {
    if (this.activeTab === tab) return;
    this.cancelCapture();
    this.activeTab = tab;
    this.render();
  }

  private getKeyList(target: LaneTarget): string[] {
    if (target.scope === 'solo') {
      return target.field === 'tone' ? this.draft.tone[target.tone] : this.draft[target.field];
    }
    const group = this.draft[target.scope];
    return target.field === 'tone' ? group.tone[target.tone] : group[target.field];
  }

  private setKeyList(target: LaneTarget, next: string[]): void {
    if (target.scope === 'solo') {
      if (target.field === 'tone') this.draft.tone[target.tone] = next;
      else this.draft[target.field] = next;
      return;
    }
    const group = this.draft[target.scope];
    if (target.field === 'tone') group.tone[target.tone] = next;
    else group[target.field] = next;
  }

  private formatCode(code: string): string {
    return this.callbacks.formatKeyCode ? this.callbacks.formatKeyCode(code) : defaultFormatKeyCode(code);
  }

  private isCapturing(target: LaneTarget, index: number): boolean {
    return (
      this.capture !== null &&
      this.capture.index === index &&
      sameLaneTarget(this.capture.target, target)
    );
  }

  private startCapture(target: LaneTarget, index: number): void {
    if (this.isCapturing(target, index)) {
      this.cancelCapture();
      return;
    }
    this.capture = { target, index };
    this.renderBodyAndConflicts();
  }

  private cancelCapture(): void {
    if (!this.capture) return;
    this.capture = null;
    if (this.openState) {
      this.renderBodyAndConflicts();
    }
  }

  private readonly handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (!this.openState) return;

    if (this.capture) {
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Escape') {
        this.cancelCapture();
        return;
      }
      if (!event.code) return;
      const { target, index } = this.capture;
      const current = [...this.getKeyList(target)];
      if (index >= 0 && index < current.length) {
        current[index] = event.code;
      } else {
        current.push(event.code);
      }
      const deduped = Array.from(new Set(current.filter((c) => c.length > 0)));
      if (deduped.length > 0) {
        this.setKeyList(target, deduped);
      }
      this.capture = null;
      this.renderBodyAndConflicts();
      return;
    }

    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  };

  private render(): void {
    for (const [id, btn] of this.presetBtns) {
      const active = id === this.draft.preset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    const presetMeta = PRESET_OPTIONS.find((p) => p.id === this.draft.preset);
    this.presetSubtitleEl.textContent = presetMeta?.subtitle ?? '';

    const isSolo = this.activeTab === 'solo';
    this.tabSoloBtn.classList.toggle('is-active', isSolo);
    this.tabSoloBtn.setAttribute('aria-selected', String(isSolo));
    this.tabCoopBtn.classList.toggle('is-active', !isSolo);
    this.tabCoopBtn.setAttribute('aria-selected', String(!isSolo));

    this.renderBodyAndConflicts();
  }

  private renderBodyAndConflicts(): void {
    const soloConflicts = this.callbacks.findConflicts
      ? this.callbacks.findConflicts(this.draft)
      : fallbackFindConflicts(this.draft);
    const coopConflicts = this.callbacks.findCoopConflicts
      ? this.callbacks.findCoopConflicts(this.draft)
      : fallbackFindCoopConflicts(this.draft);

    const activeConflicts = this.activeTab === 'solo' ? soloConflicts : coopConflicts;
    const conflictSet = new Set<string>(activeConflicts);

    if (activeConflicts.length > 0) {
      const labels = activeConflicts.map((c) => this.formatCode(c)).join('、');
      this.conflictEl.textContent =
        this.activeTab === 'solo'
          ? `键位复用提示：${labels} 同时绑定在多个轨道（可改用「双手分离」消除冲突）。`
          : `双人冲突警告：${labels} 同时分配给了 P1 与 P2，请调整以免互相抢键。`;
      this.conflictEl.hidden = false;
    } else {
      this.conflictEl.hidden = true;
    }

    this.bodyEl.replaceChildren();
    if (this.activeTab === 'solo') {
      const list = document.createElement('div');
      list.className = 'kb-rows';
      for (const row of SOLO_ROWS) {
        list.appendChild(this.createRow(row.label, row.hint, row.target, conflictSet));
      }
      this.bodyEl.appendChild(list);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'kb-coop-grid';

    grid.appendChild(this.createCoopColumn('coopP1', 'P1 · 青墨（左侧）', 'is-p1', conflictSet));
    grid.appendChild(this.createCoopColumn('coopP2', 'P2 · 朱砂（右侧）', 'is-p2', conflictSet));
    this.bodyEl.appendChild(grid);
  }

  private createCoopColumn(
    scope: 'coopP1' | 'coopP2',
    title: string,
    extraClass: string,
    conflictSet: ReadonlySet<string>,
  ): HTMLElement {
    const col = document.createElement('div');
    col.className = `kb-coop-col ${extraClass}`;

    const heading = document.createElement('div');
    heading.className = 'kb-coop-heading';
    heading.textContent = title;
    col.appendChild(heading);

    const rows = document.createElement('div');
    rows.className = 'kb-rows kb-rows--compact';
    for (const def of COOP_ROW_DEFS) {
      rows.appendChild(this.createRow(def.label, '', def.makeTarget(scope), conflictSet));
    }
    col.appendChild(rows);
    return col;
  }

  private createRow(
    label: string,
    hint: string,
    target: LaneTarget,
    conflictSet: ReadonlySet<string>,
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'kb-row';

    const info = document.createElement('div');
    info.className = 'kb-row-info';
    const nameEl = document.createElement('span');
    nameEl.className = 'kb-row-label';
    nameEl.textContent = label;
    info.appendChild(nameEl);
    if (hint) {
      const hintEl = document.createElement('span');
      hintEl.className = 'kb-row-hint';
      hintEl.textContent = hint;
      info.appendChild(hintEl);
    }

    const slots = document.createElement('div');
    slots.className = 'kb-slots';

    const codes = this.getKeyList(target);
    codes.forEach((code, idx) => {
      const wrap = document.createElement('span');
      wrap.className = 'kb-slot-wrap';

      const slotBtn = document.createElement('button');
      slotBtn.type = 'button';
      slotBtn.className = 'kb-slot';
      const listening = this.isCapturing(target, idx);
      slotBtn.textContent = listening ? '请按键… (ESC 取消)' : this.formatCode(code);
      slotBtn.title = `${code} — 点击重新绑定`;
      if (listening) {
        slotBtn.classList.add('is-listening');
      } else if (conflictSet.has(code)) {
        slotBtn.classList.add('is-conflict');
      }
      slotBtn.addEventListener('click', () => this.startCapture(target, idx));
      wrap.appendChild(slotBtn);

      if (codes.length > 1) {
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'kb-slot-rm';
        rmBtn.textContent = '×';
        rmBtn.setAttribute('aria-label', `移除 ${label} 键位 ${this.formatCode(code)}`);
        rmBtn.addEventListener('click', () => {
          this.cancelCapture();
          const next = this.getKeyList(target).filter((_, i) => i !== idx);
          if (next.length > 0) {
            this.setKeyList(target, next);
            this.renderBodyAndConflicts();
          }
        });
        wrap.appendChild(rmBtn);
      }

      slots.appendChild(wrap);
    });

    if (codes.length < MAX_KEYS_PER_LANE) {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'kb-slot kb-slot--add';
      const listeningAdd = this.isCapturing(target, -1);
      addBtn.textContent = listeningAdd ? '请按键… (ESC 取消)' : '+';
      if (listeningAdd) addBtn.classList.add('is-listening');
      addBtn.title = `为「${label}」添加备用键`;
      addBtn.setAttribute('aria-label', `为 ${label} 添加备用键`);
      addBtn.addEventListener('click', () => this.startCapture(target, -1));
      slots.appendChild(addBtn);
    }

    row.append(info, slots);
    return row;
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`KeybindModal missing element: ${selector}`);
    }
    return node;
  }
}
