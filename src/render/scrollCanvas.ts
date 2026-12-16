import type { LayoutOrientation, ThemeId } from '../chart';
import type { Judgement } from '../engine';
import { FONT_SANS_CN, FONT_SERIF_CN, THEMES } from './themes';

export interface ScrollGlyphEntry {
  text: string;
  judgement: Judgement;
  deltaMs: number;
  timing: 'EARLY' | 'LATE' | 'EXACT';
  theme: ThemeId;
  lineId?: string;
  orientation?: LayoutOrientation;
  isTone?: boolean;
  isAccent?: boolean;
  isInner?: boolean;
  isFeihua?: boolean;
}

export interface ScrollRenderOptions {
  title: string;
  subtitle?: string;
  artist?: string;
  grade: string;
  gradeCaption: string;
  accuracy: number;
  score: number;
  maxCombo: number;
  sealText: string;
  initialTheme: ThemeId;
  early: number;
  late: number;
  exact: number;
  miss: number;
  isFullCombo?: boolean;
  isAllPerfect?: boolean;
  feihuaChar?: string | null;
  modifiers?: string[];
}

export interface BrushCritique {
  title: string;
  detail: string;
}

interface GlyphCell {
  text: string;
  isLatin: boolean;
  entry: ScrollGlyphEntry;
}

interface SideNote {
  text: string;
  rowAnchor: number;
  entry: ScrollGlyphEntry;
}

interface ScrollColumn {
  theme: ThemeId;
  cells: GlyphCell[];
  sideNotes: SideNote[];
  x: number;
}

interface ThemeSpan {
  theme: ThemeId;
  x0: number;
  x1: number;
}

const SCROLL_HEIGHT = 540;
const MIN_WIDTH = 960;
const MAX_WIDTH = 4200;
const ROLLER_W = 28;
const BROCADE_W = 24;
const SIDE_MARGIN = ROLLER_W + BROCADE_W;
const TOP_BORDER = 28;
const BOTTOM_BORDER = 28;
const INNER_TOP = TOP_BORDER;
const INNER_BOTTOM = SCROLL_HEIGHT - BOTTOM_BORDER;
const INNER_H = INNER_BOTTOM - INNER_TOP;
const HEADER_W = 192;
const COLOPHON_W = 286;
const BODY_PAD_X = 36;
const RULE_TOP = INNER_TOP + 34;
const RULE_BOTTOM = INNER_BOTTOM - 34;
const DEFAULT_SEAL_TEXT = '初墨之印';
const MONO_FONT = 'ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace';

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fontSpec(weight: number, sizePx: number, family: string, italic = false): string {
  const style = italic ? 'italic ' : '';
  return `${style}${weight} ${Math.max(8, sizePx).toFixed(1)}px ${family}`;
}

function isAsciiToken(text: string): boolean {
  return /^[\x20-\x7e]+$/.test(text);
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function computeBrushCritique(
  opts: Pick<
    ScrollRenderOptions,
    'early' | 'late' | 'exact' | 'miss' | 'accuracy' | 'isAllPerfect' | 'isFullCombo'
  >,
): BrushCritique {
  const acc = clamp(Number.isFinite(opts.accuracy) ? opts.accuracy : 0, 0, 100);
  const early = Math.max(0, opts.early);
  const late = Math.max(0, opts.late);
  const exact = Math.max(0, opts.exact);
  const miss = Math.max(0, opts.miss);
  const totalHits = early + late + exact;
  const total = totalHits + miss;
  const missRatio = total > 0 ? miss / total : 0;
  const earlyRatio = totalHits > 0 ? early / totalHits : 0;
  const lateRatio = totalHits > 0 ? late / totalHits : 0;
  const bias = totalHits > 0 ? (early - late) / totalHits : 0;

  if (opts.isAllPerfect || (total > 0 && acc >= 99.99 && miss === 0)) {
    return {
      title: '神来之笔 · 一气呵成',
      detail: '字字珠玑，毫厘不差，如天成法帖。',
    };
  }
  if (total === 0) {
    return {
      title: '素笺初展 · 待落首墨',
      detail: '纸墨已备，静候下一曲挥毫。',
    };
  }
  if (missRatio >= 0.22 || acc < 62) {
    return {
      title: '残篇断简 · 留白犹存',
      detail: '偶有断墨失笔，然尺素留白，别具苍古余韵。',
    };
  }
  if (totalHits >= 4 && earlyRatio >= 0.42 && bias >= 0.18) {
    return {
      title: '锋芒毕露 · 落笔偏急',
      detail: '气势凌厉，意先于拍；略缓呼吸，则骨肉更匀。',
    };
  }
  if (totalHits >= 4 && lateRatio >= 0.42 && bias <= -0.18) {
    return {
      title: '沉稳厚重 · 意在笔后',
      detail: '蓄势深沉，落毫微迟；稍提笔锋，则神采飞扬。',
    };
  }
  if (opts.isFullCombo && acc >= 92) {
    return {
      title: '一挥而就 · 气脉贯通',
      detail: '通篇连绵不断，笔意相承，收放自如。',
    };
  }
  if (acc >= 93) {
    return {
      title: '气韵生动 · 铁画银钩',
      detail: '起承转合谨严有度，墨色浓淡皆合律吕。',
    };
  }
  if (opts.isFullCombo) {
    return {
      title: '连绵不绝 · 游丝贯珠',
      detail: '虽偶有轻重起伏，而全篇不断，行气浑然。',
    };
  }
  if (acc >= 80) {
    return {
      title: '行云流水 · 从容不迫',
      detail: '快慢得宜，张弛有度，自有一派潇洒风骨。',
    };
  }
  return {
    title: '初试霜毫 · 逸气初萌',
    detail: '笔势尚在磨砺，再挥数卷，必见风云之姿。',
  };
}

function expandEntryToCells(entry: ScrollGlyphEntry): GlyphCell[] {
  const trimmed = entry.text.trim();
  if (!trimmed) {
    return [];
  }
  if (isAsciiToken(trimmed) && trimmed.length <= 5) {
    return [{ text: trimmed, isLatin: true, entry }];
  }
  const chars = Array.from(trimmed);
  return chars.map((ch) => ({
    text: ch,
    isLatin: isAsciiToken(ch),
    entry,
  }));
}

function buildColumns(entries: readonly ScrollGlyphEntry[], maxCharsPerCol: number): ScrollColumn[] {
  const columns: ScrollColumn[] = [];
  let current: ScrollColumn | null = null;
  let currentLineId: string | undefined;

  for (const entry of entries) {
    const trimmed = entry.text.trim();
    if (!trimmed) continue;

    if (entry.isInner) {
      if (!current) {
        current = { theme: entry.theme, cells: [], sideNotes: [], x: 0 };
        columns.push(current);
        currentLineId = entry.lineId;
      }
      const anchor = Math.max(0, current.cells.length - 1);
      for (const ch of Array.from(trimmed)) {
        if (current.sideNotes.length >= maxCharsPerCol + 2) break;
        current.sideNotes.push({
          text: ch,
          rowAnchor: anchor + current.sideNotes.filter((n) => Math.floor(n.rowAnchor) === anchor).length * 0.65,
          entry,
        });
      }
      continue;
    }

    const cells = expandEntryToCells(entry);
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const lineChanged =
        i === 0 &&
        current !== null &&
        entry.lineId !== undefined &&
        currentLineId !== undefined &&
        entry.lineId !== currentLineId;
      const themeChanged = current !== null && current.theme !== entry.theme;
      const isFull = current !== null && current.cells.length >= maxCharsPerCol;

      if (!current || (lineChanged && current.cells.length > 0) || (themeChanged && current.cells.length > 0) || isFull) {
        current = { theme: entry.theme, cells: [], sideNotes: [], x: 0 };
        columns.push(current);
      }
      current.cells.push(cell);
      currentLineId = entry.lineId;
    }
  }

  return columns.filter((col) => col.cells.length > 0 || col.sideNotes.length > 0);
}

