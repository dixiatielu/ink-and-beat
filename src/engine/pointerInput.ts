import type { ToneDirection } from '../chart';

export type PointerGesture =
  | { kind: 'tap'; nx: number; ny: number; side: 'L' | 'R'; pointerId: number }
  | { kind: 'dualTap'; nx: number; ny: number }
  | { kind: 'holdStart'; nx: number; ny: number; side: 'L' | 'R'; pointerId: number }
  | { kind: 'holdMove'; nx: number; ny: number; pointerId: number }
  | { kind: 'holdEnd'; nx: number; ny: number; pointerId: number; wasSwipe: boolean }
  | {
      kind: 'swipe';
      nx: number;
      ny: number;
      tone: ToneDirection;
      isVGesture: boolean;
      angle: number;
      pointerId: number;
    }
  | {
      kind: 'slash';
      nx: number;
      ny: number;
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      pointerId: number;
    };

export interface PointerTrailPoint {
  readonly nx: number;
  readonly ny: number;
  readonly timeMs: number;
}

export interface PointerTrail {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly active: boolean;
  readonly points: readonly PointerTrailPoint[];
  readonly startTimeMs: number;
  readonly lastTimeMs: number;
  readonly isSlash: boolean;
  readonly isVGesture: boolean;
}

export interface PointerInputOptions {
  canvas: HTMLCanvasElement;
  onGesture: (gesture: PointerGesture) => void;
  enabled?: boolean;
  isEnabled?: () => boolean;
  dualTapWindowMs?: number;
  swipeThresholdPx?: number;
  slashDistancePx?: number;
  slashVelocityPxPerMs?: number;
  vDownMinPx?: number;
  vUpMinPx?: number;
  trailFadeMs?: number;
  maxTrailPoints?: number;
  manageTouchAction?: boolean;
}

interface MutableTrail {
  pointerId: number;
  pointerType: string;
  active: boolean;
  points: PointerTrailPoint[];
  startTimeMs: number;
  lastTimeMs: number;
  isSlash: boolean;
  isVGesture: boolean;
}

interface SamplePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  timeMs: number;
}

interface TrackedPointer {
  pointerId: number;
  pointerType: string;
  start: SamplePoint;
  last: SamplePoint;
  lowest: SamplePoint;
  lastTrailX: number;
  lastTrailY: number;
  swipeEmitted: boolean;
  vEmitted: boolean;
  slashEmitted: boolean;
  wasSwipe: boolean;
  downTimer: ReturnType<typeof setTimeout> | null;
  pendingDownAngle: number;
}

interface RecentDown {
  pointerId: number;
  nx: number;
  ny: number;
  timeMs: number;
  paired: boolean;
}

const DEFAULT_DUAL_TAP_WINDOW_MS = 75;
const DEFAULT_SWIPE_THRESHOLD_PX = 28;
const DEFAULT_SLASH_DISTANCE_PX = 75;
const DEFAULT_SLASH_VELOCITY_PX_PER_MS = 0.65;
const DEFAULT_V_DOWN_MIN_PX = 20;
const DEFAULT_V_UP_MIN_PX = 18;
const DEFAULT_TRAIL_FADE_MS = 260;
const DEFAULT_MAX_TRAIL_POINTS = 48;
const DOWN_SWIPE_DEFER_MS = 85;
const MIN_TRAIL_STEP_PX = 2;
const V_REVERSAL_CANCEL_PX = 6;
const V_SLOPE_RATIO = 0.3;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function now(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function classifyTone(dx: number, dy: number): ToneDirection {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 1 : 3;
  }
  return dy <= 0 ? 2 : 4;
}

