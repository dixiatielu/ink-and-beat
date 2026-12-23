import type { ThemeId, ToneDirection } from '../chart/types';

export type SfxKind =
  | 'tap'
  | 'accent'
  | 'holdStart'
  | 'holdTick'
  | 'holdEnd'
  | 'mash'
  | 'mashComplete'
  | 'tone'
  | 'miss'
  | 'ui'
  | 'fuse'
  | 'split'
  | 'holdBend'
  | 'holdTip'
  | 'chargeStart'
  | 'chargeRelease'
  | 'gliss'
  | 'corruptPurify'
  | 'restFail'
  | 'overdriveStart'
  | 'overdriveEnd'
  | 'choice'
  | 'duelClaim'
  | 'interference'
  | 'seal';

export type ExtendedSfxKind = SfxKind;

const KNOWN_SFX_KINDS: ReadonlySet<string> = new Set<SfxKind>([
  'tap',
  'accent',
  'holdStart',
  'holdTick',
  'holdEnd',
  'mash',
  'mashComplete',
  'tone',
  'miss',
  'ui',
  'fuse',
  'split',
  'holdBend',
  'holdTip',
  'chargeStart',
  'chargeRelease',
  'gliss',
  'corruptPurify',
  'restFail',
  'overdriveStart',
  'overdriveEnd',
  'choice',
  'duelClaim',
  'interference',
  'seal',
]);

function normalizeSfxKind(kind: string): SfxKind {
  return KNOWN_SFX_KINDS.has(kind) ? (kind as SfxKind) : 'tap';
}

const EPS = 0.0001;
const NOISE_DURATION_SEC = 0.8;
export const DEFAULT_SFX_VOLUME = 0.5;

const TONE_BASE_FREQ: Record<ToneDirection, number> = {
  1: 587.33, // D5 — 一声
  2: 783.99, // G5 — 二声
  3: 523.25, // C5 — 三声
  4: 440.0, // A4 — 四声
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function createWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.ceil(ctx.sampleRate * NOISE_DURATION_SEC));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic fast xorshift32 for crisp reproducible white noise.
  let state = 0x5a17c391;
  for (let i = 0; i < length; i += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    data[i] = (state / 0x100000000) * 2;
  }
  return buffer;
}

function disconnectNodes(nodes: AudioNode[]): void {
  for (const node of nodes) {
    try {
      node.disconnect();
    } catch {
      // Node may already be disconnected.
    }
  }
}

function scheduleToneContour(
  param: AudioParam,
  tone: ToneDirection,
  startTime: number,
  ratio = 1,
  scale = 1,
): void {
  const base = TONE_BASE_FREQ[tone] * ratio;
  switch (tone) {
    case 1:
      // High level (阴平): crisp micro-settle then steady.
      param.setValueAtTime(base * 0.992, startTime);
      param.exponentialRampToValueAtTime(base, startTime + 0.016 * scale);
      param.setValueAtTime(base, startTime + 0.14 * scale);
      break;
    case 2:
      // Rising (阳平): E5 -> G5 glide.
      param.setValueAtTime(base * 0.8409, startTime);
      param.exponentialRampToValueAtTime(base, startTime + 0.072 * scale);
      break;
    case 3:
      // Dipping (上声): C5 -> Bb4 -> C5 expressive turn.
      param.setValueAtTime(base, startTime);
      param.exponentialRampToValueAtTime(base * 0.8909, startTime + 0.048 * scale);
      param.exponentialRampToValueAtTime(base * 1.015, startTime + 0.115 * scale);
      param.exponentialRampToValueAtTime(base, startTime + 0.17 * scale);
      break;
    case 4:
      // Falling (去声): C5 -> A4 decisive drop.
      param.setValueAtTime(base * 1.1892, startTime);
      param.exponentialRampToValueAtTime(base, startTime + 0.068 * scale);
      break;
  }
}

/**
 * Low-latency procedural hit sound synthesizer with dual theme timbres.
 * Schedules directly against AudioContext.currentTime and reuses one noise buffer.
 */
export class SfxEngine {
  private readonly ctx: AudioContext;
  private readonly sfxGain: GainNode;
  private readonly noiseBuffer: AudioBuffer;
  private volume: number;
  private noiseCursor = 0;

  constructor(
    ctx: AudioContext,
    destination: AudioNode,
    initialVolume = DEFAULT_SFX_VOLUME,
  ) {
    this.ctx = ctx;
    this.volume = clamp(initialVolume, 0, 1);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.setValueAtTime(this.volume, ctx.currentTime);
    this.sfxGain.connect(destination);
    this.noiseBuffer = createWhiteNoiseBuffer(ctx);
  }

