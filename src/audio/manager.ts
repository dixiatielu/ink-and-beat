import type { ThemeId, ToneDirection } from '../chart/types';
import { AudioClock } from './clock';
import { loadBuiltInTrack, type SynthTrackId } from './extraSynths';
import { synthesizeTutorialTrack } from './tutorialSynth';
import type { TutorialTrackVariant } from './tutorialSynth';
import { decodeAudioFile } from './loader';
import type { DecodedAudio } from './loader';
import { DEFAULT_SFX_VOLUME, SfxEngine } from './sfx';
import type { SfxKind } from './sfx';

const PLAY_LOOKAHEAD_SEC = 0.06;
const RESUME_LOOKAHEAD_SEC = 0.04;
const DEFAULT_MUSIC_VOLUME = 0.72;
const MIN_OFFSET_MS = -150;
const MAX_OFFSET_MS = 150;
const MIN_PLAYBACK_RATE = 0.25;
const MAX_PLAYBACK_RATE = 2.5;
const DEFAULT_PLAYBACK_RATE = 1.0;

const DRY_INK_OPEN_HZ = 20000;
const DRY_INK_MUFFLED_HZ = 900;
const DRY_INK_TIME_CONST = 0.08;

const OVERDRIVE_SHELF_HZ = 3200;
const OVERDRIVE_SHELF_GAIN_DB = 2.6;
const OVERDRIVE_MASTER_GAIN = 1.07;
const OVERDRIVE_TIME_CONST = 0.09;
const DEFAULT_MEDLEY_FADE_MS = 180;

export interface MedleyAudioSegment {
  songId: SynthTrackId;
  srcStartMs: number;
  srcEndMs: number;
  destStartMs: number;
  fadeMs?: number;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, value));
}

function getAudioContextCtor(): typeof AudioContext {
  const win = globalThis as typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = win.AudioContext ?? win.webkitAudioContext;
  if (!Ctor) {
    throw new Error('当前浏览器不支持 Web Audio API');
  }
  return Ctor;
}

function computeDryInkFreq(amount: number, sampleRate: number): number {
  const maxFreq = Math.min(DRY_INK_OPEN_HZ, Math.max(DRY_INK_MUFFLED_HZ, sampleRate * 0.48));
  return maxFreq * Math.pow(DRY_INK_MUFFLED_HZ / maxFreq, amount);
}