export class PointerInputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly onGesture: (gesture: PointerGesture) => void;
  private readonly isEnabledHook?: () => boolean;
  private readonly dualTapWindowMs: number;
  private readonly swipeThresholdPx: number;
  private readonly slashDistancePx: number;
  private readonly slashVelocityPxPerMs: number;
  private readonly vDownMinPx: number;
  private readonly vUpMinPx: number;
  private readonly trailFadeMs: number;
  private readonly maxTrailPoints: number;
  private readonly manageTouchAction: boolean;

  private enabled: boolean;
  private attached = false;
  private disposed = false;
  private savedTouchAction: string | null = null;
  private readonly activePointers = new Map<number, TrackedPointer>();
  private readonly trails = new Map<number, MutableTrail>();
  private lastDown: RecentDown | null = null;

  constructor(options: PointerInputOptions) {
    this.canvas = options.canvas;
    this.onGesture = options.onGesture;
    this.isEnabledHook = options.isEnabled;
    this.enabled = options.enabled ?? true;
    this.dualTapWindowMs = options.dualTapWindowMs ?? DEFAULT_DUAL_TAP_WINDOW_MS;
    this.swipeThresholdPx = options.swipeThresholdPx ?? DEFAULT_SWIPE_THRESHOLD_PX;
    this.slashDistancePx = options.slashDistancePx ?? DEFAULT_SLASH_DISTANCE_PX;
    this.slashVelocityPxPerMs = options.slashVelocityPxPerMs ?? DEFAULT_SLASH_VELOCITY_PX_PER_MS;
    this.vDownMinPx = options.vDownMinPx ?? DEFAULT_V_DOWN_MIN_PX;
    this.vUpMinPx = options.vUpMinPx ?? DEFAULT_V_UP_MIN_PX;
    this.trailFadeMs = options.trailFadeMs ?? DEFAULT_TRAIL_FADE_MS;
    this.maxTrailPoints = Math.max(4, options.maxTrailPoints ?? DEFAULT_MAX_TRAIL_POINTS);
    this.manageTouchAction = options.manageTouchAction ?? true;
  }

  public attach(): void {
    if (this.attached || this.disposed) {
      return;
    }
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.addEventListener('lostpointercapture', this.handleLostPointerCapture);
    this.attached = true;

    if (this.manageTouchAction) {
      this.savedTouchAction = this.canvas.style.touchAction;
      this.syncTouchAction();
    }
  }

  public detach(): void {
    if (!this.attached) {
      return;
    }
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerCancel);
    this.canvas.removeEventListener('lostpointercapture', this.handleLostPointerCapture);
    this.attached = false;

    if (this.manageTouchAction && this.savedTouchAction !== null) {
      this.canvas.style.touchAction = this.savedTouchAction;
      this.savedTouchAction = null;
    }

    this.resetTracking(now());
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      return;
    }
    this.enabled = enabled;
    if (this.attached && this.manageTouchAction) {
      this.syncTouchAction();
    }
    if (!enabled) {
      this.resetTracking(now());
    }
  }

  public isEnabled(): boolean {
    return this.canProcessInput();
  }

  public dispose(): void {
    if (this.disposed) {
      return;
    }
    this.detach();
    this.trails.clear();
    this.disposed = true;
  }

  public clearTrails(): void {
    this.trails.clear();
  }

  public getActiveTrails(nowMs: number = now()): readonly PointerTrail[] {
    for (const [id, trail] of this.trails) {
      if (!trail.active && nowMs - trail.lastTimeMs > this.trailFadeMs) {
        this.trails.delete(id);
      }
    }
    return Array.from(this.trails.values());
  }

  private canProcessInput(): boolean {
    if (this.disposed || !this.attached || !this.enabled) {
      return false;
    }
    if (this.isEnabledHook && !this.isEnabledHook()) {
      return false;
    }
    return true;
  }

  private syncTouchAction(): void {
    if (this.enabled) {
      this.canvas.style.touchAction = 'none';
    } else if (this.savedTouchAction !== null) {
      this.canvas.style.touchAction = this.savedTouchAction;
    }
  }

  private resetTracking(timestamp: number): void {
    for (const state of this.activePointers.values()) {
      this.clearDownTimer(state);
    }
    this.activePointers.clear();
    this.lastDown = null;
    for (const trail of this.trails.values()) {
      if (trail.active) {
        trail.active = false;
        trail.lastTimeMs = timestamp;
      }
    }
  }

  private clearDownTimer(state: TrackedPointer): void {
    if (state.downTimer !== null) {
      clearTimeout(state.downTimer);
      state.downTimer = null;
    }
  }

  private toSample(event: PointerEvent, timestamp: number): SamplePoint {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: 0, y: 0, nx: 0.5, ny: 0.5, timeMs: timestamp };
    }
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return {
      x,
      y,
      nx: clamp01(x / rect.width),
      ny: clamp01(y / rect.height),
      timeMs: timestamp,
    };
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this.canProcessInput()) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }

    const timestamp = now();
    const sample = this.toSample(event, timestamp);
    const side: 'L' | 'R' = sample.nx < 0.5 ? 'L' : 'R';

    const existing = this.activePointers.get(event.pointerId);
    if (existing) {
      this.clearDownTimer(existing);
      this.activePointers.delete(event.pointerId);
    }

    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events or detached targets without active capture support
    }

    const state: TrackedPointer = {
      pointerId: event.pointerId,
      pointerType: event.pointerType || 'mouse',
      start: sample,
      last: sample,
      lowest: sample,
      lastTrailX: sample.x,
      lastTrailY: sample.y,
      swipeEmitted: false,
      vEmitted: false,
      slashEmitted: false,
      wasSwipe: false,
      downTimer: null,
      pendingDownAngle: Math.PI / 2,
    };
    this.activePointers.set(event.pointerId, state);

    this.trails.set(event.pointerId, {
      pointerId: event.pointerId,
      pointerType: state.pointerType,
      active: true,
      points: [{ nx: sample.nx, ny: sample.ny, timeMs: timestamp }],
      startTimeMs: timestamp,
      lastTimeMs: timestamp,
      isSlash: false,
      isVGesture: false,
    });

    const prev = this.lastDown;
    if (
      prev &&
      !prev.paired &&
      prev.pointerId !== event.pointerId &&
      this.activePointers.has(prev.pointerId) &&
      timestamp - prev.timeMs <= this.dualTapWindowMs
    ) {
      prev.paired = true;
      this.lastDown = {
        pointerId: event.pointerId,
        nx: sample.nx,
        ny: sample.ny,
        timeMs: timestamp,
        paired: true,
      };
      this.onGesture({
        kind: 'dualTap',
        nx: (prev.nx + sample.nx) * 0.5,
        ny: (prev.ny + sample.ny) * 0.5,
      });
    } else {
      this.lastDown = {
        pointerId: event.pointerId,
        nx: sample.nx,
        ny: sample.ny,
        timeMs: timestamp,
        paired: false,
      };
    }

    if (!this.canProcessInput()) {
      return;
    }

    this.onGesture({
      kind: 'tap',
      nx: sample.nx,
      ny: sample.ny,
      side,
      pointerId: event.pointerId,
    });

    if (this.canProcessInput() && this.activePointers.has(event.pointerId)) {
      this.onGesture({
        kind: 'holdStart',
        nx: sample.nx,
        ny: sample.ny,
        side,
        pointerId: event.pointerId,
      });
    }
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const state = this.activePointers.get(event.pointerId);
    if (!state) {
      return;
    }
    if (!this.canProcessInput()) {
      this.resetTracking(now());
      return;
    }

    const timestamp = now();
    const sample = this.toSample(event, timestamp);
    state.last = sample;
    if (sample.y > state.lowest.y) {
      state.lowest = sample;
    }

    this.appendTrailPoint(state, sample);
    this.onGesture({
      kind: 'holdMove',
      nx: sample.nx,
      ny: sample.ny,
      pointerId: state.pointerId,
    });

    if (!this.activePointers.has(state.pointerId)) {
      return;
    }

    this.evaluateMotion(state, sample, false);
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const state = this.activePointers.get(event.pointerId);
    if (!state) {
      return;
    }
    this.activePointers.delete(event.pointerId);
    this.clearDownTimer(state);

    const timestamp = now();
    const sample = this.toSample(event, timestamp);
    state.last = sample;
    if (sample.y > state.lowest.y) {
      state.lowest = sample;
    }

    this.appendTrailPoint(state, sample);
    this.finishTrail(state.pointerId, timestamp);

    if (this.canProcessInput()) {
      this.evaluateMotion(state, sample, true);
      this.onGesture({
        kind: 'holdEnd',
        nx: sample.nx,
        ny: sample.ny,
        pointerId: state.pointerId,
        wasSwipe: state.wasSwipe,
      });
    }
  };

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    this.abortPointer(event.pointerId);
  };

  private readonly handleLostPointerCapture = (event: PointerEvent): void => {
    this.abortPointer(event.pointerId);
  };

  private abortPointer(pointerId: number): void {
    const state = this.activePointers.get(pointerId);
    if (!state) {
      return;
    }
    this.activePointers.delete(pointerId);
    this.clearDownTimer(state);
    this.finishTrail(pointerId, now());

    if (this.canProcessInput()) {
      this.onGesture({
        kind: 'holdEnd',
        nx: state.last.nx,
        ny: state.last.ny,
        pointerId: state.pointerId,
        wasSwipe: state.wasSwipe,
      });
    }
  }

  private appendTrailPoint(state: TrackedPointer, sample: SamplePoint): void {
    const trail = this.trails.get(state.pointerId);
    if (!trail) {
      return;
    }
    const step = Math.hypot(sample.x - state.lastTrailX, sample.y - state.lastTrailY);
    if (step < MIN_TRAIL_STEP_PX) {
      trail.lastTimeMs = sample.timeMs;
      return;
    }
    state.lastTrailX = sample.x;
    state.lastTrailY = sample.y;
    trail.points.push({ nx: sample.nx, ny: sample.ny, timeMs: sample.timeMs });
    trail.lastTimeMs = sample.timeMs;
    if (trail.points.length > this.maxTrailPoints) {
      trail.points.splice(0, trail.points.length - this.maxTrailPoints);
    }
  }

  private finishTrail(pointerId: number, timestamp: number): void {
    const trail = this.trails.get(pointerId);
    if (trail) {
      trail.active = false;
      trail.lastTimeMs = timestamp;
    }
  }

  private checkVGesture(state: TrackedPointer, curr: SamplePoint): boolean {
    const downDy = state.lowest.y - state.start.y;
    if (downDy <= this.vDownMinPx) {
      return false;
    }
    const upDy = curr.y - state.lowest.y;
    if (upDy >= -this.vUpMinPx) {
      return false;
    }
    const downDx = Math.abs(state.lowest.x - state.start.x);
    const upDx = Math.abs(curr.x - state.lowest.x);
    return downDy >= downDx * V_SLOPE_RATIO && -upDy >= upDx * V_SLOPE_RATIO;
  }

  private emitSwipe(
    state: TrackedPointer,
    nx: number,
    ny: number,
    tone: ToneDirection,
    isVGesture: boolean,
    angle: number,
  ): void {
    this.clearDownTimer(state);
    state.swipeEmitted = true;
    state.wasSwipe = true;
    if (isVGesture) {
      state.vEmitted = true;
      const trail = this.trails.get(state.pointerId);
      if (trail) {
        trail.isVGesture = true;
      }
    }
    this.onGesture({
      kind: 'swipe',
      nx,
      ny,
      tone,
      isVGesture,
      angle,
      pointerId: state.pointerId,
    });
  }

  private evaluateMotion(state: TrackedPointer, curr: SamplePoint, isFinal: boolean): void {
    // 1. V-shape (`√`) check for Mandarin 3rd tone takes precedence over a deferred downward swipe.
    if (!state.vEmitted && !state.swipeEmitted && this.checkVGesture(state, curr)) {
      const upAngle = Math.atan2(curr.y - state.lowest.y, curr.x - state.lowest.x);
      this.emitSwipe(state, curr.nx, curr.ny, 3, true, upAngle);
    }

    // 2. If a downward swipe is pending and the pointer starts turning upward, hold off for `√`.
    if (state.downTimer !== null && state.lowest.y - curr.y >= V_REVERSAL_CANCEL_PX) {
      this.clearDownTimer(state);
    }

    const dx = curr.x - state.start.x;
    const dy = curr.y - state.start.y;
    const dist = Math.hypot(dx, dy);

    // 3. Single-segment directional swipe classification.
    if (!state.swipeEmitted && dist >= this.swipeThresholdPx) {
      const tone = classifyTone(dx, dy);
      const angle = Math.atan2(dy, dx);
      if (tone === 4 && !isFinal) {
        // Defer pure downward swipe briefly so a crisp `√` V-gesture never misfires tone 4 first.
        state.pendingDownAngle = angle;
        if (state.downTimer === null && state.lowest.y - curr.y < V_REVERSAL_CANCEL_PX) {
          state.downTimer = setTimeout(() => {
            state.downTimer = null;
            if (
              !state.swipeEmitted &&
              this.activePointers.get(state.pointerId) === state &&
              this.canProcessInput() &&
              state.lowest.y - state.last.y < V_REVERSAL_CANCEL_PX
            ) {
              this.emitSwipe(
                state,
                state.last.nx,
                state.last.ny,
                4,
                false,
                state.pendingDownAngle,
              );
            }
          }, DOWN_SWIPE_DEFER_MS);
        }
      } else {
        this.emitSwipe(state, curr.nx, curr.ny, tone, false, angle);
      }
    }

    // 4. Fast, long swipe also emits `slash` (skip for curled V-gestures).
    if (!state.slashEmitted && !state.vEmitted && dist > this.slashDistancePx) {
      const dtMs = Math.max(1, curr.timeMs - state.start.timeMs);
      const velocity = dist / dtMs;
      if (velocity > this.slashVelocityPxPerMs) {
        state.slashEmitted = true;
        state.wasSwipe = true;
        const trail = this.trails.get(state.pointerId);
        if (trail) {
          trail.isSlash = true;
        }
        this.onGesture({
          kind: 'slash',
          nx: (state.start.nx + curr.nx) * 0.5,
          ny: (state.start.ny + curr.ny) * 0.5,
          x0: state.start.nx,
          y0: state.start.ny,
          x1: curr.nx,
          y1: curr.ny,
          pointerId: state.pointerId,
        });
      }
    }
  }
}
