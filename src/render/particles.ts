import type { ThemeId, ToneDirection } from '../chart';
import { THEMES, TONE_META, clamp, easeOutCubic } from './themes';

export const MAX_PARTICLES = 900;

type ParticleKind =
  | 'inkDrop'
  | 'inkStreak'
  | 'digitalRain'
  | 'shard'
  | 'spark'
  | 'ring'
  | 'mote'
  | 'petal'
  | 'ember'
  | 'windStreak';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  layer: 0 | 1; // 0 = behind active notes, 1 = front
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  endSize: number;
  length: number;
  angle: number;
  vr: number;
  age: number;
  life: number;
  alpha: number;
  color: string;
  lineWidth: number;
  flatY: number;
  floorY: number;
  hasSplash: boolean;
  aspect: number;
  wobblePhase: number;
  wobbleAmp: number;
}

function createEmptyParticle(): Particle {
  return {
    active: false,
    kind: 'mote',
    layer: 1,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    gravity: 0,
    drag: 0,
    size: 4,
    endSize: 0,
    length: 0,
    angle: 0,
    vr: 0,
    age: 0,
    life: 0.5,
    alpha: 1,
    color: '#ffffff',
    lineWidth: 1,
    flatY: 1,
    floorY: 99999,
    hasSplash: false,
    aspect: 1,
    wobblePhase: 0,
    wobbleAmp: 0,
  };
}

export class ParticleSystem {
  private readonly pool: Particle[];
  private activeCount = 0;
  private densityScale = 1;
  private kuangcao = false;
  private windForceX = 0;

  constructor() {
    this.pool = Array.from({ length: MAX_PARTICLES }, createEmptyParticle);
  }

  public get count(): number {
    return this.activeCount;
  }

  public setOverdrive(active: boolean): void {
    this.densityScale = active ? 1.38 : 1;
  }

  public setKuangcao(active: boolean): void {
    this.kuangcao = active;
  }

