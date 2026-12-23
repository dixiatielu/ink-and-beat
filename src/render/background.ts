import type { ThemeId } from '../chart';
import {
  FONT_MONO,
  FONT_SANS_CN,
  FONT_SERIF_CN,
  THEMES,
  clamp,
  createOffscreenCanvas,
  lerp,
  makeFont,
  mulberry32,
  type StageMetrics,
} from './themes';

export interface BackgroundRenderExtras {
  readonly overdriveActive?: boolean;
  readonly overdrivePulse?: number;
  readonly dryInk?: number;
  readonly kuangcao?: boolean;
}

interface AmbientGlyph {
  readonly text: string;
  readonly nx: number;
  readonly ny: number;
  readonly scale: number;
  readonly speedX: number;
  readonly speedY: number;
  readonly phase: number;
  readonly alpha: number;
  readonly isTelemetry: boolean;
}

interface AmbientMote {
  readonly nx: number;
  readonly ny: number;
  readonly radius: number;
  readonly speedX: number;
  readonly speedY: number;
  readonly phase: number;
  readonly alpha: number;
}

interface MountainLayer {
  readonly baseY: number;
  readonly amp: number;
  readonly driftSpeed: number;
  readonly topColor: string;
  readonly bottomColor: string;
  readonly samples: readonly number[];
}

const INK_WORDS = ['墨', '韵', '惊', '鸿', '笔', '锋', '行', '云', '律', '声', '影', '刃', '诗', '澜'];
const GLITCH_WORDS = ['裂', '霓', '虹', '斩', '律', '光', '电', '影', '0x4E', 'SYNC', 'BPM//', 'PV.02', 'Δ7F', '字'];

export class BackgroundRenderer {
  private paperCanvas: HTMLCanvasElement;
  private glitchBaseCanvas: HTMLCanvasElement;
  private scanlineCanvas: HTMLCanvasElement;
  private scanlinePattern: CanvasPattern | null = null;
  private scanlinePatternCtx: CanvasRenderingContext2D | null = null;
  private sealCanvas: HTMLCanvasElement;
  private cachedW = 0;
  private cachedH = 0;

  private readonly inkGlyphs: AmbientGlyph[];
  private readonly glitchGlyphs: AmbientGlyph[];
  private readonly motes: AmbientMote[];
  private readonly mountains: MountainLayer[];

  constructor() {
    this.paperCanvas = createOffscreenCanvas(64, 64);
    this.glitchBaseCanvas = createOffscreenCanvas(64, 64);
    this.scanlineCanvas = createOffscreenCanvas(8, 256);
    this.sealCanvas = createOffscreenCanvas(128, 128);

    this.buildScanlineTile();
    this.buildWatermarkSeal();

    const rng = mulberry32(0x1a2b3c4d);
    this.inkGlyphs = INK_WORDS.map((text, i) => ({
      text,
      nx: (i + 0.25 + rng() * 0.5) / INK_WORDS.length,
      ny: 0.14 + rng() * 0.68,
      scale: 0.085 + rng() * 0.14,
      speedX: (rng() - 0.5) * 0.0045 - 0.0022,
      speedY: (rng() - 0.5) * 0.0028,
      phase: rng() * Math.PI * 2,
      alpha: 0.032 + rng() * 0.04,
      isTelemetry: false,
    }));

    this.glitchGlyphs = GLITCH_WORDS.map((text, i) => {
      const isTelemetry = i >= 8 && i <= 12;
      return {
        text,
        nx: (i + 0.18 + rng() * 0.64) / GLITCH_WORDS.length,
        ny: 0.12 + rng() * 0.54,
        scale: isTelemetry ? 0.019 + rng() * 0.012 : 0.075 + rng() * 0.12,
        speedX: isTelemetry ? 0.006 + rng() * 0.007 : (rng() - 0.5) * 0.004,
        speedY: -0.003 - rng() * 0.004,
        phase: rng() * Math.PI * 2,
        alpha: isTelemetry ? 0.09 + rng() * 0.08 : 0.038 + rng() * 0.048,
        isTelemetry,
      };
    });

    this.motes = Array.from({ length: 34 }, () => ({
      nx: rng(),
      ny: rng(),
      radius: 1 + rng() * 2.2,
      speedX: (rng() - 0.5) * 0.007,
      speedY: -0.006 - rng() * 0.011,
      phase: rng() * Math.PI * 2,
      alpha: 0.12 + rng() * 0.26,
    }));

    this.mountains = [
      this.createMountainLayer(0.74, 0.135, 0.0022, 'rgba(66, 68, 72, 0.14)', 'rgba(130, 122, 110, 0.01)', 11),
      this.createMountainLayer(0.81, 0.105, 0.0046, 'rgba(42, 46, 52, 0.20)', 'rgba(92, 86, 78, 0.02)', 29),
      this.createMountainLayer(0.89, 0.075, 0.0078, 'rgba(28, 30, 34, 0.25)', 'rgba(54, 49, 43, 0.06)', 53),
    ];
  }

