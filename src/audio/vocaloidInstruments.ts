/**
 * Procedural Chinese Vocaloid (中V) & Guofeng-Anime Pop-Rock Instrument Kit.
 *
 * Replaces harsh raw sawtooth/square EDM synths with warm acoustic-modeled
 * Chinese instruments (silk guzheng, wooden pipa, bamboo dizi, bowed erhu,
 * acoustic anime piano, warm orchestral strings, fingerstyle bass, tanggu,
 * bangu, celesta/wind-chimes) and a formant-filtered virtual diva singing
 * voice ("Moli V5").
 */

const EPS = 0.0001;

export type VocalVowel = 'a' | 'i' | 'e' | 'o' | 'u';

interface FormantSpec {
  readonly f1: number;
  readonly q1: number;
  readonly g1: number;
  readonly f2: number;
  readonly q2: number;
  readonly g2: number;
  readonly f3: number;
  readonly q3: number;
  readonly g3: number;
}

// Tuned to a bright, clear young female Chinese Vocaloid voice (Luo Tianyi / Stardust register).
const VOWEL_FORMANTS: Readonly<Record<VocalVowel, FormantSpec>> = {
  a: { f1: 860, q1: 4.4, g1: 1.0, f2: 1420, q2: 5.8, g2: 0.72, f3: 2920, q3: 7.5, g3: 0.28 },
  i: { f1: 380, q1: 4.5, g1: 0.92, f2: 2420, q2: 6.8, g2: 0.64, f3: 3250, q3: 8.2, g3: 0.26 },
  e: { f1: 560, q1: 4.4, g1: 0.96, f2: 2040, q2: 6.2, g2: 0.68, f3: 2980, q3: 7.8, g3: 0.26 },
  o: { f1: 530, q1: 4.4, g1: 1.0, f2: 1020, q2: 5.4, g2: 0.7, f3: 2760, q3: 7.5, g3: 0.22 },
  u: { f1: 410, q1: 4.4, g1: 0.94, f2: 920, q2: 5.2, g2: 0.56, f3: 2660, q3: 7.5, g3: 0.18 },
};

export interface VocalNoteOptions {
  readonly prevFreq?: number | null;
  readonly vowel?: VocalVowel;
  readonly pan?: number;
  readonly rev?: number;
  readonly scoop?: number; // < 1 for upward 戏腔/vocal scoop (e.g. 0.94 or 0.89)
  readonly tailDip?: number; // subtle pitch turn near end (e.g. 0.96)
  readonly doubleTrack?: boolean; // chorus stereo vocal harmony sheen
  readonly operaStyle?: boolean; // slightly brighter nasal clarity & deeper vibrato
  readonly breathy?: number; // 0..1 breath amount
}

export interface SynthBusKit {
  readonly ctx: BaseAudioContext;
  readonly durationSec: number;
  readonly dryBus: GainNode;
  readonly reverbSend: GainNode;
  readonly noiseBuffer: AudioBuffer;
  readonly sendTo: (node: AudioNode, revAmount: number, dest?: AudioNode) => void;
  readonly makePanner: (pan: number) => StereoPannerNode;
  readonly nextNoiseOffset: () => number;
  readonly playVocaloidVoice: (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    opts?: VocalNoteOptions,
  ) => void;
  readonly playPiano: (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan?: number,
    rev?: number,
    bright?: number,
  ) => void;
  readonly playPianoChord: (
    t: number,
    freqs: readonly number[],
    dur: number,
    vol: number,
    spread?: number,
    rev?: number,
  ) => void;
  readonly playGuzheng: (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan?: number,
    rev?: number,
  ) => void;
  readonly playGuzhengGliss: (
    startT: number,
    endT: number,
    scaleFreqs: readonly number[],
    vol?: number,
  ) => void;
  readonly playPipa: (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan?: number,
    bright?: boolean,
  ) => void;
  readonly playDizi: (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan?: number,
    airy?: boolean,
  ) => void;
  readonly playErhu: (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    fromFreq: number | null,
    scoop?: number,
    tailDip?: number,
    pan?: number,
    bright?: boolean,
  ) => void;
  readonly playStringsPad: (
    t: number,
    freqs: readonly number[],
    dur: number,
    vol: number,
    brightness?: number,
  ) => void;
  readonly playFingerBass: (
    t: number,
    freq: number,
    dur: number,
    vol?: number,
    punch?: number,
  ) => void;
  readonly playCelesta: (
    t: number,
    freq: number,
    dur: number,
    vol?: number,
    pan?: number,
  ) => void;
  readonly playWindChime: (t: number, baseFreq: number, vol?: number, pan?: number) => void;
  readonly playPopKick: (t: number, vol?: number, tight?: boolean) => void;
  readonly playPopSnare: (t: number, vol?: number, rim?: boolean) => void;
  readonly playHiHat: (t: number, open: boolean, vol: number, pan?: number) => void;
  readonly playCrash: (t: number, vol?: number) => void;
  readonly playTanggu: (t: number, vol?: number, pitch?: number) => void;
  readonly playBangu: (t: number, vol?: number, accent?: boolean, pan?: number) => void;
  readonly playWoodblock: (t: number, vol?: number, high?: boolean, pan?: number) => void;
  readonly playClapper: (t: number, vol?: number, pan?: number) => void;
  readonly playOperaGong: (t: number, kind?: 'da' | 'xiao', vol?: number, pan?: number) => void;
}