function layoutColumns(entries: readonly ScrollGlyphEntry[]): {
  columns: ScrollColumn[];
  maxCharsPerCol: number;
  colStep: number;
  totalWidth: number;
} {
  const fixedChrome = SIDE_MARGIN * 2 + HEADER_W + COLOPHON_W;
  const maxBodyW = MAX_WIDTH - fixedChrome - BODY_PAD_X * 2;
  let maxCharsPerCol = 8;
  let columns = buildColumns(entries, maxCharsPerCol);

  while (columns.length * 36 > maxBodyW && maxCharsPerCol < 12) {
    maxCharsPerCol += 2;
    columns = buildColumns(entries, maxCharsPerCol);
  }

  const maxAllowedCols = Math.max(1, Math.floor(maxBodyW / 32));
  if (columns.length > maxAllowedCols) {
    const keepHead = Math.ceil((maxAllowedCols - 1) * 0.6);
    const keepTail = Math.max(1, maxAllowedCols - 1 - keepHead);
    const midTheme = columns[keepHead]?.theme ?? 'ink';
    const ellipsisEntry: ScrollGlyphEntry = {
      text: '︙',
      judgement: 'PERFECT',
      deltaMs: 0,
      timing: 'EXACT',
      theme: midTheme,
    };
    const ellipsisCol: ScrollColumn = {
      theme: midTheme,
      cells: [{ text: '︙', isLatin: false, entry: ellipsisEntry }],
      sideNotes: [],
      x: 0,
    };
    columns = [...columns.slice(0, keepHead), ellipsisCol, ...columns.slice(columns.length - keepTail)];
  }

  let colStep = 64;
  if (columns.length > 60) {
    colStep = 38;
  } else if (columns.length > 42) {
    colStep = 46;
  } else if (columns.length > 26) {
    colStep = 54;
  }
  if (columns.length > 0) {
    colStep = Math.min(colStep, maxBodyW / columns.length);
  }
  colStep = Math.max(32, colStep);

  const neededBodyW = Math.max(360, columns.length * colStep + BODY_PAD_X * 2);
  const totalWidth = Math.round(clamp(fixedChrome + neededBodyW, MIN_WIDTH, MAX_WIDTH));

  const bodyLeft = SIDE_MARGIN + COLOPHON_W + BODY_PAD_X;
  const bodyRight = totalWidth - SIDE_MARGIN - HEADER_W - BODY_PAD_X;
  const bodyCenter = (bodyLeft + bodyRight) * 0.5;
  const spanW = (columns.length - 1) * colStep;
  const rightmostX = bodyCenter + spanW * 0.5;

  for (let i = 0; i < columns.length; i++) {
    columns[i].x = rightmostX - i * colStep;
  }

  return { columns, maxCharsPerCol, colStep, totalWidth };
}