  setVolume(volume: number): void {
    this.volume = clamp(volume, 0, 1);
    if (this.ctx.state !== 'closed') {
      this.sfxGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.012);
    }
  }

  getVolume(): number {
    return this.volume;
  }

  play(
    kind: SfxKind | (string & {}),
    theme: ThemeId,
    tone?: ToneDirection,
    intensity = 1,
  ): void {
    if (this.ctx.state === 'closed' || this.volume <= EPS) {
      return;
    }
    const resolvedKind = normalizeSfxKind(kind);
    const now = this.ctx.currentTime;
    const clampedIntensity = clamp(intensity, 0.25, 2.0);
    const safeTone: ToneDirection =
      tone === 1 || tone === 2 || tone === 3 || tone === 4 ? tone : 1;
    if (theme === 'ink') {
      this.playInk(resolvedKind, now, safeTone, clampedIntensity);
    } else {
      this.playGlitch(resolvedKind, now, safeTone, clampedIntensity);
    }
  }

  dispose(): void {
    try {
      this.sfxGain.disconnect();
    } catch {
      // Ignore already disconnected node.
    }
  }

  private playInk(
    kind: SfxKind,
    t: number,
    tone: ToneDirection,
    intensity: number,
  ): void {
    const level = clamp(0.65 + intensity * 0.35, 0.5, 1.25);
    switch (kind) {
      case 'tap':
        this.inkWoodblock(t, 1, level);
        break;
      case 'accent':
        this.inkTaiko(t, 0.58 * level, 0.27);
        this.spawnTone(t, 'sine', 880, 880, 0.01, 0.29, 0.1 * level, 0.002);
        this.spawnTone(
          t + 0.006,
          'sine',
          1318.51,
          1318.51,
          0.01,
          0.24,
          0.06 * level,
          0.002,
        );
        break;
      case 'holdStart':
        this.inkWoodblock(t, 1.06, 0.78 * level);
        this.inkGuzheng(t, 587.33, 0.24, 0.24 * level);
        break;
      case 'holdTick':
        this.spawnTone(t, 'sine', 1174.66, 1174.66, 0.01, 0.048, 0.13 * level, 0.0015);
        this.spawnNoise(t, 'bandpass', 3800, 2.8, 0.028, 0.07 * level);
        break;
      case 'holdEnd':
        this.spawnTone(t, 'sine', 587.33, 587.33, 0.01, 0.24, 0.16 * level, 0.002);
        this.spawnTone(t + 0.012, 'sine', 880, 880, 0.01, 0.25, 0.14 * level, 0.002);
        this.spawnTone(
          t + 0.024,
          'sine',
          1174.66,
          1174.66,
          0.01,
          0.27,
          0.11 * level,
          0.002,
        );
        break;
      case 'mash': {
        const pitchMult = 1 + Math.max(0, intensity - 0.7) * 0.24;
        const mashLevel = clamp(0.72 + (intensity - 0.7) * 0.22, 0.65, 1.05);
        this.spawnTone(
          t,
          'triangle',
          1180 * pitchMult,
          910 * pitchMult,
          0.018,
          0.042,
          0.34 * mashLevel,
          0.0012,
        );
        this.spawnTone(
          t,
          'sine',
          2240 * pitchMult,
          1920 * pitchMult,
          0.015,
          0.028,
          0.13 * mashLevel,
          0.001,
        );
        this.spawnNoise(
          t,
          'bandpass',
          Math.min(7200, 3400 * pitchMult),
          2.6,
          0.032,
          0.22 * mashLevel,
        );
        break;
      }
      case 'mashComplete': {
        this.inkTaiko(t, 0.56 * level, 0.32);
        const partials: ReadonlyArray<[number, number, number]> = [
          [293.66, 0.15, 0.56],
          [440.0, 0.12, 0.52],
          [587.33, 0.14, 0.48],
          [830.61, 0.08, 0.42],
          [1174.66, 0.09, 0.38],
        ];
        for (const [freq, gain, dur] of partials) {
          this.spawnTone(t, 'sine', freq, freq, 0.01, dur, gain * level, 0.003);
        }
        this.spawnNoise(t, 'bandpass', 4100, 1.1, 0.25, 0.15 * level);
        break;
      }
      case 'tone':
        this.inkGuzhengTone(t, tone, 0.35 * level);
        break;
      case 'miss':
        this.spawnTone(t, 'sine', 110, 68, 0.065, 0.092, 0.25, 0.002);
        break;
      case 'ui':
        // Crisp crystalline wind-chime + jade click (中V二次元清脆交互音)
        this.spawnTone(t, 'sine', 1174.66, 1174.66, 0.01, 0.085, 0.16, 0.0012);
        this.spawnTone(t + 0.014, 'sine', 1760, 1760, 0.01, 0.11, 0.1, 0.0012);
        this.spawnNoise(t, 'bandpass', 3200, 3.0, 0.014, 0.045);
        break;

      // --- New mechanics ---
      case 'fuse':
        // Resonant harmonic chord lock: taiko pulse + warm bronze bell fifth/octave.
        this.inkTaiko(t, 0.48 * level, 0.26);
        this.inkWoodblock(t, 1.12, 0.52 * level);
        this.spawnTone(t, 'sine', 587.33, 587.33, 0.01, 0.42, 0.17 * level, 0.002);
        this.spawnTone(t + 0.008, 'sine', 880.0, 880.0, 0.01, 0.4, 0.14 * level, 0.002);
        this.spawnTone(t + 0.014, 'triangle', 1174.66, 1174.66, 0.01, 0.34, 0.09 * level, 0.002);
        this.spawnFmPing(t, 1760, 1.5, 220, 0.045, 0.28, 0.07 * level);
        break;
      case 'split':
        // Sharp slicing cleave: swept blade swish + crisp high woodblock snap.
        this.spawnSweptNoise(t, 'bandpass', 1400, 6200, 2.2, 0.125, 0.28 * level, 0.004);
        this.inkWoodblock(t, 1.28, 0.85 * level);
        this.spawnTone(t, 'triangle', 2400, 920, 0.065, 0.085, 0.14 * level, 0.0012);
        this.spawnTone(t + 0.018, 'sine', 1680, 1180, 0.03, 0.055, 0.11 * level, 0.0012);
        break;
      case 'holdBend': {
        // Quick upward/downward guzheng flick snap modulated by Mandarin tone.
        const base = TONE_BASE_FREQ[tone];
        const startF = tone === 4 ? base * 1.28 : tone === 2 ? base * 0.78 : tone === 3 ? base * 0.88 : base * 0.96;
        const endF = tone === 4 ? base * 0.92 : tone === 2 ? base * 1.14 : tone === 3 ? base * 1.08 : base * 1.06;
        this.inkGuzheng(t, base * 1.0, 0.15, 0.2 * level);
        this.spawnFilteredTone(
          t,
          'sawtooth',
          startF,
          endF,
          0.055,
          0.11,
          0.14 * level,
          'lowpass',
          Math.min(7200, base * 6.5),
          2.1,
        );
        this.spawnNoise(t, 'bandpass', 3600, 3.0, 0.02, 0.08 * level);
        break;
      }
      case 'holdTip':
        // Crisp sparkling release flourish.
        this.inkGuzheng(t, 880, 0.2, 0.2 * level);
        this.inkGuzheng(t + 0.022, 1174.66, 0.24, 0.18 * level);
        this.spawnTone(t + 0.04, 'sine', 1760, 1760, 0.01, 0.26, 0.1 * level, 0.002);
        this.spawnSweptNoise(t, 'bandpass', 2600, 5600, 2.5, 0.09, 0.08 * level, 0.003);
        break;
      case 'chargeStart':
        // Soft rising ink-dip swell.
        this.spawnTone(t, 'sine', 196, 392, 0.24, 0.28, 0.16 * level, 0.12);
        this.spawnTone(t + 0.02, 'triangle', 293.66, 587.33, 0.22, 0.26, 0.09 * level, 0.11);
        this.spawnSweptNoise(t, 'bandpass', 520, 2200, 2.8, 0.24, 0.11 * level, 0.11);
        break;
      case 'chargeRelease':
        // Heavy resonant seal-thud.
        this.inkTaiko(t, 0.68 * level, 0.36);
        this.spawnTone(t, 'sine', 96, 40, 0.14, 0.34, 0.42 * level, 0.002);
        this.inkWoodblock(t, 0.72, 0.62 * level);
        this.spawnTone(t + 0.006, 'sine', 587.33, 587.33, 0.01, 0.38, 0.14 * level, 0.002);
        this.spawnTone(t + 0.012, 'sine', 880, 880, 0.01, 0.35, 0.1 * level, 0.002);
        break;
      case 'gliss':
        // Expressive erhu/vocal-like pitch-bending sweep modulated by tone.
        this.inkErhuGliss(t, tone, 0.26 * level);
        break;
      case 'corruptPurify': {
        // Sparkling crisp shatter-to-chime cleansing burst.
        this.spawnSweptNoise(t, 'highpass', 3200, 7400, 1.1, 0.11, 0.16 * level, 0.002);
        const notes = [880, 1174.66, 1318.51, 1760];
        notes.forEach((freq, idx) => {
          this.spawnTone(t + idx * 0.022, 'sine', freq, freq, 0.01, 0.32 - idx * 0.03, 0.12 * level, 0.002);
          this.spawnTone(t + idx * 0.022, 'triangle', freq * 2, freq * 2, 0.01, 0.16, 0.035 * level, 0.0015);
        });
        break;
      }
      case 'restFail':
        // Dull muted ink-blot thud (broke silence).
        this.spawnTone(t, 'sine', 132, 62, 0.09, 0.15, 0.34 * level, 0.002);
        this.spawnFilteredTone(t, 'triangle', 175, 112, 0.08, 0.13, 0.18 * level, 'lowpass', 340, 1.2);
        this.spawnNoise(t, 'lowpass', 480, 1.0, 0.075, 0.14 * level);
        break;
      case 'overdriveStart': {
        // Dramatic opera gong + sweeping ink whoosh.
        this.inkTaiko(t, 0.62 * level, 0.42);
        const partials: ReadonlyArray<[number, number, number]> = [
          [220.0, 0.16, 0.72],
          [329.63, 0.13, 0.66],
          [440.0, 0.15, 0.62],
          [659.25, 0.1, 0.56],
          [880.0, 0.11, 0.52],
          [1174.66, 0.08, 0.46],
        ];
        for (const [freq, gain, dur] of partials) {
          this.spawnTone(t, 'sine', freq, freq * 0.992, 0.35, dur, gain * level, 0.004);
        }
        this.spawnSweptNoise(t, 'bandpass', 600, 4800, 1.4, 0.44, 0.22 * level, 0.015);
        break;
      }
      case 'overdriveEnd': {
        // Gentle dissolving descending chime.
        const desc = [1174.66, 880, 659.25, 587.33];
        desc.forEach((freq, idx) => {
          this.spawnTone(t + idx * 0.045, 'sine', freq, freq, 0.01, 0.42, (0.11 - idx * 0.015) * level, 0.004);
        });
        this.spawnSweptNoise(t, 'bandpass', 3200, 900, 1.5, 0.28, 0.07 * level, 0.01);
        break;
      }
      case 'choice':
        // Decisive bamboo clapper + crisp jade chime click.
        this.inkWoodblock(t, 1.32, 0.72 * level);
        this.spawnTone(t + 0.012, 'sine', 1318.51, 1318.51, 0.01, 0.2, 0.15 * level, 0.0015);
        this.spawnTone(t + 0.024, 'sine', 1760, 1760, 0.01, 0.22, 0.09 * level, 0.0015);
        break;
      case 'duelClaim': {
        // Triumphant pentatonic bell/horn sting.
        this.inkTaiko(t, 0.55 * level, 0.34);
        const fanfare: ReadonlyArray<[number, number, number]> = [
          [0, 587.33, 0.26],
          [0.055, 880.0, 0.3],
          [0.11, 1174.66, 0.44],
        ];
        for (const [off, freq, dur] of fanfare) {
          this.spawnFilteredTone(t + off, 'sawtooth', freq * 0.5, freq * 0.5, 0.01, dur, 0.09 * level, 'lowpass', 2200, 1.2);
          this.spawnTone(t + off, 'sine', freq, freq, 0.01, dur, 0.16 * level, 0.002);
          this.spawnFmPing(t + off, freq, 2, 180, 0.05, dur, 0.08 * level);
        }
        break;
      }
      case 'interference':
        // Wet dark ink splash warning.
        this.spawnSweptNoise(t, 'bandpass', 2200, 520, 1.8, 0.22, 0.28 * level, 0.003);
        this.spawnSweptNoise(t + 0.03, 'bandpass', 1400, 380, 2.4, 0.18, 0.18 * level, 0.004);
        this.spawnTone(t, 'sine', 240, 95, 0.12, 0.18, 0.22 * level, 0.002);
        break;
      case 'seal':
        // Deep crisp vermilion stamp thump for result colophon.
        this.spawnTone(t, 'sine', 128, 44, 0.095, 0.26, 0.62 * level, 0.0015);
        this.spawnTone(t, 'triangle', 310, 118, 0.035, 0.075, 0.24 * level, 0.0012);
        this.spawnNoise(t, 'bandpass', 1150, 1.6, 0.038, 0.24 * level);
        this.spawnTone(t + 0.01, 'sine', 587.33, 587.33, 0.01, 0.32, 0.08 * level, 0.003);
        break;
    }
  }

  private playGlitch(
    kind: SfxKind,
    t: number,
    tone: ToneDirection,
    intensity: number,
  ): void {
    const level = clamp(0.65 + intensity * 0.35, 0.5, 1.25);
    switch (kind) {
      case 'tap':
        this.glitchClick(t, level);
        break;
      case 'accent':
        // Warm punch + crystalline starlight chime (no harsh saw buzz)
        this.spawnTone(t, 'sine', 160, 48, 0.085, 0.24, 0.54 * level, 0.0014);
        this.spawnTone(t, 'sine', 1174.66, 1174.66, 0.01, 0.24, 0.15 * level, 0.0015);
        this.spawnTone(t + 0.008, 'sine', 1760, 1760, 0.01, 0.22, 0.1 * level, 0.0015);
        this.spawnNoise(t, 'bandpass', 3800, 1.4, 0.08, 0.14 * level);
        break;
      case 'holdStart':
        this.glitchClick(t, 0.8 * level);
        this.spawnFmPing(t, 880, 2, 220, 0.055, 0.21, 0.18 * level);
        break;
      case 'holdTick':
        this.spawnTone(t, 'sine', 1567.98, 1760, 0.02, 0.044, 0.12 * level, 0.0015);
        this.spawnNoise(t, 'bandpass', 5600, 2.2, 0.018, 0.045 * level);
        break;
      case 'holdEnd':
        this.spawnTone(t, 'sine', 880, 1174.66, 0.036, 0.22, 0.17 * level, 0.0015);
        this.spawnTone(t + 0.014, 'sine', 1760, 1760, 0.01, 0.24, 0.11 * level, 0.0015);
        break;
      case 'mash': {
        const pitchMult = 1 + Math.max(0, intensity - 0.7) * 0.26;
        const mashLevel = clamp(0.7 + (intensity - 0.7) * 0.22, 0.65, 1.0);
        this.spawnTone(
          t,
          'triangle',
          1180 * pitchMult,
          1480 * pitchMult,
          0.022,
          0.044,
          0.26 * mashLevel,
          0.0012,
        );
        this.spawnTone(
          t,
          'sine',
          2240 * pitchMult,
          2480 * pitchMult,
          0.018,
          0.036,
          0.12 * mashLevel,
          0.0012,
        );
        this.spawnNoise(t, 'bandpass', Math.min(7200, 4200 * pitchMult), 2.4, 0.024, 0.12 * mashLevel);
        break;
      }
      case 'mashComplete': {
        this.spawnTone(t, 'sine', 172, 46, 0.09, 0.28, 0.52 * level, 0.0014);
        const chord = [587.33, 880, 1174.66, 1318.51, 1760];
        chord.forEach((freq, idx) => {
          const offset = idx * 0.018;
          this.spawnTone(t + offset, 'sine', freq, freq, 0.01, 0.42 - idx * 0.02, 0.11 * level, 0.002);
          this.spawnTone(t + offset, 'triangle', freq * 2, freq * 2, 0.01, 0.18, 0.035 * level, 0.0015);
        });
        this.spawnNoise(t, 'bandpass', 4800, 1.4, 0.14, 0.1 * level);
        break;
      }
      case 'tone':
        this.glitchToneBell(t, tone, 0.29 * level);
        break;
      case 'miss':
        this.spawnTone(t, 'sine', 130, 74, 0.065, 0.092, 0.22, 0.002);
        break;
      case 'ui':
        this.spawnTone(t, 'sine', 1318.51, 1318.51, 0.01, 0.078, 0.15, 0.0012);
        this.spawnTone(t + 0.014, 'sine', 1760, 1760, 0.01, 0.11, 0.1, 0.0012);
        break;

      // --- New mechanics (crystalline starry anime chimes) ---
      case 'fuse': {
        this.spawnTone(t, 'sine', 170, 50, 0.075, 0.24, 0.46 * level, 0.0014);
        const chord = [587.33, 880.0, 1174.66, 1760.0];
        chord.forEach((freq, idx) => {
          this.spawnTone(t + idx * 0.008, 'sine', freq, freq, 0.01, 0.34, 0.12 * level, 0.002);
        });
        this.spawnFmPing(t, 1174.66, 2, 260, 0.05, 0.24, 0.11 * level);
        break;
      }
      case 'split':
        this.spawnSweptNoise(t, 'bandpass', 5200, 1600, 2.2, 0.11, 0.2 * level, 0.002);
        this.spawnTone(t, 'triangle', 1960, 880, 0.045, 0.065, 0.18 * level, 0.0012);
        this.spawnTone(t + 0.02, 'sine', 1318.51, 1760, 0.035, 0.08, 0.14 * level, 0.0012);
        break;
      case 'holdBend': {
        const base = TONE_BASE_FREQ[tone];
        const startF = tone === 4 ? base * 1.3 : tone === 2 ? base * 0.78 : tone === 3 ? base * 0.88 : base * 0.96;
        const endF = tone === 4 ? base * 0.9 : tone === 2 ? base * 1.16 : tone === 3 ? base * 1.1 : base * 1.06;
        this.spawnTone(t, 'triangle', startF, endF, 0.048, 0.11, 0.16 * level, 0.0012);
        this.spawnTone(t, 'sine', startF * 2, endF * 2, 0.042, 0.09, 0.1 * level, 0.0012);
        break;
      }
      case 'holdTip':
        this.spawnFmPing(t, 1174.66, 2, 220, 0.045, 0.2, 0.14 * level);
        this.spawnTone(t + 0.018, 'sine', 1760, 2349.32, 0.045, 0.24, 0.12 * level, 0.0015);
        break;
      case 'chargeStart':
        this.spawnTone(t, 'triangle', 261.63, 523.25, 0.23, 0.26, 0.12 * level, 0.09);
        this.spawnTone(t, 'sine', 392, 880, 0.23, 0.26, 0.13 * level, 0.1);
        this.spawnSweptNoise(t, 'bandpass', 1200, 4800, 2.2, 0.22, 0.07 * level, 0.1);
        break;
      case 'chargeRelease':
        this.spawnTone(t, 'sine', 180, 44, 0.12, 0.34, 0.62 * level, 0.0014);
        this.spawnTone(t, 'sine', 587.33, 587.33, 0.01, 0.34, 0.14 * level, 0.002);
        this.spawnFmPing(t, 1174.66, 2, 280, 0.055, 0.26, 0.13 * level);
        break;
      case 'gliss':
        this.glitchSynthGliss(t, tone, 0.23 * level);
        break;
      case 'corruptPurify': {
        const chord = [1046.5, 1318.51, 1567.98, 2093.0];
        chord.forEach((freq, idx) => {
          this.spawnFmPing(t + idx * 0.02, freq, 2, 180, 0.04, 0.26 - idx * 0.02, 0.11 * level);
        });
        this.spawnSweptNoise(t, 'bandpass', 4200, 7800, 1.4, 0.11, 0.09 * level, 0.0015);
        break;
      }
      case 'restFail':
        this.spawnTone(t, 'triangle', 155, 92, 0.07, 0.14, 0.24 * level, 0.002);
        this.spawnTone(t + 0.04, 'sine', 112, 76, 0.06, 0.12, 0.18 * level, 0.002);
        break;
      case 'overdriveStart': {
        // Radiant anime Cut-in starlight chime fanfare + deep taiko impact!
        this.spawnTone(t, 'sine', 195, 44, 0.16, 0.52, 0.62 * level, 0.0015);
        const sparkle = [587.33, 880.0, 1174.66, 1318.51, 1760.0, 2349.32];
        sparkle.forEach((freq, idx) => {
          this.spawnTone(t + idx * 0.024, 'sine', freq, freq, 0.01, 0.62 - idx * 0.04, 0.11 * level, 0.002);
          this.spawnFmPing(t + idx * 0.024, freq, 2, 180, 0.05, 0.4, 0.06 * level);
        });
        this.spawnSweptNoise(t, 'bandpass', 1400, 6800, 1.4, 0.4, 0.15 * level, 0.012);
        break;
      }
      case 'overdriveEnd': {
        const desc = [1760, 1318.51, 1046.5, 880];
        desc.forEach((freq, idx) => {
          this.spawnFmPing(t + idx * 0.04, freq, 2, 120, 0.05, 0.34, (0.095 - idx * 0.012) * level);
        });
        this.spawnSweptNoise(t, 'bandpass', 4200, 1100, 1.6, 0.24, 0.055 * level, 0.008);
        break;
      }
      case 'choice':
        this.glitchClick(t, 0.82 * level);
        this.spawnTone(t + 0.01, 'sine', 1567.98, 2093.0, 0.03, 0.18, 0.14 * level, 0.0012);
        break;
      case 'duelClaim': {
        this.spawnTone(t, 'sine', 175, 48, 0.09, 0.28, 0.5 * level, 0.0015);
        const fanfare: ReadonlyArray<[number, number, number]> = [
          [0, 587.33, 0.24],
          [0.05, 880.0, 0.3],
          [0.1, 1174.66, 0.44],
        ];
        for (const [off, freq, dur] of fanfare) {
          this.spawnTone(t + off, 'sine', freq, freq, 0.01, dur, 0.15 * level, 0.002);
          this.spawnFmPing(t + off, freq, 2, 220, 0.05, dur, 0.1 * level);
        }
        break;
      }
      case 'interference':
        this.spawnNoise(t, 'bandpass', 2400, 1.6, 0.06, 0.2 * level);
        this.spawnTone(t, 'triangle', 520, 190, 0.05, 0.075, 0.15 * level, 0.0015);
        this.spawnTone(t + 0.055, 'triangle', 760, 260, 0.05, 0.08, 0.13 * level, 0.0015);
        break;
      case 'seal':
        this.spawnTone(t, 'sine', 150, 44, 0.09, 0.26, 0.58 * level, 0.0014);
        this.spawnTone(t, 'triangle', 360, 120, 0.03, 0.065, 0.18 * level, 0.0012);
        this.spawnNoise(t, 'bandpass', 2000, 1.5, 0.04, 0.14 * level);
        this.spawnFmPing(t + 0.008, 880, 2, 160, 0.04, 0.26, 0.09 * level);
        break;
    }
  }

  private inkWoodblock(t: number, pitch: number, level: number): void {
    this.spawnTone(
      t,
      'sine',
      820 * pitch,
      760 * pitch,
      0.02,
      0.068,
      0.4 * level,
      0.0012,
    );
    this.spawnTone(
      t,
      'triangle',
      1640 * pitch,
      1520 * pitch,
      0.018,
      0.045,
      0.17 * level,
      0.001,
    );
    this.spawnNoise(t, 'bandpass', 2650 * pitch, 3.0, 0.018, 0.11 * level);
  }

  private inkTaiko(t: number, gain: number, dur: number): void {
    this.spawnTone(t, 'sine', 145, 52, 0.11, dur, gain, 0.0018);
    this.spawnTone(t, 'triangle', 220, 78, 0.058, dur * 0.45, gain * 0.4, 0.0015);
    this.spawnNoise(t, 'bandpass', 920, 1.4, 0.036, gain * 0.3);
  }

  private inkGuzheng(t: number, freq: number, dur: number, gain: number): void {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const osc2Gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 1.003, t);
    osc2Gain.gain.setValueAtTime(0.32, t);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.6, t);
    filter.frequency.setValueAtTime(Math.min(7200, freq * 6), t);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 1.6),
      t + Math.min(0.18, dur * 0.7),
    );

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.0025);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    const stopAt = t + dur + 0.015;
    osc1.onended = () => disconnectNodes([osc1, osc2, osc2Gain, filter, env]);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  private inkGuzhengTone(t: number, tone: ToneDirection, gain: number): void {
    const base = TONE_BASE_FREQ[tone];
    const dur = 0.34;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const osc2Gain = this.ctx.createGain();
    const harmonic = this.ctx.createOscillator();
    const harmonicGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    harmonic.type = 'sine';
    scheduleToneContour(osc1.frequency, tone, t, 1);
    scheduleToneContour(osc2.frequency, tone, t, 1.003);
    scheduleToneContour(harmonic.frequency, tone, t, 2);

    osc2Gain.gain.setValueAtTime(0.36, t);
    harmonicGain.gain.setValueAtTime(0.24, t);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.9, t);
    filter.frequency.setValueAtTime(Math.min(8200, base * 7), t);
    filter.frequency.exponentialRampToValueAtTime(base * 1.9, t + 0.2);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.0025);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    const stopAt = t + dur + 0.02;
    osc1.onended = () =>
      disconnectNodes([osc1, osc2, osc2Gain, harmonic, harmonicGain, filter, env]);
    osc1.start(t);
    osc2.start(t);
    harmonic.start(t);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    harmonic.stop(stopAt);
  }

  private inkErhuGliss(t: number, tone: ToneDirection, gain: number): void {
    const dur = 0.28;
    const osc = this.ctx.createOscillator();
    const formant = this.ctx.createBiquadFilter();
    const lp = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    scheduleToneContour(osc.frequency, tone, t, 1, 1.15);

    formant.type = 'peaking';
    formant.frequency.setValueAtTime(1450, t);
    formant.Q.setValueAtTime(3.0, t);
    formant.gain.setValueAtTime(6.0, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3600, t);
    lp.Q.setValueAtTime(1.2, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(Math.max(EPS, gain), t + 0.022);
    env.gain.setValueAtTime(Math.max(EPS, gain * 0.88), t + 0.14);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(formant);
    formant.connect(lp);
    lp.connect(env);
    env.connect(this.sfxGain);

    osc.onended = () => disconnectNodes([osc, formant, lp, env]);
    osc.start(t);
    osc.stop(t + dur + 0.015);
  }

  private glitchSynthGliss(t: number, tone: ToneDirection, gain: number): void {
    const dur = 0.24;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'sawtooth';
    sub.type = 'triangle';
    scheduleToneContour(osc.frequency, tone, t, 1, 1.05);
    scheduleToneContour(sub.frequency, tone, t, 2, 1.05);
    subGain.gain.setValueAtTime(0.28, t);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(TONE_BASE_FREQ[tone] * 2.2, t);
    filter.frequency.exponentialRampToValueAtTime(TONE_BASE_FREQ[tone] * 3.8, t + 0.14);
    filter.Q.setValueAtTime(1.8, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(Math.max(EPS, gain), t + 0.008);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    const stopAt = t + dur + 0.015;
    osc.onended = () => disconnectNodes([osc, sub, subGain, filter, env]);
    osc.start(t);
    sub.start(t);
    osc.stop(stopAt);
    sub.stop(stopAt);
  }

  private glitchClick(t: number, level: number): void {
    // Crisp glassy anime celesta-pop tap (zero square-wave buzz)
    this.spawnTone(t, 'sine', 1280, 620, 0.018, 0.048, 0.34 * level, 0.001);
    this.spawnTone(t, 'triangle', 2349.32, 1760, 0.015, 0.034, 0.12 * level, 0.001);
    this.spawnNoise(t, 'bandpass', 4200, 2.2, 0.02, 0.12 * level);
  }

  private glitchToneBell(t: number, tone: ToneDirection, gain: number): void {
    const dur = 0.31;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const overtone = this.ctx.createOscillator();
    const overtoneGain = this.ctx.createGain();
    const env = this.ctx.createGain();

    carrier.type = 'sine';
    mod.type = 'sine';
    overtone.type = 'triangle';
    scheduleToneContour(carrier.frequency, tone, t, 1);
    scheduleToneContour(mod.frequency, tone, t, 2);
    scheduleToneContour(overtone.frequency, tone, t, 2);

    modGain.gain.setValueAtTime(TONE_BASE_FREQ[tone] * 0.9, t);
    modGain.gain.exponentialRampToValueAtTime(EPS, t + 0.095);

    overtoneGain.gain.setValueAtTime(0.18, t);
    overtoneGain.gain.exponentialRampToValueAtTime(EPS, t + 0.18);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(gain, t + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(this.sfxGain);

    const stopAt = t + dur + 0.02;
    carrier.onended = () =>
      disconnectNodes([carrier, mod, modGain, overtone, overtoneGain, env]);
    carrier.start(t);
    mod.start(t);
    overtone.start(t);
    carrier.stop(stopAt);
    mod.stop(stopAt);
    overtone.stop(stopAt);
  }

  private spawnTone(
    t: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    pitchDur: number,
    ampDur: number,
    peakGain: number,
    attackSec: number,
  ): void {
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const safeDur = Math.max(0.008, ampDur);
    const safeAttack = Math.min(Math.max(0.0008, attackSec), safeDur * 0.8);

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t);
    if (Math.abs(endFreq - startFreq) > 0.01) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        t + Math.max(0.002, pitchDur),
      );
    }

    const safePeak = Math.max(EPS, peakGain);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(safePeak, t + safeAttack);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    osc.connect(env);
    env.connect(this.sfxGain);

    osc.onended = () => disconnectNodes([osc, env]);
    osc.start(t);
    osc.stop(t + safeDur + 0.012);
  }

  private spawnFilteredTone(
    t: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    pitchDur: number,
    ampDur: number,
    peakGain: number,
    filterType: BiquadFilterType,
    cutoff: number,
    q: number,
  ): void {
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const safeDur = Math.max(0.008, ampDur);

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t);
    if (Math.abs(endFreq - startFreq) > 0.01) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        t + Math.max(0.002, pitchDur),
      );
    }

    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, cutoff), t);
    filter.Q.setValueAtTime(q, t);

    const safePeak = Math.max(EPS, peakGain);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(safePeak, t + 0.0015);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    osc.onended = () => disconnectNodes([osc, filter, env]);
    osc.start(t);
    osc.stop(t + safeDur + 0.012);
  }

  private spawnFmPing(
    t: number,
    carrierFreq: number,
    modRatio: number,
    modDepth: number,
    modDur: number,
    ampDur: number,
    peakGain: number,
  ): void {
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const env = this.ctx.createGain();
    const safeDur = Math.max(0.01, ampDur);

    carrier.type = 'sine';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(Math.max(20, carrierFreq), t);
    mod.frequency.setValueAtTime(Math.max(20, carrierFreq * modRatio), t);

    modGain.gain.setValueAtTime(Math.max(EPS, modDepth), t);
    modGain.gain.exponentialRampToValueAtTime(EPS, t + Math.max(0.004, modDur));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(Math.max(EPS, peakGain), t + 0.0015);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(this.sfxGain);

    const stopAt = t + safeDur + 0.012;
    carrier.onended = () => disconnectNodes([carrier, mod, modGain, env]);
    carrier.start(t);
    mod.start(t);
    carrier.stop(stopAt);
    mod.stop(stopAt);
  }

  private spawnNoise(
    t: number,
    filterType: BiquadFilterType,
    cutoff: number,
    q: number,
    dur: number,
    peakGain: number,
  ): void {
    this.spawnSweptNoise(t, filterType, cutoff, cutoff, q, dur, peakGain, 0.001);
  }

  private spawnSweptNoise(
    t: number,
    filterType: BiquadFilterType,
    startCutoff: number,
    endCutoff: number,
    q: number,
    dur: number,
    peakGain: number,
    attackSec = 0.002,
  ): void {
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const safeDur = Math.max(0.008, dur);
    const safeAttack = Math.min(Math.max(0.0008, attackSec), safeDur * 0.8);

    source.buffer = this.noiseBuffer;
    source.loop = true;

    // Advance offset across the reused buffer so rapid hits avoid phase flamming.
    const offset = this.noiseCursor;
    this.noiseCursor = (this.noiseCursor + 0.073) % (NOISE_DURATION_SEC - 0.05);

    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, startCutoff), t);
    if (Math.abs(endCutoff - startCutoff) > 1) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endCutoff), t + safeDur);
    }
    filter.Q.setValueAtTime(q, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(Math.max(EPS, peakGain), t + safeAttack);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    source.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);

    source.onended = () => disconnectNodes([source, filter, env]);
    source.start(t, offset, safeDur + 0.015);
  }
}