/**
 * Coordinates Web Audio playback, sample-accurate AudioClock syncing,
 * playbackRate scaling, dry-ink lowpass & overdrive shelf polish,
 * lazy MediaStream capture routing, cached track loading, local decoding,
 * and procedural hit SFX.
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private overdriveShelf: BiquadFilterNode | null = null;
  private musicDryInkFilter: BiquadFilterNode | null = null;
  private musicGain: GainNode | null = null;
  private captureDestination: MediaStreamAudioDestinationNode | null = null;
  private sfxEngine: SfxEngine | null = null;
  private clock: AudioClock | null = null;

  private preview: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private storyBgm: {
    source: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    buffer: AudioBuffer;
  } | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private currentBuffer: AudioBuffer | null = null;
  private trackBuffers: Partial<Record<SynthTrackId, Promise<AudioBuffer>>> = {};
  private tutorialBufferPromises: Partial<Record<TutorialTrackVariant, Promise<AudioBuffer>>> = {};
  private sourceGeneration = 0;

  private playing = false;
  private paused = false;
  private pausedOffsetSec = 0;

  private offsetMs: number;
  private playbackRate = DEFAULT_PLAYBACK_RATE;
  private dryInkAmount = 0;
  private overdriveActive = false;
  private musicVolume = DEFAULT_MUSIC_VOLUME;
  private sfxVolume = DEFAULT_SFX_VOLUME;
  private disposed = false;

  constructor(initialOffsetMs = 0) {
    this.offsetMs = clamp(initialOffsetMs, MIN_OFFSET_MS, MAX_OFFSET_MS, 0);
  }

  private ensureContext(): AudioContext {
    if (this.disposed) {
      throw new Error('AudioManager has been disposed');
    }
    if (this.ctx) {
      return this.ctx;
    }

    const Ctor = getAudioContextCtor();
    const ctx = new Ctor();
    const now = ctx.currentTime;

    // Master chain: (music + sfx) -> masterGain -> overdriveShelf -> destination (+ captureDestination)
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(
      this.overdriveActive ? OVERDRIVE_MASTER_GAIN : 1.0,
      now,
    );

    const overdriveShelf = ctx.createBiquadFilter();
    overdriveShelf.type = 'highshelf';
    overdriveShelf.frequency.setValueAtTime(OVERDRIVE_SHELF_HZ, now);
    overdriveShelf.gain.setValueAtTime(
      this.overdriveActive ? OVERDRIVE_SHELF_GAIN_DB : 0,
      now,
    );

    masterGain.connect(overdriveShelf);
    overdriveShelf.connect(ctx.destination);

    // Music bus: source -> musicDryInkFilter (lowpass) -> musicGain -> masterGain
    const musicDryInkFilter = ctx.createBiquadFilter();
    musicDryInkFilter.type = 'lowpass';
    musicDryInkFilter.frequency.setValueAtTime(
      computeDryInkFreq(this.dryInkAmount, ctx.sampleRate),
      now,
    );
    musicDryInkFilter.Q.setValueAtTime(0.707 + this.dryInkAmount * 0.55, now);

    const musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(this.musicVolume, now);

    musicDryInkFilter.connect(musicGain);
    musicGain.connect(masterGain);

    const clock = new AudioClock(ctx, this.offsetMs);
    if (this.playbackRate !== DEFAULT_PLAYBACK_RATE) {
      clock.setPlaybackRate(this.playbackRate, now);
    }

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.overdriveShelf = overdriveShelf;
    this.musicDryInkFilter = musicDryInkFilter;
    this.musicGain = musicGain;
    this.sfxEngine = new SfxEngine(ctx, masterGain, this.sfxVolume);
    this.clock = clock;
    return ctx;
  }

  async unlock(): Promise<void> {
    if (this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
  }

  getDemoBuffer(): Promise<AudioBuffer> {
    return this.loadSynthTrack('moren');
  }

  loadSynthTrack(trackId: SynthTrackId): Promise<AudioBuffer> {
    return this.trackBuffers[trackId] ??= loadBuiltInTrack(trackId, this.ctx?.sampleRate).catch(err => {
      delete this.trackBuffers[trackId];
      throw err;
    });
  }

  /** Menu playback shares the music volume but never starts or seeks the game clock. */
  playPreview(buffer: AudioBuffer, startSec: number, durationSec: number, onEnded: () => void): void {
    this.stopPreview();
    const ctx = this.ensureContext();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    source.connect(gain);
    gain.connect(this.musicGain!);
    const start = ctx.currentTime + 0.035;
    const end = start + durationSec;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(1, start + 0.055);
    gain.gain.setValueAtTime(1, end - 0.4);
    gain.gain.linearRampToValueAtTime(0, end);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (this.preview?.source === source) {
        this.preview = null;
        onEnded();
      }
    };
    this.preview = { source, gain };
    source.start(start, startSec, durationSec);
  }

  stopPreview(): void {
    if (!this.preview) return;
    const { source, gain } = this.preview;
    this.preview = null;
    const now = source.context.currentTime;
    const volume = gain.gain.value;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.03);
    source.stop(now + 0.03);
  }

  /**
   * Gentle, low-passed looping BGM bed for Visual Novel Story Mode scenes.
   * Routes through `musicGain` so it respects user music volume without touching the gameplay clock.
   */
  playStoryBgm(buffer: AudioBuffer, theme: ThemeId): void {
    if (this.disposed) return;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const targetHz = theme === 'glitch' ? 4600 : 2600;
    const targetGain = 0.34;

    if (this.storyBgm && this.storyBgm.buffer === buffer) {
      this.storyBgm.filter.frequency.setTargetAtTime(targetHz, ctx.currentTime, 0.2);
      return;
    }

    this.stopStoryBgm(0.32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(targetHz, ctx.currentTime);
    filter.Q.setValueAtTime(0.65, ctx.currentTime);

    const gain = ctx.createGain();
    const start = ctx.currentTime + 0.02;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(targetGain, start + 0.55);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain!);

    const entry = { source, filter, gain, buffer };
    source.onended = () => {
      try {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already disconnected nodes
      }
      if (this.storyBgm === entry) {
        this.storyBgm = null;
      }
    };
    this.storyBgm = entry;
    source.start(start, 0);
  }

  stopStoryBgm(fadeSec = 0.25): void {
    if (!this.storyBgm) return;
    const { source, filter, gain } = this.storyBgm;
    this.storyBgm = null;
    const now = source.context.currentTime;
    const safeFade = Math.max(0.02, fadeSec);
    try {
      const current = gain.gain.value;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(current, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + safeFade);
      source.stop(now + safeFade + 0.015);
    } catch {
      try {
        source.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  /**
   * Loads cached tracks and stitches each [srcStartMs, srcEndMs]
   * slice into a single stereo AudioBuffer at destStartMs with smooth raised-cosine
   * fade-in/fade-out ramps (~180 ms default). Overlapping segments crossfade
   * additively. Sets the stitched buffer as the active loaded buffer and returns it.
   */
  async loadMedley(
    segments: readonly MedleyAudioSegment[],
    totalDurationMs?: number,
  ): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    const targetSr = ctx.sampleRate;

    const uniqueIds = Array.from(new Set(segments.map((seg) => seg.songId)));
    const loadedBuffers = await Promise.all(
      uniqueIds.map(async (id) => [id, await this.loadSynthTrack(id)] as const),
    );
    if (this.disposed || this.ctx !== ctx) {
      throw new Error('AudioManager has been disposed');
    }

    const bufferMap = new Map<SynthTrackId, AudioBuffer>(loadedBuffers);

    interface NormalizedSegment {
      buffer: AudioBuffer;
      srcStartMs: number;
      srcEndMs: number;
      destStartMs: number;
      fadeMs: number;
    }

    const normalized: NormalizedSegment[] = [];
    let inferredDurationMs = 0;

    for (const seg of segments) {
      const srcBuf = bufferMap.get(seg.songId);
      if (!srcBuf || srcBuf.length <= 0 || srcBuf.numberOfChannels <= 0) {
        continue;
      }
      const srcDurMs = srcBuf.duration * 1000;
      const srcStartMs = clamp(seg.srcStartMs, 0, srcDurMs, 0);
      const srcEndMs = clamp(seg.srcEndMs, srcStartMs, srcDurMs, srcStartMs);
      const destStartMs = Number.isFinite(seg.destStartMs)
        ? Math.max(0, seg.destStartMs)
        : 0;
      const sliceMs = srcEndMs - srcStartMs;
      if (sliceMs <= 0) {
        continue;
      }
      const fadeMs =
        seg.fadeMs !== undefined && Number.isFinite(seg.fadeMs) && seg.fadeMs >= 0
          ? seg.fadeMs
          : DEFAULT_MEDLEY_FADE_MS;
      normalized.push({
        buffer: srcBuf,
        srcStartMs,
        srcEndMs,
        destStartMs,
        fadeMs,
      });
      const endMs = destStartMs + sliceMs;
      if (endMs > inferredDurationMs) {
        inferredDurationMs = endMs;
      }
    }

    const resolvedDurationMs =
      totalDurationMs !== undefined &&
      Number.isFinite(totalDurationMs) &&
      totalDurationMs > 0
        ? totalDurationMs
        : inferredDurationMs;
    const totalSamples = Math.max(
      1,
      Math.ceil((Math.max(0, resolvedDurationMs) / 1000) * targetSr),
    );

    const out = ctx.createBuffer(2, totalSamples, targetSr);
    const outL = out.getChannelData(0);
    const outR = out.getChannelData(1);

    for (const seg of normalized) {
      const srcBuf = seg.buffer;
      const srcL = srcBuf.getChannelData(0);
      const srcR = srcBuf.numberOfChannels > 1 ? srcBuf.getChannelData(1) : srcL;
      const destStart = Math.round((seg.destStartMs / 1000) * targetSr);
      if (destStart >= totalSamples) {
        continue;
      }
      const sliceSamples = Math.round(((seg.srcEndMs - seg.srcStartMs) / 1000) * targetSr);
      const copySamples = Math.min(sliceSamples, totalSamples - destStart);
      if (copySamples <= 0) {
        continue;
      }

      const fadeSamples = Math.min(
        Math.round((seg.fadeMs / 1000) * targetSr),
        Math.floor(copySamples / 2),
      );
      const fadeOutStart = copySamples - fadeSamples;

      if (srcBuf.sampleRate === targetSr) {
        const srcStart = Math.round((seg.srcStartMs / 1000) * targetSr);
        const maxCopy = Math.min(copySamples, srcBuf.length - srcStart);
        const safeFade = Math.min(fadeSamples, Math.floor(maxCopy / 2));
        const safeFadeOutStart = maxCopy - safeFade;
        for (let i = 0; i < maxCopy; i += 1) {
          let env = 1;
          if (safeFade > 0) {
            if (i < safeFade) {
              env = 0.5 - 0.5 * Math.cos((Math.PI * i) / safeFade);
            } else if (i >= safeFadeOutStart) {
              const rem = maxCopy - 1 - i;
              env = 0.5 - 0.5 * Math.cos((Math.PI * rem) / safeFade);
            }
          }
          const di = destStart + i;
          const si = srcStart + i;
          const l = outL[di]! + srcL[si]! * env;
          const r = outR[di]! + srcR[si]! * env;
          outL[di] = l > 1 ? 1 : l < -1 ? -1 : l;
          outR[di] = r > 1 ? 1 : r < -1 ? -1 : r;
        }
      } else {
        // Linear resampling fallback when a cached buffer differs from ctx.sampleRate.
        const ratio = srcBuf.sampleRate / targetSr;
        const srcStartFloat = (seg.srcStartMs / 1000) * srcBuf.sampleRate;
        const lastSrcIdx = srcBuf.length - 1;
        for (let i = 0; i < copySamples; i += 1) {
          const pos = srcStartFloat + i * ratio;
          if (pos > lastSrcIdx) {
            break;
          }
          const i0 = Math.floor(pos);
          const i1 = i0 < lastSrcIdx ? i0 + 1 : lastSrcIdx;
          const frac = pos - i0;
          const sL = srcL[i0]! + (srcL[i1]! - srcL[i0]!) * frac;
          const sR = srcR[i0]! + (srcR[i1]! - srcR[i0]!) * frac;

          let env = 1;
          if (fadeSamples > 0) {
            if (i < fadeSamples) {
              env = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeSamples);
            } else if (i >= fadeOutStart) {
              const rem = copySamples - 1 - i;
              env = 0.5 - 0.5 * Math.cos((Math.PI * rem) / fadeSamples);
            }
          }
          const di = destStart + i;
          const l = outL[di]! + sL * env;
          const r = outR[di]! + sR * env;
          outL[di] = l > 1 ? 1 : l < -1 ? -1 : l;
          outR[di] = r > 1 ? 1 : r < -1 ? -1 : r;
        }
      }
    }

    this.currentBuffer = out;
    return out;
  }

  getTutorialBuffer(variant: TutorialTrackVariant = 'ink'): Promise<AudioBuffer> {
    const existing = this.tutorialBufferPromises[variant];
    if (existing) {
      return existing;
    }
    const sampleRate = this.ctx?.sampleRate ?? 44100;
    const promise = synthesizeTutorialTrack(variant, sampleRate).catch(
      (err: unknown) => {
        delete this.tutorialBufferPromises[variant];
        throw err;
      },
    );
    this.tutorialBufferPromises[variant] = promise;
    return promise;
  }

  async loadLocalFile(file: File): Promise<DecodedAudio> {
    const ctx = this.ensureContext();
    return decodeAudioFile(ctx, file);
  }

  getCurrentBuffer(): AudioBuffer | null {
    return this.currentBuffer;
  }

  /**
   * Returns a persistent MediaStream receiving the combined music + SFX mix
   * (lazily creating a MediaStreamAudioDestinationNode on first call).
   * Callers (e.g. StageRecorder) should NOT stop the returned track on finish.
   */
  getCaptureStream(): MediaStream | null {
    if (this.disposed) {
      return null;
    }
    try {
      const ctx = this.ensureContext();
      if (!this.captureDestination) {
        if (typeof ctx.createMediaStreamDestination !== 'function') {
          return null;
        }
        const dest = ctx.createMediaStreamDestination();
        this.overdriveShelf?.connect(dest);
        this.captureDestination = dest;
      }
      return this.captureDestination.stream;
    } catch {
      return null;
    }
  }

  play(buffer: AudioBuffer, offsetSec = 0): void {
    if (this.disposed) {
      return;
    }
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    this.stopPreview();
    this.stopStoryBgm(0.18);
    this.stopActiveSource();
    this.currentBuffer = buffer;

    const clampedOffset = clamp(offsetSec, 0, buffer.duration, 0);
    const startCtxTime = ctx.currentTime + PLAY_LOOKAHEAD_SEC;

    this.pausedOffsetSec = clampedOffset;
    this.paused = false;

    if (clampedOffset < buffer.duration) {
      this.startSource(buffer, startCtxTime, clampedOffset);
      this.playing = true;
    } else {
      this.playing = false;
    }

    this.clock?.start(startCtxTime, clampedOffset);
  }

  pause(): void {
    if (!this.clock || (!this.playing && !this.clock.isRunning())) {
      return;
    }
    this.pausedOffsetSec = this.clock.getRawSongTimeSec();
    this.stopActiveSource();
    this.clock.pause();
    this.playing = false;
    this.paused = true;
  }

  resume(): void {
    if (
      this.disposed ||
      !this.paused ||
      !this.currentBuffer ||
      !this.ctx ||
      !this.clock
    ) {
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const startCtxTime = this.ctx.currentTime + RESUME_LOOKAHEAD_SEC;
    const clampedOffset = clamp(
      this.pausedOffsetSec,
      0,
      this.currentBuffer.duration,
      0,
    );

    this.stopActiveSource();
    this.paused = false;

    if (clampedOffset < this.currentBuffer.duration) {
      this.startSource(this.currentBuffer, startCtxTime, clampedOffset);
      this.playing = true;
    } else {
      this.playing = false;
    }

    this.clock.resume(startCtxTime);
  }

  stop(): void {
    this.stopPreview();
    this.stopStoryBgm(0.14);
    this.stopActiveSource();
    this.clock?.stop();
    this.playing = false;
    this.paused = false;
    this.pausedOffsetSec = 0;
    // Reset transient gameplay DSP states so the next track/tutorial starts clean.
    // Intentionally preserve playbackRate and offsetMs across stop().
    if (this.dryInkAmount !== 0) {
      this.setDryInk(0);
    }
    if (this.overdriveActive) {
      this.setOverdrive(false);
    }
  }

  seek(songTimeMs: number): void {
    if (this.disposed || !this.currentBuffer || !this.ctx || !this.clock) {
      return;
    }
    const durationMs = this.currentBuffer.duration * 1000;
    const clampedMs = clamp(songTimeMs, 0, durationMs, 0);
    const targetSec = clampedMs / 1000;
    const wasRunning = this.playing || this.clock.isRunning();

    this.stopActiveSource();
    this.pausedOffsetSec = targetSec;

    if (wasRunning) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      const startCtxTime = this.ctx.currentTime + RESUME_LOOKAHEAD_SEC;
      if (targetSec < this.currentBuffer.duration) {
        this.startSource(this.currentBuffer, startCtxTime, targetSec);
        this.playing = true;
      } else {
        this.playing = false;
      }
      this.paused = false;
      this.clock.seek(targetSec, startCtxTime, true);
    } else {
      this.playing = false;
      this.clock.seek(targetSec, 0, false);
    }
  }

  setPlaybackRate(rate: number): void {
    const nextRate = clamp(
      rate,
      MIN_PLAYBACK_RATE,
      MAX_PLAYBACK_RATE,
      DEFAULT_PLAYBACK_RATE,
    );
    this.playbackRate = nextRate;
    if (this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.clock?.setPlaybackRate(nextRate, now);
      if (this.activeSource) {
        this.activeSource.playbackRate.setValueAtTime(nextRate, now);
      }
    } else {
      this.clock?.setPlaybackRate(nextRate);
    }
  }

  getPlaybackRate(): number {
    return this.playbackRate;
  }

  /**
   * 枯墨 (dry-ink) lowpass filter on the music bus (SFX stays crisp).
   * 0 = wide open (20 kHz), 1 = muffled (~900 Hz), exponentially mapped & smoothed.
   */
  setDryInk(amount: number): void {
    const clamped = clamp(amount, 0, 1, 0);
    this.dryInkAmount = clamped;
    if (this.musicDryInkFilter && this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      const targetFreq = computeDryInkFreq(clamped, this.ctx.sampleRate);
      this.musicDryInkFilter.frequency.setTargetAtTime(
        targetFreq,
        now,
        DRY_INK_TIME_CONST,
      );
      this.musicDryInkFilter.Q.setTargetAtTime(
        0.707 + clamped * 0.55,
        now,
        DRY_INK_TIME_CONST,
      );
    }
  }

  getDryInk(): number {
    return this.dryInkAmount;
  }

  /**
   * Subtle Overdrive polish: gentle high-shelf brightness & master gain lift.
   */
  setOverdrive(active: boolean): void {
    const next = Boolean(active);
    this.overdriveActive = next;
    if (this.ctx && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.overdriveShelf?.gain.setTargetAtTime(
        next ? OVERDRIVE_SHELF_GAIN_DB : 0,
        now,
        OVERDRIVE_TIME_CONST,
      );
      this.masterGain?.gain.setTargetAtTime(
        next ? OVERDRIVE_MASTER_GAIN : 1.0,
        now,
        OVERDRIVE_TIME_CONST,
      );
    }
  }

  isOverdrive(): boolean {
    return this.overdriveActive;
  }

  setOffsetMs(offsetMs: number): void {
    this.offsetMs = clamp(offsetMs, MIN_OFFSET_MS, MAX_OFFSET_MS, 0);
    this.clock?.setOffsetMs(this.offsetMs);
  }

  getOffsetMs(): number {
    return this.clock ? this.clock.getOffsetMs() : this.offsetMs;
  }

  getSongTimeMs(): number {
    return this.clock ? this.clock.getSongTimeMs() : -this.offsetMs;
  }

  getDurationMs(): number {
    return this.currentBuffer ? Math.round(this.currentBuffer.duration * 1000) : 0;
  }

  isPlaying(): boolean {
    return this.playing;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setMusicVolume(volume: number): void {
    this.musicVolume = clamp(volume, 0, 1, DEFAULT_MUSIC_VOLUME);
    if (this.musicGain && this.ctx && this.ctx.state !== 'closed') {
      this.musicGain.gain.setTargetAtTime(
        this.musicVolume,
        this.ctx.currentTime,
        0.015,
      );
    }
  }

  getMusicVolume(): number {
    return this.musicVolume;
  }

  setSfxVolume(volume: number): void {
    this.sfxVolume = clamp(volume, 0, 1, DEFAULT_SFX_VOLUME);
    this.sfxEngine?.setVolume(this.sfxVolume);
  }

  getSfxVolume(): number {
    return this.sfxVolume;
  }

  playSfx(
    kind: SfxKind | (string & {}),
    theme: ThemeId,
    tone?: ToneDirection,
    intensity = 1,
  ): void {
    if (this.disposed) {
      return;
    }
    const ctx = this.ctx ?? this.ensureContext();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.sfxEngine?.play(kind, theme, tone, intensity);
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.stop();
    this.sfxEngine?.dispose();
    this.sfxEngine = null;
    if (this.captureDestination) {
      for (const track of this.captureDestination.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore already stopped destination track.
        }
      }
      this.captureDestination = null;
    }
    for (const node of [
      this.musicDryInkFilter,
      this.musicGain,
      this.masterGain,
      this.overdriveShelf,
    ]) {
      try {
        node?.disconnect();
      } catch {
        // Ignore already disconnected node.
      }
    }
    this.musicDryInkFilter = null;
    this.musicGain = null;
    this.masterGain = null;
    this.overdriveShelf = null;
    this.clock = null;
    this.currentBuffer = null;
    this.trackBuffers = {};
    this.tutorialBufferPromises = {};
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }

  private startSource(
    buffer: AudioBuffer,
    startCtxTime: number,
    offsetSec: number,
  ): void {
    const ctx = this.ctx;
    const musicInput = this.musicDryInkFilter ?? this.musicGain;
    if (!ctx || !musicInput) {
      return;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.setValueAtTime(this.playbackRate, ctx.currentTime);
    source.connect(musicInput);

    const generation = ++this.sourceGeneration;
    source.onended = () => {
      if (generation !== this.sourceGeneration) {
        return;
      }
      try {
        source.disconnect();
      } catch {
        // Ignore already disconnected node.
      }
      if (this.activeSource === source) {
        this.activeSource = null;
      }
      // Keep the clock running until stop()/pause() so positive offsetMs
      // calibration still lets getSongTimeMs() cross chart.meta.durationMs.
      this.playing = false;
      this.paused = false;
    };

    source.start(startCtxTime, offsetSec);
    this.activeSource = source;
  }

  private stopActiveSource(): void {
    this.sourceGeneration += 1;
    const source = this.activeSource;
    this.activeSource = null;
    if (!source) {
      return;
    }
    source.onended = null;
    try {
      source.stop();
    } catch {
      // Ignore if source already finished or was not started.
    }
    try {
      source.disconnect();
    } catch {
      // Ignore already disconnected node.
    }
  }
}
