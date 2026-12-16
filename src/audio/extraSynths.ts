import type { ThemeId } from '../chart/types';

export type ExtraSynthTrackId = 'chixia' | 'saibo';
export type SynthTrackId = 'moren' | ExtraSynthTrackId;

export interface SynthSectionMarker {
  readonly bar: number;
  readonly beat: number;
  readonly timeMs: number;
  readonly label: string;
}

export interface SynthTrackSpec {
  readonly id: SynthTrackId;
  readonly title: string;
  readonly subtitle: string;
  readonly bpm: number;
  readonly bars: number;
  readonly durationMs: number;
  readonly musicDurationMs: number;
  readonly tailMs: number;
  readonly initialTheme: ThemeId;
  readonly key: string;
  readonly sections: readonly SynthSectionMarker[];
}

const EPS = 0.0001;

const CHIXIA_BPM = 112;
const CHIXIA_BEAT_SEC = 60 / CHIXIA_BPM;
const CHIXIA_BAR_SEC = CHIXIA_BEAT_SEC * 4;
const CHIXIA_DURATION_SEC = 52.5; // 24 bars (51.429s) + 1.071s tail
const CHIXIA_MUSIC_MS = Math.round(24 * CHIXIA_BAR_SEC * 1000); // 51429

const SAIBO_BPM = 142;
const SAIBO_BEAT_SEC = 60 / SAIBO_BPM;
const SAIBO_BAR_SEC = SAIBO_BEAT_SEC * 4;
const SAIBO_DURATION_SEC = 41.6; // 24 bars (40.563s) + 1.037s tail
const SAIBO_MUSIC_MS = Math.round(24 * SAIBO_BAR_SEC * 1000); // 40563

export const EXTRA_SYNTH_SPECS: Record<ExtraSynthTrackId, SynthTrackSpec> = {
  chixia: {
    id: 'chixia',
    title: '赤霞戏梦',
    subtitle: '戏腔国风 · 112 BPM',
    bpm: CHIXIA_BPM,
    bars: 24,
    durationMs: Math.round(CHIXIA_DURATION_SEC * 1000),
    musicDurationMs: CHIXIA_MUSIC_MS,
    tailMs: Math.round(CHIXIA_DURATION_SEC * 1000) - CHIXIA_MUSIC_MS,
    initialTheme: 'ink',
    key: 'Em pentatonic',
    sections: [
      { bar: 1, beat: 0, timeMs: 0, label: '序·幕启红妆' },
      { bar: 5, beat: 16, timeMs: Math.round(16 * CHIXIA_BEAT_SEC * 1000), label: '主歌·水袖流云' },
      { bar: 9, beat: 32, timeMs: Math.round(32 * CHIXIA_BEAT_SEC * 1000), label: '过门·骤鼓催妆' },
      { bar: 13, beat: 48, timeMs: Math.round(48 * CHIXIA_BEAT_SEC * 1000), label: '副歌·赤霞惊梦' },
      { bar: 17, beat: 64, timeMs: Math.round(64 * CHIXIA_BEAT_SEC * 1000), label: '高潮·绛纱翻浪' },
      { bar: 21, beat: 80, timeMs: Math.round(80 * CHIXIA_BEAT_SEC * 1000), label: '尾声·残灯散席' },
    ],
  },
  saibo: {
    id: 'saibo',
    title: '赛博残卷',
    subtitle: '电墨疾行 · 142 BPM',
    bpm: SAIBO_BPM,
    bars: 24,
    durationMs: Math.round(SAIBO_DURATION_SEC * 1000),
    musicDurationMs: SAIBO_MUSIC_MS,
    tailMs: Math.round(SAIBO_DURATION_SEC * 1000) - SAIBO_MUSIC_MS,
    initialTheme: 'glitch',
    key: 'F#m pentatonic',
    sections: [
      { bar: 1, beat: 0, timeMs: 0, label: '序·断码浮光' },
      { bar: 5, beat: 16, timeMs: Math.round(16 * SAIBO_BEAT_SEC * 1000), label: '蓄·电墨奔涌' },
      { bar: 9, beat: 32, timeMs: Math.round(32 * SAIBO_BEAT_SEC * 1000), label: '落·赛博残卷' },
      { bar: 13, beat: 48, timeMs: Math.round(48 * SAIBO_BEAT_SEC * 1000), label: '隙·静默残页' },
      { bar: 15, beat: 56, timeMs: Math.round(56 * SAIBO_BEAT_SEC * 1000), label: '聚·雷纹重构' },
      { bar: 17, beat: 64, timeMs: Math.round(64 * SAIBO_BEAT_SEC * 1000), label: '爆·千字崩裂' },
      { bar: 21, beat: 80, timeMs: Math.round(80 * SAIBO_BEAT_SEC * 1000), label: '收·余烬回响' },
      { bar: 23, beat: 88, timeMs: Math.round(88 * SAIBO_BEAT_SEC * 1000), label: '终·归档封卷' },
    ],
  },
};

export const SYNTH_TRACK_SPECS: Record<SynthTrackId, SynthTrackSpec> = {
  moren: {
    id: 'moren',
    title: '墨刃惊鸿',
    subtitle: '水墨电音 · 128 BPM',
    bpm: 128,
    bars: 24,
    durationMs: 46000,
    musicDurationMs: 45000,
    tailMs: 1000,
    initialTheme: 'ink',
    key: 'Dm pentatonic',
    sections: [
      { bar: 1, beat: 0, timeMs: 0, label: '序·墨卷初开' },
      { bar: 5, beat: 16, timeMs: 7500, label: '主歌·字落生花' },
      { bar: 9, beat: 32, timeMs: 15000, label: '疾言·声律破空' },
      { bar: 13, beat: 48, timeMs: 22500, label: '副歌·霓虹惊鸿' },
      { bar: 17, beat: 64, timeMs: 30000, label: '高潮·裂墨焚光' },
      { bar: 21, beat: 80, timeMs: 37500, label: '尾声·电雨残章' },
      { bar: 23, beat: 88, timeMs: 41250, label: '终章·落印余韵' },
    ],
  },
  chixia: EXTRA_SYNTH_SPECS.chixia,
  saibo: EXTRA_SYNTH_SPECS.saibo,
};

function clampSampleRate(sampleRate: number): number {
  return Math.round(
    Math.max(22050, Math.min(96000, Number.isFinite(sampleRate) ? sampleRate : 44100)),
  );
}

function getOfflineAudioContextCtor(): typeof OfflineAudioContext {
  const g = globalThis as typeof globalThis & {
    webkitOfflineAudioContext?: typeof OfflineAudioContext;
  };
  const Ctor = g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
  if (!Ctor) {
    throw new Error('当前浏览器不支持 OfflineAudioContext');
  }
  return Ctor;
}

function createNoiseBuffer(
  ctx: BaseAudioContext,
  seconds: number,
  initialSeed: number,
): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = initialSeed;
  for (let i = 0; i < length; i += 1) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = (seed / 0x100000000) * 2;
  }
  return buffer;
}

function createReverbImpulse(
  ctx: BaseAudioContext,
  seconds: number,
  decayPow: number,
  initialSeed: number,
): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds);
  const preDelaySamples = Math.floor(ctx.sampleRate * 0.014);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = initialSeed;
  const nextRand = (): number => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed / 0x100000000) * 2;
  };

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const progress = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const decay = Math.pow(1 - progress, decayPow);
      const damp = 0.2 + (1 - progress) * 0.44;
      lp += damp * (nextRand() - lp);
      data[i] = lp * decay;
    }
  }
  return buffer;
}

