export interface AudioAnalysis {
  bpm: number;
  onsetsMs: number[];
  beatsMs: number[];
  chorusMs: number[];
  durationMs: number;
  peakEnergy: number;
}

const TARGET_SAMPLE_RATE = 11025;
const HOP_SEC = 0.01;
const MIN_ONSET_GAP_MS = 120;
const ONSET_REPLACE_GAP_MS = 60;
const MIN_BPM = 70;
const MAX_BPM = 180;
const DEFAULT_BPM = 120;
const MIN_CHORUS_GAP_MS = 20000;
const MAX_CHORUS_COUNT = 3;
const CHORUS_BIN_HZ = 4; // 250ms energy bins
const SILENCE_RMS_THRESHOLD = 1e-5;
const YIELD_SLICE_MS = 28;
const YIELD_CHECK_FRAMES = 2500;

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Computes the p-th quantile (0..1) of a numeric array without mutating it.
 */
function quantile(values: readonly number[], p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = values.slice().sort((a, b) => a - b);
  const idx = clamp(p, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(sorted.length - 1, lo + 1);
  const frac = idx - lo;
  return (sorted[lo] ?? 0) * (1 - frac) + (sorted[hi] ?? 0) * frac;
}

/**
 * Pure offline Web Audio analyzer.
 * Computes downsampled (~11025 Hz mono) 3-band onset flux, adaptive-threshold
 * onset peaks, autocorrelation-based BPM (70–180), phase-aligned beat grid,
 * and 1–3 high-energy chorus transition timestamps (min 20s apart).
 */
export async function analyzeAudioBuffer(
  buffer: AudioBuffer,
): Promise<AudioAnalysis> {
  const durationSec = Number.isFinite(buffer.duration) && buffer.duration > 0
    ? buffer.duration
    : 0;
  const durationMs = Math.round(durationSec * 1000);
  const totalSamples = buffer.length;
  const sampleRate = buffer.sampleRate;
  const channelCount = Math.min(2, buffer.numberOfChannels);

  if (durationMs <= 0 || totalSamples <= 0 || sampleRate <= 0 || channelCount <= 0) {
    return {
      bpm: DEFAULT_BPM,
      onsetsMs: [],
      beatsMs: [],
      chorusMs: [],
      durationMs: Math.max(0, durationMs),
      peakEnergy: 0,
    };
  }

  const ch0 = buffer.getChannelData(0);
  const ch1 = channelCount > 1 ? buffer.getChannelData(1) : null;

  // Integer stride downsampling to ~11025 Hz with simple box averaging to limit aliasing.
  const stride = Math.max(1, Math.round(sampleRate / TARGET_SAMPLE_RATE));
  const effSr = sampleRate / stride;
  const hopEff = Math.max(16, Math.round(effSr * HOP_SEC));
  const hopRaw = hopEff * stride;
  const frameRate = effSr / hopEff;
  const frameMs = 1000 / frameRate;
  const numFrames = Math.floor(totalSamples / hopRaw);

  if (numFrames < 4) {
    return {
      bpm: DEFAULT_BPM,
      onsetsMs: [],
      beatsMs: [],
      chorusMs: [],
      durationMs,
      peakEnergy: 0,
    };
  }

  // Two cascaded 1-pole low-pass splitters for a fast 3-band energy proxy:
  // low (<220 Hz), mid (220–1800 Hz), high (>1800 Hz).
  const aLow = 1 - Math.exp((-2 * Math.PI * 220) / effSr);
  const aMid = 1 - Math.exp((-2 * Math.PI * 1800) / effSr);
  const invStride = 1 / stride;
  const invHop = 1 / hopEff;

  const rms = new Float32Array(numFrames);
  const lowRms = new Float32Array(numFrames);
  const midRms = new Float32Array(numFrames);
  const highRms = new Float32Array(numFrames);

  let lpLow = 0;
  let lpMid = 0;
  let maxRms = 0;
  let sliceStart = Date.now();

  for (let f = 0; f < numFrames; f += 1) {
    if (f > 0 && f % YIELD_CHECK_FRAMES === 0 && Date.now() - sliceStart >= YIELD_SLICE_MS) {
      await yieldToMainThread();
      sliceStart = Date.now();
    }

    let sumSq = 0;
    let sumLowSq = 0;
    let sumMidSq = 0;
    let sumHighSq = 0;
    let base = f * hopRaw;

    if (stride === 1) {
      for (let s = 0; s < hopEff; s += 1) {
        const idx = base + s;
        const x = ch1 ? (ch0[idx]! + ch1[idx]!) * 0.5 : ch0[idx]!;
        lpLow += aLow * (x - lpLow);
        lpMid += aMid * (x - lpMid);
        const low = lpLow;
        const mid = lpMid - lpLow;
        const high = x - lpMid;
        sumSq += x * x;
        sumLowSq += low * low;
        sumMidSq += mid * mid;
        sumHighSq += high * high;
      }
    } else {
      for (let s = 0; s < hopEff; s += 1) {
        let acc = 0;
        if (ch1) {
          for (let k = 0; k < stride; k += 1) {
            const idx = base + k;
            acc += (ch0[idx]! + ch1[idx]!) * 0.5;
          }
        } else {
          for (let k = 0; k < stride; k += 1) {
            acc += ch0[base + k]!;
          }
        }
        base += stride;
        const x = acc * invStride;
        lpLow += aLow * (x - lpLow);
        lpMid += aMid * (x - lpMid);
        const low = lpLow;
        const mid = lpMid - lpLow;
        const high = x - lpMid;
        sumSq += x * x;
        sumLowSq += low * low;
        sumMidSq += mid * mid;
        sumHighSq += high * high;
      }
    }

    const r = Math.sqrt(sumSq * invHop);
    rms[f] = r;
    lowRms[f] = Math.sqrt(sumLowSq * invHop);
    midRms[f] = Math.sqrt(sumMidSq * invHop);
    highRms[f] = Math.sqrt(sumHighSq * invHop);
    if (r > maxRms) {
      maxRms = r;
    }
  }

  if (maxRms <= SILENCE_RMS_THRESHOLD) {
    return {
      bpm: DEFAULT_BPM,
      onsetsMs: [],
      beatsMs: [],
      chorusMs: [],
      durationMs,
      peakEnergy: 0,
    };
  }

  // 1. Log-compressed 3-band positive energy flux (onset detection function).
  const invMax = 1 / maxRms;
  const rawOdf = new Float32Array(numFrames);
  const compScale = 24;
  let prevFull = 0;
  let prevLow = 0;
  let prevMid = 0;
  let prevHigh = 0;

  for (let f = 0; f < numFrames; f += 1) {
    const curFull = rms[f]! * invMax;
    const curLow = Math.log1p(compScale * lowRms[f]! * invMax);
    const curMid = Math.log1p(compScale * midRms[f]! * invMax);
    const curHigh = Math.log1p(compScale * highRms[f]! * invMax);

    const dFull = Math.max(0, curFull - prevFull);
    const dLow = Math.max(0, curLow - prevLow);
    const dMid = Math.max(0, curMid - prevMid);
    const dHigh = Math.max(0, curHigh - prevHigh);

    rawOdf[f] = dLow * 1.0 + dMid * 1.25 + dHigh * 0.95 + dFull * 0.55;

    prevFull = curFull;
    prevLow = curLow;
    prevMid = curMid;
    prevHigh = curHigh;
  }

  // Light 3-tap smoothing to suppress single-frame jitter while keeping attacks sharp.
  const odf = new Float32Array(numFrames);
  let odfSum = 0;
  for (let f = 0; f < numFrames; f += 1) {
    const a = f > 0 ? rawOdf[f - 1]! : rawOdf[f]!;
    const b = rawOdf[f]!;
    const c = f + 1 < numFrames ? rawOdf[f + 1]! : rawOdf[f]!;
    const v = a * 0.18 + b * 0.64 + c * 0.18;
    odf[f] = v;
    odfSum += v;
  }
  const globalMean = odfSum / numFrames;

  // 2. Sliding-window mean & std (O(N)) for adaptive thresholding and tempo envelope.
  const winHalf = Math.max(4, Math.round(0.24 * frameRate));
  const localMean = new Float32Array(numFrames);
  const localStd = new Float32Array(numFrames);
  const tempEnv = new Float32Array(numFrames);

  let runSum = 0;
  let runSq = 0;
  let left = 0;
  let right = -1;

  for (let f = 0; f < numFrames; f += 1) {
    const targetRight = Math.min(numFrames - 1, f + winHalf);
    const targetLeft = Math.max(0, f - winHalf);
    while (right < targetRight) {
      right += 1;
      const v = odf[right]!;
      runSum += v;
      runSq += v * v;
    }
    while (left < targetLeft) {
      const v = odf[left]!;
      runSum -= v;
      runSq -= v * v;
      left += 1;
    }
    const count = right - left + 1;
    const mean = runSum / count;
    const variance = Math.max(0, runSq / count - mean * mean);
    localMean[f] = mean;
    localStd[f] = Math.sqrt(variance);
    tempEnv[f] = Math.max(0, odf[f]! - mean);
  }

  // 3. Adaptive peak picking for onsetsMs (min gap ~120ms).
  const onsetsMs: number[] = [];
  const onsetStrengths: number[] = [];
  const minRmsFloor = maxRms * 0.04;
  const globalFloor = Math.max(globalMean * 0.45, 0.025);

  for (let f = 1; f < numFrames - 1; f += 1) {
    const val = odf[f]!;
    if (rms[f]! < minRmsFloor) {
      continue;
    }
    const thresh = localMean[f]! + 0.9 * localStd[f]! + globalFloor;
    if (val <= thresh) {
      continue;
    }
    const prev = odf[f - 1]!;
    const next = odf[f + 1]!;
    if (val < prev || val <= next) {
      continue;
    }
    if (f >= 2 && val < odf[f - 2]!) {
      continue;
    }
    if (f + 2 < numFrames && val < odf[f + 2]!) {
      continue;
    }

    // Parabolic sub-frame refinement.
    const denom = prev - 2 * val + next;
    const shift = Math.abs(denom) > 1e-9
      ? clamp(0.5 * (prev - next) / denom, -0.5, 0.5)
      : 0;
    const peakMs = Math.round(clamp((f + shift) * frameMs, 0, durationMs));

    const lastIdx = onsetsMs.length - 1;
    if (lastIdx >= 0) {
      const gap = peakMs - onsetsMs[lastIdx]!;
      if (gap < ONSET_REPLACE_GAP_MS && val > onsetStrengths[lastIdx]! * 1.35) {
        onsetsMs[lastIdx] = peakMs;
        onsetStrengths[lastIdx] = val;
        continue;
      }
      if (gap < MIN_ONSET_GAP_MS) {
        continue;
      }
    }

    onsetsMs.push(peakMs);
    onsetStrengths.push(val);
  }

  // 4. Autocorrelation-based BPM estimation (clamped 70–180 BPM).
  const bpm = estimateBpm(tempEnv, frameRate);

  // 5. Phase-aligned beat grid.
  const beatsMs = buildBeatGrid(tempEnv, frameRate, bpm, durationMs);

  // 6. Chorus timestamps (1–3 high-energy transitions into top quartile, min 20s apart).
  const chorusMs = detectChorusTimestamps(rms, frameRate, durationMs, beatsMs);

  return {
    bpm,
    onsetsMs,
    beatsMs,
    chorusMs,
    durationMs,
    peakEnergy: Number(Math.min(1, maxRms).toFixed(4)),
  };
}

function estimateBpm(env: Float32Array, frameRate: number): number {
  const n = env.length;
  const lagMin = Math.max(4, Math.floor((frameRate * 60) / MAX_BPM));
  const lagMax = Math.ceil((frameRate * 60) / MIN_BPM);
  const maxUsableLag = Math.floor(n / 2);

  if (maxUsableLag <= lagMin + 2) {
    return DEFAULT_BPM;
  }

  const effectiveLagMax = Math.min(lagMax, maxUsableLag);
  const maxHarmonicLag = Math.min(effectiveLagMax * 2 + 2, maxUsableLag);
  const ac = new Float64Array(maxHarmonicLag + 1);

  // Lightly blur the onset envelope before autocorrelation so fractional-frame
  // beat periods (e.g. 165 BPM = 36.4 frames) don't lose peak height against 2x lags.
  const smoothEnv = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = i > 0 ? env[i - 1]! : 0;
    const b = env[i]!;
    const c = i + 1 < n ? env[i + 1]! : 0;
    smoothEnv[i] = a * 0.25 + b * 0.5 + c * 0.25;
  }

  // For long tracks, cap autocorrelation correlation length to ~90s centered around
  // the middle/main body so CPU stays tiny (<5ms) even on 10+ minute audio.
  const maxWindow = Math.round(frameRate * 90);
  const start = n > maxWindow ? Math.floor((n - maxWindow) * 0.4) : 0;
  const winLen = Math.min(n - start, maxWindow);

  for (let lag = lagMin - 1; lag <= maxHarmonicLag; lag += 1) {
    if (lag < 2) {
      continue;
    }
    const isPrimary = lag <= effectiveLagMax + 1;
    const isDouble = lag >= lagMin * 2 - 2 && lag <= effectiveLagMax * 2 + 2;
    if (!isPrimary && !isDouble) {
      continue;
    }
    const count = winLen - lag;
    if (count <= 0) {
      continue;
    }
    let sum = 0;
    const end = start + count;
    for (let i = start; i < end; i += 1) {
      sum += smoothEnv[i]! * smoothEnv[i + lag]!;
    }
    ac[lag] = sum / count;
  }

  const peakNear = (center: number): number => {
    const lo = Math.max(2, Math.floor(center) - 1);
    const hi = Math.min(maxHarmonicLag, Math.ceil(center) + 1);
    let m = 0;
    for (let i = lo; i <= hi; i += 1) {
      if (ac[i]! > m) {
        m = ac[i]!;
      }
    }
    return m;
  };

  let bestLag = -1;
  let bestScore = 0;

  for (let lag = lagMin; lag <= effectiveLagMax; lag += 1) {
    const candidateBpm = (frameRate * 60) / lag;
    // Mild log-normal prior around 124 BPM reduces half/double-time ambiguity
    // without overpowering strong tempo peaks near 75 or 175 BPM.
    const octavesFromCenter = Math.log2(candidateBpm / 124);
    const prior = Math.exp(-0.5 * (octavesFromCenter / 0.72) * (octavesFromCenter / 0.72));
    const doubleLag = lag * 2;
    const harmonic = doubleLag <= maxHarmonicLag ? peakNear(doubleLag) * 0.45 : 0;
    const score = (ac[lag]! + harmonic) * prior;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestScore <= 1e-12) {
    return DEFAULT_BPM;
  }

  // If a slow candidate (<92 BPM) has an equally strong double-time pulse
  // (e.g. 165 BPM every-beat kicks aliasing to 82.5 BPM), prefer the faster pulse.
  const halfLag = bestLag * 0.5;
  if ((frameRate * 60) / bestLag < 92 && halfLag >= lagMin) {
    const halfPeak = peakNear(halfLag);
    const curPeak = peakNear(bestLag);
    if (curPeak > 0 && halfPeak >= curPeak * 0.85) {
      const target = Math.round(halfLag);
      let snapped = target;
      for (let d = -1; d <= 1; d += 1) {
        const idx = target + d;
        if (idx >= lagMin && idx <= effectiveLagMax && ac[idx]! > ac[snapped]!) {
          snapped = idx;
        }
      }
      bestLag = snapped;
    }
  }

  // Parabolic interpolation on raw ac around bestLag for sub-frame precision.
  let refinedLag = bestLag;
  if (bestLag > lagMin && bestLag < effectiveLagMax) {
    const s0 = ac[bestLag - 1]!;
    const s1 = ac[bestLag]!;
    const s2 = ac[bestLag + 1]!;
    const denom = s0 - 2 * s1 + s2;
    if (Math.abs(denom) > 1e-12) {
      refinedLag = bestLag + clamp(0.5 * (s0 - s2) / denom, -0.5, 0.5);
    }
  }

  const rawBpm = clamp((frameRate * 60) / refinedLag, MIN_BPM, MAX_BPM);
  const nearestInt = Math.round(rawBpm);
  if (Math.abs(rawBpm - nearestInt) <= 0.25) {
    return clamp(nearestInt, MIN_BPM, MAX_BPM);
  }
  return Math.round(rawBpm * 10) / 10;
}

