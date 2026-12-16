import type { ChartNote, ToneDirection, Vec2 } from './types';

export interface SampledHoldBend {
  index: number;
  progress: number;
  tone: ToneDirection;
  timeMs: number;
  x: number;
  y: number;
  angle: number;
}

const HOLD_MIN_X = 0.1;
const HOLD_MAX_X = 0.9;
const HOLD_MIN_Y = 0.16;
const HOLD_MAX_Y = 0.82;
const ARC_STEPS = 32;
const EPS = 1e-6;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function evalQuadratic(p0: Vec2, p1: Vec2, p2: Vec2, u: number): Vec2 {
  const inv = 1 - u;
  return {
    x: inv * inv * p0.x + 2 * inv * u * p1.x + u * u * p2.x,
    y: inv * inv * p0.y + 2 * inv * u * p1.y + u * u * p2.y,
  };
}

function evalQuadraticDeriv(p0: Vec2, p1: Vec2, p2: Vec2, u: number): Vec2 {
  const inv = 1 - u;
  return {
    x: 2 * inv * (p1.x - p0.x) + 2 * u * (p2.x - p1.x),
    y: 2 * inv * (p1.y - p0.y) + 2 * u * (p2.y - p1.y),
  };
}

function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const inv = 1 - u;
  const inv2 = inv * inv;
  const u2 = u * u;
  return {
    x: inv2 * inv * p0.x + 3 * inv2 * u * p1.x + 3 * inv * u2 * p2.x + u2 * u * p3.x,
    y: inv2 * inv * p0.y + 3 * inv2 * u * p1.y + 3 * inv * u2 * p2.y + u2 * u * p3.y,
  };
}

function evalCubicDeriv(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const inv = 1 - u;
  return {
    x:
      3 * inv * inv * (p1.x - p0.x) +
      6 * inv * u * (p2.x - p1.x) +
      3 * u * u * (p3.x - p2.x),
    y:
      3 * inv * inv * (p1.y - p0.y) +
      6 * inv * u * (p2.y - p1.y) +
      3 * u * u * (p3.y - p2.y),
  };
}

function evalCatmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const u2 = u * u;
  const u3 = u2 * u;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * u +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * u +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
  };
}

function evalCatmullRomDeriv(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, u: number): Vec2 {
  const u2 = u * u;
  return {
    x:
      0.5 *
      (-p0.x +
        p2.x +
        2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u +
        3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u2),
    y:
      0.5 *
      (-p0.y +
        p2.y +
        2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u +
        3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u2),
  };
}

function evalRawCurve(points: readonly Vec2[], u: number): { pos: Vec2; deriv: Vec2 } {
  const count = points.length;
  if (count === 0) {
    return { pos: { x: 0, y: 0 }, deriv: { x: 1, y: 0 } };
  }
  if (count === 1) {
    const p0 = points[0]!;
    return { pos: { x: p0.x, y: p0.y }, deriv: { x: 1, y: 0 } };
  }
  if (count === 2) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    return {
      pos: { x: lerp(p0.x, p1.x, u), y: lerp(p0.y, p1.y, u) },
      deriv: { x: p1.x - p0.x, y: p1.y - p0.y },
    };
  }
  if (count === 3) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const p2 = points[2]!;
    return {
      pos: evalQuadratic(p0, p1, p2, u),
      deriv: evalQuadraticDeriv(p0, p1, p2, u),
    };
  }
  if (count === 4) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const p2 = points[2]!;
    const p3 = points[3]!;
    return {
      pos: evalCubic(p0, p1, p2, p3, u),
      deriv: evalCubicDeriv(p0, p1, p2, p3, u),
    };
  }

  const segCount = count - 1;
  const scaled = clamp(u, 0, 1) * segCount;
  const segIndex = Math.min(segCount - 1, Math.floor(scaled));
  const localU = scaled - segIndex;

  const p0 = points[Math.max(0, segIndex - 1)]!;
  const p1 = points[segIndex]!;
  const p2 = points[segIndex + 1]!;
  const p3 = points[Math.min(count - 1, segIndex + 2)]!;

  return {
    pos: evalCatmullRom(p0, p1, p2, p3, localU),
    deriv: evalCatmullRomDeriv(p0, p1, p2, p3, localU),
  };
}

function resolveAngle(points: readonly Vec2[], u: number, deriv: Vec2): number {
  if (deriv.x * deriv.x + deriv.y * deriv.y > EPS * EPS) {
    return Math.atan2(deriv.y, deriv.x);
  }
  const step = 1e-3;
  const a = evalRawCurve(points, clamp(u - step, 0, 1)).pos;
  const b = evalRawCurve(points, clamp(u + step, 0, 1)).pos;
  if ((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y) > EPS * EPS) {
    return Math.atan2(b.y - a.y, b.x - a.x);
  }
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if ((last.x - first.x) * (last.x - first.x) + (last.y - first.y) * (last.y - first.y) > EPS * EPS) {
    return Math.atan2(last.y - first.y, last.x - first.x);
  }
  return 0;
}

/**
 * Returns the control/waypoint list for a hold note starting with its head position.
 * If `note.path` is missing or empty, synthesizes a gentle calligraphy tail based on orientation.
 */