  public applyWindImpulse(vx: number): void {
    this.windForceX = clamp(this.windForceX + vx * 0.55, -1400, 1400);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active || p.kind === 'ring') continue;
      p.vx += vx * (p.kind === 'petal' || p.kind === 'mote' || p.kind === 'ember' ? 0.68 : 0.42);
    }
  }

  public clear(): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.pool[i].active = false;
    }
    this.activeCount = 0;
    this.windForceX = 0;
  }

  private resetParticle(p: Particle): Particle {
    p.active = true;
    p.kind = 'mote';
    p.layer = 1;
    p.x = 0;
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.gravity = 0;
    p.drag = 0;
    p.size = 0;
    p.endSize = 0;
    p.length = 0;
    p.angle = 0;
    p.vr = 0;
    p.age = 0;
    p.life = 0.5;
    p.alpha = 1;
    p.color = '#ffffff';
    p.lineWidth = 1.5;
    p.flatY = 1;
    p.floorY = 99999;
    p.hasSplash = false;
    p.aspect = 1;
    p.wobblePhase = 0;
    p.wobbleAmp = 0;
    return p;
  }

  private alloc(): Particle {
    let oldestIdx = 0;
    let oldestRatio = -1;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active) {
        this.activeCount++;
        return this.resetParticle(p);
      }
      const ratio = p.age / Math.max(0.001, p.life);
      if (ratio > oldestRatio) {
        oldestRatio = ratio;
        oldestIdx = i;
      }
    }
    return this.resetParticle(this.pool[oldestIdx]);
  }

  private spawnRing(
    x: number,
    y: number,
    startR: number,
    endR: number,
    life: number,
    color: string,
    lineWidth: number,
    alpha: number,
    flatY = 1,
    layer: 0 | 1 = 0,
  ): void {
    const p = this.alloc();
    p.kind = 'ring';
    p.layer = layer;
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
    p.size = startR;
    p.endSize = endR;
    p.life = life;
    p.color = color;
    p.lineWidth = lineWidth;
    p.alpha = alpha;
    p.flatY = flatY;
  }

  public spawnBurst(
    x: number,
    y: number,
    theme: ThemeId,
    intensity = 1,
    unit = 600,
    colorOverride?: string,
  ): void {
    const scale = clamp(intensity, 0.5, 1.8) * Math.min(1.2, this.densityScale);
    const s = unit / 600;
    const palette = THEMES[theme];

    if (theme === 'ink') {
      const count = Math.round(clamp(28 * scale, 24, 42));
      for (let i = 0; i < count; i++) {
        const p = this.alloc();
        const ang = Math.random() * Math.PI * 2;
        const spd = (95 + Math.random() * 340) * scale * s;
        p.kind = 'inkDrop';
        p.layer = 1;
        p.x = x + Math.cos(ang) * (4 + Math.random() * 14) * s;
        p.y = y + Math.sin(ang) * (4 + Math.random() * 14) * s;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd - (30 + Math.random() * 55) * s;
        p.gravity = (260 + Math.random() * 240) * s;
        p.drag = 3.2 + Math.random() * 2.4;
        p.size = (2.4 + Math.pow(Math.random(), 1.6) * 8.5) * s * Math.min(1.25, scale);
        p.endSize = p.size * 0.25;
        p.life = 0.42 + Math.random() * 0.36;
        p.alpha = 0.74 + Math.random() * 0.24;
        if (colorOverride) {
          p.color = colorOverride;
        } else {
          const r = Math.random();
          p.color = r < 0.62 ? palette.ink : r < 0.9 ? palette.accent : palette.gold;
        }
      }
      this.spawnRing(x, y, 18 * s, 118 * scale * s, 0.48, colorOverride ?? palette.ink, 3.2 * s, 0.32, 1, 0);
      this.spawnRing(x, y, 22 * s, 148 * scale * s, 0.58, palette.accent, 1.6 * s, 0.42, 1, 0);
    } else {
      const count = Math.round(clamp(32 * scale, 26, 44));
      for (let i = 0; i < count; i++) {
        const p = this.alloc();
        const ang = Math.random() * Math.PI * 2;
        const spd = (140 + Math.random() * 410) * scale * s;
        p.kind = 'shard';
        p.layer = 1;
        p.x = x + Math.cos(ang) * 6 * s;
        p.y = y + Math.sin(ang) * 6 * s;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd;
        p.drag = 3.8 + Math.random() * 2.2;
        p.size = (5 + Math.random() * 11) * s * Math.min(1.25, scale);
        p.endSize = 1;
        p.aspect = 0.32 + Math.random() * 0.48;
        p.angle = ang;
        p.vr = (Math.random() - 0.5) * 14;
        p.life = 0.32 + Math.random() * 0.28;
        p.alpha = 0.88 + Math.random() * 0.12;
        if (colorOverride) {
          p.color = colorOverride;
        } else {
          const r = Math.random();
          p.color = r < 0.4 ? palette.secondary : r < 0.78 ? palette.accent : r < 0.92 ? palette.ink : palette.gold;
        }
      }
      this.spawnRing(x, y, 16 * s, 126 * scale * s, 0.36, palette.secondary, 2.8 * s, 0.78, 1, 0);
      this.spawnRing(x, y, 26 * s, 162 * scale * s, 0.48, colorOverride ?? palette.accent, 1.8 * s, 0.62, 1, 0);
    }
  }

  public spawnTapHit(
    x: number,
    y: number,
    theme: ThemeId,
    isAccent: boolean,
    isPerfect: boolean,
    unit: number,
  ): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = Math.round((isAccent ? 18 : isPerfect ? 13 : 9) * this.densityScale);
    const mult = isAccent ? 1.28 : isPerfect ? 1 : 0.78;

    if (theme === 'ink') {
      for (let i = 0; i < count; i++) {
        const p = this.alloc();
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const spd = (75 + Math.random() * 195) * mult * s;
        p.kind = 'inkDrop';
        p.layer = 1;
        p.x = x + Math.cos(ang) * 10 * s;
        p.y = y + Math.sin(ang) * 10 * s;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd - 22 * s;
        p.gravity = 210 * s;
        p.drag = 4.2;
        p.size = (2 + Math.random() * 5.2) * mult * s;
        p.endSize = p.size * 0.2;
        p.life = 0.28 + Math.random() * 0.24;
        p.alpha = isPerfect ? 0.84 : 0.64;
        p.color = isAccent
          ? (i % 3 === 0 ? palette.ink : palette.accent)
          : (i % 4 === 0 && isPerfect ? palette.accent : palette.ink);
      }
      this.spawnRing(
        x,
        y,
        24 * s,
        (isAccent ? 96 : 68) * s,
        0.34,
        isAccent || isPerfect ? palette.accent : palette.ink,
        (isAccent ? 2.6 : 1.7) * s,
        isPerfect ? 0.55 : 0.34,
        1,
        0,
      );
    } else {
      for (let i = 0; i < count; i++) {
        const p = this.alloc();
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const spd = (110 + Math.random() * 240) * mult * s;
        p.kind = i % 2 === 0 ? 'shard' : 'spark';
        p.layer = 1;
        p.x = x + Math.cos(ang) * 10 * s;
        p.y = y + Math.sin(ang) * 10 * s;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd;
        p.drag = 4.6;
        p.size = (4 + Math.random() * 6.5) * mult * s;
        p.length = (12 + Math.random() * 14) * mult * s;
        p.angle = ang;
        p.vr = (Math.random() - 0.5) * 10;
        p.aspect = 0.38;
        p.life = 0.24 + Math.random() * 0.18;
        p.alpha = isPerfect ? 0.92 : 0.72;
        p.color = isAccent
          ? (i % 3 === 0 ? palette.gold : palette.accent)
          : (i % 4 === 0 ? palette.ink : palette.secondary);
      }
      this.spawnRing(
        x,
        y,
        22 * s,
        (isAccent ? 98 : 72) * s,
        0.28,
        isAccent ? palette.accent : palette.secondary,
        (isAccent ? 2.6 : 1.8) * s,
        0.72,
        1,
        0,
      );
    }
  }

  public spawnHoldTick(
    x: number,
    y: number,
    tangentAngle: number,
    theme: ThemeId,
    isAccent: boolean,
    unit: number,
  ): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = 3;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const spread = (Math.random() - 0.5) * 1.4;
      const ang = tangentAngle + Math.PI + spread;
      const spd = (45 + Math.random() * 115) * s;
      p.kind = theme === 'ink' ? 'inkDrop' : 'spark';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 8 * s;
      p.y = y + (Math.random() - 0.5) * 8 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.gravity = theme === 'ink' ? 130 * s : 0;
      p.drag = 3.8;
      p.size = (2 + Math.random() * 3.4) * s;
      p.endSize = p.size * 0.2;
      p.length = (10 + Math.random() * 10) * s;
      p.angle = ang;
      p.life = 0.22 + Math.random() * 0.18;
      p.alpha = 0.8;
      if (theme === 'ink') {
        p.color = i === 0 || isAccent ? palette.accent : palette.ink;
      } else {
        p.color = isAccent ? (i === 0 ? palette.gold : palette.accent) : (i === 0 ? palette.ink : palette.secondary);
      }
    }
  }

  public spawnMashHit(
    x: number,
    y: number,
    theme: ThemeId,
    ratio: number,
    unit: number,
  ): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = 6 + Math.round(ratio * 5);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = (150 + Math.random() * 260 + ratio * 120) * s;
      p.kind = i % 3 === 0 ? 'shard' : 'spark';
      p.layer = 1;
      p.x = x + Math.cos(ang) * 18 * s;
      p.y = y + Math.sin(ang) * 18 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 4.4;
      p.size = (4 + Math.random() * 6) * s;
      p.length = (14 + Math.random() * 18) * s;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 16;
      p.aspect = 0.35;
      p.life = 0.2 + Math.random() * 0.16;
      p.alpha = 0.9;
      if (theme === 'ink') {
        p.color = i % 2 === 0 ? palette.accent : i % 3 === 0 ? palette.gold : palette.ink;
      } else {
        p.color = i % 2 === 0 ? palette.accent : i % 3 === 0 ? palette.gold : palette.secondary;
      }
    }
  }

  public spawnMashComplete(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = 42;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const spd = (170 + Math.random() * 440) * s;
      p.kind = theme === 'ink' ? (i % 3 === 0 ? 'shard' : 'inkDrop') : 'shard';
      p.layer = 1;
      p.x = x + Math.cos(ang) * (10 + Math.random() * 24) * s;
      p.y = y + Math.sin(ang) * (10 + Math.random() * 24) * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - (theme === 'ink' ? 50 * s : 0);
      p.gravity = theme === 'ink' ? 280 * s : 40 * s;
      p.drag = 2.6 + Math.random() * 1.8;
      p.size = (5 + Math.random() * 13) * s;
      p.endSize = p.size * 0.15;
      p.aspect = 0.28 + Math.random() * 0.45;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 15;
      p.life = 0.48 + Math.random() * 0.38;
      p.alpha = 0.95;
      if (theme === 'ink') {
        const r = Math.random();
        p.color = r < 0.46 ? palette.ink : r < 0.8 ? palette.accent : palette.gold;
      } else {
        const r = Math.random();
        p.color = r < 0.35 ? palette.secondary : r < 0.7 ? palette.accent : r < 0.88 ? palette.gold : palette.ink;
      }
    }
    this.spawnRing(x, y, 30 * s, 210 * s, 0.48, palette.accent, 3.8 * s, 0.78, 1, 0);
    this.spawnRing(x, y, 42 * s, 270 * s, 0.62, palette.gold, 2.2 * s, 0.68, 1, 0);
    this.spawnRing(x, y, 18 * s, 140 * s, 0.36, theme === 'ink' ? palette.ink : palette.secondary, 2.0 * s, 0.58, 1, 0);
  }

  public spawnToneHit(
    x: number,
    y: number,
    tone: ToneDirection,
    theme: ThemeId,
    unit: number,
  ): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const meta = TONE_META[tone];
    const count = 30;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const fan = (Math.random() - 0.5) * 1.15;
      const ang = meta.angle + fan;
      const spd = (180 + Math.random() * 420) * s;
      p.kind = i % 2 === 0 ? 'spark' : 'shard';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 20 * s;
      p.y = y + (Math.random() - 0.5) * 20 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 3.1;
      p.size = (4 + Math.random() * 7.5) * s;
      p.length = (18 + Math.random() * 26) * s;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 10;
      p.aspect = 0.3;
      p.life = 0.34 + Math.random() * 0.24;
      p.alpha = 0.94;
      if (theme === 'ink') {
        p.color = i % 3 === 0 ? palette.accent : palette.gold;
      } else {
        p.color = i % 3 === 0 ? palette.secondary : palette.gold;
      }
    }
    this.spawnRing(x, y, 24 * s, 156 * s, 0.44, palette.gold, 3.0 * s, 0.78, 1, 0);
  }

  public spawnSlashSparks(
    x: number,
    y: number,
    slashAngle: number,
    theme: ThemeId,
    intensity: number,
    unit: number,
  ): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES[theme];
    const count = Math.round(22 * scale);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const along = (Math.random() - 0.5) * 140 * s * scale;
      const dir = Math.random() > 0.5 ? slashAngle : slashAngle + Math.PI;
      const ang = dir + (Math.random() - 0.5) * 0.55;
      const spd = (200 + Math.random() * 440) * scale * s;
      p.kind = 'spark';
      p.layer = 1;
      p.x = x + Math.cos(slashAngle) * along;
      p.y = y + Math.sin(slashAngle) * along;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 4.2;
      p.length = (16 + Math.random() * 30) * s * scale;
      p.size = (2 + Math.random() * 2.2) * s;
      p.lineWidth = (1.6 + Math.random() * 1.8) * s;
      p.life = 0.24 + Math.random() * 0.22;
      p.alpha = 0.95;
      if (theme === 'ink') {
        p.color = i % 3 === 0 ? '#fff6e8' : i % 2 === 0 ? palette.accent : palette.ink;
      } else {
        p.color = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? palette.secondary : palette.accent;
      }
    }
  }

  public spawnRain(
    x: number,
    y: number,
    spanW: number,
    spanH: number,
    floorY: number,
    theme: ThemeId,
    intensity: number,
    unit: number,
  ): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.5);
    const palette = THEMES[theme];
    const count = Math.round(clamp(34 * scale, 28, 45));
    const isInk = theme === 'ink';

    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.kind = isInk ? 'inkStreak' : 'digitalRain';
      p.layer = 0;
      p.x = x + (Math.random() - 0.5) * spanW;
      p.y = y + (Math.random() - 0.5) * spanH;
      p.vx = (isInk ? -18 : -6) + (Math.random() - 0.5) * 28;
      p.vy = (isInk ? 110 : 210) + Math.random() * 190 * s;
      p.gravity = (isInk ? 360 : 290) * s;
      p.drag = 0.12;
      p.size = (isInk ? 1.6 + Math.random() * 2.2 : 1.5 + Math.random() * 1.4) * s;
      p.length = (isInk ? 14 + Math.random() * 24 : 20 + Math.random() * 34) * s;
      p.life = 0.85 + Math.random() * 0.75;
      p.alpha = isInk ? 0.5 + Math.random() * 0.36 : 0.62 + Math.random() * 0.32;
      p.floorY = floorY - Math.random() * 54 * s;
      p.hasSplash = true;
      if (isInk) {
        const r = Math.random();
        p.color = r < 0.76 ? palette.ink : r < 0.92 ? palette.secondary : palette.accent;
      } else {
        const r = Math.random();
        p.color = r < 0.6 ? palette.secondary : r < 0.9 ? palette.accent : palette.gold;
      }
    }
  }

  public spawnFuseHit(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = Math.round(28 * this.densityScale);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const spd = (150 + Math.random() * 340) * s;
      p.kind = theme === 'ink' ? (i % 3 === 0 ? 'spark' : 'inkDrop') : (i % 2 === 0 ? 'shard' : 'spark');
      p.layer = 1;
      p.x = x + Math.cos(ang) * 10 * s;
      p.y = y + Math.sin(ang) * 10 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.gravity = theme === 'ink' ? 140 * s : 0;
      p.drag = 3.4;
      p.size = (3.4 + Math.random() * 6.5) * s;
      p.endSize = p.size * 0.2;
      p.length = (16 + Math.random() * 20) * s;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 12;
      p.aspect = 0.36;
      p.life = 0.34 + Math.random() * 0.28;
      p.alpha = 0.92;
      p.color = theme === 'ink'
        ? (i % 3 === 0 ? palette.gold : i % 2 === 0 ? palette.accent : palette.ink)
        : (i % 3 === 0 ? palette.gold : i % 2 === 0 ? palette.secondary : palette.accent);
    }
    this.spawnRing(x, y, 20 * s, 145 * s, 0.42, palette.gold, 3.6 * s, 0.85, 1, 0);
    this.spawnRing(x, y, 12 * s, 188 * s, 0.56, theme === 'ink' ? palette.accent : palette.secondary, 2.0 * s, 0.65, 1, 0);
  }

  public spawnSplitCleave(x: number, y: number, angle: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = Math.round(16 * this.densityScale);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const side = i % 2 === 0 ? 1 : -1;
      const ang = angle + side * (Math.PI * 0.5) + (Math.random() - 0.5) * 0.9;
      const spd = (140 + Math.random() * 310) * s;
      p.kind = i % 2 === 0 ? 'shard' : 'spark';
      p.layer = 1;
      p.x = x + Math.cos(angle) * (Math.random() - 0.5) * 48 * s;
      p.y = y + Math.sin(angle) * (Math.random() - 0.5) * 48 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 4.2;
      p.size = (3.5 + Math.random() * 6) * s;
      p.length = (14 + Math.random() * 18) * s;
      p.lineWidth = 1.8 * s;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 14;
      p.aspect = 0.34;
      p.life = 0.24 + Math.random() * 0.2;
      p.alpha = 0.9;
      p.color = theme === 'ink'
        ? (i % 3 === 0 ? palette.accent : palette.ink)
        : (i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? palette.accent : palette.secondary);
    }
    this.spawnRing(x, y, 16 * s, 94 * s, 0.3, theme === 'ink' ? palette.accent : palette.secondary, 2.2 * s, 0.56, 1, 0);
  }

  public spawnChargeStart(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    // Contracting-feel ink dip droplets pulling inward
    const count = 10;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const dist = (46 + Math.random() * 26) * s;
      p.kind = 'mote';
      p.layer = 0;
      p.x = x + Math.cos(ang) * dist;
      p.y = y + Math.sin(ang) * dist;
      p.vx = -Math.cos(ang) * dist * 2.8;
      p.vy = -Math.sin(ang) * dist * 2.8;
      p.drag = 2.0;
      p.size = (2.4 + Math.random() * 2.4) * s;
      p.life = 0.28 + Math.random() * 0.08;
      p.alpha = 0.78;
      p.color = theme === 'ink' ? palette.ink : palette.secondary;
    }
    this.spawnRing(x, y, 52 * s, 18 * s, 0.28, theme === 'ink' ? palette.accent : palette.gold, 2.2 * s, 0.52, 1, 0);
  }

  public spawnChargeRelease(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    this.spawnInkSplatter(x, y, theme, 1.15, unit);
    this.spawnRing(x, y, 22 * s, 168 * s, 0.48, palette.accent, 4.0 * s, 0.82, 1, 0);
    this.spawnRing(x, y, 30 * s, 212 * s, 0.62, palette.gold, 2.0 * s, 0.62, 1, 0);
  }

  public spawnGlissStep(x: number, y: number, tone: ToneDirection, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const meta = TONE_META[tone];
    const count = Math.round(14 * this.densityScale);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = meta.angle + (Math.random() - 0.5) * 0.75;
      const spd = (150 + Math.random() * 280) * s;
      p.kind = 'spark';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 14 * s;
      p.y = y + (Math.random() - 0.5) * 14 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 3.4;
      p.length = (18 + Math.random() * 24) * s;
      p.lineWidth = (1.8 + Math.random() * 1.4) * s;
      p.life = 0.28 + Math.random() * 0.2;
      p.alpha = 0.92;
      p.color = i % 2 === 0 ? palette.gold : (theme === 'ink' ? '#127a7e' : palette.secondary);
    }
    this.spawnRing(x, y, 18 * s, 108 * s, 0.36, palette.gold, 2.4 * s, 0.68, 1, 0);
  }

  public spawnCorruptShatter(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const count = Math.round(28 * this.densityScale);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = (160 + Math.random() * 380) * s;
      p.kind = i % 3 === 0 ? 'spark' : 'shard';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 26 * s;
      p.y = y + (Math.random() - 0.5) * 26 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 3.8;
      p.size = (5 + Math.random() * 10) * s;
      p.length = (16 + Math.random() * 20) * s;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 18;
      p.aspect = 0.42;
      p.life = 0.3 + Math.random() * 0.26;
      p.alpha = 0.94;
      p.color = i % 4 === 0 ? '#ffffff' : i % 3 === 0 ? palette.gold : i % 2 === 0 ? '#ff247f' : '#d91e36';
    }
    this.spawnRing(x, y, 18 * s, 152 * s, 0.42, '#ffffff', 3.0 * s, 0.85, 1, 0);
    this.spawnRing(x, y, 26 * s, 184 * s, 0.52, palette.gold, 2.0 * s, 0.72, 1, 0);
  }

  public spawnRestAvoided(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const col = theme === 'ink' ? 'rgba(68, 92, 98, 0.72)' : 'rgba(140, 232, 224, 0.72)';
    this.spawnRing(x, y, 20 * s, 88 * s, 0.68, col, 1.8 * s, 0.48, 1, 0);
    this.spawnRing(x, y, 10 * s, 120 * s, 0.86, col, 1.1 * s, 0.32, 1, 0);
    for (let i = 0; i < 6; i++) {
      const p = this.alloc();
      const ang = (i / 6) * Math.PI * 2;
      p.kind = 'mote';
      p.layer = 0;
      p.x = x + Math.cos(ang) * 16 * s;
      p.y = y + Math.sin(ang) * 16 * s;
      p.vx = Math.cos(ang) * 28 * s;
      p.vy = Math.sin(ang) * 28 * s - 16 * s;
      p.drag = 1.6;
      p.size = (2 + Math.random() * 2) * s;
      p.life = 0.65 + Math.random() * 0.35;
      p.alpha = 0.5;
      p.color = col;
    }
  }

  public spawnRestFail(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const col = theme === 'ink' ? '#7a2020' : '#ff2454';
    this.spawnRing(x, y, 16 * s, 82 * s, 0.34, col, 2.8 * s, 0.62, 1, 0);
    for (let i = 0; i < 10; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = (60 + Math.random() * 140) * s;
      p.kind = 'inkDrop';
      p.layer = 1;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.gravity = 160 * s;
      p.drag = 4.2;
      p.size = (3 + Math.random() * 4.5) * s;
      p.endSize = p.size * 0.3;
      p.life = 0.3 + Math.random() * 0.2;
      p.alpha = 0.72;
      p.color = i % 2 === 0 ? col : (theme === 'ink' ? '#2c2723' : '#6c243a');
    }
  }

  public spawnHoldBend(x: number, y: number, tone: ToneDirection, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const meta = TONE_META[tone];
    const palette = THEMES[theme];
    const count = 12;
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = meta.angle + (Math.random() - 0.5) * 0.9;
      const spd = (110 + Math.random() * 210) * s;
      p.kind = 'spark';
      p.layer = 1;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 4.0;
      p.length = (12 + Math.random() * 16) * s;
      p.lineWidth = 1.8 * s;
      p.life = 0.22 + Math.random() * 0.16;
      p.alpha = 0.92;
      p.color = i % 2 === 0 ? palette.gold : (theme === 'ink' ? '#2e9e68' : '#3dffb0');
    }
    this.spawnRing(x, y, 8 * s, 56 * s, 0.3, theme === 'ink' ? '#2e9e68' : '#3dffb0', 2.4 * s, 0.82, 1, 0);
  }

  public spawnHoldTip(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    this.spawnRing(x, y, 10 * s, 72 * s, 0.36, palette.gold, 2.8 * s, 0.85, 1, 0);
    for (let i = 0; i < 10; i++) {
      const p = this.alloc();
      const ang = (i / 10) * Math.PI * 2;
      const spd = (95 + Math.random() * 165) * s;
      p.kind = 'spark';
      p.layer = 1;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 3.8;
      p.length = (12 + Math.random() * 14) * s;
      p.lineWidth = 1.7 * s;
      p.life = 0.26 + Math.random() * 0.14;
      p.alpha = 0.9;
      p.color = i % 2 === 0 ? palette.gold : palette.accent;
    }
  }

  public spawnWindGust(viewW: number, viewH: number, theme: ThemeId, intensity: number, unit: number): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES[theme];
    const dir = 1;
    const count = Math.round(clamp(22 * scale, 16, 32));
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.kind = 'windStreak';
      p.layer = i % 3 === 0 ? 1 : 0;
      p.x = -viewW * 0.12 - Math.random() * viewW * 0.25;
      p.y = viewH * (0.1 + Math.random() * 0.8);
      p.vx = dir * (980 + Math.random() * 820) * scale * s;
      p.vy = (Math.random() - 0.5) * 90 * s;
      p.drag = 0.45;
      p.length = (140 + Math.random() * 240) * s;
      p.lineWidth = (theme === 'ink' ? 1.8 + Math.random() * 3.4 : 1.4 + Math.random() * 2.2) * s;
      p.wobblePhase = Math.random() * Math.PI * 2;
      p.wobbleAmp = (8 + Math.random() * 18) * s;
      p.life = 0.72 + Math.random() * 0.42;
      p.alpha = theme === 'ink' ? 0.2 + Math.random() * 0.22 : 0.28 + Math.random() * 0.3;
      p.color = theme === 'ink'
        ? (i % 4 === 0 ? palette.secondary : palette.ink)
        : (i % 3 === 0 ? palette.accent : palette.secondary);
    }
    this.applyWindImpulse(dir * 520 * scale * s);
  }

  public spawnWaterRipple(x: number, y: number, theme: ThemeId, intensity: number, unit: number): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES[theme];
    const ry = y + 36 * s;
    const col1 = theme === 'ink' ? '#2a5f75' : palette.secondary;
    const col2 = theme === 'ink' ? palette.ink : '#ffffff';
    this.spawnRing(x, ry, 10 * s, 95 * scale * s, 0.68, col1, 2.2 * s, 0.62, 0.3, 0);
    this.spawnRing(x, ry, 20 * s, 145 * scale * s, 0.88, col1, 1.5 * s, 0.46, 0.28, 0);
    this.spawnRing(x, ry, 6 * s, 185 * scale * s, 1.05, col2, 1.0 * s, 0.28, 0.26, 0);
    const drops = Math.round(10 * scale);
    for (let i = 0; i < drops; i++) {
      const p = this.alloc();
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.4;
      const spd = (90 + Math.random() * 180) * scale * s;
      p.kind = 'inkDrop';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 32 * s;
      p.y = ry;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.gravity = 420 * s;
      p.drag = 1.2;
      p.size = (1.8 + Math.random() * 2.8) * s;
      p.endSize = 0.6 * s;
      p.life = 0.42 + Math.random() * 0.28;
      p.alpha = 0.72;
      p.color = i % 2 === 0 ? col1 : col2;
    }
  }

  public spawnFallPetals(x: number, y: number, theme: ThemeId, intensity: number, unit: number): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES[theme];
    const count = Math.round(clamp(16 * scale, 10, 26));
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.kind = 'petal';
      p.layer = i % 3 === 0 ? 1 : 0;
      p.x = x + (Math.random() - 0.5) * 90 * s;
      p.y = y + (Math.random() - 0.5) * 44 * s;
      p.vx = (Math.random() - 0.5) * 95 * s - 22 * s;
      p.vy = (35 + Math.random() * 90) * s;
      p.gravity = (85 + Math.random() * 65) * s;
      p.drag = 0.65;
      p.size = (5 + Math.random() * 6.5) * s;
      p.aspect = 0.42 + Math.random() * 0.25;
      p.angle = Math.random() * Math.PI * 2;
      p.vr = (Math.random() - 0.5) * 5.2;
      p.wobblePhase = Math.random() * Math.PI * 2;
      p.wobbleAmp = (42 + Math.random() * 55) * s;
      p.life = 1.15 + Math.random() * 0.85;
      p.alpha = theme === 'ink' ? 0.76 + Math.random() * 0.2 : 0.84;
      if (theme === 'ink') {
        const r = Math.random();
        p.color = r < 0.48 ? palette.accent : r < 0.78 ? '#e07a7a' : palette.gold;
      } else {
        const r = Math.random();
        p.color = r < 0.42 ? palette.accent : r < 0.78 ? palette.secondary : palette.gold;
      }
    }
  }

  public spawnFireEmbers(x: number, y: number, theme: ThemeId, intensity: number, unit: number): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES[theme];
    const count = Math.round(clamp(22 * scale * this.densityScale, 14, 38));
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.kind = 'ember';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 64 * s;
      p.y = y + (Math.random() - 0.3) * 32 * s;
      p.vx = (Math.random() - 0.5) * 140 * s;
      p.vy = -(130 + Math.random() * 260) * scale * s;
      p.gravity = -(110 + Math.random() * 90) * s;
      p.drag = 1.15;
      p.size = (2.4 + Math.random() * 4.4) * s;
      p.wobblePhase = Math.random() * Math.PI * 2;
      p.wobbleAmp = (38 + Math.random() * 48) * s;
      p.life = 0.55 + Math.random() * 0.55;
      p.alpha = 0.95;
      if (theme === 'ink') {
        const r = Math.random();
        p.color = r < 0.38 ? palette.accent : r < 0.76 ? '#e87a1e' : '#ffd24d';
      } else {
        const r = Math.random();
        p.color = r < 0.36 ? palette.accent : r < 0.72 ? '#ff6a2b' : palette.gold;
      }
    }
    this.spawnRing(x, y, 16 * s, 112 * scale * s, 0.4, theme === 'ink' ? '#e87a1e' : '#ff6a2b', 2.4 * s, 0.64, 1, 0);
  }

  public spawnBladeCross(x: number, y: number, theme: ThemeId, intensity: number, unit: number): void {
    this.spawnSlashSparks(x, y, -0.58, theme, intensity * 0.85, unit);
    this.spawnSlashSparks(x, y, -Math.PI + 0.58, theme, intensity * 0.85, unit);
  }

  public spawnGlitchBurst(x: number, y: number, intensity: number, unit: number): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES.glitch;
    const count = Math.round(clamp(28 * scale, 18, 44));
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = i % 3 === 0 ? (Math.random() > 0.5 ? 0 : Math.PI) : Math.random() * Math.PI * 2;
      const spd = (180 + Math.random() * 420) * scale * s;
      p.kind = i % 4 === 0 ? 'spark' : 'shard';
      p.layer = 1;
      p.x = x + (Math.random() - 0.5) * 30 * s;
      p.y = y + (Math.random() - 0.5) * 24 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd * (i % 3 === 0 ? 0.25 : 1);
      p.drag = 4.0;
      p.size = (6 + Math.random() * 14) * s * Math.min(1.25, scale);
      p.length = (20 + Math.random() * 28) * s;
      p.angle = i % 3 === 0 ? 0 : ang;
      p.vr = i % 3 === 0 ? 0 : (Math.random() - 0.5) * 18;
      p.aspect = i % 3 === 0 ? 0.16 : 0.4;
      p.life = 0.22 + Math.random() * 0.22;
      p.alpha = 0.94;
      p.color = i % 4 === 0 ? '#ffffff' : i % 3 === 0 ? palette.gold : i % 2 === 0 ? palette.secondary : palette.accent;
    }
    this.spawnRing(x, y, 14 * s, 138 * scale * s, 0.32, palette.secondary, 3.0 * s, 0.85, 1, 0);
    this.spawnRing(x + 6 * s, y, 18 * s, 166 * scale * s, 0.38, palette.accent, 2.2 * s, 0.78, 1, 0);
  }

  public spawnInkSplatter(
    x: number,
    y: number,
    theme: ThemeId,
    intensity: number,
    unit: number,
    colorOverride?: string,
  ): void {
    const s = unit / 600;
    const scale = clamp(intensity, 0.6, 1.6);
    const palette = THEMES[theme];
    const count = Math.round(clamp(30 * scale, 18, 44));
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const isBlob = i < count * 0.28;
      const spd = (isBlob ? 55 + Math.random() * 150 : 140 + Math.random() * 380) * scale * s;
      p.kind = 'inkDrop';
      p.layer = 1;
      p.x = x + Math.cos(ang) * (4 + Math.random() * 16) * s;
      p.y = y + Math.sin(ang) * (4 + Math.random() * 16) * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - (isBlob ? 15 : 42) * s;
      p.gravity = (isBlob ? 180 : 300) * s;
      p.drag = isBlob ? 2.4 : 3.6;
      p.size = (isBlob ? 6 + Math.random() * 8 : 1.6 + Math.random() * 3.8) * s * Math.min(1.2, scale);
      p.endSize = p.size * (isBlob ? 0.55 : 0.2);
      p.life = (isBlob ? 0.56 : 0.36) + Math.random() * 0.34;
      p.alpha = isBlob ? 0.86 : 0.78;
      p.color = colorOverride ?? (theme === 'ink'
        ? (i % 5 === 0 ? palette.accent : palette.ink)
        : (i % 3 === 0 ? palette.accent : palette.secondary));
    }
    this.spawnRing(x, y, 22 * s, 134 * scale * s, 0.5, colorOverride ?? (theme === 'ink' ? palette.ink : palette.secondary), 3.4 * s, 0.38, 1, 0);
  }

  public spawnFeihuaBurst(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    this.spawnRing(x, y, 18 * s, 128 * s, 0.5, palette.gold, 2.8 * s, 0.85, 1, 0);
    for (let i = 0; i < 12; i++) {
      const p = this.alloc();
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const spd = (80 + Math.random() * 170) * s;
      p.kind = i % 2 === 0 ? 'petal' : 'spark';
      p.layer = 1;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 40 * s;
      p.gravity = i % 2 === 0 ? 75 * s : 0;
      p.drag = 2.0;
      p.size = (4.5 + Math.random() * 4.5) * s;
      p.length = (14 + Math.random() * 16) * s;
      p.aspect = 0.45;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 6;
      p.wobblePhase = Math.random() * Math.PI * 2;
      p.wobbleAmp = 32 * s;
      p.life = 0.65 + Math.random() * 0.5;
      p.alpha = 0.94;
      p.color = i % 3 === 0 ? '#fff2b2' : palette.gold;
    }
  }

  public spawnOverdriveBurst(cx: number, cy: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    this.spawnRing(cx, cy, 40 * s, unit * 0.95, 0.68, palette.gold, 4.5 * s, 0.82, 1, 0);
    this.spawnRing(cx, cy, 60 * s, unit * 1.18, 0.84, theme === 'ink' ? palette.accent : palette.secondary, 2.6 * s, 0.62, 1, 0);
    for (let i = 0; i < 36; i++) {
      const p = this.alloc();
      const ang = (i / 36) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
      const spd = (260 + Math.random() * 520) * s;
      p.kind = i % 2 === 0 ? 'spark' : 'shard';
      p.layer = 1;
      p.x = cx + Math.cos(ang) * 40 * s;
      p.y = cy + Math.sin(ang) * 40 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.drag = 2.6;
      p.size = (5 + Math.random() * 8) * s;
      p.length = (24 + Math.random() * 34) * s;
      p.lineWidth = 2.2 * s;
      p.angle = ang;
      p.vr = (Math.random() - 0.5) * 12;
      p.aspect = 0.34;
      p.life = 0.5 + Math.random() * 0.38;
      p.alpha = 0.95;
      p.color = i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? palette.gold : (theme === 'ink' ? palette.accent : palette.secondary);
    }
  }

  public spawnOverdriveMote(viewW: number, viewH: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const p = this.alloc();
    const fromEdge = Math.random() > 0.35;
    p.kind = 'ember';
    p.layer = 0;
    p.x = fromEdge ? (Math.random() > 0.5 ? Math.random() * viewW * 0.16 : viewW * (0.84 + Math.random() * 0.16)) : Math.random() * viewW;
    p.y = viewH * (0.65 + Math.random() * 0.35);
    p.vx = (Math.random() - 0.5) * 45 * s;
    p.vy = -(75 + Math.random() * 130) * s;
    p.gravity = -40 * s;
    p.drag = 0.5;
    p.size = (2 + Math.random() * 3.2) * s;
    p.wobblePhase = Math.random() * Math.PI * 2;
    p.wobbleAmp = 24 * s;
    p.life = 0.9 + Math.random() * 0.8;
    p.alpha = 0.72;
    p.color = Math.random() > 0.38 ? palette.gold : (theme === 'ink' ? palette.accent : palette.secondary);
  }

  public spawnIdleRipple(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const palette = THEMES[theme];
    const isInk = theme === 'ink';
    const isAccent = Math.random() > (isInk ? 0.72 : 0.55);
    const col = isInk
      ? (isAccent ? palette.accent : 'rgba(42, 36, 30, 0.55)')
      : (isAccent ? palette.accent : palette.secondary);
    this.spawnRing(x, y, 8 * s, (72 + Math.random() * 44) * s, 1.55, col, 1.25 * s, isInk ? 0.2 : 0.26, 1, 0);
    for (let i = 0; i < 4; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = (14 + Math.random() * 28) * s;
      p.kind = 'mote';
      p.layer = 0;
      p.x = x + Math.cos(ang) * 10 * s;
      p.y = y + Math.sin(ang) * 10 * s;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 12 * s;
      p.drag = 0.8;
      p.size = (1.6 + Math.random() * 2.2) * s;
      p.life = 1.1 + Math.random() * 0.7;
      p.alpha = isInk ? 0.28 : 0.42;
      p.color = col;
    }
  }

  public spawnMiss(x: number, y: number, theme: ThemeId, unit: number): void {
    const s = unit / 600;
    const color = theme === 'ink' ? 'rgba(88, 79, 67, 0.7)' : 'rgba(255, 36, 127, 0.65)';
    for (let i = 0; i < 5; i++) {
      const p = this.alloc();
      p.kind = 'mote';
      p.layer = 0;
      p.x = x + (Math.random() - 0.5) * 26 * s;
      p.y = y + (Math.random() - 0.5) * 16 * s;
      p.vx = (Math.random() - 0.5) * 44 * s;
      p.vy = (24 + Math.random() * 48) * s;
      p.gravity = 90 * s;
      p.size = (2 + Math.random() * 2.4) * s;
      p.life = 0.28 + Math.random() * 0.18;
      p.alpha = 0.55;
      p.color = color;
    }
  }

  public update(dtSec: number): void {
    if (dtSec <= 0) return;
    if (Math.abs(this.windForceX) > 1) {
      this.windForceX *= Math.exp(-3.2 * dtSec);
    } else {
      this.windForceX = 0;
    }
    if (this.activeCount === 0) return;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.age += dtSec;
      if (p.age >= p.life) {
        p.active = false;
        this.activeCount--;
        continue;
      }

      if (p.kind !== 'ring') {
        if (p.drag > 0) {
          const damp = Math.exp(-p.drag * dtSec);
          p.vx *= damp;
          p.vy *= damp;
        }
        if (this.windForceX !== 0 && p.kind !== 'windStreak') {
          p.vx += this.windForceX * (p.kind === 'petal' || p.kind === 'mote' ? 0.9 : 0.4) * dtSec;
        }
        p.vy += p.gravity * dtSec;
        const wobbleX =
          p.wobbleAmp > 0 && (p.kind === 'petal' || p.kind === 'ember')
            ? Math.sin(p.age * (p.kind === 'petal' ? 4.8 : 9.5) + p.wobblePhase) * p.wobbleAmp
            : 0;
        const wobbleY =
          p.wobbleAmp > 0 && p.kind === 'windStreak'
            ? Math.sin(p.age * 7.2 + p.wobblePhase) * p.wobbleAmp * 2.2
            : 0;
        p.x += (p.vx + wobbleX) * dtSec;
        p.y += (p.vy + wobbleY) * dtSec;
        p.angle += p.vr * dtSec;

        if (p.hasSplash && p.y >= p.floorY) {
          const sx = p.x;
          const sy = p.floorY;
          const sc = p.color;
          const isDigital = p.kind === 'digitalRain';
          p.active = false;
          this.activeCount--;
          if (this.activeCount < MAX_PARTICLES - 20) {
            this.spawnRing(
              sx,
              sy,
              2,
              isDigital ? 18 : 22,
              0.34,
              sc,
              isDigital ? 1.2 : 1.1,
              isDigital ? 0.52 : 0.34,
              0.24,
              0,
            );
          }
        }
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D, layer: 0 | 1): void {
    if (this.activeCount === 0) return;

    ctx.save();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.pool[i];
      if (!p.active || p.layer !== layer) continue;

      const t = p.age / p.life;
      const fade = 1 - t;

      switch (p.kind) {
        case 'ring': {
          const eased = easeOutCubic(t);
          const r = p.size + (p.endSize - p.size) * eased;
          ctx.globalAlpha = p.alpha * fade * fade;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.6, p.lineWidth * (1 - t * 0.65));
          ctx.beginPath();
          if (p.flatY < 0.99) {
            ctx.ellipse(p.x, p.y, r, r * p.flatY, 0, 0, Math.PI * 2);
          } else {
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          }
          ctx.stroke();
          break;
        }

        case 'inkDrop': {
          const speed = Math.hypot(p.vx, p.vy);
          const r = p.size + (p.endSize - p.size) * t;
          const stretch = (1 + Math.min(2.8, speed * 0.0085)) * (this.kuangcao ? 1.48 : 1);
          ctx.globalAlpha = p.alpha * (t < 0.65 ? 1 : (1 - t) / 0.35);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.beginPath();
          ctx.ellipse(0, 0, r * stretch, r, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'inkStreak': {
          const ang = Math.atan2(p.vy, p.vx);
          const len = p.length * (0.7 + Math.min(0.8, Math.hypot(p.vx, p.vy) * 0.0014));
          ctx.globalAlpha = p.alpha * (t < 0.75 ? 1 : (1 - t) / 0.25);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(ang);
          // Tapered calligraphy raindrop
          ctx.beginPath();
          ctx.moveTo(p.size * 1.1, 0);
          ctx.quadraticCurveTo(0, p.size, -len, 0);
          ctx.quadraticCurveTo(0, -p.size, p.size * 1.1, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'digitalRain': {
          const tx = p.x - p.vx * 0.025;
          const ty = p.y - p.length;
          ctx.globalAlpha = p.alpha * (t < 0.78 ? 1 : (1 - t) / 0.22);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size;
          ctx.lineCap = 'square';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          // Bright leading pixel head
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(p.x - p.size * 0.55, p.y - p.size * 0.55, p.size * 1.1, p.size * 1.1);
          break;
        }

        case 'shard': {
          const sz = p.size * (1 - t * 0.55);
          ctx.globalAlpha = p.alpha * (t < 0.55 ? 1 : (1 - t) / 0.45);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.beginPath();
          ctx.moveTo(sz, 0);
          ctx.lineTo(0, sz * p.aspect);
          ctx.lineTo(-sz * 0.85, 0);
          ctx.lineTo(0, -sz * p.aspect);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'spark': {
          const ang = Math.atan2(p.vy, p.vx);
          const len = p.length * (1 - t * 0.5) * (this.kuangcao ? 1.55 : 1);
          ctx.globalAlpha = p.alpha * fade;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.8, p.lineWidth * (1 - t * 0.5));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - Math.cos(ang) * len, p.y - Math.sin(ang) * len);
          ctx.stroke();
          break;
        }

        case 'mote': {
          ctx.globalAlpha = p.alpha * fade;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - t * 0.4), 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case 'petal': {
          const sz = p.size * (1 - t * 0.25);
          const flutter = 0.45 + 0.55 * Math.abs(Math.cos(p.age * 4.2 + p.wobblePhase));
          ctx.globalAlpha = p.alpha * (t < 0.7 ? 1 : (1 - t) / 0.3);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.beginPath();
          ctx.moveTo(sz, 0);
          ctx.quadraticCurveTo(sz * 0.2, -sz * p.aspect * flutter, -sz, 0);
          ctx.quadraticCurveTo(sz * 0.2, sz * p.aspect * flutter, sz, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }

        case 'ember': {
          const flicker = 0.65 + 0.35 * Math.sin(p.age * 22 + p.wobblePhase);
          const sz = p.size * (1 - t * 0.55);
          ctx.globalAlpha = p.alpha * fade * flicker;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.globalAlpha *= 0.7;
          ctx.beginPath();
          ctx.arc(p.x, p.y, sz * 0.42, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case 'windStreak': {
          const env = t < 0.18 ? t / 0.18 : (1 - t) / 0.82;
          const len = p.length * (this.kuangcao ? 1.35 : 1);
          const ang = Math.atan2(p.vy, p.vx);
          ctx.globalAlpha = p.alpha * clamp(env, 0, 1);
          ctx.fillStyle = p.color;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(ang);
          const hw = p.lineWidth * 0.75;
          ctx.beginPath();
          ctx.moveTo(len * 0.5, 0);
          ctx.quadraticCurveTo(0, -hw, -len * 0.5, 0);
          ctx.quadraticCurveTo(0, hw, len * 0.5, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
      }
    }
    ctx.restore();
  }
}
