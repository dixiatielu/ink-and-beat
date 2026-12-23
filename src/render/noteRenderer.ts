import {
  getHoldPoints,
  isAccentNote,
  sampleHoldBends,
  sampleHoldPath,
  type CharStructure,
  type ChartNote,
  type GameMode,
  type KeyHint,
  type ThemeId,
  type ToneDirection,
} from '../chart';
import {
  CHARGE_DEFAULT_MS,
  GLISS_DEFAULT_STEP_MS,
  SPLIT_DEFAULT_STEP_MS,
  type NoteRuntimeState,
} from '../engine';
import {
  COOP_PLAYER_STYLES,
  DEFAULT_COOP_P1_LABELS,
  DEFAULT_COOP_P2_LABELS,
  DEFAULT_KEY_LABELS,
  FONT_MONO,
  FONT_SANS_CN,
  FONT_SERIF_CN,
  KUANGCAO_SLANT_X,
  PINGZE_STYLES,
  THEMES,
  TONE_META,
  clamp,
  easeOutCubic,
  hashString,
  lerp,
  makeFont,
  type ResolvedKeyLabels,
  type StageMetrics,
  type ThemePalette,
} from './themes';

export interface NoteRenderContext {
  readonly mirrorX: boolean;
  readonly blind: boolean;
  readonly kuangcao: boolean;
  readonly pinyinHint: boolean;
  readonly oneHand: boolean;
  readonly approachMultiplier: number;
  readonly mode: GameMode;
  readonly dryInk: number;
  readonly overdriveActive: boolean;
  readonly accentHeld?: boolean;
  readonly keyLabels: ResolvedKeyLabels;
  readonly coopP1Labels: ResolvedKeyLabels;
  readonly coopP2Labels: ResolvedKeyLabels;
  readonly overlappingHoldIds?: ReadonlySet<string>;
}

export const DEFAULT_NOTE_RENDER_CONTEXT: NoteRenderContext = {
  mirrorX: false,
  blind: false,
  kuangcao: false,
  pinyinHint: false,
  oneHand: false,
  approachMultiplier: 1,
  mode: 'solo',
  dryInk: 0,
  overdriveActive: false,
  keyLabels: DEFAULT_KEY_LABELS,
  coopP1Labels: DEFAULT_COOP_P1_LABELS,
  coopP2Labels: DEFAULT_COOP_P2_LABELS,
};

const SCRAMBLE_GLYPHS = ['▓', '▒', '░', '※', '#', '@', '╬', '≡', '◇', '╳'] as const;

export interface MashPulseView {
  readonly kick: number;
  readonly jitterX: number;
  readonly jitterY: number;
  readonly cracks: number;
  readonly seed: number;
}

export interface NoteLayout {
  readonly chars: readonly string[];
  readonly isVertical: boolean;
  readonly fontSize: number;
  readonly targetR: number;
  readonly lineStep: number;
  readonly isAccent: boolean;
}

const LATE_GRACE_MS = 145;

export function computeNoteLayout(note: ChartNote, unit: number, stageH: number): NoteLayout {
  const chars = Array.from(note.text || '·');
  const isMulti = chars.length > 1;
  const isAccent = isAccentNote(note);
  const scale = clamp(note.scale ?? 1, 0.55, 2.5);
  const isVertical =
    isMulti &&
    (note.type === 'mash'
      ? note.orientation !== 'horizontal'
      : note.orientation === 'vertical');

  if (note.type === 'mash') {
    if (isMulti && isVertical) {
      const raw = unit * 0.08 * Math.min(scale, 2.1);
      const maxChar = (stageH * 0.5) / (chars.length * 0.98);
      const fontSize = clamp(Math.min(raw, maxChar), 22, 82);
      const lineStep = fontSize * 0.96;
      const targetR = clamp(
        chars.length * lineStep * 0.5 + fontSize * 0.34,
        unit * 0.145,
        stageH * 0.365,
      );
      return { chars, isVertical: true, fontSize, targetR, lineStep, isAccent };
    }
    if (isMulti) {
      const raw = unit * 0.084 * Math.min(scale, 2.0);
      const maxChar = (stageH * 0.52) / (chars.length * 1.02);
      const fontSize = clamp(Math.min(raw, maxChar), 22, 80);
      const lineStep = fontSize * 1.02;
      const targetR = clamp(
        chars.length * lineStep * 0.5 + fontSize * 0.32,
        unit * 0.145,
        stageH * 0.35,
      );
      return { chars, isVertical: false, fontSize, targetR, lineStep, isAccent };
    }
    const fontSize = clamp(unit * 0.142 * Math.min(scale, 1.9), 42, stageH * 0.28);
    const targetR = clamp(fontSize * 0.86, unit * 0.125, stageH * 0.3);
    return { chars, isVertical: false, fontSize, targetR, lineStep: fontSize, isAccent };
  }

  const toneBoost = note.type === 'tone' || note.type === 'gliss' ? 1.16 : note.type === 'fuse' || note.type === 'split' ? 1.06 : 1;
  let fontSize = unit * 0.11 * toneBoost * scale;
  if (isMulti) {
    fontSize = fontSize / Math.pow(chars.length, 0.36);
  }
  fontSize = clamp(fontSize, 26, stageH * 0.25);

  const lineStep = fontSize * (isVertical ? 0.96 : 1.02);
  let targetR =
    note.type === 'tone'
      ? fontSize * 0.68
      : Math.max(fontSize * 0.64, unit * 0.068 * Math.min(scale, 1.55));
  if (isAccent && note.type !== 'tone') {
    targetR *= 1.1;
  }
  if (isMulti) {
    targetR = Math.max(targetR, chars.length * lineStep * 0.44 + fontSize * 0.22);
  }
  targetR = clamp(targetR, 28, stageH * 0.26);

  return { chars, isVertical, fontSize, targetR, lineStep, isAccent };
}

export function getEffectiveApproachMs(
  note: ChartNote,
  defaultApproachMs: number,
  renderCtx: NoteRenderContext = DEFAULT_NOTE_RENDER_CONTEXT,
): number {
  const base = Math.max(150, note.approachMs ?? defaultApproachMs);
  const scaled = base * clamp(renderCtx.approachMultiplier, 0.45, 1.6);
  if (note.type === 'charge') {
    return Math.max(scaled, Math.max(80, note.chargeMs ?? CHARGE_DEFAULT_MS) + 220);
  }
  return Math.max(150, scaled);
}

function projectX(nx: number, mirrorX: boolean): number {
  return mirrorX ? 1 - nx : nx;
}

function computeFallLiftPx(
  note: ChartNote,
  status: NoteRuntimeState['status'],
  songTimeMs: number,
  approachMs: number,
  metrics: StageMetrics,
): number {
  if (note.semantic !== 'fall' || status !== 'pending') return 0;
  const rem = clamp((note.timeMs - songTimeMs) / Math.max(150, approachMs), 0, 1);
  const maxLift = Math.min(metrics.unit * 0.095, note.y * metrics.stageH * 0.48 + 20);
  return rem * rem * maxLift;
}

function applyBlindFade(baseAlpha: number, progress: number, blind: boolean): number {
  if (!blind) return baseAlpha;
  const remaining = 1 - progress;
  if (remaining >= 0.25) return baseAlpha;
  return baseAlpha * clamp(remaining / 0.25, 0, 1);
}

function isCoopBoth(state: NoteRuntimeState, renderCtx: NoteRenderContext): boolean {
  return renderCtx.mode === 'coop' && (state.assignedPlayer ?? state.note.player ?? 'both') === 'both';
}

function getNoteKeyLabels(state: NoteRuntimeState, renderCtx: NoteRenderContext): ResolvedKeyLabels {
  if (renderCtx.mode !== 'coop') return renderCtx.keyLabels;
  const slot = state.assignedPlayer ?? state.note.player ?? 'both';
  if (slot === 1) return renderCtx.coopP1Labels;
  if (slot === 2) return renderCtx.coopP2Labels;
  const p1 = renderCtx.coopP1Labels;
  const p2 = renderCtx.coopP2Labels;
  const sharedAccent = p1.accentShort === p2.accentShort ? p1.accentShort : `${p1.accentShort}/${p2.accentShort}`;
  return {
    left: p1.left,
    right: p2.left,
    accent: sharedAccent,
    accentShort: sharedAccent,
    overdrive: renderCtx.keyLabels.overdrive,
    tone: {
      1: p1.tone[1],
      2: p1.tone[2],
      3: p1.tone[3],
      4: p1.tone[4],
    },
  };
}

function formatToneKeyBadge(tone: ToneDirection, labels: ResolvedKeyLabels): string {
  const arrow = TONE_META[tone].arrow;
  const bound = labels.tone[tone];
  return bound === arrow ? arrow : `${arrow} ${bound}`;
}

function resolveHintLabel(
  hint: KeyHint | undefined,
  isAccent: boolean,
  labels: ResolvedKeyLabels,
  coopBoth = false,
): string {
  const resolved = hint ?? (isAccent ? 'SPACE' : 'F');
  if (resolved === 'SPACE') return labels.accent;
  if (coopBoth) return `${labels.left}+${labels.right}`;
  if (resolved === 'F') return labels.left;
  return labels.right;
}

interface CoopTint {
  readonly color: string;
  readonly soft: string;
  readonly label: string;
}

function getCoopTint(
  state: NoteRuntimeState,
  theme: ThemeId,
  renderCtx: NoteRenderContext,
): CoopTint | null {
  if (renderCtx.mode !== 'coop') return null;
  const slot = state.assignedPlayer ?? state.note.player ?? 'both';
  const style = COOP_PLAYER_STYLES[slot];
  return {
    color: theme === 'ink' ? style.ink : style.glitch,
    soft: theme === 'ink' ? style.inkSoft : style.glitchSoft,
    label: style.label,
  };
}

function maybeScrambleLayout(
  layout: NoteLayout,
  note: ChartNote,
  status: NoteRuntimeState['status'],
  timeUntil: number,
  songTimeMs: number,
): NoteLayout {
  if (!note.scrambleOnApproach || status !== 'pending' || timeUntil <= 260) {
    return layout;
  }
  const tick = Math.floor(songTimeMs / 56);
  const baseSeed = hashString(note.id);
  const chars = layout.chars.map((_, i) => {
    const idx = ((baseSeed ^ Math.imul(tick + 17, 2654435761) ^ Math.imul(i + 3, 2246822519)) >>> 0) % SCRAMBLE_GLYPHS.length;
    return SCRAMBLE_GLYPHS[idx];
  });
  return { ...layout, chars };
}

export function isNoteVisible(
  state: NoteRuntimeState,
  songTimeMs: number,
  defaultApproachMs: number,
  renderCtx: NoteRenderContext = DEFAULT_NOTE_RENDER_CONTEXT,
): boolean {
  if (state.active === false) {
    return false;
  }
  if (state.status === 'holding' || state.status === 'mashing' || state.status === 'charging') {
    return true;
  }
  if (state.status !== 'pending') {
    return false;
  }
  const approachMs = getEffectiveApproachMs(state.note, defaultApproachMs, renderCtx);
  const timeUntil = state.note.timeMs - songTimeMs;
  let lateWindowMs = LATE_GRACE_MS;
  if (state.note.type === 'mash') {
    lateWindowMs = Math.max(200, state.note.durationMs ?? 1200);
  } else if (state.note.type === 'split') {
    const steps = Math.max(2, state.note.parts?.length ?? 2);
    lateWindowMs = LATE_GRACE_MS + (steps - 1) * (state.note.stepMs ?? SPLIT_DEFAULT_STEP_MS) + 120;
  } else if (state.note.type === 'gliss') {
    const steps = Math.max(2, state.note.toneSeq?.length ?? 2);
    lateWindowMs = LATE_GRACE_MS + (steps - 1) * (state.note.stepMs ?? GLISS_DEFAULT_STEP_MS) + 120;
  } else if (state.note.type === 'choice') {
    lateWindowMs = 280;
  }
  return timeUntil <= approachMs && timeUntil >= -lateWindowMs;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function drawStackedGlyph(
  ctx: CanvasRenderingContext2D,
  chars: readonly string[],
  isVertical: boolean,
  lineStep: number,
  fontSize: number,
  x: number,
  y: number,
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const opticalY = fontSize * 0.04;
  if (chars.length <= 1) {
    ctx.fillText(chars[0] ?? '', x, y + opticalY);
    return;
  }
  const halfSpan = ((chars.length - 1) * lineStep) * 0.5;
  if (isVertical) {
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x, y - halfSpan + i * lineStep + opticalY);
    }
  } else {
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], x - halfSpan + i * lineStep, y + opticalY);
    }
  }
}

export function renderGlyphStyled(
  ctx: CanvasRenderingContext2D,
  layout: NoteLayout,
  theme: ThemeId,
  color: string,
  bold: boolean,
  rgbOffset: number,
  glowColor?: string,
  glowBlur = 0,
): void {
  const palette = THEMES[theme];
  const weight = bold ? palette.glyphBoldWeight : palette.glyphWeight;
  ctx.font = makeFont(weight, layout.fontSize, palette.glyphFont);

  if (theme === 'glitch' && rgbOffset > 0.35) {
    ctx.save();
    ctx.globalAlpha *= 0.62;
    ctx.fillStyle = palette.secondary;
    drawStackedGlyph(ctx, layout.chars, layout.isVertical, layout.lineStep, layout.fontSize, -rgbOffset, -rgbOffset * 0.25);
    ctx.fillStyle = palette.accent;
    drawStackedGlyph(ctx, layout.chars, layout.isVertical, layout.lineStep, layout.fontSize, rgbOffset, rgbOffset * 0.25);
    ctx.restore();
  }

  ctx.save();
  if (glowColor && glowBlur > 0) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
  }
  ctx.fillStyle = color;
  drawStackedGlyph(ctx, layout.chars, layout.isVertical, layout.lineStep, layout.fontSize, 0, 0);
  ctx.restore();
}