export function createDeterministicNoise(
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

export function createHallReverbImpulse(
  ctx: BaseAudioContext,
  seconds: number,
  decayPow: number,
  initialSeed: number,
): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds);
  const preDelaySamples = Math.floor(ctx.sampleRate * 0.018);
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
      const damp = 0.18 + (1 - progress) * 0.36;
      lp += damp * (nextRand() - lp);
      data[i] = lp * decay;
    }
  }
  return buffer;
}

function buildWave(ctx: BaseAudioContext, harmonicAmps: readonly number[]): PeriodicWave {
  const real = new Float32Array(harmonicAmps.length + 1);
  const imag = new Float32Array(harmonicAmps.length + 1);
  for (let i = 0; i < harmonicAmps.length; i += 1) {
    imag[i + 1] = harmonicAmps[i] ?? 0;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

export function createVocaloidInstrumentKit(
  ctx: BaseAudioContext,
  durationSec: number,
  dryBus: GainNode,
  reverbSend: GainNode,
  noiseSeed = 0x2f6e2b1d,
): SynthBusKit {
  const noiseBuffer = createDeterministicNoise(ctx, 1.8, noiseSeed);

  // Warm glottal singing voice harmonics (smooth natural rolloff, zero square buzz)
  const vocalWave = buildWave(ctx, [
    1.0, 0.78, 0.56, 0.42, 0.31, 0.22, 0.16, 0.12, 0.09, 0.065, 0.045, 0.032, 0.022, 0.015,
  ]);
  // Bright acoustic grand piano harmonics
  const pianoWave = buildWave(ctx, [
    1.0, 0.54, 0.3, 0.19, 0.11, 0.065, 0.04, 0.022, 0.012,
  ]);
  // Silk-string guzheng harmonics (warm hollow odd+even balance)
  const guzhengWave = buildWave(ctx, [
    1.0, 0.64, 0.44, 0.28, 0.21, 0.14, 0.09, 0.055, 0.032, 0.018,
  ]);
  // Plucked wooden pipa harmonics (livelier upper-mid presence)
  const pipaWave = buildWave(ctx, [
    1.0, 0.74, 0.52, 0.38, 0.26, 0.18, 0.13, 0.085, 0.052, 0.03,
  ]);
  // Smooth bowed erhu / strings wave (rich expressive harmonics without raw saw harshness)
  const bowedWave = buildWave(ctx, [
    1.0, 0.72, 0.48, 0.34, 0.23, 0.16, 0.11, 0.072, 0.045, 0.028, 0.016,
  ]);
  // Warm orchestral string pad wave
  const stringsWave = buildWave(ctx, [
    1.0, 0.52, 0.3, 0.18, 0.11, 0.065, 0.038, 0.02,
  ]);

  let noiseIdx = 0;
  const nextNoiseOffset = (): number => {
    const off = (noiseIdx * 0.137) % 1.2;
    noiseIdx += 1;
    return off;
  };

  const makePanner = (pan: number): StereoPannerNode => {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, 0);
    return p;
  };

  // Shared reverb send buses (avoids allocating a new GainNode per note)
  const makeRevBus = (amt: number): GainNode => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(amt, 0);
    g.connect(reverbSend);
    return g;
  };
  const revBus25 = makeRevBus(0.25);
  const revBus40 = makeRevBus(0.4);
  const revBus55 = makeRevBus(0.55);
  const revBus70 = makeRevBus(0.7);

  const sendTo = (node: AudioNode, revAmount: number, dest: AudioNode = dryBus): void => {
    node.connect(dest);
    if (revAmount <= 0.01) return;
    if (revAmount < 0.32) node.connect(revBus25);
    else if (revAmount < 0.48) node.connect(revBus40);
    else if (revAmount < 0.62) node.connect(revBus55);
    else node.connect(revBus70);
  };

  // ---------------------------------------------------------------------------
  // 1. 中V Virtual Diva Singing Voice ("Moli V5")
  // ---------------------------------------------------------------------------
  const playVocaloidVoice = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    opts: VocalNoteOptions = {},
  ): void => {
    if (t >= durationSec - 0.05 || dur < 0.04) return;
    const safeDur = Math.min(dur, durationSec - t - 0.025);
    const vowel = opts.vowel ?? 'a';
    const formants = VOWEL_FORMANTS[vowel];
    const opera = Boolean(opts.operaStyle);
    const breathy = opts.breathy ?? 0.32;
    const rev = opts.rev ?? 0.46;
    const pan = opts.pan ?? 0;

    const voiceMix = ctx.createGain();
    const panner = makePanner(pan);

    // Subtle glottal warmth + formant bank
    const carrier = ctx.createOscillator();
    carrier.setPeriodicWave(vocalWave);

    // Pure crystalline fundamental support (gives Vocaloid sweetness on high notes)
    const fund = ctx.createOscillator();
    fund.type = 'sine';
    const fundGain = ctx.createGain();
    fundGain.gain.setValueAtTime(opera ? 0.18 : 0.26, t);

    // Pitch contour: legato slide or vocal scoop
    const prev = opts.prevFreq ?? null;
    const scoop = opts.scoop ?? (prev === null ? 0.968 : 1);
    const startFreq = prev !== null && Math.abs(prev - freq) > 1 ? prev : freq * scoop;
    const slideDur = Math.min(safeDur * 0.32, prev !== null ? 0.036 : 0.042);

    if (Math.abs(startFreq - freq) > 0.6 && slideDur >= 0.01) {
      carrier.frequency.setValueAtTime(startFreq, t);
      carrier.frequency.exponentialRampToValueAtTime(freq, t + slideDur);
      fund.frequency.setValueAtTime(startFreq, t);
      fund.frequency.exponentialRampToValueAtTime(freq, t + slideDur);
    } else {
      carrier.frequency.setValueAtTime(freq, t);
      fund.frequency.setValueAtTime(freq, t);
    }

    // Optional expressive tail turn
    if (opts.tailDip && opts.tailDip !== 1 && safeDur > 0.24) {
      const dipT = t + safeDur - 0.085;
      carrier.frequency.setValueAtTime(freq, dipT);
      carrier.frequency.exponentialRampToValueAtTime(freq * opts.tailDip, t + safeDur - 0.01);
      fund.frequency.setValueAtTime(freq, dipT);
      fund.frequency.exponentialRampToValueAtTime(freq * opts.tailDip, t + safeDur - 0.01);
    }

    // Singing vibrato (natural delayed onset)
    let vib: OscillatorNode | null = null;
    if (safeDur >= 0.21) {
      vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      vib.type = 'sine';
      vib.frequency.setValueAtTime(opera ? 5.9 : 5.5, t);
      const vibDelay = Math.min(0.095, safeDur * 0.28);
      const vibDepth = freq * (opera ? 0.0105 : 0.0072);
      vibG.gain.setValueAtTime(0, t);
      vibG.gain.setValueAtTime(0, t + vibDelay);
      vibG.gain.linearRampToValueAtTime(vibDepth, t + Math.min(0.28, safeDur * 0.68));
      vib.connect(vibG);
      vibG.connect(carrier.frequency);
      vibG.connect(fund.frequency);
    }

    // 2 primary vowel formant resonators (F1 + F2 define vowel clarity cleanly & fast)
    const fShift = opera ? 1.07 : 1.03;
    const formantSum = ctx.createGain();
    formantSum.gain.setValueAtTime(1.38, t);

    const bp1 = ctx.createBiquadFilter();
    bp1.type = 'bandpass';
    bp1.frequency.setValueAtTime(Math.min(4400, formants.f1 * fShift), t);
    bp1.Q.setValueAtTime(formants.q1, t);
    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.setValueAtTime(Math.min(4600, formants.f2 * fShift), t);
    bp2.Q.setValueAtTime(formants.q2, t);
    const fg2 = ctx.createGain();
    fg2.gain.setValueAtTime(formants.g2, t);

    carrier.connect(bp1);
    bp1.connect(formantSum);
    carrier.connect(bp2);
    bp2.connect(fg2);
    fg2.connect(formantSum);

    // Silky warmth lowpass
    const warmLp = ctx.createBiquadFilter();
    warmLp.type = 'lowpass';
    warmLp.frequency.setValueAtTime(opera ? 4500 : 4000, t);

    const env = ctx.createGain();
    const atk = Math.min(0.028, safeDur * 0.22);
    const rel = Math.min(0.068, safeDur * 0.3);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + atk);
    env.gain.setValueAtTime(vol * 0.92, Math.max(t + atk + 0.006, t + safeDur - rel));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    formantSum.connect(warmLp);
    fund.connect(fundGain);
    fundGain.connect(warmLp);
    warmLp.connect(env);
    env.connect(voiceMix);

    // Subtle syllable onset breath whisper on longer/accented syllables
    let breathSrc: AudioBufferSourceNode | null = null;
    const bDur = Math.min(0.055, safeDur * 0.3);
    if (breathy > 0.1 && safeDur >= 0.22) {
      breathSrc = ctx.createBufferSource();
      breathSrc.buffer = noiseBuffer;
      const breathBp = ctx.createBiquadFilter();
      breathBp.type = 'bandpass';
      breathBp.frequency.setValueAtTime(3500, t);
      breathBp.Q.setValueAtTime(2.4, t);
      const breathEnv = ctx.createGain();
      breathEnv.gain.setValueAtTime(EPS, t);
      breathEnv.gain.linearRampToValueAtTime(vol * 0.1 * breathy, t + 0.008);
      breathEnv.gain.exponentialRampToValueAtTime(EPS, t + bDur);
      breathSrc.connect(breathBp);
      breathBp.connect(breathEnv);
      breathEnv.connect(voiceMix);
    }

    voiceMix.connect(panner);
    sendTo(panner, rev);

    const stopAt = Math.min(durationSec, t + safeDur + 0.025);
    carrier.start(t);
    fund.start(t);
    if (breathSrc) {
      breathSrc.start(t, nextNoiseOffset(), bDur + 0.015);
    }
    carrier.stop(stopAt);
    fund.stop(stopAt);
    if (vib) {
      vib.start(t);
      vib.stop(stopAt);
    }

    // Lightweight chorus airy harmony sheen (single detuned voice into shared reverb)
    if (opts.doubleTrack) {
      const dOsc = ctx.createOscillator();
      dOsc.setPeriodicWave(vocalWave);
      dOsc.detune.setValueAtTime(7, t);
      if (Math.abs(startFreq - freq) > 0.6 && slideDur >= 0.01) {
        dOsc.frequency.setValueAtTime(startFreq, t);
        dOsc.frequency.exponentialRampToValueAtTime(freq, t + slideDur);
      } else {
        dOsc.frequency.setValueAtTime(freq, t);
      }
      const dBp = ctx.createBiquadFilter();
      dBp.type = 'bandpass';
      dBp.frequency.setValueAtTime(formants.f2 * fShift, t);
      dBp.Q.setValueAtTime(3.0, t);
      const dEnv = ctx.createGain();
      dEnv.gain.setValueAtTime(EPS, t);
      dEnv.gain.linearRampToValueAtTime(vol * 0.28, t + atk * 1.15);
      dEnv.gain.setValueAtTime(vol * 0.22, Math.max(t + atk + 0.01, t + safeDur - rel));
      dEnv.gain.exponentialRampToValueAtTime(EPS, t + safeDur);
      dOsc.connect(dBp);
      dBp.connect(dEnv);
      sendTo(dEnv, 0.65);
      dOsc.start(t);
      dOsc.stop(stopAt);
    }
  };

  // ---------------------------------------------------------------------------
  // 2. Acoustic Anime Grand Piano
  // ---------------------------------------------------------------------------
  const playPiano = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan = 0,
    rev = 0.38,
    bright = 1.0,
  ): void => {
    if (t >= durationSec - 0.04) return;
    const safeDur = Math.max(0.06, Math.min(dur, durationSec - t - 0.02));
    const o1 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    o1.setPeriodicWave(pianoWave);
    o1.frequency.setValueAtTime(freq, t);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(0.8, t);
    lp.frequency.setValueAtTime(Math.min(7600, freq * 5.8 * bright), t);
    lp.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 1.55),
      t + Math.min(0.42, safeDur * 0.65),
    );

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol * 1.12, t + 0.004);
    env.gain.exponentialRampToValueAtTime(Math.max(EPS, vol * 0.46), t + Math.min(0.18, safeDur * 0.4));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o1.connect(lp);
    lp.connect(env);
    env.connect(panner);
    sendTo(panner, rev);

    o1.start(t);
    o1.stop(Math.min(durationSec, t + safeDur + 0.02));
  };

  const playPianoChord = (
    t: number,
    freqs: readonly number[],
    dur: number,
    vol: number,
    spread = 0.012,
    rev = 0.4,
  ): void => {
    const count = Math.max(1, freqs.length);
    const perNote = vol / Math.sqrt(count);
    freqs.forEach((f, idx) => {
      const pan = count === 1 ? 0 : -0.32 + (idx / (count - 1)) * 0.64;
      playPiano(t + idx * spread, f, dur, perNote, pan, rev, 0.96);
    });
  };

  // ---------------------------------------------------------------------------
  // 3. Warm Silk-String Guzheng & Sweeping Glissando
  // ---------------------------------------------------------------------------
  const playGuzheng = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan = 0,
    rev = 0.45,
  ): void => {
    if (t >= durationSec - 0.04) return;
    const safeDur = Math.max(0.05, Math.min(dur, durationSec - t - 0.02));
    const o1 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    o1.setPeriodicWave(guzhengWave);
    o1.frequency.setValueAtTime(freq * 1.009, t);
    o1.frequency.exponentialRampToValueAtTime(freq, t + 0.018);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.5, t);
    lp.frequency.setValueAtTime(Math.min(6800, freq * 6.0), t);
    lp.frequency.exponentialRampToValueAtTime(
      Math.max(380, freq * 1.45),
      t + Math.min(0.26, safeDur * 0.55),
    );

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol * 1.08, t + 0.0025);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o1.connect(lp);
    lp.connect(env);
    env.connect(panner);
    sendTo(panner, rev);

    o1.start(t);
    o1.stop(Math.min(durationSec, t + safeDur + 0.02));
  };

  const playGuzhengGliss = (
    startT: number,
    endT: number,
    scaleFreqs: readonly number[],
    vol = 0.12,
  ): void => {
    if (scaleFreqs.length === 0 || endT <= startT + 0.04) return;
    const span = endT - startT;
    const n = scaleFreqs.length;
    scaleFreqs.forEach((f, idx) => {
      const frac = n <= 1 ? 0 : idx / (n - 1);
      const t = startT + frac * span;
      const pan = -0.45 + frac * 0.9;
      playGuzheng(t, f, 0.55, vol * (0.75 + frac * 0.35), pan, 0.52);
    });
  };

  // ---------------------------------------------------------------------------
  // 4. Crisp Acoustic Wooden Pipa (replaces distorted/metallic synth stabs)
  // ---------------------------------------------------------------------------
  const playPipa = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan = 0,
    bright = true,
  ): void => {
    if (t >= durationSec - 0.04) return;
    const safeDur = Math.max(0.045, Math.min(dur, durationSec - t - 0.018));
    const o1 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    o1.setPeriodicWave(pipaWave);
    o1.frequency.setValueAtTime(freq * 1.014, t);
    o1.frequency.exponentialRampToValueAtTime(freq, t + 0.012);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(2.0, t);
    lp.frequency.setValueAtTime(Math.min(7600, freq * (bright ? 7.0 : 5.2)), t);
    lp.frequency.exponentialRampToValueAtTime(
      Math.max(480, freq * 1.75),
      t + Math.min(0.14, safeDur * 0.55),
    );

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol * 1.1, t + 0.0018);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o1.connect(lp);
    lp.connect(env);
    env.connect(panner);
    sendTo(panner, 0.34);

    o1.start(t);
    o1.stop(Math.min(durationSec, t + safeDur + 0.018));
  };

  // ---------------------------------------------------------------------------
  // 5. Bamboo Dizi / Xiao Flute
  // ---------------------------------------------------------------------------
  const playDizi = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan = 0,
    airy = true,
  ): void => {
    if (t >= durationSec - 0.05) return;
    const safeDur = Math.max(0.08, Math.min(dur, durationSec - t - 0.025));
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const harmGain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.985, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + Math.min(0.04, safeDur * 0.2));
    harm.frequency.setValueAtTime(freq * 2, t);
    harmGain.gain.setValueAtTime(airy ? 0.11 : 0.07, t);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.3, t);
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.007, t + Math.min(0.35, safeDur * 0.45));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const attack = Math.min(0.14, safeDur * 0.25);
    const releaseStart = Math.max(t + attack, t + safeDur - 0.24);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + attack);
    env.gain.setValueAtTime(vol * 0.92, releaseStart);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    osc.connect(env);
    harm.connect(harmGain);
    harmGain.connect(env);
    env.connect(panner);
    sendTo(panner, 0.56);

    const breath = ctx.createBufferSource();
    breath.buffer = noiseBuffer;
    breath.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(4600, freq * 2.5), t);
    bp.Q.setValueAtTime(5.2, t);
    const bEnv = ctx.createGain();
    bEnv.gain.setValueAtTime(EPS, t);
    bEnv.gain.linearRampToValueAtTime(vol * (airy ? 0.14 : 0.09), t + attack);
    bEnv.gain.exponentialRampToValueAtTime(EPS, t + safeDur);
    breath.connect(bp);
    bp.connect(bEnv);
    bEnv.connect(panner);

    const stopAt = Math.min(durationSec, t + safeDur + 0.025);
    osc.start(t);
    harm.start(t);
    lfo.start(t);
    breath.start(t, nextNoiseOffset());
    osc.stop(stopAt);
    harm.stop(stopAt);
    lfo.stop(stopAt);
    breath.stop(stopAt);
  };

  // ---------------------------------------------------------------------------
  // 6. Silky Bowed Erhu / Jinghu
  // ---------------------------------------------------------------------------
  const playErhu = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    fromFreq: number | null,
    scoop = 1,
    tailDip = 1,
    pan = 0.05,
    bright = false,
  ): void => {
    if (t >= durationSec - 0.06 || dur < 0.04) return;
    const safeDur = Math.min(dur, durationSec - t - 0.025);
    const bowed = ctx.createOscillator();
    const tri = ctx.createOscillator();
    const triG = ctx.createGain();
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    bowed.setPeriodicWave(bowedWave);
    tri.type = 'sine';
    triG.gain.setValueAtTime(0.24, t);

    const startF = fromFreq !== null ? fromFreq : freq * scoop;
    const slideDur = Math.min(safeDur * 0.34, fromFreq !== null ? 0.072 : 0.056);
    if (Math.abs(startF - freq) > 0.8 && slideDur >= 0.01) {
      bowed.frequency.setValueAtTime(startF, t);
      bowed.frequency.exponentialRampToValueAtTime(freq, t + slideDur);
      tri.frequency.setValueAtTime(startF, t);
      tri.frequency.exponentialRampToValueAtTime(freq, t + slideDur);
    } else {
      bowed.frequency.setValueAtTime(freq, t);
      tri.frequency.setValueAtTime(freq, t);
    }

    if (tailDip !== 1 && safeDur > 0.24) {
      const dipStart = t + safeDur - 0.095;
      bowed.frequency.setValueAtTime(freq, dipStart);
      bowed.frequency.exponentialRampToValueAtTime(freq * tailDip, t + safeDur - 0.01);
      tri.frequency.setValueAtTime(freq, dipStart);
      tri.frequency.exponentialRampToValueAtTime(freq * tailDip, t + safeDur - 0.01);
    }

    let lfo: OscillatorNode | null = null;
    if (safeDur >= 0.22) {
      lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(bright ? 5.9 : 5.4, t);
      const vibDelay = Math.min(0.09, safeDur * 0.25);
      lfoG.gain.setValueAtTime(0, t + vibDelay);
      lfoG.gain.linearRampToValueAtTime(
        freq * (bright ? 0.0095 : 0.0075),
        t + Math.min(0.28, safeDur * 0.65),
      );
      lfo.connect(lfoG);
      lfoG.connect(bowed.frequency);
      lfoG.connect(tri.frequency);
    }

    f1.type = 'peaking';
    f1.frequency.setValueAtTime(bright ? 1320 : 1040, t);
    f1.Q.setValueAtTime(2.6, t);
    f1.gain.setValueAtTime(bright ? 4.8 : 3.8, t);

    f2.type = 'peaking';
    f2.frequency.setValueAtTime(bright ? 2480 : 2100, t);
    f2.Q.setValueAtTime(3.0, t);
    f2.gain.setValueAtTime(bright ? 3.2 : 2.2, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright ? 4200 : 3400, t);

    const atk = Math.min(0.048, safeDur * 0.26);
    const rel = Math.min(0.08, safeDur * 0.28);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + atk);
    env.gain.setValueAtTime(vol * 0.9, Math.max(t + atk + 0.01, t + safeDur - rel));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    bowed.connect(f1);
    tri.connect(triG);
    triG.connect(f1);
    f1.connect(f2);
    f2.connect(lp);
    lp.connect(env);
    env.connect(panner);
    sendTo(panner, 0.5);

    const stopAt = Math.min(durationSec, t + safeDur + 0.025);
    bowed.start(t);
    tri.start(t);
    bowed.stop(stopAt);
    tri.stop(stopAt);
    if (lfo) {
      lfo.start(t);
      lfo.stop(stopAt);
    }
  };

  // ---------------------------------------------------------------------------
  // 7. Warm Orchestral Strings Ensemble (replaces aggressive EDM supersaws)
  // ---------------------------------------------------------------------------
  const playStringsPad = (
    t: number,
    freqs: readonly number[],
    dur: number,
    vol: number,
    brightness = 2400,
  ): void => {
    if (t >= durationSec - 0.06) return;
    const safeDur = Math.max(0.12, Math.min(dur, durationSec - t - 0.02));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(0.65, t);
    lp.frequency.setValueAtTime(brightness * 0.72, t);
    lp.frequency.linearRampToValueAtTime(brightness, t + safeDur * 0.65);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(210, t);

    const env = ctx.createGain();
    const atk = Math.min(0.16, safeDur * 0.28);
    const rel = Math.min(0.22, safeDur * 0.3);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + atk);
    env.gain.setValueAtTime(vol * 0.92, Math.max(t + atk + 0.01, t + safeDur - rel));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    lp.connect(hp);
    hp.connect(env);
    sendTo(env, 0.56);

    const detunes: ReadonlyArray<[number, number]> = [
      [-8, -0.42],
      [8, 0.42],
    ];
    const stopAt = Math.min(durationSec, t + safeDur + 0.025);
    for (const f of freqs) {
      for (const [cents, pan] of detunes) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(stringsWave);
        o.frequency.setValueAtTime(f, t);
        o.detune.setValueAtTime(cents, t);
        const p = makePanner(pan);
        o.connect(p);
        p.connect(lp);
        o.start(t);
        o.stop(stopAt);
      }
    }
  };

  // ---------------------------------------------------------------------------
  // 8. Warm Fingerstyle Pop/Acoustic Bass (zero acid square/distortion)
  // ---------------------------------------------------------------------------
  const playFingerBass = (
    t: number,
    freq: number,
    dur: number,
    vol = 0.26,
    punch = 1.0,
  ): void => {
    if (t >= durationSec - 0.04) return;
    const safeDur = Math.max(0.05, Math.min(dur, durationSec - t - 0.015));
    const sub = ctx.createOscillator();
    const body = ctx.createOscillator();
    const bodyG = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    sub.type = 'sine';
    body.type = 'triangle';
    sub.frequency.setValueAtTime(freq, t);
    body.frequency.setValueAtTime(freq * 2, t);
    bodyG.gain.setValueAtTime(0.28 * punch, t);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.1, t);
    lp.frequency.setValueAtTime(520 * punch, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + Math.min(0.11, safeDur * 0.6));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.006);
    env.gain.setValueAtTime(vol * 0.86, Math.max(t + 0.015, t + safeDur - 0.045));
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    sub.connect(lp);
    body.connect(bodyG);
    bodyG.connect(lp);
    lp.connect(env);
    env.connect(dryBus);

    const stopAt = Math.min(durationSec, t + safeDur + 0.018);
    sub.start(t);
    body.start(t);
    sub.stop(stopAt);
    body.stop(stopAt);
  };

  // ---------------------------------------------------------------------------
  // 9. Celesta & Anime Wind-Chime Sparkles
  // ---------------------------------------------------------------------------
  const playCelesta = (
    t: number,
    freq: number,
    dur: number,
    vol = 0.1,
    pan = 0,
  ): void => {
    if (t >= durationSec - 0.04) return;
    const safeDur = Math.max(0.06, Math.min(dur, durationSec - t - 0.02));
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const o2g = ctx.createGain();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    o1.type = 'sine';
    o2.type = 'sine';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 3, t);
    o2g.gain.setValueAtTime(0.11, t);
    o2g.gain.exponentialRampToValueAtTime(EPS, t + Math.min(0.12, safeDur * 0.5));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS, t + safeDur);

    o1.connect(env);
    o2.connect(o2g);
    o2g.connect(env);
    env.connect(panner);
    sendTo(panner, 0.58);

    const stopAt = Math.min(durationSec, t + safeDur + 0.02);
    o1.start(t);
    o2.start(t);
    o1.stop(stopAt);
    o2.stop(stopAt);
  };

  const playWindChime = (t: number, baseFreq: number, vol = 0.065, pan = 0): void => {
    const ratios = [1, 1.125, 1.5, 1.875, 2.0];
    ratios.forEach((r, idx) => {
      playCelesta(t + idx * 0.036, baseFreq * r, 0.72, vol * (1 - idx * 0.1), pan + (idx - 2) * 0.12);
    });
  };

  // ---------------------------------------------------------------------------
  // 10. Natural Pop-Rock Drums & Traditional Chinese Percussion
  // ---------------------------------------------------------------------------
  const playPopKick = (t: number, vol = 0.44, tight = false): void => {
    if (t >= durationSec - 0.04) return;
    const o = ctx.createOscillator();
    const e = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(tight ? 142 : 132, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.085);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.002);
    e.gain.exponentialRampToValueAtTime(EPS, t + (tight ? 0.19 : 0.24));
    o.connect(e);
    e.connect(dryBus);
    o.start(t);
    o.stop(Math.min(durationSec, t + 0.26));

    // Soft acoustic beater thump
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, t);
    bp.Q.setValueAtTime(1.5, t);
    const ne = ctx.createGain();
    ne.gain.setValueAtTime(EPS, t);
    ne.gain.linearRampToValueAtTime(vol * 0.16, t + 0.0015);
    ne.gain.exponentialRampToValueAtTime(EPS, t + 0.022);
    n.connect(bp);
    bp.connect(ne);
    ne.connect(dryBus);
    n.start(t, nextNoiseOffset(), 0.028);
  };

  const playPopSnare = (t: number, vol = 0.24, rim = false): void => {
    if (t >= durationSec - 0.04) return;
    const body = ctx.createOscillator();
    const be = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(rim ? 290 : 210, t);
    body.frequency.exponentialRampToValueAtTime(rim ? 170 : 126, t + 0.055);
    be.gain.setValueAtTime(EPS, t);
    be.gain.linearRampToValueAtTime(vol * 0.56, t + 0.0015);
    be.gain.exponentialRampToValueAtTime(EPS, t + (rim ? 0.055 : 0.1));
    body.connect(be);
    be.connect(dryBus);
    body.start(t);
    body.stop(Math.min(durationSec, t + 0.11));

    const wire = ctx.createBufferSource();
    wire.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(rim ? 3100 : 2350, t);
    bp.Q.setValueAtTime(0.9, t);
    const ne = ctx.createGain();
    const nDur = rim ? 0.068 : 0.155;
    ne.gain.setValueAtTime(EPS, t);
    ne.gain.linearRampToValueAtTime(vol * 0.85, t + 0.0015);
    ne.gain.exponentialRampToValueAtTime(EPS, t + nDur);
    wire.connect(bp);
    bp.connect(ne);
    sendTo(ne, rim ? 0.1 : 0.24);
    wire.start(t, nextNoiseOffset(), nDur + 0.018);
  };

  const playHiHat = (t: number, open: boolean, vol: number, pan = -0.18): void => {
    if (t >= durationSec - 0.04) return;
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7800, t);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(13500, t);
    const e = ctx.createGain();
    const d = open ? 0.19 : 0.042;
    const p = makePanner(pan);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol * 0.85, t + 0.001);
    e.gain.exponentialRampToValueAtTime(EPS, t + d);
    n.connect(hp);
    hp.connect(lp);
    lp.connect(e);
    e.connect(p);
    sendTo(p, open ? 0.16 : 0.06);
    n.start(t, nextNoiseOffset(), d + 0.015);
  };

  const playCrash = (t: number, vol = 0.17): void => {
    if (t >= durationSec - 0.06) return;
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    n.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, t);
    const e = ctx.createGain();
    const d = Math.min(1.25, durationSec - t - 0.02);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.008);
    e.gain.exponentialRampToValueAtTime(EPS, t + d);
    n.connect(hp);
    hp.connect(e);
    sendTo(e, 0.45);
    n.start(t, nextNoiseOffset());
    n.stop(Math.min(durationSec, t + d + 0.02));
  };

  const playTanggu = (t: number, vol = 0.44, pitch = 1): void => {
    if (t >= durationSec - 0.04) return;
    const o = ctx.createOscillator();
    const e = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(144 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(52 * pitch, t + 0.115);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.002);
    e.gain.exponentialRampToValueAtTime(EPS, t + 0.34);
    o.connect(e);
    sendTo(e, 0.18);
    o.start(t);
    o.stop(Math.min(durationSec, t + 0.36));

    const slap = ctx.createBufferSource();
    slap.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(780 * pitch, t);
    bp.Q.setValueAtTime(1.5, t);
    const se = ctx.createGain();
    se.gain.setValueAtTime(EPS, t);
    se.gain.linearRampToValueAtTime(vol * 0.26, t + 0.0015);
    se.gain.exponentialRampToValueAtTime(EPS, t + 0.04);
    slap.connect(bp);
    bp.connect(se);
    se.connect(dryBus);
    slap.start(t, nextNoiseOffset(), 0.048);
  };

  const playBangu = (t: number, vol = 0.2, accent = false, pan = 0.22): void => {
    if (t >= durationSec - 0.04) return;
    const base = accent ? 1160 : 940;
    const o = ctx.createOscillator();
    const ov = ctx.createOscillator();
    const ovg = ctx.createGain();
    const e = ctx.createGain();
    const p = makePanner(pan);
    o.type = 'sine';
    ov.type = 'triangle';
    o.frequency.setValueAtTime(base * 1.1, t);
    o.frequency.exponentialRampToValueAtTime(base, t + 0.015);
    ov.frequency.setValueAtTime(base * 2.15, t);
    ovg.gain.setValueAtTime(0.24, t);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.001);
    e.gain.exponentialRampToValueAtTime(EPS, t + 0.056);
    o.connect(e);
    ov.connect(ovg);
    ovg.connect(e);
    e.connect(p);
    sendTo(p, 0.16);
    const stopAt = Math.min(durationSec, t + 0.068);
    o.start(t);
    ov.start(t);
    o.stop(stopAt);
    ov.stop(stopAt);
  };

  const playWoodblock = (t: number, vol = 0.19, high = false, pan = 0.15): void => {
    if (t >= durationSec - 0.04) return;
    const base = high ? 980 : 760;
    const o = ctx.createOscillator();
    const ov = ctx.createOscillator();
    const ovg = ctx.createGain();
    const e = ctx.createGain();
    const p = makePanner(pan);
    o.type = 'sine';
    ov.type = 'triangle';
    o.frequency.setValueAtTime(base * 1.06, t);
    o.frequency.exponentialRampToValueAtTime(base, t + 0.018);
    ov.frequency.setValueAtTime(base * 2.02, t);
    ovg.gain.setValueAtTime(0.25, t);
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.0012);
    e.gain.exponentialRampToValueAtTime(EPS, t + 0.068);
    o.connect(e);
    ov.connect(ovg);
    ovg.connect(e);
    e.connect(p);
    sendTo(p, 0.16);
    const stopAt = Math.min(durationSec, t + 0.08);
    o.start(t);
    ov.start(t);
    o.stop(stopAt);
    ov.stop(stopAt);
  };

  const playClapper = (t: number, vol = 0.22, pan = -0.22): void => {
    if (t >= durationSec - 0.04) return;
    const p = makePanner(pan);
    sendTo(p, 0.18);
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2150, t);
    bp.Q.setValueAtTime(3.2, t);
    const e = ctx.createGain();
    e.gain.setValueAtTime(EPS, t);
    e.gain.linearRampToValueAtTime(vol, t + 0.001);
    e.gain.exponentialRampToValueAtTime(EPS, t + 0.042);
    n.connect(bp);
    bp.connect(e);
    e.connect(p);
    n.start(t, nextNoiseOffset(), 0.05);
  };

  const playOperaGong = (
    t: number,
    kind: 'da' | 'xiao' = 'da',
    vol = 0.34,
    pan = 0,
  ): void => {
    if (t >= durationSec - 0.08) return;
    const p = makePanner(pan);
    sendTo(p, 0.56);
    const isXiao = kind === 'xiao';
    const partials: ReadonlyArray<[number, number, number, number]> = isXiao
      ? [
          [520, 560, 0.22, 0.72],
          [820, 860, 0.16, 0.62],
          [1240, 1290, 0.11, 0.5],
        ]
      : [
          [146.83, 140, 0.3, 2.2],
          [293.66, 286, 0.24, 1.9],
          [440.0, 434, 0.16, 1.6],
          [587.33, 582, 0.14, 1.4],
          [880.0, 874, 0.08, 1.05],
        ];
    for (const [f0, f1, amp, dur] of partials) {
      const safeDur = Math.min(dur, durationSec - t - 0.04);
      if (safeDur <= 0.04) continue;
      const o = ctx.createOscillator();
      const e = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + safeDur * 0.5);
      e.gain.setValueAtTime(EPS, t);
      e.gain.linearRampToValueAtTime(vol * amp, t + 0.008);
      e.gain.exponentialRampToValueAtTime(EPS, t + safeDur);
      o.connect(e);
      e.connect(p);
      o.start(t);
      o.stop(Math.min(durationSec, t + safeDur + 0.02));
    }
  };

  return {
    ctx,
    durationSec,
    dryBus,
    reverbSend,
    noiseBuffer,
    sendTo,
    makePanner,
    nextNoiseOffset,
    playVocaloidVoice,
    playPiano,
    playPianoChord,
    playGuzheng,
    playGuzhengGliss,
    playPipa,
    playDizi,
    playErhu,
    playStringsPad,
    playFingerBass,
    playCelesta,
    playWindChime,
    playPopKick,
    playPopSnare,
    playHiHat,
    playCrash,
    playTanggu,
    playBangu,
    playWoodblock,
    playClapper,
    playOperaGong,
  };
}
