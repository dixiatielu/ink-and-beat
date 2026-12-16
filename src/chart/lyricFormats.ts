// Pure standalone parser for rich timed lyric formats: LRC, Enhanced LRC (eLRC),
// NetEase Cloud Music YRC, and QQ Music QRC (plain text or XML-wrapped).
// Zero runtime dependencies.

export type LyricFormat = 'lrc' | 'elrc' | 'yrc' | 'qrc';

export interface TimedToken {
  text: string;
  startMs: number;
  endMs?: number;
}

export interface ParsedLyricLine {
  timeMs: number;
  endMs?: number;
  text: string;
  tokens?: TimedToken[];
}

export interface ParsedLyricsResult {
  format: LyricFormat;
  title?: string;
  artist?: string;
  offsetMs: number;
  lines: ParsedLyricLine[];
}

const MAX_TIMESTAMP_MINUTES = 600;
const MAX_OFFSET_MS = 60_000;

const LRC_TIMESTAMP_GLOBAL_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const ELRC_TAG_GLOBAL_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const MS_LINE_RE = /^\[(\d+),(\d+)\](.*)$/;
const YRC_TOKEN_HEADER_RE = /\((\d+),(\d+)(?:,-?\d+)+\)/g;
const QRC_TOKEN_PAIR_RE = /([\s\S]*?)\((\d+),(\d+)\)/g;
const OFFSET_TAG_RE = /\[\s*offset\s*:\s*([+-]?\d+)\s*\]/i;
const META_TAG_GLOBAL_RE = /\[\s*(ti|ar|al|by|re|ve|length|offset|id|hash|sign|qq|total)\s*:([^\]]*)\]/gi;
const XML_LYRIC_CONTENT_RE = /\bLyricContent\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function parseFractionMs(rawFraction: string | undefined): number {
  if (!rawFraction) return 0;
  if (rawFraction.length === 1) return Number(rawFraction) * 100;
  if (rawFraction.length === 2) return Number(rawFraction) * 10;
  return Number(rawFraction.slice(0, 3));
}

function parseClockMs(minStr: string, secStr: string, fracStr: string | undefined): number | null {
  const minutes = Number(minStr);
  const seconds = Number(secStr);
  if (
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    minutes < 0 ||
    minutes > MAX_TIMESTAMP_MINUTES ||
    seconds < 0 ||
    seconds >= 60
  ) {
    return null;
  }
  return Math.round(minutes * 60_000 + seconds * 1000 + parseFractionMs(fracStr));
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
    })
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function unwrapQrcXml(rawText: string): { content: string; wasXml: boolean } {
  const cleaned = stripBom(rawText);
  const match = XML_LYRIC_CONTENT_RE.exec(cleaned);
  if (!match) {
    return { content: cleaned, wasXml: false };
  }
  const encoded = match[1] ?? match[2] ?? '';
  return { content: stripBom(decodeXmlEntities(encoded)), wasXml: true };
}

function extractMetadata(lines: readonly string[]): {
  title?: string;
  artist?: string;
  offsetMs: number;
} {
  let title: string | undefined;
  let artist: string | undefined;
  let offsetMs = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('{') || MS_LINE_RE.test(trimmed)) continue;
    LRC_TIMESTAMP_GLOBAL_RE.lastIndex = 0;
    if (LRC_TIMESTAMP_GLOBAL_RE.test(trimmed)) continue;

    const offsetMatch = OFFSET_TAG_RE.exec(trimmed);
    if (offsetMatch) {
      const parsed = Number(offsetMatch[1]);
      if (Number.isFinite(parsed)) {
        offsetMs = clamp(Math.round(parsed), -MAX_OFFSET_MS, MAX_OFFSET_MS);
      }
    }

    META_TAG_GLOBAL_RE.lastIndex = 0;
    let metaMatch = META_TAG_GLOBAL_RE.exec(trimmed);
    while (metaMatch !== null) {
      const key = metaMatch[1]!.toLowerCase();
      const val = metaMatch[2]!.trim();
      if (key === 'ti' && val && title === undefined) title = val;
      if (key === 'ar' && val && artist === undefined) artist = val;
      metaMatch = META_TAG_GLOBAL_RE.exec(trimmed);
    }
  }

  return { title, artist, offsetMs };
}

