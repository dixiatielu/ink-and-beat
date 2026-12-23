import { isAccentNote, sampleHoldPath, type ChartNote, type FxTag, type ThemeId } from '../chart';
import {
  DEFAULT_CAMERA_STATE,
  DEFAULT_INK_STATE,
  resolveModifierEffects,
  type CameraState,
  type CoopKeyGroup,
  type EngineEvent,
  type FrameSnapshot,
  type KeyBindings,
  type NoteRuntimeState,
} from '../engine';
import { BackgroundRenderer, type BackgroundRenderExtras } from './background';
import { EffectsManager, type CoopKeyDockCodes, type KeyDockCodes, type RenderPointerTrail } from './effects';
import {
  computeNoteLayout,
  isNoteVisible,
  renderHoldTrail,
  renderNote,
  renderPhraseConnectors,
  type NoteRenderContext,
} from './noteRenderer';
import { ParticleSystem } from './particles';
import {
  DEFAULT_COOP_P1_LABELS,
  DEFAULT_COOP_P2_LABELS,
  DEFAULT_KEY_LABELS,
  FONT_SANS_CN,
  FONT_SERIF_CN,
  THEMES,
  clamp,
  createStageMetrics,
  formatShortKeyCode,
  lerp,
  makeFont,
  resolveKeyLabels,
  type ResolvedKeyLabels,
  type StageKeyLabels,
  type StageMetrics,
} from './themes';

