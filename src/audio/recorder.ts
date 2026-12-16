export type RecorderState = 'inactive' | 'recording' | 'paused';

const MIME_CANDIDATES_WITH_AUDIO: readonly string[] = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

const MIME_CANDIDATES_VIDEO_ONLY: readonly string[] = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

const DEFAULT_FPS = 30;
const MIN_FPS = 10;
const MAX_FPS = 60;
const DEFAULT_VIDEO_BITRATE = 4_500_000;
const CHUNK_TIMESLICE_MS = 250;

function pickBestMimeType(hasAudio: boolean): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = hasAudio ? MIME_CANDIDATES_WITH_AUDIO : MIME_CANDIDATES_VIDEO_ONLY;
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore unsupported probe errors on exotic engines.
    }
  }
  return '';
}

function clampFps(fps: number): number {
  if (!Number.isFinite(fps)) {
    return DEFAULT_FPS;
  }
  return Math.max(MIN_FPS, Math.min(MAX_FPS, Math.round(fps)));
}

function normalizeFilename(filename: string, mimeType: string): string {
  const trimmed = filename.trim() || 'ink-and-beat-pv';
  if (/\.[a-z0-9]{2,5}$/i.test(trimmed)) {
    return trimmed;
  }
  const ext = mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
  return `${trimmed}.${ext}`;
}

/**
 * Pure Canvas + Web Audio PV recorder built on MediaRecorder.
 * Captures the stage canvas stream and optionally muxes a persistent audio
 * MediaStream (e.g. AudioManager.getCaptureStream()). Only stops the canvas
 * capture tracks on finish, leaving the shared audio stream track untouched.
 */
export class StageRecorder {
  private readonly canvas: HTMLCanvasElement;
  private audioStream: MediaStream | null;

  private recorder: MediaRecorder | null = null;
  private canvasStream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private lastBlob: Blob | null = null;
  private mimeType = '';
  private stopPromise: Promise<Blob | null> | null = null;
  private resolveStop: ((blob: Blob | null) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, audioStream?: MediaStream | null) {
    this.canvas = canvas;
    this.audioStream = audioStream ?? null;
  }

  static isSupported(): boolean {
    return (
      typeof MediaRecorder !== 'undefined' &&
      typeof HTMLCanvasElement !== 'undefined' &&
      typeof HTMLCanvasElement.prototype.captureStream === 'function'
    );
  }

  isSupported(): boolean {
    return (
      typeof MediaRecorder !== 'undefined' &&
      typeof this.canvas.captureStream === 'function'
    );
  }

  setAudioStream(audioStream: MediaStream | null): void {
    this.audioStream = audioStream;
  }

  getMimeType(): string {
    return this.mimeType || pickBestMimeType(this.hasLiveAudioTrack());
  }

  getState(): RecorderState {
    return this.recorder ? this.recorder.state : 'inactive';
  }

  isRecording(): boolean {
    return this.recorder?.state === 'recording';
  }

  start(fps = DEFAULT_FPS): void {
    if (!this.isSupported()) {
      throw new Error('当前浏览器不支持画面录制 (MediaRecorder)');
    }
    if (this.recorder || this.resolveStop || this.canvasStream) {
      this.abort();
    }

    this.chunks = [];
    this.lastBlob = null;
    this.stopPromise = null;
    this.resolveStop = null;

    const safeFps = clampFps(fps);
    const canvasStream = this.canvas.captureStream(safeFps);
    this.canvasStream = canvasStream;

    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    const audioTracks = this.audioStream
      ? this.audioStream.getAudioTracks().filter((track) => track.readyState !== 'ended')
      : [];
    for (const track of audioTracks) {
      tracks.push(track);
    }

    const combinedStream = new MediaStream(tracks);
    const selectedMime = pickBestMimeType(audioTracks.length > 0);

    let recorder: MediaRecorder;
    try {
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: DEFAULT_VIDEO_BITRATE,
      };
      if (selectedMime) {
        options.mimeType = selectedMime;
      }
      recorder = new MediaRecorder(combinedStream, options);
    } catch {
      recorder = new MediaRecorder(combinedStream);
    }