function createSoftClipCurve(drive: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

/**
 * Synthesizes an additional procedural stereo track ('chixia' or 'saibo')
 * using OfflineAudioContext, matching the pattern of synthesizeDemoTrack().
 */
export async function synthesizeExtraTrack(
  trackId: ExtraSynthTrackId,
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const sr = clampSampleRate(sampleRate);
  if (trackId === 'chixia') {
    return synthesizeChixia(sr);
  }
  return synthesizeSaibo(sr);
}

/**
 * Convenience wrapper matching a context-first signature.
 */
export function renderExtraSynthBuffer(
  ctx: Pick<BaseAudioContext, 'sampleRate'>,
  trackId: ExtraSynthTrackId,
): Promise<AudioBuffer> {
  return synthesizeExtraTrack(trackId, ctx.sampleRate);
}

// =============================================================================
// Track 1: 《赤霞戏梦》 — 112 BPM, 24 bars (51.429s) + 1.071s tail = 52.5s
// Key: E minor / E 羽 pentatonic (E, G, A, B, D)
// =============================================================================

const CE = {
  E2: 82.41,
  G2: 98.0,
  A2: 110.0,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  Fs3: 185.0,
  G3: 196.0,
  A3: 220.0,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  Ds4: 311.13,
  E4: 329.63,
  Fs4: 369.99,
  G4: 392.0,
  A4: 440.0,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  G5: 783.99,
  A5: 880.0,
  B5: 987.77,
  D6: 1174.66,
  E6: 1318.51,
} as const;

type ChixiaChordName = 'Em' | 'C' | 'G' | 'D' | 'Am' | 'Bm';

interface ChixiaChordSpec {
  bass: number;
  bassOct: number;
  pad: readonly [number, number, number];
  arp: readonly number[];
}

const CHIXIA_CHORDS: Record<ChixiaChordName, ChixiaChordSpec> = {
  Em: { bass: CE.E2, bassOct: CE.E3, pad: [CE.E4, CE.G4, CE.B4], arp: [CE.E4, CE.G4, CE.B4, CE.D5, CE.E5, CE.G5] },
  C: { bass: CE.C3, bassOct: CE.C4, pad: [CE.E4, CE.G4, CE.C5], arp: [CE.E4, CE.G4, CE.A4, CE.B4, CE.D5, CE.E5] },
  G: { bass: CE.G2, bassOct: CE.G3, pad: [CE.D4, CE.G4, CE.B4], arp: [CE.D4, CE.G4, CE.B4, CE.D5, CE.G5, CE.B5] },
  D: { bass: CE.D3, bassOct: CE.D4, pad: [CE.D4, CE.Fs4, CE.A4], arp: [CE.D4, CE.E4, CE.A4, CE.B4, CE.D5, CE.Fs5] },
  Am: { bass: CE.A2, bassOct: CE.A3, pad: [CE.E4, CE.A4, CE.C5], arp: [CE.E4, CE.A4, CE.B4, CE.D5, CE.E5, CE.A5] },
  Bm: { bass: CE.B2, bassOct: CE.B3, pad: [CE.D4, CE.Fs4, CE.B4], arp: [CE.D4, CE.Fs4, CE.B4, CE.D5, CE.E5, CE.B5] },
};

interface ErhuNote {
  readonly b: number;
  readonly freq: number;
  readonly dur: number;
  readonly scoop?: number; // frequency multiplier at onset (e.g. 0.89 for upward 戏腔 slide)
  readonly glide?: boolean; // portamento from previous note
  readonly tailDip?: number; // subtle turn at note release
}

async function synthesizeChixia(sr: number): Promise<AudioBuffer> {
  const OfflineCtor = getOfflineAudioContextCtor();
  const durTotal = CHIXIA_DURATION_SEC;
  const ctx = new OfflineCtor(2, Math.ceil(durTotal * sr), sr);
  const beat = (b: number): number => b * CHIXIA_BEAT_SEC;

  const noiseBuffer = createNoiseBuffer(ctx, 1.8, 0x3b81d4a7);

  const dryBus = ctx.createGain();
  dryBus.gain.setValueAtTime(1.0, 0);

  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.32, 0);

  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, 1.15, 2.5, 0x6a94c123);

  const revHp = ctx.createBiquadFilter();
  revHp.type = 'highpass';
  revHp.frequency.setValueAtTime(240, 0);

  const revLp = ctx.createBiquadFilter();
  revLp.type = 'lowpass';
  revLp.frequency.setValueAtTime(4800, 0);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-11, 0);
  compressor.knee.setValueAtTime(12, 0);
  compressor.ratio.setValueAtTime(3.6, 0);
  compressor.attack.setValueAtTime(0.005, 0);
  compressor.release.setValueAtTime(0.16, 0);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.84, 0);
  master.gain.setValueAtTime(0.84, durTotal - 0.95);
  master.gain.linearRampToValueAtTime(0.0, durTotal - 0.04);

  dryBus.connect(compressor);
  reverbSend.connect(convolver);
  convolver.connect(revHp);
  revHp.connect(revLp);
  revLp.connect(compressor);
  compressor.connect(master);
  master.connect(ctx.destination);

  let noiseIdx = 0;
  const nextNoise = (): number => {
    const off = (noiseIdx * 0.149) % 1.25;
    noiseIdx += 1;
    return off;
  };

  const makePan = (pan: number): StereoPannerNode => {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, 0);
    return p;
  };

  const sendTo = (node: AudioNode, rev: number): void => {
    node.connect(dryBus);
    if (rev > 0) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(rev, 0);
      node.connect(g);
      g.connect(reverbSend);
    }
  };

  const playGuzheng = (t: number, freq: number, dur: number, vol: number, pan = 0, rev = 0.44): void => {
    if (t >= durTotal - 0.05) return;
    const safeDur = Math.max(0.04, Math.min(dur, durTotal - t - 0.02));
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const o2g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePan(pan);

    o1.type = 'triangle';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 1.0025, t);
    o2g.gain.setValueAtTime(0.3, t);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.5, t);
    lp.frequency.setValueAtTime(Math.min(8200, freq * 6.8), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(380, freq * 1.5), t + Math.min(0.28, safeDur * 0.55));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.0025);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o1.connect(lp);
    o2.connect(o2g);
    o2g.connect(lp);
    lp.connect(env);
    env.connect(panner);
    sendTo(panner, rev);

    const stopAt = Math.min(durTotal, t + safeDur + 0.02);
    o1.start(t);
    o2.start(t);
    o1.stop(stopAt);
    o2.stop(stopAt);
  };

  const playErhu = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    fromFreq: number | null,
    scoop = 1,
    tailDip = 1,
    pan = 0.04,
    bright = false,
  ): void => {
    if (t >= durTotal - 0.06 || dur < 0.04) return;
    const safeDur = Math.min(dur, durTotal - t - 0.025);
    const saw = ctx.createOscillator();
    const tri = ctx.createOscillator();
    const triG = ctx.createGain();
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePan(pan);

    saw.type = 'sawtooth';
    tri.type = 'triangle';
    triG.gain.setValueAtTime(0.28, t);

    const startF = fromFreq !== null ? fromFreq : freq * scoop;
    const slideDur = Math.min(safeDur * 0.34, fromFreq !== null ? 0.075 : 0.058);
    if (Math.abs(startF - freq) > 0.8 && slideDur >= 0.01) {
      saw.frequency.setValueAtTime(startF, t);
      saw.frequency.exponentialRampToValueAtTime(freq, t + slideDur);
      tri.frequency.setValueAtTime(startF * 2, t);
      tri.frequency.exponentialRampToValueAtTime(freq * 2, t + slideDur);
    } else {
      saw.frequency.setValueAtTime(freq, t);
      tri.frequency.setValueAtTime(freq * 2, t);
    }

    if (tailDip !== 1 && safeDur > 0.24) {
      const dipStart = t + safeDur - 0.095;
      saw.frequency.setValueAtTime(freq, dipStart);
      saw.frequency.exponentialRampToValueAtTime(freq * tailDip, t + safeDur - 0.01);
      tri.frequency.setValueAtTime(freq * 2, dipStart);
      tri.frequency.exponentialRampToValueAtTime(freq * 2 * tailDip, t + safeDur - 0.01);
    }

    // Expressive singing erhu/jinghu vibrato.
    let lfo: OscillatorNode | null = null;
    if (safeDur >= 0.22) {
      lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(bright ? 6.1 : 5.5, t);
      const vibDelay = Math.min(0.09, safeDur * 0.25);
      lfoG.gain.setValueAtTime(0, t + vibDelay);
      lfoG.gain.linearRampToValueAtTime(freq * (bright ? 0.011 : 0.0085), t + Math.min(0.28, safeDur * 0.65));
      lfo.connect(lfoG);
      lfoG.connect(saw.frequency);
    }

    // Twin nasal singing formants characteristic of erhu / Chinese opera jinghu.
    f1.type = 'peaking';
    f1.frequency.setValueAtTime(bright ? 1420 : 1120, t);
    f1.Q.setValueAtTime(3.0, t);
    f1.gain.setValueAtTime(bright ? 6.5 : 5.2, t);

    f2.type = 'peaking';
    f2.frequency.setValueAtTime(bright ? 2950 : 2450, t);
    f2.Q.setValueAtTime(3.2, t);
    f2.gain.setValueAtTime(bright ? 4.8 : 3.4, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright ? 5200 : 3900, t);
    lp.Q.setValueAtTime(1.1, t);

    const attack = Math.min(0.042, safeDur * 0.22);
    const relStart = Math.max(t + attack + 0.005, t + safeDur - Math.min(0.085, safeDur * 0.28));
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + attack);
    env.gain.setValueAtTime(vol * 0.92, relStart);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    saw.connect(f1);
    tri.connect(triG);
    triG.connect(f1);
    f1.connect(f2);
    f2.connect(lp);
    lp.connect(env);
    env.connect(panner);
    sendTo(panner, 0.48);

    // Subtle bow-hair rosin breath.
    const rosin = ctx.createBufferSource();
    rosin.buffer = noiseBuffer;
    rosin.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(bright ? 3400 : 2700, t);
    bp.Q.setValueAtTime(5.0, t);
    const rEnv = ctx.createGain();
    rEnv.gain.setValueAtTime(EPS, t);
    rEnv.gain.linearRampToValueAtTime(vol * 0.08, t + attack);
    rEnv.gain.exponentialRampToValueAtTime(EPS, t + safeDur);
    rosin.connect(bp);
    bp.connect(rEnv);
    rEnv.connect(panner);

    const stopAt = Math.min(durTotal, t + safeDur + 0.025);
    saw.start(t);
    tri.start(t);
    rosin.start(t, nextNoise());
    saw.stop(stopAt);
    tri.stop(stopAt);
    rosin.stop(stopAt);
    if (lfo) {
      lfo.start(t);
      lfo.stop(stopAt);
    }
  };

  const playXiaoPad = (t: number, freq: number, dur: number, vol: number, pan = -0.25): void => {
    if (t >= durTotal - 0.06) return;
    const safeDur = Math.max(0.1, Math.min(dur, durTotal - t - 0.02));
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    const env = ctx.createGain();
    const panner = makePan(pan);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(4.8, t);
    lfoG.gain.setValueAtTime(0, t);
    lfoG.gain.linearRampToValueAtTime(freq * 0.006, t + Math.min(0.45, safeDur * 0.4));
    lfo.connect(lfoG);
    lfoG.connect(osc.frequency);

    const atk = Math.min(0.28, safeDur * 0.3);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + atk);
    env.gain.setValueAtTime(vol, Math.max(t + atk + 0.01, t + safeDur - 0.35));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    osc.connect(env);
    env.connect(panner);
    sendTo(panner, 0.58);

    const stopAt = Math.min(durTotal, t + safeDur + 0.025);
    osc.start(t);
    lfo.start(t);
    osc.stop(stopAt);
    lfo.stop(stopAt);
  };

  const playStringPad = (t: number, freqs: readonly number[], dur: number, vol: number, cutoff: number): void => {
    if (t >= durTotal - 0.06) return;
    const safeDur = Math.max(0.12, Math.min(dur, durTotal - t - 0.02));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cutoff * 0.72, t);
    lp.frequency.linearRampToValueAtTime(cutoff, t + safeDur * 0.7);
    lp.Q.setValueAtTime(0.8, t);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(220, t);

    const env = ctx.createGain();
    const atk = Math.min(0.18, safeDur * 0.2);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + atk);
    env.gain.setValueAtTime(vol * 0.92, Math.max(t + atk + 0.01, t + safeDur - 0.22));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    lp.connect(hp);
    hp.connect(env);
    sendTo(env, 0.52);

    const stopAt = Math.min(durTotal, t + safeDur + 0.025);
    for (const f of freqs) {
      for (const [det, pan] of [[-9, -0.45], [9, 0.45]] as const) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t);
        osc.detune.setValueAtTime(det, t);
        const p = makePan(pan);
        osc.connect(p);
        p.connect(lp);
        osc.start(t);
        osc.stop(stopAt);
      }
    }
  };

  const playWarmBass = (t: number, freq: number, dur: number, vol: number): void => {
    if (t >= durTotal - 0.05) return;
    const safeDur = Math.max(0.05, Math.min(dur, durTotal - t - 0.02));
    const o = ctx.createOscillator();
    const tri = ctx.createOscillator();
    const triG = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    o.type = 'sine';
    tri.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    tri.frequency.setValueAtTime(freq * 2, t);
    triG.gain.setValueAtTime(0.22, t);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.01);
    env.gain.setValueAtTime(vol * 0.9, Math.max(t + 0.015, t + safeDur - 0.06));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o.connect(lp);
    tri.connect(triG);
    triG.connect(lp);
    lp.connect(env);
    env.connect(dryBus);

    const stopAt = Math.min(durTotal, t + safeDur + 0.02);
    o.start(t);
    tri.start(t);
    o.stop(stopAt);
    tri.stop(stopAt);
  };

  // 板鼓 (Bangu) — crisp high Peking opera single-head drum.
  const playBangu = (t: number, vol: number, accent = false, pan = 0.2): void => {
    if (t >= durTotal - 0.04) return;
    const base = accent ? 1680 : 1420;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const panner = makePan(pan);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, t + 0.024);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.001);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.042);
    osc.connect(env);
    env.connect(panner);
    sendTo(panner, 0.16);
    osc.start(t);
    osc.stop(Math.min(durTotal, t + 0.05));

    const crack = ctx.createBufferSource();
    crack.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(accent ? 3800 : 3200, t);
    bp.Q.setValueAtTime(4.2, t);
    const cEnv = ctx.createGain();
    cEnv.gain.setValueAtTime(EPS, t);
    cEnv.gain.linearRampToValueAtTime(vol * 0.55, t + 0.0008);
    cEnv.gain.exponentialRampToValueAtTime(EPS, t + 0.024);
    crack.connect(bp);
    bp.connect(cEnv);
    cEnv.connect(panner);
    crack.start(t, nextNoise(), 0.032);
  };

  // 檀板 (Clapper) — sharp twin hardwood snap.
  const playClapper = (t: number, vol: number, pan = -0.22): void => {
    if (t >= durTotal - 0.04) return;
    const panner = makePan(pan);
    sendTo(panner, 0.18);
    for (const [f, a] of [[1280, 0.55], [2160, 0.32]] as const) {
      const o = ctx.createOscillator();
      const e = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * 1.05, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.015);
      e.gain.setValueAtTime(EPS, t);
      e.gain.linearRampToValueAtTime(vol * a, t + 0.001);
      e.gain.exponentialRampToValueAtTime(EPS, t + 0.036);
      o.connect(e);
      e.connect(panner);
      o.start(t);
      o.stop(Math.min(durTotal, t + 0.045));
    }
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600, t);
    bp.Q.setValueAtTime(3.0, t);
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(EPS, t);
    ne.gain.linearRampToValueAtTime(vol * 0.42, t + 0.001);
    ne.gain.exponentialRampToValueAtTime(EPS, t + 0.022);
    n.connect(bp);
    bp.connect(ne);
    ne.connect(panner);
    n.start(t, nextNoise(), 0.03);
  };

  // 堂鼓 (Tanggu) — resonant Chinese opera war/stage drum.
  const playTanggu = (t: number, vol: number, pitch = 1): void => {
    if (t >= durTotal - 0.04) return;
    const o = ctx.createOscillator();
    const e = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(152 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(52 * pitch, t + 0.125);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.0018);
    e.gain.exponentialRampToValueAtTime(EPS, t + 0.34);
    o.connect(e);
    sendTo(e, 0.2);
    o.start(t);
    o.stop(Math.min(durTotal, t + 0.36));

    const slap = ctx.createBufferSource();
    slap.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(840 * pitch, t);
    bp.Q.setValueAtTime(1.5, t);
    const se = ctx.createGain();
    se.gain.setValueAtTime(EPS, t);
    se.gain.linearRampToValueAtTime(vol * 0.28, t + 0.0015);
    se.gain.exponentialRampToValueAtTime(EPS, t + 0.044);
    slap.connect(bp);
    bp.connect(se);
    se.connect(dryBus);
    slap.start(t, nextNoise(), 0.055);
  };

  // 小锣 (rising shimmer) / 大锣 (dramatic downward bend).
  const playOperaGong = (t: number, kind: 'xiao' | 'da', vol: number, pan = 0): void => {
    if (t >= durTotal - 0.08) return;
    const panner = makePan(pan);
    sendTo(panner, 0.56);
    const isXiao = kind === 'xiao';
    const partials: ReadonlyArray<[number, number, number]> = isXiao
      ? [[495, 0.28, 0.85], [712, 0.22, 0.72], [1045, 0.14, 0.58], [1480, 0.09, 0.45]]
      : [[CE.E3, 0.32, 2.2], [244, 0.25, 1.9], [358, 0.18, 1.6], [516, 0.14, 1.3], [760, 0.09, 1.05]];
    const bend = isXiao ? 1.075 : 0.925;
    for (const [f, amp, d] of partials) {
      const safeD = Math.min(d, durTotal - t - 0.03);
      if (safeD < 0.05) continue;
      const o = ctx.createOscillator();
      const e = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * bend, t + safeD * 0.75);
      e.gain.setValueAtTime(EPS, t);
      e.gain.linearRampToValueAtTime(vol * amp, t + 0.006);
      e.gain.exponentialRampToValueAtTime(EPS, t + safeD);
      o.connect(e);
      e.connect(panner);
      o.start(t);
      o.stop(Math.min(durTotal, t + safeD + 0.02));
    }
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    n.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isXiao ? 3200 : 2100, t);
    bp.Q.setValueAtTime(1.3, t);
    const nDur = Math.min(isXiao ? 0.55 : 1.25, durTotal - t - 0.03);
    if (nDur > 0.04) {
      const ne = ctx.createGain();
      ne.gain.setValueAtTime(EPS, t);
      ne.gain.linearRampToValueAtTime(vol * (isXiao ? 0.18 : 0.26), t + 0.01);
      ne.gain.exponentialRampToValueAtTime(EPS, t + nDur);
      n.connect(bp);
      bp.connect(ne);
      ne.connect(panner);
      n.start(t, nextNoise());
      n.stop(Math.min(durTotal, t + nDur + 0.02));
    }
  };

  // --- Arrangement ---

  // 1. Bars 1–4 (beats 0–16): 序·幕启红妆
  const introChords: readonly ChixiaChordName[] = ['Em', 'C', 'G', 'D'];
  introChords.forEach((name, i) => {
    const chord = CHIXIA_CHORDS[name];
    const b0 = i * 4;
    const pat = [0, 1, 2, 4, 3, 2, 4, 5];
    pat.forEach((idx, s) => {
      playGuzheng(beat(b0 + s * 0.5), chord.arp[idx % chord.arp.length]!, 0.9, 0.14, -0.35 + (s / 7) * 0.7, 0.5);
    });
    playWarmBass(beat(b0), chord.bass, CHIXIA_BAR_SEC * 0.94, 0.18);
    playTanggu(beat(b0), 0.3, 0.96);
    playClapper(beat(b0 + 2), 0.16, -0.2);
    if (i === 1 || i === 3) {
      playOperaGong(beat(b0 + 3), 'xiao', 0.15, 0.28);
    }
  });
  // Signature opera bangu pickup at bar 4 beat 4.
  playBangu(beat(15.0), 0.18, false, 0.18);
  playBangu(beat(15.5), 0.22, true, 0.18);
  playBangu(beat(15.75), 0.2, false, 0.18);
  playXiaoPad(beat(0), CE.B4, beat(3.8), 0.09, -0.22);
  playXiaoPad(beat(4), CE.G4, beat(3.8), 0.09, -0.22);
  playXiaoPad(beat(8), CE.D5, beat(3.8), 0.085, 0.22);
  playXiaoPad(beat(12), CE.B4, beat(3.8), 0.085, 0.22);

  // 2. Bars 5–8 (beats 16–32): 主歌·水袖流云
  const verseChords: readonly ChixiaChordName[] = ['Em', 'C', 'D', 'Em'];
  verseChords.forEach((name, i) => {
    const chord = CHIXIA_CHORDS[name];
    const b0 = (4 + i) * 4;
    playTanggu(beat(b0), 0.4, 1.0);
    playTanggu(beat(b0 + 2), 0.32, 1.06);
    playTanggu(beat(b0 + 3.5), 0.22, 1.12);
    playBangu(beat(b0 + 1), 0.2, false, 0.22);
    playBangu(beat(b0 + 2.5), 0.17, false, 0.22);
    playClapper(beat(b0 + 3), 0.22, -0.22);
    playWarmBass(beat(b0), chord.bass, beat(2.0), 0.24);
    playWarmBass(beat(b0 + 2.0), chord.bass, beat(1.5), 0.2);
    playWarmBass(beat(b0 + 3.5), chord.bassOct, beat(0.5), 0.14);
    for (let s = 0; s < 8; s += 1) {
      const f = chord.arp[(s * 2) % chord.arp.length]!;
      playGuzheng(beat(b0 + s * 0.5), f, 0.42, 0.095, s % 2 === 0 ? -0.4 : 0.4, 0.36);
    }
  });
  const verseErhu: readonly ErhuNote[] = [
    { b: 16, freq: CE.E5, dur: 1.0, scoop: 0.89 },
    { b: 17, freq: CE.G5, dur: 0.75, glide: true },
    { b: 17.75, freq: CE.A5, dur: 0.75, glide: true },
    { b: 18.5, freq: CE.G5, dur: 0.5 },
    { b: 19, freq: CE.E5, dur: 1.0, tailDip: 0.94 },
    { b: 20, freq: CE.G5, dur: 1.0, scoop: 0.91 },
    { b: 21, freq: CE.E5, dur: 0.5, glide: true },
    { b: 21.5, freq: CE.D5, dur: 1.0, glide: true },
    { b: 22.5, freq: CE.E5, dur: 0.5 },
    { b: 23, freq: CE.G5, dur: 0.95 },
    { b: 24, freq: CE.A5, dur: 1.25, scoop: 0.89 },
    { b: 25.25, freq: CE.G5, dur: 0.75, glide: true },
    { b: 26, freq: CE.E5, dur: 1.0 },
    { b: 27, freq: CE.D5, dur: 0.95, tailDip: 0.93 },
    { b: 28, freq: CE.E5, dur: 1.5, scoop: 0.89 },
    { b: 29.5, freq: CE.D5, dur: 0.5, glide: true },
    { b: 30, freq: CE.E5, dur: 1.85, tailDip: 1.02 },
  ];
  let prevErhu: number | null = null;
  for (const n of verseErhu) {
    playErhu(beat(n.b), n.freq, beat(n.dur), 0.14, n.glide ? prevErhu : null, n.scoop ?? 1, n.tailDip ?? 1, 0.04, false);
    prevErhu = n.freq;
  }

  // 3. Bars 9–12 (beats 32–48): 过门·骤鼓催妆
  const bridgeChords: readonly ChixiaChordName[] = ['Am', 'Em', 'C', 'Bm'];
  bridgeChords.forEach((name, i) => {
    const chord = CHIXIA_CHORDS[name];
    const b0 = (8 + i) * 4;
    const isLast = i === 3;
    playStringPad(beat(b0), chord.pad, CHIXIA_BAR_SEC * 0.96, 0.045 + i * 0.008, 1600 + i * 350);
    for (let s = 0; s < (isLast ? 7 : 8); s += 1) {
      const f = chord.arp[s % chord.arp.length]!;
      playGuzheng(beat(b0 + s * 0.5), f, 0.3, 0.115 + i * 0.01, s % 2 === 0 ? -0.34 : 0.34, 0.32);
    }
    playWarmBass(beat(b0), chord.bass, beat(2), 0.26);
    playWarmBass(beat(b0 + 2), chord.bassOct, beat(isLast ? 1.5 : 2), 0.22);

    if (!isLast) {
      for (let k = 0; k < 4; k += 1) {
        playTanggu(beat(b0 + k), 0.4 + i * 0.03, 1.02 + (k % 2) * 0.05);
      }
      playBangu(beat(b0 + 1), 0.22, true, 0.24);
      playBangu(beat(b0 + 1.5), 0.17, false, 0.24);
      playClapper(beat(b0 + 3), 0.24, -0.24);
      if (i === 1) playOperaGong(beat(b0), 'xiao', 0.18, 0.3);
    } else {
      // Dramatic accelerating opera drum & bangu flourish into the chorus gong!
      for (let s = 0; s < 4; s += 1) {
        playTanggu(beat(b0 + s * 0.5), 0.4 + s * 0.04, 1.0 + s * 0.04);
        playBangu(beat(b0 + s * 0.5), 0.22 + s * 0.02, s % 2 === 0, 0.22);
      }
      for (let s = 0; s < 6; s += 1) {
        playBangu(beat(b0 + 2.0 + s * 0.25), 0.25 + s * 0.02, s % 2 === 0, s % 2 === 0 ? 0.25 : -0.25);
      }
      playClapper(beat(47.5), 0.3, 0);
      playTanggu(beat(47.5), 0.52, 1.15);
    }
  });
  const bridgeErhu: readonly ErhuNote[] = [
    { b: 32, freq: CE.A5, dur: 1.5, scoop: 0.89 },
    { b: 33.5, freq: CE.B5, dur: 0.5, glide: true },
    { b: 34, freq: CE.A5, dur: 1.0, glide: true },
    { b: 35, freq: CE.G5, dur: 1.0 },
    { b: 36, freq: CE.E5, dur: 1.5, scoop: 0.9 },
    { b: 37.5, freq: CE.G5, dur: 1.0, glide: true },
    { b: 38.5, freq: CE.B5, dur: 1.5, glide: true },
    { b: 40, freq: CE.A5, dur: 1.0, scoop: 0.9 },
    { b: 41, freq: CE.B5, dur: 1.0, glide: true },
    { b: 42, freq: CE.D6, dur: 1.75, glide: true },
    { b: 44, freq: CE.B5, dur: 1.5, scoop: 1.06 },
    { b: 45.5, freq: CE.A5, dur: 0.5, glide: true },
    { b: 46, freq: CE.B5, dur: 1.4, tailDip: 1.05 },
  ];
  prevErhu = null;
  for (const n of bridgeErhu) {
    playErhu(beat(n.b), n.freq, beat(n.dur), 0.155, n.glide ? prevErhu : null, n.scoop ?? 1, n.tailDip ?? 1, 0.05, true);
    prevErhu = n.freq;
  }

  // 4. Bars 13–16 (beats 48–64): 副歌·赤霞惊梦 — dramatic opera chorus!
  // 5. Bars 17–20 (beats 64–80): 高潮·绛纱翻浪 — peak chorus!
  playOperaGong(beat(48), 'da', 0.42, 0);
  playOperaGong(beat(64), 'da', 0.44, 0);

  const chorusAChords: readonly ChixiaChordName[] = ['Em', 'C', 'G', 'D'];
  const chorusBChords: readonly ChixiaChordName[] = ['Em', 'Am', 'D', 'Em'];

  const scheduleOperaChorus = (chords: readonly ChixiaChordName[], startBar: number, isPeak: boolean): void => {
    chords.forEach((name, i) => {
      const chord = CHIXIA_CHORDS[name];
      const b0 = (startBar + i) * 4;
      const isEnd = isPeak && i === 3;
      playStringPad(beat(b0), chord.pad, CHIXIA_BAR_SEC * 0.99, isPeak ? 0.095 : 0.082, isPeak ? 3400 : 2800);
      // Driving stage drum (tanggu) on beats 1, 2.5, 3, and 4 in peak.
      playTanggu(beat(b0), 0.58, 0.96);
      playTanggu(beat(b0 + 1.5), 0.34, 1.08);
      playTanggu(beat(b0 + 2), 0.5, 1.0);
      if (isPeak && !isEnd) {
        playTanggu(beat(b0 + 3.5), 0.38, 1.12);
      }
      // Crisp clapper & bangu dialogue.
      playClapper(beat(b0 + 1), 0.28, -0.25);
      playClapper(beat(b0 + 3), 0.3, -0.25);
      playBangu(beat(b0 + 0.5), 0.19, false, 0.26);
      playBangu(beat(b0 + 2.5), 0.22, true, 0.26);
      if (isPeak && !isEnd) {
        playBangu(beat(b0 + 3.25), 0.2, false, 0.26);
        playBangu(beat(b0 + 3.75), 0.22, true, 0.26);
      }
      if (i === 2) {
        playOperaGong(beat(b0 + 3.5), 'xiao', 0.18, 0.32);
      }
      // Deep punchy 8th/quarter bass.
      for (let s = 0; s < 4; s += 1) {
        playWarmBass(beat(b0 + s), s % 2 === 0 ? chord.bass : chord.bassOct, beat(0.88), isPeak ? 0.32 : 0.29);
      }
      // Lush guzheng sweep / rolling accompaniment.
      const steps = isPeak ? 12 : 8;
      for (let s = 0; s < 8; s += 1) {
        const f = chord.arp[s % chord.arp.length]!;
        playGuzheng(beat(b0 + s * 0.5), f, 0.34, isPeak ? 0.12 : 0.11, -0.45 + (s / 7) * 0.9, 0.34);
      }
      if (isPeak && i % 2 === 0) {
        const glissNotes = [CE.E4, CE.G4, CE.A4, CE.B4, CE.D5, CE.E5, CE.G5, CE.A5];
        glissNotes.forEach((f, gi) => {
          playGuzheng(beat(b0 + 3.0 + gi * 0.11), f, 0.42, 0.08, -0.4 + gi * 0.11, 0.45);
        });
      }
      if (steps === 12 && isEnd) {
        playTanggu(beat(b0 + 3.0), 0.58, 0.92);
        playBangu(beat(b0 + 3.25), 0.24, true, 0.2);
        playClapper(beat(b0 + 3.5), 0.3, -0.2);
        playOperaGong(beat(b0 + 3.5), 'da', 0.34, 0);
      }
    });
  };

  scheduleOperaChorus(chorusAChords, 12, false);
  scheduleOperaChorus(chorusBChords, 16, true);

  const chorusErhu: readonly ErhuNote[] = [
    // Bars 13–16
    { b: 48, freq: CE.B5, dur: 1.0, scoop: 0.84 },
    { b: 49, freq: CE.D6, dur: 0.75, glide: true },
    { b: 49.75, freq: CE.B5, dur: 0.75, glide: true },
    { b: 50.5, freq: CE.A5, dur: 0.5 },
    { b: 51, freq: CE.G5, dur: 1.0, tailDip: 0.94 },
    { b: 52, freq: CE.A5, dur: 1.25, scoop: 0.89 },
    { b: 53.25, freq: CE.B5, dur: 0.75, glide: true },
    { b: 54, freq: CE.G5, dur: 1.0, glide: true },
    { b: 55, freq: CE.E5, dur: 1.0 },
    { b: 56, freq: CE.G5, dur: 0.75, scoop: 0.89 },
    { b: 56.75, freq: CE.A5, dur: 0.75, glide: true },
    { b: 57.5, freq: CE.B5, dur: 1.5, glide: true },
    { b: 59, freq: CE.D6, dur: 1.0 },
    { b: 60, freq: CE.A5, dur: 1.5, scoop: 1.06 },
    { b: 61.5, freq: CE.B5, dur: 0.5, glide: true },
    { b: 62, freq: CE.A5, dur: 1.0, glide: true },
    { b: 63, freq: CE.G5, dur: 0.95 },
    // Bars 17–20 (soaring higher peak!)
    { b: 64, freq: CE.E6, dur: 1.25, scoop: 0.84 },
    { b: 65.25, freq: CE.D6, dur: 0.75, glide: true },
    { b: 66, freq: CE.B5, dur: 1.0, glide: true },
    { b: 67, freq: CE.A5, dur: 1.0 },
    { b: 68, freq: CE.D6, dur: 1.0, scoop: 0.89 },
    { b: 69, freq: CE.E6, dur: 1.0, glide: true },
    { b: 70, freq: CE.D6, dur: 0.75, glide: true },
    { b: 70.75, freq: CE.B5, dur: 1.25, glide: true },
    { b: 72, freq: CE.A5, dur: 1.0, scoop: 0.89 },
    { b: 73, freq: CE.B5, dur: 1.0, glide: true },
    { b: 74, freq: CE.D6, dur: 1.0, glide: true },
    { b: 75, freq: CE.E6, dur: 1.0 },
    { b: 76, freq: CE.B5, dur: 2.0, scoop: 1.08, tailDip: 0.94 },
    { b: 78, freq: CE.E5, dur: 1.8, glide: true },
  ];
  prevErhu = null;
  for (const n of chorusErhu) {
    playErhu(beat(n.b), n.freq, beat(n.dur), n.b >= 64 ? 0.175 : 0.16, n.glide ? prevErhu : null, n.scoop ?? 1, n.tailDip ?? 1, 0.03, true);
    prevErhu = n.freq;
  }

  // 6. Bars 21–24 (beats 80–96 + tail): 尾声·残灯散席 — soft coda
  const codaChords: readonly ChixiaChordName[] = ['C', 'D', 'Em'];
  codaChords.forEach((name, i) => {
    const chord = CHIXIA_CHORDS[name];
    const b0 = (20 + i) * 4;
    playWarmBass(beat(b0), chord.bass, CHIXIA_BAR_SEC * 0.96, 0.18 - i * 0.02);
    playXiaoPad(beat(b0), chord.pad[2], beat(3.7), 0.08 - i * 0.012, i % 2 === 0 ? -0.25 : 0.25);
    for (let s = 0; s < 6; s += 1) {
      playGuzheng(beat(b0 + s * 0.5), chord.arp[s % chord.arp.length]!, 1.15, 0.13 - i * 0.015, -0.35 + s * 0.14, 0.56);
    }
    if (i < 2) {
      playTanggu(beat(b0), 0.28, 0.95);
      playClapper(beat(b0 + 2), 0.15, -0.2);
    }
  });
  const codaErhu: readonly ErhuNote[] = [
    { b: 80, freq: CE.G5, dur: 1.5, scoop: 0.9 },
    { b: 81.5, freq: CE.E5, dur: 1.5, glide: true },
    { b: 83, freq: CE.D5, dur: 1.0, glide: true },
    { b: 84, freq: CE.E5, dur: 2.0, scoop: 0.91 },
    { b: 86, freq: CE.B4, dur: 1.8, glide: true },
    { b: 88, freq: CE.E5, dur: 3.2, scoop: 0.89, tailDip: 0.97 },
  ];
  prevErhu = null;
  for (const n of codaErhu) {
    playErhu(beat(n.b), n.freq, beat(n.dur), 0.12, n.glide ? prevErhu : null, n.scoop ?? 1, n.tailDip ?? 1, 0.02, false);
    prevErhu = n.freq;
  }

  // Final stamp at beat 92 (49.286s): soft tanggu + bangu snap + guzheng E5 chord + soft gong.
  const finalT = beat(92);
  playTanggu(finalT, 0.38, 0.9);
  playBangu(finalT + 0.015, 0.16, false, 0.18);
  playGuzheng(finalT, CE.E4, 2.4, 0.15, -0.32, 0.65);
  playGuzheng(finalT + 0.03, CE.B4, 2.4, 0.15, 0.0, 0.65);
  playGuzheng(finalT + 0.06, CE.E5, 2.5, 0.19, 0.32, 0.68);
  playGuzheng(finalT + 0.09, CE.E6, 2.2, 0.095, 0.0, 0.72);
  playOperaGong(finalT, 'da', 0.28, 0);

  return ctx.startRendering();
}