function computeThemeSpans(
  columns: readonly ScrollColumn[],
  initialTheme: ThemeId,
  innerLeft: number,
  innerRight: number,
): ThemeSpan[] {
  if (columns.length === 0) {
    return [{ theme: initialTheme, x0: innerLeft, x1: innerRight }];
  }

  // Columns are ordered right-to-left (index 0 is rightmost). Traverse left-to-right.
  const ltr = [...columns].reverse();
  const raw: ThemeSpan[] = [];
  for (let i = 0; i < ltr.length; i++) {
    const x0 = i === 0 ? innerLeft : (ltr[i - 1].x + ltr[i].x) * 0.5;
    const x1 = i === ltr.length - 1 ? innerRight : (ltr[i].x + ltr[i + 1].x) * 0.5;
    raw.push({ theme: ltr[i].theme, x0, x1 });
  }

  const merged: ThemeSpan[] = [];
  for (const span of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.theme === span.theme) {
      prev.x1 = span.x1;
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

function seamOffset(y: number, seamSeed: number): number {
  const t = (y - INNER_TOP) / INNER_H;
  const p1 = (seamSeed & 0xff) * 0.04;
  const p2 = ((seamSeed >>> 8) & 0xff) * 0.07;
  const p3 = ((seamSeed >>> 16) & 0xff) * 0.11;
  return (
    Math.sin(t * Math.PI * 5 + p1) * 9.5 +
    Math.sin(t * Math.PI * 13 + p2) * 5.2 +
    Math.cos(t * Math.PI * 29 + p3) * 2.8
  );
}

function traceSpanClipPath(
  ctx: CanvasRenderingContext2D,
  span: ThemeSpan,
  innerLeft: number,
  innerRight: number,
  baseSeed: number,
): void {
  const steps = 64;
  const leftIsSeam = span.x0 > innerLeft + 1;
  const rightIsSeam = span.x1 < innerRight - 1;
  const leftSeed = (baseSeed ^ Math.round(span.x0 * 17)) >>> 0;
  const rightSeed = (baseSeed ^ Math.round(span.x1 * 17)) >>> 0;

  ctx.beginPath();
  if (leftIsSeam) {
    for (let i = 0; i <= steps; i++) {
      const y = INNER_TOP + (i / steps) * INNER_H;
      const x = span.x0 + seamOffset(y, leftSeed);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    ctx.moveTo(span.x0, INNER_TOP);
    ctx.lineTo(span.x0, INNER_BOTTOM);
  }

  if (rightIsSeam) {
    for (let i = steps; i >= 0; i--) {
      const y = INNER_TOP + (i / steps) * INNER_H;
      const x = span.x1 + seamOffset(y, rightSeed);
      ctx.lineTo(x, y);
    }
  } else {
    ctx.lineTo(span.x1, INNER_BOTTOM);
    ctx.lineTo(span.x1, INNER_TOP);
  }
  ctx.closePath();
}

function drawInkBackdrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rng: () => number,
): void {
  const palette = THEMES.ink;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(0.55, palette.bgMid);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Subtle horizontal scroll-aging luminance variation
  const sheen = ctx.createLinearGradient(x, y, x + w, y);
  sheen.addColorStop(0, 'rgba(130, 102, 68, 0.08)');
  sheen.addColorStop(0.18, 'rgba(255, 250, 240, 0.05)');
  sheen.addColorStop(0.5, 'rgba(168, 138, 98, 0.02)');
  sheen.addColorStop(0.82, 'rgba(255, 250, 240, 0.06)');
  sheen.addColorStop(1, 'rgba(130, 102, 68, 0.09)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h);

  // Tea-stain mottling clouds
  const cloudCount = Math.min(48, Math.max(12, Math.round(w / 95)));
  for (let i = 0; i < cloudCount; i++) {
    const cx = x + rng() * w;
    const cy = y + rng() * h;
    const r = 60 + rng() * 140;
    const warm = rng() > 0.42;
    const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    cg.addColorStop(0, warm ? 'rgba(178, 148, 108, 0.065)' : 'rgba(255, 252, 246, 0.07)');
    cg.addColorStop(1, 'rgba(178, 148, 108, 0)');
    ctx.fillStyle = cg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Distant 3-layer shan-shui ink wash mountains along lower edge
  const layers = [
    { base: 0.72, amp: 56, freq: 0.0038, top: 'rgba(66, 70, 74, 0.11)', bot: 'rgba(130, 122, 110, 0.0)' },
    { base: 0.81, amp: 42, freq: 0.0062, top: 'rgba(42, 46, 52, 0.15)', bot: 'rgba(92, 86, 78, 0.02)' },
    { base: 0.90, amp: 28, freq: 0.0095, top: 'rgba(28, 30, 34, 0.18)', bot: 'rgba(54, 49, 43, 0.05)' },
  ];
  for (const layer of layers) {
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const baseY = y + h * layer.base;
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    for (let px = 0; px <= w + 16; px += 16) {
      const wave =
        Math.sin(px * layer.freq + p1) * 0.52 +
        Math.sin(px * layer.freq * 2.3 + p2) * 0.28 +
        Math.cos(px * layer.freq * 4.1 + p3) * 0.14;
      const shaped = wave > 0 ? Math.pow(wave, 0.82) : wave * 0.55;
      ctx.lineTo(x + px, baseY - shaped * layer.amp);
    }
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    const mg = ctx.createLinearGradient(x, baseY - layer.amp, x, y + h);
    mg.addColorStop(0, layer.top);
    mg.addColorStop(1, layer.bot);
    ctx.fillStyle = mg;
    ctx.fill();
  }

  // Subtle horizontal bamboo-screen laid lines (帘纹)
  ctx.strokeStyle = 'rgba(136, 112, 82, 0.036)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let py = y; py <= y + h; py += 6) {
    ctx.moveTo(x, py + 0.5);
    ctx.lineTo(x + w, py + 0.5);
  }
  ctx.stroke();

  // Organic curved mulberry paper fibers
  const fiberCount = Math.min(2400, Math.round((w * h) / 620));
  ctx.lineCap = 'round';
  for (let i = 0; i < fiberCount; i++) {
    const fx = x + rng() * w;
    const fy = y + rng() * h;
    const len = 5 + rng() * 18;
    const ang = rng() * Math.PI * 2;
    const bend = (rng() - 0.5) * len * 0.45;
    const ex = fx + Math.cos(ang) * len;
    const ey = fy + Math.sin(ang) * len;
    const cx = (fx + ex) * 0.5 - Math.sin(ang) * bend;
    const cy = (fy + ey) * 0.5 + Math.cos(ang) * bend;
    const light = rng() > 0.56;
    ctx.strokeStyle = light
      ? `rgba(255, 252, 245, ${(0.09 + rng() * 0.15).toFixed(3)})`
      : `rgba(122, 100, 74, ${(0.03 + rng() * 0.06).toFixed(3)})`;
    ctx.lineWidth = 0.5 + rng() * 0.75;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();
  }

  // Faint gold-flecked xuan paper specks (洒金宣)
  const fleckCount = Math.min(260, Math.max(40, Math.round(w / 14)));
  for (let i = 0; i < fleckCount; i++) {
    const fx = x + rng() * w;
    const fy = y + rng() * h;
    const fw = 0.9 + rng() * 2.2;
    const fh = 0.8 + rng() * 1.9;
    ctx.fillStyle = `rgba(196, 152, 62, ${(0.08 + rng() * 0.16).toFixed(3)})`;
    ctx.fillRect(fx, fy, fw, fh);
  }
}

function drawGlitchBackdrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rng: () => number,
): void {
  const palette = THEMES.glitch;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(0.55, palette.bgMid);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Atmospheric neon pools
  const poolCount = Math.max(3, Math.round(w / 320));
  for (let i = 0; i < poolCount; i++) {
    const px = x + ((i + 0.5) / poolCount) * w + (rng() - 0.5) * 90;
    const py = y + h * (0.24 + rng() * 0.5);
    const r = 170 + rng() * 160;
    const isCyan = i % 2 === 0;
    const pg = ctx.createRadialGradient(px, py, 0, px, py, r);
    pg.addColorStop(0, isCyan ? 'rgba(0, 240, 255, 0.10)' : 'rgba(255, 36, 127, 0.11)');
    pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = pg;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }

  // Horizon cyber-grid along bottom quarter
  const horizonY = y + h * 0.74;
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.11)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const gy = horizonY + t * t * (y + h - horizonY);
    ctx.moveTo(x, gy + 0.5);
    ctx.lineTo(x + w, gy + 0.5);
  }
  const gridStep = 44;
  const cx = x + w * 0.5;
  for (let gx = x - w * 0.3; gx <= x + w * 1.3; gx += gridStep) {
    const bx = cx + (gx - cx) * 1.65;
    ctx.moveTo(gx, horizonY);
    ctx.lineTo(bx, y + h);
  }
  ctx.stroke();

  // Faint precision dot matrix in upper field
  ctx.fillStyle = 'rgba(180, 225, 255, 0.08)';
  for (let py = y + 18; py < horizonY; py += 28) {
    for (let px = x + 16; px < x + w; px += 32) {
      ctx.fillRect(px, py, 1.3, 1.3);
    }
  }

  // Subtle horizontal neon scanlines
  ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
  for (let py = y; py < y + h; py += 3) {
    ctx.fillRect(x, py, w, 1);
  }

  // Minimal edge telemetry tags
  const tags = ['//SYNC', '0x4E2D', 'INK::ERR', 'Δ7F', '律::02'];
  ctx.font = fontSpec(500, 9.5, MONO_FONT);
  ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let px = x + 28; px < x + w - 70; px += 220) {
    const tag = tags[Math.floor(rng() * tags.length)];
    ctx.fillText(tag, px + rng() * 40, y + 12);
  }
}