export function getHoldPoints(note: ChartNote): Vec2[] {
  const head: Vec2 = { x: note.x, y: note.y };
  if (note.path && note.path.length > 0) {
    return [head, ...note.path.map((pt) => ({ x: pt.x, y: pt.y }))];
  }

  if (note.orientation === 'vertical') {
    const downY = clamp(head.y + 0.18, HOLD_MIN_Y, HOLD_MAX_Y);
    const targetY = downY - head.y >= 0.06 ? downY : clamp(head.y - 0.18, HOLD_MIN_Y, HOLD_MAX_Y);
    const sway = head.x > 0.5 ? -0.028 : 0.028;
    const mid: Vec2 = {
      x: clamp(head.x + sway, HOLD_MIN_X, HOLD_MAX_X),
      y: clamp(lerp(head.y, targetY, 0.52), HOLD_MIN_Y, HOLD_MAX_Y),
    };
    const end: Vec2 = {
      x: clamp(head.x + sway * 0.45, HOLD_MIN_X, HOLD_MAX_X),
      y: targetY,
    };
    return [head, mid, end];
  }

  const rightX = clamp(head.x + 0.2, HOLD_MIN_X, HOLD_MAX_X);
  const targetX = rightX - head.x >= 0.06 ? rightX : clamp(head.x - 0.2, HOLD_MIN_X, HOLD_MAX_X);
  const sway = head.y > 0.5 ? -0.028 : 0.028;
  const mid: Vec2 = {
    x: clamp(lerp(head.x, targetX, 0.52), HOLD_MIN_X, HOLD_MAX_X),
    y: clamp(head.y + sway, HOLD_MIN_Y, HOLD_MAX_Y),
  };
  const end: Vec2 = {
    x: targetX,
    y: clamp(head.y + sway * 0.45, HOLD_MIN_Y, HOLD_MAX_Y),
  };
  return [head, mid, end];
}

function buildCumulativeArcLengths(points: readonly Vec2[]): Float64Array {
  const cumulative = new Float64Array(ARC_STEPS + 1);
  let prev = evalRawCurve(points, 0).pos;
  for (let i = 1; i <= ARC_STEPS; i += 1) {
    const u = i / ARC_STEPS;
    const curr = evalRawCurve(points, u).pos;
    cumulative[i] = cumulative[i - 1]! + Math.hypot(curr.x - prev.x, curr.y - prev.y);
    prev = curr;
  }
  return cumulative;
}

function samplePointsAtProgress(
  points: readonly Vec2[],
  cumulative: Float64Array | null,
  t: number,
): { x: number; y: number; angle: number } {
  const clampedT = clamp(t, 0, 1);
  if (!cumulative || points.length <= 2) {
    const { pos, deriv } = evalRawCurve(points, clampedT);
    return { x: pos.x, y: pos.y, angle: resolveAngle(points, clampedT, deriv) };
  }

  const totalLength = cumulative[ARC_STEPS]!;
  let mappedU = clampedT;
  if (totalLength > EPS) {
    const targetDist = clampedT * totalLength;
    let low = 0;
    let high = ARC_STEPS;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (cumulative[mid]! < targetDist) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    const idx = Math.max(1, low);
    const d0 = cumulative[idx - 1]!;
    const d1 = cumulative[idx]!;
    const frac = d1 - d0 > EPS ? (targetDist - d0) / (d1 - d0) : 0;
    mappedU = (idx - 1 + frac) / ARC_STEPS;
  }

  const { pos, deriv } = evalRawCurve(points, mappedU);
  return { x: pos.x, y: pos.y, angle: resolveAngle(points, mappedU, deriv) };
}

/**
 * Samples a hold note path at normalized progress `t` in [0, 1],
 * using arc-length reparameterization over linear (2 pts), quadratic Bezier (3 pts),
 * cubic Bezier (4 pts), or Catmull-Rom spline (5+ pts), returning position and tangent angle (rad).
 */
export function sampleHoldPath(
  note: ChartNote,
  t: number,
): { x: number; y: number; angle: number } {
  const points = getHoldPoints(note);
  const cumulative = points.length > 2 ? buildCumulativeArcLengths(points) : null;
  return samplePointsAtProgress(points, cumulative, t);
}

/**
 * Samples all `note.bends` along a hold note's arc-length-reparameterized path,
 * reusing a single cumulative arc-length table for efficient engine/render queries.
 */
export function sampleHoldBends(note: ChartNote, defaultDurationMs = 500): SampledHoldBend[] {
  if (!note.bends || note.bends.length === 0) {
    return [];
  }
  const points = getHoldPoints(note);
  const cumulative = points.length > 2 ? buildCumulativeArcLengths(points) : null;
  const durationMs = Math.max(120, note.durationMs ?? defaultDurationMs);
  return note.bends.map((bend, index) => {
    const progress = clamp(bend.progress, 0.01, 0.99);
    const sample = samplePointsAtProgress(points, cumulative, progress);
    return {
      index,
      progress,
      tone: bend.tone,
      timeMs: note.timeMs + progress * durationMs,
      x: sample.x,
      y: sample.y,
      angle: sample.angle,
    };
  });
}
