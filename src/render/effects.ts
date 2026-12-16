import { isAccentNote, type CharStructure, type ChartNote, type ThemeId, type ToneDirection } from '../chart';
import type { InkInterference, InkState, Judgement, TimingDelta } from '../engine';
import {
  computeNoteLayout,
  drawRoundedRect,
  renderGlyphStyled,
  type MashPulseView,
  type NoteLayout,
} from './noteRenderer';
import {
  COOP_PLAYER_STYLES,
  FONT_MONO,
  FONT_SANS_CN,
  FONT_SERIF_CN,
  JUDGEMENT_STYLES,
  KUANGCAO_SLANT_X,
  THEMES,
  TONE_META,
  clamp,
  createOffscreenCanvas,
  easeInOutCubic,
  easeOutBack,
  easeOutCubic,
  easeOutExpo,
  hashString,
  lerp,
  makeFont,
  mulberry32,
  type ResolvedKeyLabels,
  type StageMetrics,
} from './themes';

export type RenderPointerTrailPoint =
  | { readonly x: number; readonly y: number; readonly alpha: number }
  | { readonly nx: number; readonly ny: number; readonly timeMs: number; readonly alpha?: number };

export interface RenderPointerTrail {
  readonly points: readonly RenderPointerTrailPoint[];
  readonly isSlash?: boolean;
  readonly isVGesture?: boolean;
  readonly active?: boolean;
  readonly lastTimeMs?: number;
}

export interface KeyDockCodes {
  readonly left: readonly string[];
  readonly right: readonly string[];
  readonly accent: readonly string[];
  readonly overdrive: readonly string[];
  readonly tone: Readonly<Record<ToneDirection, readonly string[]>>;
}

export interface CoopKeyDockCodes {
  readonly left: readonly string[];
  readonly right: readonly string[];
  readonly accent: readonly string[];
  readonly tone: Readonly<Record<ToneDirection, readonly string[]>>;
}

export interface CoopKeyDockConfig {
  readonly p1Labels: ResolvedKeyLabels;
  readonly p2Labels: ResolvedKeyLabels;
  readonly p1Codes: CoopKeyDockCodes;
  readonly p2Codes: CoopKeyDockCodes;
}

export interface StampedGlyphOptions {
  readonly customColor?: string;
  readonly waterReflection?: boolean;
  readonly ringBurst?: boolean;
  readonly kuangcao?: boolean;
}

export type CalloutTone = 'gold' | 'accent' | 'calm' | 'cyan';

interface StampedGlyph {
  x: number;
  y: number;
  vx: number;
  vy: number;
  vRot: number;
  layout: NoteLayout;
  rotationRad: number;
  theme: ThemeId;
  color: string;
  isAccent: boolean;
  isTone: boolean;
  waterReflection: boolean;
  ringBurst: boolean;
  kuangcao: boolean;
  age: number;
  life: number;
}

interface SplitPartFlight {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  text: string;
  fontSize: number;
  theme: ThemeId;
  cleaveAngle: number;
  age: number;
  life: number;
}

interface CorruptShatter {
  x: number;
  y: number;
  text: string;
  fontSize: number;
  theme: ThemeId;
  seed: number;
  age: number;
  life: number;
}

interface BladeCrossEffect {
  x: number;
  y: number;
  theme: ThemeId;
  intensity: number;
  size: number;
  age: number;
  life: number;
}

interface CalloutBadge {
  x: number;
  y: number;
  text: string;
  theme: ThemeId;
  tone: CalloutTone;
  age: number;
  life: number;
}

interface SlashedGlyph {
  x: number;
  y: number;
  canvas: HTMLCanvasElement;
  drawSize: number;
  slashAngle: number;
  theme: ThemeId;
  intensity: number;
  age: number;
  life: number;
}

interface JudgementStamp {
  x: number;
  y: number;
  judgement: Judgement;
  timing: TimingDelta;
  isDouble: boolean;
  theme: ThemeId;
  seed: number;
  age: number;
  life: number;
}

interface SpeedLine {
  along: number;
  across: number;
  len: number;
  width: number;
  speed: number;
  alpha: number;
  isAlt: boolean;
}

interface ToneFlashEffect {
  tone: ToneDirection;
  x: number;
  y: number;
  minY: number;
  driftDir: -1 | 1;
  theme: ThemeId;
  age: number;
  life: number;
  lines: SpeedLine[];
}

interface SectionBanner {
  label: string;
  theme: ThemeId;
  age: number;
  life: number;
}

export interface ThemeTransition {
  active: boolean;
  from: ThemeId;
  to: ThemeId;
  elapsedMs: number;
  durationMs: number;
  seed: number;
  bandOffsets: number[];
}

interface MashPulseInternal {
  kick: number;
  jitterX: number;
  jitterY: number;
  cracks: number;
  seed: number;
}

export interface ShakeTransform {
  dx: number;
  dy: number;
  rot: number;
  scale: number;
  active: boolean;
}

const SLASH_POOL_SIZE = 6;
const SLASH_CANVAS_SIZE = 288;
const MAX_STAMPS = 16;
const MAX_JUDGEMENTS = 16;

export class EffectsManager {
  private shakeAmp = 0;
  private shakePhase = 0;
  private glitchIntensity = 0;
  private glitchSeed = 1;
  private glitchSeedTimer = 0;
  private screenFlash = 0;
  private screenFlashColor = '#ffffff';
  private screenFlashDecay = 9.5;
  private slashToggle = 0;
  private keyLanePulse = { base: 0, accent: 0, tone: 0 };

  private readonly stamped: StampedGlyph[] = [];
  private readonly slashed: SlashedGlyph[] = [];
  private readonly judgements: JudgementStamp[] = [];
  private readonly toneFlashes: ToneFlashEffect[] = [];
  private readonly splitParts: SplitPartFlight[] = [];
  private readonly corruptShatters: CorruptShatter[] = [];
  private readonly bladeCrosses: BladeCrossEffect[] = [];
  private readonly callouts: CalloutBadge[] = [];
  private readonly mashPulses = new Map<string, MashPulseInternal>();
  private sectionBanner: SectionBanner | null = null;
  private overdrivePulse = 0;
  private mirrorFlash = 0;
  private mirrorFlashTheme: ThemeId = 'ink';
  private interferenceSeed = 0x42a1;
  private lastInterferenceKind: 'ink' | 'glitch' | null = null;

  private readonly slashPool: HTMLCanvasElement[];
  private slashCursor = 0;
  private sliceCanvas: HTMLCanvasElement;

  public readonly transition: ThemeTransition = {
    active: false,
    from: 'ink',
    to: 'ink',
    elapsedMs: 0,
    durationMs: 550,
    seed: 1,
    bandOffsets: [],
  };

  constructor() {
    this.slashPool = Array.from({ length: SLASH_POOL_SIZE }, () =>
      createOffscreenCanvas(SLASH_CANVAS_SIZE, SLASH_CANVAS_SIZE),
    );
    this.sliceCanvas = createOffscreenCanvas(64, 64);
  }

  public reset(): void {
    this.shakeAmp = 0;
    this.shakePhase = 0;
    this.glitchIntensity = 0;
    this.screenFlash = 0;
    this.keyLanePulse.base = 0;
    this.keyLanePulse.accent = 0;
    this.keyLanePulse.tone = 0;
    this.stamped.length = 0;
    this.slashed.length = 0;
    this.judgements.length = 0;
    this.toneFlashes.length = 0;
    this.splitParts.length = 0;
    this.corruptShatters.length = 0;
    this.bladeCrosses.length = 0;
    this.callouts.length = 0;
    this.mashPulses.clear();
    this.sectionBanner = null;
    this.overdrivePulse = 0;
    this.mirrorFlash = 0;
    this.lastInterferenceKind = null;
    this.transition.active = false;
  }

  public resize(pixelW: number, pixelH: number): void {
    const sw = Math.max(64, Math.round(pixelW));
    const sh = Math.max(32, Math.min(360, Math.ceil(pixelH * 0.14)));
    if (this.sliceCanvas.width !== sw || this.sliceCanvas.height !== sh) {
      this.sliceCanvas.width = sw;
      this.sliceCanvas.height = sh;
    }
  }

  public addShake(intensity: number): void {
    const add = clamp(intensity, 0.1, 2.2) * 10.5;
    this.shakeAmp = Math.min(18, Math.max(this.shakeAmp, add) + add * 0.25);
  }

  public bumpGlitch(amount: number): void {
    this.glitchIntensity = clamp(this.glitchIntensity + amount, 0, 1.35);
    this.glitchSeed = (this.glitchSeed * 1664525 + 1013904223) >>> 0;
  }

  public addFlash(alpha: number, color = '#ffffff', decayRate = 9.5): void {
    const next = clamp(alpha, 0, 0.55);
    if (next >= this.screenFlash) {
      this.screenFlash = next;
      this.screenFlashColor = color;
      this.screenFlashDecay = Math.max(4, decayRate);
    }
  }

  public recordKeyPress(lane: 'base' | 'accent' | 'tone'): void {
    this.keyLanePulse[lane] = 1;
  }

  public startTransition(from: ThemeId, to: ThemeId, durationMs: number): void {
    if (from === to || durationMs <= 0) {
      this.transition.active = false;
      this.transition.from = to;
      this.transition.to = to;
      return;
    }
    this.transition.active = true;
    this.transition.from = from;
    this.transition.to = to;
    this.transition.elapsedMs = 0;
    this.transition.durationMs = Math.max(120, durationMs);
    this.transition.seed = (this.transition.seed * 1103515245 + 12345) >>> 0;
    const rng = mulberry32(this.transition.seed);
    this.transition.bandOffsets = Array.from({ length: 18 }, () => (rng() - 0.5) * 0.24);
    if (to === 'glitch') {
      this.bumpGlitch(0.95);
    }
  }

  public getGlitchIntensity(): number {
    return this.glitchIntensity;
  }

  public getRgbOffset(unit: number): number {
    if (this.glitchIntensity <= 0.02) return 0;
    return clamp(this.glitchIntensity * 6.5 * (unit / 600), 0, 11);
  }