  private createMountainLayer(
    baseY: number,
    amp: number,
    driftSpeed: number,
    topColor: string,
    bottomColor: string,
    seed: number,
  ): MountainLayer {
    const count = 36;
    const rng = mulberry32(seed * 9973);
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const samples: number[] = [];
    for (let i = 0; i <= count; i++) {
      const t = (i / count) * Math.PI * 2;
      const ridge =
        Math.sin(t * 2 + p1) * 0.48 +
        Math.sin(t * 5 + p2) * 0.26 +
        Math.sin(t * 9 + p3) * 0.14 +
        Math.cos(t * 3 - p1) * 0.18;
      // Gently sharpen peaks like classic shan-shui brushstrokes
      const shaped = ridge > 0 ? Math.pow(ridge, 0.82) : ridge * 0.58;
      samples.push(shaped);
    }
    return { baseY, amp, driftSpeed, topColor, bottomColor, samples };
  }

  public resize(viewW: number, viewH: number): void {
    // Cap cached backdrop resolution so resize stays fast while keeping crisp texture
    const targetW = Math.max(64, Math.min(1440, Math.round(viewW)));
    const targetH = Math.max(64, Math.min(900, Math.round(viewH)));
    if (Math.abs(targetW - this.cachedW) < 4 && Math.abs(targetH - this.cachedH) < 4) {
      return;
    }
    this.cachedW = targetW;
    this.cachedH = targetH;
    this.buildPaperTexture(targetW, targetH);
    this.buildGlitchBase(targetW, targetH);
  }

  private buildPaperTexture(w: number, h: number): void {
    this.paperCanvas.width = w;
    this.paperCanvas.height = h;
    const ctx = this.paperCanvas.getContext('2d');
    if (!ctx) return;

    const palette = THEMES.ink;
    // Warm multi-stop rice paper base
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.06, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    grad.addColorStop(0, palette.bgTop);
    grad.addColorStop(0.58, palette.bgMid);
    grad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const rng = mulberry32(0x88552211);

    // Subtle aged tea-stain mottling clouds
    for (let i = 0; i < 42; i++) {
      const mx = rng() * w;
      const my = rng() * h;
      const mr = (0.06 + rng() * 0.2) * Math.max(w, h);
      const warm = rng() > 0.45;
      const mg = ctx.createRadialGradient(mx, my, 0, mx, my, mr);
      mg.addColorStop(0, warm ? 'rgba(186, 158, 118, 0.055)' : 'rgba(255, 251, 244, 0.06)');
      mg.addColorStop(1, 'rgba(186, 158, 118, 0)');
      ctx.fillStyle = mg;
      ctx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
    }

    // Fine faint horizontal bamboo-screen laid lines (帘纹)
    ctx.strokeStyle = 'rgba(140, 118, 88, 0.032)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 0; y < h; y += 6) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();

    // Organic curved mulberry paper fibers
    const fiberCount = Math.min(2600, Math.round((w * h) / 480));
    ctx.lineCap = 'round';
    for (let i = 0; i < fiberCount; i++) {
      const fx = rng() * w;
      const fy = rng() * h;
      const len = 5 + rng() * 20;
      const ang = rng() * Math.PI * 2;
      const bend = (rng() - 0.5) * len * 0.45;
      const ex = fx + Math.cos(ang) * len;
      const ey = fy + Math.sin(ang) * len;
      const cx = (fx + ex) * 0.5 - Math.sin(ang) * bend;
      const cy = (fy + ey) * 0.5 + Math.cos(ang) * bend;
      const light = rng() > 0.58;
      ctx.strokeStyle = light
        ? `rgba(255, 252, 245, ${(0.08 + rng() * 0.16).toFixed(3)})`
        : `rgba(128, 106, 78, ${(0.03 + rng() * 0.065).toFixed(3)})`;
      ctx.lineWidth = 0.5 + rng() * 0.85;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    }

    // Subtle mineral speckles
    const speckCount = Math.min(900, Math.round((w * h) / 1400));
    for (let i = 0; i < speckCount; i++) {
      const sx = rng() * w;
      const sy = rng() * h;
      const sr = 0.5 + rng() * 1.1;
      ctx.fillStyle = `rgba(92, 74, 52, ${(0.03 + rng() * 0.08).toFixed(3)})`;
      ctx.fillRect(sx, sy, sr, sr);
    }

    // Soft warm parchment vignette
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.56);
    vig.addColorStop(0, 'rgba(64, 48, 30, 0)');
    vig.addColorStop(1, palette.vignette);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  private buildGlitchBase(w: number, h: number): void {
    this.glitchBaseCanvas.width = w;
    this.glitchBaseCanvas.height = h;
    const ctx = this.glitchBaseCanvas.getContext('2d');
    if (!ctx) return;

    const palette = THEMES.glitch;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, palette.bgTop);
    grad.addColorStop(0.55, palette.bgMid);
    grad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle atmospheric neon pools
    const leftPool = ctx.createRadialGradient(w * 0.16, h * 0.24, 0, w * 0.16, h * 0.24, w * 0.45);
    leftPool.addColorStop(0, 'rgba(0, 240, 255, 0.09)');
    leftPool.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = leftPool;
    ctx.fillRect(0, 0, w, h);

    const rightPool = ctx.createRadialGradient(w * 0.84, h * 0.32, 0, w * 0.84, h * 0.32, w * 0.44);
    rightPool.addColorStop(0, 'rgba(255, 36, 127, 0.11)');
    rightPool.addColorStop(1, 'rgba(255, 36, 127, 0)');
    ctx.fillStyle = rightPool;
    ctx.fillRect(0, 0, w, h);