// =============================================================================
// Track 2: 《赛博残卷》 — 142 BPM, 24 bars (40.563s) + 1.037s tail = 41.6s
// Key: F# minor pentatonic (F#, A, B, C#, E)
// =============================================================================

const FS = {
  Fs2: 92.5,
  A2: 110.0,
  B2: 123.47,
  Cs3: 138.59,
  D3: 146.83,
  E3: 164.81,
  Fs3: 185.0,
  Gs3: 207.65,
  A3: 220.0,
  B3: 246.94,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  Es4: 349.23,
  Fs4: 369.99,
  Gs4: 415.3,
  A4: 440.0,
  B4: 493.88,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  Fs5: 739.99,
  A5: 880.0,
  B5: 987.77,
  Cs6: 1108.73,
  E6: 1318.51,
  Fs6: 1479.98,
} as const;

type SaiboChordName = 'Fsm' | 'D' | 'E' | 'Cs7' | 'Bm';

interface SaiboChordSpec {
  bass: number;
  bassOct: number;
  pad: readonly [number, number, number];
  arp: readonly number[];
}

const SAIBO_CHORDS: Record<SaiboChordName, SaiboChordSpec> = {
  Fsm: { bass: FS.Fs2, bassOct: FS.Fs3, pad: [FS.Fs4, FS.A4, FS.Cs5], arp: [FS.Fs4, FS.A4, FS.Cs5, FS.Fs5, FS.A5, FS.Cs6] },
  D: { bass: FS.D3 * 0.5, bassOct: FS.D3, pad: [FS.Fs4, FS.A4, FS.D5], arp: [FS.Fs4, FS.A4, FS.B4, FS.Cs5, FS.Fs5, FS.A5] },
  E: { bass: FS.E3 * 0.5, bassOct: FS.E3, pad: [FS.E4, FS.Gs4, FS.B4], arp: [FS.E4, FS.Fs4, FS.B4, FS.Cs5, FS.E5, FS.B5] },
  Cs7: { bass: FS.Cs3 * 0.5, bassOct: FS.Cs3, pad: [FS.Es4, FS.Gs4, FS.Cs5], arp: [FS.Fs4, FS.B4, FS.Cs5, FS.E5, FS.Fs5, FS.Cs6] },
  Bm: { bass: FS.B2, bassOct: FS.B3, pad: [FS.Fs4, FS.B4, FS.D5], arp: [FS.Fs4, FS.A4, FS.B4, FS.D5, FS.Fs5, FS.B5] },
};