  public getShakeTransform(unit: number): ShakeTransform {
    if (this.shakeAmp <= 0.15) {
      return { dx: 0, dy: 0, rot: 0, scale: 1, active: false };
    }
    const s = unit / 600;
    const amp = this.shakeAmp * s;
    const dx = Math.sin(this.shakePhase * 1.13) * amp;
    const dy = Math.cos(this.shakePhase * 1.47 + 0.7) * amp * 0.85;
    const rot = Math.sin(this.shakePhase * 0.91 + 1.4) * clamp((this.shakeAmp / 18) * 0.008, 0, 0.008);
    const scale = 1 + clamp((this.shakeAmp / 18) * 0.036, 0.008, 0.036);
    return { dx, dy, rot, scale, active: true };
  }

  public triggerOverdriveStart(): void {
    this.overdrivePulse = 1;
  }

  public getOverdrivePulse(): number {
    return this.overdrivePulse;
  }

  public triggerMirrorFlash(theme: ThemeId): void {
    this.mirrorFlash = 1;
    this.mirrorFlashTheme = theme;
  }

  public triggerInterference(kind: 'ink' | 'glitch'): void {
    this.lastInterferenceKind = kind;
    this.interferenceSeed = (this.interferenceSeed * 1664525 + 1013904223) >>> 0;
  }

  public windImpulse(vx: number): void {
    for (let i = 0; i < this.stamped.length; i++) {
      const st = this.stamped[i];
      st.vx += vx * (0.45 + (i % 3) * 0.16);
      st.vy += (i % 2 === 0 ? -1 : 1) * Math.abs(vx) * 0.04;
      st.vRot += Math.sign(vx) * (0.35 + (i % 4) * 0.12);
    }
  }

  public spawnSplitPart(
    x: number,
    y: number,
    text: string,
    stepIndex: number,
    totalSteps: number,
    structure: CharStructure,
    theme: ThemeId,
    metrics: StageMetrics,
  ): number {
    const s = metrics.unit / 600;
    let dx = stepIndex % 2 === 0 ? -1 : 1;
    let dy = -0.15;
    let cleaveAngle = Math.PI * 0.5 - 0.18;
    if (structure === 'tb') {
      dx = stepIndex % 2 === 0 ? -0.18 : 0.18;
      dy = stepIndex === 0 ? -1 : 1;
      cleaveAngle = 0.16;
    } else if (structure === 'tri') {
      const ang = stepIndex === 0 ? -Math.PI / 2 : stepIndex === 1 ? (Math.PI * 5) / 6 : Math.PI / 6;
      dx = Math.cos(ang);
      dy = Math.sin(ang);
      cleaveAngle = ang + Math.PI * 0.5;
    } else if (totalSteps >= 3) {
      dx = stepIndex === 0 ? -1 : stepIndex === 1 ? 0 : 1;
      dy = stepIndex === 1 ? -0.85 : -0.1;
    }
    const spd = 210 * s;
    this.splitParts.push({
      x,
      y,
      vx: dx * spd,
      vy: dy * spd,
      rot: 0,
      vRot: (dx >= 0 ? 1 : -1) * 1.15,
      text: text || '·',
      fontSize: clamp(metrics.unit * 0.072, 24, 52),
      theme,
      cleaveAngle,
      age: 0,
      life: 0.48,
    });
    if (this.splitParts.length > 14) this.splitParts.shift();
    return cleaveAngle;
  }

  public spawnCorruptShatter(
    x: number,
    y: number,
    corruptText: string,
    theme: ThemeId,
    metrics: StageMetrics,
  ): void {
    this.corruptShatters.push({
      x,
      y,
      text: corruptText || '※',
      fontSize: clamp(metrics.unit * 0.11, 30, 76),
      theme,
      seed: hashString(`${corruptText}_${Math.round(x)}_${Math.round(y)}`),
      age: 0,
      life: 0.46,
    });
    if (this.corruptShatters.length > 8) this.corruptShatters.shift();
  }

  public spawnBladeCross(
    x: number,
    y: number,
    theme: ThemeId,
    intensity: number,
    metrics: StageMetrics,
  ): void {
    this.bladeCrosses.push({
      x,
      y,
      theme,
      intensity: clamp(intensity, 0.7, 1.6),
      size: metrics.unit * 0.36 * clamp(intensity, 0.8, 1.5),
      age: 0,
      life: 0.34,
    });
    if (this.bladeCrosses.length > 8) this.bladeCrosses.shift();
  }

  public spawnCallout(
    x: number,
    y: number,
    text: string,
    theme: ThemeId,
    tone: CalloutTone,
  ): void {
    this.callouts.push({ x, y, text, theme, tone, age: 0, life: 0.68 });
    if (this.callouts.length > 10) this.callouts.shift();
  }

  public spawnStampedGlyph(
    note: ChartNote,
    x: number,
    y: number,
    theme: ThemeId,
    metrics: StageMetrics,
    options?: StampedGlyphOptions,
  ): void {
    if (this.stamped.length >= MAX_STAMPS) {
      this.stamped.shift();
    }
    const layout = computeNoteLayout(note, metrics.unit, metrics.stageH);
    const palette = THEMES[theme];
    const isTone = note.type === 'tone' || note.type === 'gliss';
    const isAccent = isAccentNote(note);
    const color =
      options?.customColor ??
      (theme === 'ink'
        ? (isTone ? palette.gold : isAccent ? palette.accentDeep : palette.ink)
        : (isTone ? palette.gold : isAccent ? palette.accent : '#ffffff'));

    this.stamped.push({
      x,
      y,
      vx: 0,
      vy: 0,
      vRot: 0,
      layout,
      rotationRad: ((note.rotationDeg ?? 0) * Math.PI) / 180,
      theme,
      color,
      isAccent,
      isTone,
      waterReflection: Boolean(options?.waterReflection),
      ringBurst: Boolean(options?.ringBurst),
      kuangcao: Boolean(options?.kuangcao),
      age: 0,
      life: options?.waterReflection ? 0.82 : isAccent || isTone || note.type === 'mash' || options?.ringBurst ? 0.68 : 0.52,
    });
  }

  public spawnSlash(
    x: number,
    y: number,
    note: ChartNote | undefined,
    text: string,
    theme: ThemeId,
    intensity: number,
    metrics: StageMetrics,
  ): number {
    const slashAngle = this.slashToggle++ % 2 === 0 ? -0.56 : -Math.PI + 0.56;
    const label = (text || note?.text || '').trim();
    const canvas = this.slashPool[this.slashCursor % SLASH_POOL_SIZE];
    this.slashCursor++;

    const octx = canvas.getContext('2d');
    let drawSize = metrics.unit * 0.34 * clamp(intensity, 0.8, 1.5);

    if (octx) {
      octx.clearRect(0, 0, SLASH_CANVAS_SIZE, SLASH_CANVAS_SIZE);
      if (label.length > 0) {
        const synthetic: ChartNote = note ?? {
          id: `fx_${this.slashCursor}`,
          timeMs: 0,
          type: 'tap',
          text: label,
          x: 0.5,
          y: 0.5,
          scale: Math.max(1.2, intensity),
        };
        const layout = computeNoteLayout(synthetic, metrics.unit, metrics.stageH);
        const span = Math.max(
          layout.fontSize * 1.4,
          layout.chars.length * layout.lineStep * 1.15,
        );
        drawSize = Math.max(span * 1.35, metrics.unit * 0.3);
        const fitScale = (SLASH_CANVAS_SIZE * 0.88) / drawSize;
        const palette = THEMES[theme];
        const color =
          theme === 'ink'
            ? (isAccentNote(synthetic) ? palette.accentDeep : palette.ink)
            : '#ffffff';

        octx.save();
        octx.translate(SLASH_CANVAS_SIZE * 0.5, SLASH_CANVAS_SIZE * 0.5);
        octx.scale(fitScale, fitScale);
        if (synthetic.rotationDeg) {
          octx.rotate((synthetic.rotationDeg * Math.PI) / 180);
        }
        renderGlyphStyled(
          octx,
          layout,
          theme,
          color,
          true,
          theme === 'glitch' ? 3.5 : 0,
          theme === 'glitch' ? palette.accentGlow : undefined,
          theme === 'glitch' ? 14 : 0,
        );
        octx.restore();
      }
    }

    // Evict any existing slash pointing to the same recycled canvas
    for (let i = this.slashed.length - 1; i >= 0; i--) {
      if (this.slashed[i].canvas === canvas) {
        this.slashed.splice(i, 1);
      }
    }

    this.slashed.push({
      x,
      y,
      canvas,
      drawSize,
      slashAngle,
      theme,
      intensity: clamp(intensity, 0.7, 1.6),
      age: 0,
      life: 0.68,
    });

    if (theme === 'glitch') {
      this.bumpGlitch(0.65);
    }
    return slashAngle;
  }

  public spawnJudgement(
    x: number,
    y: number,
    judgement: Judgement,
    timing: TimingDelta,
    isDouble: boolean,
    theme: ThemeId,
    metrics: StageMetrics,
  ): void {
    if (this.judgements.length >= MAX_JUDGEMENTS) {
      this.judgements.shift();
    }
    const s = metrics.unit / 600;
    let jx = x;
    // Prefer just above hit position; if near top edge, tuck below
    let jy = y > metrics.stageY + 92 * s ? y - 56 * s : y + 58 * s;

    // Gentle vertical stagger if another fresh judgement sits very close
    for (let i = this.judgements.length - 1; i >= 0; i--) {
      const prev = this.judgements[i];
      if (prev.age < 0.18 && Math.hypot(prev.x - jx, prev.y - jy) < 48 * s) {
        jy -= 28 * s;
        break;
      }
    }

    jx = clamp(jx, metrics.stageX + 52 * s, metrics.stageX + metrics.stageW - 52 * s);
    jy = clamp(jy, Math.max(82, metrics.stageY + 14), metrics.viewH - 104);

    this.judgements.push({
      x: jx,
      y: jy,
      judgement,
      timing,
      isDouble,
      theme,
      seed: hashString(`${judgement}_${Math.round(x)}_${Math.round(y)}_${this.judgements.length}`),
      age: 0,
      life: judgement === 'MISS' ? 0.5 : 0.6,
    });
  }

