export type TutorialTrackVariant = 'ink' | 'finale';

const BPM = 96;
const BEAT_SEC = 60 / BPM; // 0.625s
const EPS = 0.0001;

// D minor / D minor pentatonic pitches (Hz)
const P = {
  D2: 73.42,
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  D3: 146.83,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  C4: 261.63,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  D5: 587.33,
  F5: 698.46,
  A5: 880.0,
} as const;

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

function createNoiseBuffer(ctx: BaseAudioContext, seconds = 1.2): AudioBuffer {
  const length = Math.ceil(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x51a3c719;
  for (let i = 0; i < length; i += 1) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    data[i] = (seed / 0x100000000) * 2;
  }
  return buffer;
}

/**
 * Synthesizes a clean, beginner-friendly 96 BPM backing groove for the
 * interactive tutorial ("初墨试笔"):
 * - 'ink':    16.8 beats (10.5s) — 4-beat woodblock count-in + calm guzheng & soft drum pulse.
 * - 'finale': 26.8 beats (16.75s) — count-in + ink intro + crisp electronic drop at beat 12 (7.5s).
 */
export async function synthesizeTutorialTrack(
  variant: TutorialTrackVariant,
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const sr = Math.round(
    Math.max(22050, Math.min(96000, Number.isFinite(sampleRate) ? sampleRate : 44100)),
  );
  const durationSec = variant === 'finale' ? 16.75 : 10.5;
  const OfflineCtor = getOfflineAudioContextCtor();
  const ctx = new OfflineCtor(2, Math.ceil(durationSec * sr), sr);
  const noiseBuffer = createNoiseBuffer(ctx, 1.2);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, 0);
  compressor.knee.setValueAtTime(10, 0);
  compressor.ratio.setValueAtTime(3.2, 0);
  compressor.attack.setValueAtTime(0.004, 0);
  compressor.release.setValueAtTime(0.12, 0);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.76, 0);
  master.gain.setValueAtTime(0.76, durationSec - 0.55);
  master.gain.linearRampToValueAtTime(0, durationSec - 0.04);

  compressor.connect(master);
  master.connect(ctx.destination);

  const panTo = (pan: number): StereoPannerNode => {
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, 0);
    p.connect(compressor);
    return p;
  };

  // Crisp woodblock metronome click (accented on downbeats)
  const playWoodblock = (t: number, high: boolean, vol: number): void => {
    if (t >= durationSec - 0.05) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'triangle';
    const base = high ? 1180 : 820;
    osc.frequency.setValueAtTime(base * 1.12, t);
    osc.frequency.exponentialRampToValueAtTime(base, t + 0.018);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(base * 1.1, t);
    filter.Q.setValueAtTime(4.2, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.003);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.075);

    osc.connect(filter);
    filter.connect(env);
    env.connect(compressor);
    osc.start(t);
    osc.stop(t + 0.085);
  };

  // Warm plucked guzheng voice
  const playGuzheng = (t: number, freq: number, dur: number, vol: number, pan = 0): void => {
    if (t >= durationSec - 0.05) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const osc2Gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 2, t);
    osc2Gain.gain.setValueAtTime(0.18, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5400, freq * 6.5), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(480, freq * 1.8), t + dur * 0.75);
    filter.Q.setValueAtTime(1.1, t);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.008);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(panTo(pan));

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.02);
    osc2.stop(t + dur + 0.02);
  };

  // Soft taiko / frame drum pulse for ink section
  const playSoftDrum = (t: number, vol: number, pitch = 112): void => {
    if (t >= durationSec - 0.05) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 1.45, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.56, t + 0.14);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.006);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.24);

    osc.connect(env);
    env.connect(compressor);
    osc.start(t);
    osc.stop(t + 0.26);
  };

  // Subtle sustained pad chord
  const playPad = (t: number, freqs: readonly number[], dur: number, vol: number, cutoff = 1100): void => {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);

    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.18);
    env.gain.setValueAtTime(vol, Math.max(t + 0.2, t + dur - 0.28));
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    filter.connect(env);
    env.connect(compressor);

    for (let i = 0; i < freqs.length; i += 1) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.detune.setValueAtTime((i - 1) * 4, t);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }
  };

  // Tight electronic kick for glitch drop
  const playKick = (t: number, vol: number): void => {
    if (t >= durationSec - 0.05) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.095);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.004);
    env.gain.exponentialRampToValueAtTime(EPS, t + 0.2);

    osc.connect(env);
    env.connect(compressor);
    osc.start(t);
    osc.stop(t + 0.22);
  };

  // Crisp filtered noise hi-hat
  const playHat = (t: number, vol: number, dur = 0.05): void => {
    if (t >= durationSec - 0.05) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, t);
    const env = ctx.createGain();
    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.002);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    src.connect(hp);
    hp.connect(env);
    env.connect(panTo(0.18));
    src.start(t, (t * 0.37) % 0.6, dur + 0.02);
  };

  // Synth bass note for glitch drop
  const playBass = (t: number, freq: number, dur: number, vol: number): void => {
    if (t >= durationSec - 0.05) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, t);
    filter.frequency.exponentialRampToValueAtTime(210, t + dur);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.008);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(compressor);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  // Crisp pluck arp for glitch drop
  const playSynthPluck = (t: number, freq: number, dur: number, vol: number, pan: number): void => {
    if (t >= durationSec - 0.05) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3200, t);
    filter.frequency.exponentialRampToValueAtTime(650, t + dur);

    env.gain.setValueAtTime(EPS, t);
    env.gain.linearRampToValueAtTime(vol, t + 0.004);
    env.gain.exponentialRampToValueAtTime(EPS, t + dur);

    osc.connect(filter);
    filter.connect(env);
    env.connect(panTo(pan));
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  // 4-beat count-in shared by both variants
  for (let b = 0; b < 4; b += 1) {
    playWoodblock(beat(b), b === 0, b === 0 ? 0.34 : 0.22);
  }
  playPad(beat(0), [P.D4, P.A4], beat(4), 0.045, 760);

  if (variant === 'ink') {
    // 3 calm 4-beat bars (beats 4..15)
    playPad(beat(4), [P.D3, P.A3, P.F4], beat(4), 0.055, 920);
    playPad(beat(8), [P.Bb2, P.F3, P.D4], beat(4), 0.055, 920);
    playPad(beat(12), [P.C3, P.G3, P.E4], beat(4), 0.055, 960);

    const arp: readonly (readonly [number, number, number])[] = [
      // Bar 2 (Dm)
      [4, P.D4, -0.22],
      [4.5, P.A4, 0.2],
      [5, P.D5, -0.1],
      [5.5, P.F4, 0.25],
      [6, P.A4, -0.2],
      [6.5, P.F5, 0.15],
      [7, P.D5, 0],
      [7.5, P.A4, -0.18],
      // Bar 3 (Bb)
      [8, P.D4, 0.2],
      [8.5, P.A4, -0.22],
      [9, P.C5, 0.12],
      [9.5, P.F4, -0.15],
      [10, P.D5, 0.22],
      [10.5, P.A4, -0.12],
      [11, P.F4, 0.1],
      [11.5, P.D4, -0.2],
      // Bar 4 (C -> Dm resolve)
      [12, P.C4, -0.22],
      [12.5, P.G4, 0.2],
      [13, P.C5, -0.08],
      [13.5, P.A4, 0.18],
      [14, P.D5, 0],
      [14.5, P.A4, -0.18],
      [15, P.F4, 0.15],
      [15.5, P.D4, 0],
    ];
    for (const [b, freq, pan] of arp) {
      playGuzheng(beat(b), freq, BEAT_SEC * 1.35, 0.16, pan);
    }

    for (let b = 4; b < 16; b += 1) {
      playWoodblock(beat(b), b % 4 === 0, b % 4 === 0 ? 0.2 : 0.12);
      if (b % 2 === 0) {
        playSoftDrum(beat(b), b % 4 === 0 ? 0.34 : 0.22, b % 4 === 0 ? 114 : 96);
      }
    }
  } else {
    // Finale: Ink intro (beats 4..11) -> crisp riser (beat 10.5..12) -> Glitch drop (beats 12..25)
    playPad(beat(4), [P.D3, P.A3, P.F4], beat(4), 0.06, 980);
    playPad(beat(8), [P.Bb2, P.F3, P.D4], beat(3.6), 0.065, 1180);

    const introArp: readonly (readonly [number, number, number])[] = [
      [4, P.D4, -0.24],
      [4.5, P.F4, 0.18],
      [5, P.A4, -0.12],
      [5.5, P.D5, 0.22],
      [6, P.F5, 0],
      [6.5, P.D5, -0.2],
      [7, P.A4, 0.16],
      [7.5, P.F4, -0.1],
      [8, P.D4, 0.2],
      [8.5, P.A4, -0.2],
      [9, P.D5, 0.14],
      [9.5, P.F5, -0.14],
      [10, P.D5, 0],
      // Rising guzheng gliss into the beat 12 glitch drop
      [10.75, P.D4, -0.3],
      [11.0, P.F4, -0.18],
      [11.25, P.A4, 0],
      [11.5, P.D5, 0.18],
      [11.75, P.F5, 0.3],
    ];
    for (const [b, freq, pan] of introArp) {
      playGuzheng(beat(b), freq, BEAT_SEC * 1.15, 0.18, pan);
    }

    for (let b = 4; b < 12; b += 1) {
      playWoodblock(beat(b), b % 4 === 0, b % 4 === 0 ? 0.22 : 0.13);
      if (b % 2 === 0) {
        playSoftDrum(beat(b), b % 4 === 0 ? 0.36 : 0.24, 112);
      }
    }

    // Filtered noise riser leading into beat 12 (7.5s)
    const riser = ctx.createBufferSource();
    riser.buffer = noiseBuffer;
    const riserFilter = ctx.createBiquadFilter();
    riserFilter.type = 'bandpass';
    riserFilter.Q.setValueAtTime(2.6, beat(10.5));
    riserFilter.frequency.setValueAtTime(380, beat(10.5));
    riserFilter.frequency.exponentialRampToValueAtTime(3400, beat(11.96));
    const riserEnv = ctx.createGain();
    riserEnv.gain.setValueAtTime(EPS, beat(10.5));
    riserEnv.gain.linearRampToValueAtTime(0.16, beat(11.92));
    riserEnv.gain.linearRampToValueAtTime(EPS, beat(12.0));
    riser.connect(riserFilter);
    riserFilter.connect(riserEnv);
    riserEnv.connect(compressor);
    riser.start(beat(10.5), 0, beat(1.55));

    // Glitch drop impact & chords (beats 12..25)
    playHat(beat(12), 0.22, 0.28);
    playPad(beat(12), [P.D4, P.F4, P.A4], beat(4), 0.06, 1750);
    playPad(beat(16), [P.C4, P.E4, P.G4], beat(4), 0.06, 1750);
    playPad(beat(20), [P.D4, P.A4, P.D5], beat(4.5), 0.065, 1900);

    const bassByBar: readonly [number, number, number][] = [
      [12, 16, P.D2],
      [16, 18, P.Bb2],
      [18, 20, P.C3],
      [20, 22, P.A2],
      [22, 24, P.D2],
    ];
    for (const [startB, endB, freq] of bassByBar) {
      for (let b = startB; b < endB; b += 1) {
        playBass(beat(b), freq, BEAT_SEC * 0.45, 0.26);
        playBass(beat(b + 0.5), freq * 2, BEAT_SEC * 0.42, 0.16);
      }
    }

    const glitchScale = [P.D5, P.F5, P.A5, P.F5, P.C5, P.D5, P.A4, P.D5];
    for (let b = 12; b < 24; b += 1) {
      playKick(beat(b), b === 12 ? 0.54 : 0.42);
      playHat(beat(b + 0.5), 0.11, 0.055);
      playWoodblock(beat(b), b % 4 === 0, 0.1);
      const idx = (b - 12) % glitchScale.length;
      playSynthPluck(beat(b), glitchScale[idx], BEAT_SEC * 0.38, 0.085, idx % 2 === 0 ? -0.25 : 0.25);
      playSynthPluck(
        beat(b + 0.5),
        glitchScale[(idx + 2) % glitchScale.length],
        BEAT_SEC * 0.32,
        0.06,
        idx % 2 === 0 ? 0.25 : -0.25,
      );
    }

    // Warm closing chord hit on beat 24
    playSoftDrum(beat(24), 0.34, 98);
    playGuzheng(beat(24), P.D4, BEAT_SEC * 2.2, 0.2, -0.2);
    playGuzheng(beat(24.08), P.A4, BEAT_SEC * 2.1, 0.18, 0);
    playGuzheng(beat(24.16), P.D5, BEAT_SEC * 2.0, 0.2, 0.2);
  }

  return ctx.startRendering();
}