    this.mimeType = recorder.mimeType || selectedMime || 'video/webm';
    this.recorder = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (this.recorder !== recorder) {
        return;
      }
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    recorder.onstop = () => {
      if (this.recorder !== recorder) {
        return;
      }
      const finalType = recorder.mimeType || this.mimeType || 'video/webm';
      this.mimeType = finalType;
      const blob = this.chunks.length > 0
        ? new Blob(this.chunks, { type: finalType })
        : null;
      this.lastBlob = blob;
      this.chunks = [];
      this.cleanupRecorder();
      const resolve = this.resolveStop;
      this.resolveStop = null;
      resolve?.(blob);
    };

    recorder.onerror = () => {
      if (this.recorder !== recorder) {
        return;
      }
      this.chunks = [];
      this.cleanupRecorder();
      const resolve = this.resolveStop;
      this.resolveStop = null;
      resolve?.(this.lastBlob);
    };

    try {
      recorder.start(CHUNK_TIMESLICE_MS);
    } catch (err) {
      this.cleanupRecorder();
      throw err;
    }
  }

  pause(): void {
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.pause();
      } catch {
        // Ignore browsers that reject pause in transitional states.
      }
    }
  }

  resume(): void {
    if (this.recorder && this.recorder.state === 'paused') {
      try {
        this.recorder.resume();
      } catch {
        // Ignore browsers that reject resume in transitional states.
      }
    }
  }

  stop(): Promise<Blob | null> {
    if (this.stopPromise) {
      return this.stopPromise;
    }
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      this.stopCanvasTracks();
      return Promise.resolve(this.lastBlob);
    }

    this.stopPromise = new Promise<Blob | null>((resolve) => {
      this.resolveStop = resolve;
      try {
        recorder.stop();
      } catch {
        if (this.recorder === recorder) {
          this.cleanupRecorder();
        }
        if (this.resolveStop === resolve) {
          this.resolveStop = null;
          resolve(this.lastBlob);
        }
      }
    });

    return this.stopPromise;
  }

  /**
   * Synchronously cancels any in-progress or pending-stop recording without
   * waiting for the asynchronous MediaRecorder `onstop` event. Detaches old
   * handlers, settles any pending `stop()` promise with `null`, stops only
   * the old canvas capture tracks (never the shared audio stream), and resets
   * recorder/chunk state immediately.
   */
  abort(): void {
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore teardown stop failures.
        }
      }
    }
    this.stopCanvasTracks();
    this.chunks = [];
    const resolve = this.resolveStop;
    this.resolveStop = null;
    this.stopPromise = null;
    resolve?.(null);
  }

  getLastBlob(): Blob | null {
    return this.lastBlob;
  }

  clear(): void {
    this.chunks = [];
    this.lastBlob = null;
    if (!this.recorder && !this.resolveStop) {
      this.stopPromise = null;
    }
  }

  download(filename: string): boolean {
    const blob = this.lastBlob;
    if (!blob || typeof document === 'undefined' || typeof URL === 'undefined') {
      return false;
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = normalizeFilename(filename, blob.type || this.mimeType);
    anchor.style.display = 'none';
    const parent = document.body;
    if (parent) {
      parent.appendChild(anchor);
    }
    anchor.click();
    if (parent && anchor.parentNode === parent) {
      parent.removeChild(anchor);
    }
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    return true;
  }

  dispose(): void {
    this.abort();
    this.audioStream = null;
  }

  private hasLiveAudioTrack(): boolean {
    if (!this.audioStream) {
      return false;
    }
    return this.audioStream.getAudioTracks().some((track) => track.readyState !== 'ended');
  }

  private cleanupRecorder(): void {
    if (this.recorder) {
      this.recorder.ondataavailable = null;
      this.recorder.onstop = null;
      this.recorder.onerror = null;
      this.recorder = null;
    }
    this.stopCanvasTracks();
  }

  private stopCanvasTracks(): void {
    const stream = this.canvasStream;
    this.canvasStream = null;
    if (!stream) {
      return;
    }
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        // Ignore already stopped canvas track.
      }
    }
  }
}