/** Shifts a timestamp by LRC offset (positive offset plays lyrics earlier). */
function applyOffset(rawMs: number, offsetMs: number): number {
  return Math.max(0, Math.round(rawMs - offsetMs));
}

interface RawTimedSpan {
  text: string;
  start: number;
  dur: number;
}

function isRelativeTokenTiming(
  spans: readonly RawTimedSpan[],
  lineStart: number,
  lineDur: number,
): boolean {
  if (spans.length === 0 || lineStart <= 0) return false;
  const firstStart = spans[0]!.start;
  if (firstStart >= lineStart) return false;
  if (firstStart > lineDur + 200) return false;
  if (firstStart === 0) return true;
  const lastStart = spans[spans.length - 1]!.start;
  return lineStart - firstStart >= 250 && lastStart <= lineDur + 500;
}

function finalizeSpans(
  spans: readonly RawTimedSpan[],
  lineStart: number,
  lineDur: number,
  offsetMs: number,
): { text: string; tokens: TimedToken[] } {
  const relative = isRelativeTokenTiming(spans, lineStart, lineDur);
  const fullText = spans.map((s) => s.text).join('').trim();
  const tokens: TimedToken[] = [];

  for (const span of spans) {
    const clean = span.text.trim();
    if (!clean) continue;
    const rawStart = relative ? lineStart + span.start : span.start;
    const rawEnd = rawStart + Math.max(0, span.dur);
    const startMs = applyOffset(rawStart, offsetMs);
    const endMs = Math.max(startMs, applyOffset(rawEnd, offsetMs));
    tokens.push({ text: clean, startMs, endMs });
  }

  return { text: fullText, tokens };
}

function parseYrcBody(body: string): RawTimedSpan[] | null {
  YRC_TOKEN_HEADER_RE.lastIndex = 0;
  const headers: Array<{ index: number; end: number; start: number; dur: number }> = [];
  let match = YRC_TOKEN_HEADER_RE.exec(body);
  while (match !== null) {
    headers.push({
      index: match.index,
      end: match.index + match[0].length,
      start: Number(match[1]),
      dur: Number(match[2]),
    });
    match = YRC_TOKEN_HEADER_RE.exec(body);
  }
  if (headers.length === 0) return null;

  const spans: RawTimedSpan[] = [];
  for (let i = 0; i < headers.length; i++) {
    const cur = headers[i]!;
    const nextStart = i + 1 < headers.length ? headers[i + 1]!.index : body.length;
    const text = body.slice(cur.end, nextStart);
    spans.push({ text, start: cur.start, dur: cur.dur });
  }
  return spans;
}

function parseQrcBody(body: string): RawTimedSpan[] | null {
  QRC_TOKEN_PAIR_RE.lastIndex = 0;
  const spans: RawTimedSpan[] = [];
  let match = QRC_TOKEN_PAIR_RE.exec(body);
  while (match !== null) {
    const text = match[1]!;
    const start = Number(match[2]);
    const dur = Number(match[3]);
    spans.push({ text, start, dur });
    match = QRC_TOKEN_PAIR_RE.exec(body);
  }
  if (spans.length === 0) return null;
  // Require at least one token to carry visible text before its `(start,dur)` marker.
  if (!spans.some((s) => s.text.trim().length > 0)) return null;
  return spans;
}

/**
 * Detects whether `rawText` is NetEase YRC, QQ QRC (plain or XML-wrapped),
 * Enhanced LRC (eLRC), or standard LRC.
 */
