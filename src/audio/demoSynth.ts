const BPM = 128;
const BEAT_SEC = 60 / BPM; // 0.46875s
const BAR_SEC = BEAT_SEC * 4; // 1.875s
const DURATION_SEC = 46.0; // 24 bars (45.0s) + 1.0s tail
const EPS = 0.0001;

// D minor / D minor pentatonic pitch palette (Hz).
const N = {
  D2: 73.42,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  C6: 1046.5,
  D6: 1174.66,
} as const;

type ChordName = 'Dm' | 'Bb' | 'C' | 'A7';

interface ChordSpec {
  bass: number;
  bassOct: number;
  pad: readonly [number, number, number];
  arp: readonly number[];
}

const CHORDS: Record<ChordName, ChordSpec> = {
  Dm: {
    bass: N.D2,
    bassOct: N.D3,
    pad: [N.D4, N.F4, N.A4],
    arp: [N.D4, N.F4, N.A4, N.D5, N.F5, N.A5],
  },
  Bb: {
    bass: N.Bb2,
    bassOct: N.Bb3,
    pad: [N.D4, N.F4, N.Bb4],
    arp: [N.D4, N.F4, N.A4, N.C5, N.D5, N.F5],
  },
  C: {
    bass: N.C3,
    bassOct: N.C4,
    pad: [N.C4, N.E4, N.G4],
    arp: [N.C4, N.D4, N.G4, N.A4, N.C5, N.G5],
  },
  A7: {
    bass: N.A2,
    bassOct: N.A3,
    pad: [N.E4, N.A4, N.Cs5],
    arp: [N.D4, N.G4, N.A4, N.C5, N.D5, N.A5],
  },
};

function beat(b: number): number {
  return b * BEAT_SEC;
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

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 1.6): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x2f6e2b1d;
  for (let i = 0; i < length; i += 1) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = (seed / 0x100000000) * 2;
  }
  return buffer;
}

function createReverbImpulse(ctx: BaseAudioContext, seconds = 0.9): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds);
  const preDelaySamples = Math.floor(ctx.sampleRate * 0.014);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  let seed = 0x7c319f05;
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
      const progress = (i - preDelaySamples) / (length - preDelaySamples);
      const decay = Math.pow(1 - progress, 2.8);
      // Gentle progressive low-pass damping for warm studio reverb.
      const damp = 0.22 + (1 - progress) * 0.42;
      lp += damp * (nextRand() - lp);
      data[i] = lp * decay;
    }
  }
  return buffer;
}

type MelodyNote = readonly [offsetBeats: number, freq: number, durBeats: number];

/**
 * Synthesizes the 46.0s (24 bars @ 128 BPM + 1.0s tail) stereo demo track
 * "墨刃惊鸿" in D minor pentatonic with an ink-to-glitch drop at 22.5s
 * and an ink return at 41.25s.
 */
