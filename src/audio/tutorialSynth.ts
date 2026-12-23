import { createHallReverbImpulse, createVocaloidInstrumentKit } from './vocaloidInstruments';

export type TutorialTrackVariant = 'ink' | 'glitch' | 'finale';

const BPM = 96;
const BEAT_SEC = 60 / BPM; // 0.625s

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

/**
 * Synthesizes a warm, welcoming 96 BPM Chinese Vocaloid & guzheng backing track
 * for the interactive tutorial ("初墨试笔"):
 * - 'ink':    16.8 beats (10.5s) — 4-beat woodblock count-in + silk guzheng, piano & soft tanggu.
 * - 'finale': 26.8 beats (16.75s) — count-in + guzheng intro + lively Vocaloid pop-guofeng drop at beat 12 (7.5s).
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

  const dryBus = ctx.createGain();
  dryBus.gain.setValueAtTime(1.0, 0);

  const reverbSend = ctx.createGain();
  reverbSend.gain.setValueAtTime(0.32, 0);

  const convolver = ctx.createConvolver();
  convolver.buffer = createHallReverbImpulse(ctx, 1.0, 2.6, 0x51a3c719);

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-12, 0);
  compressor.knee.setValueAtTime(12, 0);
  compressor.ratio.setValueAtTime(3.0, 0);
  compressor.attack.setValueAtTime(0.005, 0);
  compressor.release.setValueAtTime(0.14, 0);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.8, 0);
  master.gain.setValueAtTime(0.8, durationSec - 0.55);
  master.gain.linearRampToValueAtTime(0, durationSec - 0.04);

  dryBus.connect(compressor);
  reverbSend.connect(convolver);
  convolver.connect(compressor);
  compressor.connect(master);
  master.connect(ctx.destination);

  const kit = createVocaloidInstrumentKit(ctx, durationSec, dryBus, reverbSend, 0x51a3c719);

  // 4-beat crisp woodblock count-in (beats 0, 1, 2, 3)
  for (let b = 0; b < 4; b += 1) {
    kit.playWoodblock(beat(b), b === 0 ? 0.24 : 0.16, b === 0, 0);
  }
  kit.playGuzheng(beat(0), P.D4, 1.2, 0.12, -0.25, 0.45);
  kit.playGuzheng(beat(2), P.A4, 1.2, 0.11, 0.25, 0.45);
  kit.playWindChime(beat(3.4), P.D5, 0.045, 0.15);

  if (variant === 'ink' || variant === 'glitch') {
    const isGlitch = variant === 'glitch';
    const chords: ReadonlyArray<{ bass: number; pad: readonly [number, number, number]; arp: readonly number[] }> = [
      { bass: P.D2, pad: [P.D4, P.F4, P.A4], arp: [P.D4, P.F4, P.A4, P.D5] },
      { bass: P.Bb2, pad: [P.D4, P.F4, P.Bb4], arp: [P.D4, P.F4, P.A4, P.C5] },
      { bass: P.C3, pad: [P.C4, P.E4, P.G4], arp: [P.C4, P.E4, P.G4, P.D5] },
    ];
    chords.forEach((chord, idx) => {
      const b0 = 4 + idx * 4;
      kit.playPianoChord(beat(b0), chord.pad, beat(3.8), isGlitch ? 0.125 : 0.11, 0.014, 0.44);
      kit.playFingerBass(beat(b0), chord.bass, beat(3.6), 0.21, isGlitch ? 1.05 : 0.85);
      if (isGlitch) {
        kit.playPopKick(beat(b0), 0.38, true);
        kit.playPopKick(beat(b0 + 2), 0.32, true);
        kit.playPopSnare(beat(b0 + 1), 0.2, true);
        kit.playPopSnare(beat(b0 + 3), 0.22, false);
      } else {
        kit.playTanggu(beat(b0), 0.34, 0.96);
        kit.playTanggu(beat(b0 + 2), 0.26, 1.04);
        kit.playWoodblock(beat(b0 + 1), 0.14, false, 0.2);
        kit.playWoodblock(beat(b0 + 3), 0.16, true, -0.2);
      }
      for (let s = 0; s < 8; s += 1) {
        const note = chord.arp[s % chord.arp.length]!;
        if (isGlitch) {
          kit.playPipa(beat(b0 + s * 0.5), note, 0.36, 0.1, s % 2 === 0 ? -0.32 : 0.32, true);
          kit.playCelesta(beat(b0 + s * 0.5), note * 2, 0.34, 0.045, s % 2 === 0 ? 0.3 : -0.3);
        } else {
          kit.playGuzheng(beat(b0 + s * 0.5), note, 0.65, 0.115, s % 2 === 0 ? -0.32 : 0.32, 0.44);
        }
      }
    });
    if (isGlitch) {
      kit.playVocaloidVoice(beat(4), P.A4, beat(3.4), 0.16, { vowel: 'i', rev: 0.52 });
      kit.playVocaloidVoice(beat(8), P.C5, beat(3.4), 0.16, { prevFreq: P.A4, vowel: 'a', rev: 0.52 });
      kit.playVocaloidVoice(beat(12), P.D5, beat(3.4), 0.17, { prevFreq: P.C5, vowel: 'o', rev: 0.52 });
    } else {
      kit.playDizi(beat(4), P.A4, beat(3.6), 0.075, -0.22, true);
      kit.playDizi(beat(8), P.F4, beat(3.6), 0.075, 0.22, true);
      kit.playDizi(beat(12), P.D5, beat(3.5), 0.085, 0, true);
    }
    return ctx.startRendering();
  }

  // 'finale': Bars 2–3 ink warm-up (beats 4–12), then lively Vocaloid guofeng-pop bloom (beats 12–26)
  const preChords: ReadonlyArray<{ bass: number; pad: readonly [number, number, number]; arp: readonly number[] }> = [
    { bass: P.D2, pad: [P.D4, P.F4, P.A4], arp: [P.D4, P.F4, P.A4, P.D5] },
    { bass: P.C3, pad: [P.C4, P.E4, P.G4], arp: [P.C4, P.E4, P.G4, P.C5] },
  ];
  preChords.forEach((chord, idx) => {
    const b0 = 4 + idx * 4;
    kit.playPianoChord(beat(b0), chord.pad, beat(3.7), 0.12, 0.015, 0.42);
    kit.playFingerBass(beat(b0), chord.bass, beat(3.6), 0.21, 0.9);
    kit.playTanggu(beat(b0), 0.36, 0.98);
    kit.playTanggu(beat(b0 + 2), 0.3, 1.04);
    kit.playWoodblock(beat(b0 + 1), 0.16, false, 0.2);
    kit.playWoodblock(beat(b0 + 3), 0.18, true, -0.2);
    for (let s = 0; s < 8; s += 1) {
      kit.playGuzheng(beat(b0 + s * 0.5), chord.arp[s % chord.arp.length]!, 0.55, 0.115, s % 2 === 0 ? -0.32 : 0.32, 0.42);
    }
  });
  kit.playGuzhengGliss(beat(10.2), beat(11.8), [P.D4, P.F4, P.G4, P.A4, P.C5, P.D5, P.F5, P.A5], 0.12);

  // Beat 12 (7.5s): bright Vocaloid pop-guofeng chorus bloom!
  kit.playCrash(beat(12), 0.17);
  kit.playWindChime(beat(12.05), P.A5, 0.055, 0.2);
  const dropChords: ReadonlyArray<{ bass: number; bassOct: number; pad: readonly [number, number, number]; arp: readonly number[] }> = [
    { bass: P.D2, bassOct: P.D3, pad: [P.D4, P.F4, P.A4], arp: [P.D4, P.F4, P.A4, P.D5, P.F5] },
    { bass: P.Bb2, bassOct: P.A3, pad: [P.D4, P.F4, P.Bb4], arp: [P.D4, P.F4, P.A4, P.C5, P.D5] },
    { bass: P.C3, bassOct: P.C4, pad: [P.C4, P.E4, P.G4], arp: [P.C4, P.E4, P.G4, P.C5, P.D5] },
  ];
  dropChords.forEach((chord, idx) => {
    const b0 = 12 + idx * 4;
    kit.playStringsPad(beat(b0), chord.pad, beat(3.9), 0.095, 2400);
    kit.playPianoChord(beat(b0), chord.pad, beat(1.9), 0.135, 0.01, 0.38);
    kit.playPianoChord(beat(b0 + 2), chord.pad, beat(1.9), 0.125, 0.01, 0.38);
    for (let k = 0; k < 4; k += 1) {
      kit.playPopKick(beat(b0 + k), 0.42, false);
    }
    kit.playPopSnare(beat(b0 + 1), 0.25, false);
    kit.playPopSnare(beat(b0 + 3), 0.26, false);
    for (let s = 0; s < 8; s += 1) {
      kit.playHiHat(beat(b0 + s * 0.5), s % 4 === 2, s % 4 === 2 ? 0.07 : 0.04, s % 2 === 0 ? -0.2 : 0.2);
      kit.playFingerBass(beat(b0 + s * 0.5), s % 2 === 0 ? chord.bass : chord.bassOct, beat(0.44), 0.23, 1.05);
      kit.playPipa(beat(b0 + s * 0.5), chord.arp[s % chord.arp.length]!, 0.28, 0.095, s % 2 === 0 ? -0.35 : 0.35, true);
      kit.playCelesta(beat(b0 + s * 0.5), chord.arp[(s + 2) % chord.arp.length]!, 0.32, 0.052, s % 2 === 0 ? 0.35 : -0.35);
    }
  });

  // Joyful short Moli V5 singing hook in finale
  const finaleVocal: ReadonlyArray<[number, number, number, 'a' | 'i' | 'e' | 'o']> = [
    [12, P.D5, 1.0, 'a'], [13, P.F5, 1.0, 'i'], [14, P.A5, 1.5, 'o'], [15.5, P.F5, 0.5, 'e'],
    [16, P.D5, 1.0, 'a'], [17, P.F5, 1.0, 'o'], [18, P.A5, 1.8, 'a'],
    [20, P.C5, 1.0, 'e'], [21, P.D5, 1.0, 'i'], [22, P.F5, 1.8, 'a'],
  ];
  let prevF: number | null = null;
  for (const [b, f, d, v] of finaleVocal) {
    kit.playVocaloidVoice(beat(b), f, beat(d) + 0.08, 0.21, {
      prevFreq: prevF,
      vowel: v,
      doubleTrack: true,
      rev: 0.5,
    });
    prevF = f;
  }

  // Final stamp chord at beat 24 (15.0s)
  kit.playTanggu(beat(24), 0.42, 0.94);
  kit.playGuzheng(beat(24), P.D4, 1.6, 0.16, -0.3, 0.6);
  kit.playGuzheng(beat(24) + 0.025, P.A4, 1.6, 0.16, 0, 0.6);
  kit.playGuzheng(beat(24) + 0.05, P.D5, 1.6, 0.19, 0.3, 0.62);
  kit.playOperaGong(beat(24), 'da', 0.26, 0);
  kit.playWindChime(beat(24) + 0.08, P.D5, 0.055, 0);

  return ctx.startRendering();
}