export function detectLyricFormat(rawText: string): LyricFormat {
  const { content, wasXml } = unwrapQrcXml(rawText);
  const lines = content.split(/\r?\n/);

  let yrcLines = 0;
  let qrcLines = 0;
  let elrcLines = 0;
  let msLines = 0;
  let hasJsonMeta = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('{')) {
      hasJsonMeta = true;
      continue;
    }

    const msMatch = MS_LINE_RE.exec(trimmed);
    if (msMatch) {
      msLines++;
      const body = msMatch[3]!;
      YRC_TOKEN_HEADER_RE.lastIndex = 0;
      if (YRC_TOKEN_HEADER_RE.test(body)) {
        yrcLines++;
      } else if (parseQrcBody(body) !== null) {
        qrcLines++;
      }
      continue;
    }

    LRC_TIMESTAMP_GLOBAL_RE.lastIndex = 0;
    if (LRC_TIMESTAMP_GLOBAL_RE.test(trimmed)) {
      ELRC_TAG_GLOBAL_RE.lastIndex = 0;
      if (ELRC_TAG_GLOBAL_RE.test(trimmed)) {
        elrcLines++;
      }
    }
  }

  if (yrcLines > 0 && yrcLines >= qrcLines) return 'yrc';
  if (qrcLines > 0) return 'qrc';
  if (wasXml) return 'qrc';
  if (msLines > 0) return hasJsonMeta ? 'yrc' : 'qrc';
  if (elrcLines > 0) return 'elrc';
  return 'lrc';
}

function parseYrcOrQrc(
  rawLines: readonly string[],
  format: 'yrc' | 'qrc',
  offsetMs: number,
): ParsedLyricLine[] {
  const parsed: ParsedLyricLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('{')) continue;

    const msMatch = MS_LINE_RE.exec(trimmed);
    if (!msMatch) continue;

    const lineStart = Number(msMatch[1]);
    const lineDur = Number(msMatch[2]);
    const body = msMatch[3]!;
    if (!Number.isFinite(lineStart) || !Number.isFinite(lineDur)) continue;

    const spans =
      format === 'yrc'
        ? (parseYrcBody(body) ?? parseQrcBody(body))
        : (parseQrcBody(body) ?? parseYrcBody(body));

    const timeMs = applyOffset(lineStart, offsetMs);
    const endMs = Math.max(timeMs, applyOffset(lineStart + Math.max(0, lineDur), offsetMs));

    if (spans && spans.length > 0) {
      const { text, tokens } = finalizeSpans(spans, lineStart, lineDur, offsetMs);
      if (!text) continue;
      parsed.push(tokens.length > 0 ? { timeMs, endMs, text, tokens } : { timeMs, endMs, text });
    } else {
      const plain = body.trim();
      if (!plain) continue;
      parsed.push({ timeMs, endMs, text: plain });
    }
  }

  return parsed;
}

function parseElrcBody(
  body: string,
  baseRawLineMs: number,
  lineShiftMs: number,
  offsetMs: number,
): { text: string; tokens: TimedToken[]; endMs?: number } | null {
  ELRC_TAG_GLOBAL_RE.lastIndex = 0;
  const tags: Array<{ index: number; end: number; rawMs: number }> = [];
  let match = ELRC_TAG_GLOBAL_RE.exec(body);
  while (match !== null) {
    const rawMs = parseClockMs(match[1]!, match[2]!, match[3]);
    if (rawMs !== null) {
      tags.push({ index: match.index, end: match.index + match[0].length, rawMs });
    }
    match = ELRC_TAG_GLOBAL_RE.exec(body);
  }
  if (tags.length === 0) return null;

  const rawPieces: string[] = [];
  const tokens: TimedToken[] = [];

  // Optional leading text before the first `<mm:ss.xx>` tag.
  const leading = body.slice(0, tags[0]!.index);
  if (leading.length > 0) {
    rawPieces.push(leading);
    const clean = leading.trim();
    if (clean) {
      const startMs = applyOffset(baseRawLineMs + lineShiftMs, offsetMs);
      const endMs = Math.max(startMs, applyOffset(tags[0]!.rawMs + lineShiftMs, offsetMs));
      tokens.push({ text: clean, startMs, endMs });
    }
  }

  let trailingEndMs: number | undefined;

  for (let i = 0; i < tags.length; i++) {
    const cur = tags[i]!;
    const next = i + 1 < tags.length ? tags[i + 1]! : null;
    const segment = body.slice(cur.end, next ? next.index : body.length);
    rawPieces.push(segment);

    const clean = segment.trim();
    if (!clean) {
      if (next === null) {
        trailingEndMs = applyOffset(cur.rawMs + lineShiftMs, offsetMs);
      }
      continue;
    }

    const startMs = applyOffset(cur.rawMs + lineShiftMs, offsetMs);
    if (next !== null) {
      const endMs = Math.max(startMs, applyOffset(next.rawMs + lineShiftMs, offsetMs));
      tokens.push({ text: clean, startMs, endMs });
    } else {
      tokens.push({ text: clean, startMs });
    }
  }

  const text = rawPieces.join('').trim();
  if (!text) return null;

  return { text, tokens, endMs: trailingEndMs };
}