export async function synthesizeDemoTrack(
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const sr = Math.round(
    Math.max(22050, Math.min(96000, Number.isFinite(sampleRate) ? sampleRate : 44100)),
  );
  const OfflineCtor = getOfflineAudioContextCtor();
  const ctx = new OfflineCtor(2, Math.ceil(DURATION_SEC * sr), sr);

  const noiseBuffer = createNoiseBuffer(ctx, 1.6);

  // Master bus: dry + warm reverb send -> glue compressor -> master gain.
  const dryBus = ctx.createGain();
  dryBus.gain.setValueAtTime(1.0, 0);

  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.28, 0);
  // Crisp pre-drop breath before beat 48 (22.5s).
  reverbSend.gain.setValueAtTime(0.28, beat(47.55));
  reverbSend.gain.linearRampToValueAtTime(0.04, beat(47.66));
  reverbSend.gain.setValueAtTime(0.04, beat(47.96));
  reverbSend.gain.linearRampToValueAtTime(0.3, beat(48.0));

  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, 0.9);

  const reverbHp = ctx.createBiquadFilter();
  reverbHp.type = 'highpass';
  reverbHp.frequency.setValueAtTime(220, 0);

  const reverbLp = ctx.createBiquadFilter();
  reverbLp.type = 'lowpass';
  reverbLp.frequency.setValueAtTime(5200, 0);

  const sidechainBus = ctx.createGain();
  sidechainBus.gain.setValueAtTime(1.0, 0);
  const sidechainRev = ctx.createGain();
  sidechainRev.gain.setValueAtTime(0.34, 0);
  sidechainBus.connect(dryBus);
  sidechainBus.connect(sidechainRev);
  sidechainRev.connect(reverbSend);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-10, 0);
  compressor.knee.setValueAtTime(12, 0);
  compressor.ratio.setValueAtTime(4, 0);
  compressor.attack.setValueAtTime(0.004, 0);
  compressor.release.setValueAtTime(0.14, 0);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.82, 0);
  // Smooth tail fade-out to exact silence before 46.0s.
  masterGain.gain.setValueAtTime(0.82, 45.25);
  masterGain.gain.linearRampToValueAtTime(0.0, 45.95);

  dryBus.connect(compressor);
  reverbSend.connect(convolver);
  convolver.connect(reverbHp);
  reverbHp.connect(reverbLp);
  reverbLp.connect(compressor);
  compressor.connect(masterGain);
  masterGain.connect(ctx.destination);

  // Sidechain pump on chorus beats 48..79.
  for (let b = 48; b < 80; b += 1) {
    const t = beat(b);
    sidechainBus.gain.setValueAtTime(0.2, t);
    sidechainBus.gain.exponentialRampToValueAtTime(1.0, t + BEAT_SEC * 0.72);
  }
  sidechainBus.gain.setValueAtTime(0.28, beat(80));
  sidechainBus.gain.exponentialRampToValueAtTime(1.0, beat(81));

  let noiseIdx = 0;
  const nextNoiseOffset = (): number => {
    const off = (noiseIdx * 0.137) % 1.1;
    noiseIdx += 1;
    return off;
  };

  const makePanner = (pan: number): StereoPannerNode => {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, 0);
    return p;
  };

  const sendTo = (node: AudioNode, revAmount: number, dest: AudioNode = dryBus): void => {
    node.connect(dest);
    if (revAmount > 0) {
      const send = ctx.createGain();
      send.gain.setValueAtTime(revAmount, 0);
      node.connect(send);
      send.connect(reverbSend);
    }
  };

  const playGuzheng = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan = 0,
    rev = 0.4,
  ): void => {
    if (t >= DURATION_SEC - 0.04) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc2Gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 1.0022, t);
    osc2Gain.gain.setValueAtTime(0.32, t);

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.4, t);
    filter.frequency.setValueAtTime(Math.min(8800, freq * 7.2), t);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(360, freq * 1.45),
      t + Math.min(0.26, dur * 0.5),
    );

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.0025);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(panner);
    sendTo(panner, rev);

    const stopAt = Math.min(DURATION_SEC, t + dur + 0.02);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  };

  const playDiziPad = (
    t: number,
    freq: number,
    dur: number,
    vol: number,
    pan = 0,
  ): void => {
    if (t >= DURATION_SEC - 0.05) return;
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const harmGain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    osc.type = 'sine';
    harm.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    harm.frequency.setValueAtTime(freq * 2, t);
    harmGain.gain.setValueAtTime(0.08, t);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.2, t);
    lfoGain.gain.setValueAtTime(0, t);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.0075, t + Math.min(0.45, dur * 0.4));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const attack = Math.min(0.22, dur * 0.3);
    const releaseStart = Math.max(t + attack, t + dur - 0.32);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + attack);
    env.gain.setValueAtTime(vol, releaseStart);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(env);
    harm.connect(harmGain);
    harmGain.connect(env);
    env.connect(panner);
    sendTo(panner, 0.56);

    // Subtle airy breath overtone.
    const breath = ctx.createBufferSource();
    breath.buffer = noiseBuffer;
    breath.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(Math.min(4800, freq * 2.6), t);
    bp.Q.setValueAtTime(6.0, t);
    const bEnv = ctx.createGain();
    bEnv.gain.setValueAtTime(EPS, t);
    bEnv.gain.linearRampToValueAtTime(vol * 0.14, t + attack);
    bEnv.gain.exponentialRampToValueAtTime(EPS, t + dur);
    breath.connect(bp);
    bp.connect(bEnv);
    bEnv.connect(panner);

    const stopAt = Math.min(DURATION_SEC, t + dur + 0.03);
    osc.start(t);
    harm.start(t);
    lfo.start(t);
    breath.start(t, nextNoiseOffset());
    osc.stop(stopAt);
    harm.stop(stopAt);
    lfo.stop(stopAt);
    breath.stop(stopAt);
  };

  const playTaiko = (t: number, vol = 0.44, pitch = 1): void => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(138 * pitch, t);
    osc.frequency.exponentialRampToValueAtTime(48 * pitch, t + 0.12);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.34);
    osc.connect(env);
    sendTo(env, 0.14);
    osc.start(t);
    osc.stop(Math.min(DURATION_SEC, t + 0.36));

    const slap = ctx.createBufferSource();
    slap.buffer = noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(760 * pitch, t);
    bp.Q.setValueAtTime(1.5, t);
    const sEnv = ctx.createGain();
    sEnv.gain.setValueAtTime(EPS, t);
    sEnv.gain.linearRampToValueAtTime(vol * 0.28, t + 0.0015);
    sEnv.gain.exponentialRampToValueAtTime(EPS, t + 0.042);
    slap.connect(bp);
    bp.connect(sEnv);
    sEnv.connect(dryBus);
    slap.start(t, nextNoiseOffset(), 0.05);
  };

  const playWoodblock = (t: number, vol = 0.2, high = false, pan = 0.14): void => {
    const base = high ? 980 : 760;
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    const overGain = ctx.createGain();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    osc.type = 'sine';
    over.type = 'triangle';
    osc.frequency.setValueAtTime(base * 1.06, t);
    osc.frequency.exponentialRampToValueAtTime(base, t + 0.018);
    over.frequency.setValueAtTime(base * 2.02, t);
    overGain.gain.setValueAtTime(0.28, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.0012);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.068);

    osc.connect(env);
    over.connect(overGain);
    overGain.connect(env);
    env.connect(panner);
    sendTo(panner, 0.16);

    const stopAt = Math.min(DURATION_SEC, t + 0.08);
    osc.start(t);
    over.start(t);
    osc.stop(stopAt);
    over.stop(stopAt);
  };

  const playSubBass = (t: number, freq: number, dur: number, vol = 0.26): void => {
    const osc = ctx.createOscillator();
    const tri = ctx.createOscillator();
    const triGain = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'sine';
    tri.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    tri.frequency.setValueAtTime(freq * 2, t);
    triGain.gain.setValueAtTime(0.18, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.012);
    env.gain.setValueAtTime(vol, Math.max(t + 0.015, t + dur - 0.06));
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(lp);
    tri.connect(triGain);
    triGain.connect(lp);
    lp.connect(env);
    env.connect(dryBus);

    const stopAt = Math.min(DURATION_SEC, t + dur + 0.02);
    osc.start(t);
    tri.start(t);
    osc.stop(stopAt);
    tri.stop(stopAt);
  };

  const playOctaveBass = (t: number, freq: number, dur: number, vol = 0.24): void => {
    const saw = ctx.createOscillator();
    const sq = ctx.createOscillator();
    const sqGain = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    saw.type = 'sawtooth';
    sq.type = 'square';
    saw.frequency.setValueAtTime(freq, t);
    sq.frequency.setValueAtTime(freq * 0.998, t);
    sqGain.gain.setValueAtTime(0.38, t);

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(2.0, t);
    lp.frequency.setValueAtTime(1180, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + Math.min(0.12, dur * 0.7));

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.003);
    env.gain.setValueAtTime(vol * 0.85, Math.max(t + 0.01, t + dur - 0.035));
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    saw.connect(lp);
    sq.connect(sqGain);
    sqGain.connect(lp);
    lp.connect(env);
    env.connect(dryBus);

    const stopAt = Math.min(DURATION_SEC, t + dur + 0.015);
    saw.start(t);
    sq.start(t);
    saw.stop(stopAt);
    sq.stop(stopAt);
  };

  const playElectroKick = (t: number, vol = 0.56): void => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(185, t);
    osc.frequency.exponentialRampToValueAtTime(44, t + 0.082);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.0015);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.26);
    osc.connect(env);
    env.connect(dryBus);
    osc.start(t);
    osc.stop(Math.min(DURATION_SEC, t + 0.28));

    const click = ctx.createOscillator();
    const cEnv = ctx.createGain();
    click.type = 'sine';
    click.frequency.setValueAtTime(1450, t);
    click.frequency.exponentialRampToValueAtTime(180, t + 0.014);
    cEnv.gain.setValueAtTime(vol * 0.22, t);
    cEnv.gain.exponentialRampToValueAtTime(EPS, t + 0.018);
    click.connect(cEnv);
    cEnv.connect(dryBus);
    click.start(t);
    click.stop(Math.min(DURATION_SEC, t + 0.022));
  };

  const playElectroSnare = (t: number, vol = 0.3, tight = false): void => {
    const body = ctx.createOscillator();
    const bEnv = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(220, t);
    body.frequency.exponentialRampToValueAtTime(118, t + 0.075);
    bEnv.gain.setValueAtTime(EPS, t);
    bEnv.gain.linearRampToValueAtTime(vol * 0.6, t + 0.0012);
    bEnv.gain.exponentialRampToValueAtTime(EPS, t + (tight ? 0.065 : 0.11));
    body.connect(bEnv);
    bEnv.connect(dryBus);
    body.start(t);
    body.stop(Math.min(DURATION_SEC, t + 0.12));

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(tight ? 2300 : 1850, t);
    const nEnv = ctx.createGain();
    const nDur = tight ? 0.08 : 0.17;
    nEnv.gain.setValueAtTime(EPS, t);
    nEnv.gain.linearRampToValueAtTime(vol, t + 0.0012);
    nEnv.gain.exponentialRampToValueAtTime(EPS, t + nDur);
    noise.connect(hp);
    hp.connect(nEnv);
    sendTo(nEnv, tight ? 0.08 : 0.24);
    noise.start(t, nextNoiseOffset(), nDur + 0.02);
  };

  const playHiHat = (t: number, open: boolean, vol: number, pan = -0.18): void => {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7600, t);
    const env = ctx.createGain();
    const dur = open ? 0.21 : 0.044;
    const panner = makePanner(pan);
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.001);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);
    noise.connect(hp);
    hp.connect(env);
    env.connect(panner);
    sendTo(panner, open ? 0.14 : 0.05);
    noise.start(t, nextNoiseOffset(), dur + 0.015);
  };

  const playCrash = (t: number, vol = 0.2): void => {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3600, t);
    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.008);
    env.gain.exponentialRampToValueAtTime(EPS, t + 1.35);
    noise.connect(hp);
    hp.connect(env);
    sendTo(env, 0.48);
    noise.start(t, nextNoiseOffset());
    noise.stop(Math.min(DURATION_SEC, t + 1.4));
  };

  const playSupersawChord = (
    t: number,
    freqs: readonly number[],
    dur: number,
    vol = 0.09,
    cutoffEnd = 3400,
  ): void => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.setValueAtTime(0.9, t);
    lp.frequency.setValueAtTime(2100, t);
    lp.frequency.linearRampToValueAtTime(cutoffEnd, t + dur);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(250, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.025);
    env.gain.setValueAtTime(vol, Math.max(t + 0.03, t + dur - 0.09));
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    lp.connect(hp);
    hp.connect(env);
    env.connect(sidechainBus);

    const detunes: ReadonlyArray<[number, number]> = [
      [-14, -0.45],
      [0, 0],
      [14, 0.45],
    ];
    const stopAt = Math.min(DURATION_SEC, t + dur + 0.02);
    for (const freq of freqs) {
      for (const [cents, pan] of detunes) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.setValueAtTime(cents, t);
        const panner = makePanner(pan);
        osc.connect(panner);
        panner.connect(lp);
        osc.start(t);
        osc.stop(stopAt);
      }
    }
  };

  const playLead = (
    t: number,
    freq: number,
    prevFreq: number | null,
    dur: number,
    vol = 0.16,
  ): void => {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const oscHi = ctx.createOscillator();
    const oscHiGain = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    const vocalPeak = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    oscHi.type = 'square';
    osc1.detune.setValueAtTime(-8, t);
    osc2.detune.setValueAtTime(8, t);
    oscHiGain.gain.setValueAtTime(0.14, t);

    if (prevFreq !== null && Math.abs(prevFreq - freq) > 1) {
      osc1.frequency.setValueAtTime(prevFreq, t);
      osc1.frequency.exponentialRampToValueAtTime(freq, t + 0.028);
      osc2.frequency.setValueAtTime(prevFreq, t);
      osc2.frequency.exponentialRampToValueAtTime(freq, t + 0.028);
      oscHi.frequency.setValueAtTime(prevFreq * 2, t);
      oscHi.frequency.exponentialRampToValueAtTime(freq * 2, t + 0.028);
    } else {
      osc1.frequency.setValueAtTime(freq, t);
      osc2.frequency.setValueAtTime(freq, t);
      oscHi.frequency.setValueAtTime(freq * 2, t);
    }

    let lfo: OscillatorNode | null = null;
    if (dur >= 0.26) {
      lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(5.8, t);
      lfoGain.gain.setValueAtTime(0, t + 0.06);
      lfoGain.gain.linearRampToValueAtTime(freq * 0.007, t + Math.min(0.24, dur * 0.6));
      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);
      lfoGain.connect(osc2.frequency);
    }

    lp.type = 'lowpass';
    lp.Q.setValueAtTime(1.8, t);
    lp.frequency.setValueAtTime(Math.min(7800, freq * 6.2), t);
    lp.frequency.exponentialRampToValueAtTime(
      Math.max(900, freq * 2.9),
      t + Math.min(0.16, dur * 0.6),
    );

    vocalPeak.type = 'peaking';
    vocalPeak.frequency.setValueAtTime(1850, t);
    vocalPeak.Q.setValueAtTime(1.4, t);
    vocalPeak.gain.setValueAtTime(3.2, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.007);
    env.gain.setValueAtTime(vol * 0.9, Math.max(t + 0.015, t + dur - 0.04));
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc1.connect(lp);
    osc2.connect(lp);
    oscHi.connect(oscHiGain);
    oscHiGain.connect(lp);
    lp.connect(vocalPeak);
    vocalPeak.connect(env);
    sendTo(env, 0.42);

    const stopAt = Math.min(DURATION_SEC, t + dur + 0.02);
    osc1.start(t);
    osc2.start(t);
    oscHi.start(t);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    oscHi.stop(stopAt);
    if (lfo) {
      lfo.start(t);
      lfo.stop(stopAt);
    }
  };

  const playCrystalPluck = (
    t: number,
    freq: number,
    dur: number,
    vol = 0.13,
    pan = 0,
  ): void => {
    const osc = ctx.createOscillator();
    const over = ctx.createOscillator();
    const overGain = ctx.createGain();
    const env = ctx.createGain();
    const panner = makePanner(pan);

    osc.type = 'sine';
    over.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    over.frequency.setValueAtTime(freq * 2, t);
    overGain.gain.setValueAtTime(0.24, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(env);
    over.connect(overGain);
    overGain.connect(env);
    env.connect(panner);
    sendTo(panner, 0.56);

    const stopAt = Math.min(DURATION_SEC, t + dur + 0.02);
    osc.start(t);
    over.start(t);
    osc.stop(stopAt);
    over.stop(stopAt);
  };

  const playRiser = (startT: number, endT: number, vol = 0.22): void => {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(2.0, startT);
    bp.frequency.setValueAtTime(340, startT);
    bp.frequency.exponentialRampToValueAtTime(5800, endT);
    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(EPS, startT);
    nEnv.gain.exponentialRampToValueAtTime(vol, endT - 0.02);
    nEnv.gain.linearRampToValueAtTime(EPS, endT);
    noise.connect(bp);
    bp.connect(nEnv);
    sendTo(nEnv, 0.25);
    noise.start(startT, nextNoiseOffset());
    noise.stop(endT + 0.01);

    const sweep = ctx.createOscillator();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(N.A3, startT);
    sweep.frequency.exponentialRampToValueAtTime(N.A5, endT);
    const sBp = ctx.createBiquadFilter();
    sBp.type = 'bandpass';
    sBp.Q.setValueAtTime(3.0, startT);
    sBp.frequency.setValueAtTime(N.A3 * 2, startT);
    sBp.frequency.exponentialRampToValueAtTime(N.A5 * 2, endT);
    const sEnv = ctx.createGain();
    sEnv.gain.setValueAtTime(EPS, startT);
    sEnv.gain.exponentialRampToValueAtTime(vol * 0.42, endT - 0.02);
    sEnv.gain.linearRampToValueAtTime(EPS, endT);
    sweep.connect(sBp);
    sBp.connect(sEnv);
    sEnv.connect(dryBus);
    sweep.start(startT);
    sweep.stop(endT + 0.01);
  };

  const playGong = (t: number, vol = 0.4): void => {
    const partials: ReadonlyArray<[number, number, number]> = [
      [N.D3, 0.28, 2.55],
      [N.D4, 0.26, 2.4],
      [N.A4, 0.16, 2.1],
      [N.D5, 0.18, 1.9],
      [N.F5, 0.09, 1.55],
      [N.A5, 0.09, 1.35],
      [N.D6, 0.06, 1.05],
    ];
    for (const [freq, amp, dur] of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(EPS, t);
      env.gain.linearRampToValueAtTime(vol * amp, t + 0.008);
      env.gain.exponentialRampToValueAtTime(EPS, Math.min(DURATION_SEC - 0.08, t + dur));
      osc.connect(env);
      sendTo(env, 0.64);
      osc.start(t);
      osc.stop(Math.min(DURATION_SEC, t + dur + 0.02));
    }

    const shimmer = ctx.createBufferSource();
    shimmer.buffer = noiseBuffer;
    shimmer.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2600, t);
    bp.Q.setValueAtTime(1.4, t);
    const sEnv = ctx.createGain();
    sEnv.gain.setValueAtTime(EPS, t);
    sEnv.gain.linearRampToValueAtTime(vol * 0.22, t + 0.015);
    sEnv.gain.exponentialRampToValueAtTime(EPS, t + 1.25);
    shimmer.connect(bp);
    bp.connect(sEnv);
    sendTo(sEnv, 0.6);
    shimmer.start(t, nextNoiseOffset());
    shimmer.stop(Math.min(DURATION_SEC, t + 1.3));
  };

  // ---------------------------------------------------------------------------
  // 24-bar arrangement
  // ---------------------------------------------------------------------------

  // 1. Bars 1–4 (0–7.5s): 序·墨卷初开 — flowing guzheng, airy dizi, sparse pulse.
  const introChords: readonly ChordName[] = ['Dm', 'Bb', 'C', 'Dm'];
  const introDizi: ReadonlyArray<[number, number, number]> = [
    [0, N.A4, 3.6],
    [4, N.F4, 3.6],
    [8, N.G4, 2.5],
    [10.5, N.A4, 1.5],
    [12, N.D5, 3.6],
  ];
  introChords.forEach((name, bar) => {
    const chord = CHORDS[name];
    const b0 = bar * 4;
    const pattern = [0, 1, 2, 3, 4, 3, 2, 5];
    pattern.forEach((idx, step) => {
      const note = chord.arp[idx % chord.arp.length] ?? N.D5;
      const pan = -0.35 + (step / 7) * 0.7;
      playGuzheng(beat(b0 + step * 0.5), note, 0.78, 0.145, pan, 0.48);
    });
    playSubBass(beat(b0), chord.bass, BAR_SEC * 0.92, 0.18);
    playTaiko(beat(b0), 0.34, 0.96);
    playWoodblock(beat(b0 + 2), 0.15, bar % 2 === 1, 0.18);
  });
  for (const [b, freq, dur] of introDizi) {
    playDiziPad(beat(b), freq, beat(dur), 0.095, -0.2);
  }

  // 2. Bars 5–8 (7.5–15.0s): 主歌·字落生花 — warm groove, brisk guzheng melody.
  const verseChords: readonly ChordName[] = ['Dm', 'Bb', 'C', 'A7'];
  const verseMelody: readonly MelodyNote[] = [
    [16, N.D5, 0.75], [16.75, N.F5, 0.75], [17.5, N.G5, 1.0], [18.5, N.F5, 0.5], [19.0, N.D5, 1.0],
    [20, N.F5, 1.0], [21.0, N.G5, 0.5], [21.5, N.A5, 1.0], [22.5, N.G5, 0.5], [23.0, N.F5, 1.0],
    [24, N.C5, 0.75], [24.75, N.D5, 0.75], [25.5, N.F5, 0.5], [26.0, N.G5, 1.0], [27.0, N.F5, 0.5], [27.5, N.D5, 0.5],
    [28, N.A4, 1.0], [29.0, N.C5, 0.5], [29.5, N.D5, 1.0], [30.5, N.F5, 0.5], [31.0, N.A5, 1.0],
  ];
  verseChords.forEach((name, i) => {
    const chord = CHORDS[name];
    const b0 = (4 + i) * 4;
    // Kick on 1, 3, and syncopated "and of 3".
    playTaiko(beat(b0), 0.44, 1.0);
    playTaiko(beat(b0 + 2), 0.38, 1.04);
    playTaiko(beat(b0 + 2.5), 0.28, 1.12);
    // Crisp woodblock/rim on 2 & 4.
    playWoodblock(beat(b0 + 1), 0.21, false, 0.22);
    playWoodblock(beat(b0 + 3), 0.23, true, -0.18);
    // Soft brush hats on 8ths.
    for (let s = 0; s < 8; s += 1) {
      playHiHat(beat(b0 + s * 0.5), false, s % 2 === 1 ? 0.055 : 0.032, 0.25);
    }
    // Warm sub-bass.
    playSubBass(beat(b0), chord.bass, beat(2.0), 0.25);
    playSubBass(beat(b0 + 2.0), chord.bass, beat(1.5), 0.22);
    playSubBass(beat(b0 + 3.5), chord.bassOct, beat(0.5), 0.16);
    // Sparkling 8th-note pentatonic accompaniment.
    for (let s = 0; s < 8; s += 1) {
      const idx = (s * 2) % 4;
      const freq = chord.arp[idx] ?? N.D4;
      playGuzheng(beat(b0 + s * 0.5), freq, 0.36, 0.095, s % 2 === 0 ? -0.38 : 0.38, 0.32);
    }
  });
  for (const [b, freq, dur] of verseMelody) {
    playGuzheng(beat(b), freq, beat(dur) + 0.22, 0.21, 0.05, 0.44);
  }
  playDiziPad(beat(20), N.A5, beat(3.6), 0.06, -0.3);
  playDiziPad(beat(28), N.A5, beat(3.6), 0.065, 0.3);

  // 3. Bars 9–12 (15.0–22.5s): 疾言·声律破空 — driving ostinato & rising drop build.
  const buildChords: readonly ChordName[] = ['Dm', 'C', 'Bb', 'A7'];
  buildChords.forEach((name, i) => {
    const chord = CHORDS[name];
    const b0 = (8 + i) * 4;
    const isFinalBuildBar = i === 3;
    const maxBeat = isFinalBuildBar ? 3.5 : 4.0;

    // Driving 8th-note plucked ostinato (stops before pre-drop breath).
    const osti = [chord.arp[0], chord.arp[2], chord.arp[3], chord.arp[4]];
    for (let s = 0; s * 0.5 < maxBeat; s += 1) {
      const freq = osti[s % osti.length] ?? N.D5;
      const climb = 1 + (i * 8 + s) * 0.008;
      playGuzheng(
        beat(b0 + s * 0.5),
        freq,
        0.24,
        0.135 * Math.min(1.25, climb),
        s % 2 === 0 ? -0.28 : 0.28,
        0.26,
      );
      // Driving octave bass pulse.
      const bassFreq = s % 2 === 0 ? chord.bass : chord.bassOct;
      playOctaveBass(beat(b0 + s * 0.5), bassFreq, beat(0.42), 0.16 + i * 0.02);
    }

    if (!isFinalBuildBar) {
      // Energetic rising kick & woodblock/snare.
      for (let k = 0; k < 4; k += 1) {
        playTaiko(beat(b0 + k), 0.42 + i * 0.03, 1.05);
      }
      playElectroSnare(beat(b0 + 1), 0.18 + i * 0.03, true);
      playElectroSnare(beat(b0 + 3), 0.2 + i * 0.03, true);
      playWoodblock(beat(b0 + 3.5), 0.19, true, 0.2);
    } else {
      // Bar 12: snare roll 8ths -> 16ths ending cleanly before the pre-drop breath.
      for (let s = 0; s < 4; s += 1) {
        playElectroSnare(beat(b0 + s * 0.5), 0.2 + s * 0.03, true);
        playElectroKick(beat(b0 + s * 0.5), 0.36);
      }
      for (let s = 0; s < 6; s += 1) {
        playElectroSnare(beat(b0 + 2.0 + s * 0.25), 0.26 + s * 0.022, true);
      }
      // Sharp impact accent on beat 47.5 followed by crisp silence into beat 48!
      playElectroSnare(beat(47.5), 0.38, false);
      playWoodblock(beat(47.5), 0.24, true, 0);
    }
  });
  playRiser(beat(40), beat(47.62), 0.24);

  // 4. Bars 13–16 (22.5–30.0s): 副歌·霓虹惊鸿 — DROP AT 22.5s!
  const chorusAChords: readonly ChordName[] = ['Dm', 'Bb', 'C', 'Dm'];
  const chorusAMelody: readonly MelodyNote[] = [
    // Bar 13 (Dm)
    [48.0, N.D5, 0.72], [48.75, N.F5, 0.72], [49.5, N.A5, 0.96], [50.5, N.G5, 0.46], [51.0, N.F5, 0.46], [51.5, N.D5, 0.46],
    // Bar 14 (Bb)
    [52.0, N.F5, 0.96], [53.0, N.G5, 0.46], [53.5, N.A5, 0.46], [54.0, N.G5, 0.96], [55.0, N.F5, 0.46], [55.5, N.D5, 0.46],
    // Bar 15 (C)
    [56.0, N.C5, 0.72], [56.75, N.D5, 0.72], [57.5, N.F5, 0.46], [58.0, N.G5, 0.96], [59.0, N.A5, 0.46], [59.5, N.C6, 0.46],
    // Bar 16 (Dm)
    [60.0, N.A5, 1.44], [61.5, N.G5, 0.46], [62.0, N.F5, 0.72], [62.75, N.G5, 0.46], [63.25, N.A5, 0.72],
  ];

  // 5. Bars 17–20 (30.0–37.5s): 高潮·裂墨焚光 — peak chorus with 16th arp & stutter fill.
  const chorusBChords: readonly ChordName[] = ['Dm', 'C', 'Bb', 'A7'];
  const chorusBMelody: readonly MelodyNote[] = [
    // Bar 17 (Dm)
    [64.0, N.D6, 0.72], [64.75, N.C6, 0.72], [65.5, N.A5, 0.96], [66.5, N.G5, 0.46], [67.0, N.A5, 0.46], [67.5, N.C6, 0.46],
    // Bar 18 (C)
    [68.0, N.C6, 0.96], [69.0, N.A5, 0.46], [69.5, N.G5, 0.46], [70.0, N.A5, 0.96], [71.0, N.G5, 0.46], [71.5, N.F5, 0.46],
    // Bar 19 (Bb)
    [72.0, N.F5, 0.72], [72.75, N.G5, 0.72], [73.5, N.A5, 0.96], [74.5, N.C6, 0.46], [75.0, N.A5, 0.46], [75.5, N.G5, 0.46],
    // Bar 20 (A7)
    [76.0, N.A5, 1.44], [77.5, N.G5, 0.46], [78.0, N.A5, 0.46], [78.5, N.C6, 0.46], [79.0, N.D6, 0.85],
  ];

  playCrash(beat(48), 0.24);
  playCrash(beat(64), 0.24);

  const scheduleChorusSection = (
    chords: readonly ChordName[],
    startBar: number,
    isPeak: boolean,
  ): void => {
    chords.forEach((name, i) => {
      const chord = CHORDS[name];
      const b0 = (startBar + i) * 4;
      const isLastPeakBar = isPeak && i === 3;

      // Sidechain-pumped supersaw pad chord.
      playSupersawChord(
        beat(b0),
        chord.pad,
        BAR_SEC * 0.99,
        isPeak ? 0.088 : 0.078,
        isPeak ? 4200 : 3300,
      );

      // Four-on-the-floor kick.
      for (let k = 0; k < 4; k += 1) {
        if (isLastPeakBar && k === 3) continue;
        playElectroKick(beat(b0 + k), 0.56);
      }

      // Snappy layered snare on 2 & 4.
      playElectroSnare(beat(b0 + 1), 0.31, false);
      if (!isLastPeakBar) {
        playElectroSnare(beat(b0 + 3), 0.32, false);
      }

      // Crispy 16th-note closed/open hi-hats.
      const hatSteps = isLastPeakBar ? 12 : 16;
      for (let s = 0; s < hatSteps; s += 1) {
        const open = s % 4 === 2 && !isLastPeakBar;
        const accent = s % 4 === 2 ? 0.1 : s % 2 === 0 ? 0.068 : 0.044;
        playHiHat(beat(b0 + s * 0.25), open, accent, s % 2 === 0 ? -0.2 : 0.2);
      }

      // Driving octave synth bass on 8ths.
      for (let s = 0; s < 8; s += 1) {
        const freq = s % 2 === 0 ? chord.bass : chord.bassOct;
        playOctaveBass(beat(b0 + s * 0.5), freq, beat(0.4), isPeak ? 0.25 : 0.23);
      }

      // Hybrid guzheng-meets-arp counter-motion.
      if (!isPeak) {
        for (let s = 0; s < 8; s += 1) {
          const note = chord.arp[(s + 1) % chord.arp.length] ?? N.D5;
          playGuzheng(beat(b0 + s * 0.5), note, 0.24, 0.075, s % 2 === 0 ? -0.42 : 0.42, 0.28);
        }
      } else {
        // Sparkling 16th-note pentatonic arp in the peak chorus!
        for (let s = 0; s < 16; s += 1) {
          const note = chord.arp[s % chord.arp.length] ?? N.D5;
          const pan = -0.45 + ((s % 8) / 7) * 0.9;
          const sparkleFreq = note * 2 <= 2400 ? note * 2 : note;
          playCrystalPluck(beat(b0 + s * 0.25), sparkleFreq, 0.14, 0.055, pan);
          if (s % 2 === 0) {
            playGuzheng(beat(b0 + s * 0.25), note, 0.2, 0.068, -pan, 0.22);
          }
        }
      }

      // Punchy fill on bar 16 beat 4.
      if (!isPeak && i === 3) {
        playElectroSnare(beat(b0 + 3.5), 0.24, true);
        playElectroSnare(beat(b0 + 3.75), 0.28, true);
        playTaiko(beat(b0 + 3.5), 0.36, 1.15);
      }

      // Dramatic stutter drum fill on beats 78–80 (bar 20 beats 3–4).
      if (isLastPeakBar) {
        playElectroKick(beat(78.5), 0.48);
        playElectroSnare(beat(78.75), 0.3, true);
        playElectroKick(beat(79.0), 0.52);
        playElectroSnare(beat(79.25), 0.32, true);
        playElectroSnare(beat(79.5), 0.35, true);
        playElectroSnare(beat(79.75), 0.38, false);
        playTaiko(beat(79.5), 0.44, 1.2);
      }
    });
  };

  scheduleChorusSection(chorusAChords, 12, false);
  scheduleChorusSection(chorusBChords, 16, true);

  let prevLeadFreq: number | null = null;
  for (const [b, freq, dur] of [...chorusAMelody, ...chorusBMelody]) {
    playLead(beat(b), freq, prevLeadFreq, beat(dur), b >= 64 ? 0.165 : 0.155);
    prevLeadFreq = freq;
  }

  // 6. Bars 21–22 (37.5–41.25s): 尾声·电雨残章 — half-time stripped beat & rain plucks.
  playCrash(beat(80), 0.17);
  const rainChords: readonly ChordName[] = ['Bb', 'C'];
  const rainNotes: readonly number[] = [
    N.D6, N.C6, N.A5, N.G5, N.F5, N.D5, N.C5, N.A4,
    N.C6, N.A5, N.G5, N.F5, N.D5, N.C5, N.D5, N.F5,
  ];
  rainChords.forEach((name, i) => {
    const chord = CHORDS[name];
    const b0 = (20 + i) * 4;
    playSupersawChord(beat(b0), chord.pad, BAR_SEC * 0.98, 0.048, 1750);
    playSubBass(beat(b0), chord.bass, BAR_SEC * 0.95, 0.2);
    // Half-time kick on beat 1, soft snare on beat 3.
    playElectroKick(beat(b0), 0.42);
    playElectroSnare(beat(b0 + 2), 0.19, false);
    for (let s = 0; s < 8; s += 1) {
      const freq = rainNotes[i * 8 + s] ?? N.D5;
      const pan = 0.5 - (s / 7) * 1.0;
      playCrystalPluck(beat(b0 + s * 0.5), freq, 0.46, 0.115, pan);
    }
  });
  playDiziPad(beat(80), N.A5, beat(7.4), 0.058, 0.18);

  // 7. Bars 23–24 (41.25–45.0s + tail to 46.0s): 终章·落印余韵 — returns to ink!
  const outroPhrase: ReadonlyArray<[number, number, number, number]> = [
    [88.0, N.A5, 1.35, -0.25],
    [88.5, N.F5, 1.25, -0.1],
    [89.0, N.D5, 1.25, 0.05],
    [89.5, N.C5, 1.15, 0.18],
    [90.0, N.D5, 1.5, -0.15],
    [90.75, N.F5, 1.4, 0.0],
    [91.25, N.A5, 1.5, 0.15],
  ];
  for (const [b, freq, dur, pan] of outroPhrase) {
    playGuzheng(beat(b), freq, dur, 0.19, pan, 0.58);
  }
  playSubBass(beat(88), N.D2, beat(4.0), 0.18);
  playWoodblock(beat(90), 0.14, false, -0.16);
  playWoodblock(beat(91), 0.12, true, 0.16);

  // Final stamp at beat 92 (43.125s): soft taiko + guzheng D5 harmonic + resonant gong.
  const finalT = beat(92);
  playTaiko(finalT, 0.42, 0.92);
  playGuzheng(finalT, N.D4, 2.2, 0.16, -0.32, 0.65);
  playGuzheng(finalT + 0.025, N.A4, 2.2, 0.16, 0.0, 0.65);
  playGuzheng(finalT + 0.05, N.D5, 2.35, 0.2, 0.32, 0.68);
  playGuzheng(finalT + 0.075, N.D6, 2.1, 0.11, 0.0, 0.72);
  playGong(finalT, 0.38);

  return ctx.startRendering();
}
