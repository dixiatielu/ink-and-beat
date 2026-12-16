const MIN_OFFSET_MS = -150;
const MAX_OFFSET_MS = 150;
const MIN_PLAYBACK_RATE = 0.25;
const MAX_PLAYBACK_RATE = 2.5;
const DEFAULT_PLAYBACK_RATE = 1.0;

function clampOffsetMs(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(MIN_OFFSET_MS, Math.min(MAX_OFFSET_MS, value));
}

function clampNonNegative(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, value);
}

function clampPlaybackRate(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return DEFAULT_PLAYBACK_RATE;
  }
  return Math.max(MIN_PLAYBACK_RATE, Math.min(MAX_PLAYBACK_RATE, value));
}

/**
 * Sample-accurate rhythm clock derived strictly from AudioContext.currentTime.
 * Supports seamless playbackRate scaling via (anchorCtxTime, anchorSongSec)
 * re-anchoring and never uses timers, Date, performance.now, or frame deltas.
 */
export class AudioClock {
  private readonly ctx: AudioContext;
  private offsetMs: number;
  private playbackRate = DEFAULT_PLAYBACK_RATE;
  private running = false;
  private anchorCtxTime = 0;
  private anchorSongSec = 0;
  private pausedRawSec = 0;

  constructor(ctx: AudioContext, offsetMs = 0) {
    this.ctx = ctx;
    this.offsetMs = clampOffsetMs(offsetMs);
  }

  /**
   * Aligns the clock to a scheduled AudioBufferSourceNode start instant.
   * When startCtxTime is ahead of ctx.currentTime (lookahead), getSongTimeMs()
   * cleanly approaches songOffsetSec from below until playback begins.
   */
  start(startCtxTime: number, songOffsetSec = 0): void {
    const safeOffset = clampNonNegative(songOffsetSec);
    this.anchorCtxTime = startCtxTime;
    this.anchorSongSec = safeOffset;
    this.pausedRawSec = safeOffset;
    this.running = true;
  }

  pause(): void {
    if (!this.running) {
      return;
    }
    this.pausedRawSec = Math.max(0, this.computeRawSongSec(this.ctx.currentTime));
    this.running = false;
  }

  resume(resumeCtxTime: number): void {
    if (this.running) {
      return;
    }
    this.anchorCtxTime = resumeCtxTime;
    this.anchorSongSec = this.pausedRawSec;
    this.running = true;
  }

  stop(): void {
    this.running = false;
    this.anchorCtxTime = 0;
    this.anchorSongSec = 0;
    this.pausedRawSec = 0;
  }

  seek(songTimeSec: number, newStartCtxTime: number, wasRunning: boolean): void {
    const safeSec = clampNonNegative(songTimeSec);
    this.pausedRawSec = safeSec;
    if (wasRunning) {
      this.anchorCtxTime = newStartCtxTime;
      this.anchorSongSec = safeSec;
      this.running = true;
    } else {
      this.anchorCtxTime = 0;
      this.anchorSongSec = 0;
      this.running = false;
    }
  }

  /**
   * Updates playback speed (default 1.0, clamped 0.25–2.5).
   * Re-anchors songTimeMs seamlessly at the moment of change when running.
   * During pre-start lookahead (now < anchorCtxTime), keeps the scheduled
   * start anchor intact so songOffsetSec still lands on the exact start instant.
   */
  setPlaybackRate(rate: number, atCtxTime?: number): void {
    const nextRate = clampPlaybackRate(rate);
    if (nextRate === this.playbackRate) {
      return;
    }
    if (this.running) {
      const now =
        atCtxTime !== undefined && Number.isFinite(atCtxTime)
          ? atCtxTime
          : this.ctx.currentTime;
      if (now >= this.anchorCtxTime) {
        this.anchorSongSec = this.computeRawSongSec(now);
        this.anchorCtxTime = now;
      }
    }
    this.playbackRate = nextRate;
  }

  getPlaybackRate(): number {
    return this.playbackRate;
  }

  setOffsetMs(offsetMs: number): void {
    this.offsetMs = clampOffsetMs(offsetMs);
  }

  getOffsetMs(): number {
    return this.offsetMs;
  }

  /**
   * Current calibrated song position in milliseconds.
   * Positive offsetMs shifts the clock later (for delayed audio output).
   */
  getSongTimeMs(): number {
    if (this.running) {
      return this.computeRawSongSec(this.ctx.currentTime) * 1000 - this.offsetMs;
    }
    return this.pausedRawSec * 1000 - this.offsetMs;
  }

  /**
   * Uncalibrated song position in seconds, clamped to >= 0 for buffer offsets.
   */
  getRawSongTimeSec(): number {
    if (this.running) {
      return Math.max(0, this.computeRawSongSec(this.ctx.currentTime));
    }
    return Math.max(0, this.pausedRawSec);
  }

  isRunning(): boolean {
    return this.running;
  }

  private computeRawSongSec(ctxTime: number): number {
    return this.anchorSongSec + (ctxTime - this.anchorCtxTime) * this.playbackRate;
  }
}