function parseLrcOrElrc(
  rawLines: readonly string[],
  offsetMs: number,
): ParsedLyricLine[] {
  const parsed: ParsedLyricLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    LRC_TIMESTAMP_GLOBAL_RE.lastIndex = 0;
    const rawTimestamps: number[] = [];
    let match = LRC_TIMESTAMP_GLOBAL_RE.exec(trimmed);
    while (match !== null) {
      const ms = parseClockMs(match[1]!, match[2]!, match[3]);
      if (ms !== null) {
        rawTimestamps.push(ms);
      }
      match = LRC_TIMESTAMP_GLOBAL_RE.exec(trimmed);
    }

    if (rawTimestamps.length === 0) continue;

    LRC_TIMESTAMP_GLOBAL_RE.lastIndex = 0;
    const body = trimmed.replace(LRC_TIMESTAMP_GLOBAL_RE, '');
    if (!body.trim()) continue;

    const firstRawMs = Math.min(...rawTimestamps);
    ELRC_TAG_GLOBAL_RE.lastIndex = 0;
    const hasInlineTags = ELRC_TAG_GLOBAL_RE.test(body);

    for (const rawTimeMs of rawTimestamps) {
      const timeMs = applyOffset(rawTimeMs, offsetMs);
      if (hasInlineTags) {
        const shift = rawTimeMs - firstRawMs;
        const elrc = parseElrcBody(body, firstRawMs, shift, offsetMs);
        if (!elrc) continue;
        const entry: ParsedLyricLine = { timeMs, text: elrc.text };
        if (elrc.endMs !== undefined) {
          entry.endMs = Math.max(timeMs, elrc.endMs);
        }
        if (elrc.tokens.length > 0) {
          entry.tokens = elrc.tokens;
        }
        parsed.push(entry);
      } else {
        const text = body.trim();
        if (!text) continue;
        parsed.push({ timeMs, text });
      }
    }
  }

  return parsed;
}

function sortAndDedupe(lines: ParsedLyricLine[]): ParsedLyricLine[] {
  lines.sort((a, b) => {
    if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
    const cmp = a.text.localeCompare(b.text);
    if (cmp !== 0) return cmp;
    const aRich = a.tokens ? a.tokens.length : 0;
    const bRich = b.tokens ? b.tokens.length : 0;
    return bRich - aRich;
  });

  const deduped: ParsedLyricLine[] = [];
  for (const line of lines) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.timeMs === line.timeMs && prev.text === line.text) {
      continue;
    }
    deduped.push(line);
  }
  return deduped;
}

/**
 * Parses standard LRC, Enhanced LRC (eLRC), NetEase YRC, or QQ QRC (plain text
 * or XML-wrapped) into sorted, deduplicated lines with optional word/char tokens.
 */
export function parseLyrics(rawText: string): ParsedLyricsResult {
  const format = detectLyricFormat(rawText);
  const { content } = unwrapQrcXml(rawText);
  const rawLines = content.split(/\r?\n/);
  const { title, artist, offsetMs } = extractMetadata(rawLines);

  const lines =
    format === 'yrc' || format === 'qrc'
      ? parseYrcOrQrc(rawLines, format, offsetMs)
      : parseLrcOrElrc(rawLines, offsetMs);

  const result: ParsedLyricsResult = {
    format,
    offsetMs,
    lines: sortAndDedupe(lines),
  };
  if (title !== undefined) result.title = title;
  if (artist !== undefined) result.artist = artist;
  return result;
}