function buildBeatGrid(
  env: Float32Array,
  frameRate: number,
  bpm: number,
  durationMs: number,
): number[] {
  const beatMs = 60000 / bpm;
  if (!Number.isFinite(beatMs) || beatMs <= 0 || durationMs <= 0) {
    return [];
  }

  const n = env.length;
  const beatFrames = (frameRate * 60) / bpm;
  const phaseSteps = clamp(Math.round(beatFrames), 24, 96);

  // Softly smear env by ±1 frame so exact beat phases align smoothly.
  let bestPhase = 0;
  let bestEnergy = -1;

  for (let p = 0; p < phaseSteps; p += 1) {
    const phaseFrame = (p / phaseSteps) * beatFrames;
    let energy = 0;
    for (let pos = phaseFrame; pos < n; pos += beatFrames) {
      const idx = Math.round(pos);
      if (idx >= 0 && idx < n) {
        const left = idx > 0 ? env[idx - 1]! * 0.35 : 0;
        const center = env[idx]!;
        const right = idx + 1 < n ? env[idx + 1]! * 0.35 : 0;
        energy += left + center + right;
      }
    }
    if (energy > bestEnergy) {
      bestEnergy = energy;
      bestPhase = (p / phaseSteps) * beatMs;
    }
  }

  const beatsMs: number[] = [];
  for (let t = bestPhase; t <= durationMs; t += beatMs) {
    beatsMs.push(Math.round(t));
  }
  return beatsMs;
}