  public spawnToneFlash(
    tone: ToneDirection,
    x: number,
    y: number,
    theme: ThemeId,
    metrics: StageMetrics,
  ): void {
    const lines: SpeedLine[] = [];
    const diag = Math.hypot(metrics.viewW, metrics.viewH);
    const count = 24;
    for (let i = 0; i < count; i++) {
      lines.push({
        along: -diag * 0.6 + Math.random() * diag * 0.75,
        across: (Math.random() - 0.5) * diag * 0.96,
        len: 120 + Math.random() * 240,
        width: theme === 'ink' ? 1.8 + Math.random() * 3.8 : 1.5 + Math.random() * 2.6,
        speed: 1450 + Math.random() * 900,
        alpha: 0.25 + Math.random() * 0.42,
        isAlt: i % 3 === 0,
      });
    }
    const s = metrics.unit / 600;
    const isAbove = y > metrics.stageY + 92 * s;
    const judgeY = clamp(
      isAbove ? y - 56 * s : y + 58 * s,
      Math.max(82, metrics.stageY + 14),
      metrics.viewH - 104,
    );
    const minY = Math.max(76, metrics.stageY + 8);
    // Keep ×2 COMBO cleanly separated from the judgement stamp (above when room, else below)
    const placeAbove = isAbove && judgeY - 38 * s >= minY;
    const popY = placeAbove
      ? judgeY - 38 * s
      : clamp(judgeY + 38 * s, minY, metrics.viewH - 96);

    this.toneFlashes.push({
      tone,
      x: clamp(x, metrics.stageX + 70, metrics.stageX + metrics.stageW - 70),
      y: popY,
      minY,
      driftDir: placeAbove ? -1 : 1,
      theme,
      age: 0,
      life: 0.56,
      lines,
    });
  }

  public showSectionBanner(label: string, theme: ThemeId): void {
    if (!label.trim()) return;
    this.sectionBanner = {
      label: label.trim(),
      theme,
      age: 0,
      life: 1.85,
    };
  }

  public triggerMashHit(noteId: string, ratio: number, alternated: boolean): void {
    const existing = this.mashPulses.get(noteId);
    const mag = alternated ? 9.5 : 6.5;
    const jx = (Math.random() - 0.5) * 2 * mag;
    const jy = (Math.random() - 0.5) * 2 * mag;
    this.mashPulses.set(noteId, {
      kick: 1,
      jitterX: jx,
      jitterY: jy,
      cracks: Math.min(12, Math.max((existing?.cracks ?? 0) + 1, Math.round(ratio * 12))),
      seed: existing?.seed ?? hashString(noteId),
    });
  }

  public clearMashPulse(noteId: string): void {
    this.mashPulses.delete(noteId);
  }

  public getMashPulse(noteId: string): MashPulseView | undefined {
    return this.mashPulses.get(noteId);
  }

  public update(dtMs: number): void {
    const dtSec = dtMs * 0.001;
    if (dtSec <= 0) return;

    // Shake decay
    if (this.shakeAmp > 0) {
      this.shakePhase += dtSec * 48;
      this.shakeAmp *= Math.exp(-11.5 * dtSec);
      if (this.shakeAmp < 0.15) this.shakeAmp = 0;
    }

    // Glitch intensity decay (~180ms tail)
    this.glitchSeedTimer += dtMs;
    if (this.glitchSeedTimer >= 42) {
      this.glitchSeedTimer = 0;
      this.glitchSeed = (this.glitchSeed * 1664525 + 1013904223) >>> 0;
    }
    if (this.glitchIntensity > 0) {
      this.glitchIntensity *= Math.exp(-8.2 * dtSec);
      if (this.glitchIntensity < 0.015) this.glitchIntensity = 0;
    }

    // Screen flash decay
    if (this.screenFlash > 0) {
      this.screenFlash *= Math.exp(-this.screenFlashDecay * dtSec);
      if (this.screenFlash < 0.005) {
        this.screenFlash = 0;
        this.screenFlashDecay = 9.5;
      }
    }

    // Key lane subtle pulses
    const keyDecay = Math.exp(-12 * dtSec);
    this.keyLanePulse.base *= keyDecay;
    this.keyLanePulse.accent *= keyDecay;
    this.keyLanePulse.tone *= keyDecay;

    // Theme transition
    if (this.transition.active) {
      this.transition.elapsedMs += dtMs;
      if (this.transition.elapsedMs >= this.transition.durationMs) {
        this.transition.active = false;
        this.transition.elapsedMs = this.transition.durationMs;
      }
    }

    // Mash pulses
    for (const p of this.mashPulses.values()) {
      p.kick *= Math.exp(-18 * dtSec);
      p.jitterX *= Math.exp(-24 * dtSec);
      p.jitterY *= Math.exp(-24 * dtSec);
      if (p.kick < 0.01) p.kick = 0;
    }

    // Stamped glyphs
    for (let i = this.stamped.length - 1; i >= 0; i--) {
      const st = this.stamped[i];
      st.age += dtSec;
      if (st.vx !== 0 || st.vy !== 0) {
        st.x += st.vx * dtSec;
        st.y += st.vy * dtSec;
        st.rotationRad += st.vRot * dtSec;
        const damp = Math.exp(-2.8 * dtSec);
        st.vx *= damp;
        st.vy *= damp;
        st.vRot *= damp;
      }
      if (st.age >= st.life) {
        this.stamped.splice(i, 1);
      }
    }

    // Overdrive activation pulse & mirror flash
    if (this.overdrivePulse > 0) {
      this.overdrivePulse = Math.max(0, this.overdrivePulse - dtSec / 0.65);
    }
    if (this.mirrorFlash > 0) {
      this.mirrorFlash = Math.max(0, this.mirrorFlash - dtSec / 0.36);
    }

    // Split part flights
    for (let i = this.splitParts.length - 1; i >= 0; i--) {
      const sp = this.splitParts[i];
      sp.age += dtSec;
      sp.x += sp.vx * dtSec;
      sp.y += sp.vy * dtSec;
      sp.rot += sp.vRot * dtSec;
      const damp = Math.exp(-3.4 * dtSec);
      sp.vx *= damp;
      sp.vy *= damp;
      if (sp.age >= sp.life) this.splitParts.splice(i, 1);
    }

    // Corrupt shatters
    for (let i = this.corruptShatters.length - 1; i >= 0; i--) {
      this.corruptShatters[i].age += dtSec;
      if (this.corruptShatters[i].age >= this.corruptShatters[i].life) {
        this.corruptShatters.splice(i, 1);
      }
    }

    // Blade crosses
    for (let i = this.bladeCrosses.length - 1; i >= 0; i--) {
      this.bladeCrosses[i].age += dtSec;
      if (this.bladeCrosses[i].age >= this.bladeCrosses[i].life) {
        this.bladeCrosses.splice(i, 1);
      }
    }

    // Callouts
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      this.callouts[i].age += dtSec;
      if (this.callouts[i].age >= this.callouts[i].life) {
        this.callouts.splice(i, 1);
      }
    }

    // Slashed glyphs
    for (let i = this.slashed.length - 1; i >= 0; i--) {
      this.slashed[i].age += dtSec;
      if (this.slashed[i].age >= this.slashed[i].life) {
        this.slashed.splice(i, 1);
      }
    }

    // Judgements
    for (let i = this.judgements.length - 1; i >= 0; i--) {
      this.judgements[i].age += dtSec;
      if (this.judgements[i].age >= this.judgements[i].life) {
        this.judgements.splice(i, 1);
      }
    }

    // Tone flashes
    for (let i = this.toneFlashes.length - 1; i >= 0; i--) {
      const tf = this.toneFlashes[i];
      tf.age += dtSec;
      for (const ln of tf.lines) {
        ln.along += ln.speed * dtSec;
      }
      if (tf.age >= tf.life) {
        this.toneFlashes.splice(i, 1);
      }
    }