function drawThemeSeam(
  ctx: CanvasRenderingContext2D,
  xSeam: number,
  leftTheme: ThemeId,
  baseSeed: number,
): void {
  const seamSeed = (baseSeed ^ Math.round(xSeam * 17)) >>> 0;
  const rng = createRng(seamSeed ^ 0x9e3779b9);
  const steps = 64;
  const inkDir = leftTheme === 'ink' ? -1 : 1;

  // Soft ink-bleed edge shadow on the ink side
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const y = INNER_TOP + (i / steps) * INNER_H;
    const x = xSeam + seamOffset(y, seamSeed);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = 'rgba(20, 17, 15, 0.55)';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0, 240, 255, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.save();
  ctx.translate(-inkDir * 2.5, 0);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 36, 127, 0.55)';
  ctx.lineWidth = 1.2;
  ctx.save();
  ctx.translate(-inkDir * 5.2, 0);
  ctx.stroke();
  ctx.restore();

  // Scattered ink droplets on the paper side + crisp glitch tear slices on the glitch side
  for (let i = 0; i < 42; i++) {
    const y = INNER_TOP + rng() * INNER_H;
    const sx = xSeam + seamOffset(y, seamSeed);
    const dx = inkDir * (4 + rng() * 24);
    const r = 0.8 + rng() * 2.6;
    ctx.fillStyle = `rgba(24, 21, 18, ${(0.18 + rng() * 0.42).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx + dx, y, r, 0, Math.PI * 2);
    ctx.fill();

    if (i % 2 === 0) {
      const sliceW = 8 + rng() * 26;
      const sliceH = 1.2 + rng() * 2.8;
      const gx = -inkDir > 0 ? sx - 3 : sx - sliceW + 3;
      ctx.fillStyle =
        i % 4 === 0
          ? `rgba(0, 240, 255, ${(0.22 + rng() * 0.36).toFixed(2)})`
          : `rgba(255, 36, 127, ${(0.2 + rng() * 0.34).toFixed(2)})`;
      ctx.fillRect(gx, y, sliceW, sliceH);
    }
  }
  ctx.restore();
}

function drawRulings(
  ctx: CanvasRenderingContext2D,
  columns: readonly ScrollColumn[],
  colStep: number,
  spans: readonly ThemeSpan[],
  innerLeft: number,
  innerRight: number,
  baseSeed: number,
): void {
  // Top and bottom classical border rules (边栏) clipped per theme span
  for (const span of spans) {
    ctx.save();
    traceSpanClipPath(ctx, span, innerLeft, innerRight, baseSeed);
    ctx.clip();
    const isGlitch = span.theme === 'glitch';
    ctx.strokeStyle = isGlitch ? 'rgba(0, 240, 255, 0.32)' : 'rgba(148, 52, 42, 0.32)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(innerLeft + 14, RULE_TOP);
    ctx.lineTo(innerRight - 14, RULE_TOP);
    ctx.moveTo(innerLeft + 14, RULE_BOTTOM);
    ctx.lineTo(innerRight - 14, RULE_BOTTOM);
    ctx.stroke();

    ctx.strokeStyle = isGlitch ? 'rgba(255, 36, 127, 0.22)' : 'rgba(148, 52, 42, 0.18)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(innerLeft + 14, RULE_TOP + 4);
    ctx.lineTo(innerRight - 14, RULE_TOP + 4);
    ctx.moveTo(innerLeft + 14, RULE_BOTTOM - 4);
    ctx.lineTo(innerRight - 14, RULE_BOTTOM - 4);
    ctx.stroke();
    ctx.restore();
  }

  // Vertical column rulings (朱丝栏 / 赛博分栏)
  if (columns.length === 0) return;
  const drawRule = (rx: number, theme: ThemeId, strong = false): void => {
    ctx.save();
    ctx.strokeStyle =
      theme === 'glitch'
        ? strong
          ? 'rgba(0, 240, 255, 0.24)'
          : 'rgba(0, 240, 255, 0.11)'
        : strong
          ? 'rgba(148, 52, 42, 0.24)'
          : 'rgba(132, 62, 50, 0.13)';
    ctx.lineWidth = strong ? 1.1 : 0.8;
    ctx.beginPath();
    ctx.moveTo(rx + 0.5, RULE_TOP + 4);
    ctx.lineTo(rx + 0.5, RULE_BOTTOM - 4);
    ctx.stroke();
    ctx.restore();
  };

  drawRule(columns[0].x + colStep * 0.5, columns[0].theme, true);
  for (let i = 0; i < columns.length - 1; i++) {
    const midX = (columns[i].x + columns[i + 1].x) * 0.5;
    if (columns[i].theme === columns[i + 1].theme) {
      drawRule(midX, columns[i].theme, false);
    }
  }
  const last = columns[columns.length - 1];
  drawRule(last.x - colStep * 0.5, last.theme, true);
}

function buildSealCanvas(
  text: string,
  size: number,
  seed: number,
  style: 'yin' | 'yang',
  vermilion: string,
  paperColor: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rng = createRng(seed);
  const pad = Math.round(size * 0.06);
  const box = size - pad * 2;
  const radius = Math.max(3, size * 0.065);

  if (style === 'yin') {
    ctx.fillStyle = vermilion;
    roundRectPath(ctx, pad, pad, box, box, radius);
    ctx.fill();

    ctx.strokeStyle = paperColor;
    ctx.lineWidth = Math.max(1.8, size * 0.028);
    roundRectPath(ctx, pad + size * 0.055, pad + size * 0.055, box - size * 0.11, box - size * 0.11, radius * 0.6);
    ctx.stroke();
    ctx.fillStyle = paperColor;
  } else {
    ctx.strokeStyle = vermilion;
    ctx.lineWidth = Math.max(2.6, size * 0.048);
    roundRectPath(ctx, pad + 2, pad + 2, box - 4, box - 4, radius);
    ctx.stroke();
    ctx.fillStyle = vermilion;
  }

  const chars = Array.from(text.replace(/\s+/g, '')).slice(0, 4);
  const glyphChars = chars.length > 0 ? chars : Array.from(DEFAULT_SEAL_TEXT);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (glyphChars.length === 1) {
    ctx.font = fontSpec(700, size * 0.52, FONT_SERIF_CN);
    ctx.fillText(glyphChars[0], size * 0.5, size * 0.52);
  } else if (glyphChars.length === 2) {
    ctx.font = fontSpec(700, size * 0.34, FONT_SERIF_CN);
    ctx.fillText(glyphChars[0], size * 0.5, size * 0.34);
    ctx.fillText(glyphChars[1], size * 0.5, size * 0.68);
  } else if (glyphChars.length === 3) {
    // Traditional 3-char layout: right column (top→bottom) [0],[1]; left column tall centered [2]
    ctx.font = fontSpec(700, size * 0.30, FONT_SERIF_CN);
    ctx.fillText(glyphChars[0], size * 0.66, size * 0.34);
    ctx.fillText(glyphChars[1], size * 0.66, size * 0.68);
    ctx.save();
    ctx.translate(size * 0.34, size * 0.51);
    ctx.scale(0.92, 1.48);
    ctx.font = fontSpec(700, size * 0.29, FONT_SERIF_CN);
    ctx.fillText(glyphChars[2], 0, 0);
    ctx.restore();
  } else {
    // Traditional 2×2 Chinese seal order: top-right, bottom-right, top-left, bottom-left
    ctx.font = fontSpec(700, size * 0.30, FONT_SERIF_CN);
    ctx.fillText(glyphChars[0], size * 0.66, size * 0.34);
    ctx.fillText(glyphChars[1], size * 0.66, size * 0.68);
    ctx.fillText(glyphChars[2], size * 0.34, size * 0.34);
    ctx.fillText(glyphChars[3], size * 0.34, size * 0.68);
  }

  // Hand-carved weathered stone speckles + tiny edge chips
  ctx.globalCompositeOperation = 'destination-out';
  const speckCount = Math.round(size * 1.45);
  for (let i = 0; i < speckCount; i++) {
    const sx = pad + rng() * box;
    const sy = pad + rng() * box;
    const sw = 0.6 + rng() * 2.0;
    const sh = sw * (0.65 + rng() * 0.9);
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.18 + rng() * 0.46).toFixed(2)})`;
    ctx.fillRect(sx, sy, sw, sh);
  }
  for (let i = 0; i < 12; i++) {
    const edge = i % 4;
    const t = rng();
    const cx = edge === 0 ? pad + t * box : edge === 1 ? pad + box : edge === 2 ? pad + t * box : pad;
    const cy = edge === 0 ? pad : edge === 1 ? pad + t * box : edge === 2 ? pad + box : pad + t * box;
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.35 + rng() * 0.45).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.0 + rng() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  return canvas;
}

function drawOpeningSeal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  chars: readonly [string, string],
  isGlitch: boolean,
  seed: number,
): void {
  const w = 24;
  const h = 44;
  const off = document.createElement('canvas');
  off.width = w;
  off.height = h;
  const octx = off.getContext('2d');
  if (!octx) return;

  const rng = createRng(seed);
  const red = isGlitch ? '#e83050' : '#c52b23';
  octx.fillStyle = red;
  roundRectPath(octx, 1, 1, w - 2, h - 2, 7);
  octx.fill();

  octx.strokeStyle = isGlitch ? 'rgba(255, 240, 245, 0.78)' : 'rgba(246, 240, 228, 0.85)';
  octx.lineWidth = 1.1;
  roundRectPath(octx, 3.5, 3.5, w - 7, h - 7, 5);
  octx.stroke();

  octx.fillStyle = isGlitch ? '#fff4f7' : '#f6f0e4';
  octx.textAlign = 'center';
  octx.textBaseline = 'middle';
  octx.font = fontSpec(700, 12.5, FONT_SERIF_CN);
  octx.fillText(chars[0], w * 0.5, h * 0.33);
  octx.fillText(chars[1], w * 0.5, h * 0.69);

  octx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    octx.fillStyle = `rgba(0,0,0,${(0.16 + rng() * 0.4).toFixed(2)})`;
    octx.fillRect(2 + rng() * (w - 4), 2 + rng() * (h - 4), 1.2, 1.2);
  }
  octx.globalCompositeOperation = 'source-over';

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((rng() - 0.5) * 0.06);
  ctx.drawImage(off, -w * 0.5, -h * 0.5);
  ctx.restore();
}