function snapToNearestBeat(
  timeMs: number,
  beatsMs: readonly number[],
  maxDeltaMs: number,
): number {
  if (beatsMs.length === 0) {
    return Math.round(timeMs);
  }
  let lo = 0;
  let hi = beatsMs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (beatsMs[mid]! < timeMs) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  let best = beatsMs[lo]!;
  let bestDiff = Math.abs(best - timeMs);
  if (lo > 0) {
    const prev = beatsMs[lo - 1]!;
    const diff = Math.abs(prev - timeMs);
    if (diff < bestDiff) {
      best = prev;
      bestDiff = diff;
    }
  }
  return bestDiff <= maxDeltaMs ? best : Math.round(timeMs);
}

function detectChorusTimestamps(
  rms: Float32Array,
  frameRate: number,
  durationMs: number,
  beatsMs: readonly number[],
): number[] {
  if (durationMs < 12000) {
    return [];
  }

  const binMs = 1000 / CHORUS_BIN_HZ; // 250ms
  const framesPerBin = Math.max(1, Math.round(frameRate / CHORUS_BIN_HZ));
  const numBins = Math.floor(rms.length / framesPerBin);
  const winSec = durationMs < 36000 ? 4 : 6;
  const winBins = winSec * CHORUS_BIN_HZ;

  if (numBins < winBins + 6) {
    return [];
  }

  const binEnergy = new Float64Array(numBins);
  for (let b = 0; b < numBins; b += 1) {
    const start = b * framesPerBin;
    const end = Math.min(rms.length, start + framesPerBin);
    let sum = 0;
    for (let i = start; i < end; i += 1) {
      sum += rms[i]!;
    }
    binEnergy[b] = sum / Math.max(1, end - start);
  }

  // Forward rolling mean over [b, b + winBins) representing upcoming 4–6s energy.
  const validBins = numBins - winBins + 1;
  const prefix = new Float64Array(numBins + 1);
  for (let b = 0; b < numBins; b += 1) {
    prefix[b + 1] = prefix[b]! + binEnergy[b]!;
  }

  const forward = new Float64Array(validBins);
  const nonSilentForward: number[] = [];
  let maxForward = 0;
  for (let b = 0; b < validBins; b += 1) {
    const avg = (prefix[b + winBins]! - prefix[b]!) / winBins;
    forward[b] = avg;
    if (avg > maxForward) {
      maxForward = avg;
    }
  }
  if (maxForward <= SILENCE_RMS_THRESHOLD) {
    return [];
  }
  for (let b = 0; b < validBins; b += 1) {
    if (forward[b]! >= maxForward * 0.08) {
      nonSilentForward.push(forward[b]!);
    }
  }

  const q75 = quantile(nonSilentForward.length > 0 ? nonSilentForward : Array.from(forward), 0.75);
  // Slight tolerance (0.92x) prevents missing an equal-loudness chorus when choruses
  // span slightly more than 25% of the track and sit directly on the q75 plateau.
  const chorusFloor = q75 * 0.92;

  // Contrast = forward rolling energy minus preceding rolling energy.
  const jump = new Float64Array(validBins);
  for (let b = 0; b < validBins; b += 1) {
    const backStart = Math.max(0, b - winBins);
    const backCount = b - backStart;
    const backward = backCount > 0
      ? (prefix[b]! - prefix[backStart]!) / backCount
      : forward[b]!;
    jump[b] = forward[b]! - backward;
  }

  const minStartBin = Math.max(4, Math.floor(Math.min(8000, durationMs * 0.14) / binMs));
  const maxEndBin = Math.min(validBins - 2, Math.floor((durationMs - 6000) / binMs));

  interface Candidate {
    bin: number;
    score: number;
    timeMs: number;
  }

  const candidates: Candidate[] = [];
  for (let b = minStartBin; b <= maxEndBin; b += 1) {
    const fwd = forward[b]!;
    const j = jump[b]!;
    if (fwd < chorusFloor || j <= maxForward * 0.04) {
      continue;
    }
    const prevJ = jump[b - 1]!;
    const nextJ = jump[b + 1]!;
    if (j >= prevJ && j > nextJ) {
      const score = j * (0.65 + 0.35 * (fwd / maxForward));
      candidates.push({ bin: b, score, timeMs: b * binMs });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const selected: number[] = [];
  for (const cand of candidates) {
    const snapped = clamp(snapToNearestBeat(cand.timeMs, beatsMs, 350), 0, durationMs);
    if (selected.every((t) => Math.abs(t - snapped) >= MIN_CHORUS_GAP_MS)) {
      selected.push(snapped);
      if (selected.length >= MAX_CHORUS_COUNT) {
        break;
      }
    }
  }

  // Fallback for tracks with very flat or gradually rising energy:
  // pick the earliest strong entry into the top quartile (or peak rolling energy).
  if (selected.length === 0 && maxEndBin >= minStartBin) {
    let bestBin = -1;
    let bestVal = -Infinity;
    for (let b = minStartBin; b <= maxEndBin; b += 1) {
      if (forward[b]! >= q75 && jump[b]! > bestVal) {
        bestVal = jump[b]!;
        bestBin = b;
      }
    }
    if (bestBin >= 0) {
      selected.push(clamp(snapToNearestBeat(bestBin * binMs, beatsMs, 350), 0, durationMs));
    }
  }

  selected.sort((a, b) => a - b);
  return selected;
}