const PUNCT_OR_SPACE_RE = /[\s·・,，.。!！?？、;；:："'“”‘’()（）—\-~～]/;

const DEFAULT_DOCK_CODES: KeyDockCodes = {
  left: ['KeyF', 'KeyD'],
  right: ['KeyJ', 'KeyK'],
  accent: ['Space'],
  overdrive: ['ShiftLeft', 'ShiftRight'],
  tone: {
    1: ['ArrowRight', 'KeyD'],
    2: ['ArrowUp', 'KeyW'],
    3: ['ArrowLeft', 'KeyA'],
    4: ['ArrowDown', 'KeyS'],
  },
};

const DEFAULT_COOP_P1_DOCK_CODES: CoopKeyDockCodes = {
  left: ['KeyA', 'KeyF'],
  right: ['KeyD', 'KeyG'],
  accent: ['Space'],
  tone: {
    1: ['KeyD'],
    2: ['KeyW'],
    3: ['KeyA'],
    4: ['KeyS'],
  },
};

const DEFAULT_COOP_P2_DOCK_CODES: CoopKeyDockCodes = {
  left: ['KeyJ', 'ArrowLeft'],
  right: ['KeyL', 'KeyK', 'ArrowRight'],
  accent: ['Enter', 'ArrowDown'],
  tone: {
    1: ['ArrowRight'],
    2: ['ArrowUp'],
    3: ['ArrowLeft'],
    4: ['ArrowDown'],
  },
};

export class StageRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly background: BackgroundRenderer;
  private readonly particles: ParticleSystem;
  private readonly effects: EffectsManager;

  private metrics: StageMetrics;
  private activeTheme: ThemeId = 'ink';
  private hitEnergy = 0;
  private lastIdleMs: number | null = null;
  private idleMoteTimer = 0;
  private overdriveMoteTimer = 0;
  private disposed = false;

  private smoothCam: CameraState = { ...DEFAULT_CAMERA_STATE };
  private lastMirrorX = false;
  private lastKuangcao = false;
  private pointerTrails: readonly RenderPointerTrail[] = [];
  private keyLabels: ResolvedKeyLabels = DEFAULT_KEY_LABELS;
  private dockCodes: KeyDockCodes = DEFAULT_DOCK_CODES;
  private coopP1Labels: ResolvedKeyLabels = DEFAULT_COOP_P1_LABELS;
  private coopP2Labels: ResolvedKeyLabels = DEFAULT_COOP_P2_LABELS;
  private coopP1Codes: CoopKeyDockCodes = DEFAULT_COOP_P1_DOCK_CODES;
  private coopP2Codes: CoopKeyDockCodes = DEFAULT_COOP_P2_DOCK_CODES;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Failed to acquire 2D rendering context for StageRenderer');
    }
    this.ctx = context;
    this.background = new BackgroundRenderer();
    this.particles = new ParticleSystem();
    this.effects = new EffectsManager();
    this.metrics = createStageMetrics(1280, 720, 1);
    this.resize();
  }

  public resize(width?: number, height?: number): void {
    if (this.disposed) return;

    let viewW = width;
    let viewH = height;

    if (viewW === undefined || viewH === undefined) {
      const parentRect = this.canvas.parentElement?.getBoundingClientRect();
      const selfRect = this.canvas.getBoundingClientRect();
      if (viewW === undefined) {
        viewW =
          (parentRect && parentRect.width > 0 ? parentRect.width : 0) ||
          (selfRect.width > 0 ? selfRect.width : 0) ||
          window.innerWidth ||
          1280;
      }
      if (viewH === undefined) {
        viewH =
          (parentRect && parentRect.height > 0 ? parentRect.height : 0) ||
          (selfRect.height > 0 ? selfRect.height : 0) ||
          window.innerHeight ||
          720;
      }
    }

    const safeW = Math.max(1, Math.round(viewW));
    const safeH = Math.max(1, Math.round(viewH));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.metrics = createStageMetrics(safeW, safeH, dpr);

    const pixelW = Math.max(1, Math.round(safeW * dpr));
    const pixelH = Math.max(1, Math.round(safeH * dpr));
    if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
      this.canvas.width = pixelW;
      this.canvas.height = pixelH;
    }
    this.canvas.style.width = `${safeW}px`;
    this.canvas.style.height = `${safeH}px`;

    this.background.resize(safeW, safeH);
    this.effects.resize(pixelW, pixelH);
  }

  public reset(initialTheme: ThemeId = 'ink'): void {
    this.activeTheme = initialTheme;
    this.hitEnergy = 0;
    this.lastIdleMs = null;
    this.idleMoteTimer = 0;
    this.overdriveMoteTimer = 0;
    this.smoothCam = { ...DEFAULT_CAMERA_STATE };
    this.lastMirrorX = false;
    this.lastKuangcao = false;
    this.pointerTrails = [];
    this.particles.setOverdrive(false);
    this.particles.setKuangcao(false);
    this.particles.clear();
    this.effects.reset();
  }

  public setPointerTrails(trails: readonly RenderPointerTrail[] | null | undefined): void {
    this.pointerTrails = trails ?? [];
  }

  public setKeyLabels(labels: StageKeyLabels | null | undefined): void {
    this.keyLabels = resolveKeyLabels(labels);
    if (labels?.coopP1) {
      this.coopP1Labels = resolveKeyLabels(labels.coopP1, DEFAULT_COOP_P1_LABELS);
    }
    if (labels?.coopP2) {
      this.coopP2Labels = resolveKeyLabels(labels.coopP2, DEFAULT_COOP_P2_LABELS);
    }
  }

  public setKeyBindings(bindings: KeyBindings | null | undefined): void {
    if (!bindings) {
      this.keyLabels = DEFAULT_KEY_LABELS;
      this.dockCodes = DEFAULT_DOCK_CODES;
      this.coopP1Labels = DEFAULT_COOP_P1_LABELS;
      this.coopP2Labels = DEFAULT_COOP_P2_LABELS;
      this.coopP1Codes = DEFAULT_COOP_P1_DOCK_CODES;
      this.coopP2Codes = DEFAULT_COOP_P2_DOCK_CODES;
      return;
    }
    const pick = (arr: readonly string[], fallback: string) =>
      arr.length > 0 ? formatShortKeyCode(arr[0]) : fallback;
    const hasBothShifts = bindings.overdrive.includes('ShiftLeft') && bindings.overdrive.includes('ShiftRight');
    const overdriveLabel = hasBothShifts ? 'SHIFT' : pick(bindings.overdrive, 'SHIFT');
    this.keyLabels = resolveKeyLabels({
      left: pick(bindings.baseLeft, 'F'),
      right: pick(bindings.baseRight, 'J'),
      accent: pick(bindings.accent, 'SPC'),
      overdrive: overdriveLabel,
      tone: {
        1: pick(bindings.tone[1], '→'),
        2: pick(bindings.tone[2], '↑'),
        3: pick(bindings.tone[3], '←'),
        4: pick(bindings.tone[4], '↓'),
      },
    });
    this.dockCodes = {
      left: [...bindings.baseLeft],
      right: [...bindings.baseRight],
      accent: [...bindings.accent],
      overdrive: [...bindings.overdrive],
      tone: {
        1: [...bindings.tone[1]],
        2: [...bindings.tone[2]],
        3: [...bindings.tone[3]],
        4: [...bindings.tone[4]],
      },
    };
    const buildCoopLabels = (group: CoopKeyGroup, fallback: ResolvedKeyLabels): ResolvedKeyLabels =>
      resolveKeyLabels(
        {
          left: pick(group.left, fallback.left),
          right: pick(group.right, fallback.right),
          accent: pick(group.accent, fallback.accent),
          overdrive: overdriveLabel,
          tone: {
            1: pick(group.tone[1], fallback.tone[1]),
            2: pick(group.tone[2], fallback.tone[2]),
            3: pick(group.tone[3], fallback.tone[3]),
            4: pick(group.tone[4], fallback.tone[4]),
          },
        },
        fallback,
      );
    const buildCoopCodes = (group: CoopKeyGroup): CoopKeyDockCodes => ({
      left: [...group.left],
      right: [...group.right],
      accent: [...group.accent],
      tone: {
        1: [...group.tone[1]],
        2: [...group.tone[2]],
        3: [...group.tone[3]],
        4: [...group.tone[4]],
      },
    });
    this.coopP1Labels = buildCoopLabels(bindings.coopP1, DEFAULT_COOP_P1_LABELS);
    this.coopP2Labels = buildCoopLabels(bindings.coopP2, DEFAULT_COOP_P2_LABELS);
    this.coopP1Codes = buildCoopCodes(bindings.coopP1);
    this.coopP2Codes = buildCoopCodes(bindings.coopP2);
  }

  public setPreviewTheme(theme: ThemeId): void {
    if (theme === this.activeTheme) return;
    const prev = this.activeTheme;
    this.activeTheme = theme;
    this.effects.startTransition(prev, theme, 520);
    this.effects.addFlash(theme === 'glitch' ? 0.2 : 0.14);
  }

  private toEventScreen(nx: number, ny: number): { x: number; y: number } {
    return this.metrics.toScreen(this.lastMirrorX ? 1 - nx : nx, ny);
  }

  private dispatchFx(fx: FxTag, p: { x: number; y: number }, intensity: number, note?: ChartNote, text?: string): void {
    const { metrics } = this;
    const safeInt = clamp(intensity || 1, 0.4, 2);
    switch (fx) {
      case 'shake':
        this.effects.addShake(safeInt);
        break;
      case 'slash': {
        const angle = this.effects.spawnSlash(
          p.x,
          p.y,
          note,
          text ?? note?.text ?? '',
          this.activeTheme,
          safeInt,
          metrics,
        );
        this.particles.spawnSlashSparks(p.x, p.y, angle, this.activeTheme, safeInt, metrics.unit);
        this.effects.addShake(0.36 * safeInt);
        this.effects.addFlash(
          0.13 * clamp(safeInt, 0.5, 1.5),
          this.activeTheme === 'ink' ? '#fff4e6' : '#e8fdff',
        );
        break;
      }
      case 'rain': {
        const layout = note ? computeNoteLayout(note, metrics.unit, metrics.stageH) : null;
        const spanW = layout ? Math.max(layout.targetR * 2.1, metrics.unit * 0.18) : metrics.stageW * 0.52;
        const spanH = layout ? Math.max(layout.targetR * 1.4, metrics.unit * 0.14) : metrics.stageH * 0.18;
        const floorY = metrics.stageY + metrics.stageH * 1.03;
        this.particles.spawnRain(p.x, p.y, spanW, spanH, floorY, this.activeTheme, safeInt, metrics.unit);
        break;
      }
      case 'burst':
        this.particles.spawnBurst(p.x, p.y, this.activeTheme, safeInt, metrics.unit);
        this.hitEnergy = Math.min(1, this.hitEnergy + 0.3 * safeInt);
        break;
      case 'wind':
        this.particles.spawnWindGust(metrics.viewW, metrics.viewH, this.activeTheme, safeInt, metrics.unit);
        this.effects.windImpulse(420 * safeInt * (metrics.unit / 600));
        this.effects.addShake(0.2 * safeInt);
        break;
      case 'water':
        this.particles.spawnWaterRipple(p.x, p.y, this.activeTheme, safeInt, metrics.unit);
        break;
      case 'mirror':
        this.effects.triggerMirrorFlash(this.activeTheme);
        this.effects.addFlash(0.18, '#e8fbff');
        this.effects.addShake(0.24 * safeInt);
        break;
      case 'fall':
        this.particles.spawnFallPetals(p.x, p.y, this.activeTheme, safeInt, metrics.unit);
        break;
      case 'fire':
        this.particles.spawnFireEmbers(p.x, p.y, this.activeTheme, safeInt, metrics.unit);
        this.hitEnergy = Math.min(1, this.hitEnergy + 0.24 * safeInt);
        break;
      case 'blade':
        this.effects.spawnBladeCross(p.x, p.y, this.activeTheme, safeInt, metrics);
        this.particles.spawnBladeCross(p.x, p.y, this.activeTheme, safeInt, metrics.unit);
        this.effects.addShake(0.45 * safeInt);
        this.effects.addFlash(0.15, this.activeTheme === 'ink' ? '#fff4e6' : '#e8fdff');
        break;
      case 'glitchBurst':
        this.particles.spawnGlitchBurst(p.x, p.y, safeInt, metrics.unit);
        this.effects.bumpGlitch(0.75 * safeInt);
        this.effects.addShake(0.32 * safeInt);
        break;
      case 'inkSplatter':
        this.particles.spawnInkSplatter(p.x, p.y, this.activeTheme, safeInt, metrics.unit);
        this.effects.addShake(0.24 * safeInt);
        break;
    }
  }

  public pushEvents(events: readonly EngineEvent[]): void {
    if (events.length === 0 || this.disposed) return;

    // Pre-scan to avoid double-stamping or double-firing semantic FX in the same batch
    const slashedNoteIds = new Set<string>();
    const fusedNoteIds = new Set<string>();
    const purifiedNoteIds = new Set<string>();
    const restNoteIds = new Set<string>();
    const explicitFxKeys = new Set<string>();
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind === 'fx') {
        if (ev.fx === 'slash' && ev.note) slashedNoteIds.add(ev.note.id);
        explicitFxKeys.add(`${ev.note?.id ?? '*'}:${ev.fx}`);
      } else if (ev.kind === 'fuseHit') {
        fusedNoteIds.add(ev.note.id);
      } else if (ev.kind === 'corruptPurify') {
        purifiedNoteIds.add(ev.note.id);
      } else if (ev.kind === 'restResult') {
        restNoteIds.add(ev.note.id);
      }
    }

    const { metrics } = this;
    const s = metrics.unit / 600;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.kind) {
        case 'themeChange': {
          const prev = ev.from;
          this.activeTheme = ev.to;
          this.effects.startTransition(prev, ev.to, ev.transitionMs);
          if (ev.transitionMs > 0 && prev !== ev.to) {
            this.effects.addFlash(
              ev.to === 'glitch' ? 0.28 : 0.14,
              ev.to === 'glitch' ? '#d9fbff' : '#f4e8ce',
              ev.to === 'ink' ? 16 : 11,
            );
            this.hitEnergy = Math.min(1, this.hitEnergy + 0.72);
          }
          break;
        }

        case 'judge': {
          if (ev.note.type === 'choice' || (ev.note.type === 'rest' && restNoteIds.has(ev.note.id))) {
            break;
          }
          const p = this.toEventScreen(ev.x, ev.y);
          const isAccent = isAccentNote(ev.note);
          const isPerfect = ev.judgement === 'PERFECT';
          this.effects.spawnJudgement(
            p.x,
            p.y,
            ev.judgement,
            ev.timing,
            ev.isDouble,
            this.activeTheme,
            metrics,
          );

          if (ev.judgement !== 'MISS') {
            this.hitEnergy = Math.min(1, this.hitEnergy + (isAccent || ev.isDouble ? 0.55 : isPerfect ? 0.38 : 0.24));
            const np = this.toEventScreen(ev.note.x, ev.note.y);
            const hasWater = ev.note.semantic === 'water';
            const canStamp =
              !slashedNoteIds.has(ev.note.id) &&
              !(ev.note.type === 'fuse' && fusedNoteIds.has(ev.note.id)) &&
              !(ev.note.type === 'corrupt' && purifiedNoteIds.has(ev.note.id)) &&
              (ev.note.type === 'tap' ||
                ev.note.type === 'tone' ||
                ev.note.type === 'pingze' ||
                ev.note.type === 'charge' ||
                ev.note.type === 'gliss');
            if (canStamp) {
              this.effects.spawnStampedGlyph(ev.note, np.x, np.y, this.activeTheme, metrics, {
                waterReflection: hasWater,
                ringBurst: ev.note.type === 'charge',
                kuangcao: this.lastKuangcao,
              });
            }
            if (ev.note.type === 'tap') {
              this.particles.spawnTapHit(p.x, p.y, this.activeTheme, isAccent, isPerfect, metrics.unit);
            } else if (ev.note.type === 'charge') {
              this.particles.spawnChargeRelease(p.x, p.y, this.activeTheme, metrics.unit);
              this.effects.addShake(0.36);
            } else if (ev.note.type === 'pingze') {
              const pol = ev.note.polarity ?? (ev.note.tone === 3 || ev.note.tone === 4 ? 'ze' : 'ping');
              this.particles.spawnToneHit(p.x, p.y, pol === 'ping' ? 1 : 4, this.activeTheme, metrics.unit);
            }
            const sem = ev.note.semantic;
            if (sem && !explicitFxKeys.has(`${ev.note.id}:${sem}`) && !explicitFxKeys.has(`*:${sem}`)) {
              this.dispatchFx(sem, p, isPerfect ? 1 : 0.8, ev.note);
            }
            if (this.activeTheme === 'glitch') {
              this.effects.bumpGlitch(isAccent || ev.isDouble ? 0.56 : 0.26);
            }
          } else {
            this.particles.spawnMiss(p.x, p.y, this.activeTheme, metrics.unit);
          }
          break;
        }

        case 'holdStart': {
          const p = this.toEventScreen(ev.note.x, ev.note.y);
          const isAccent = isAccentNote(ev.note);
          this.particles.spawnTapHit(
            p.x,
            p.y,
            this.activeTheme,
            isAccent,
            ev.judgement === 'PERFECT',
            metrics.unit,
          );
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.3);
          if (this.activeTheme === 'glitch') {
            this.effects.bumpGlitch(0.24);
          }
          break;
        }

        case 'holdTick': {
          const p = this.toEventScreen(ev.x, ev.y);
          const sp = sampleHoldPath(ev.note, ev.progress);
          const pNext = this.toEventScreen(
            sp.x + Math.cos(sp.angle) * 0.01,
            sp.y + Math.sin(sp.angle) * 0.01,
          );
          const screenAngle = Math.atan2(pNext.y - p.y, pNext.x - p.x);
          this.particles.spawnHoldTick(
            p.x,
            p.y,
            screenAngle,
            this.activeTheme,
            isAccentNote(ev.note),
            metrics.unit,
          );
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.07);
          break;
        }

        case 'holdBend': {
          if (ev.hit) {
            const p = this.toEventScreen(ev.x, ev.y);
            this.particles.spawnHoldBend(p.x, p.y, ev.tone, this.activeTheme, metrics.unit);
            this.effects.spawnCallout(p.x, p.y - 24 * s, '折笔!', this.activeTheme, 'gold');
            this.hitEnergy = Math.min(1, this.hitEnergy + 0.16);
          }
          break;
        }

        case 'holdEnd': {
          const p = this.toEventScreen(ev.x, ev.y);
          if (ev.completed) {
            const head = this.toEventScreen(ev.note.x, ev.note.y);
            this.effects.spawnStampedGlyph(ev.note, head.x, head.y, this.activeTheme, metrics, {
              waterReflection: ev.note.semantic === 'water',
              kuangcao: this.lastKuangcao,
            });
            if (ev.note.releaseTip) {
              this.particles.spawnHoldTip(p.x, p.y, this.activeTheme, metrics.unit);
              this.effects.spawnCallout(p.x, p.y - 26 * s, ev.note.releaseTip === 'space' ? '收笔!' : '提笔!', this.activeTheme, 'gold');
            } else {
              this.particles.spawnBurst(p.x, p.y, this.activeTheme, 0.78, metrics.unit);
            }
            this.effects.spawnJudgement(p.x, p.y, ev.judgement, 'EXACT', false, this.activeTheme, metrics);
            this.hitEnergy = Math.min(1, this.hitEnergy + 0.36);
            if (this.activeTheme === 'glitch') {
              this.effects.bumpGlitch(0.32);
            }
          } else if (ev.judgement === 'GOOD') {
            this.effects.spawnJudgement(p.x, p.y, 'GOOD', 'EARLY', false, this.activeTheme, metrics);
          }
          break;
        }

        case 'mashHit': {
          const p = this.toEventScreen(ev.note.x, ev.note.y);
          const ratio = clamp(ev.count / Math.max(1, ev.target), 0, 1);
          this.effects.triggerMashHit(ev.note.id, ratio, ev.alternated);
          this.particles.spawnMashHit(p.x, p.y, this.activeTheme, ratio, metrics.unit);
          this.effects.addShake(0.18 + ratio * 0.16);
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.22);
          if (this.activeTheme === 'glitch') {
            this.effects.bumpGlitch(0.2 + ratio * 0.2);
          }
          break;
        }

        case 'mashComplete': {
          this.effects.clearMashPulse(ev.note.id);
          const p = this.toEventScreen(ev.note.x, ev.note.y);
          if (ev.judgement !== 'MISS') {
            this.particles.spawnMashComplete(p.x, p.y, this.activeTheme, metrics.unit);
            if (!slashedNoteIds.has(ev.note.id)) {
              this.effects.spawnStampedGlyph(ev.note, p.x, p.y, this.activeTheme, metrics, {
                kuangcao: this.lastKuangcao,
              });
            }
            this.effects.addShake(0.85);
            this.effects.addFlash(0.18);
            this.hitEnergy = Math.min(1, this.hitEnergy + 0.78);
            if (this.activeTheme === 'glitch') {
              this.effects.bumpGlitch(0.75);
            }
          }
          break;
        }

        case 'fuseHit': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.particles.spawnFuseHit(p.x, p.y, this.activeTheme, metrics.unit);
          this.effects.spawnStampedGlyph(ev.note, p.x, p.y, this.activeTheme, metrics, {
            ringBurst: true,
            waterReflection: ev.note.semantic === 'water',
            kuangcao: this.lastKuangcao,
            customColor: this.activeTheme === 'ink' ? THEMES.ink.accentDeep : '#ffffff',
          });
          this.effects.spawnCallout(p.x, p.y + 42 * s, '合字!', this.activeTheme, 'gold');
          this.effects.addShake(0.42);
          this.effects.addFlash(0.14);
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.55);
          if (this.activeTheme === 'glitch') this.effects.bumpGlitch(0.5);
          break;
        }

        case 'splitStep': {
          const p = this.toEventScreen(ev.x, ev.y);
          const angle = this.effects.spawnSplitPart(
            p.x,
            p.y,
            ev.part,
            ev.stepIndex,
            ev.totalSteps,
            ev.note.structure ?? 'lr',
            this.activeTheme,
            metrics,
          );
          this.particles.spawnSplitCleave(p.x, p.y, angle, this.activeTheme, metrics.unit);
          this.effects.addShake(ev.completed ? 0.4 : 0.22);
          this.hitEnergy = Math.min(1, this.hitEnergy + (ev.completed ? 0.42 : 0.18));
          if (ev.completed) {
            this.effects.addFlash(0.12);
            if (this.activeTheme === 'glitch') this.effects.bumpGlitch(0.42);
          }
          break;
        }

        case 'chargeStart': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.particles.spawnChargeStart(p.x, p.y, this.activeTheme, metrics.unit);
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.12);
          break;
        }

        case 'glissStep': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.particles.spawnGlissStep(p.x, p.y, ev.tone, this.activeTheme, metrics.unit);
          this.effects.addShake(0.14);
          if (ev.completed) {
            this.effects.spawnToneFlash(ev.tone, p.x, p.y, this.activeTheme, metrics);
            this.hitEnergy = Math.min(1, this.hitEnergy + 0.46);
            if (this.activeTheme === 'glitch') this.effects.bumpGlitch(0.42);
          }
          break;
        }

        case 'corruptPurify': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.particles.spawnCorruptShatter(p.x, p.y, this.activeTheme, metrics.unit);
          this.effects.spawnCorruptShatter(p.x, p.y, ev.corruptText, this.activeTheme, metrics);
          this.effects.spawnStampedGlyph(ev.note, p.x, p.y, this.activeTheme, metrics, {
            ringBurst: true,
            kuangcao: this.lastKuangcao,
            customColor: this.activeTheme === 'ink' ? THEMES.ink.gold : '#ffffff',
          });
          this.effects.spawnCallout(p.x, p.y + 42 * s, '勘误!', this.activeTheme, 'cyan');
          this.effects.addShake(0.38);
          this.effects.addFlash(0.16, '#fff8ec');
          this.effects.bumpGlitch(0.48);
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.48);
          break;
        }

        case 'restResult': {
          const p = this.toEventScreen(ev.x, ev.y);
          if (ev.passed) {
            this.particles.spawnRestAvoided(p.x, p.y, this.activeTheme, metrics.unit);
            this.effects.spawnCallout(p.x, p.y, '留白', this.activeTheme, 'calm');
          } else {
            this.particles.spawnRestFail(p.x, p.y, this.activeTheme, metrics.unit);
            this.effects.spawnCallout(p.x, p.y, '污墨', this.activeTheme, 'accent');
            this.effects.addShake(0.28);
          }
          break;
        }

        case 'branchSelect': {
          const targetTheme = ev.branch.theme ?? this.activeTheme;
          this.effects.showSectionBanner(`择字 · ${ev.branch.label ?? ev.branch.text}`, targetTheme);
          this.particles.spawnBurst(metrics.cx, metrics.cy, targetTheme, 0.9, metrics.unit);
          this.effects.addFlash(0.16);
          break;
        }

        case 'branchEnd':
          break;

        case 'overdriveStart': {
          this.effects.triggerOverdriveStart();
          this.particles.spawnOverdriveBurst(metrics.cx, metrics.cy, ev.theme, metrics.unit);
          this.effects.addFlash(
            ev.theme === 'glitch' ? 0.24 : 0.2,
            ev.theme === 'glitch' ? '#d9fbff' : '#f4e4be',
            ev.theme === 'ink' ? 19 : 15,
          );
          this.effects.addShake(0.55);
          this.hitEnergy = 1;
          break;
        }

        case 'overdriveEnd':
          this.effects.addFlash(0.12);
          break;

        case 'camera':
          break;

        case 'duelStart':
          this.effects.showSectionBanner(ev.label || '争词夺魁', this.activeTheme);
          this.effects.addFlash(0.14);
          break;

        case 'duelClaim':
          this.effects.showSectionBanner(
            ev.winner === 'local' ? `夺魁 · ${ev.label}` : `失守 · ${ev.label}`,
            this.activeTheme,
          );
          if (ev.winner === 'local') {
            this.particles.spawnBurst(metrics.cx, metrics.cy, this.activeTheme, 1.15, metrics.unit);
          }
          this.effects.addFlash(0.2);
          break;

        case 'duelEnd':
          break;

        case 'interference':
          this.effects.triggerInterference(ev.effect);
          this.effects.addShake(0.35);
          if (ev.effect === 'glitch') this.effects.bumpGlitch(0.75);
          break;

        case 'interferenceSend':
          this.effects.addFlash(0.1);
          break;

        case 'feihuaHit': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.particles.spawnFeihuaBurst(p.x, p.y, this.activeTheme, metrics.unit);
          this.effects.spawnCallout(p.x, p.y - 34 * s, `令 · ${ev.char} +${ev.bonusScore}`, this.activeTheme, 'gold');
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.25);
          break;
        }

        case 'fx': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.dispatchFx(ev.fx, p, ev.intensity, ev.note, ev.text);
          break;
        }

        case 'sectionChange':
          this.effects.showSectionBanner(ev.label, this.activeTheme);
          break;

        case 'toneFlash': {
          const p = this.toEventScreen(ev.x, ev.y);
          this.effects.spawnToneFlash(ev.tone, p.x, p.y, this.activeTheme, metrics);
          this.particles.spawnToneHit(p.x, p.y, ev.tone, this.activeTheme, metrics.unit);
          this.effects.addShake(0.32);
          this.hitEnergy = Math.min(1, this.hitEnergy + 0.52);
          if (this.activeTheme === 'glitch') {
            this.effects.bumpGlitch(0.45);
          }
          break;
        }

        case 'keyPress':
          this.effects.recordKeyPress(ev.lane);
          break;

        case 'fail':
          this.effects.addFlash(0.32, '#ff2442');
          this.effects.addShake(0.7);
          break;

        case 'sfx':
        case 'complete':
          break;
      }
    }
  }

  public renderIdle(nowMs: number, theme?: ThemeId): void {
    if (this.disposed) return;
    if (theme && theme !== this.activeTheme) {
      this.setPreviewTheme(theme);
    }

    const dtMs = this.lastIdleMs === null ? 16 : clamp(nowMs - this.lastIdleMs, 0, 50);
    this.lastIdleMs = nowMs;

    this.hitEnergy *= Math.exp(-3.5 * dtMs * 0.001);
    this.effects.update(dtMs);
    this.particles.update(dtMs * 0.001);

    // Occasional serene ambient ink ripple / neon mote on idle menu
    this.idleMoteTimer += dtMs;
    if (this.idleMoteTimer >= 1650) {
      this.idleMoteTimer = 0;
      const rx = this.metrics.viewW * (0.14 + Math.random() * 0.72);
      const ry = this.metrics.viewH * (0.18 + Math.random() * 0.56);
      this.particles.spawnIdleRipple(rx, ry, this.activeTheme, this.metrics.unit);
    }

    const { ctx, metrics } = this;
    const idleBeatPhase = (nowMs / 940) % 1;

    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
    this.renderBackgroundLayer(ctx, metrics, nowMs, idleBeatPhase, 1);
    this.particles.render(ctx, 0);
    this.particles.render(ctx, 1);
    if (this.pointerTrails.length > 0) {
      this.effects.renderPointerTrails(ctx, metrics, this.pointerTrails, this.activeTheme, nowMs, false);
    }

    if (
      (this.activeTheme === 'glitch' || (this.effects.transition.active && this.effects.transition.to === 'glitch')) &&
      this.effects.getGlitchIntensity() > 0.045
    ) {
      this.effects.applyGlitchSlices(ctx, this.canvas, metrics);
    }
    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
    this.effects.renderScreenFlash(ctx, metrics);
  }

  public render(
    snapshot: FrameSnapshot,
    dtMs: number,
    pointerTrails?: readonly RenderPointerTrail[],
  ): void {
    if (this.disposed) return;
    this.lastIdleMs = null;

    const clampedDt = clamp(dtMs, 0, 50);
    const ink = snapshot.ink ?? DEFAULT_INK_STATE;
    const rawMods = snapshot.modifiers ?? snapshot.stats.modifiers;
    const modEffects = resolveModifierEffects(rawMods);
    const kuangcao = Boolean(rawMods?.includes('kuangcao'));
    const semanticMirrorActive = ink.mirrorUntilMs > 0 && snapshot.songTimeMs < ink.mirrorUntilMs;
    // Mirror imagery is an overlay. Only 镜花 changes the layout and pointer mapping.
    const mirrorX = modEffects.mirror;
    const mode = snapshot.mode ?? snapshot.stats.mode ?? 'solo';

    this.lastMirrorX = mirrorX;
    this.lastKuangcao = kuangcao;
    this.particles.setOverdrive(ink.overdriveActive);
    this.particles.setKuangcao(kuangcao);

    if (clampedDt > 0) {
      this.hitEnergy *= Math.exp(-4.2 * clampedDt * 0.001);
      this.effects.update(clampedDt);
      this.particles.update(clampedDt * 0.001);
      if (ink.overdriveActive) {
        this.overdriveMoteTimer += clampedDt;
        if (this.overdriveMoteTimer >= 95) {
          this.overdriveMoteTimer = 0;
          this.particles.spawnOverdriveMote(this.metrics.viewW, this.metrics.viewH, this.activeTheme, this.metrics.unit);
        }
      }
    }

    const desiredTheme = ink.themeOverride ?? snapshot.theme;
    if (!this.effects.transition.active && desiredTheme !== this.activeTheme) {
      this.activeTheme = desiredTheme;
    }

    // Smooth camera damping (snaps cleanly on dtMs === 0 for seek/pause)
    const targetCam = snapshot.camera ?? DEFAULT_CAMERA_STATE;
    const camLerp = clampedDt > 0 ? 1 - Math.exp(-12 * clampedDt * 0.001) : 1;
    this.smoothCam.x = lerp(this.smoothCam.x, clamp(targetCam.x, -1, 1), camLerp);
    this.smoothCam.y = lerp(this.smoothCam.y, clamp(targetCam.y, -1, 1), camLerp);
    this.smoothCam.zoom = lerp(this.smoothCam.zoom, clamp(targetCam.zoom, 0.5, 2.2), camLerp);
    this.smoothCam.rotationDeg = lerp(this.smoothCam.rotationDeg, clamp(targetCam.rotationDeg, -45, 45), camLerp);

    const { ctx, metrics } = this;
    const theme = this.activeTheme;
    const defaultApproachMs = snapshot.chart.meta.approachMs ?? 1100;
    const shake = this.effects.getShakeTransform(metrics.unit);
    const rgbOffset = theme === 'glitch' ? this.effects.getRgbOffset(metrics.unit) : 0;

    const camTx = -this.smoothCam.x * metrics.stageW * 0.4;
    const camTy = -this.smoothCam.y * metrics.stageH * 0.4;
    const camZoom = this.smoothCam.zoom;
    const camRot = (this.smoothCam.rotationDeg * Math.PI) / 180;
    const camActive =
      Math.abs(camTx) > 0.2 ||
      Math.abs(camTy) > 0.2 ||
      Math.abs(camZoom - 1) > 0.002 ||
      Math.abs(camRot) > 0.001;

    const bgExtras: BackgroundRenderExtras = {
      overdriveActive: ink.overdriveActive,
      overdrivePulse: this.effects.getOverdrivePulse(),
      dryInk: ink.dryInk,
      kuangcao,
    };

    // 1. Background (solid safety fill + lighter camera parallax + automatic edge-cover overscale)
    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
    ctx.fillStyle = THEMES[theme].bgBottom;
    ctx.fillRect(0, 0, metrics.viewW, metrics.viewH);

    ctx.save();
    if (shake.active || camActive) {
      const bgTx = camTx * 0.36 + shake.dx;
      const bgTy = camTy * 0.36 + shake.dy;
      const bgRot = camRot * 0.32 + shake.rot;
      const desiredBgZoom = (1 + (camZoom - 1) * 0.42) * shake.scale;
      const cosR = Math.abs(Math.cos(bgRot));
      const sinR = Math.abs(Math.sin(bgRot));
      const rotCover = Math.max(
        (metrics.viewW * cosR + metrics.viewH * sinR) / metrics.viewW,
        (metrics.viewW * sinR + metrics.viewH * cosR) / metrics.viewH,
      );
      const panCover = Math.max(
        1 + Math.abs(bgTx) / Math.max(1, metrics.cx),
        1 + Math.abs(bgTy) / Math.max(1, metrics.cy),
      );
      const safeBgScale = Math.max(desiredBgZoom, rotCover * panCover * 1.02);
      ctx.translate(metrics.cx + bgTx, metrics.cy + bgTy);
      ctx.rotate(bgRot);
      ctx.scale(safeBgScale, safeBgScale);
      ctx.translate(-metrics.cx, -metrics.cy);
    }
    this.renderBackgroundLayer(ctx, metrics, snapshot.songTimeMs, snapshot.beatPhase, 0, bgExtras);
    ctx.restore();

    // Apply scanline displacement before drawing targets, trails and HUD.
    const dryGlitch = theme === 'glitch' && ink.dryInk > 0.35 ? (ink.dryInk - 0.35) * 0.38 : 0;
    const intGlitch = ink.interference?.kind === 'glitch' ? 0.34 : 0;
    const minGlitch = Math.max(dryGlitch, intGlitch);
    if (
      ((theme === 'glitch' || (this.effects.transition.active && this.effects.transition.to === 'glitch')) &&
        Math.max(this.effects.getGlitchIntensity(), minGlitch) > 0.045) ||
      intGlitch > 0.045
    ) {
      this.effects.applyGlitchSlices(ctx, this.canvas, metrics, minGlitch);
    }

    // 2. Tone flash full-screen radial vignette & directional speed-lines
    this.effects.renderToneFlashBackdrop(ctx, metrics);

    // 3. Keep playable coordinates fixed while the background camera moves.
    ctx.save();

    const accentCodes =
      mode === 'coop'
        ? [...this.coopP1Codes.accent, ...this.coopP2Codes.accent]
        : this.dockCodes.accent;
    const accentHeld = accentCodes.some((c) => snapshot.heldKeys.has(c));

    const baseRenderCtx: NoteRenderContext = {
      mirrorX,
      blind: modEffects.blind,
      kuangcao,
      pinyinHint: modEffects.pinyinHint,
      oneHand: modEffects.oneHand,
      approachMultiplier: snapshot.approachMultiplier ?? modEffects.approachMultiplier,
      mode,
      dryInk: ink.dryInk,
      overdriveActive: ink.overdriveActive,
      accentHeld,
      keyLabels: this.keyLabels,
      coopP1Labels: this.coopP1Labels,
      coopP2Labels: this.coopP2Labels,
    };

    // Collect currently visible notes (skipping active === false)
    const visible: NoteRuntimeState[] = [];
    const visibleHolds: NoteRuntimeState[] = [];
    for (let i = 0; i < snapshot.notes.length; i++) {
      const st = snapshot.notes[i];
      if (isNoteVisible(st, snapshot.songTimeMs, defaultApproachMs, baseRenderCtx)) {
        visible.push(st);
        if (st.note.type === 'hold') visibleHolds.push(st);
      }
    }

    // Detect overlapping visible holds so concurrent tracks keep crisp ribbon translucency
    let overlappingHoldIds: Set<string> | undefined;
    if (visibleHolds.length >= 2) {
      for (let i = 0; i < visibleHolds.length; i++) {
        const a = visibleHolds[i].note;
        const aEnd = a.timeMs + Math.max(120, a.durationMs ?? 500);
        for (let j = i + 1; j < visibleHolds.length; j++) {
          const b = visibleHolds[j].note;
          const bEnd = b.timeMs + Math.max(120, b.durationMs ?? 500);
          if (a.timeMs < bEnd && b.timeMs < aEnd) {
            if (!overlappingHoldIds) overlappingHoldIds = new Set();
            overlappingHoldIds.add(a.id);
            overlappingHoldIds.add(b.id);
          }
        }
      }
    }
    const renderCtx: NoteRenderContext = overlappingHoldIds
      ? { ...baseRenderCtx, overlappingHoldIds }
      : baseRenderCtx;

    // Phrase flow connectors behind notes
    renderPhraseConnectors(ctx, snapshot.notes, metrics, snapshot.songTimeMs, defaultApproachMs, theme, renderCtx);

    // Hold brush/neon trails behind all head glyphs
    for (let i = 0; i < visibleHolds.length; i++) {
      renderHoldTrail(ctx, visibleHolds[i], metrics, snapshot.songTimeMs, defaultApproachMs, theme, renderCtx);
    }

    // Lingering hit stamps & back particles (rings, rain streaks, ripples)
    this.effects.renderStampedGlyphs(ctx, metrics.unit);
    this.particles.render(ctx, 0);

    // Active notes sorted far -> near so the soonest note to hit always renders on top
    visible.sort((a, b) => b.note.timeMs - a.note.timeMs);
    for (let i = 0; i < visible.length; i++) {
      const st = visible[i];
      const pulse = st.note.type === 'mash' ? this.effects.getMashPulse(st.note.id) : undefined;
      renderNote(ctx, st, metrics, snapshot.songTimeMs, defaultApproachMs, theme, rgbOffset, pulse, renderCtx);
    }

    // Split slashed glyphs, cleaved parts, corrupt shatters, blade crosses & front accent particles
    this.effects.renderSlashedGlyphs(ctx, metrics.unit);
    this.effects.renderWorldEffects(ctx, metrics.unit);
    this.particles.render(ctx, 1);

    // Judgement stamps & ×2 COMBO pops
    this.effects.renderJudgements(ctx, metrics.unit);

    ctx.restore();

    // 4. Screen-aligned overlays (unaffected by camera transform & shake)
    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
    const odRatio = ink.overdriveDurationMs > 0 ? clamp(ink.overdriveRemainingMs / ink.overdriveDurationMs, 0, 1) : 0;
    this.effects.renderOverdriveOverlay(ctx, metrics, ink.overdriveActive, odRatio, theme, snapshot.songTimeMs);
    this.effects.renderMirrorOverlay(ctx, metrics, semanticMirrorActive, ink.mirrorUntilMs - snapshot.songTimeMs, theme, snapshot.songTimeMs);
    this.effects.renderDryInkOverlay(ctx, metrics, ink.dryInk, theme, snapshot.songTimeMs);
    this.effects.renderInterferenceOverlay(ctx, metrics, ink.interference, snapshot.songTimeMs);
    this.effects.renderSectionBanner(ctx, metrics);
    this.renderActiveLyric(ctx, snapshot, metrics, theme);
    this.effects.renderKeyDock(
      ctx,
      metrics,
      theme,
      this.keyLabels,
      this.dockCodes,
      snapshot.heldKeys,
      ink,
      snapshot.songTimeMs,
      mode === 'coop'
        ? {
            p1Labels: this.coopP1Labels,
            p2Labels: this.coopP2Labels,
            p1Codes: this.coopP1Codes,
            p2Codes: this.coopP2Codes,
          }
        : undefined,
    );
    this.effects.renderKeyFeedback(ctx, metrics, theme);

    const activeTrails = pointerTrails ?? this.pointerTrails;
    if (activeTrails.length > 0) {
      const trailNow = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this.effects.renderPointerTrails(ctx, metrics, activeTrails, theme, trailNow, kuangcao);
    }

    // 5. Brief impact screen flash
    ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);
    this.effects.renderScreenFlash(ctx, metrics);
  }

  private renderBackgroundLayer(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    timeMs: number,
    beatPhase: number,
    idleFactor: number,
    extras?: BackgroundRenderExtras,
  ): void {
    const tr = this.effects.transition;
    if (tr.active) {
      this.background.render(ctx, tr.from, metrics, timeMs, beatPhase, this.hitEnergy, idleFactor, extras);
      ctx.save();
      this.effects.clipTransitionReveal(ctx, metrics);
      this.background.render(ctx, tr.to, metrics, timeMs, beatPhase, this.hitEnergy, idleFactor, extras);
      ctx.restore();
      this.effects.renderTransitionEdge(ctx, metrics);
    } else {
      this.background.render(ctx, this.activeTheme, metrics, timeMs, beatPhase, this.hitEnergy, idleFactor, extras);
    }
  }

  private renderActiveLyric(
    ctx: CanvasRenderingContext2D,
    snapshot: FrameSnapshot,
    metrics: StageMetrics,
    theme: ThemeId,
  ): void {
    const lyric = snapshot.activeLyric;
    if (!lyric || !lyric.text.trim()) return;

    const text = lyric.text.trim();
    const fadeIn = clamp((snapshot.songTimeMs - lyric.timeMs + 180) / 260, 0, 1);
    const fadeOut =
      snapshot.songTimeMs > lyric.endTimeMs
        ? clamp(1 - (snapshot.songTimeMs - lyric.endTimeMs) / 380, 0, 1)
        : 1;
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) return;

    const chars = Array.from(text);
    const contentIndices: number[] = [];
    for (let i = 0; i < chars.length; i++) {
      if (!PUNCT_OR_SPACE_RE.test(chars[i])) {
        contentIndices.push(i);
      }
    }

    // Determine how many content characters are reached via matching lineId notes
    let reached = 0;
    let matchedNotes = 0;
    for (let i = 0; i < snapshot.notes.length; i++) {
      const st = snapshot.notes[i];
      if (st.active === false || st.note.inner || st.note.lineId !== lyric.lineId) continue;
      matchedNotes++;
      const nChars = Math.max(
        1,
        Array.from(st.note.text).filter((ch) => !PUNCT_OR_SPACE_RE.test(ch)).length,
      );
      if (st.note.type === 'mash' && st.status === 'mashing') {
        const frac = clamp(st.mashCount / Math.max(1, st.mashTarget), 0, 1);
        reached += Math.max(1, Math.ceil(nChars * frac));
      } else if (
        st.status === 'hit' ||
        st.status === 'holding' ||
        st.status === 'missed' ||
        snapshot.songTimeMs >= st.note.timeMs - 25
      ) {
        reached += nChars;
      }
    }

    if (matchedNotes === 0 && contentIndices.length > 0) {
      const span = Math.max(1, lyric.endTimeMs - lyric.timeMs);
      const frac = clamp((snapshot.songTimeMs - lyric.timeMs) / span, 0, 1);
      reached = Math.ceil(frac * contentIndices.length);
    }

    const activeContentIdx = reached > 0 ? contentIndices[Math.min(contentIndices.length - 1, reached - 1)] : -1;
    const palette = THEMES[theme];
    const s = metrics.unit / 600;
    const fontSize = clamp(18.5 * s, 14.5, 22);
    const y = metrics.viewH - 82;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = makeFont(theme === 'ink' ? 600 : 700, fontSize, theme === 'ink' ? FONT_SERIF_CN : FONT_SANS_CN);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const tracking = theme === 'ink' ? 3.5 * s : 2.2 * s;
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    let totalW = 0;
    for (let i = 0; i < widths.length; i++) {
      totalW += widths[i] + (i < widths.length - 1 ? tracking : 0);
    }

    // Scale gracefully if a long imported LRC line exceeds safe viewport width
    const fitScale = Math.min(1, (metrics.viewW * 0.84) / Math.max(1, totalW));
    if (fitScale < 1) {
      ctx.translate(metrics.cx, y);
      ctx.scale(fitScale, fitScale);
      ctx.translate(-metrics.cx, -y);
    }

    // Soft translucent backing strip for crisp readability
    const padX = 28 * s;
    const bgGrad = ctx.createLinearGradient(metrics.cx - totalW * 0.5 - padX, y, metrics.cx + totalW * 0.5 + padX, y);
    const midBg = theme === 'ink' ? 'rgba(246, 240, 228, 0.62)' : 'rgba(8, 6, 20, 0.58)';
    bgGrad.addColorStop(0, 'rgba(0,0,0,0)');
    bgGrad.addColorStop(0.18, midBg);
    bgGrad.addColorStop(0.82, midBg);
    bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(metrics.cx - totalW * 0.5 - padX, y - 16 * s, totalW + padX * 2, 32 * s);

    // Small ornamental accent line flanks
    const flankGap = totalW * 0.5 + 14 * s;
    const flankLen = 22 * s;
    ctx.strokeStyle = theme === 'ink' ? 'rgba(200, 45, 38, 0.45)' : 'rgba(0, 240, 255, 0.48)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(metrics.cx - flankGap - flankLen, y);
    ctx.lineTo(metrics.cx - flankGap, y);
    ctx.moveTo(metrics.cx + flankGap, y);
    ctx.lineTo(metrics.cx + flankGap + flankLen, y);
    ctx.stroke();

    // Render each character with reached/active highlight
    let cursorX = metrics.cx - totalW * 0.5;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const cw = widths[i];
      const isCurrent = i === activeContentIdx;
      const isPast = activeContentIdx >= 0 && i < activeContentIdx;

      if (isCurrent) {
        ctx.fillStyle = theme === 'ink' ? palette.accent : palette.gold;
        ctx.fillText(ch, cursorX, y - 1.5 * s);
        // Tiny ornamental highlight dot under active char
        ctx.fillStyle = theme === 'ink' ? palette.accent : palette.secondary;
        ctx.beginPath();
        ctx.arc(cursorX + cw * 0.5, y + fontSize * 0.68, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (isPast) {
        ctx.fillStyle = palette.ink;
        ctx.fillText(ch, cursorX, y);
      } else {
        ctx.fillStyle = theme === 'ink' ? 'rgba(88, 79, 67, 0.48)' : 'rgba(206, 220, 255, 0.42)';
        ctx.fillText(ch, cursorX, y);
      }

      cursorX += cw + tracking;
    }

    ctx.restore();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.particles.clear();
    this.effects.dispose();
    this.background.dispose();
  }
}