    const horizonGlow = ctx.createRadialGradient(w * 0.5, h * 0.66, 0, w * 0.5, h * 0.66, w * 0.52);
    horizonGlow.addColorStop(0, 'rgba(138, 79, 255, 0.20)');
    horizonGlow.addColorStop(0.55, 'rgba(255, 36, 127, 0.07)');
    horizonGlow.addColorStop(1, 'rgba(138, 79, 255, 0)');
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, 0, w, h);

    // Faint precision dot matrix in upper sky
    ctx.fillStyle = 'rgba(180, 225, 255, 0.06)';
    const step = 36;
    for (let y = 24; y < h * 0.62; y += step) {
      for (let x = 24; x < w; x += step) {
        ctx.fillRect(x, y, 1.2, 1.2);
      }
    }
  }

  private buildScanlineTile(): void {
    const ctx = this.scanlineCanvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = this.scanlineCanvas;
    ctx.clearRect(0, 0, width, height);
    for (let y = 0; y < height; y += 3) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.20)';
      ctx.fillRect(0, y, width, 1);
      ctx.fillStyle = 'rgba(0, 240, 255, 0.02)';
      ctx.fillRect(0, y + 1, width, 1);
    }
  }

  private buildWatermarkSeal(): void {
    const s = 128;
    this.sealCanvas.width = s;
    this.sealCanvas.height = s;
    const ctx = this.sealCanvas.getContext('2d');
    if (!ctx) return;
    const rng = mulberry32(0x55aa33cc);

    ctx.clearRect(0, 0, s, s);
    // Classic square vermilion carved seal (墨律)
    ctx.fillStyle = '#c82d26';
    this.roundRectPath(ctx, 10, 10, s - 20, s - 20, 7);
    ctx.fill();

    // Inner recessed crisp border
    ctx.strokeStyle = 'rgba(246, 240, 228, 0.85)';
    ctx.lineWidth = 3;
    this.roundRectPath(ctx, 18, 18, s - 36, s - 36, 4);
    ctx.stroke();

    // Vertical characters 墨 / 律 in relief
    ctx.fillStyle = '#f6f0e4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = makeFont(700, 38, FONT_SERIF_CN);
    ctx.fillText('墨', s * 0.5, s * 0.36);
    ctx.fillText('律', s * 0.5, s * 0.69);

    // Subtle hand-carved worn stone grain using destination-out
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 160; i++) {
      const gx = 10 + rng() * (s - 20);
      const gy = 10 + rng() * (s - 20);
      const gr = 0.6 + rng() * 2.1;
      ctx.fillStyle = `rgba(0,0,0,${(0.16 + rng() * 0.42).toFixed(2)})`;
      ctx.fillRect(gx, gy, gr, gr * (0.7 + rng() * 0.8));
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  public render(
    ctx: CanvasRenderingContext2D,
    theme: ThemeId,
    metrics: StageMetrics,
    timeMs: number,
    beatPhase: number,
    energy: number,
    idleFactor: number,
    extras?: BackgroundRenderExtras,
  ): void {
    const beatPulse = Math.pow(1 - clamp(beatPhase, 0, 1), 2.8);
    if (theme === 'ink') {
      this.renderInk(ctx, metrics, timeMs, beatPulse, energy, idleFactor, extras);
    } else {
      this.renderGlitch(ctx, metrics, timeMs, beatPulse, energy, idleFactor, extras);
    }
  }

  private renderInk(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    timeMs: number,
    beatPulse: number,
    energy: number,
    idleFactor: number,
    extras?: BackgroundRenderExtras,
  ): void {
    const { viewW, viewH, unit } = metrics;
    const speedScale = extras?.kuangcao ? 1.28 : 1;
    const tSec = timeMs * 0.001 * speedScale;
    const od = extras?.overdriveActive ? 1 : 0;
    const odPulse = clamp(extras?.overdrivePulse ?? 0, 0, 1);
    const dry = clamp(extras?.dryInk ?? 0, 0, 1);
    const boostEnergy = energy + od * 0.25 + odPulse * 0.4;

    // 1. Cached textured rice paper
    ctx.drawImage(this.paperCanvas, 0, 0, viewW, viewH);

    // 2. Soft beat-reactive warm luminous halo + Tianyi sky-cyan watercolor glow behind center stage
    const haloR = unit * (0.68 + beatPulse * 0.14 + boostEnergy * 0.12 + od * 0.14);
    const haloX = viewW * (0.5 - idleFactor * 0.02);
    const haloY = viewH * 0.44;
    const halo = ctx.createRadialGradient(haloX, haloY, 0, haloX, haloY, haloR);
    halo.addColorStop(0, `rgba(255, 252, 246, ${(0.36 + beatPulse * 0.18 + boostEnergy * 0.1).toFixed(3)})`);
    halo.addColorStop(
      0.52,
      od > 0
        ? `rgba(236, 184, 72, ${(0.16 + beatPulse * 0.1 + odPulse * 0.08).toFixed(3)})`
        : `rgba(76, 201, 255, ${((0.085 + beatPulse * 0.065) * (1 - dry * 0.65)).toFixed(3)})`,
    );
    halo.addColorStop(1, 'rgba(76, 201, 255, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, viewW, viewH);

    // Delicate anime crimson-sakura mist pool on upper-right for vibrant guochao warmth
    const pinkPool = ctx.createRadialGradient(viewW * 0.84, viewH * 0.2, 0, viewW * 0.84, viewH * 0.2, unit * 0.56);
    pinkPool.addColorStop(0, `rgba(230, 57, 70, ${((0.055 + beatPulse * 0.03) * (1 - dry * 0.5)).toFixed(3)})`);
    pinkPool.addColorStop(1, 'rgba(230, 57, 70, 0)');
    ctx.fillStyle = pinkPool;
    ctx.fillRect(0, 0, viewW, viewH);

    // 3. Subtle poetic ensō (ink-brush circle) breathing behind the stage
    const ensoR = unit * (0.37 + beatPulse * 0.018 + idleFactor * 0.05 + od * 0.03);
    ctx.save();
    ctx.translate(haloX, haloY);
    ctx.rotate(tSec * (od > 0 ? 0.085 : 0.035) - 0.5);
    const ensoAlpha = lerp(0.055, 0.12, idleFactor) + beatPulse * 0.025 + boostEnergy * 0.025;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const offset = (i - 1) * 3.2;
      ctx.arc(offset * 0.4, -offset * 0.3, ensoR + offset, 0.28 + i * 0.08, Math.PI * 1.92 - i * 0.05);
      ctx.strokeStyle =
        od > 0 && i === 2
          ? `rgba(184, 124, 24, ${(ensoAlpha * 1.15).toFixed(3)})`
          : `rgba(34, 30, 26, ${(ensoAlpha * (i === 1 ? 1 : 0.45) * (1 - dry * 0.28)).toFixed(3)})`;
      ctx.lineWidth = (i === 1 ? 11 : 4) * (unit / 620);
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();

    // 4. Drifting ambient poetic hanzi watermarks
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const g of this.inkGlyphs) {
      const wx = ((g.nx + tSec * g.speedX) % 1.24 + 1.24) % 1.24 - 0.12;
      const wy = g.ny + Math.sin(tSec * 0.42 + g.phase) * 0.022;
      const a = g.alpha * lerp(0.75, 1.55, idleFactor) + beatPulse * 0.012;
      ctx.font = makeFont(600, g.scale * unit, FONT_SERIF_CN);
      ctx.fillStyle = `rgba(42, 36, 30, ${a.toFixed(3)})`;
      ctx.fillText(g.text, wx * viewW, wy * viewH);
    }
    ctx.restore();

    // 5. Layered drifting sumi-e ink-wash mountain silhouettes & mist
    for (let li = 0; li < this.mountains.length; li++) {
      const layer = this.mountains[li];
      const baseY = viewH * layer.baseY;
      const amp = viewH * layer.amp;
      const n = layer.samples.length - 1;
      const drift = (((tSec * layer.driftSpeed) % 1) + 1) % 1;

      ctx.beginPath();
      ctx.moveTo(0, viewH);
      const steps = 40;
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const pos = ((u + drift) % 1) * n;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const h0 = layer.samples[idx];
        const h1 = layer.samples[(idx + 1) % n];
        const val = lerp(h0, h1, frac);
        ctx.lineTo(u * viewW, baseY - val * amp);
      }
      ctx.lineTo(viewW, viewH);
      ctx.closePath();

      const mg = ctx.createLinearGradient(0, baseY - amp, 0, viewH);
      mg.addColorStop(0, layer.topColor);
      mg.addColorStop(1, layer.bottomColor);
      ctx.fillStyle = mg;
      ctx.fill();

      // Soft pale mist ribbon hugging between mountain layers
      const mistY = baseY + amp * 0.18 + Math.sin(tSec * 0.35 + li * 1.7) * 6;
      const mist = ctx.createLinearGradient(0, mistY - 28, 0, mistY + 40);
      mist.addColorStop(0, 'rgba(244, 237, 224, 0)');
      mist.addColorStop(0.5, `rgba(244, 237, 224, ${(0.22 - li * 0.04).toFixed(3)})`);
      mist.addColorStop(1, 'rgba(244, 237, 224, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, mistY - 28, viewW, 68);
    }

    // 6. Subtle beat-reactive ink water ripples along lower edge
    const rippleCount = 5;
    ctx.save();
    for (let i = 0; i < rippleCount; i++) {
      const rx = viewW * (0.18 + i * 0.16);
      const ry = viewH - 30 + (i % 2 === 0 ? 4 : -2);
      const phase = (((tSec * 0.65 + i * 0.23) % 1) + 1) % 1;
      const radX = (28 + phase * 86) * (1 + beatPulse * 0.22 + energy * 0.18);
      const radY = radX * 0.14;
      const alpha = (1 - phase) * (0.1 + beatPulse * 0.12 + energy * 0.1);
      ctx.strokeStyle = i === 2
        ? `rgba(200, 45, 38, ${(alpha * 0.85).toFixed(3)})`
        : `rgba(38, 34, 30, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2 * (1 - phase * 0.5);
      ctx.beginPath();
      ctx.ellipse(rx, ry, radX, radY, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 7. Delicate vertical manuscript border lines (乌丝栏) at left & right edges
    const outerX = Math.max(18, viewW * 0.022);
    const innerX = outerX + 10;
    const ruleTop = viewH * 0.11;
    const ruleBot = viewH * 0.89;
    ctx.save();
    ctx.strokeStyle = 'rgba(42, 35, 28, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Left
    ctx.moveTo(outerX + 0.5, ruleTop);
    ctx.lineTo(outerX + 0.5, ruleBot);
    ctx.moveTo(innerX + 0.5, ruleTop + 14);
    ctx.lineTo(innerX + 0.5, ruleBot - 14);
    ctx.moveTo(outerX - 2, ruleTop);
    ctx.lineTo(innerX + 3, ruleTop);
    ctx.moveTo(outerX - 2, ruleBot);
    ctx.lineTo(innerX + 3, ruleBot);
    // Right
    const rOuter = viewW - outerX - 0.5;
    const rInner = viewW - innerX - 0.5;
    ctx.moveTo(rOuter, ruleTop);
    ctx.lineTo(rOuter, ruleBot);
    ctx.moveTo(rInner, ruleTop + 14);
    ctx.lineTo(rInner, ruleBot - 14);
    ctx.moveTo(rInner - 3, ruleTop);
    ctx.lineTo(rOuter + 2, ruleTop);
    ctx.moveTo(rInner - 3, ruleBot);
    ctx.lineTo(rOuter + 2, ruleBot);
    ctx.stroke();

    // Tiny vermilion fish-tail accents (鱼尾) at midpoints of 乌丝栏
    const midY = viewH * 0.5;
    ctx.fillStyle = `rgba(200, 45, 38, ${(0.34 + beatPulse * 0.2).toFixed(3)})`;
    this.drawDiamond(ctx, (outerX + innerX) * 0.5, midY, 3.2, 6);
    this.drawDiamond(ctx, (rOuter + rInner) * 0.5, midY, 3.2, 6);
    ctx.restore();

    // 8. Subtle vermilion corner watermark seal (墨律) tucked cleanly in right margin
    const sealSize = clamp(unit * 0.088, 38, 62);
    const sealX = viewW - innerX - sealSize - 10;
    const sealY = viewH * 0.78 - sealSize * 0.5;
    ctx.save();
    ctx.globalAlpha = lerp(0.24, 0.34, idleFactor) + beatPulse * 0.04;
    ctx.drawImage(this.sealCanvas, sealX, sealY, sealSize, sealSize);
    ctx.restore();

    // 9. Drifting anime starlight, musical notes (♪ ♫), & crimson-cyan petals
    this.renderMotes(ctx, metrics, tSec, false, idleFactor, boostEnergy, od > 0);
    this.renderAnimePvSparkles(ctx, metrics, tSec, false, idleFactor, beatPulse, boostEnergy, od > 0);

    // 10. Subtle parched-paper desaturation wash when dry-ink (枯墨) rises
    if (dry > 0.02) {
      ctx.fillStyle = `rgba(212, 206, 197, ${(dry * 0.34).toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  private renderGlitch(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    timeMs: number,
    beatPulse: number,
    energy: number,
    idleFactor: number,
    extras?: BackgroundRenderExtras,
  ): void {
    const { viewW, viewH, unit } = metrics;
    const speedScale = (extras?.kuangcao ? 1.28 : 1) * (extras?.overdriveActive ? 1.22 : 1);
    const tSec = timeMs * 0.001 * speedScale;
    const od = extras?.overdriveActive ? 1 : 0;
    const dry = clamp(extras?.dryInk ?? 0, 0, 1);
    const boostEnergy = energy + od * 0.32 + clamp(extras?.overdrivePulse ?? 0, 0, 1) * 0.4;

    // 1. Cached deep obsidian-indigo backdrop
    ctx.drawImage(this.glitchBaseCanvas, 0, 0, viewW, viewH);

    // 2. Sleek diagonal cyber accent rays
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const sweep = ((((tSec * (0.04 + i * 0.012) + i * 0.27) % 1.4) + 1.4) % 1.4) - 0.2;
      const rx = sweep * viewW;
      const rayW = viewW * (0.045 + (i % 2) * 0.03);
      const isCyan = i % 2 === 0;
      const rg = ctx.createLinearGradient(rx, 0, rx + rayW, viewH * 0.72);
      const peakA = 0.045 + beatPulse * 0.04 + energy * 0.03;
      rg.addColorStop(0, isCyan ? `rgba(0, 240, 255, ${peakA.toFixed(3)})` : `rgba(255, 36, 127, ${peakA.toFixed(3)})`);
      rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + rayW, 0);
      ctx.lineTo(rx - viewW * 0.18 + rayW, viewH * 0.72);
      ctx.lineTo(rx - viewW * 0.18, viewH * 0.72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 3. Rotating minimalist geometric cyber reticle behind center stage
    const coreX = viewW * (0.5 - idleFactor * 0.07);
    const coreY = viewH * 0.44;
    const coreR = unit * (0.36 + beatPulse * 0.025 + energy * 0.02 + idleFactor * 0.05);
    ctx.save();
    ctx.translate(coreX, coreY);
    const ringAlpha = lerp(0.11, 0.2, idleFactor) + beatPulse * 0.1 + energy * 0.08;
    ctx.rotate(tSec * 0.12);
    ctx.strokeStyle = `rgba(0, 240, 255, ${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([28, 16, 6, 16]);
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(-tSec * 0.21);
    ctx.strokeStyle = `rgba(255, 36, 127, ${(ringAlpha * 0.78).toFixed(3)})`;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([12, 22]);
    ctx.beginPath();
    ctx.arc(0, 0, coreR * 0.86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 4. Drifting ambient hanzi & hex telemetry glyphs
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < this.glitchGlyphs.length; i++) {
      const g = this.glitchGlyphs[i];
      const wx = ((g.nx + tSec * g.speedX) % 1.2 + 1.2) % 1.2 - 0.1;
      const wy = g.isTelemetry
        ? g.ny
        : ((g.ny + tSec * g.speedY) % 0.72 + 0.72) % 0.72;
      const flicker = 0.78 + 0.22 * Math.sin(tSec * (2.6 + (i % 5)) + g.phase);
      const a = (g.alpha * lerp(0.8, 1.5, idleFactor) + beatPulse * 0.02) * flicker;
      ctx.font = g.isTelemetry
        ? makeFont(600, g.scale * unit, FONT_MONO)
        : makeFont(900, g.scale * unit, FONT_SANS_CN);
      ctx.fillStyle = i % 3 === 0
        ? `rgba(255, 36, 127, ${a.toFixed(3)})`
        : `rgba(0, 240, 255, ${a.toFixed(3)})`;
      ctx.fillText(g.text, wx * viewW, wy * viewH);
    }
    ctx.restore();

    // 5. Animated perspective cyber grid near bottom
    const horizonY = viewH * 0.65;
    const gridH = viewH - horizonY;
    ctx.save();
    // Horizon glowing seam
    const hLine = ctx.createLinearGradient(0, horizonY, viewW, horizonY);
    hLine.addColorStop(0, 'rgba(0, 240, 255, 0)');
    hLine.addColorStop(0.25, `rgba(0, 240, 255, ${(0.28 + beatPulse * 0.25).toFixed(3)})`);
    hLine.addColorStop(0.5, `rgba(255, 36, 127, ${(0.36 + beatPulse * 0.28).toFixed(3)})`);
    hLine.addColorStop(0.75, `rgba(0, 240, 255, ${(0.28 + beatPulse * 0.25).toFixed(3)})`);
    hLine.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.strokeStyle = hLine;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(viewW, horizonY);
    ctx.stroke();

    // Vertical converging lines
    const vpX = viewW * 0.5;
    const cols = 16;
    const spread = viewW * 1.45;
    ctx.strokeStyle = `rgba(0, 240, 255, ${(0.12 + beatPulse * 0.08 + energy * 0.06).toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = -cols; c <= cols; c++) {
      const frac = c / cols;
      ctx.moveTo(vpX + frac * viewW * 0.28, horizonY);
      ctx.lineTo(vpX + frac * spread, viewH);
    }
    ctx.stroke();

    // Horizontal scrolling perspective lines
    const rows = 11;
    const scroll = (((tSec * 1.05) % 1) + 1) % 1;
    for (let r = 0; r < rows; r++) {
      const p = (r + scroll) / rows;
      const depth = p * p;
      const y = horizonY + depth * gridH;
      const alpha = depth * (0.28 + beatPulse * 0.16 + energy * 0.1);
      ctx.strokeStyle = r % 3 === 0
        ? `rgba(255, 36, 127, ${(alpha * 0.78).toFixed(3)})`
        : `rgba(0, 240, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(viewW, y);
      ctx.stroke();
    }

    // Horizon fog mask so grid emerges gracefully
    const fog = ctx.createLinearGradient(0, horizonY, 0, horizonY + gridH * 0.34);
    fog.addColorStop(0, 'rgba(13, 9, 32, 0.88)');
    fog.addColorStop(1, 'rgba(13, 9, 32, 0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, horizonY, viewW, gridH * 0.34);
    ctx.restore();

    // 6. Sleek thin frequency-style neon visualizer bars along bottom edge (symmetric)
    const halfBars = 24;
    const barZoneW = Math.min(viewW * 0.72, 920);
    const barStep = barZoneW / (halfBars * 2);
    const barW = Math.max(2, barStep * 0.48);
    const baseY = viewH - 12;
    ctx.save();
    for (let i = 0; i < halfBars; i++) {
      const norm = i / halfBars;
      const wave =
        0.35 +
        0.3 * Math.sin(tSec * 6.4 - i * 0.45) +
        0.2 * Math.cos(tSec * 11.2 + i * 0.72);
      const env = (1 - norm * 0.62) * (0.28 + beatPulse * 0.62 + energy * 0.45);
      const h = clamp(wave * env * unit * 0.095, 2, unit * 0.1);
      const alpha = (0.18 + (1 - norm) * 0.22 + beatPulse * 0.12) * lerp(1, 0.65, idleFactor);
      ctx.fillStyle = i % 3 === 0
        ? `rgba(255, 36, 127, ${alpha.toFixed(3)})`
        : `rgba(0, 240, 255, ${alpha.toFixed(3)})`;
      const lx = viewW * 0.5 - (i + 0.5) * barStep - barW * 0.5;
      const rx = viewW * 0.5 + (i + 0.5) * barStep - barW * 0.5;
      ctx.fillRect(lx, baseY - h, barW, h);
      ctx.fillRect(rx, baseY - h, barW, h);
    }
    ctx.restore();

    // 7. Side vertical technical frame ticks
    const tickX = Math.max(16, viewW * 0.02);
    ctx.save();
    ctx.strokeStyle = `rgba(0, 240, 255, ${(0.22 + beatPulse * 0.14).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tickX, viewH * 0.22);
    ctx.lineTo(tickX, viewH * 0.78);
    ctx.moveTo(viewW - tickX, viewH * 0.22);
    ctx.lineTo(viewW - tickX, viewH * 0.78);
    ctx.stroke();
    ctx.restore();

    // 8. Rising neon micro-motes, anime PV musical sparkles & concert penlight wave
    this.renderMotes(ctx, metrics, tSec, true, idleFactor, boostEnergy, od > 0);
    this.renderAnimePvSparkles(ctx, metrics, tSec, true, idleFactor, beatPulse, boostEnergy, od > 0);
    if (idleFactor < 0.45) {
      this.renderConcertGlowsticks(ctx, metrics, tSec, beatPulse, boostEnergy, od > 0, 1 - idleFactor / 0.45);
    }

    // 9. Reactive beat-pulse neon rim vignette
    const rimA = (0.08 + beatPulse * 0.16 + boostEnergy * 0.12) * (1 - dry * 0.4);
    const leftRim = ctx.createLinearGradient(0, 0, viewW * 0.18, 0);
    leftRim.addColorStop(0, `rgba(0, 240, 255, ${rimA.toFixed(3)})`);
    leftRim.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = leftRim;
    ctx.fillRect(0, 0, viewW * 0.18, viewH);

    const rightRim = ctx.createLinearGradient(viewW, 0, viewW * 0.82, 0);
    rightRim.addColorStop(0, `rgba(255, 36, 127, ${rimA.toFixed(3)})`);
    rightRim.addColorStop(1, 'rgba(255, 36, 127, 0)');
    ctx.fillStyle = rightRim;
    ctx.fillRect(viewW * 0.82, 0, viewW * 0.18, viewH);

    const darkVig = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.5,
      Math.min(viewW, viewH) * 0.38,
      viewW * 0.5,
      viewH * 0.5,
      Math.hypot(viewW, viewH) * 0.58,
    );
    darkVig.addColorStop(0, 'rgba(3, 2, 10, 0)');
    darkVig.addColorStop(1, THEMES.glitch.vignette);
    ctx.fillStyle = darkVig;
    ctx.fillRect(0, 0, viewW, viewH);

    // 10. Cached CRT scanlines overlay
    if (this.scanlinePatternCtx !== ctx || !this.scanlinePattern) {
      this.scanlinePattern = ctx.createPattern(this.scanlineCanvas, 'repeat');
      this.scanlinePatternCtx = ctx;
    }
    if (this.scanlinePattern) {
      ctx.fillStyle = this.scanlinePattern;
      ctx.fillRect(0, 0, viewW, viewH);
    }

    if (dry > 0.02) {
      ctx.fillStyle = `rgba(22, 24, 34, ${(dry * 0.28).toFixed(3)})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  private renderMotes(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    tSec: number,
    isGlitch: boolean,
    idleFactor: number,
    energy: number,
    overdrive = false,
  ): void {
    const { viewW, viewH } = metrics;
    const boost = lerp(0.85, 1.35, idleFactor) + energy * 0.35 + (overdrive ? 0.35 : 0);
    ctx.save();
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const mx = ((m.nx + tSec * m.speedX + Math.sin(tSec * 0.9 + m.phase) * 0.01) % 1 + 1) % 1;
      const my = ((m.ny + tSec * m.speedY) % 1 + 1) % 1;
      const twinkle = 0.5 + 0.5 * Math.sin(tSec * 2.1 + m.phase);
      const a = clamp(m.alpha * twinkle * boost, 0, 0.65);
      if (isGlitch) {
        ctx.fillStyle = i % 3 === 0
          ? `rgba(255, 36, 127, ${a.toFixed(3)})`
          : i % 5 === 0
            ? `rgba(255, 225, 77, ${a.toFixed(3)})`
            : `rgba(0, 240, 255, ${a.toFixed(3)})`;
        const s = m.radius * 1.35;
        ctx.fillRect(mx * viewW, my * viewH, s, s);
      } else {
        ctx.fillStyle = overdrive && i % 2 === 0
          ? `rgba(204, 146, 28, ${(a * 1.05).toFixed(3)})`
          : i % 7 === 0
            ? `rgba(184, 124, 24, ${(a * 0.9).toFixed(3)})`
            : `rgba(46, 39, 32, ${(a * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx * viewW, my * viewH, m.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderAnimePvSparkles(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    tSec: number,
    isGlitch: boolean,
    idleFactor: number,
    beatPulse: number,
    energy: number,
    overdrive: boolean,
  ): void {
    const { viewW, viewH, unit } = metrics;
    const count = 14;
    const symbols = ['✦', '♪', '♫', '✦', '✧', '♪', '✦'];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < count; i++) {
      const m = this.motes[(i * 2 + 3) % this.motes.length]!;
      const xFrac = ((m.nx + tSec * (m.speedX * 1.15 - 0.0025) + Math.sin(tSec * 0.7 + m.phase) * 0.018) % 1 + 1) % 1;
      const yFrac = ((m.ny + tSec * (isGlitch ? m.speedY * 1.45 : -m.speedY * 0.72)) % 1 + 1) % 1;
      const x = xFrac * viewW;
      const y = yFrac * viewH;
      const twinkle = 0.45 + 0.55 * Math.sin(tSec * 2.8 + m.phase * 1.7);
      const baseA = lerp(0.14, 0.28, idleFactor) + beatPulse * 0.09 + energy * 0.06 + (overdrive ? 0.12 : 0);
      const alpha = clamp(baseA * twinkle, 0.04, isGlitch ? 0.52 : 0.36);

      if (!isGlitch && i % 3 === 0) {
        // Delicate drifting crimson-sakura / cyan watercolor petal
        const rx = clamp(unit * 0.0085, 4, 7.5);
        const ry = rx * 0.52;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tSec * (0.9 + (i % 3) * 0.3) + m.phase);
        ctx.fillStyle =
          i % 6 === 0
            ? `rgba(76, 201, 255, ${(alpha * 0.85).toFixed(3)})`
            : `rgba(226, 54, 60, ${(alpha * 0.82).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      const sym = symbols[i % symbols.length]!;
      const size = clamp((sym === '✦' || sym === '✧' ? 13 : 16) * (unit / 680) * (0.85 + (i % 3) * 0.2), 10, 21);
      ctx.font = makeFont(700, size, FONT_SANS_CN);
      if (isGlitch) {
        ctx.fillStyle =
          i % 4 === 0
            ? `rgba(157, 107, 255, ${alpha.toFixed(3)})`
            : i % 4 === 1
              ? `rgba(61, 242, 255, ${alpha.toFixed(3)})`
              : i % 4 === 2
                ? `rgba(255, 62, 138, ${alpha.toFixed(3)})`
                : `rgba(255, 225, 92, ${alpha.toFixed(3)})`;
      } else {
        ctx.fillStyle =
          overdrive || i % 4 === 0
            ? `rgba(212, 146, 30, ${alpha.toFixed(3)})`
            : i % 2 === 0
              ? `rgba(46, 167, 224, ${alpha.toFixed(3)})`
              : `rgba(226, 54, 60, ${(alpha * 0.85).toFixed(3)})`;
      }
      ctx.fillText(sym, x, y);
    }
    ctx.restore();
  }

  private renderConcertGlowsticks(
    ctx: CanvasRenderingContext2D,
    metrics: StageMetrics,
    tSec: number,
    beatPulse: number,
    energy: number,
    overdrive: boolean,
    visibility: number,
  ): void {
    const { viewW, viewH, unit } = metrics;
    const count = 22;
    const baseY = viewH + 4;
    const stickLen = clamp(unit * (0.056 + beatPulse * 0.014 + (overdrive ? 0.018 : 0)), 22, 46);
    const baseA = (0.14 + beatPulse * 0.14 + energy * 0.08 + (overdrive ? 0.14 : 0)) * visibility;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const frac = (i + 0.5) / count;
      const x = frac * viewW;
      // Leave center area slightly softer so key dock remains ultra crisp
      const centerDist = Math.abs(frac - 0.5) * 2;
      const edgeWeight = lerp(0.45, 1.0, clamp(centerDist * 1.15, 0, 1));
      const sway = Math.sin(tSec * 4.4 + i * 0.55) * (0.28 + beatPulse * 0.12);
      const len = stickLen * (0.78 + (i % 3) * 0.13) * edgeWeight;
      const tipX = x + Math.sin(sway) * len;
      const tipY = baseY - Math.cos(sway) * len;

      const color =
        i % 3 === 0
          ? `rgba(61, 242, 255, ${(baseA * edgeWeight).toFixed(3)})`
          : i % 3 === 1
            ? `rgba(255, 62, 138, ${(baseA * edgeWeight).toFixed(3)})`
            : `rgba(157, 107, 255, ${(baseA * edgeWeight).toFixed(3)})`;

      ctx.strokeStyle = color;
      ctx.lineWidth = overdrive ? 4.2 : 3.2;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Tiny luminous glow tip
      ctx.fillStyle = overdrive
        ? `rgba(255, 225, 92, ${(baseA * edgeWeight * 1.15).toFixed(3)})`
        : color;
      ctx.beginPath();
      ctx.arc(tipX, tipY, overdrive ? 3.2 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDiamond(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.fill();
  }

  public dispose(): void {
    this.paperCanvas.width = 1;
    this.paperCanvas.height = 1;
    this.glitchBaseCanvas.width = 1;
    this.glitchBaseCanvas.height = 1;
    this.scanlineCanvas.width = 1;
    this.scanlineCanvas.height = 1;
    this.scanlinePattern = null;
    this.scanlinePatternCtx = null;
    this.sealCanvas.width = 1;
    this.sealCanvas.height = 1;
  }
}