export function renderPhraseConnectors(
  ctx: CanvasRenderingContext2D,
  notes: readonly NoteRuntimeState[],
  metrics: StageMetrics,
  songTimeMs: number,
  defaultApproachMs: number,
  theme: ThemeId,
  renderCtx: NoteRenderContext = DEFAULT_NOTE_RENDER_CONTEXT,
): void {
  const groups = new Map<string, NoteRuntimeState[]>();
  for (let i = 0; i < notes.length; i++) {
    const st = notes[i];
    if (st.active === false || st.note.type === 'rest' || st.note.type === 'choice' || st.note.inner) continue;
    const lineId = st.note.lineId;
    if (!lineId) continue;
    let list = groups.get(lineId);
    if (!list) {
      list = [];
      groups.set(lineId, list);
    }
    list.push(st);
  }

  if (groups.size === 0) return;

  const palette = THEMES[theme];
  ctx.save();

  for (const list of groups.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];

      if (!isNoteVisible(b, songTimeMs, defaultApproachMs, renderCtx)) continue;
      const aVisible = isNoteVisible(a, songTimeMs, defaultApproachMs, renderCtx);
      const aRecent =
        !aVisible &&
        (a.status === 'hit' || a.status === 'missed') &&
        songTimeMs - (a.resolvedTimeMs ?? a.note.timeMs) <= 540;
      if (!aVisible && !aRecent) continue;

      const aAnchor =
        a.note.type === 'hold'
          ? sampleHoldPath(a.note, 1)
          : { x: a.note.x, y: a.note.y };
      const approachA = getEffectiveApproachMs(a.note, defaultApproachMs, renderCtx);
      const approachB = getEffectiveApproachMs(b.note, defaultApproachMs, renderCtx);
      const p0 = metrics.toScreen(projectX(aAnchor.x, renderCtx.mirrorX), aAnchor.y);
      const p1 = metrics.toScreen(projectX(b.note.x, renderCtx.mirrorX), b.note.y);
      if (a.note.type !== 'hold') {
        p0.y -= computeFallLiftPx(a.note, a.status, songTimeMs, approachA, metrics);
      }
      p1.y -= computeFallLiftPx(b.note, b.status, songTimeMs, approachB, metrics);

      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 28) continue;

      const progB = clamp(1 - (b.note.timeMs - songTimeMs) / approachB, 0, 1);
      const recentFade = aRecent
        ? clamp(1 - (songTimeMs - (a.resolvedTimeMs ?? a.note.timeMs)) / 540, 0, 1)
        : 1;
      const alpha = clamp(progB * 1.4, 0, 1) * recentFade;
      if (alpha <= 0.02) continue;

      const layA = computeNoteLayout(a.note, metrics.unit, metrics.stageH);
      const layB = computeNoteLayout(b.note, metrics.unit, metrics.stageH);
      const trimA = a.note.type === 'hold' ? 12 : layA.targetR * 0.92;
      const trimB = layB.targetR * 0.92;
      if (dist <= trimA + trimB + 8) continue;

      const ux = dx / dist;
      const uy = dy / dist;
      const sx = p0.x + ux * trimA;
      const sy = p0.y + uy * trimA;
      const ex = p1.x - ux * trimB;
      const ey = p1.y - uy * trimB;

      // Gentle graceful quadratic arch
      const side = (i % 2 === 0 ? 1 : -1) * Math.min(22, dist * 0.09);
      const mx = (sx + ex) * 0.5 - uy * side;
      const my = (sy + ey) * 0.5 + ux * side;

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);

      if (theme === 'ink') {
        ctx.setLineDash([]);
        ctx.strokeStyle = palette.connector;
        ctx.lineWidth = lerp(1.0, 1.8, progB);
        ctx.stroke();

        // Subtle mid ink bead hinting reading flow
        const bx = 0.25 * sx + 0.5 * mx + 0.25 * ex;
        const by = 0.25 * sy + 0.5 * my + 0.25 * ey;
        ctx.fillStyle = `rgba(200, 45, 38, ${(0.22 * progB + 0.08).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(bx, by, 2.0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.setLineDash([4, 6]);
        ctx.lineDashOffset = -songTimeMs * 0.03;
        ctx.strokeStyle = palette.connector;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.setLineDash([]);

        // Traveling neon pulse dot from prev -> next
        const u = clamp(progB, 0, 1);
        const inv = 1 - u;
        const px = inv * inv * sx + 2 * inv * u * mx + u * u * ex;
        const py = inv * inv * sy + 2 * inv * u * my + u * u * ey;
        ctx.fillStyle = palette.secondary;
        ctx.beginPath();
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

interface SampledPt {
  x: number;
  y: number;
  nx: number;
  ny: number;
  t: number;
}

function sampleScreenHold(note: ChartNote, metrics: StageMetrics, mirrorX: boolean): SampledPt[] {
  const ctrl = getHoldPoints(note);
  const segs = ctrl.length >= 3 ? 32 : 24;
  const pts: SampledPt[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const sp = sampleHoldPath(note, t);
    const scr = metrics.toScreen(projectX(sp.x, mirrorX), sp.y);
    pts.push({ x: scr.x, y: scr.y, nx: 0, ny: -1, t });
  }
  for (let i = 0; i <= segs; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(segs, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    pts[i].nx = -dy / len;
    pts[i].ny = dx / len;
  }
  return pts;
}

function tracePolylineSlice(
  ctx: CanvasRenderingContext2D,
  pts: readonly SampledPt[],
  maxT: number,
  offsetFn?: (p: SampledPt, idx: number) => number,
): void {
  if (pts.length < 2 || maxT <= 0.001) return;
  const segs = pts.length - 1;
  const clamped = clamp(maxT, 0, 1);
  const exact = clamped * segs;
  const lastIdx = Math.floor(exact);
  const frac = exact - lastIdx;

  const off0 = offsetFn ? offsetFn(pts[0], 0) : 0;
  ctx.beginPath();
  ctx.moveTo(pts[0].x + pts[0].nx * off0, pts[0].y + pts[0].ny * off0);

  for (let i = 1; i <= lastIdx; i++) {
    const p = pts[i];
    const off = offsetFn ? offsetFn(p, i) : 0;
    ctx.lineTo(p.x + p.nx * off, p.y + p.ny * off);
  }

  if (frac > 0.0001 && lastIdx < segs) {
    const a = pts[lastIdx];
    const b = pts[lastIdx + 1];
    const offA = offsetFn ? offsetFn(a, lastIdx) : 0;
    const offB = offsetFn ? offsetFn(b, lastIdx + 1) : 0;
    const x = lerp(a.x + a.nx * offA, b.x + b.nx * offB, frac);
    const y = lerp(a.y + a.ny * offA, b.y + b.ny * offB, frac);
    ctx.lineTo(x, y);
  }
}

function drawTaperedRibbonBody(
  ctx: CanvasRenderingContext2D,
  pts: readonly SampledPt[],
  halfW: number,
  maxT: number,
  startT = 0,
): void {
  const segs = pts.length - 1;
  const sT = clamp(startT, 0, 1);
  const eT = clamp(maxT, 0, 1);
  if (eT - sT < 0.005) return;

  const left: Array<{ x: number; y: number }> = [];
  const right: Array<{ x: number; y: number }> = [];
  const sampleAt = (u: number): SampledPt => {
    const exact = u * segs;
    const i = Math.min(segs - 1, Math.floor(exact));
    const f = exact - i;
    const a = pts[i];
    const b = pts[i + 1];
    return {
      x: lerp(a.x, b.x, f),
      y: lerp(a.y, b.y, f),
      nx: lerp(a.nx, b.nx, f),
      ny: lerp(a.ny, b.ny, f),
      t: u,
    };
  };

  const steps = Math.max(4, Math.ceil((eT - sT) * segs));
  for (let k = 0; k <= steps; k++) {
    const u = lerp(sT, eT, k / steps);
    const p = sampleAt(u);
    // Expressive calligraphy brush pressure taper: full start, subtle swell, sleek flick tail
    const taper =
      0.24 +
      0.76 * Math.pow(1 - u * 0.78, 0.72) * (0.9 + 0.16 * Math.sin(u * Math.PI * 1.4));
    const w = halfW * taper;
    left.push({ x: p.x + p.nx * w, y: p.y + p.ny * w });
    right.push({ x: p.x - p.nx * w, y: p.y - p.ny * w });
  }

  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < left.length; i++) {
    ctx.lineTo(left[i].x, left[i].y);
  }
  for (let i = right.length - 1; i >= 0; i--) {
    ctx.lineTo(right[i].x, right[i].y);
  }
  ctx.closePath();
  ctx.fill();
}

export function renderHoldTrail(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  metrics: StageMetrics,
  songTimeMs: number,
  defaultApproachMs: number,
  theme: ThemeId,
  renderCtx: NoteRenderContext = DEFAULT_NOTE_RENDER_CONTEXT,
): void {
  const { note } = state;
  if (note.type !== 'hold' || state.active === false) return;

  const pts = sampleScreenHold(note, metrics, renderCtx.mirrorX);
  if (pts.length < 2) return;

  const approachMs = getEffectiveApproachMs(note, defaultApproachMs, renderCtx);
  const progress = 1 - (note.timeMs - songTimeMs) / approachMs;
  const fadeIn = state.status === 'holding' ? 1 : clamp(progress / 0.25, 0, 1);
  if (fadeIn <= 0.01) return;

  const palette = THEMES[theme];
  const isAccent = isAccentNote(note);
  const coopTint = getCoopTint(state, theme, renderCtx);
  const isOverlap = Boolean(note.allowOverlap || renderCtx.overlappingHoldIds?.has(note.id));
  const dryAlpha = lerp(1, 0.62, clamp(renderCtx.dryInk, 0, 1));
  const s = metrics.unit / 600;
  const halfW = clamp((isAccent ? 18 : 14.5) * s * Math.min(1.4, note.scale ?? 1) * (isOverlap ? 0.86 : 1), 7.5, 26);
  const consumed = clamp(state.holdProgress, 0, 1);
  const tail = pts[pts.length - 1];
  const seed = hashString(note.id) % 1000;

  ctx.save();
  ctx.globalAlpha = fadeIn * dryAlpha * (isOverlap ? 0.78 : 1);

  if (theme === 'ink') {
    // 1. Soft pale wash body for full upcoming brush path
    ctx.fillStyle = isAccent ? 'rgba(200, 45, 38, 0.14)' : 'rgba(34, 30, 26, 0.15)';
    drawTaperedRibbonBody(ctx, pts, halfW, 1, 0);

    // 2. Flying-white (飞白) dry-brush multi-bristle strokes (unfilled pale)
    const bristles = [-0.46, -0.22, 0.0, 0.22, 0.46];
    const widths = [0.22, 0.3, 0.36, 0.28, 0.2];
    const alphas = [0.18, 0.28, 0.38, 0.26, 0.16];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let b = 0; b < bristles.length; b++) {
      const frac = bristles[b];
      ctx.strokeStyle = isAccent
        ? `rgba(168, 36, 30, ${alphas[b].toFixed(2)})`
        : `rgba(27, 25, 23, ${alphas[b].toFixed(2)})`;
      ctx.lineWidth = Math.max(1.2, halfW * widths[b] * 1.15);
      // Outer bristles get subtle flying-white dry-brush breaks (sharper in 狂草)
      if (b === 0 || b === 4 || (renderCtx.kuangcao && (b === 1 || b === 3))) {
        ctx.setLineDash(renderCtx.kuangcao ? [38 * s, 12 * s, 18 * s, 9 * s] : [28 * s, 9 * s, 14 * s, 7 * s]);
        ctx.lineDashOffset = (seed + b * 17) % 40;
      } else {
        ctx.setLineDash([]);
      }
      tracePolylineSlice(ctx, pts, 1, (p) => {
        const taper = 0.28 + 0.72 * (1 - p.t * 0.75);
        const wave = Math.sin(p.t * 14 + seed + b * 2.1) * 1.4 * s;
        return frac * halfW * taper + wave;
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 3. Consumed [0..holdProgress] rich deep sumi-ink + vermilion inner core
    if (consumed > 0.005) {
      ctx.fillStyle = 'rgba(27, 25, 23, 0.84)';
      drawTaperedRibbonBody(ctx, pts, halfW * 1.06, consumed, 0);

      for (let b = 0; b < bristles.length; b++) {
        const frac = bristles[b];
        ctx.strokeStyle = b === 2 ? 'rgba(27, 25, 23, 0.96)' : 'rgba(27, 25, 23, 0.72)';
        ctx.lineWidth = Math.max(1.6, halfW * widths[b] * 1.3);
        tracePolylineSlice(ctx, pts, consumed, (p) => {
          const taper = 0.32 + 0.68 * (1 - p.t * 0.7);
          const wave = Math.sin(p.t * 14 + seed + b * 2.1) * 1.2 * s;
          return frac * halfW * taper + wave;
        });
        ctx.stroke();
      }

      // Vermilion inner core ribbon (or co-op player tint)
      ctx.strokeStyle = coopTint?.color ?? palette.accent;
      ctx.lineWidth = Math.max(2.6, halfW * 0.36);
      tracePolylineSlice(ctx, pts, consumed);
      ctx.stroke();
    }

    // 4. End-cap ink dot / target circle
    const endR = Math.max(6.5, halfW * 0.62);
    ctx.fillStyle = consumed >= 0.98 ? palette.accent : 'rgba(246, 240, 228, 0.9)';
    ctx.strokeStyle = isAccent || consumed >= 0.9 ? palette.accent : palette.ink;
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.arc(tail.x, tail.y, endR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.ink;
    ctx.beginPath();
    ctx.arc(tail.x, tail.y, endR * 0.38, 0, Math.PI * 2);
    ctx.fill();

    // 5. Moving brush bead while holding
    if (state.status === 'holding') {
      const head = sampleHoldPath(note, consumed);
      const hp = metrics.toScreen(projectX(head.x, renderCtx.mirrorX), head.y);
      const pulse = 1 + 0.14 * Math.sin(songTimeMs * 0.025);
      ctx.fillStyle = 'rgba(200, 45, 38, 0.22)';
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, halfW * 1.45 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = palette.ink;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.8 * s;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, halfW * 0.78 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fbf5e9';
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, halfW * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Glitch: luminous layered neon light ribbon
    const mainColor = coopTint?.color ?? (isAccent ? palette.accent : palette.secondary);
    const coreColor = isAccent ? palette.gold : '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Outer soft glow
    ctx.strokeStyle = isAccent ? 'rgba(255, 36, 127, 0.16)' : 'rgba(0, 240, 255, 0.15)';
    ctx.lineWidth = halfW * 2.3;
    tracePolylineSlice(ctx, pts, 1);
    ctx.stroke();

    // Translucent track body
    ctx.fillStyle = isAccent ? 'rgba(255, 36, 127, 0.16)' : 'rgba(0, 240, 255, 0.14)';
    drawTaperedRibbonBody(ctx, pts, halfW * 0.88, 1, 0);

    // Twin outer neon guide rails
    ctx.strokeStyle = isAccent ? 'rgba(255, 36, 127, 0.48)' : 'rgba(0, 240, 255, 0.48)';
    ctx.lineWidth = 1.4 * s;
    for (const sign of [-1, 1] as const) {
      tracePolylineSlice(ctx, pts, 1, (p) => {
        const taper = 0.28 + 0.72 * (1 - p.t * 0.72);
        return sign * halfW * 0.82 * taper;
      });
      ctx.stroke();
    }

    // Animated flowing energy dashes along remaining track
    ctx.strokeStyle = isAccent ? 'rgba(255, 225, 77, 0.55)' : 'rgba(180, 252, 255, 0.55)';
    ctx.lineWidth = Math.max(1.8, halfW * 0.22);
    ctx.setLineDash([12 * s, 14 * s]);
    ctx.lineDashOffset = -songTimeMs * 0.085;
    tracePolylineSlice(ctx, pts, 1);
    ctx.stroke();
    ctx.setLineDash([]);

    // Energized consumed segment
    if (consumed > 0.005) {
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = halfW * 1.05;
      tracePolylineSlice(ctx, pts, consumed);
      ctx.stroke();

      ctx.strokeStyle = coreColor;
      ctx.lineWidth = Math.max(2.6, halfW * 0.36);
      tracePolylineSlice(ctx, pts, consumed);
      ctx.stroke();
    }

    // Tail diamond end-cap
    const endR = Math.max(7, halfW * 0.68);
    ctx.save();
    ctx.translate(tail.x, tail.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = 'rgba(8, 6, 22, 0.9)';
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 2.2 * s;
    ctx.fillRect(-endR * 0.65, -endR * 0.65, endR * 1.3, endR * 1.3);
    ctx.strokeRect(-endR * 0.65, -endR * 0.65, endR * 1.3, endR * 1.3);
    ctx.restore();

    // Moving glowing cursor bead while holding
    if (state.status === 'holding') {
      const head = sampleHoldPath(note, consumed);
      const hp = metrics.toScreen(projectX(head.x, renderCtx.mirrorX), head.y);
      const pulse = 1 + 0.16 * Math.sin(songTimeMs * 0.03);
      ctx.save();
      ctx.translate(hp.x, hp.y);
      ctx.fillStyle = isAccent ? 'rgba(255, 36, 127, 0.28)' : 'rgba(0, 240, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, halfW * 1.55 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(songTimeMs * 0.006);
      const br = halfW * 0.82 * pulse;
      ctx.fillStyle = coreColor;
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2.6 * s;
      ctx.fillRect(-br * 0.65, -br * 0.65, br * 1.3, br * 1.3);
      ctx.strokeRect(-br * 0.65, -br * 0.65, br * 1.3, br * 1.3);
      ctx.restore();
    }
  }

  // Co-op crisp separation outline for overlapping holds
  if (isOverlap && coopTint) {
    ctx.strokeStyle = coopTint.color;
    ctx.globalAlpha = fadeIn * dryAlpha * 0.65;
    ctx.lineWidth = 1.6 * s;
    tracePolylineSlice(ctx, pts, 1);
    ctx.stroke();
  }

  // 6. Mid-hold bend markers (折笔)
  if (note.bends && note.bends.length > 0) {
    const bends = sampleHoldBends(note);
    ctx.globalAlpha = fadeIn * dryAlpha;
    for (let i = 0; i < bends.length; i++) {
      const bend = bends[i];
      const bp = metrics.toScreen(projectX(bend.x, renderCtx.mirrorX), bend.y);
      const hit = Boolean(state.bendsHit?.[bend.index]);
      const missed = !hit && state.status === 'holding' && consumed > bend.progress + 0.14;
      const near = !hit && !missed && Math.abs(consumed - bend.progress) < 0.14 && state.status === 'holding';
      const meta = TONE_META[bend.tone];
      const r = clamp(12.5 * s * (near ? 1.2 + 0.1 * Math.sin(songTimeMs * 0.03) : 1), 9.5, 18);

      ctx.save();
      ctx.translate(bp.x, bp.y);
      ctx.globalAlpha *= missed ? 0.36 : 1;

      if (hit || near) {
        ctx.fillStyle = hit
          ? (theme === 'ink' ? 'rgba(46, 158, 104, 0.28)' : 'rgba(61, 255, 176, 0.32)')
          : (theme === 'ink' ? 'rgba(184, 124, 24, 0.28)' : 'rgba(255, 225, 77, 0.32)');
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.55, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.rotate(Math.PI / 4);
      const half = r * 0.78;
      ctx.fillStyle = hit
        ? (theme === 'ink' ? '#2e9e68' : '#3dffb0')
        : theme === 'ink'
          ? 'rgba(246, 240, 228, 0.96)'
          : 'rgba(10, 7, 24, 0.94)';
      ctx.strokeStyle = hit ? palette.gold : near ? palette.accent : palette.gold;
      ctx.lineWidth = (near ? 2.4 : 1.7) * s;
      ctx.fillRect(-half, -half, half * 2, half * 2);
      ctx.strokeRect(-half, -half, half * 2, half * 2);
      ctx.restore();

      ctx.font = makeFont(900, clamp(13 * s, 10, 17), FONT_SANS_CN);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hit
        ? (theme === 'ink' ? '#fffef8' : '#06050d')
        : theme === 'ink'
          ? palette.ink
          : palette.gold;
      ctx.fillText(meta.arrow, 0, 0.5);
      ctx.restore();
    }
  }

  // 7. Tail release tip flare (○ 提笔 / ◆ SPC)
  if (note.releaseTip) {
    const isSpace = note.releaseTip === 'space';
    const nearTail = state.status === 'holding' && consumed > 0.7;
    const pulse = nearTail ? 1.15 + 0.14 * Math.sin(songTimeMs * 0.032) : 1;
    const tipR = Math.max(10, halfW * 0.92) * pulse;
    const prev = pts[Math.max(0, pts.length - 2)];
    const tdx = tail.x - prev.x;
    const tdy = tail.y - prev.y;
    const tlen = Math.hypot(tdx, tdy) || 1;
    const labelX = tail.x + (tdx / tlen) * (tipR + 20 * s);
    const labelY = tail.y + (tdy / tlen) * (tipR + 14 * s);

    ctx.save();
    ctx.globalAlpha = fadeIn * dryAlpha;
    if (isSpace) {
      ctx.save();
      ctx.translate(tail.x, tail.y);
      ctx.rotate(Math.PI / 4);
      const hr = tipR * 0.72;
      ctx.fillStyle = nearTail ? palette.gold : (theme === 'ink' ? 'rgba(200, 45, 38, 0.22)' : 'rgba(255, 36, 127, 0.28)');
      ctx.strokeStyle = nearTail ? '#ffffff' : palette.accent;
      ctx.lineWidth = 2.4 * s;
      ctx.fillRect(-hr, -hr, hr * 2, hr * 2);
      ctx.strokeRect(-hr, -hr, hr * 2, hr * 2);
      ctx.restore();
    } else {
      ctx.strokeStyle = nearTail ? palette.gold : (theme === 'ink' ? palette.accent : palette.secondary);
      ctx.lineWidth = (nearTail ? 3 : 2) * s;
      ctx.beginPath();
      ctx.arc(tail.x, tail.y, tipR, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.font = makeFont(800, clamp(10.5 * s, 9.5, 13), isSpace ? FONT_MONO : palette.uiFont);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = nearTail ? palette.gold : (isSpace ? palette.accent : (theme === 'ink' ? palette.ink : palette.secondary));
    const tipLabels = getNoteKeyLabels(state, renderCtx);
    ctx.fillText(isSpace ? `◆ ${tipLabels.accentShort}` : '○ 提笔', labelX, labelY);
    ctx.restore();
  }

  ctx.restore();
}

function computeLinearApproachRadius(targetR: number, progress: number, approachMs: number): number {
  const outerR = targetR * 2.35;
  if (progress <= 1) {
    // Strictly linear shrink for crystal-clear rhythm timing readability
    return outerR + (targetR - outerR) * Math.max(0, progress);
  }
  const lateSpan = LATE_GRACE_MS / Math.max(150, approachMs);
  const over = clamp((progress - 1) / lateSpan, 0, 1);
  return targetR * (1 - 0.1 * over);
}

function drawKeyBadge(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  hot: boolean,
  accent: boolean,
  palette: ThemePalette,
  unit: number,
  subLabel?: string,
  extraColor?: string,
  subAbove = false,
): void {
  const s = unit / 600;
  const isWide = label.length > 2;
  const fontSize = clamp((isWide ? 11.5 : 13) * s, 10, 15.5);
  const padX = (isWide ? 10 : 7) * s;
  const h = clamp(21 * s, 17, 25);
  const w = Math.max(h * 1.08, label.length * fontSize * 0.68 + padX * 2);

  ctx.save();
  ctx.translate(x, y);
  if (hot) {
    ctx.scale(1.09, 1.09);
  }

  const bg = hot
    ? (extraColor ?? (accent ? palette.accent : palette.keyBgHot))
    : palette.keyBg;
  const border = hot
    ? (extraColor ?? (accent ? palette.accent : palette.keyBgHot))
    : (extraColor ?? (accent ? palette.accent : palette.keyBorder));
  const textCol = hot
    ? (palette.isDark && extraColor === palette.gold ? '#080612' : accent && palette.isDark ? '#ffffff' : palette.keyTextHot)
    : (extraColor ?? (accent ? palette.accent : palette.keyText));

  drawRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, palette.isDark ? 3 : 3.5);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = hot ? 1.8 : 1.25;
  ctx.stroke();

  ctx.font = makeFont(700, fontSize, palette.isDark ? FONT_MONO : FONT_SANS_CN);
  ctx.fillStyle = textCol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0.5);

  if (subLabel) {
    ctx.font = makeFont(600, clamp(10.5 * s, 9.5, 13), palette.isDark ? FONT_SANS_CN : FONT_SERIF_CN);
    ctx.fillStyle = extraColor ?? palette.inkMuted;
    const subY = subAbove ? -(h * 0.5 + 9.5 * s) : h * 0.5 + 9.5 * s;
    ctx.fillText(subLabel, 0, subY);
  }
  ctx.restore();
}

function drawOrganicInkRing(
  ctx: CanvasRenderingContext2D,
  r: number,
  color: string,
  lineWidth: number,
  seed: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // Delicate secondary slightly offset brushstroke for authentic sumi-ink feel
  const ox = ((seed % 7) - 3) * 0.28;
  const oy = (((seed >> 3) % 7) - 3) * 0.28;
  ctx.save();
  ctx.globalAlpha *= 0.45;
  ctx.lineWidth = Math.max(0.8, lineWidth * 0.55);
  ctx.beginPath();
  ctx.arc(ox, oy, r + 0.9, 0.2, Math.PI * 1.88);
  ctx.stroke();
  ctx.restore();
}

function drawVermilionStampFrame(
  ctx: CanvasRenderingContext2D,
  half: number,
  color: string,
  lineWidth: number,
  withCorners: boolean,
): void {
  const size = half * 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  drawRoundedRect(ctx, -half, -half, size, size, Math.max(3, half * 0.09));
  ctx.stroke();

  const inner = Math.max(4, half - Math.max(4, half * 0.12));
  ctx.lineWidth = Math.max(1, lineWidth * 0.55);
  drawRoundedRect(ctx, -inner, -inner, inner * 2, inner * 2, Math.max(2, half * 0.06));
  ctx.stroke();

  if (withCorners) {
    const c = Math.max(4, half * 0.14);
    ctx.fillStyle = color;
    ctx.fillRect(-half - 1, -half - 1, c, c);
    ctx.fillRect(half - c + 1, -half - 1, c, c);
    ctx.fillRect(-half - 1, half - c + 1, c, c);
    ctx.fillRect(half - c + 1, half - c + 1, c, c);
  }
}

function drawGlitchDiamondFrame(
  ctx: CanvasRenderingContext2D,
  r: number,
  outerColor: string,
  innerColor: string,
  lineWidth: number,
): void {
  ctx.save();
  ctx.rotate(Math.PI / 4);
  const half = r * 0.76;
  ctx.strokeStyle = outerColor;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(-half, -half, half * 2, half * 2);

  const inner = half * 0.84;
  ctx.strokeStyle = innerColor;
  ctx.lineWidth = Math.max(1, lineWidth * 0.55);
  ctx.strokeRect(-inner, -inner, inner * 2, inner * 2);
  ctx.restore();
}

function drawSoftBackdropHalo(
  ctx: CanvasRenderingContext2D,
  r: number,
  color: string,
): void {
  const g = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r * 1.18);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
  ctx.fill();
}

function drawToneArrow(
  ctx: CanvasRenderingContext2D,
  angle: number,
  dist: number,
  size: number,
  theme: ThemeId,
  palette: ThemePalette,
): void {
  ctx.save();
  ctx.rotate(angle);
  ctx.translate(dist, 0);

  if (theme === 'ink') {
    // Stylized calligraphic brush arrow (tapered shaft + sweeping swept-back head)
    ctx.fillStyle = palette.accent;
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(size * 0.85, 0);
    ctx.quadraticCurveTo(size * 0.15, -size * 0.28, -size * 0.18, -size * 0.62);
    ctx.lineTo(size * 0.02, -size * 0.16);
    ctx.lineTo(-size * 0.78, -size * 0.08);
    ctx.lineTo(-size * 0.92, 0);
    ctx.lineTo(-size * 0.78, size * 0.08);
    ctx.lineTo(size * 0.02, size * 0.16);
    ctx.lineTo(-size * 0.18, size * 0.62);
    ctx.quadraticCurveTo(size * 0.15, size * 0.28, size * 0.85, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Bold glowing double-chevron neon arrow
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = palette.secondary;
    ctx.lineWidth = size * 0.16;
    ctx.beginPath();
    ctx.moveTo(-size * 0.55, -size * 0.44);
    ctx.lineTo(-size * 0.06, 0);
    ctx.lineTo(-size * 0.55, size * 0.44);
    ctx.stroke();

    ctx.shadowColor = palette.goldGlow;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = size * 0.24;
    ctx.beginPath();
    ctx.moveTo(-size * 0.08, -size * 0.58);
    ctx.lineTo(size * 0.6, 0);
    ctx.lineTo(-size * 0.08, size * 0.58);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = size * 0.09;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.48);
    ctx.lineTo(size * 0.56, 0);
    ctx.lineTo(0, size * 0.48);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpecialNoteDecor(
  ctx: CanvasRenderingContext2D,
  note: ChartNote,
  targetR: number,
  songTimeMs: number,
  theme: ThemeId,
  palette: ThemePalette,
  coopTint: CoopTint | null,
  unit: number,
): void {
  const s = unit / 600;

  // Co-op outer player aura ring + tiny corner chip
  if (coopTint) {
    ctx.save();
    const baseA = ctx.globalAlpha;
    ctx.strokeStyle = coopTint.color;
    ctx.globalAlpha = baseA * 0.48;
    ctx.lineWidth = 2.0 * s;
    ctx.beginPath();
    ctx.arc(0, 0, targetR + 5.5 * s, 0, Math.PI * 2);
    ctx.stroke();

    const bx = -targetR * 0.78;
    const by = -targetR * 0.78;
    const br = clamp(10.5 * s, 8.5, 13);
    ctx.globalAlpha = baseA * 0.94;
    ctx.fillStyle = coopTint.color;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = makeFont(800, clamp(9 * s, 8, 11), FONT_MONO);
    ctx.fillStyle = theme === 'glitch' ? '#06050d' : '#fffdf8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(coopTint.label, bx, by + 0.4);
    ctx.restore();
  }

  // `inner: true` (里句 hidden Overdrive note): ethereal luminous brackets 〔 〕
  if (note.inner) {
    const shimmer = 0.74 + 0.26 * Math.sin(songTimeMs * 0.011);
    ctx.save();
    ctx.globalAlpha *= shimmer;
    const col = theme === 'ink' ? '#c88c16' : '#8ef7ff';
    ctx.font = makeFont(700, clamp(targetR * 1.05, 28, 72), FONT_SERIF_CN);
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const spread = targetR * 1.12;
    ctx.fillText('〔', -spread, 2 * s);
    ctx.fillText('〕', spread, 2 * s);

    ctx.strokeStyle = col;
    ctx.globalAlpha *= 0.45;
    ctx.setLineDash([4 * s, 5 * s]);
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.arc(0, 0, targetR * 1.08, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // `feihuaBonus: true`: ornate gilded gold halo + tiny petal/spark ornament
  if (note.feihuaBonus) {
    ctx.save();
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 2.0 * s;
    ctx.globalAlpha *= 0.78;
    ctx.beginPath();
    ctx.arc(0, 0, targetR + 9 * s, 0, Math.PI * 2);
    ctx.stroke();

    const px = targetR * 0.8;
    const py = -targetR * 0.8;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(songTimeMs * 0.0028);
    ctx.fillStyle = palette.gold;
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(4.8 * s, 0, 5.2 * s, 2.4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff9de';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  // `duel: true`: pulsing radiant golden-crimson crown ring + 「争」 crest
  if (note.duel) {
    const pulse = 1 + 0.07 * Math.sin(songTimeMs * 0.02);
    ctx.save();
    ctx.strokeStyle = theme === 'ink' ? palette.accent : '#ff3d7f';
    ctx.lineWidth = 2.4 * s;
    ctx.setLineDash([10 * s, 5 * s]);
    ctx.beginPath();
    ctx.arc(0, 0, (targetR + 12 * s) * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const cy = -(targetR + 16 * s);
    ctx.fillStyle = palette.gold;
    ctx.strokeStyle = theme === 'ink' ? palette.accent : '#ff247f';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(-11 * s, cy + 7 * s);
    ctx.lineTo(-13 * s, cy - 3 * s);
    ctx.lineTo(-5 * s, cy + 1 * s);
    ctx.lineTo(0, cy - 8 * s);
    ctx.lineTo(5 * s, cy + 1 * s);
    ctx.lineTo(13 * s, cy - 3 * s);
    ctx.lineTo(11 * s, cy + 7 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.font = makeFont(900, clamp(10 * s, 8.5, 12.5), FONT_SANS_CN);
    ctx.fillStyle = theme === 'ink' ? '#4a100d' : '#120512';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('争', 0, cy + 2.5 * s);
    ctx.restore();
  }
}

export function renderNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  metrics: StageMetrics,
  songTimeMs: number,
  defaultApproachMs: number,
  theme: ThemeId,
  rgbOffset: number,
  mashPulse?: MashPulseView,
  renderCtx: NoteRenderContext = DEFAULT_NOTE_RENDER_CONTEXT,
): void {
  if (state.active === false) return;
  const { note } = state;
  const approachMs = getEffectiveApproachMs(note, defaultApproachMs, renderCtx);
  const timeUntil = note.timeMs - songTimeMs;
  const progress = 1 - timeUntil / approachMs;
  const isActiveHeld = state.status === 'holding' || state.status === 'mashing' || state.status === 'charging';
  const fadeIn = isActiveHeld ? 1 : clamp(progress / 0.25, 0, 1);
  if (fadeIn <= 0.005) return;

  const palette = THEMES[theme];
  const rawLayout = computeNoteLayout(note, metrics.unit, metrics.stageH);
  const layout = maybeScrambleLayout(rawLayout, note, state.status, timeUntil, songTimeMs);
  const { targetR, isAccent } = layout;
  const pos = metrics.toScreen(projectX(note.x, renderCtx.mirrorX), note.y);
  pos.y -= computeFallLiftPx(note, state.status, songTimeMs, approachMs, metrics);
  const s = metrics.unit / 600;
  const seed = hashString(note.id);
  const isLate = !isActiveHeld && progress > 1;
  const latePulse = isLate ? 0.85 + 0.15 * Math.sin(songTimeMs * 0.045) : 1;
  const dryAlpha = lerp(1, 0.62, clamp(renderCtx.dryInk, 0, 1));
  const hot = progress > 0.72 || isActiveHeld;
  const ringR = computeLinearApproachRadius(targetR, progress, approachMs);
  const coopTint = getCoopTint(state, theme, renderCtx);

  ctx.save();
  ctx.translate(pos.x, pos.y);
  ctx.globalAlpha = fadeIn * latePulse * dryAlpha;

  if (note.type === 'choice') {
    renderChoiceNote(ctx, state, pos.x, metrics, songTimeMs, progress, theme, palette, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'mash') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderMashNote(
      ctx,
      state,
      layout,
      metrics,
      songTimeMs,
      progress,
      ringR,
      theme,
      palette,
      rgbOffset,
      renderCtx,
      mashPulse,
    );
    ctx.restore();
    return;
  }

  if (note.type === 'tone') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderToneNote(
      ctx,
      state,
      layout,
      metrics,
      songTimeMs,
      progress,
      ringR,
      hot,
      theme,
      palette,
      rgbOffset,
      renderCtx,
    );
    ctx.restore();
    return;
  }

  if (note.type === 'fuse') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderFuseNote(ctx, state, layout, metrics, progress, ringR, hot, theme, palette, rgbOffset, coopTint, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'split') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderSplitNote(ctx, state, layout, metrics, songTimeMs, progress, ringR, hot, theme, palette, rgbOffset, coopTint, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'charge') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderChargeNote(ctx, state, layout, metrics, songTimeMs, progress, ringR, approachMs, hot, theme, palette, rgbOffset, coopTint, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'gliss') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderGlissNote(ctx, state, layout, metrics, songTimeMs, progress, ringR, hot, theme, palette, rgbOffset, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'pingze') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderPingZeNote(ctx, state, layout, metrics, songTimeMs, progress, ringR, hot, theme, palette, rgbOffset, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'corrupt') {
    drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);
    renderCorruptNote(ctx, state, rawLayout, metrics, songTimeMs, progress, ringR, hot, theme, palette, renderCtx);
    ctx.restore();
    return;
  }

  if (note.type === 'rest') {
    renderRestNote(ctx, rawLayout, metrics, songTimeMs, progress, ringR, theme, palette, renderCtx);
    ctx.restore();
    return;
  }

  // --- TAP & HOLD HEAD ---
  drawSoftBackdropHalo(ctx, targetR, palette.haloBehindGlyph);
  drawSpecialNoteDecor(ctx, note, targetR, songTimeMs, theme, palette, coopTint, metrics.unit);

  // 1. Target landing ring/frame at targetR
  const holdingPulse = state.status === 'holding' ? 1 + 0.08 * Math.sin(songTimeMs * 0.025) : 1;
  const activeTargetR = targetR * holdingPulse;
  const nearHit = clamp((progress - 0.8) / 0.2, 0, 1);

  if (theme === 'ink') {
    if (isAccent) {
      ctx.fillStyle = state.status === 'holding'
        ? 'rgba(200, 45, 38, 0.14)'
        : `rgba(200, 45, 38, ${(0.04 + nearHit * 0.08).toFixed(3)})`;
      drawRoundedRect(ctx, -activeTargetR * 0.9, -activeTargetR * 0.9, activeTargetR * 1.8, activeTargetR * 1.8, 5);
      ctx.fill();
      drawVermilionStampFrame(ctx, activeTargetR * 0.9, palette.accent, (state.status === 'holding' ? 3 : 2.1) * s, true);
    } else {
      const targetColor = state.status === 'holding'
        ? palette.accent
        : nearHit > 0.45
          ? `rgba(200, 45, 38, ${(0.45 + nearHit * 0.42).toFixed(3)})`
          : 'rgba(27, 25, 23, 0.34)';
      drawOrganicInkRing(ctx, activeTargetR, targetColor, (state.status === 'holding' ? 2.8 : 1.7) * s, seed);
      // 4 subtle cardinal dots
      ctx.fillStyle = targetColor;
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * activeTargetR, Math.sin(a) * activeTargetR, 1.8 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    if (isAccent) {
      drawGlitchDiamondFrame(
        ctx,
        activeTargetR * 1.08,
        palette.accent,
        palette.gold,
        (state.status === 'holding' ? 3.2 : 2.2) * s,
      );
      // Cardinal spikes
      ctx.strokeStyle = palette.gold;
      ctx.lineWidth = 1.6 * s;
      const sp = activeTargetR * 1.18;
      ctx.beginPath();
      ctx.moveTo(0, -sp); ctx.lineTo(0, -sp - 7 * s);
      ctx.moveTo(0, sp); ctx.lineTo(0, sp + 7 * s);
      ctx.moveTo(-sp, 0); ctx.lineTo(-sp - 7 * s, 0);
      ctx.moveTo(sp, 0); ctx.lineTo(sp + 7 * s, 0);
      ctx.stroke();
    } else {
      const targetColor = state.status === 'holding' ? '#ffffff' : palette.secondary;
      ctx.strokeStyle = state.status === 'holding' ? palette.secondary : `rgba(0, 240, 255, ${(0.5 + nearHit * 0.45).toFixed(3)})`;
      ctx.lineWidth = (state.status === 'holding' ? 2.8 : 1.9) * s;
      ctx.beginPath();
      ctx.arc(0, 0, activeTargetR, 0, Math.PI * 2);
      ctx.stroke();

      // 4 crisp corner reticle ticks
      ctx.strokeStyle = targetColor;
      ctx.lineWidth = 1.6 * s;
      const tick = 5.5 * s;
      ctx.beginPath();
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + Math.PI / 4;
        ctx.moveTo(Math.cos(a) * (activeTargetR - tick * 0.5), Math.sin(a) * (activeTargetR - tick * 0.5));
        ctx.lineTo(Math.cos(a) * (activeTargetR + tick), Math.sin(a) * (activeTargetR + tick));
      }
      ctx.stroke();
    }
  }

  // 2. Strictly linear shrinking approach ring (while pending)
  if (!isActiveHeld) {
    const ringAlpha = applyBlindFade(clamp(0.28 + progress * 0.72, 0, 1), progress, renderCtx.blind);
    if (ringAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= ringAlpha;
      if (theme === 'ink') {
        if (isAccent) {
          drawVermilionStampFrame(ctx, ringR * 0.9, coopTint?.color ?? palette.accent, lerp(1.6, 3.0, clamp(progress, 0, 1)) * s, false);
        } else {
          const col = coopTint?.color ?? (progress > 0.88 ? palette.accent : palette.ink);
          drawOrganicInkRing(ctx, ringR, col, lerp(1.5, 2.8, clamp(progress, 0, 1)) * s, seed + 13);
        }
      } else {
        if (isAccent) {
          drawGlitchDiamondFrame(
            ctx,
            ringR * 1.08,
            progress > 0.88 ? '#ffffff' : (coopTint?.color ?? palette.accent),
            palette.gold,
            lerp(1.6, 3.1, clamp(progress, 0, 1)) * s,
          );
        } else {
          ctx.strokeStyle = progress > 0.9 ? '#ffffff' : (coopTint?.color ?? palette.secondary);
          ctx.lineWidth = lerp(1.6, 3.0, clamp(progress, 0, 1)) * s;
          ctx.beginPath();
          ctx.arc(0, 0, ringR, 0, Math.PI * 2);
          ctx.stroke();

          // 4 subtle outer ticks
          ctx.lineWidth = 1.6 * s;
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            ctx.moveTo(Math.cos(a) * (ringR - 3 * s), Math.sin(a) * (ringR - 3 * s));
            ctx.lineTo(Math.cos(a) * (ringR + 4.5 * s), Math.sin(a) * (ringR + 4.5 * s));
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  // 3. Head Hanzi glyph
  const glyphSettle = isActiveHeld ? 1.06 * holdingPulse : lerp(0.92, 1.0, clamp(progress / 0.22, 0, 1));
  ctx.save();
  ctx.globalAlpha *= isActiveHeld ? 1 : 0.96;
  if (note.rotationDeg) {
    ctx.rotate((note.rotationDeg * Math.PI) / 180);
  }
  if (renderCtx.kuangcao) {
    ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
  }
  ctx.scale(glyphSettle, glyphSettle);

  const glyphColor =
    note.inner
      ? (theme === 'ink' ? '#8c5d08' : '#e6fdff')
      : theme === 'ink'
        ? (isAccent ? palette.accentDeep : palette.ink)
        : (isAccent ? '#ffffff' : palette.ink);
  const glowColor =
    theme === 'glitch'
      ? (coopTint?.soft ?? (isAccent ? palette.accentGlow : palette.secondaryGlow))
      : undefined;

  if (renderCtx.kuangcao && progress > 0.45 && progress < 1.05) {
    ctx.save();
    ctx.globalAlpha *= 0.2;
    ctx.translate(-5 * s * (1 - clamp(progress, 0, 1) * 0.5), 1.5 * s);
    renderGlyphStyled(ctx, layout, theme, theme === 'ink' ? palette.accent : palette.secondary, false, 0);
    ctx.restore();
  }

  renderGlyphStyled(
    ctx,
    layout,
    theme,
    glyphColor,
    isAccent || state.status === 'holding',
    rgbOffset * (isAccent ? 1.35 : 0.9),
    glowColor,
    theme === 'glitch' ? (isAccent ? 16 : 11) : 0,
  );
  ctx.restore();

  // 4. Minimalist key hint badge below target ring
  const noteLabels = getNoteKeyLabels(state, renderCtx);
  const both = isCoopBoth(state, renderCtx);
  const hint = resolveHintLabel(note.keyHint, isAccent, noteLabels, both);
  const badgeY = activeTargetR + Math.max(15, 18 * s);
  const sub = note.type === 'hold' && state.status === 'pending' ? '长按' : undefined;
  if (state.status !== 'holding') {
    drawKeyBadge(ctx, hint, 0, badgeY, hot, isAccent, palette, metrics.unit, sub, coopTint?.color);
  }

  ctx.restore();
}

function renderToneNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const tone = note.tone ?? 1;
  const meta = TONE_META[tone];
  const { targetR } = layout;
  const s = metrics.unit / 600;

  // Radiant golden-vermilion / electric-gold halo
  const halo = ctx.createRadialGradient(0, 0, targetR * 0.2, 0, 0, targetR * 1.65);
  halo.addColorStop(0, theme === 'ink' ? 'rgba(255, 246, 224, 0.9)' : 'rgba(255, 225, 77, 0.26)');
  halo.addColorStop(0.55, theme === 'ink' ? 'rgba(184, 124, 24, 0.18)' : 'rgba(0, 240, 255, 0.10)');
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Subtle spinning ornamental ring ticks
  ctx.save();
  ctx.rotate(songTimeMs * 0.0012);
  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 1.6 * s;
  ctx.setLineDash([8 * s, 10 * s]);
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 1.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Target ring
  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR, 0, Math.PI * 2);
  ctx.stroke();

  if (theme === 'ink') {
    ctx.strokeStyle = 'rgba(200, 45, 38, 0.55)';
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.arc(0, 0, targetR * 0.88, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Strictly linear shrinking approach ring
  const toneRingAlpha = applyBlindFade(clamp(0.32 + progress * 0.68, 0, 1), progress, renderCtx.blind);
  if (toneRingAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= toneRingAlpha;
    ctx.strokeStyle = progress > 0.9 ? (theme === 'ink' ? palette.accent : '#ffffff') : palette.gold;
    ctx.lineWidth = lerp(1.8, 3.2, clamp(progress, 0, 1)) * s;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Tiny leading direction tick riding the approach ring
    const ax = meta.dx * (ringR + 2 * s);
    const ay = meta.dy * (ringR + 2 * s);
    ctx.fillStyle = theme === 'ink' ? palette.accent : '#ffffff';
    ctx.beginPath();
    ctx.arc(ax, ay, 4.2 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Prominent pulsing directional arrow outside targetR
  const arrowBounce = (0.5 + 0.5 * Math.sin(songTimeMs * 0.014)) * 7 * s;
  const arrowSize = clamp(24 * s, 18, 30);
  drawToneArrow(ctx, meta.angle, targetR + 20 * s + arrowBounce, arrowSize, theme, palette);

  // Highlighted hanzi glyph
  const settle = lerp(0.93, 1.0, clamp(progress / 0.22, 0, 1));
  ctx.save();
  if (renderCtx.kuangcao) {
    ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
  }
  ctx.scale(settle, settle);
  const glyphColor = theme === 'ink' ? '#7a4b06' : '#fff8cf';
  const glow = theme === 'glitch' ? palette.goldGlow : 'rgba(184, 124, 24, 0.32)';
  renderGlyphStyled(
    ctx,
    layout,
    theme,
    glyphColor,
    true,
    rgbOffset * 1.1,
    glow,
    theme === 'glitch' ? 16 : 6,
  );
  ctx.restore();

  // Key hint pill placed opposite/clear of downward arrow (tone 4 puts pill above)
  const pillOffset = targetR + 22 * s;
  const isDown = tone === 4;
  const pillY = isDown ? -pillOffset : pillOffset;
  const toneLabels = getNoteKeyLabels(state, renderCtx);
  const toneKeyLabel = isCoopBoth(state, renderCtx)
    ? `${meta.arrow} ${renderCtx.coopP1Labels.tone[tone]}/${renderCtx.coopP2Labels.tone[tone]}`
    : formatToneKeyBadge(tone, toneLabels);
  drawKeyBadge(
    ctx,
    toneKeyLabel,
    0,
    pillY,
    hot,
    false,
    palette,
    metrics.unit,
    `${meta.label} · ×2`,
    palette.gold,
    isDown,
  );

  // `qiaoyun` (敲韵): prominent uppercase pinyin initial key badge clear of arrow & pill
  if (renderCtx.pinyinHint && note.pinyinInitial && note.pinyinInitial.trim()) {
    const initial = note.pinyinInitial.trim().charAt(0).toUpperCase();
    const ix = tone === 1 ? -(targetR + 26 * s) : targetR + 26 * s;
    const iy = 0;
    const br = clamp(16 * s, 13, 21);
    ctx.save();
    ctx.translate(ix, iy);
    if (hot) ctx.scale(1.1, 1.1);
    ctx.fillStyle = theme === 'ink' ? palette.accent : palette.gold;
    ctx.strokeStyle = theme === 'ink' ? palette.gold : '#ffffff';
    ctx.lineWidth = 2.0 * s;
    drawRoundedRect(ctx, -br, -br, br * 2, br * 2, 5);
    ctx.fill();
    ctx.stroke();
    ctx.font = makeFont(900, clamp(16 * s, 13, 20), FONT_MONO);
    ctx.fillStyle = theme === 'ink' ? '#fffaf0' : '#06050d';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, 0, 0.5);
    ctx.font = makeFont(700, clamp(9 * s, 8, 11), palette.uiFont);
    ctx.fillStyle = palette.gold;
    ctx.fillText('韵', 0, br + 9 * s);
    ctx.restore();
  }
}

function renderMashNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  renderCtx: NoteRenderContext,
  pulse?: MashPulseView,
): void {
  const { note } = state;
  const isChargeSeq = note.mashMode === 'chargeSeq';
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const targetHits = Math.max(1, state.mashTarget || note.targetHits || 8);
  const ratio = clamp(state.mashCount / targetHits, 0, 1);
  const durationMs = Math.max(200, note.durationMs ?? 1200);
  const isMashing = state.status === 'mashing' || songTimeMs >= note.timeMs;
  const timeLeft = clamp(1 - (songTimeMs - note.timeMs) / durationMs, 0, 1);

  const kick = pulse?.kick ?? 0;
  const jx = (pulse?.jitterX ?? 0) * s;
  const jy = (pulse?.jitterY ?? 0) * s;
  const bounceScale = 1 + kick * 0.1 + ratio * 0.04;

  // Dramatic ambient backing aura
  const aura = ctx.createRadialGradient(0, 0, targetR * 0.15, 0, 0, targetR * 1.48);
  aura.addColorStop(
    0,
    theme === 'ink' ? 'rgba(246, 240, 228, 0.92)' : 'rgba(10, 7, 24, 0.88)',
  );
  aura.addColorStop(
    0.72,
    theme === 'ink'
      ? `rgba(200, 45, 38, ${(0.08 + ratio * 0.14).toFixed(3)})`
      : `rgba(255, 36, 127, ${(0.12 + ratio * 0.18).toFixed(3)})`,
  );
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 1.48, 0, Math.PI * 2);
  ctx.fill();

  // Shrinking approach ring before start
  if (progress < 1 && state.status === 'pending') {
    const mAlpha = applyBlindFade(clamp(0.28 + progress * 0.72, 0, 1), progress, renderCtx.blind);
    if (mAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= mAlpha;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(jx, jy);
  ctx.scale(bounceScale, bounceScale);

  // Outer track circle
  ctx.strokeStyle = theme === 'ink' ? 'rgba(27, 25, 23, 0.2)' : 'rgba(0, 240, 255, 0.22)';
  ctx.lineWidth = 8.5 * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR, 0, Math.PI * 2);
  ctx.stroke();

  // Segmented progress arc (from -PI/2 clockwise)
  const startA = -Math.PI / 2;
  const endA = startA + Math.PI * 2 * ratio;
  if (ratio > 0.001) {
    ctx.strokeStyle = ratio > 0.8 ? palette.gold : palette.accent;
    ctx.lineWidth = 9.5 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, targetR, startA, endA);
    ctx.stroke();

    // Glowing progress tip orb
    const tx = Math.cos(endA) * targetR;
    const ty = Math.sin(endA) * targetR;
    ctx.fillStyle = theme === 'ink' ? '#fff6e8' : '#ffffff';
    ctx.beginPath();
    ctx.arc(tx, ty, 5.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Discrete segment tick notches around circumference
  ctx.strokeStyle = theme === 'ink' ? 'rgba(246, 240, 228, 0.9)' : 'rgba(8, 6, 20, 0.92)';
  ctx.lineWidth = 2.2 * s;
  ctx.beginPath();
  for (let i = 0; i < targetHits; i++) {
    const a = startA + (i / targetHits) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * (targetR - 6 * s), Math.sin(a) * (targetR - 6 * s));
    ctx.lineTo(Math.cos(a) * (targetR + 6 * s), Math.sin(a) * (targetR + 6 * s));
  }
  ctx.stroke();

  // Inner thin time-remaining countdown ring
  if (isMashing) {
    ctx.strokeStyle = theme === 'ink' ? 'rgba(184, 124, 24, 0.55)' : 'rgba(0, 240, 255, 0.55)';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.arc(0, 0, targetR - 11 * s, startA, startA + Math.PI * 2 * timeLeft);
    ctx.stroke();
  }

  // Radiating fracture lines / energy cracks as player mashes
  const crackCount = Math.min(12, Math.max(Math.floor(ratio * 10), pulse?.cracks ?? 0));
  if (crackCount > 0) {
    const cSeed = pulse?.seed ?? hashString(note.id);
    ctx.save();
    for (let i = 0; i < crackCount; i++) {
      const baseAng = (i / 12) * Math.PI * 2 + ((cSeed * (i + 1)) % 100) * 0.005;
      const len = targetR * (0.42 + ((i * 37 + cSeed) % 45) * 0.01) * (0.65 + ratio * 0.45);
      ctx.strokeStyle = theme === 'ink'
        ? (i % 2 === 0 ? palette.accent : 'rgba(27, 25, 23, 0.72)')
        : (i % 2 === 0 ? palette.secondary : palette.gold);
      ctx.lineWidth = (1.4 + (i % 2) * 0.9) * s;
      ctx.beginPath();
      ctx.moveTo(Math.cos(baseAng) * 8 * s, Math.sin(baseAng) * 8 * s);
      const midR = len * 0.52;
      const kink = ((i % 2 === 0 ? 1 : -1) * 14 * s);
      const mx = Math.cos(baseAng) * midR - Math.sin(baseAng) * kink;
      const my = Math.sin(baseAng) * midR + Math.cos(baseAng) * kink;
      ctx.lineTo(mx, my);
      ctx.lineTo(Math.cos(baseAng) * len, Math.sin(baseAng) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Centerpiece glyph (single or vertical stacked column; `chargeSeq` lights up chars one by one)
  if (isChargeSeq) {
    ctx.save();
    ctx.rotate(songTimeMs * 0.0022);
    ctx.strokeStyle = isMashing ? palette.gold : palette.accent;
    ctx.lineWidth = (isMashing ? 3.4 : 2.4) * s;
    ctx.setLineDash(isMashing ? [] : [12 * s, 8 * s]);
    ctx.beginPath();
    ctx.arc(0, 0, targetR + 11 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const litCount = state.mashCount;
    const halfSpan = ((layout.chars.length - 1) * layout.lineStep) * 0.5;
    const opticalY = layout.fontSize * 0.04;
    ctx.save();
    if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
    ctx.font = makeFont(palette.glyphBoldWeight, layout.fontSize, palette.glyphFont);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < layout.chars.length; i++) {
      const cx = layout.isVertical ? 0 : -halfSpan + i * layout.lineStep;
      const cy = layout.isVertical ? -halfSpan + i * layout.lineStep : 0;
      const lit = i < litCount;
      const next = i === litCount;
      ctx.save();
      ctx.translate(cx, cy);
      if (lit) {
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, layout.fontSize * 0.68);
        g.addColorStop(0, theme === 'ink' ? 'rgba(200, 45, 38, 0.28)' : 'rgba(255, 225, 77, 0.36)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, layout.fontSize * 0.68, 0, Math.PI * 2);
        ctx.fill();
        ctx.scale(1.12, 1.12);
        ctx.fillStyle = theme === 'ink' ? palette.accent : palette.gold;
      } else if (next) {
        const np = 1 + 0.08 * Math.sin(songTimeMs * 0.024);
        ctx.scale(np, np);
        ctx.fillStyle = theme === 'ink' ? palette.ink : '#ffffff';
      } else {
        ctx.globalAlpha *= 0.36;
        ctx.fillStyle = theme === 'ink' ? palette.inkMuted : palette.ink;
      }
      ctx.fillText(layout.chars[i], 0, opticalY);
      ctx.restore();
    }
    ctx.restore();
  } else {
    const glyphColor = theme === 'ink' ? palette.ink : '#ffffff';
    ctx.save();
    if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
    renderGlyphStyled(
      ctx,
      layout,
      theme,
      glyphColor,
      true,
      rgbOffset * 1.4 + kick * (theme === 'glitch' ? 4.5 : 0),
      theme === 'glitch' ? palette.accentGlow : undefined,
      theme === 'glitch' ? 18 : 0,
    );
    ctx.restore();
  }
  ctx.restore();

  // Account for bounceScale and arc/tick stroke thickness so labels never overlap the ring
  const outerR = (targetR + (isChargeSeq ? 16 : 6) * s) * bounceScale;
  const flankX = outerR + clamp(24 * s, 20, 34);
  const counterY = outerR + clamp(20 * s, 16, 26);

  const mashLabels = getNoteKeyLabels(state, renderCtx);
  const mashBoth = isCoopBoth(state, renderCtx);
  if (layout.isAccent && !isChargeSeq) {
    const spaceHot = Math.floor(songTimeMs / 170) % 2 === 0;
    drawKeyBadge(
      ctx,
      mashLabels.accent,
      0,
      counterY + clamp(24 * s, 20, 30),
      spaceHot,
      true,
      palette,
      metrics.unit,
    );
  } else {
    // Alternating flanking badges (P1 left vs P2 left when co-op `both`)
    const flashSide: 'L' | 'R' =
      state.lastMashSide === 'L'
        ? 'R'
        : state.lastMashSide === 'R'
          ? 'L'
          : Math.floor(songTimeMs / 170) % 2 === 0
            ? 'L'
            : 'R';
    drawKeyBadge(ctx, mashBoth ? `P1 ${mashLabels.left}` : mashLabels.left, -flankX, 0, flashSide === 'L', false, palette, metrics.unit);
    drawKeyBadge(ctx, mashBoth ? `P2 ${mashLabels.right}` : mashLabels.right, flankX, 0, flashSide === 'R', false, palette, metrics.unit);
    if (isChargeSeq) {
      const accentHeld = Boolean(renderCtx.accentHeld);
      const allLit = state.mashCount >= targetHits;
      const urgentPulse = !accentHeld && !renderCtx.oneHand && Math.floor(songTimeMs / 180) % 2 === 0;
      const badgeLabel = renderCtx.oneHand
        ? `连敲 ${mashLabels.left}/${mashLabels.right}`
        : allLit && accentHeld
          ? `松开 ${mashLabels.accent} 爆发!`
          : accentHeld
            ? `已蓄力 · 敲 ${mashLabels.left}/${mashLabels.right}`
            : `先按住 ${mashLabels.accent} !`;
      drawKeyBadge(
        ctx,
        badgeLabel,
        0,
        counterY + clamp(25 * s, 21, 32),
        accentHeld || urgentPulse,
        !accentHeld || allLit,
        palette,
        metrics.unit,
        undefined,
        accentHeld ? palette.gold : palette.accent,
      );
    }
  }

  // Crisp counter & 连打! label outside bouncing ring
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = makeFont(800, clamp(19 * s, 15, 24), FONT_MONO);
  ctx.fillStyle = theme === 'ink' ? palette.accent : palette.gold;
  ctx.fillText(`${state.mashCount} / ${targetHits}`, 0, counterY);

  ctx.font = makeFont(800, clamp(12.5 * s, 10.5, 15), palette.uiFont);
  ctx.fillStyle = isChargeSeq ? palette.gold : (theme === 'ink' ? palette.ink : palette.secondary);
  ctx.fillText(isChargeSeq ? '蓄力连打!' : '连打!', 0, -(outerR + clamp(14 * s, 12, 20)));
  ctx.restore();
}

function getStructureOffsets(structure: CharStructure, count: number, dist: number): Array<{ x: number; y: number }> {
  if (structure === 'tb') {
    if (count >= 3) return [{ x: 0, y: -dist }, { x: 0, y: 0 }, { x: 0, y: dist }];
    return [{ x: 0, y: -dist }, { x: 0, y: dist }];
  }
  if (structure === 'tri' || count >= 3) {
    return [
      { x: 0, y: -dist },
      { x: -dist * 0.92, y: dist * 0.72 },
      { x: dist * 0.92, y: dist * 0.72 },
    ];
  }
  return [{ x: -dist, y: 0 }, { x: dist, y: 0 }];
}

function renderFuseNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  progress: number,
  ringR: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  coopTint: CoopTint | null,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const parts = note.parts && note.parts.length >= 2 ? note.parts : (layout.chars.length >= 2 ? [...layout.chars] : [note.text, '']);
  const structure: CharStructure = note.structure ?? (parts.length >= 3 ? 'tri' : 'lr');
  const rem = clamp(1 - progress, 0, 1);
  const locked = progress >= 0.94;
  const mainCol = coopTint?.color ?? (theme === 'ink' ? palette.accent : palette.gold);

  drawSoftBackdropHalo(ctx, targetR * 1.15, palette.haloBehindGlyph);

  // Target fusion seal
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = (hot ? 2.8 : 2.0) * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = theme === 'ink' ? palette.gold : palette.secondary;
  ctx.lineWidth = 1.3 * s;
  ctx.setLineDash([7 * s, 5 * s]);
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Shrinking approach ring
  const rAlpha = applyBlindFade(clamp(0.3 + progress * 0.7, 0, 1), progress, renderCtx.blind);
  if (rAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= rAlpha;
    ctx.strokeStyle = progress > 0.88 ? (theme === 'ink' ? palette.accent : '#ffffff') : mainCol;
    ctx.lineWidth = lerp(1.6, 3.2, clamp(progress, 0, 1)) * s;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Glowing convergence seam as parts draw near
  if (progress > 0.45) {
    const seamA = clamp((progress - 0.45) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha *= seamA * (locked ? 0.95 : 0.65);
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = (locked ? 3.2 : 2.0) * s;
    const len = targetR * 0.78;
    ctx.beginPath();
    if (structure === 'lr') {
      ctx.moveTo(0, -len); ctx.lineTo(0, len);
    } else if (structure === 'tb') {
      ctx.moveTo(-len, 0); ctx.lineTo(len, 0);
    } else {
      ctx.moveTo(0, 0); ctx.lineTo(0, len * 0.75);
      ctx.moveTo(0, 0); ctx.lineTo(-len * 0.7, -len * 0.45);
      ctx.moveTo(0, 0); ctx.lineTo(len * 0.7, -len * 0.45);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Faint ghost of unified target character at center
  if (!locked && progress > 0.25) {
    ctx.save();
    ctx.globalAlpha *= clamp((progress - 0.25) * 0.5, 0, 0.32);
    renderGlyphStyled(ctx, layout, theme, mainCol, false, 0);
    ctx.restore();
  }

  if (locked) {
    ctx.save();
    if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
    const snap = 1 + 0.1 * Math.sin(clamp((progress - 0.94) / 0.12, 0, 1) * Math.PI);
    ctx.scale(snap, snap);
    renderGlyphStyled(
      ctx,
      layout,
      theme,
      theme === 'ink' ? palette.accentDeep : '#ffffff',
      true,
      rgbOffset * 1.4,
      theme === 'glitch' ? palette.goldGlow : undefined,
      theme === 'glitch' ? 16 : 0,
    );
    ctx.restore();
  } else {
    const sep = targetR * (0.2 + rem * 1.38);
    const offsets = getStructureOffsets(structure, parts.length, sep);
    const partFont = clamp(layout.fontSize * (parts.length >= 3 ? 0.58 : 0.7), 18, 60);
    for (let i = 0; i < Math.min(parts.length, offsets.length); i++) {
      const off = offsets[i];
      const part = parts[i];
      if (!part) continue;
      // Subtle convergence motion line behind each part
      ctx.save();
      ctx.globalAlpha *= 0.38;
      ctx.strokeStyle = i % 2 === 0 ? palette.gold : (theme === 'ink' ? palette.accent : palette.secondary);
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.moveTo(off.x, off.y);
      ctx.lineTo(off.x * 1.32, off.y * 1.32);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(off.x, off.y);
      if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
      ctx.font = makeFont(palette.glyphBoldWeight, partFont, palette.glyphFont);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = theme === 'ink' ? palette.ink : palette.ink;
      ctx.fillText(part, 0, partFont * 0.04);
      ctx.restore();
    }
  }

  const fuseLabels = getNoteKeyLabels(state, renderCtx);
  const fuseBoth = isCoopBoth(state, renderCtx);
  const { left, right, accentShort } = fuseLabels;
  const keyLabel = fuseBoth
    ? `${left}+${right}`
    : renderCtx.oneHand
      ? `${left} / ${accentShort}`
      : structure === 'tri'
        ? `${left}+${right}+${accentShort}`
        : structure === 'tb'
          ? `${accentShort}+${left}`
          : `${left}+${right}`;
  drawKeyBadge(ctx, keyLabel, 0, targetR + Math.max(16, 19 * s), hot, true, palette, metrics.unit, fuseBoth ? '合字 · 双人' : '合字 · 同时', mainCol);
}

function renderSplitNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  coopTint: CoopTint | null,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const parts = note.parts && note.parts.length >= 2 ? note.parts : (layout.chars.length >= 2 ? [...layout.chars] : [note.text, '']);
  const structure: CharStructure = note.structure ?? (parts.length >= 3 ? 'tri' : 'lr');
  const splitIndex = state.splitIndex ?? 0;
  const mainCol = coopTint?.color ?? (theme === 'ink' ? palette.accent : palette.secondary);

  drawSoftBackdropHalo(ctx, targetR * 1.1, palette.haloBehindGlyph);

  // Octagonal chamfered target seal
  const drawOct = (r: number) => {
    const c = r * 0.42;
    ctx.beginPath();
    ctx.moveTo(-c, -r); ctx.lineTo(c, -r);
    ctx.lineTo(r, -c); ctx.lineTo(r, c);
    ctx.lineTo(c, r); ctx.lineTo(-c, r);
    ctx.lineTo(-r, c); ctx.lineTo(-r, -c);
    ctx.closePath();
  };
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = (hot || splitIndex > 0 ? 2.8 : 2.0) * s;
  drawOct(targetR);
  ctx.stroke();

  if (splitIndex === 0) {
    const rAlpha = applyBlindFade(clamp(0.3 + progress * 0.7, 0, 1), progress, renderCtx.blind);
    if (rAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= rAlpha;
      ctx.strokeStyle = progress > 0.88 ? '#ffffff' : mainCol;
      ctx.lineWidth = lerp(1.6, 3.0, clamp(progress, 0, 1)) * s;
      drawOct(ringR);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
    renderGlyphStyled(
      ctx,
      layout,
      theme,
      theme === 'ink' ? palette.ink : '#ffffff',
      true,
      rgbOffset * 1.1,
      theme === 'glitch' ? palette.secondaryGlow : undefined,
      theme === 'glitch' ? 12 : 0,
    );
    ctx.restore();

    // Glowing fracture line(s) inviting the cleave
    const fracPulse = 0.55 + 0.45 * Math.sin(songTimeMs * 0.02);
    ctx.save();
    ctx.globalAlpha *= fracPulse;
    ctx.strokeStyle = theme === 'ink' ? palette.accent : palette.accent;
    ctx.lineWidth = 2.2 * s;
    const len = targetR * 0.86;
    ctx.beginPath();
    if (structure === 'lr') {
      ctx.moveTo(2 * s, -len);
      ctx.lineTo(-4 * s, -len * 0.28);
      ctx.lineTo(4 * s, len * 0.28);
      ctx.lineTo(-2 * s, len);
    } else if (structure === 'tb') {
      ctx.moveTo(-len, 2 * s);
      ctx.lineTo(-len * 0.28, -4 * s);
      ctx.lineTo(len * 0.28, 4 * s);
      ctx.lineTo(len, -2 * s);
    } else {
      ctx.moveTo(0, 0); ctx.lineTo(0, len * 0.85);
      ctx.moveTo(0, 0); ctx.lineTo(-len * 0.78, -len * 0.46);
      ctx.moveTo(0, 0); ctx.lineTo(len * 0.78, -len * 0.46);
    }
    ctx.stroke();
    ctx.restore();
  } else {
    // Separated parts as player cleaves sequentially
    const offsets = getStructureOffsets(structure, parts.length, targetR * 0.58);
    const partFont = clamp(layout.fontSize * (parts.length >= 3 ? 0.58 : 0.68), 18, 56);
    for (let i = 0; i < Math.min(parts.length, offsets.length); i++) {
      const off = offsets[i];
      const cleaved = i < splitIndex;
      const isCurrent = i === splitIndex;
      const push = cleaved ? 1.55 : isCurrent ? 0.85 : 1.05;
      ctx.save();
      ctx.translate(off.x * push, off.y * push);
      if (cleaved) {
        ctx.globalAlpha *= 0.28;
        ctx.rotate((i % 2 === 0 ? -1 : 1) * 0.24);
      } else if (isCurrent) {
        const p = 1.12 + 0.08 * Math.sin(songTimeMs * 0.032);
        ctx.scale(p, p);
        ctx.strokeStyle = palette.gold;
        ctx.lineWidth = 2.2 * s;
        ctx.beginPath();
        ctx.arc(0, 0, partFont * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.font = makeFont(palette.glyphBoldWeight, partFont, palette.glyphFont);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isCurrent ? palette.gold : (theme === 'ink' ? palette.ink : '#ffffff');
      ctx.fillText(parts[i], 0, partFont * 0.04);
      ctx.restore();
    }
  }

  const { left, right, accentShort } = getNoteKeyLabels(state, renderCtx);
  const splitLeft = isCoopBoth(state, renderCtx) ? `${renderCtx.coopP1Labels.left}/${renderCtx.coopP2Labels.left}` : left;
  const splitRight = isCoopBoth(state, renderCtx) ? `${renderCtx.coopP1Labels.right}/${renderCtx.coopP2Labels.right}` : right;
  const steps = structure === 'tri'
    ? [splitLeft, splitRight, accentShort]
    : structure === 'tb'
      ? [splitLeft, accentShort]
      : [splitLeft, splitRight];
  const remainingSteps = splitIndex > 0 ? steps.slice(splitIndex) : steps;
  const label = renderCtx.oneHand
    ? remainingSteps.map(() => left).join('→')
    : remainingSteps.join('→');
  drawKeyBadge(ctx, label || left, 0, targetR + Math.max(16, 19 * s), hot || splitIndex > 0, false, palette, metrics.unit, '拆字 · 依次', mainCol);
}

function renderChargeNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  approachMs: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  coopTint: CoopTint | null,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const chargeMs = Math.max(80, note.chargeMs ?? CHARGE_DEFAULT_MS);
  const chargeStartMs = note.timeMs - chargeMs;
  const isCharging = state.status === 'charging';
  const fillRatio = isCharging
    ? clamp(state.chargeProgress ?? (songTimeMs - chargeStartMs) / chargeMs, 0, 1.1)
    : clamp((songTimeMs - chargeStartMs) / chargeMs, 0, 1);
  const ready = isCharging && fillRatio >= 0.45;
  const mainCol = coopTint?.color ?? (ready ? palette.gold : (theme === 'ink' ? palette.accent : palette.secondary));

  drawSoftBackdropHalo(ctx, targetR * 1.15, palette.haloBehindGlyph);

  // Ink-well droplet liquid fill inside clipped inner circle
  const innerR = targetR * 0.88;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, innerR, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = theme === 'ink' ? 'rgba(246, 240, 228, 0.78)' : 'rgba(8, 6, 22, 0.78)';
  ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);

  if (fillRatio > 0.01) {
    const levelY = innerR - clamp(fillRatio, 0, 1) * innerR * 2;
    ctx.fillStyle = theme === 'ink'
      ? (ready ? 'rgba(200, 45, 38, 0.34)' : 'rgba(27, 25, 23, 0.28)')
      : (ready ? 'rgba(255, 225, 77, 0.32)' : 'rgba(0, 240, 255, 0.28)');
    ctx.beginPath();
    ctx.moveTo(-innerR, innerR);
    for (let x = -innerR; x <= innerR; x += Math.max(4, innerR * 0.25)) {
      const wave = Math.sin(x * 0.09 + songTimeMs * 0.018) * 3.2 * s;
      ctx.lineTo(x, levelY + wave);
    }
    ctx.lineTo(innerR, innerR);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Pulsing double-ring target frame
  const pulse = isCharging ? 1 + 0.07 * Math.sin(songTimeMs * 0.028) : 1 + 0.025 * Math.sin(songTimeMs * 0.012);
  ctx.strokeStyle = mainCol;
  ctx.lineWidth = (isCharging ? 3.4 : 2.4) * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR * pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = theme === 'ink' ? palette.ink : palette.accent;
  ctx.lineWidth = 1.4 * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 0.88, 0, Math.PI * 2);
  ctx.stroke();

  // Small ink droplet crown indicator at top
  const dropY = -(targetR + 8 * s);
  ctx.fillStyle = mainCol;
  ctx.beginPath();
  ctx.moveTo(0, dropY - 8 * s);
  ctx.quadraticCurveTo(5.5 * s, dropY, 0, dropY + 4 * s);
  ctx.quadraticCurveTo(-5.5 * s, dropY, 0, dropY - 8 * s);
  ctx.fill();

  // Dip-start dashed cue ring (arrives at chargeStartMs) while still before chargeStart
  if (!isCharging && songTimeMs < chargeStartMs + 40) {
    const startProg = 1 - (chargeStartMs - songTimeMs) / Math.max(120, approachMs - chargeMs);
    const startR = targetR + (targetR * 2.1 - targetR) * clamp(1 - startProg, 0, 1);
    const sAlpha = applyBlindFade(clamp(0.28 + startProg * 0.6, 0, 0.85), clamp(startProg, 0, 1), renderCtx.blind);
    if (sAlpha > 0.01 && startR > targetR * 1.02) {
      ctx.save();
      ctx.globalAlpha *= sAlpha;
      ctx.strokeStyle = theme === 'ink' ? palette.gold : palette.secondary;
      ctx.lineWidth = 2.0 * s;
      ctx.setLineDash([6 * s, 5 * s]);
      ctx.beginPath();
      ctx.arc(0, 0, startR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  // Release approach ring (arrives at timeMs)
  const rAlpha = isCharging ? clamp(0.45 + progress * 0.55, 0, 1) : applyBlindFade(clamp(0.24 + progress * 0.72, 0, 1), progress, renderCtx.blind);
  if (rAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= rAlpha;
    ctx.strokeStyle = ready ? '#ffffff' : mainCol;
    ctx.lineWidth = lerp(1.6, 3.4, clamp(progress, 0, 1)) * s;
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Glyph breathes inward and thickens/darkens while charging
  const breath = isCharging
    ? 1.02 - 0.12 * clamp(fillRatio, 0, 1) + 0.03 * Math.sin(songTimeMs * 0.03)
    : 1;
  ctx.save();
  if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
  ctx.scale(breath, breath);
  const gCol = isCharging
    ? (theme === 'ink' ? '#080706' : '#ffffff')
    : (theme === 'ink' ? palette.inkMuted : palette.ink);
  renderGlyphStyled(
    ctx,
    layout,
    theme,
    gCol,
    isCharging || hot,
    rgbOffset * (isCharging ? 1.4 : 0.7),
    ready ? palette.goldGlow : undefined,
    ready ? 14 : 0,
  );
  ctx.restore();

  const chargeLabels = getNoteKeyLabels(state, renderCtx);
  const hint = resolveHintLabel(note.keyHint, layout.isAccent, chargeLabels, isCoopBoth(state, renderCtx));
  const dipHot = songTimeMs >= chargeStartMs - 140;
  drawKeyBadge(
    ctx,
    isCharging ? '松手落印' : hint,
    0,
    targetR + Math.max(16, 19 * s),
    isCharging || dipHot,
    ready,
    palette,
    metrics.unit,
    isCharging ? '蓄墨中 · 到点松手' : '顿笔 · 提前按住',
    isCharging ? palette.gold : mainCol,
  );
}

function renderGlissNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const seq: readonly ToneDirection[] =
    note.toneSeq && note.toneSeq.length > 0
      ? note.toneSeq
      : [note.tone ?? 4, (note.tone ?? 4) === 4 ? 2 : 4];
  const glissIdx = clamp(state.glissIndex ?? 0, 0, seq.length - 1);
  const activeTone = seq[glissIdx];
  const activeMeta = TONE_META[activeTone];
  const accentCol = theme === 'ink' ? '#127a7e' : palette.secondary;

  // Radiant theatrical jade-gold / cyan-gold halo
  const halo = ctx.createRadialGradient(0, 0, targetR * 0.15, 0, 0, targetR * 1.55);
  halo.addColorStop(0, theme === 'ink' ? 'rgba(255, 248, 228, 0.9)' : 'rgba(0, 240, 255, 0.22)');
  halo.addColorStop(0.6, theme === 'ink' ? 'rgba(18, 122, 126, 0.14)' : 'rgba(255, 225, 77, 0.12)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 1.55, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 2.6 * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accentCol;
  ctx.lineWidth = 1.4 * s;
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 1.1, 0, Math.PI * 2);
  ctx.stroke();

  if ((state.glissIndex ?? 0) === 0) {
    const rAlpha = applyBlindFade(clamp(0.32 + progress * 0.68, 0, 1), progress, renderCtx.blind);
    if (rAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha *= rAlpha;
      ctx.strokeStyle = progress > 0.9 ? '#ffffff' : palette.gold;
      ctx.lineWidth = lerp(1.8, 3.2, clamp(progress, 0, 1)) * s;
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Orbiting directional arrow for the active gliss step
  const bounce = (0.5 + 0.5 * Math.sin(songTimeMs * 0.018)) * 6 * s;
  drawToneArrow(ctx, activeMeta.angle, targetR + 18 * s + bounce, clamp(20 * s, 15, 26), theme, palette);

  // Glyph
  ctx.save();
  if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
  renderGlyphStyled(
    ctx,
    layout,
    theme,
    theme === 'ink' ? '#6d4306' : '#fff8cf',
    true,
    rgbOffset * 1.1,
    theme === 'glitch' ? palette.goldGlow : undefined,
    theme === 'glitch' ? 14 : 0,
  );
  ctx.restore();

  // Flowing curved ribbon displaying upcoming toneSeq arrows
  const placeAbove = note.y > 0.72 || activeTone === 4;
  const ribbonY = placeAbove ? -(targetR + 30 * s) : targetR + 30 * s;
  const stepGap = clamp(32 * s, 24, 42);
  const startX = -((seq.length - 1) * stepGap) * 0.5;
  const nodePts = seq.map((tone, i) => ({
    x: startX + i * stepGap,
    y: ribbonY + (tone === 2 ? -6 * s : tone === 4 ? 6 * s : 0),
    tone,
  }));

  if (nodePts.length >= 2) {
    ctx.save();
    const baseA = ctx.globalAlpha;
    ctx.lineCap = 'round';
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 4.2 * s;
    ctx.globalAlpha = baseA * 0.42;
    ctx.beginPath();
    ctx.moveTo(nodePts[0].x, nodePts[0].y);
    for (let i = 1; i < nodePts.length; i++) {
      const prev = nodePts[i - 1];
      const cur = nodePts[i];
      const mx = (prev.x + cur.x) * 0.5;
      const my = (prev.y + cur.y) * 0.5 + (i % 2 === 1 ? -7 : 7) * s;
      ctx.quadraticCurveTo(mx, my, cur.x, cur.y);
    }
    ctx.stroke();

    // Glowing gold core connecting completed -> active
    ctx.globalAlpha = baseA * 0.92;
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 2.0 * s;
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < nodePts.length; i++) {
    const np = nodePts[i];
    const done = i < (state.glissIndex ?? 0);
    const active = i === glissIdx;
    const nr = (active ? 12.5 : 9.5) * s * (active ? 1 + 0.08 * Math.sin(songTimeMs * 0.028) : 1);
    ctx.save();
    ctx.translate(np.x, np.y);
    ctx.fillStyle = done
      ? (theme === 'ink' ? '#2e9e68' : '#3dffb0')
      : active
        ? palette.gold
        : palette.keyBg;
    ctx.strokeStyle = active ? (theme === 'ink' ? palette.accent : '#ffffff') : accentCol;
    ctx.lineWidth = (active ? 2.2 : 1.3) * s;
    ctx.beginPath();
    ctx.arc(0, 0, nr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = makeFont(900, clamp((active ? 13 : 10.5) * s, 9, 16), FONT_SANS_CN);
    ctx.fillStyle = active || done ? (theme === 'ink' ? '#1b1408' : '#06050d') : palette.keyText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(TONE_META[np.tone].arrow, 0, 0.5);
    ctx.restore();
  }

  ctx.save();
  ctx.font = makeFont(700, clamp(10 * s, 9, 12.5), palette.uiFont);
  ctx.fillStyle = hot ? palette.gold : palette.inkMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('滑调', 0, placeAbove ? ribbonY - 19 * s : ribbonY + 19 * s);
  ctx.restore();
}

function renderPingZeNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  rgbOffset: number,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const polarity = note.polarity ?? (note.tone === 3 || note.tone === 4 ? 'ze' : 'ping');
  const style = PINGZE_STYLES[polarity];
  const col = theme === 'ink' ? style.inkColor : style.glitchColor;
  const acc = theme === 'ink' ? style.inkAccent : style.glitchAccent;
  const bg = theme === 'ink' ? style.inkBg : style.glitchBg;
  const half = targetR * 0.92;

  // Rounded-square seal-badge background (distinct from circular `tone`)
  drawRoundedRect(ctx, -half, -half, half * 2, half * 2, Math.max(8, half * 0.22));
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = (hot ? 3.0 : 2.2) * s;
  ctx.stroke();

  const inner = half - 5 * s;
  drawRoundedRect(ctx, -inner, -inner, inner * 2, inner * 2, Math.max(5, inner * 0.18));
  ctx.strokeStyle = acc;
  ctx.globalAlpha *= 0.65;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  ctx.globalAlpha /= 0.65;

  // Shrinking rounded-square approach frame
  const rAlpha = applyBlindFade(clamp(0.3 + progress * 0.7, 0, 1), progress, renderCtx.blind);
  if (rAlpha > 0.01) {
    const rh = ringR * 0.92;
    ctx.save();
    ctx.globalAlpha *= rAlpha;
    ctx.strokeStyle = progress > 0.9 ? '#ffffff' : col;
    ctx.lineWidth = lerp(1.6, 3.0, clamp(progress, 0, 1)) * s;
    drawRoundedRect(ctx, -rh, -rh, rh * 2, rh * 2, Math.max(8, rh * 0.22));
    ctx.stroke();
    ctx.restore();
  }

  // Twin subtle pulsing direction pips flanking the two valid directions
  const pulse = (0.5 + 0.5 * Math.sin(songTimeMs * 0.015)) * 4 * s;
  ctx.save();
  ctx.font = makeFont(900, clamp(15 * s, 12, 20), FONT_SANS_CN);
  ctx.fillStyle = col;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (polarity === 'ping') {
    ctx.fillText('→', half + 13 * s + pulse, 0);
    ctx.fillText('↑', 0, -(half + 13 * s + pulse));
  } else {
    ctx.fillText('←', -(half + 13 * s + pulse), 0);
    ctx.fillText('↓', 0, half + 13 * s + pulse);
  }
  ctx.restore();

  // Glyph
  ctx.save();
  if (renderCtx.kuangcao) ctx.transform(1, 0, KUANGCAO_SLANT_X, 1, 0, 0);
  renderGlyphStyled(
    ctx,
    layout,
    theme,
    theme === 'ink' ? palette.ink : '#ffffff',
    true,
    rgbOffset * 0.9,
  );
  ctx.restore();

  const pillY = polarity === 'ze' ? -(half + 19 * s) : half + 19 * s;
  drawKeyBadge(
    ctx,
    `${style.char} ${style.arrows}`,
    0,
    pillY,
    hot,
    polarity === 'ze',
    palette,
    metrics.unit,
    undefined,
    col,
  );
}

function renderCorruptNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  hot: boolean,
  theme: ThemeId,
  palette: ThemePalette,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const badText = note.corruptText && note.corruptText.trim() ? note.corruptText.trim() : '※';
  const tick = Math.floor(songTimeMs / 40);
  const seed = hashString(note.id) ^ Math.imul(tick + 11, 2654435761);
  const jx = (((seed & 0xff) / 255) - 0.5) * 6.5 * s;
  const jy = ((((seed >> 8) & 0xff) / 255) - 0.5) * 5 * s;
  const half = targetR * 0.96;

  // Crimson/magenta hazard backing
  ctx.fillStyle = theme === 'ink' ? 'rgba(217, 30, 54, 0.14)' : 'rgba(255, 24, 92, 0.22)';
  ctx.fillRect(-half, -half, half * 2, half * 2);

  // Fractured jagged box border
  ctx.strokeStyle = '#ff2454';
  ctx.lineWidth = (hot ? 3.0 : 2.2) * s;
  ctx.setLineDash([12 * s, 4 * s, 6 * s, 4 * s]);
  ctx.strokeRect(-half, -half, half * 2, half * 2);
  ctx.setLineDash([]);

  // Cyan offset glitch fracture ghost box
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.65)';
  ctx.lineWidth = 1.2 * s;
  ctx.strokeRect(-half + jx * 0.8, -half - jy * 0.5, half * 2, half * 2);

  // Shrinking jagged approach box
  const rAlpha = applyBlindFade(clamp(0.32 + progress * 0.68, 0, 1), progress, renderCtx.blind);
  if (rAlpha > 0.01) {
    const rh = ringR * 0.96;
    ctx.save();
    ctx.globalAlpha *= rAlpha;
    ctx.strokeStyle = progress > 0.88 ? '#ffffff' : '#ff247f';
    ctx.lineWidth = lerp(1.8, 3.2, clamp(progress, 0, 1)) * s;
    ctx.setLineDash([14 * s, 6 * s]);
    ctx.strokeRect(-rh, -rh, rh * 2, rh * 2);
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Faintly ghost true purified `note.text` steadily behind
  ctx.save();
  ctx.globalAlpha *= 0.28;
  renderGlyphStyled(ctx, layout, theme, theme === 'ink' ? palette.ink : palette.gold, false, 0);
  ctx.restore();

  // Jittering RGB glitch `corruptText`
  ctx.save();
  const baseA = ctx.globalAlpha;
  ctx.font = makeFont(900, layout.fontSize, theme === 'ink' ? FONT_SERIF_CN : FONT_SANS_CN);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const oy = layout.fontSize * 0.04;
  ctx.globalAlpha = baseA * 0.72;
  ctx.fillStyle = '#00f0ff';
  ctx.fillText(badText, jx - 3.6 * s, jy + oy - 1 * s);
  ctx.fillStyle = '#ff247f';
  ctx.fillText(badText, jx + 3.6 * s, jy + oy + 1 * s);
  ctx.globalAlpha = baseA;
  ctx.fillStyle = theme === 'ink' ? '#a80f28' : '#ffe3ec';
  ctx.fillText(badText, jx * 0.5, jy * 0.5 + oy);

  // Thin horizontal glitch tear strip across corrupt glyph
  const tearY = ((((seed >> 16) & 0xff) / 255) - 0.5) * half * 1.3;
  ctx.fillStyle = '#ff247f';
  ctx.globalAlpha = baseA * 0.55;
  ctx.fillRect(-half * 0.95, tearY, half * 1.9, 2.5 * s);
  ctx.restore();

  const corruptLabels = getNoteKeyLabels(state, renderCtx);
  const label = renderCtx.oneHand ? `${corruptLabels.left} / ${corruptLabels.accentShort}` : corruptLabels.accent;
  drawKeyBadge(ctx, label, 0, half + Math.max(17, 20 * s), hot, true, palette, metrics.unit, '斩 / 勘误', '#ff2454');
}

function renderRestNote(
  ctx: CanvasRenderingContext2D,
  layout: NoteLayout,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  ringR: number,
  theme: ThemeId,
  palette: ThemePalette,
  renderCtx: NoteRenderContext,
): void {
  const { targetR } = layout;
  const s = metrics.unit / 600;
  const hazardCol = theme === 'ink' ? 'rgba(92, 48, 48, 0.72)' : 'rgba(214, 96, 122, 0.68)';
  const muteCol = theme === 'ink' ? 'rgba(72, 66, 60, 0.45)' : 'rgba(176, 184, 210, 0.42)';

  ctx.save();
  ctx.globalAlpha *= 0.86;

  // Translucent soft ink-blot halo rim (hollow center so it never looks like a tap target)
  ctx.fillStyle = theme === 'ink' ? 'rgba(60, 52, 48, 0.08)' : 'rgba(214, 72, 108, 0.09)';
  ctx.beginPath();
  ctx.arc(0, 0, targetR * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // Rotating dashed hazard ring
  ctx.save();
  ctx.rotate(songTimeMs * 0.0008);
  ctx.strokeStyle = hazardCol;
  ctx.lineWidth = 2.0 * s;
  ctx.setLineDash([7 * s, 6 * s]);
  ctx.beginPath();
  ctx.arc(0, 0, targetR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Shrinking dashed approach ring
  const rAlpha = applyBlindFade(clamp(0.24 + progress * 0.58, 0, 0.78), progress, renderCtx.blind);
  if (rAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha *= rAlpha;
    ctx.strokeStyle = hazardCol;
    ctx.lineWidth = 1.6 * s;
    ctx.setLineDash([6 * s, 7 * s]);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Hollow ✕ hazard cross
  const cr = targetR * 0.48;
  const restBaseA = ctx.globalAlpha;
  ctx.strokeStyle = hazardCol;
  ctx.lineWidth = 2.6 * s;
  ctx.globalAlpha = restBaseA * 0.58;
  ctx.beginPath();
  ctx.moveTo(-cr, -cr); ctx.lineTo(cr, cr);
  ctx.moveTo(cr, -cr); ctx.lineTo(-cr, cr);
  ctx.stroke();

  // Faint glyph behind ✕
  ctx.globalAlpha = restBaseA * 0.46;
  renderGlyphStyled(ctx, layout, theme, muteCol, false, 0);
  ctx.restore();

  // Non-button dashed warning label ("留白 · 勿按")
  const by = targetR + Math.max(16, 19 * s);
  const bw = clamp(82 * s, 68, 98);
  const bh = clamp(20 * s, 17, 24);
  ctx.save();
  drawRoundedRect(ctx, -bw * 0.5, by - bh * 0.5, bw, bh, 4);
  ctx.fillStyle = theme === 'ink' ? 'rgba(242, 236, 226, 0.72)' : 'rgba(20, 12, 24, 0.72)';
  ctx.fill();
  ctx.strokeStyle = hazardCol;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.font = makeFont(700, clamp(10.5 * s, 9.5, 13), palette.uiFont);
  ctx.fillStyle = hazardCol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('✕ 留白 · 勿按', 0, by + 0.5);
  ctx.restore();
}

function renderChoiceNote(
  ctx: CanvasRenderingContext2D,
  state: NoteRuntimeState,
  anchorScreenX: number,
  metrics: StageMetrics,
  songTimeMs: number,
  progress: number,
  theme: ThemeId,
  palette: ThemePalette,
  renderCtx: NoteRenderContext,
): void {
  const { note } = state;
  const branches = note.branches ?? [];
  const leftBranch = branches.find((b) => b.side === 'L') ?? branches[0];
  const rightBranch = branches.find((b) => b.side === 'R' && b !== leftBranch) ?? branches[1];
  if (!leftBranch || !rightBranch) return;

  const s = metrics.unit / 600;
  const plaqueW = clamp(108 * s, 82, 136);
  const plaqueH = clamp(168 * s, 126, 212);
  const slide = lerp(24 * s, 0, easeOutCubic(clamp(progress / 0.35, 0, 1)));
  const maxLeft = Math.max(plaqueW * 0.6, anchorScreenX - (metrics.stageX + plaqueW * 0.52));
  const maxRight = Math.max(plaqueW * 0.6, (metrics.stageX + metrics.stageW - plaqueW * 0.52) - anchorScreenX);
  const baseSpread = clamp(metrics.unit * 0.21, 96, 168);
  const spreadL = Math.min(maxLeft, baseSpread + slide);
  const spreadR = Math.min(maxRight, baseSpread + slide);
  const hot = progress > 0.65;

  const drawPlaque = (branch: typeof leftBranch, offsetX: number, isLeft: boolean) => {
    const bTheme = branch.theme ?? theme;
    const isChosen = state.chosenBranchId === branch.id;
    const otherChosen = Boolean(state.chosenBranchId && !isChosen);
    const borderCol = isChosen
      ? palette.gold
      : branch.theme === 'glitch'
        ? THEMES.glitch.secondary
        : branch.theme === 'ink'
          ? THEMES.ink.accent
          : (isLeft ? (theme === 'ink' ? '#127a7e' : palette.secondary) : palette.accent);

    ctx.save();
    ctx.translate(offsetX, 0);
    if (otherChosen) ctx.globalAlpha *= 0.3;
    const scale = isChosen ? 1.08 : hot ? 1 + 0.025 * Math.sin(songTimeMs * 0.016 + (isLeft ? 0 : Math.PI)) : 1;
    ctx.scale(scale, scale);

    // Tablet body tinted by preview theme
    drawRoundedRect(ctx, -plaqueW * 0.5, -plaqueH * 0.5, plaqueW, plaqueH, 8);
    ctx.fillStyle = bTheme === 'ink' ? 'rgba(246, 239, 224, 0.94)' : 'rgba(10, 7, 26, 0.92)';
    ctx.fill();
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = (isChosen ? 3.4 : hot ? 2.8 : 2.0) * s;
    ctx.stroke();

    // Inner ornamental frame
    const plaqueBaseA = ctx.globalAlpha;
    const inset = 6 * s;
    drawRoundedRect(ctx, -plaqueW * 0.5 + inset, -plaqueH * 0.5 + inset, plaqueW - inset * 2, plaqueH - inset * 2, 5);
    ctx.strokeStyle = borderCol;
    ctx.globalAlpha = plaqueBaseA * 0.42;
    ctx.lineWidth = 1.1 * s;
    ctx.stroke();
    ctx.globalAlpha = plaqueBaseA;

    // Optional short label at top
    if (branch.label) {
      ctx.font = makeFont(700, clamp(12 * s, 10, 15), bTheme === 'ink' ? FONT_SERIF_CN : FONT_SANS_CN);
      ctx.fillStyle = borderCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(branch.label, 0, -plaqueH * 0.33);
    }

    // Big branch glyph
    const glyphSize = clamp(56 * s / Math.max(1, Math.pow(Array.from(branch.text).length, 0.45)), 28, 70);
    ctx.font = makeFont(THEMES[bTheme].glyphBoldWeight, glyphSize, THEMES[bTheme].glyphFont);
    ctx.fillStyle = bTheme === 'ink' ? THEMES.ink.ink : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(branch.text, 0, -2 * s);

    // Key prompt pill at bottom
    const choiceLabels = getNoteKeyLabels(state, renderCtx);
    const choiceBoth = isCoopBoth(state, renderCtx);
    const leftPrompt = choiceBoth
      ? `${renderCtx.coopP1Labels.left}/${renderCtx.coopP2Labels.left}`
      : choiceLabels.left;
    const rightPrompt = choiceBoth
      ? `${renderCtx.coopP1Labels.right}/${renderCtx.coopP2Labels.right}`
      : choiceLabels.right;
    const key = branch.side === 'L' ? leftPrompt : rightPrompt;
    const prompt = isLeft ? `${key} ←` : `→ ${key}`;
    drawKeyBadge(ctx, prompt, 0, plaqueH * 0.36, hot || isChosen, !isLeft, THEMES[bTheme], metrics.unit, undefined, borderCol);
    ctx.restore();
  };

  // 镜花 swaps touch regions. Keep each branch's keyboard binding on its plaque.
  drawPlaque(renderCtx.mirrorX ? rightBranch : leftBranch, -spreadL, true);
  drawPlaque(renderCtx.mirrorX ? leftBranch : rightBranch, spreadR, false);

  // Central convergence countdown ring
  const coreR = clamp(32 * s, 24, 42);
  const rem = clamp(1 - progress, 0, 1);
  ctx.save();
  ctx.fillStyle = theme === 'ink' ? 'rgba(246, 240, 228, 0.9)' : 'rgba(8, 6, 22, 0.9)';
  ctx.beginPath();
  ctx.arc(0, 0, coreR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = theme === 'ink' ? 'rgba(27, 25, 23, 0.25)' : 'rgba(0, 240, 255, 0.28)';
  ctx.lineWidth = 3.5 * s;
  ctx.stroke();

  // Countdown arc
  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 3.8 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, coreR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rem);
  ctx.stroke();

  // Shrinking outer convergence ring
  const coreBaseA = ctx.globalAlpha;
  const cRingR = coreR + rem * coreR * 2.2;
  ctx.globalAlpha = coreBaseA * clamp(0.28 + progress * 0.72, 0, 1);
  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 2.0 * s;
  ctx.beginPath();
  ctx.arc(0, 0, cRingR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = coreBaseA;
  ctx.font = makeFont(800, clamp(13 * s, 10.5, 16), palette.uiFont);
  ctx.fillStyle = theme === 'ink' ? palette.accent : palette.gold;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('择字', 0, 0.5);
  ctx.restore();
}