type LeadNote = readonly [beatOffset: number, freq: number, durBeats: number];

async function synthesizeSaibo(sr: number): Promise<AudioBuffer> {
  const OfflineCtor = getOfflineAudioContextCtor();
  const durTotal = SAIBO_DURATION_SEC;
  const ctx = new OfflineCtor(2, Math.ceil(durTotal * sr), sr);
  const beat = (b: number): number => b * SAIBO_BEAT_SEC;

  const noiseBuffer = createNoiseBuffer(ctx, 1.6, 0x91e54c2b);
  const clipCurve = createSoftClipCurve(3.4);

  const dryBus = ctx.createGain();
  dryBus.gain.setValueAtTime(1.0, 0);

  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.24, 0);
  // Crisp pre-drop breaths before beat 32 (bar 9) and beat 64 (bar 17).
  for (const dropBeat of [32, 64]) {
    reverbSend.gain.setValueAtTime(0.24, beat(dropBeat - 0.45));
    reverbSend.gain.linearRampToValueAtTime(0.02, beat(dropBeat - 0.34));
    reverbSend.gain.setValueAtTime(0.02, beat(dropBeat - 0.04));
    reverbSend.gain.linearRampToValueAtTime(0.26, beat(dropBeat));
  }

  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, 0.85, 3.0, 0x4d18e679);

  const revHp = ctx.createBiquadFilter();
  revHp.type = 'highpass';
  revHp.frequency.setValueAtTime(280, 0);

  const revLp = ctx.createBiquadFilter();
  revLp.type = 'lowpass';
  revLp.frequency.setValueAtTime(5800, 0);

  const sidechainBus = ctx.createGain();
  sidechainBus.gain.setValueAtTime(1.0, 0);
  const scRev = ctx.createGain();
  scRev.gain.setValueAtTime(0.28, 0);
  sidechainBus.connect(dryBus);
  sidechainBus.connect(scRev);
  scRev.connect(reverbSend);

  // Sidechain pump on Drop 1 (beats 32..47) and Drop 2 (beats 64..79).
  for (const [startB, endB] of [[32, 48], [64, 80]] as const) {
    for (let b = startB; b < endB; b += 1) {
      const t = beat(b);
      sidechainBus.gain.setValueAtTime(0.18, t);
      sidechainBus.gain.exponentialRampToValueAtTime(1.0, t + SAIBO_BEAT_SEC * 0.68);
    }
  }

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-9.5, 0);
  compressor.knee.setValueAtTime(10, 0);
  compressor.ratio.setValueAtTime(4.5, 0);
  compressor.attack.setValueAtTime(0.003, 0);
  compressor.release.setValueAtTime(0.12, 0);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.82, 0);
  master.gain.setValueAtTime(0.82, durTotal - 0.85);
  master.gain.linearRampToValueAtTime(0.0, durTotal - 0.04);

  dryBus.connect(compressor);
  reverbSend.connect(convolver);
  convolver.connect(revHp);
  revHp.connect(revLp);
  revLp.connect(compressor);
  compressor.connect(master);
  master.connect(ctx.destination);

  let noiseIdx = 0;
  const nextNoise = (): number => {
    const off = (noiseIdx * 0.123) % 1.1;
    noiseIdx += 1;
    return off;
  };

  const makePan = (pan: number): StereoPannerNode => {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, 0);
    return p;
  };

  const sendTo = (node: AudioNode, rev: number, dest: AudioNode = dryBus): void => {
    node.connect(dest);
    if (rev > 0) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(rev, 0);
      node.connect(g);
      g.connect(reverbSend);
    }
  };

  const playKick = (t: number, vol = 0.58): void => {
    if (t >= durTotal - 0.04) return;
    const o = ctx.createOscillator();
    const e = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(196, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.072);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.0012);
    e.gain.exponentialRampToValueAtTime(EPS, t + 0.22);
    o.connect(e);
    e.connect(dryBus);
    o.start(t);
    o.stop(Math.min(durTotal, t + 0.24));

    const click = ctx.createOscillator();
    const ce = ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(1750, t);
    click.frequency.exponentialRampToValueAtTime(190, t + 0.012);
    ce.gain.setValueAtTime(vol * 0.24, t);
    ce.gain.exponentialRampToValueAtTime(EPS, t + 0.016);
    click.connect(ce);
    ce.connect(dryBus);
    click.start(t);
    click.stop(Math.min(durTotal, t + 0.02));
  };

  const playSnare = (t: number, vol = 0.32, tight = false): void => {
    if (t >= durTotal - 0.04) return;
    const body = ctx.createOscillator();
    const be = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(240, t);
    body.frequency.exponentialRampToValueAtTime(124, t + 0.065);
    be.gain.setValueAtTime(EPS, t);
    be.gain.linearRampToValueAtTime(vol * 0.6, t + 0.001);
    be.gain.exponentialRampToValueAtTime(EPS, t + (tight ? 0.055 : 0.095));
    body.connect(be);
    be.connect(dryBus);
    body.start(t);
    body.stop(Math.min(durTotal, t + 0.11));

    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(tight ? 2600 : 2000, t);
    const ne = ctx.createGain();
    const nDur = tight ? 0.068 : 0.145;
    ne.gain.setValueAtTime(EPS, t);
    ne.gain.linearRampToValueAtTime(vol, t + 0.001);
    ne.gain.exponentialRampToValueAtTime(EPS, t + nDur);
    n.connect(hp);
    hp.connect(ne);
    sendTo(ne, tight ? 0.06 : 0.2);
    n.start(t, nextNoise(), nDur + 0.018);
  };

  const playHat = (t: number, open: boolean, vol: number, pan = -0.18): void => {
    if (t >= durTotal - 0.04) return;
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(8200, t);
    const e = ctx.createGain();
    const d = open ? 0.17 : 0.036;
    const p = makePan(pan);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.0008);
    e.gain.exponentialRampToValueAtTime(EPS, t + d);
    n.connect(hp);
    hp.connect(e);
    e.connect(p);
    sendTo(p, open ? 0.12 : 0.04);
    n.start(t, nextNoise(), d + 0.012);
  };

  const playGlitchBass = (t: number, freq: number, dur: number, vol: number, glitch = false): void => {
    if (t >= durTotal - 0.04) return;
    const safeDur = Math.max(0.035, Math.min(dur, durTotal - t - 0.015));
    const saw = ctx.createOscillator();
    const sq = ctx.createOscillator();
    const sqG = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    saw.type = 'sawtooth';
    sq.type = 'square';
    saw.frequency.setValueAtTime(freq, t);
    sq.frequency.setValueAtTime(freq * 0.997, t);
    if (glitch && safeDur >= 0.09) {
      const mid = t + safeDur * 0.45;
      saw.frequency.setValueAtTime(freq * 1.498, mid);
      sq.frequency.setValueAtTime(freq * 2.0, mid);
    }
    sqG.gain.setValueAtTime(0.42, t);
    shaper.curve = clipCurve;

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(glitch ? 4.2 : 2.6, t);
    lp.frequency.setValueAtTime(glitch ? 2400 : 1480, t);
    lp.frequency.exponentialRampToValueAtTime(240, t + Math.min(0.11, safeDur * 0.72));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.0025);
    env.gain.setValueAtTime(vol * 0.85, Math.max(t + 0.008, t + safeDur - 0.025));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    saw.connect(shaper);
    sq.connect(sqG);
    sqG.connect(shaper);
    shaper.connect(lp);
    lp.connect(env);
    env.connect(dryBus);

    const stopAt = Math.min(durTotal, t + safeDur + 0.015);
    saw.start(t);
    sq.start(t);
    saw.stop(stopAt);
    sq.stop(stopAt);
  };

  // Metallic pipa/guzheng hybrid stab.
  const playPipaStab = (t: number, freq: number, dur: number, vol: number, pan = 0, metallic = true): void => {
    if (t >= durTotal - 0.04) return;
    const safeDur = Math.max(0.04, Math.min(dur, durTotal - t - 0.015));
    const tri = ctx.createOscillator();
    const saw = ctx.createOscillator();
    const sawG = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const p = makePan(pan);

    tri.type = 'triangle';
    saw.type = 'sawtooth';
    tri.frequency.setValueAtTime(freq, t);
    saw.frequency.setValueAtTime(freq * (metallic ? 1.005 : 1.002), t);
    sawG.gain.setValueAtTime(metallic ? 0.52 : 0.34, t);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(metallic ? 3.0 : 1.6, t);
    lp.frequency.setValueAtTime(Math.min(9200, freq * 8.2), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(460, freq * 1.8), t + Math.min(0.16, safeDur * 0.6));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.0018);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    tri.connect(lp);
    saw.connect(sawG);
    sawG.connect(lp);
    lp.connect(env);
    env.connect(p);
    sendTo(p, 0.28);

    const stopAt = Math.min(durTotal, t + safeDur + 0.015);
    tri.start(t);
    saw.start(t);
    tri.stop(stopAt);
    saw.stop(stopAt);

    if (metallic) {
      // Short FM metallic pluck overtone (ratio 2.76).
      const mod = ctx.createOscillator();
      const car = ctx.createOscillator();
      const mg = ctx.createGain();
      const me = ctx.createGain();
      car.type = 'sine';
      mod.type = 'sine';
      car.frequency.setValueAtTime(freq * 2, t);
      mod.frequency.setValueAtTime(freq * 2 * 2.76, t);
      mg.gain.setValueAtTime(freq * 1.4, t);
      mg.gain.exponentialRampToValueAtTime(EPS, t + 0.024);
      me.gain.setValueAtTime(vol * 0.26, t);
      me.gain.exponentialRampToValueAtTime(EPS, t + 0.045);
      mod.connect(mg);
      mg.connect(car.frequency);
      car.connect(me);
      me.connect(p);
      car.start(t);
      mod.start(t);
      car.stop(Math.min(durTotal, t + 0.055));
      mod.stop(Math.min(durTotal, t + 0.055));
    }
  };

  const playArp = (t: number, freq: number, dur: number, vol: number, pan = 0): void => {
    if (t >= durTotal - 0.04) return;
    const safeDur = Math.max(0.03, Math.min(dur, durTotal - t - 0.012));
    const o = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const e = ctx.createGain();
    const p = makePan(pan);
    o.type = 'square';
    o.frequency.setValueAtTime(freq, t);
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(2.4, t);
    lp.frequency.setValueAtTime(Math.min(8600, freq * 5.2), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.5), t + safeDur * 0.7);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.0012);
    e.gain.exponentialRampToValueAtTime(EPS, t + safeDur);
    o.connect(lp);
    lp.connect(e);
    e.connect(p);
    sendTo(p, 0.22);
    o.start(t);
    o.stop(Math.min(durTotal, t + safeDur + 0.012));
  };

  const playDarkPad = (
    t: number,
    freqs: readonly number[],
    dur: number,
    vol: number,
    cutoffStart: number,
    cutoffEnd: number,
    sidechained: boolean,
  ): void => {
    if (t >= durTotal - 0.06) return;
    const safeDur = Math.max(0.1, Math.min(dur, durTotal - t - 0.02));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.1, t);
    lp.frequency.setValueAtTime(cutoffStart, t);
    lp.frequency.linearRampToValueAtTime(cutoffEnd, t + safeDur);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(260, t);
    const e = ctx.createGain();
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.03);
    e.gain.setValueAtTime(vol * 0.9, Math.max(t + 0.04, t + safeDur - 0.1));
    e.gain.exponentialRampToValueAtTime(EPS, t + safeDur);
    lp.connect(hp);
    hp.connect(e);
    if (sidechained) {
      e.connect(sidechainBus);
    } else {
      sendTo(e, 0.62);
    }
    const stopAt = Math.min(durTotal, t + safeDur + 0.02);
    for (const f of freqs) {
      for (const [det, pan] of [[-13, -0.45], [0, 0], [13, 0.45]] as const) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t);
        o.detune.setValueAtTime(det, t);
        const p = makePan(pan);
        o.connect(p);
        p.connect(lp);
        o.start(t);
        o.stop(stopAt);
      }
    }
  };

  const playLead = (t: number, freq: number, prev: number | null, dur: number, vol: number): void => {
    if (t >= durTotal - 0.04 || dur < 0.03) return;
    const safeDur = Math.min(dur, durTotal - t - 0.015);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const hi = ctx.createOscillator();
    const hiG = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const peak = ctx.createBiquadFilter();
    const e = ctx.createGain();

    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    hi.type = 'square';
    o1.detune.setValueAtTime(-9, t);
    o2.detune.setValueAtTime(9, t);
    hiG.gain.setValueAtTime(0.14, t);

    if (prev !== null && Math.abs(prev - freq) > 1) {
      o1.frequency.setValueAtTime(prev, t);
      o1.frequency.exponentialRampToValueAtTime(freq, t + 0.02);
      o2.frequency.setValueAtTime(prev, t);
      o2.frequency.exponentialRampToValueAtTime(freq, t + 0.02);
      hi.frequency.setValueAtTime(prev * 2, t);
      hi.frequency.exponentialRampToValueAtTime(freq * 2, t + 0.02);
    } else {
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq, t);
      hi.frequency.setValueAtTime(freq * 2, t);
    }

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(2.0, t);
    lp.frequency.setValueAtTime(Math.min(8600, freq * 6.5), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(1000, freq * 3.0), t + Math.min(0.12, safeDur * 0.6));

    peak.type = 'peaking';
    peak.frequency.setValueAtTime(2400, t);
    peak.Q.setValueAtTime(1.5, t);
    peak.gain.setValueAtTime(3.6, t);

    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.005);
    e.gain.setValueAtTime(vol * 0.9, Math.max(t + 0.01, t + safeDur - 0.03));
    e.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o1.connect(lp);
    o2.connect(lp);
    hi.connect(hiG);
    hiG.connect(lp);
    lp.connect(peak);
    peak.connect(e);
    sendTo(e, 0.34);

    const stopAt = Math.min(durTotal, t + safeDur + 0.018);
    o1.start(t);
    o2.start(t);
    hi.start(t);
    o1.stop(stopAt);
    o2.stop(stopAt);
    hi.stop(stopAt);
  };

  const playGlitchTick = (t: number, vol: number, pan: number): void => {
    if (t >= durTotal - 0.04) return;
    const p = makePan(pan);
    sendTo(p, 0.16);
    const freqs = [1480, 2960, 1108];
    freqs.forEach((f, i) => {
      const st = t + i * 0.018;
      const o = ctx.createOscillator();
      const e = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(f, st);
      e.gain.setValueAtTime(EPS, st);
      e.gain.linearRampToValueAtTime(vol * (1 - i * 0.2), st + 0.001);
      e.gain.exponentialRampToValueAtTime(EPS, st + 0.014);
      o.connect(e);
      e.connect(p);
      o.start(st);
      o.stop(Math.min(durTotal, st + 0.018));
    });
  };

  const playRiser = (startT: number, endT: number, vol: number): void => {
    if (endT <= startT + 0.05 || startT >= durTotal - 0.05) return;
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    n.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.4, startT);
    bp.frequency.setValueAtTime(380, startT);
    bp.frequency.exponentialRampToValueAtTime(6800, endT);
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(EPS, startT);
    ne.gain.exponentialRampToValueAtTime(vol, endT - 0.018);
    ne.gain.linearRampToValueAtTime(EPS, endT);
    n.connect(bp);
    bp.connect(ne);
    sendTo(ne, 0.22);
    n.start(startT, nextNoise());
    n.stop(Math.min(durTotal, endT + 0.012));

    const sw = ctx.createOscillator();
    sw.type = 'sawtooth';
    sw.frequency.setValueAtTime(FS.Cs4, startT);
    sw.frequency.exponentialRampToValueAtTime(FS.Cs6, endT);
    const sbp = ctx.createBiquadFilter();
    sbp.type = 'bandpass';
    sbp.Q.setValueAtTime(3.2, startT);
    sbp.frequency.setValueAtTime(FS.Cs4 * 2, startT);
    sbp.frequency.exponentialRampToValueAtTime(FS.Cs6 * 2, endT);
    const se = ctx.createGain();
    se.gain.setValueAtTime(EPS, startT);
    se.gain.exponentialRampToValueAtTime(vol * 0.44, endT - 0.018);
    se.gain.linearRampToValueAtTime(EPS, endT);
    sw.connect(sbp);
    sbp.connect(se);
    se.connect(dryBus);
    sw.start(startT);
    sw.stop(Math.min(durTotal, endT + 0.012));
  };

  const playCrash = (t: number, vol: number): void => {
    if (t >= durTotal - 0.06) return;
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    n.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3800, t);
    const e = ctx.createGain();
    const d = Math.min(1.15, durTotal - t - 0.02);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.006);
    e.gain.exponentialRampToValueAtTime(EPS, t + d);
    n.connect(hp);
    hp.connect(e);
    sendTo(e, 0.42);
    n.start(t, nextNoise());
    n.stop(Math.min(durTotal, t + d + 0.02));
  };

  // --- Arrangement ---

  // 1. Bars 1–4 (beats 0–16): 序·断码浮光
  const introChords: readonly SaiboChordName[] = ['Fsm', 'D', 'E', 'Fsm'];
  introChords.forEach((name, i) => {
    const chord = SAIBO_CHORDS[name];
    const b0 = i * 4;
    playKick(beat(b0), 0.42);
    playKick(beat(b0 + 2.5), 0.34);
    playGlitchBass(beat(b0), chord.bass, beat(0.9), 0.2, false);
    playGlitchBass(beat(b0 + 1.5), chord.bassOct, beat(0.45), 0.16, i % 2 === 1);
    playGlitchBass(beat(b0 + 2.5), chord.bass, beat(0.9), 0.2, false);
    for (let s = 0; s < 16; s += 1) {
      if (s % 2 === 0 || s === 11 || s === 15) {
        playHat(beat(b0 + s * 0.25), false, s % 4 === 2 ? 0.07 : 0.04, s % 2 === 0 ? -0.25 : 0.25);
      }
    }
    const pipaPat = [0, 1.5, 2.0, 3.0, 3.5];
    pipaPat.forEach((off, pi) => {
      playPipaStab(beat(b0 + off), chord.arp[pi % chord.arp.length]!, 0.22, 0.14, pi % 2 === 0 ? -0.3 : 0.3, true);
    });
    if (i === 1 || i === 3) {
      playGlitchTick(beat(b0 + 3.75), 0.08, i === 1 ? 0.35 : -0.35);
    }
  });

  // 2. Bars 5–8 (beats 16–32): 蓄·电墨奔涌
  const build1Chords: readonly SaiboChordName[] = ['Fsm', 'E', 'D', 'Cs7'];
  build1Chords.forEach((name, i) => {
    const chord = SAIBO_CHORDS[name];
    const b0 = (4 + i) * 4;
    const isLast = i === 3;
    const maxBeat = isLast ? 3.5 : 4.0;
    for (let s = 0; s * 0.5 < maxBeat; s += 1) {
      playPipaStab(beat(b0 + s * 0.5), chord.arp[s % chord.arp.length]!, 0.18, 0.13 + i * 0.012, s % 2 === 0 ? -0.32 : 0.32, true);
      playGlitchBass(beat(b0 + s * 0.5), s % 2 === 0 ? chord.bass : chord.bassOct, beat(0.38), 0.19 + i * 0.015, s === 7);
    }
    if (!isLast) {
      for (let k = 0; k < 4; k += 1) playKick(beat(b0 + k), 0.48 + i * 0.02);
      playSnare(beat(b0 + 1), 0.24 + i * 0.02, true);
      playSnare(beat(b0 + 3), 0.26 + i * 0.02, true);
    } else {
      for (let s = 0; s < 4; s += 1) {
        playKick(beat(b0 + s * 0.5), 0.48);
        playSnare(beat(b0 + s * 0.5), 0.26 + s * 0.025, true);
      }
      for (let s = 0; s < 6; s += 1) {
        playSnare(beat(b0 + 2.0 + s * 0.25), 0.3 + s * 0.02, true);
      }
      playGlitchTick(beat(31.5), 0.13, 0);
      playSnare(beat(31.5), 0.4, false);
    }
  });
  playRiser(beat(24), beat(31.6), 0.25);

  const scheduleDrop = (chords: readonly SaiboChordName[], startBar: number, isPeak: boolean): void => {
    playCrash(beat(startBar * 4), 0.24);
    chords.forEach((name, i) => {
      const chord = SAIBO_CHORDS[name];
      const b0 = (startBar + i) * 4;
      const isLastPeak = isPeak && i === 3;
      playDarkPad(beat(b0), chord.pad, SAIBO_BAR_SEC * 0.99, isPeak ? 0.09 : 0.078, 2200, isPeak ? 4600 : 3600, true);
      for (let k = 0; k < 4; k += 1) {
        if (isLastPeak && k === 3) continue;
        playKick(beat(b0 + k), 0.6);
      }
      playSnare(beat(b0 + 1), 0.34, false);
      if (!isLastPeak) {
        playSnare(beat(b0 + 3), 0.35, false);
      }
      const hatCount = isLastPeak ? 12 : 16;
      for (let s = 0; s < hatCount; s += 1) {
        const open = s % 4 === 2 && !isLastPeak;
        playHat(beat(b0 + s * 0.25), open, open ? 0.1 : s % 2 === 0 ? 0.068 : 0.044, s % 2 === 0 ? -0.22 : 0.22);
      }
      // Glitchy driving synth bass on 8ths with punchy octave/fifth fills.
      for (let s = 0; s < (isLastPeak ? 6 : 8); s += 1) {
        const f = s % 2 === 0 ? chord.bass : chord.bassOct;
        const doGlitch = (s === 7) || (isPeak && s === 3 && i % 2 === 1);
        playGlitchBass(beat(b0 + s * 0.5), f, beat(0.4), isPeak ? 0.28 : 0.25, doGlitch);
      }
      // Crisp 16th-note pluck arp + metallic pipa stabs!
      for (let s = 0; s < (isLastPeak ? 12 : 16); s += 1) {
        const note = chord.arp[s % chord.arp.length]!;
        const pan = -0.46 + ((s % 8) / 7) * 0.92;
        playArp(beat(b0 + s * 0.25), note, 0.11, isPeak ? 0.068 : 0.058, pan);
        if (s === 0 || s === 6 || s === 10 || (isPeak && s === 14)) {
          playPipaStab(beat(b0 + s * 0.25), note * 2 <= 2200 ? note * 2 : note, 0.16, 0.11, -pan, true);
        }
      }
      if (!isPeak && i === 3) {
        playGlitchTick(beat(b0 + 3.5), 0.12, 0.2);
        playSnare(beat(b0 + 3.75), 0.32, true);
      }
      if (isLastPeak) {
        playKick(beat(b0 + 2.5), 0.52);
        playSnare(beat(b0 + 2.75), 0.32, true);
        playKick(beat(b0 + 3.0), 0.56);
        playGlitchTick(beat(b0 + 3.25), 0.14, -0.2);
        playSnare(beat(b0 + 3.5), 0.36, true);
        playSnare(beat(b0 + 3.75), 0.4, false);
      }
    });
  };

  // 3. Bars 9–12 (beats 32–48): 落·赛博残卷 — DROP 1!
  scheduleDrop(['Fsm', 'D', 'E', 'Fsm'], 8, false);
  const drop1Lead: readonly LeadNote[] = [
    [32, FS.Fs5, 0.72], [32.75, FS.A5, 0.72], [33.5, FS.Cs6, 0.96], [34.5, FS.B5, 0.46], [35.0, FS.A5, 0.46], [35.5, FS.Fs5, 0.46],
    [36, FS.A5, 0.96], [37.0, FS.B5, 0.46], [37.5, FS.Cs6, 0.46], [38.0, FS.B5, 0.96], [39.0, FS.A5, 0.46], [39.5, FS.Fs5, 0.46],
    [40, FS.E5, 0.72], [40.75, FS.Fs5, 0.72], [41.5, FS.A5, 0.46], [42.0, FS.B5, 0.96], [43.0, FS.Cs6, 0.46], [43.5, FS.E6, 0.46],
    [44, FS.Cs6, 1.44], [45.5, FS.B5, 0.46], [46.0, FS.A5, 0.72], [46.75, FS.B5, 0.46], [47.25, FS.Cs6, 0.65],
  ];
  let prevLead: number | null = null;
  for (const [b, f, d] of drop1Lead) {
    playLead(beat(b), f, prevLead, beat(d), 0.155);
    prevLead = f;
  }

  // 4. Bars 13–14 (beats 48–56): 隙·静默残页 — brief atmospheric break!
  playDarkPad(beat(48), SAIBO_CHORDS.D.pad, SAIBO_BAR_SEC * 0.98, 0.056, 1100, 1750, false);
  playDarkPad(beat(52), SAIBO_CHORDS.E.pad, SAIBO_BAR_SEC * 0.98, 0.06, 1400, 2100, false);
  const breakDrops: ReadonlyArray<[number, number, number]> = [
    [48.0, FS.Cs6, -0.4], [48.75, FS.A5, 0.3], [49.5, FS.Fs5, -0.2], [50.5, FS.E5, 0.4], [51.25, FS.A5, 0.0],
    [52.0, FS.B5, 0.4], [52.75, FS.Gs4 * 2, -0.3], [53.5, FS.E5, 0.2], [54.5, FS.Fs5, -0.4], [55.25, FS.B5, 0.1],
  ];
  for (const [b, f, pan] of breakDrops) {
    playPipaStab(beat(b), f, 0.65, 0.11, pan, false);
  }
  playGlitchTick(beat(51.75), 0.06, -0.45);
  playGlitchTick(beat(55.75), 0.065, 0.45);

  // 5. Bars 15–16 (beats 56–64): 聚·雷纹重构 — fast 2-bar re-build
  (['Bm', 'Cs7'] as const).forEach((name, i) => {
    const chord = SAIBO_CHORDS[name];
    const b0 = (14 + i) * 4;
    const isLast = i === 1;
    const limit = isLast ? 14 : 16;
    for (let s = 0; s < limit; s += 1) {
      playArp(beat(b0 + s * 0.25), chord.arp[s % chord.arp.length]!, 0.095, 0.062 + i * 0.012, s % 2 === 0 ? -0.35 : 0.35);
    }
    if (!isLast) {
      for (let k = 0; k < 4; k += 1) {
        playKick(beat(b0 + k), 0.5);
        playSnare(beat(b0 + k + 0.5), 0.24, true);
      }
    } else {
      for (let s = 0; s < 14; s += 1) {
        playSnare(beat(b0 + s * 0.25), 0.22 + s * 0.014, true);
      }
      playGlitchTick(beat(63.5), 0.14, 0);
      playSnare(beat(63.5), 0.42, false);
    }
  });
  playRiser(beat(56), beat(63.6), 0.28);

  // 6. Bars 17–20 (beats 64–80): 爆·千字崩裂 — DROP 2!
  scheduleDrop(['Fsm', 'E', 'D', 'Cs7'], 16, true);
  const drop2Lead: readonly LeadNote[] = [
    [64, FS.Fs6, 0.72], [64.75, FS.E6, 0.72], [65.5, FS.Cs6, 0.96], [66.5, FS.B5, 0.46], [67.0, FS.Cs6, 0.46], [67.5, FS.E6, 0.46],
    [68, FS.E6, 0.96], [69.0, FS.Cs6, 0.46], [69.5, FS.B5, 0.46], [70.0, FS.Cs6, 0.96], [71.0, FS.B5, 0.46], [71.5, FS.A5, 0.46],
    [72, FS.A5, 0.72], [72.75, FS.B5, 0.72], [73.5, FS.Cs6, 0.96], [74.5, FS.E6, 0.46], [75.0, FS.Cs6, 0.46], [75.5, FS.B5, 0.46],
    [76, FS.Cs6, 1.44], [77.5, FS.B5, 0.46], [78.0, FS.Cs6, 0.46], [78.5, FS.E6, 0.46], [79.0, FS.Fs6, 0.85],
  ];
  prevLead = null;
  for (const [b, f, d] of drop2Lead) {
    playLead(beat(b), f, prevLead, beat(d), 0.17);
    prevLead = f;
  }

  // 7. Bars 21–22 (beats 80–88): 收·余烬回响 — half-time cooldown
  playCrash(beat(80), 0.18);
  (['D', 'E'] as const).forEach((name, i) => {
    const chord = SAIBO_CHORDS[name];
    const b0 = (20 + i) * 4;
    playDarkPad(beat(b0), chord.pad, SAIBO_BAR_SEC * 0.98, 0.05, 1900, 1200, false);
    playKick(beat(b0), 0.46);
    playSnare(beat(b0 + 2), 0.24, false);
    playGlitchBass(beat(b0), chord.bass, beat(1.8), 0.22, false);
    playGlitchBass(beat(b0 + 2), chord.bass, beat(1.6), 0.18, false);
    for (let s = 0; s < 8; s += 1) {
      const f = chord.arp[(chord.arp.length - 1 - (s % chord.arp.length))]!;
      playArp(beat(b0 + s * 0.5), f, 0.24, 0.075, 0.45 - (s / 7) * 0.9);
    }
  });

  // 8. Bars 23–24 (beats 88–96 + tail): 终·归档封卷 — clean ending!
  const outroPipa: ReadonlyArray<[number, number, number]> = [
    [88.0, FS.Fs5, -0.25], [88.5, FS.A5, 0.15], [89.0, FS.Cs6, -0.1], [89.5, FS.A5, 0.2],
    [90.0, FS.Fs5, -0.2], [90.75, FS.E5, 0.1], [91.25, FS.Cs5, 0.0],
  ];
  for (const [b, f, pan] of outroPipa) {
    playPipaStab(beat(b), f, 0.55, 0.15, pan, true);
  }
  playGlitchBass(beat(88), FS.Fs2, beat(3.5), 0.2, false);

  // Final stamp at beat 92 (38.873s): punch kick + metallic F#m chord stab + crisp chime.
  const finalT = beat(92);
  playKick(finalT, 0.56);
  playPipaStab(finalT, FS.Fs4, 1.4, 0.16, -0.32, true);
  playPipaStab(finalT + 0.02, FS.Cs5, 1.4, 0.15, 0.0, true);
  playPipaStab(finalT + 0.04, FS.Fs5, 1.5, 0.18, 0.32, true);
  playDarkPad(finalT, SAIBO_CHORDS.Fsm.pad, 1.65, 0.048, 2800, 620, false);
  playGlitchTick(finalT + 0.01, 0.09, 0);

  return ctx.startRendering();
}