    // Section banner
    if (this.sectionBanner) {
      this.sectionBanner.age += dtSec;
      if (this.sectionBanner.age >= this.sectionBanner.life) {
        this.sectionBanner = null;
      }
    }
  }

  public getTransitionProgress(): number {
    if (!this.transition.active) return 1;
    return clamp(this.transition.elapsedMs / Math.max(1, this.transition.durationMs), 0, 1);
  }

  public clipTransitionReveal(ctx: CanvasRenderingContext2D, metrics: StageMetrics): void {
    const rawT = this.getTransitionProgress();
    const { viewW, viewH, cx, cy } = metrics;

    ctx.beginPath();
    if (this.transition.to === 'glitch') {
      // Dramatic diagonal ink-slash / jagged RGB glitch wipe sweeping top-left -> bottom-right
      const t = easeInOutCubic(rawT);
      const bands = this.transition.bandOffsets.length || 18;
      const bandH = viewH / bands;
      const diagSkew = viewW * 0.28;
      const sweepBase = lerp(-diagSkew - viewW * 0.14, viewW + diagSkew + viewW * 0.14, t);
      const jagged = Math.sin(t * Math.PI);

      ctx.moveTo(-40, -40);
      for (let i = 0; i < bands; i++) {
        const y0 = i * bandH;
        const y1 = y0 + bandH + 1;
        const vNorm = i / Math.max(1, bands - 1) - 0.5;
        const jitter = (this.transition.bandOffsets[i] ?? 0) * viewW * jagged;
        const edgeX = sweepBase - vNorm * diagSkew + jitter;
        ctx.lineTo(edgeX, y0);
        ctx.lineTo(edgeX, y1);
      }
      ctx.lineTo(-40, viewH + 40);
      ctx.closePath();
    } else {
      // Expanding organic circular ink-wash bloom revealing warm rice paper
      const t = easeOutCubic(rawT);
      const maxR = Math.hypot(viewW, viewH) * 0.68;
      const baseR = maxR * t;
      const ruffle = Math.sin(t * Math.PI) * baseR * 0.11;
      const steps = 72;
      const seed = this.transition.seed * 0.001;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const lobe =
          Math.sin(a * 5 + seed) * 0.5 +
          Math.sin(a * 11 - seed * 1.7) * 0.3 +
          Math.cos(a * 17 + seed * 2.3) * 0.2;
        const r = Math.max(1, baseR + lobe * ruffle);
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.clip();
  }

  public renderTransitionEdge(ctx: CanvasRenderingContext2D, metrics: StageMetrics): void {
    if (!this.transition.active) return;
    const rawT = this.getTransitionProgress();
    const fade = Math.sin(rawT * Math.PI);
    if (fade <= 0.02) return;
    const { viewW, viewH, cx, cy } = metrics;

    ctx.save();
    if (this.transition.to === 'glitch') {
      const t = easeInOutCubic(rawT);
      const bands = this.transition.bandOffsets.length || 18;
      const bandH = viewH / bands;
      const diagSkew = viewW * 0.28;
      const sweepBase = lerp(-diagSkew - viewW * 0.14, viewW + diagSkew + viewW * 0.14, t);
      const jagged = Math.sin(t * Math.PI);

      for (let i = 0; i < bands; i++) {
        const y0 = i * bandH;
        const vNorm = i / Math.max(1, bands - 1) - 0.5;
        const jitter = (this.transition.bandOffsets[i] ?? 0) * viewW * jagged;
        const edgeX = sweepBase - vNorm * diagSkew + jitter;
        const w = (10 + (i % 3) * 14) * fade;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(0, 240, 255, ${(0.72 * fade).toFixed(3)})`
          : `rgba(255, 36, 127, ${(0.72 * fade).toFixed(3)})`;
        ctx.fillRect(edgeX - w * 0.5, y0, w, bandH + 1);
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.85 * fade).toFixed(3)})`;
        ctx.fillRect(edgeX - 2, y0, 4, bandH + 1);
      }
    } else {
      const t = easeOutCubic(rawT);
      const maxR = Math.hypot(viewW, viewH) * 0.68;
      const baseR = maxR * t;
      const ruffle = Math.sin(t * Math.PI) * baseR * 0.11;
      const steps = 72;
      const seed = this.transition.seed * 0.001;

      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const lobe =
          Math.sin(a * 5 + seed) * 0.5 +
          Math.sin(a * 11 - seed * 1.7) * 0.3 +
          Math.cos(a * 17 + seed * 2.3) * 0.2;
        const r = Math.max(1, baseR + lobe * ruffle);
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(27, 25, 23, ${(0.55 * fade).toFixed(3)})`;
      ctx.lineWidth = 22 * fade;
      ctx.stroke();
      ctx.strokeStyle = `rgba(200, 45, 38, ${(0.62 * fade).toFixed(3)})`;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  public renderToneFlashBackdrop(ctx: CanvasRenderingContext2D, metrics: StageMetrics): void {
    if (this.toneFlashes.length === 0) return;
    const { viewW, viewH, cx, cy } = metrics;

    for (const tf of this.toneFlashes) {
      const t = tf.age / tf.life;
      const env = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.45);
      if (env <= 0.01) continue;

      const palette = THEMES[tf.theme];
      const meta = TONE_META[tf.tone];

      // Full-screen luminous radial vignette flash
      ctx.save();
      const vig = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(viewW, viewH) * 0.18,
        cx,
        cy,
        Math.hypot(viewW, viewH) * 0.58,
      );
      vig.addColorStop(0, tf.theme === 'ink'
        ? `rgba(255, 240, 200, ${(0.14 * env).toFixed(3)})`
        : `rgba(255, 225, 77, ${(0.1 * env).toFixed(3)})`);
      vig.addColorStop(1, tf.theme === 'ink'
        ? `rgba(184, 124, 24, ${(0.34 * env).toFixed(3)})`
        : `rgba(0, 240, 255, ${(0.32 * env).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);

      // Crisp directional speed-lines matching tone direction
      ctx.translate(cx, cy);
      ctx.rotate(meta.angle);
      ctx.lineCap = 'round';
      for (const ln of tf.lines) {
        ctx.globalAlpha = ln.alpha * env;
        ctx.strokeStyle = ln.isAlt
          ? (tf.theme === 'ink' ? palette.accent : palette.secondary)
          : palette.gold;
        ctx.lineWidth = ln.width;
        ctx.beginPath();
        ctx.moveTo(ln.along - ln.len, ln.across);
        ctx.lineTo(ln.along, ln.across);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  public renderStampedGlyphs(ctx: CanvasRenderingContext2D, unit: number): void {
    if (this.stamped.length === 0) return;
    const s = unit / 600;

    for (const st of this.stamped) {
      const t = st.age / st.life;
      const snapT = clamp(st.age / 0.11, 0, 1);
      // Crisp stamp lock-in: 1.38x -> 1.0x
      const scale = lerp(1.38, 1.0, easeOutCubic(snapT));
      const fade = t < 0.42 ? 1 : 1 - Math.pow((t - 0.42) / 0.58, 1.6);
      if (fade <= 0.01) continue;

      const palette = THEMES[st.theme];
      const r = st.layout.targetR;

      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = fade * (st.theme === 'ink' ? 0.92 : 0.95);

      if (st.theme === 'ink') {
        // Subtle ink bleed halo / vermilion corner seal lock-in
        const halo = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.15);
        halo.addColorStop(0, st.isAccent ? 'rgba(200, 45, 38, 0.14)' : st.isTone ? 'rgba(184, 124, 24, 0.16)' : 'rgba(27, 25, 23, 0.10)');
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
        ctx.fill();

        // Crisp vermilion square corner seal brackets
        const half = r * 0.88;
        const br = Math.max(7, r * 0.24);
        ctx.strokeStyle = st.isTone ? palette.gold : palette.accent;
        ctx.lineWidth = (st.isAccent ? 2.6 : 1.7) * s;
        ctx.beginPath();
        ctx.moveTo(-half, -half + br); ctx.lineTo(-half, -half); ctx.lineTo(-half + br, -half);
        ctx.moveTo(half - br, -half); ctx.lineTo(half, -half); ctx.lineTo(half, -half + br);
        ctx.moveTo(-half, half - br); ctx.lineTo(-half, half); ctx.lineTo(-half + br, half);
        ctx.moveTo(half - br, half); ctx.lineTo(half, half); ctx.lineTo(half, half - br);
        ctx.stroke();
      } else {
        // Glitch glowing lock ring
        ctx.strokeStyle = st.isTone ? palette.gold : st.isAccent ? palette.accent : palette.secondary;
        ctx.lineWidth = 2.0 * s;
        ctx.globalAlpha *= 0.65;
        ctx.beginPath();
        ctx.arc(0, 0, r * (1 + t * 0.14), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = fade * 0.95;
      }

      if (st.rotationRad) {
        ctx.rotate(st.rotationRad);
      }
      if (st.kuangcao) {
        ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
      }

      if (st.ringBurst && t < 0.65) {
        const bt = t / 0.65;
        ctx.save();
        ctx.globalAlpha *= (1 - bt) * 0.68;
        ctx.strokeStyle = st.theme === 'ink' ? palette.gold : palette.secondary;
        ctx.lineWidth = (3.2 * (1 - bt * 0.6)) * s;
        ctx.beginPath();
        ctx.arc(0, 0, r * (0.95 + easeOutCubic(bt) * 0.9), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Snap RGB split inward quickly in glitch theme
      const rgbSplit = st.theme === 'glitch' ? (1 - easeOutExpo(snapT)) * 9 * s + 1.4 * s : 0;
      renderGlyphStyled(
        ctx,
        st.layout,
        st.theme,
        st.color,
        true,
        rgbSplit,
        st.theme === 'glitch' ? (st.isTone ? palette.goldGlow : st.isAccent ? palette.accentGlow : palette.secondaryGlow) : undefined,
        st.theme === 'glitch' ? 14 : 0,
      );

      // Soft shimmering vertical ripple reflection below glyph for semantic 'water'
      if (st.waterReflection) {
        ctx.save();
        const dropY = r * 1.18;
        ctx.translate(0, dropY);
        ctx.scale(1, -0.52);
        const rippleSkew = Math.sin(st.age * 16) * 0.08 * (1 - t);
        ctx.transform(1, 0, rippleSkew, 1, 0, 0);
        ctx.globalAlpha *= 0.34 * (1 - t * 0.6);
        renderGlyphStyled(
          ctx,
          st.layout,
          st.theme,
          st.theme === 'ink' ? '#2a5f75' : palette.secondary,
          false,
          0,
        );
        ctx.restore();
      }
      ctx.restore();
    }
  }

  public renderWorldEffects(ctx: CanvasRenderingContext2D, unit: number): void {
    const s = unit / 600;

    // 1. Cleaved split parts flying off with brief diagonal flash
    for (const sp of this.splitParts) {
      const t = sp.age / sp.life;
      const fade = t < 0.3 ? 1 : 1 - (t - 0.3) / 0.7;
      if (fade <= 0.01) continue;
      const palette = THEMES[sp.theme];
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.globalAlpha = fade;
      ctx.save();
      ctx.rotate(sp.rot);
      ctx.font = makeFont(palette.glyphBoldWeight, sp.fontSize, palette.glyphFont);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = sp.theme === 'ink' ? palette.accentDeep : palette.secondary;
      ctx.fillText(sp.text, 0, 0);
      ctx.restore();

      if (sp.age < 0.16) {
        const bt = sp.age / 0.16;
        ctx.rotate(sp.cleaveAngle);
        ctx.globalAlpha = (1 - bt) * 0.9;
        const len = sp.fontSize * (1.2 + bt * 0.9);
        const bw = (1 - bt) * 5.5 * s;
        ctx.fillStyle = sp.theme === 'ink' ? palette.accent : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.quadraticCurveTo(0, -bw, len, 0);
        ctx.quadraticCurveTo(0, bw, -len, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Corrupt glyph shatter overlay (crimson/magenta fractured slices flying apart)
    for (const cs of this.corruptShatters) {
      const t = cs.age / cs.life;
      const fade = 1 - Math.pow(t, 1.35);
      if (fade <= 0.01) continue;
      const rng = mulberry32(cs.seed);
      const half = cs.fontSize * 0.72;
      const strips = 5;
      const stripH = (half * 2) / strips;

      ctx.save();
      ctx.translate(cs.x, cs.y);
      ctx.font = makeFont(900, cs.fontSize, cs.theme === 'ink' ? FONT_SERIF_CN : FONT_SANS_CN);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < strips; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const dx = dir * (18 + rng() * 58) * s * easeOutExpo(t);
        const dy = (rng() - 0.5) * 44 * s * easeOutExpo(t);
        const y0 = -half + i * stripH;
        ctx.save();
        ctx.beginPath();
        ctx.rect(-half * 2 + dx, y0 + dy, half * 4, stripH + 1);
        ctx.clip();
        ctx.globalAlpha = fade * 0.85;
        ctx.fillStyle = i % 2 === 0 ? '#ff247f' : '#d91e36';
        ctx.fillText(cs.text, dx, dy);
        ctx.globalAlpha = fade * 0.55;
        ctx.fillStyle = '#00f0ff';
        ctx.fillText(cs.text, dx - 3 * s * dir, dy);
        ctx.restore();
      }
      ctx.restore();
    }

    // 3. Double-cross katana/brush flash for semantic 'blade'
    for (const bc of this.bladeCrosses) {
      const t = bc.age / bc.life;
      const alpha = t < 0.16 ? t / 0.16 : 1 - (t - 0.16) / 0.84;
      if (alpha <= 0.01) continue;
      const palette = THEMES[bc.theme];
      const len = bc.size * (0.7 + easeOutExpo(t) * 1.15);
      const bw = (1 - t) * 13 * s * bc.intensity;
      ctx.save();
      ctx.translate(bc.x, bc.y);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      for (const ang of [-0.62, -Math.PI + 0.62] as const) {
        ctx.save();
        ctx.rotate(ang);
        ctx.fillStyle = bc.theme === 'ink' ? palette.accent : palette.secondary;
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.quadraticCurveTo(0, -bw, len, 0);
        ctx.quadraticCurveTo(0, bw, -len, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-len * 0.92, 0);
        ctx.quadraticCurveTo(0, -bw * 0.34, len * 0.92, 0);
        ctx.quadraticCurveTo(0, bw * 0.34, -len * 0.92, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. Floating callout tags
    for (const co of this.callouts) {
      const t = co.age / co.life;
      const snap = clamp(co.age / 0.1, 0, 1);
      const fade = t < 0.58 ? 1 : 1 - (t - 0.58) / 0.42;
      if (fade <= 0.01) continue;
      const palette = THEMES[co.theme];
      const col =
        co.tone === 'gold'
          ? palette.gold
          : co.tone === 'accent'
            ? palette.accent
            : co.tone === 'cyan'
              ? (co.theme === 'ink' ? '#127a7e' : palette.secondary)
              : (co.theme === 'ink' ? '#466168' : '#a8e8e0');
      ctx.save();
      ctx.translate(co.x, co.y - t * 24 * s);
      ctx.scale(lerp(1.25, 1, easeOutCubic(snap)), lerp(1.25, 1, easeOutCubic(snap)));
      ctx.globalAlpha = fade;
      ctx.font = makeFont(800, clamp(13 * s, 11, 16), co.theme === 'ink' ? FONT_SERIF_CN : FONT_SANS_CN);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col;
      ctx.fillText(co.text, 0, 0);
      ctx.restore();
    }
  }

  public renderSlashedGlyphs(ctx: CanvasRenderingContext2D, unit: number): void {
    if (this.slashed.length === 0) return;
    const s = unit / 600;

    for (const sl of this.slashed) {
      const t = sl.age / sl.life;
      const driftT = easeOutExpo(clamp(sl.age / 0.45, 0, 1));
      const sep = (26 + 18 * sl.intensity) * s * driftT;
      const shear = 12 * s * driftT;
      const rot = 0.13 * driftT;
      const fade = t < 0.36 ? 1 : 1 - Math.pow((t - 0.36) / 0.64, 1.5);
      const half = sl.drawSize * 0.5;
      const palette = THEMES[sl.theme];

      if (fade > 0.01) {
        ctx.save();
        ctx.translate(sl.x, sl.y);
        ctx.globalAlpha = fade;

        // Upper/left split half
        ctx.save();
        ctx.rotate(sl.slashAngle);
        ctx.translate(shear, -sep);
        ctx.rotate(-rot);
        ctx.beginPath();
        ctx.rect(-half * 2, -half * 2, half * 4, half * 2);
        ctx.clip();
        ctx.rotate(-sl.slashAngle);
        ctx.drawImage(sl.canvas, -half, -half, sl.drawSize, sl.drawSize);
        ctx.restore();

        // Lower/right split half
        ctx.save();
        ctx.rotate(sl.slashAngle);
        ctx.translate(-shear, sep);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.rect(-half * 2, 0, half * 4, half * 2);
        ctx.clip();
        ctx.rotate(-sl.slashAngle);
        ctx.drawImage(sl.canvas, -half, -half, sl.drawSize, sl.drawSize);
        ctx.restore();

        ctx.restore();
      }

      // Razor-sharp diagonal blade flash across the cut (~240ms)
      if (sl.age < 0.24) {
        const bt = sl.age / 0.24;
        const bAlpha = bt < 0.18 ? bt / 0.18 : 1 - (bt - 0.18) / 0.82;
        const bladeLen = sl.drawSize * (1.2 + easeOutExpo(bt) * 0.95);
        const bladeW = (1 - bt) * 14 * s * sl.intensity;

        ctx.save();
        ctx.translate(sl.x, sl.y);
        ctx.rotate(sl.slashAngle);
        ctx.globalAlpha = clamp(bAlpha, 0, 1);

        // Outer colored flash
        ctx.fillStyle = sl.theme === 'ink' ? palette.accent : palette.secondary;
        ctx.beginPath();
        ctx.moveTo(-bladeLen, 0);
        ctx.quadraticCurveTo(0, -bladeW, bladeLen, 0);
        ctx.quadraticCurveTo(0, bladeW, -bladeLen, 0);
        ctx.closePath();
        ctx.fill();

        // Secondary magenta offset flash in glitch
        if (sl.theme === 'glitch') {
          ctx.fillStyle = palette.accent;
          ctx.beginPath();
          ctx.moveTo(-bladeLen * 0.9, 3 * s);
          ctx.quadraticCurveTo(0, -bladeW * 0.45, bladeLen * 0.9, 3 * s);
          ctx.quadraticCurveTo(0, bladeW * 0.75, -bladeLen * 0.9, 3 * s);
          ctx.closePath();
          ctx.fill();
        }

        // White-hot core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-bladeLen * 0.95, 0);
        ctx.quadraticCurveTo(0, -bladeW * 0.36, bladeLen * 0.95, 0);
        ctx.quadraticCurveTo(0, bladeW * 0.36, -bladeLen * 0.95, 0);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    }
  }

  public renderJudgements(ctx: CanvasRenderingContext2D, unit: number): void {
    const s = unit / 600;

    for (const j of this.judgements) {
      const t = j.age / j.life;
      const snap = clamp(j.age / 0.095, 0, 1);
      const scale = j.judgement === 'MISS'
        ? lerp(1.08, 0.96, easeOutCubic(t))
        : lerp(1.42, 1.0, easeOutBack(snap, 1.2));
      const rise = t > 0.2 ? (t - 0.2) * 18 * s : 0;
      const fade = t < 0.58 ? 1 : 1 - (t - 0.58) / 0.42;
      if (fade <= 0.01) continue;

      const style = JUDGEMENT_STYLES[j.judgement];
      const tilt = (((j.seed % 11) - 5) * 0.011);
      const label = j.judgement;

      ctx.save();
      ctx.translate(j.x, j.y - rise);
      ctx.globalAlpha = fade;
      ctx.scale(scale, scale);

      if (j.theme === 'ink') {
        ctx.rotate(tilt);
        const fontSize = clamp(12.5 * s, 11, 16);
        const padX = 9.5 * s;
        const boxH = clamp(22 * s, 19, 27);
        ctx.font = makeFont(800, fontSize, FONT_SANS_CN);
        const textW = ctx.measureText(label).width;
        const boxW = textW + padX * 2;

        // Carved rectangular vermilion/gold seal stamp
        drawRoundedRect(ctx, -boxW * 0.5, -boxH * 0.5, boxW, boxH, 3);
        ctx.fillStyle = style.inkBg;
        ctx.fill();
        ctx.strokeStyle = style.inkBorder;
        ctx.lineWidth = 2.0 * s;
        ctx.stroke();

        // Inner fine carved seal frame
        drawRoundedRect(ctx, -boxW * 0.5 + 2.5, -boxH * 0.5 + 2.5, boxW - 5, boxH - 5, 1.5);
        ctx.strokeStyle = j.judgement === 'PERFECT' ? 'rgba(251, 245, 233, 0.55)' : style.inkBorder;
        ctx.lineWidth = 0.9 * s;
        ctx.stroke();

        ctx.fillStyle = style.inkColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0.6);

        if (j.isDouble) {
          ctx.font = makeFont(900, clamp(11.5 * s, 10, 14), FONT_MONO);
          ctx.fillStyle = THEMES.ink.gold;
          ctx.fillText('×2', boxW * 0.5 + 12 * s, -boxH * 0.25);
        }
      } else {
        // Skewed cyber tag badge with RGB ghost
        const fontSize = clamp(13.5 * s, 11.5, 17);
        ctx.font = makeFont(900, fontSize, FONT_MONO);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const rgb = (1 - snap) * 5 * s + (j.judgement === 'PERFECT' ? 1.0 : 0);

        const textW = ctx.measureText(label).width;
        const boxW = textW + 16 * s;
        const boxH = clamp(21 * s, 18, 25);

        ctx.save();
        ctx.transform(1, 0, -0.16, 1, 0, 0);
        ctx.fillStyle = 'rgba(7, 5, 18, 0.78)';
        ctx.fillRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);
        ctx.strokeStyle = style.glitchColor;
        ctx.lineWidth = 1.4 * s;
        ctx.strokeRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH);

        if (rgb > 0.3) {
          ctx.save();
          ctx.globalAlpha *= 0.6;
          ctx.fillStyle = THEMES.glitch.secondary;
          ctx.fillText(label, -rgb, 0);
          ctx.fillStyle = THEMES.glitch.accent;
          ctx.fillText(label, rgb, 0);
          ctx.restore();
        }
        ctx.fillStyle = style.glitchColor;
        ctx.fillText(label, 0, 0.5);
        ctx.restore();

        if (j.isDouble) {
          ctx.fillStyle = '#ffffff';
          ctx.font = makeFont(900, clamp(11.5 * s, 10, 14), FONT_MONO);
          ctx.fillText('×2', boxW * 0.5 + 14 * s, -boxH * 0.22);
        }
      }

      // Subtle EARLY / LATE micro-label for GREAT / GOOD
      if ((j.judgement === 'GREAT' || j.judgement === 'GOOD') && j.timing !== 'EXACT') {
        ctx.font = makeFont(700, clamp(9.5 * s, 8.5, 11.5), FONT_MONO);
        ctx.fillStyle = j.theme === 'ink'
          ? (j.timing === 'EARLY' ? '#2c5a7a' : '#a83424')
          : (j.timing === 'EARLY' ? '#00f0ff' : '#ff5ea8');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(j.timing, 0, 13.5 * s);
      }

      ctx.restore();
    }

    // Bold ×2 COMBO pop on toneFlash
    for (const tf of this.toneFlashes) {
      const t = tf.age / tf.life;
      const snap = clamp(tf.age / 0.12, 0, 1);
      const scale = lerp(1.5, 1.04, easeOutBack(snap, 1.3));
      const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
      if (fade <= 0.01) continue;

      const palette = THEMES[tf.theme];
      const drift = tf.driftDir === -1 ? -t * 30 * s : t * 14 * s;
      const drawY = Math.max(tf.minY, tf.y + drift);
      ctx.save();
      ctx.translate(tf.x, drawY);
      ctx.scale(scale, scale);
      ctx.globalAlpha = fade;
      ctx.font = makeFont(900, clamp(17 * s, 14, 22), FONT_MONO);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (tf.theme === 'glitch') {
        ctx.shadowColor = palette.goldGlow;
        ctx.shadowBlur = 12;
      }
      ctx.fillStyle = palette.gold;
      ctx.fillText('×2 COMBO', 0, 0);
      ctx.restore();
    }
  }

  public renderSectionBanner(ctx: CanvasRenderingContext2D, metrics: StageMetrics): void {
    const b = this.sectionBanner;
    if (!b) return;

    const t = b.age / b.life;
    const fadeIn = clamp(b.age / 0.28, 0, 1);
    const fadeOut = t > 0.68 ? 1 - (t - 0.68) / 0.32 : 1;
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) return;

    const palette = THEMES[b.theme];
    const s = metrics.unit / 600;
    const y = metrics.stageY + metrics.stageH * 0.12;
    const driftY = (1 - easeOutCubic(fadeIn)) * 10 * s;

    ctx.save();
    ctx.translate(metrics.cx, y + driftY);
    ctx.globalAlpha = alpha * (b.theme === 'ink' ? 0.58 : 0.84);

    const fontSize = clamp(24 * s, 18, 32);
    ctx.font = makeFont(b.theme === 'ink' ? 600 : 800, fontSize, b.theme === 'ink' ? FONT_SERIF_CN : FONT_SANS_CN);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textW = ctx.measureText(b.label).width;

    // Soft translucent dark backing strip in glitch so white text stays legible over light rice paper mid-wipe
    if (b.theme === 'glitch') {
      const stripHalf = textW * 0.5 + 88 * s;
      const stripH = fontSize * 1.5;
      const bg = ctx.createLinearGradient(-stripHalf, 0, stripHalf, 0);
      bg.addColorStop(0, 'rgba(6, 5, 13, 0)');
      bg.addColorStop(0.22, 'rgba(6, 5, 13, 0.86)');
      bg.addColorStop(0.78, 'rgba(6, 5, 13, 0.86)');
      bg.addColorStop(1, 'rgba(6, 5, 13, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(-stripHalf, -stripH * 0.5, stripHalf * 2, stripH);
    }

    // Soft ornamental hairline flanks
    const lineLen = clamp(56 * s, 32, 88) * easeOutCubic(fadeIn);
    const gap = textW * 0.5 + 16 * s;
    ctx.strokeStyle = b.theme === 'ink' ? palette.accent : palette.secondary;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-gap - lineLen, 0);
    ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0);
    ctx.lineTo(gap + lineLen, 0);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(-gap, 0, 2.4, 0, Math.PI * 2);
    ctx.arc(gap, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();

    if (b.theme === 'glitch') {
      ctx.shadowColor = 'rgba(6, 5, 13, 0.9)';
      ctx.shadowBlur = 8;
    }
    ctx.fillStyle = palette.ink;
    ctx.fillText(b.label, 0, 0);
    ctx.restore();
  }

  public renderKeyFeedback(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    theme: ThemeId,
  ): void {
    const p = this.keyLanePulse;
    if (p.base < 0.03 && p.accent < 0.03 && p.tone < 0.03) return;
    const palette = THEMES[theme];
    const { viewW, viewH } = metrics;

    ctx.save();
    // Ultra-subtle tactile pulse along left/right frame edges
    if (p.base > 0.03) {
      const a = p.base * (theme === 'ink' ? 0.14 : 0.22);
      ctx.fillStyle = theme === 'ink' ? `rgba(27,25,23,${a.toFixed(3)})` : `rgba(0,240,255,${a.toFixed(3)})`;
      ctx.fillRect(0, viewH * 0.25, 3, viewH * 0.5);
      ctx.fillRect(viewW - 3, viewH * 0.25, 3, viewH * 0.5);
    }
    if (p.accent > 0.03) {
      const a = p.accent * (theme === 'ink' ? 0.24 : 0.34);
      ctx.fillStyle = theme === 'ink' ? `rgba(200,45,38,${a.toFixed(3)})` : `rgba(255,36,127,${a.toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, 3);
      ctx.fillRect(0, viewH - 3, viewW, 3);
    }
    if (p.tone > 0.03) {
      const a = p.tone * 0.3;
      ctx.fillStyle = palette.gold;
      ctx.globalAlpha = a;
      ctx.fillRect(viewW * 0.36, 0, viewW * 0.28, 3);
    }
    ctx.restore();
  }

  public renderOverdriveOverlay(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    active: boolean,
    remainingRatio: number,
    theme: ThemeId,
    timeMs: number,
  ): void {
    const pulse = this.overdrivePulse;
    if (!active && pulse <= 0.01) return;
    const { viewW, viewH, cx, cy, unit } = metrics;
    const s = unit / 600;
    const shimmer = 0.72 + 0.28 * Math.sin(timeMs * 0.008);

    ctx.save();
    if (active) {
      const fade = clamp(remainingRatio * 6, 0.25, 1);
      // Dramatic golden / cyan-magenta edge aura leaving center completely clean
      const edgeA = (theme === 'ink' ? 0.22 : 0.28) * shimmer * fade;
      const rad = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(viewW, viewH) * 0.34,
        cx,
        cy,
        Math.hypot(viewW, viewH) * 0.56,
      );
      rad.addColorStop(0, 'rgba(0,0,0,0)');
      rad.addColorStop(
        0.72,
        theme === 'ink'
          ? `rgba(204, 146, 28, ${(edgeA * 0.35).toFixed(3)})`
          : `rgba(0, 240, 255, ${(edgeA * 0.3).toFixed(3)})`,
      );
      rad.addColorStop(
        1,
        theme === 'ink'
          ? `rgba(184, 124, 24, ${edgeA.toFixed(3)})`
          : `rgba(255, 225, 77, ${(edgeA * 0.88).toFixed(3)})`,
      );
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Filigree corner brackets & shimmering perimeter hairline
      const pad = Math.max(10, 12 * s);
      const corner = clamp(38 * s, 26, 54);
      const borderCol = theme === 'ink' ? THEMES.ink.gold : THEMES.glitch.gold;
      ctx.strokeStyle = borderCol;
      ctx.globalAlpha = 0.55 * shimmer * fade;
      ctx.lineWidth = 2.0 * s;
      ctx.strokeRect(pad, pad, viewW - pad * 2, viewH - pad * 2);

      ctx.globalAlpha = 0.88 * fade;
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.moveTo(pad, pad + corner); ctx.lineTo(pad, pad); ctx.lineTo(pad + corner, pad);
      ctx.moveTo(viewW - pad - corner, pad); ctx.lineTo(viewW - pad, pad); ctx.lineTo(viewW - pad, pad + corner);
      ctx.moveTo(pad, viewH - pad - corner); ctx.lineTo(pad, viewH - pad); ctx.lineTo(pad + corner, viewH - pad);
      ctx.moveTo(viewW - pad - corner, viewH - pad); ctx.lineTo(viewW - pad, viewH - pad); ctx.lineTo(viewW - pad, viewH - pad - corner);
      ctx.stroke();

      // Subtle inverted/accent inner corner glint
      const innerPad = pad + 6 * s;
      const innerC = corner * 0.45;
      ctx.strokeStyle = theme === 'ink' ? THEMES.ink.accent : THEMES.glitch.secondary;
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(innerPad, innerPad + innerC); ctx.lineTo(innerPad, innerPad); ctx.lineTo(innerPad + innerC, innerPad);
      ctx.moveTo(viewW - innerPad - innerC, innerPad); ctx.lineTo(viewW - innerPad, innerPad); ctx.lineTo(viewW - innerPad, innerPad + innerC);
      ctx.moveTo(innerPad, viewH - innerPad - innerC); ctx.lineTo(innerPad, viewH - innerPad); ctx.lineTo(innerPad + innerC, viewH - innerPad);
      ctx.moveTo(viewW - innerPad - innerC, viewH - innerPad); ctx.lineTo(viewW - innerPad, viewH - innerPad); ctx.lineTo(viewW - innerPad, viewH - innerPad - innerC);
      ctx.stroke();
    }

    // Crisp activation pulse ring
    if (pulse > 0.01) {
      const t = 1 - pulse;
      const maxR = Math.hypot(viewW, viewH) * 0.62;
      ctx.globalAlpha = pulse * (theme === 'ink' ? 0.44 : 0.56);
      ctx.strokeStyle = theme === 'ink' ? THEMES.ink.gold : '#ffffff';
      ctx.lineWidth = (14 * pulse) * s;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * easeOutCubic(t), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  public renderMirrorOverlay(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    active: boolean,
    remainingMs: number,
    theme: ThemeId,
    timeMs: number,
  ): void {
    if (!active && this.mirrorFlash <= 0.01) return;
    const { viewW, viewH, cx, unit } = metrics;
    const s = unit / 600;
    ctx.save();

    if (active) {
      const fade = clamp(remainingMs / 420, 0.2, 1);
      const shimmer = 0.65 + 0.35 * Math.sin(timeMs * 0.01);
      const edgeW = viewW * 0.06;
      const col = theme === 'ink' ? 'rgba(92, 148, 178,' : 'rgba(130, 245, 255,';
      const lg = ctx.createLinearGradient(0, 0, edgeW, 0);
      lg.addColorStop(0, `${col} ${(0.22 * shimmer * fade).toFixed(3)})`);
      lg.addColorStop(1, `${col} 0)`);
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, edgeW, viewH);

      const rg = ctx.createLinearGradient(viewW, 0, viewW - edgeW, 0);
      rg.addColorStop(0, `${col} ${(0.22 * shimmer * fade).toFixed(3)})`);
      rg.addColorStop(1, `${col} 0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(viewW - edgeW, 0, edgeW, viewH);

      ctx.strokeStyle = `${col} ${(0.18 * shimmer * fade).toFixed(3)})`;
      ctx.lineWidth = 1.2 * s;
      ctx.setLineDash([8 * s, 10 * s]);
      ctx.beginPath();
      ctx.moveTo(cx, metrics.stageY);
      ctx.lineTo(cx, metrics.stageY + metrics.stageH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (this.mirrorFlash > 0.01) {
      const f = this.mirrorFlash;
      const spread = (1 - f) * viewW * 0.55;
      ctx.globalAlpha = f * 0.72;
      ctx.fillStyle = this.mirrorFlashTheme === 'ink' ? '#f4fbff' : '#9ff8ff';
      ctx.fillRect(cx - 2 - spread, 0, 4, viewH);
      ctx.fillRect(cx - 2 + spread, 0, 4, viewH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 3 * f, 0, 6 * f, viewH);
    }
    ctx.restore();
  }

  public renderDryInkOverlay(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    dryInk: number,
    theme: ThemeId,
    timeMs: number,
  ): void {
    const dry = clamp(dryInk, 0, 1);
    if (dry <= 0.04) return;
    const { viewW, viewH, cx, cy } = metrics;

    ctx.save();
    if (theme === 'ink') {
      const vig = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(viewW, viewH) * lerp(0.42, 0.24, dry),
        cx,
        cy,
        Math.hypot(viewW, viewH) * 0.58,
      );
      vig.addColorStop(0, 'rgba(130, 114, 92, 0)');
      vig.addColorStop(1, `rgba(104, 88, 66, ${(dry * 0.42).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);
    } else {
      const rng = mulberry32(0x7711 ^ Math.floor(timeMs / 48));
      const bars = Math.floor(2 + dry * 8);
      for (let i = 0; i < bars; i++) {
        const y = rng() * viewH;
        const h = 1 + rng() * (2.5 + dry * 4);
        const w = viewW * (0.12 + rng() * 0.5);
        const x = rng() * (viewW - w);
        ctx.fillStyle = i % 2 === 0
          ? `rgba(180, 210, 230, ${(dry * 0.14).toFixed(3)})`
          : `rgba(255, 36, 127, ${(dry * 0.12).toFixed(3)})`;
        ctx.fillRect(x, y, w, h);
      }
      const vig = ctx.createRadialGradient(
        cx,
        cy,
        Math.min(viewW, viewH) * 0.34,
        cx,
        cy,
        Math.hypot(viewW, viewH) * 0.58,
      );
      vig.addColorStop(0, 'rgba(10, 12, 22, 0)');
      vig.addColorStop(1, `rgba(10, 12, 22, ${(dry * 0.45).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewW, viewH);
    }
    ctx.restore();
  }

  public renderInterferenceOverlay(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    interference: InkInterference | null,
    timeMs: number,
  ): void {
    if (!interference || interference.remainingMs <= 0) {
      this.lastInterferenceKind = null;
      return;
    }
    if (this.lastInterferenceKind !== interference.kind) {
      this.triggerInterference(interference.kind);
    }
    const { viewW, viewH, unit } = metrics;
    const dur = Math.max(100, interference.durationMs);
    const remRatio = clamp(interference.remainingMs / dur, 0, 1);
    const fadeIn = clamp((1 - remRatio) * 8, 0.25, 1);
    const fadeOut = clamp(remRatio * 2.4, 0, 1);
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) return;

    ctx.save();
    if (interference.kind === 'ink') {
      // 3 semi-transparent artistic ink blotches anchored near edges/corners (center stays readable!)
      const rng = mulberry32(this.interferenceSeed);
      const anchors = [
        { x: viewW * (0.1 + rng() * 0.09), y: viewH * (0.22 + rng() * 0.14) },
        { x: viewW * (0.81 + rng() * 0.09), y: viewH * (0.28 + rng() * 0.2) },
        { x: viewW * (0.12 + rng() * 0.14), y: viewH * (0.66 + rng() * 0.12) },
      ];
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];
        const baseR = unit * (0.13 + rng() * 0.06);
        const phase = rng() * Math.PI * 2;
        ctx.save();
        ctx.translate(a.x, a.y);
        ctx.globalAlpha = alpha * (0.58 - i * 0.06);
        ctx.fillStyle = '#181512';
        ctx.beginPath();
        const steps = 28;
        for (let k = 0; k <= steps; k++) {
          const ang = (k / steps) * Math.PI * 2;
          const lobe =
            1 +
            0.22 * Math.sin(ang * 3 + phase) +
            0.14 * Math.cos(ang * 5 - phase * 1.4) +
            0.08 * Math.sin(ang * 8 + phase * 0.7);
          const r = baseR * lobe;
          const px = Math.cos(ang) * r;
          const py = Math.sin(ang) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();

        for (let d = 0; d < 6; d++) {
          const da = rng() * Math.PI * 2;
          const dd = baseR * (1.05 + rng() * 0.45);
          const dr = unit * (0.008 + rng() * 0.016);
          ctx.beginPath();
          ctx.arc(Math.cos(da) * dd, Math.sin(da) * dd, dr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else {
      // Flickering scanline blocks & RGB shift streaks near edges
      const rng = mulberry32(this.interferenceSeed ^ Math.floor(timeMs / 52));
      const count = 14;
      for (let i = 0; i < count; i++) {
        const side = i % 3;
        const w = viewW * (0.1 + rng() * 0.22);
        const h = 4 + rng() * 20;
        const x = side === 0 ? rng() * viewW * 0.08 : side === 1 ? viewW - w - rng() * viewW * 0.08 : rng() * (viewW - w);
        const y = side === 2 ? (rng() > 0.5 ? rng() * viewH * 0.14 : viewH * 0.78 + rng() * viewH * 0.14) : viewH * (0.1 + rng() * 0.76);
        ctx.globalAlpha = alpha * (0.32 + rng() * 0.36);
        ctx.fillStyle = i % 3 === 0 ? '#00f0ff' : i % 3 === 1 ? '#ff247f' : '#120a24';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = '#ffffff';
        ctx.globalAlpha *= 0.45;
        ctx.fillRect(x + (rng() - 0.5) * 14, y, w * 0.65, 1.5);
      }
    }
    ctx.restore();
  }

  public renderKeyDock(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    theme: ThemeId,
    labels: ResolvedKeyLabels,
    codes: KeyDockCodes,
    heldKeys: ReadonlySet<string>,
    ink: InkState,
    timeMs: number,
    coop?: CoopKeyDockConfig,
  ): void {
    // Tuck centered inside the `.hud-bottom-bar` row between left `.hud-inkwell` and right hint
    if (metrics.viewW < 880) return;
    const palette = THEMES[theme];
    const s = clamp(metrics.unit / 640, 0.78, 1.04);
    const y = metrics.viewH - 52;
    const isHeld = (list: readonly string[]): boolean => {
      for (let i = 0; i < list.length; i++) {
        if (heldKeys.has(list[i])) return true;
      }
      return false;
    };

    const odReady = ink.gauge >= 100 && !ink.overdriveActive;
    const odActive = ink.overdriveActive;
    const odHot = isHeld(codes.overdrive) || odActive;
    const odGlow = odReady ? 0.6 + 0.4 * Math.sin(timeMs * 0.01) : odActive ? 0.9 : 0;

    interface DockItem {
      text: string;
      hot: boolean;
      accent?: boolean;
      gold?: boolean;
      tint?: string;
      solidTag?: boolean;
      divider?: boolean;
      glow?: number;
      minW: number;
    }

    const items: DockItem[] = [];
    if (coop) {
      const p1Col = theme === 'ink' ? COOP_PLAYER_STYLES[1].ink : COOP_PLAYER_STYLES[1].glitch;
      const p2Col = theme === 'ink' ? COOP_PLAYER_STYLES[2].ink : COOP_PLAYER_STYLES[2].glitch;
      const showTones = metrics.viewW >= 1060;
      const formatToneCluster = (t: Readonly<Record<ToneDirection, string>>) => `${t[2]}${t[3]}${t[4]}${t[1]}`;
      const anyToneHeld = (t: Readonly<Record<ToneDirection, readonly string[]>>) =>
        isHeld(t[1]) || isHeld(t[2]) || isHeld(t[3]) || isHeld(t[4]);

      items.push(
        { text: 'P1', hot: true, tint: p1Col, solidTag: true, minW: 22 * s },
        { text: coop.p1Labels.left, hot: isHeld(coop.p1Codes.left), tint: p1Col, minW: 22 * s },
        { text: coop.p1Labels.right, hot: isHeld(coop.p1Codes.right), tint: p1Col, minW: 22 * s },
        { text: coop.p1Labels.accentShort, hot: isHeld(coop.p1Codes.accent), tint: p1Col, minW: 34 * s },
      );
      if (showTones) {
        items.push({ text: formatToneCluster(coop.p1Labels.tone), hot: anyToneHeld(coop.p1Codes.tone), tint: p1Col, minW: 40 * s });
      }
      items.push({ text: '', hot: false, divider: true, minW: 6 * s });
      items.push(
        { text: 'P2', hot: true, tint: p2Col, solidTag: true, minW: 22 * s },
        { text: coop.p2Labels.left, hot: isHeld(coop.p2Codes.left), tint: p2Col, minW: 22 * s },
        { text: coop.p2Labels.right, hot: isHeld(coop.p2Codes.right), tint: p2Col, minW: 22 * s },
        { text: coop.p2Labels.accentShort, hot: isHeld(coop.p2Codes.accent), tint: p2Col, minW: 34 * s },
      );
      if (showTones) {
        items.push({ text: formatToneCluster(coop.p2Labels.tone), hot: anyToneHeld(coop.p2Codes.tone), tint: p2Col, minW: 40 * s });
      }
      if (odReady || odActive) {
        items.push({
          text: odReady ? `${labels.overdrive} 破境` : '破境中',
          hot: odHot,
          gold: true,
          glow: odGlow,
          minW: 58 * s,
        });
      }
    } else {
      items.push(
        { text: labels.left, hot: isHeld(codes.left) || this.keyLanePulse.base > 0.45, minW: 26 * s },
        { text: labels.right, hot: isHeld(codes.right) || this.keyLanePulse.base > 0.45, minW: 26 * s },
        { text: labels.accentShort, hot: isHeld(codes.accent) || this.keyLanePulse.accent > 0.45, accent: true, minW: 44 * s },
        { text: labels.tone[3], hot: isHeld(codes.tone[3]), gold: true, minW: 22 * s },
        { text: labels.tone[2], hot: isHeld(codes.tone[2]), gold: true, minW: 22 * s },
        { text: labels.tone[4], hot: isHeld(codes.tone[4]), gold: true, minW: 22 * s },
        { text: labels.tone[1], hot: isHeld(codes.tone[1]), gold: true, minW: 22 * s },
      );
      if (odReady || odActive || ink.gauge > 0) {
        items.push({
          text: odReady ? `${labels.overdrive} 破境` : odActive ? '破境中' : labels.overdrive,
          hot: odHot,
          gold: true,
          glow: odGlow,
          minW: (odReady || odActive ? 68 : 44) * s,
        });
      }
    }

    const fontSize = clamp((coop ? 10 : 10.5) * s, 9, 12);
    const h = clamp(19 * s, 16, 22);
    const gap = (coop ? 4 : 5) * s;
    const padX = (coop ? 5.5 : 7) * s;

    ctx.save();
    ctx.font = makeFont(700, fontSize, palette.isDark ? FONT_MONO : FONT_SANS_CN);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const widths = items.map((it) => (it.divider ? it.minW : Math.max(it.minW, ctx.measureText(it.text).width + padX * 2)));
    let totalW = 0;
    for (let i = 0; i < widths.length; i++) {
      totalW += widths[i] + (i < widths.length - 1 ? gap : 0);
    }

    let cx = metrics.cx - totalW * 0.5;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const w = widths[i];
      const midX = cx + w * 0.5;
      if (it.divider) {
        ctx.globalAlpha = 0.35;
        ctx.strokeStyle = palette.keyBorder;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(midX, y - h * 0.42);
        ctx.lineTo(midX, y + h * 0.42);
        ctx.stroke();
        cx += w + gap;
        continue;
      }

      const alpha = it.solidTag ? 0.88 : it.hot || (it.glow ?? 0) > 0 ? 0.94 : 0.62;
      ctx.globalAlpha = alpha;

      if ((it.glow ?? 0) > 0.05) {
        ctx.save();
        ctx.globalAlpha = (it.glow ?? 0) * 0.45;
        ctx.fillStyle = palette.gold;
        drawRoundedRect(ctx, cx - 2.5, y - h * 0.5 - 2.5, w + 5, h + 5, 5);
        ctx.fill();
        ctx.restore();
      }

      drawRoundedRect(ctx, cx, y - h * 0.5, w, h, 3);
      const laneCol = it.tint ?? (it.accent ? palette.accent : it.gold ? palette.gold : palette.keyBgHot);
      ctx.fillStyle = it.hot ? laneCol : palette.keyBg;
      ctx.fill();
      ctx.strokeStyle = it.hot || (it.glow ?? 0) > 0.2
        ? laneCol
        : (it.tint ?? (it.accent ? palette.accent : it.gold ? palette.gold : palette.keyBorder));
      ctx.lineWidth = it.hot || (it.glow ?? 0) > 0.2 ? 1.5 : 1;
      ctx.stroke();

      ctx.fillStyle = it.hot
        ? (it.tint
            ? (palette.isDark ? '#06050d' : '#fffdf8')
            : it.gold && palette.isDark
              ? '#06050d'
              : it.accent && palette.isDark
                ? '#ffffff'
                : palette.keyTextHot)
        : (it.tint ?? (it.accent ? palette.accent : it.gold ? palette.gold : palette.keyText));
      ctx.fillText(it.text, midX, y + 0.4);
      cx += w + gap;
    }
    ctx.restore();
  }

  public renderPointerTrails(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    trails: readonly RenderPointerTrail[],
    theme: ThemeId,
    nowMs: number,
    kuangcao: boolean,
  ): void {
    if (trails.length === 0) return;
    const palette = THEMES[theme];
    const s = metrics.unit / 600;
    const fadeWindowMs = kuangcao ? 340 : 260;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let ti = 0; ti < trails.length; ti++) {
      const trail = trails[ti];
      const rawPts = trail.points;
      if (rawPts.length < 2) continue;

      const isSlash = Boolean(trail.isSlash);
      const isV = Boolean(trail.isVGesture);
      const first = rawPts[0];
      const isNormalizedXY =
        'x' in first &&
        rawPts.every((p) => 'x' in p && p.x >= -0.05 && p.x <= 1.05 && p.y >= -0.05 && p.y <= 1.05);

      const pts: Array<{ x: number; y: number; a: number }> = [];
      for (let i = 0; i < rawPts.length; i++) {
        const p = rawPts[i];
        const tailFrac = i / (rawPts.length - 1);
        if ('nx' in p) {
          const age = Math.max(0, nowMs - p.timeMs);
          const timeA = clamp(1 - age / fadeWindowMs, 0, 1);
          pts.push({
            x: p.nx * metrics.viewW,
            y: p.ny * metrics.viewH,
            a: (p.alpha ?? 1) * timeA * (0.25 + 0.75 * tailFrac),
          });
        } else {
          pts.push({
            x: isNormalizedXY ? p.x * metrics.viewW : p.x,
            y: isNormalizedXY ? p.y * metrics.viewH : p.y,
            a: clamp(p.alpha, 0, 1) * (0.25 + 0.75 * tailFrac),
          });
        }
      }

      const maxW = (isSlash ? 14 : kuangcao ? 10.5 : 8.5) * s;
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const segA = (p0.a + p1.a) * 0.5;
        if (segA <= 0.02) continue;
        const frac = i / (pts.length - 1);
        const w = Math.max(1.2, maxW * Math.sin(frac * Math.PI * 0.85 + 0.15));

        if (theme === 'ink') {
          ctx.globalAlpha = segA * (isSlash ? 0.78 : 0.62);
          ctx.strokeStyle = isSlash ? palette.accent : isV ? palette.gold : palette.ink;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          if (isSlash || kuangcao) {
            ctx.globalAlpha = segA * 0.82;
            ctx.strokeStyle = isSlash ? '#fff4e0' : palette.accent;
            ctx.lineWidth = Math.max(1, w * 0.28);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.lineTo(p1.x, p1.y);
            ctx.stroke();
          }
        } else {
          ctx.globalAlpha = segA * 0.34;
          ctx.strokeStyle = isSlash ? palette.accent : isV ? palette.gold : palette.secondary;
          ctx.lineWidth = w * 2.1;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          ctx.globalAlpha = segA * 0.92;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1.2, w * 0.42);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  public applyGlitchSlices(
    ctx: CanvasRenderingContext2D,
    sourceCanvas: HTMLCanvasElement,
    metrics: StageMetrics,
    minIntensity = 0,
  ): void {
    const eff = Math.max(this.glitchIntensity, minIntensity);
    if (eff <= 0.045) return;
    const sctx = this.sliceCanvas.getContext('2d');
    if (!sctx) return;

    const pw = sourceCanvas.width;
    const ph = sourceCanvas.height;
    if (pw < 16 || ph < 16) return;

    const rng = mulberry32(this.glitchSeed);
    const sliceCount = Math.min(5, 2 + Math.floor(eff * 3));
    const maxShift = eff * 26 * metrics.dpr;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < sliceCount; i++) {
      const sh = Math.max(
        4,
        Math.min(this.sliceCanvas.height, Math.round((0.012 + rng() * 0.045) * ph)),
      );
      const sy = Math.round(rng() * Math.max(1, ph - sh));
      const dx = Math.round((rng() - 0.5) * 2 * maxShift);
      if (Math.abs(dx) < 2) continue;

      sctx.clearRect(0, 0, pw, sh);
      sctx.drawImage(sourceCanvas, 0, sy, pw, sh, 0, 0, pw, sh);
      ctx.drawImage(this.sliceCanvas, 0, 0, pw, sh, dx, sy, pw, sh);

      // Subtle chromatic tear hairline
      ctx.fillStyle = i % 2 === 0
        ? `rgba(0, 240, 255, ${(0.22 * eff).toFixed(3)})`
        : `rgba(255, 36, 127, ${(0.22 * eff).toFixed(3)})`;
      ctx.fillRect(0, sy, pw, Math.max(1, Math.round(metrics.dpr * 1.5)));
    }
    ctx.restore();
  }

  public renderScreenFlash(ctx: CanvasRenderingContext2D, metrics: StageMetrics): void {
    if (this.screenFlash <= 0.005) return;
    ctx.save();
    ctx.globalAlpha = this.screenFlash;
    ctx.fillStyle = this.screenFlashColor;
    ctx.fillRect(0, 0, metrics.viewW, metrics.viewH);
    ctx.restore();
  }

  public dispose(): void {
    this.reset();
    for (const c of this.slashPool) {
      c.width = 1;
      c.height = 1;
    }
    this.sliceCanvas.width = 1;
    this.sliceCanvas.height = 1;
  }
}