function drawVerticalText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  stepY: number,
  maxChars: number,
): number {
  const chars = Array.from(text).slice(0, maxChars);
  let y = startY;
  for (const ch of chars) {
    if (isAsciiToken(ch) && ch !== ' ' && /[A-Za-z0-9]/.test(ch)) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI * 0.5);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
      y += stepY * 0.72;
    } else {
      ctx.fillText(ch, x, y);
      y += stepY;
    }
  }
  return y;
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  innerRight: number,
  options: ScrollRenderOptions,
  theme: ThemeId,
  baseSeed: number,
): void {
  const isGlitch = theme === 'glitch';
  const palette = THEMES[theme];
  const titleChars = Array.from((options.title || '无题').trim());
  const openingPair: readonly [string, string] = (baseSeed & 1) === 0 ? ['字', '里'] : ['行', '间'];

  const titleX = innerRight - 72;
  drawOpeningSeal(ctx, titleX + 34, RULE_TOP + 34, openingPair, isGlitch, baseSeed ^ 0x1357);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const splitTwoCols = titleChars.length > 9;
  const col1 = splitTwoCols ? titleChars.slice(0, Math.ceil(titleChars.length / 2)) : titleChars;
  const col2 = splitTwoCols ? titleChars.slice(Math.ceil(titleChars.length / 2)) : [];
  const maxLen = Math.max(col1.length, col2.length, 1);
  const availH = RULE_BOTTOM - RULE_TOP - 86;
  const titleSize = clamp(Math.floor(availH / (maxLen * 1.18)), 22, 42);
  const titleStep = titleSize * 1.16;

  ctx.font = fontSpec(700, titleSize, isGlitch ? FONT_SANS_CN : FONT_SERIF_CN);
  ctx.fillStyle = isGlitch ? palette.ink : '#181512';
  if (isGlitch) {
    ctx.shadowColor = palette.secondaryGlow;
    ctx.shadowBlur = 10;
  }
  drawVerticalText(ctx, col1.join(''), titleX, RULE_TOP + 54, titleStep, col1.length);
  if (col2.length > 0) {
    drawVerticalText(ctx, col2.join(''), titleX - titleSize * 1.1, RULE_TOP + 76, titleStep, col2.length);
  }
  ctx.shadowBlur = 0;

  // Subtitle & artist column
  const metaParts: string[] = [];
  if (options.subtitle && options.subtitle.trim()) {
    metaParts.push(options.subtitle.trim());
  }
  if (options.artist && options.artist.trim()) {
    metaParts.push(options.artist.trim());
  }
  if (metaParts.length > 0) {
    const metaX = splitTwoCols ? titleX - titleSize * 2.15 : titleX - 50;
    ctx.font = fontSpec(500, 14, FONT_SERIF_CN);
    ctx.fillStyle = palette.inkMuted;
    let cursorY = RULE_TOP + 62;
    for (const part of metaParts) {
      cursorY = drawVerticalText(ctx, part, metaX, cursorY, 17.5, 16) + 12;
      if (cursorY > RULE_BOTTOM - 40) break;
    }
  }

  // Optional 飞花令 featured character badge
  if (options.feihuaChar && options.feihuaChar.trim()) {
    const ch = Array.from(options.feihuaChar.trim())[0];
    const bx = innerRight - 148;
    const by = RULE_BOTTOM - 52;
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 1.4;
    ctx.fillStyle = isGlitch ? 'rgba(255, 225, 77, 0.12)' : 'rgba(184, 124, 24, 0.11)';
    roundRectPath(ctx, bx - 16, by - 28, 32, 56, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.gold;
    ctx.font = fontSpec(600, 9.5, FONT_SERIF_CN);
    ctx.fillText('飞花', bx, by - 14);
    ctx.font = fontSpec(700, 20, FONT_SERIF_CN);
    ctx.fillText(ch, bx, by + 10);
  }

  ctx.restore();
}

function drawGlyphCell(
  ctx: CanvasRenderingContext2D,
  cell: GlyphCell,
  x: number,
  y: number,
  baseSize: number,
  rng: () => number,
): void {
  const { entry } = cell;
  const isGlitch = entry.theme === 'glitch';
  const palette = THEMES[entry.theme];
  const size = entry.isAccent ? baseSize * 1.18 : baseSize;
  const weight = entry.isAccent
    ? isGlitch
      ? 900
      : 700
    : isGlitch
      ? 800
      : 600;
  const family = isGlitch ? FONT_SANS_CN : FONT_SERIF_CN;

  ctx.save();
  ctx.translate(x, y);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (entry.judgement === 'MISS') {
    const jitterAngle = (rng() - 0.5) * 0.14;
    ctx.rotate(jitterAngle);
    ctx.font = fontSpec(weight, cell.isLatin && cell.text.length > 1 ? size * 0.42 : size * 0.94, family);

    if (isGlitch) {
      ctx.fillStyle = 'rgba(255, 36, 127, 0.24)';
      ctx.fillText('░', 0, 0);
      ctx.fillStyle = 'rgba(255, 120, 175, 0.22)';
      ctx.fillText(cell.text, 2, -1);
      ctx.strokeStyle = 'rgba(255, 36, 127, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-size * 0.36, -size * 0.34);
      ctx.lineTo(size * 0.36, size * 0.34);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 36, 127, 0.55)' : 'rgba(0, 240, 255, 0.45)';
        ctx.fillRect((rng() - 0.5) * size * 0.9, (rng() - 0.5) * size * 0.8, 3 + rng() * 5, 1.5);
      }
    } else {
      ctx.save();
      ctx.setLineDash([2.5, 2.5]);
      ctx.strokeStyle = 'rgba(88, 79, 67, 0.34)';
      ctx.lineWidth = 1.0;
      ctx.strokeText(cell.text, 0, 0);
      ctx.restore();

      ctx.fillStyle = 'rgba(88, 79, 67, 0.11)';
      ctx.fillText(cell.text, 0, 0);

      // Delicate vermilion diagonal strikethrough
      ctx.strokeStyle = 'rgba(200, 45, 38, 0.76)';
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-size * 0.34, -size * 0.36);
      ctx.quadraticCurveTo(rng() * 3 - 1.5, 0, size * 0.34, size * 0.36);
      ctx.stroke();

      // Tiny ink splatter droplets
      for (let i = 0; i < 5; i++) {
        const ang = rng() * Math.PI * 2;
        const dist = size * (0.28 + rng() * 0.34);
        const r = 0.7 + rng() * 1.7;
        ctx.fillStyle = `rgba(34, 29, 25, ${(0.22 + rng() * 0.34).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  let alpha = 0.97;
  let angle = (rng() - 0.5) * 0.028;
  let offsetY = (rng() - 0.5) * 1.4;
  let scale = 0.97 + rng() * 0.075;

  if (entry.judgement === 'GREAT') {
    alpha = 0.84;
    const dir = entry.timing === 'EARLY' ? -1 : entry.timing === 'LATE' ? 1 : rng() > 0.5 ? 1 : -1;
    angle = dir * (0.048 + rng() * 0.026);
    offsetY = (rng() - 0.5) * 2.5;
    scale = 0.95 + rng() * 0.06;
  } else if (entry.judgement === 'GOOD') {
    alpha = 0.62;
    const dir = entry.timing === 'EARLY' ? -1 : entry.timing === 'LATE' ? 1 : rng() > 0.5 ? 1 : -1;
    angle = dir * (0.06 + rng() * 0.036);
    offsetY =
      entry.timing === 'EARLY'
        ? -(2.5 + rng() * 2.8)
        : entry.timing === 'LATE'
          ? 2.5 + rng() * 2.8
          : (rng() * 2 - 1) * 5;
    scale = 0.92 + rng() * 0.06;
  }

  ctx.translate(0, offsetY);
  ctx.rotate(angle);
  ctx.scale(scale, scale);

  // Subtle gilded aura for 飞花 bonus glyph
  if (entry.isFeihua) {
    const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 0.76);
    aura.addColorStop(0, isGlitch ? 'rgba(255, 225, 77, 0.32)' : 'rgba(218, 165, 38, 0.28)');
    aura.addColorStop(1, 'rgba(218, 165, 38, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.76, 0, Math.PI * 2);
    ctx.fill();
  } else if (entry.judgement === 'GOOD') {
    // Ink halo bleed / glitch haze
    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, size * 0.62);
    halo.addColorStop(0, isGlitch ? 'rgba(255, 36, 127, 0.20)' : 'rgba(32, 28, 24, 0.14)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }

  const drawSize = cell.isLatin && cell.text.length > 1 ? Math.max(12, size * 0.42) : size;
  ctx.font = fontSpec(weight, drawSize, family);
  ctx.globalAlpha = alpha;

  if (isGlitch) {
    if (entry.judgement === 'PERFECT' || entry.isAccent) {
      ctx.fillStyle = 'rgba(0, 240, 255, 0.55)';
      ctx.fillText(cell.text, -1.5, 0);
      ctx.fillStyle = 'rgba(255, 36, 127, 0.48)';
      ctx.fillText(cell.text, 1.5, 0.5);
    }
    if (entry.isFeihua) {
      ctx.fillStyle = palette.gold;
      ctx.shadowColor = palette.goldGlow;
      ctx.shadowBlur = 12;
    } else {
      ctx.fillStyle = entry.judgement === 'GREAT' ? '#dcf9ff' : palette.ink;
      ctx.shadowColor = entry.isAccent ? palette.accentGlow : palette.secondaryGlow;
      ctx.shadowBlur = entry.judgement === 'PERFECT' ? 10 : 5;
    }
    ctx.fillText(cell.text, 0, 0);
    ctx.shadowBlur = 0;
  } else {
    if (entry.isFeihua) {
      const gg = ctx.createLinearGradient(-size * 0.35, -size * 0.45, size * 0.35, size * 0.45);
      gg.addColorStop(0, '#825206');
      gg.addColorStop(0.45, '#d49a22');
      gg.addColorStop(0.75, '#f0c451');
      gg.addColorStop(1, '#8c5a0a');
      ctx.fillStyle = gg;
    } else {
      ctx.fillStyle = entry.judgement === 'PERFECT' ? '#161311' : '#26211c';
    }
    ctx.fillText(cell.text, 0, 0);

    // Extra wet-ink brush richness for PERFECT or accent
    if (entry.judgement === 'PERFECT' || entry.isAccent) {
      ctx.strokeStyle = entry.isFeihua ? 'rgba(130, 82, 6, 0.45)' : 'rgba(20, 17, 15, 0.48)';
      ctx.lineWidth = entry.isAccent ? 0.95 : 0.45;
      ctx.strokeText(cell.text, 0, 0);
    }

    // Subtle dry-brush grain gaps for GREAT
    if (entry.judgement === 'GREAT') {
      ctx.strokeStyle = 'rgba(237, 227, 207, 0.48)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      const gy = (rng() - 0.5) * size * 0.5;
      ctx.moveTo(-size * 0.38, gy);
      ctx.lineTo(size * 0.38, gy + (rng() - 0.5) * 4);
      ctx.stroke();
    }
  }

  // 朱砂旁印: tiny vermilion circle/dot seal beside hit tone glyphs
  if (entry.isTone) {
    ctx.globalAlpha = entry.judgement === 'PERFECT' ? 0.92 : 0.72;
    const tx = size * 0.46;
    const ty = size * 0.2;
    const tr = clamp(size * 0.095, 2.6, 4.4);
    const sealColor = palette.accent;
    ctx.beginPath();
    ctx.arc(tx, ty, tr, 0, Math.PI * 2);
    if (entry.judgement === 'PERFECT') {
      ctx.fillStyle = sealColor;
      ctx.fill();
    } else {
      ctx.strokeStyle = sealColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawBodyColumns(
  ctx: CanvasRenderingContext2D,
  columns: readonly ScrollColumn[],
  maxCharsPerCol: number,
  colStep: number,
  totalWidth: number,
  initialTheme: ThemeId,
  baseSeed: number,
): void {
  if (columns.length === 0) {
    const cx = (SIDE_MARGIN + COLOPHON_W + totalWidth - SIDE_MARGIN - HEADER_W) * 0.5;
    const cy = INNER_TOP + INNER_H * 0.5;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fontSpec(500, 20, FONT_SERIF_CN);
    ctx.fillStyle =
      initialTheme === 'glitch' ? 'rgba(206, 220, 255, 0.42)' : 'rgba(88, 79, 67, 0.44)';
    ctx.fillText('「 卷展墨未落 」', cx, cy);
    ctx.restore();
    return;
  }

  const usableH = RULE_BOTTOM - RULE_TOP - 56;
  const rowStep = clamp(usableH / Math.max(maxCharsPerCol, 1), 28, 52);
  const startY = RULE_TOP + 28 + rowStep * 0.5;
  const baseSize = clamp(Math.min(colStep * 0.62, rowStep * 0.74), 19, 42);

  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    for (let r = 0; r < col.cells.length; r++) {
      const cell = col.cells[r];
      const cellSeed = baseSeed ^ hashString(`${c}:${r}:${cell.text}`);
      const rng = createRng(cellSeed);
      drawGlyphCell(ctx, cell, col.x, startY + r * rowStep, baseSize, rng);
    }

    // Delicate italicized 「里句」 annotations tucked beside the right edge of the column
    if (col.sideNotes.length > 0) {
      const isGlitch = col.theme === 'glitch';
      const noteSize = clamp(baseSize * 0.46, 10, 15);
      const noteX = col.x + Math.min(colStep * 0.36, baseSize * 0.62);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = fontSpec(500, noteSize, FONT_SERIF_CN, true);
      for (const note of col.sideNotes) {
        const ny = clamp(startY + note.rowAnchor * rowStep + 4, RULE_TOP + 18, RULE_BOTTOM - 18);
        ctx.globalAlpha = note.entry.judgement === 'MISS' ? 0.25 : 0.76;
        ctx.fillStyle = isGlitch ? 'rgba(0, 240, 255, 0.85)' : 'rgba(118, 54, 42, 0.86)';
        ctx.fillText(note.text, noteX, ny);
      }
      ctx.restore();
    }
  }
}

function formatColophonDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day}`;
}

function drawColophon(
  ctx: CanvasRenderingContext2D,
  innerLeft: number,
  options: ScrollRenderOptions,
  critique: BrushCritique,
  theme: ThemeId,
  baseSeed: number,
): void {
  const isGlitch = theme === 'glitch';
  const palette = THEMES[theme];
  const left = innerLeft + 24;
  const right = innerLeft + COLOPHON_W - 18;
  const width = right - left;
  const rng = createRng(baseSeed ^ 0x2468ace);

  ctx.save();

  // Top-right of colophon: critique vertical subtitle & detail
  const critiqueX = right - 18;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontSpec(700, 16, FONT_SERIF_CN);
  ctx.fillStyle = isGlitch ? palette.secondary : palette.accentDeep;
  drawVerticalText(ctx, critique.title, critiqueX, RULE_TOP + 34, 19.5, 16);

  ctx.font = fontSpec(400, 12.5, FONT_SERIF_CN);
  ctx.fillStyle = palette.inkMuted;
  drawVerticalText(ctx, critique.detail, critiqueX - 24, RULE_TOP + 38, 15.5, 22);

  // Left block of colophon: grade badge, ribbon, stats, modifiers, date, seal
  const colCenter = left + (width - 52) * 0.5;

  // Grade medallion
  const badgeY = RULE_TOP + 62;
  ctx.save();
  ctx.translate(colCenter, badgeY);
  ctx.fillStyle = isGlitch ? 'rgba(255, 36, 127, 0.14)' : 'rgba(200, 45, 38, 0.08)';
  ctx.strokeStyle = isGlitch ? palette.accent : palette.accent;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, 29, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = isGlitch ? palette.gold : palette.accent;
  ctx.font = fontSpec(800, 30, FONT_SERIF_CN);
  ctx.fillText(options.grade || 'S', 0, -5);
  ctx.font = fontSpec(600, 12, FONT_SERIF_CN);
  ctx.fillStyle = isGlitch ? palette.ink : palette.accentDeep;
  ctx.fillText(options.gradeCaption || '', 0, 18);
  ctx.restore();

  let cursorY = badgeY + 48;

  // AP / FC stamp ribbon
  if (options.isAllPerfect || options.isFullCombo) {
    const label = options.isAllPerfect ? 'ALL PERFECT · 无瑕' : 'FULL COMBO · 贯珠';
    ctx.fillStyle = isGlitch ? 'rgba(255, 225, 77, 0.16)' : 'rgba(200, 45, 38, 0.12)';
    ctx.strokeStyle = isGlitch ? palette.gold : palette.accent;
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, colCenter - 72, cursorY - 11, 144, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isGlitch ? palette.gold : palette.accent;
    ctx.font = fontSpec(700, 10.5, FONT_SERIF_CN);
    ctx.fillText(label, colCenter, cursorY + 0.5);
    cursorY += 26;
  }

  // Score / Accuracy / Combo
  const acc = clamp(Number.isFinite(options.accuracy) ? options.accuracy : 0, 0, 100);
  ctx.fillStyle = palette.ink;
  ctx.font = fontSpec(700, 21, MONO_FONT);
  ctx.fillText(Math.round(options.score).toLocaleString('en-US'), colCenter, cursorY + 6);
  cursorY += 26;

  ctx.fillStyle = palette.inkMuted;
  ctx.font = fontSpec(600, 11.5, MONO_FONT);
  ctx.fillText(`ACC ${acc.toFixed(2)}% · MAX ${options.maxCombo}`, colCenter, cursorY);
  cursorY += 18;

  ctx.font = fontSpec(500, 10, MONO_FONT);
  ctx.fillStyle = isGlitch ? 'rgba(206, 220, 255, 0.62)' : 'rgba(88, 79, 67, 0.72)';
  ctx.fillText(
    `E:${options.early}  EX:${options.exact}  L:${options.late}  M:${options.miss}`,
    colCenter,
    cursorY,
  );
  cursorY += 20;

  // Modifier tiny seals
  if (options.modifiers && options.modifiers.length > 0) {
    const mods = options.modifiers.filter((m) => m.trim().length > 0).slice(0, 6);
    if (mods.length > 0) {
      const chipW = 36;
      const gap = 5;
      for (let i = 0; i < mods.length; i++) {
        const row = Math.floor(i / 4);
        const col = i % 4;
        const countInRow = Math.min(4, mods.length - row * 4);
        const thisRowW = countInRow * chipW + (countInRow - 1) * gap;
        const mx = colCenter - thisRowW * 0.5 + col * (chipW + gap);
        const my = cursorY + row * 21;
        const rawMod = mods[i].trim();
        const modLabel = isAsciiToken(rawMod)
          ? rawMod.slice(0, 4).toUpperCase()
          : Array.from(rawMod).slice(0, 2).join('');
        ctx.fillStyle = isGlitch ? 'rgba(0, 240, 255, 0.14)' : 'rgba(200, 45, 38, 0.09)';
        ctx.strokeStyle = isGlitch ? 'rgba(0, 240, 255, 0.45)' : 'rgba(180, 45, 38, 0.48)';
        ctx.lineWidth = 0.9;
        roundRectPath(ctx, mx, my, chipW, 17, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isGlitch ? palette.secondary : palette.accentDeep;
        ctx.font = fontSpec(600, isAsciiToken(rawMod) ? 8.5 : 10, isAsciiToken(rawMod) ? MONO_FONT : FONT_SERIF_CN);
        ctx.fillText(modLabel, mx + chipW * 0.5, my + 9);
      }
      cursorY += Math.ceil(mods.length / 4) * 21 + 6;
    }
  }

  // Authentic vermilion square seal (seeded strictly from sealText so re-stamping leaves painting steady)
  const sealSize = 78;
  const rawSeal = String(options.sealText ?? '');
  const sealText = rawSeal.replace(/\s+/g, '').length > 0 ? rawSeal : DEFAULT_SEAL_TEXT;
  const sealSeed = hashString(`seal:${sealText}`);
  const sealCanvas = buildSealCanvas(
    sealText,
    sealSize,
    sealSeed,
    'yin',
    isGlitch ? '#df2c38' : '#c52b23',
    isGlitch ? '#fff5f6' : '#f6f0e4',
  );
  const sealY = Math.max(cursorY + sealSize * 0.5 + 8, RULE_BOTTOM - sealSize * 0.5 - 30);
  const sealTilt = (rng() - 0.5) * 0.055;

  ctx.save();
  ctx.translate(colCenter, sealY);
  ctx.rotate(sealTilt);
  if (isGlitch) {
    ctx.shadowColor = 'rgba(255, 36, 90, 0.42)';
    ctx.shadowBlur = 12;
  }
  ctx.drawImage(sealCanvas, -sealSize * 0.5, -sealSize * 0.5);
  ctx.restore();

  // Signature date & title stamp line
  ctx.fillStyle = palette.inkMuted;
  ctx.font = fontSpec(500, 10.5, MONO_FONT);
  ctx.fillText(`${formatColophonDate()} · 字里行间`, colCenter, RULE_BOTTOM - 14);

  ctx.restore();
}

function drawBrocadeAndRollers(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isAllGlitch: boolean,
): void {
  const silkBase = isAllGlitch ? '#151326' : '#353d42';
  const silkAccent = isAllGlitch ? 'rgba(0, 240, 255, 0.14)' : 'rgba(196, 168, 114, 0.18)';
  const pinstripe = isAllGlitch ? '#c8a64b' : '#c9a66b';

  // Four silk mounting borders (锦绫)
  ctx.fillStyle = silkBase;
  ctx.fillRect(ROLLER_W, 0, w - ROLLER_W * 2, TOP_BORDER);
  ctx.fillRect(ROLLER_W, h - BOTTOM_BORDER, w - ROLLER_W * 2, BOTTOM_BORDER);
  ctx.fillRect(ROLLER_W, TOP_BORDER, BROCADE_W, h - TOP_BORDER - BOTTOM_BORDER);
  ctx.fillRect(w - SIDE_MARGIN, TOP_BORDER, BROCADE_W, h - TOP_BORDER - BOTTOM_BORDER);

  // Subtle geometric diamond brocade diaper pattern
  const drawDiamonds = (rx: number, ry: number, rw: number, rh: number): void => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    ctx.strokeStyle = silkAccent;
    ctx.lineWidth = 0.8;
    const step = 14;
    ctx.beginPath();
    for (let py = ry - step; py <= ry + rh + step; py += step) {
      for (let px = rx - step; px <= rx + rw + step; px += step) {
        ctx.moveTo(px, py - step * 0.5);
        ctx.lineTo(px + step * 0.5, py);
        ctx.lineTo(px, py + step * 0.5);
        ctx.lineTo(px - step * 0.5, py);
        ctx.closePath();
      }
    }
    ctx.stroke();
    ctx.restore();
  };
  drawDiamonds(ROLLER_W, 0, w - ROLLER_W * 2, TOP_BORDER);
  drawDiamonds(ROLLER_W, h - BOTTOM_BORDER, w - ROLLER_W * 2, BOTTOM_BORDER);
  drawDiamonds(ROLLER_W, TOP_BORDER, BROCADE_W, h - TOP_BORDER - BOTTOM_BORDER);
  drawDiamonds(w - SIDE_MARGIN, TOP_BORDER, BROCADE_W, h - TOP_BORDER - BOTTOM_BORDER);

  // Inner gold mounting frame line (牙子)
  ctx.strokeStyle = pinstripe;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(SIDE_MARGIN + 0.5, TOP_BORDER + 0.5, w - SIDE_MARGIN * 2 - 1, h - TOP_BORDER - BOTTOM_BORDER - 1);
  ctx.strokeStyle = 'rgba(20, 18, 16, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(SIDE_MARGIN + 3, TOP_BORDER + 3, w - SIDE_MARGIN * 2 - 6, h - TOP_BORDER - BOTTOM_BORDER - 6);

  // Left & right cylindrical wooden/jade scroll rollers (轴杆 + 轴头)
  const drawRoller = (rx: number): void => {
    const rg = ctx.createLinearGradient(rx, 0, rx + ROLLER_W, 0);
    rg.addColorStop(0, '#1e140e');
    rg.addColorStop(0.28, '#4e3322');
    rg.addColorStop(0.52, '#6d4a32');
    rg.addColorStop(0.78, '#382418');
    rg.addColorStop(1, '#140d09');
    ctx.fillStyle = rg;
    ctx.fillRect(rx, 0, ROLLER_W, h);

    // Jade/brass end-caps
    const capH = 22;
    const cg = ctx.createLinearGradient(rx, 0, rx + ROLLER_W, 0);
    cg.addColorStop(0, '#5a4420');
    cg.addColorStop(0.45, '#d6b36c');
    cg.addColorStop(0.7, '#9c7838');
    cg.addColorStop(1, '#423015');
    ctx.fillStyle = cg;
    ctx.fillRect(rx + 2, 0, ROLLER_W - 4, capH);
    ctx.fillRect(rx + 2, h - capH, ROLLER_W - 4, capH);

    // Subtle brass collar rings
    ctx.fillStyle = '#e5c886';
    ctx.fillRect(rx + 1, capH, ROLLER_W - 2, 2.5);
    ctx.fillRect(rx + 1, h - capH - 2.5, ROLLER_W - 2, 2.5);
  };
  drawRoller(0);
  drawRoller(w - ROLLER_W);

  // Soft cast shadow beside rollers
  const leftShadow = ctx.createLinearGradient(ROLLER_W, 0, ROLLER_W + 10, 0);
  leftShadow.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
  leftShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = leftShadow;
  ctx.fillRect(ROLLER_W, 0, 10, h);

  const rightShadow = ctx.createLinearGradient(w - ROLLER_W, 0, w - ROLLER_W - 10, 0);
  rightShadow.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
  rightShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rightShadow;
  ctx.fillRect(w - ROLLER_W - 10, 0, 10, h);
}

export function renderCalligraphyScroll(
  entries: readonly ScrollGlyphEntry[],
  options: ScrollRenderOptions,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const { columns, maxCharsPerCol, colStep, totalWidth } = layoutColumns(entries);
  const canvas = targetCanvas ?? document.createElement('canvas');
  canvas.width = totalWidth;
  canvas.height = SCROLL_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return canvas;
  }

  // Deterministic seed independent of `sealText` so re-stamping never jitters the painting
  const baseSeed = hashString(
    `${options.title}|${options.subtitle ?? ''}|${options.artist ?? ''}|${options.initialTheme}|${entries.length}|${options.score}|${options.maxCombo}`,
  );
  const innerLeft = SIDE_MARGIN;
  const innerRight = totalWidth - SIDE_MARGIN;
  const innerW = innerRight - innerLeft;

  const spans = computeThemeSpans(columns, options.initialTheme, innerLeft, innerRight);
  const hasInk = spans.some((s) => s.theme === 'ink');
  const hasGlitch = spans.some((s) => s.theme === 'glitch');

  // 1. Paint inner background(s)
  ctx.save();
  ctx.beginPath();
  ctx.rect(innerLeft, INNER_TOP, innerW, INNER_H);
  ctx.clip();

  if (hasInk) {
    drawInkBackdrop(ctx, innerLeft, INNER_TOP, innerW, INNER_H, createRng(baseSeed ^ 0x55aa11));
  }
  if (hasGlitch) {
    if (!hasInk) {
      drawGlitchBackdrop(ctx, innerLeft, INNER_TOP, innerW, INNER_H, createRng(baseSeed ^ 0xaa5522));
    } else {
      for (const span of spans) {
        if (span.theme !== 'glitch') continue;
        ctx.save();
        traceSpanClipPath(ctx, span, innerLeft, innerRight, baseSeed);
        ctx.clip();
        drawGlitchBackdrop(ctx, innerLeft, INNER_TOP, innerW, INNER_H, createRng(baseSeed ^ 0xaa5522));
        ctx.restore();
      }
      for (let i = 0; i < spans.length - 1; i++) {
        drawThemeSeam(ctx, spans[i].x1, spans[i].theme, baseSeed);
      }
    }
  }

  // 2. Rulings, right-side title header, right-to-left calligraphy columns, left-side colophon
  drawRulings(ctx, columns, colStep, spans, innerLeft, innerRight, baseSeed);
  const rightTheme = spans[spans.length - 1]?.theme ?? options.initialTheme;
  const leftTheme = spans[0]?.theme ?? options.initialTheme;
  drawHeader(ctx, innerRight, options, rightTheme, baseSeed);
  drawBodyColumns(ctx, columns, maxCharsPerCol, colStep, totalWidth, options.initialTheme, baseSeed);

  const critique = computeBrushCritique(options);
  drawColophon(ctx, innerLeft, options, critique, leftTheme, baseSeed);

  ctx.restore();

  // 3. Decorative silk brocade mounting & wooden/jade scroll rollers
  drawBrocadeAndRollers(ctx, totalWidth, SCROLL_HEIGHT, !hasInk);

  return canvas;
}

export function exportScrollPng(canvas: HTMLCanvasElement, filename: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  const trimmed = filename.trim();
  const safeName = trimmed
    ? trimmed.toLowerCase().endsWith('.png')
      ? trimmed
      : `${trimmed}.png`
    : 'ink-and-beat-scroll.png';

  const triggerDownload = (href: string, revoke: boolean): void => {
    const link = document.createElement('a');
    link.href = href;
    link.download = safeName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (revoke && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
  };

  if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    canvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(URL.createObjectURL(blob), true);
      } else {
        try {
          triggerDownload(canvas.toDataURL('image/png'), false);
        } catch {
          // Ignore tainted canvas errors
        }
      }
    }, 'image/png');
    return;
  }

  try {
    triggerDownload(canvas.toDataURL('image/png'), false);
  } catch {
    // Ignore tainted canvas errors
  }
}
