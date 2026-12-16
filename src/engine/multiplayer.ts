import type { GameMode, SynthTrackId } from '../chart';
import { INTERFERENCE_DEFAULT_DURATION_MS } from './constants';
import type { MultiplayerTransport, PlayerScoreSnapshot, SyncEvent } from './netplay';
import type { InterferenceKind, ModifierId, ScoreStats } from './types';

const CHANNEL_PREFIX = 'ink-and-beat-room:';
const HEARTBEAT_INTERVAL_MS = 1800;
const PEER_TIMEOUT_MS = 6500;
const CLOCK_PING_INTERVAL_MS = 4000;
const WS_CONNECT_TIMEOUT_MS = 8000;
const SCORE_THROTTLE_MS = 120;
const DEFAULT_START_LEAD_MS = 1500;
const DEFAULT_DISPLAY_NAME = '墨客';

const ROOM_PREFIX_CHARS = ['墨', '风', '月', '刃', '霜', '云', '霓', '岚', '诗', '剑', '梅', '竹'];
const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export type MultiplayerTransportKind = 'broadcast' | 'websocket';

export interface MultiplayerMatchConfig {
  chartId: string;
  mode: GameMode;
  modifiers: ModifierId[];
  feihuaChar?: string | null;
  synthTrackId?: SynthTrackId;
}

export interface MultiplayerSessionState {
  connected: boolean;
  connecting: boolean;
  transportKind: MultiplayerTransportKind;
  endpoint: string;
  roomId: string;
  localPlayerId: string;
  displayName: string;
  hostId: string;
  isHost: boolean;
  localReady: boolean;
  chartId: string;
  players: PlayerScoreSnapshot[];
  opponent: PlayerScoreSnapshot | null;
  matchConfig: MultiplayerMatchConfig | null;
  clockOffsetMs: number;
  rttMs: number;
  error: string | null;
}

export interface MultiplayerConnectOptions {
  roomId: string;
  displayName: string;
  transport?: MultiplayerTransportKind;
  endpoint?: string;
  customTransport?: MultiplayerTransport;
}

export interface MultiplayerEventCallbacks {
  onStateChange?: (state: MultiplayerSessionState) => void;
  onSyncEvent?: (event: SyncEvent) => void;
  onStartMatch?: (event: Extract<SyncEvent, { type: 'startMatch' }>) => void;
  onDuelClaim?: (event: Extract<SyncEvent, { type: 'duelClaim' }>) => void;
  onInterference?: (event: Extract<SyncEvent, { type: 'interference' }>) => void;
  onEmote?: (event: Extract<SyncEvent, { type: 'emote' }>) => void;
  onMatchConfig?: (event: Extract<SyncEvent, { type: 'matchConfig' }>) => void;
  onAbortMatch?: (event: Extract<SyncEvent, { type: 'abortMatch' }>) => void;
}

export type MultiplayerSessionListener = (
  state: MultiplayerSessionState,
  event?: SyncEvent,
) => void;

type ChannelEnvelope =
  | { v: 1; senderId: string; kind: 'sync'; event: SyncEvent }
  | { v: 1; senderId: string; kind: 'hello'; snapshot: PlayerScoreSnapshot }
  | { v: 1; senderId: string; kind: 'heartbeat'; snapshot: PlayerScoreSnapshot }
  | { v: 1; senderId: string; kind: 'leave' };

interface PeerEntry {
  snapshot: PlayerScoreSnapshot;
  lastSeenMs: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeRoomId(raw: string): string {
  return raw.trim().replace(/\s+/g, '').slice(0, 24).toUpperCase();
}

function sanitizeDisplayName(raw: string): string {
  const trimmed = raw.trim().slice(0, 16);
  return trimmed.length > 0 ? trimmed : DEFAULT_DISPLAY_NAME;
}

export function createPlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `p-${crypto.randomUUID().slice(0, 12)}`;
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 10);
  return `p-${timePart}-${randPart}`;
}

export function generateRoomCode(): string {
  const prefix = ROOM_PREFIX_CHARS[Math.floor(Math.random() * ROOM_PREFIX_CHARS.length)] ?? '墨';
  let suffix = '';
  for (let i = 0; i < 3; i += 1) {
    suffix += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)] ?? 'K';
  }
  return `${prefix}${suffix}`;
}

export function createEmptyScoreStats(mode: GameMode = 'duel'): ScoreStats {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    accuracy: 100,
    grade: 'S',
    perfect: 0,
    great: 0,
    good: 0,
    miss: 0,
    totalJudged: 0,
    totalExpected: 0,
    isFullCombo: false,
    isAllPerfect: false,
    early: 0,
    late: 0,
    exact: 0,
    meanDeltaMs: 0,
    overdriveCount: 0,
    modifiers: [],
    scoreMultiplier: 1,
    mode,
    chosenBranches: [],
    p1Score: 0,
    p1Combo: 0,
    p2Score: 0,
    p2Combo: 0,
    judgedRecords: [],
  };
}

export function createEmptyPlayerSnapshot(
  playerId: string,
  displayName: string,
  nowMs = Date.now(),
  mode: GameMode = 'duel',
): PlayerScoreSnapshot {
  return {
    playerId,
    displayName: sanitizeDisplayName(displayName),
    songTimeMs: 0,
    stats: createEmptyScoreStats(mode),
    finished: false,
    ready: false,
    updatedAtMs: nowMs,
  };
}

function cloneSnapshot(snapshot: PlayerScoreSnapshot): PlayerScoreSnapshot {
  return {
    ...snapshot,
    stats: {
      ...snapshot.stats,
      modifiers: snapshot.stats.modifiers ? [...snapshot.stats.modifiers] : [],
      chosenBranches: snapshot.stats.chosenBranches ? [...snapshot.stats.chosenBranches] : [],
    },
  };
}

function isValidSyncEvent(value: unknown): value is SyncEvent {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return false;
  }
  switch (value.type) {
    case 'roomState':
      return typeof value.roomId === 'string' && Array.isArray(value.players);
    case 'clockPing':
      return typeof value.clientId === 'string' && typeof value.sentAtMs === 'number';
    case 'clockPong':
      return (
        typeof value.clientId === 'string' &&
        typeof value.sentAtMs === 'number' &&
        typeof value.serverTimeMs === 'number'
      );
    case 'startMatch':
      return typeof value.chartId === 'string' && typeof value.startAtServerTimeMs === 'number';
    case 'scoreUpdate':
      return isRecord(value.snapshot) && typeof value.snapshot.playerId === 'string';
    case 'playerFinished':
      return typeof value.playerId === 'string' && isRecord(value.stats);
    case 'abortMatch':
      return typeof value.reason === 'string';
    case 'duelClaim':
      return (
        typeof value.playerId === 'string' &&
        typeof value.label === 'string' &&
        typeof value.songTimeMs === 'number' &&
        typeof value.hits === 'number'
      );
    case 'interference':
      return (
        typeof value.fromPlayerId === 'string' &&
        (value.kind === 'ink' || value.kind === 'glitch') &&
        typeof value.durationMs === 'number'
      );
    case 'emote':
      return typeof value.playerId === 'string' && typeof value.glyph === 'string';
    case 'matchConfig':
      return typeof value.hostId === 'string' && typeof value.chartId === 'string';
    default:
      return false;
  }
}

/**
 * Zero-server cross-tab LAN-like transport built on `BroadcastChannel`.
 * Uses deterministic lowest-playerId host election so simultaneous joins agree without split-brain.
 */
export class BroadcastChannelTransport implements MultiplayerTransport {
  public readonly localPlayerId: string;

  private channel: BroadcastChannel | null = null;
  private connected = false;
  private roomId = '';
  private chartId = '';
  private localSnapshot: PlayerScoreSnapshot;
  private readonly peers = new Map<string, PeerEntry>();
  private readonly listeners = new Set<(event: SyncEvent) => void>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private estimatedClockOffsetMs = 0;
  private hasClockSample = false;
  private lastRttMs = 0;
  private unloadBound = false;

  private readonly handleUnload = (): void => {
    if (this.connected && this.channel) {
      this.postEnvelope({ v: 1, senderId: this.localPlayerId, kind: 'leave' });
    }
  };

  private readonly handleMessage = (msg: MessageEvent<unknown>): void => {
    if (!this.connected) return;
    const data = msg.data;
    if (!isRecord(data) || data.v !== 1 || typeof data.senderId !== 'string') return;
    if (data.senderId === this.localPlayerId) return;

    const envelope = data as ChannelEnvelope;
    const now = Date.now();

    switch (envelope.kind) {
      case 'hello': {
        this.upsertPeer(envelope.snapshot, now);
        // Reply with our current heartbeat snapshot so the newcomer discovers us even if we aren't host.
        this.postEnvelope({
          v: 1,
          senderId: this.localPlayerId,
          kind: 'heartbeat',
          snapshot: cloneSnapshot(this.localSnapshot),
        });
        this.emitRoomState(this.isCurrentHost());
        if (!this.isCurrentHost()) {
          this.sendClockPing();
        }
        break;
      }
      case 'heartbeat': {
        const isNew = !this.peers.has(envelope.senderId);
        this.upsertPeer(envelope.snapshot, now);
        if (isNew) {
          this.emitRoomState(this.isCurrentHost());
        }
        break;
      }
      case 'leave': {
        if (this.peers.delete(envelope.senderId)) {
          this.emitRoomState(this.isCurrentHost());
        }
        break;
      }
      case 'sync': {
        if (!isValidSyncEvent(envelope.event)) return;
        this.handleIncomingSyncEvent(envelope.event, now);
        break;
      }
    }
  };

  constructor(localPlayerId = createPlayerId()) {
    this.localPlayerId = localPlayerId;
    this.localSnapshot = createEmptyPlayerSnapshot(localPlayerId, DEFAULT_DISPLAY_NAME);
  }

  public static isSupported(): boolean {
    return typeof BroadcastChannel !== 'undefined';
  }

  public async connect(_endpoint: string, roomId: string, displayName: string): Promise<void> {
    if (!BroadcastChannelTransport.isSupported()) {
      throw new Error('当前浏览器不支持 BroadcastChannel，请改用 WebSocket 模式。');
    }

    const cleanRoom = sanitizeRoomId(roomId);
    if (cleanRoom.length === 0) {
      throw new Error('请输入有效的房间号。');
    }

    await this.disconnect();

    this.roomId = cleanRoom;
    this.chartId = '';
    this.localSnapshot = createEmptyPlayerSnapshot(
      this.localPlayerId,
      sanitizeDisplayName(displayName),
    );
    this.peers.clear();
    this.estimatedClockOffsetMs = 0;
    this.hasClockSample = false;
    this.lastRttMs = 0;

    const channel = new BroadcastChannel(`${CHANNEL_PREFIX}${cleanRoom}`);
    channel.addEventListener('message', this.handleMessage);
    this.channel = channel;
    this.connected = true;

    if (typeof window !== 'undefined' && !this.unloadBound) {
      window.addEventListener('beforeunload', this.handleUnload);
      window.addEventListener('pagehide', this.handleUnload);
      this.unloadBound = true;
    }

    this.postEnvelope({
      v: 1,
      senderId: this.localPlayerId,
      kind: 'hello',
      snapshot: cloneSnapshot(this.localSnapshot),
    });

    this.heartbeatTimer = setInterval(() => {
      if (!this.connected) return;
      const now = Date.now();
      this.postEnvelope({
        v: 1,
        senderId: this.localPlayerId,
        kind: 'heartbeat',
        snapshot: cloneSnapshot(this.localSnapshot),
      });
      let changed = false;
      for (const [peerId, entry] of this.peers.entries()) {
        if (now - entry.lastSeenMs > PEER_TIMEOUT_MS) {
          this.peers.delete(peerId);
          changed = true;
        }
      }
      if (changed) {
        this.emitRoomState(this.isCurrentHost());
      }
    }, HEARTBEAT_INTERVAL_MS);

    this.pingTimer = setInterval(() => {
      if (this.connected && this.peers.size > 0 && !this.isCurrentHost()) {
        this.sendClockPing();
      }
    }, CLOCK_PING_INTERVAL_MS);

    // Emit initial room state containing the local player immediately.
    this.emitRoomState(false);
  }

  public async disconnect(): Promise<void> {
    if (this.connected && this.channel) {
      this.postEnvelope({ v: 1, senderId: this.localPlayerId, kind: 'leave' });
    }
    this.connected = false;

    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (typeof window !== 'undefined' && this.unloadBound) {
      window.removeEventListener('beforeunload', this.handleUnload);
      window.removeEventListener('pagehide', this.handleUnload);
      this.unloadBound = false;
    }
    if (this.channel) {
      this.channel.removeEventListener('message', this.handleMessage);
      try {
        this.channel.close();
      } catch {
        // Ignore close error on already-closed channel.
      }
      this.channel = null;
    }
    this.peers.clear();
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public send(event: SyncEvent): void {
    if (!this.connected || !this.channel) return;

    if (event.type === 'scoreUpdate' && event.snapshot.playerId === this.localPlayerId) {
      this.localSnapshot = cloneSnapshot(event.snapshot);
    } else if (event.type === 'playerFinished' && event.playerId === this.localPlayerId) {
      this.localSnapshot = {
        ...this.localSnapshot,
        stats: { ...event.stats },
        finished: true,
        updatedAtMs: Date.now(),
      };
    } else if (event.type === 'matchConfig') {
      this.chartId = event.chartId;
    } else if (event.type === 'startMatch') {
      this.chartId = event.chartId;
    } else if (event.type === 'roomState') {
      this.chartId = event.chartId;
    }

    this.postEnvelope({ v: 1, senderId: this.localPlayerId, kind: 'sync', event });
  }

  public subscribe(listener: (event: SyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getEstimatedClockOffsetMs(): number {
    return this.isCurrentHost() ? 0 : this.estimatedClockOffsetMs;
  }

  public getLastRttMs(): number {
    return this.isCurrentHost() ? 0 : this.lastRttMs;
  }

  public updateLocalSnapshot(snapshot: PlayerScoreSnapshot): void {
    this.localSnapshot = cloneSnapshot(snapshot);
  }

  private isCurrentHost(): boolean {
    return this.computeHostId() === this.localPlayerId;
  }

  private computeHostId(): string {
    let lowest = this.localPlayerId;
    for (const peerId of this.peers.keys()) {
      if (peerId < lowest) {
        lowest = peerId;
      }
    }
    return lowest;
  }

  private upsertPeer(snapshot: PlayerScoreSnapshot, now: number): void {
    if (snapshot.playerId === this.localPlayerId) return;
    const existing = this.peers.get(snapshot.playerId);
    if (!existing || snapshot.updatedAtMs >= existing.snapshot.updatedAtMs) {
      this.peers.set(snapshot.playerId, {
        snapshot: cloneSnapshot(snapshot),
        lastSeenMs: now,
      });
    } else {
      existing.lastSeenMs = now;
    }
  }

  private buildRoomStateEvent(): Extract<SyncEvent, { type: 'roomState' }> {
    const players: PlayerScoreSnapshot[] = [
      cloneSnapshot(this.localSnapshot),
      ...Array.from(this.peers.values(), (entry) => cloneSnapshot(entry.snapshot)),
    ];
    players.sort((a, b) => a.playerId.localeCompare(b.playerId));
    return {
      type: 'roomState',
      roomId: this.roomId,
      hostId: this.computeHostId(),
      chartId: this.chartId,
      players,
    };
  }

  private emitRoomState(broadcast: boolean): void {
    const event = this.buildRoomStateEvent();
    if (broadcast) {
      this.postEnvelope({ v: 1, senderId: this.localPlayerId, kind: 'sync', event });
    }
    this.notifyListeners(event);
  }

  private sendClockPing(): void {
    this.send({
      type: 'clockPing',
      clientId: this.localPlayerId,
      sentAtMs: Date.now(),
    });
  }

  private handleIncomingSyncEvent(event: SyncEvent, now: number): void {
    switch (event.type) {
      case 'clockPing': {
        if (this.isCurrentHost()) {
          this.send({
            type: 'clockPong',
            clientId: event.clientId,
            sentAtMs: event.sentAtMs,
            serverTimeMs: now,
          });
        }
        return;
      }
      case 'clockPong': {
        if (event.clientId === this.localPlayerId) {
          const rtt = Math.max(0, now - event.sentAtMs);
          const sampleOffset = event.serverTimeMs + rtt / 2 - now;
          this.lastRttMs = Math.round(rtt);
          this.estimatedClockOffsetMs = this.hasClockSample
            ? this.estimatedClockOffsetMs * 0.65 + sampleOffset * 0.35
            : sampleOffset;
          this.hasClockSample = true;
        }
        return;
      }
      case 'roomState': {
        if (event.chartId) this.chartId = event.chartId;
        for (const player of event.players) {
          this.upsertPeer(player, now);
        }
        // Re-emit merged state with locally consistent deterministic hostId.
        this.notifyListeners(this.buildRoomStateEvent());
        return;
      }
      case 'scoreUpdate': {
        this.upsertPeer(event.snapshot, now);
        this.notifyListeners(event);
        return;
      }
      case 'playerFinished': {
        const entry = this.peers.get(event.playerId);
        if (entry) {
          entry.snapshot = {
            ...entry.snapshot,
            stats: { ...event.stats },
            finished: true,
            updatedAtMs: Math.max(entry.snapshot.updatedAtMs, now),
          };
          entry.lastSeenMs = now;
        }
        this.notifyListeners(event);
        return;
      }
      case 'matchConfig':
      case 'startMatch': {
        this.chartId = event.chartId;
        this.notifyListeners(event);
        return;
      }
      default:
        this.notifyListeners(event);
    }
  }

  private postEnvelope(envelope: ChannelEnvelope): void {
    try {
      this.channel?.postMessage(envelope);
    } catch {
      // Ignore postMessage failure if channel was concurrently closed.
    }
  }

  private notifyListeners(event: SyncEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

/**
 * Optional JSON-framed WebSocket transport implementing `MultiplayerTransport`.
 * Reconnect-safe cleanup with no unbounded background retry loop.
 */
export class WebSocketTransport implements MultiplayerTransport {
  public readonly localPlayerId: string;

  private ws: WebSocket | null = null;
  private connected = false;
  private connectionGen = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingReject: ((reason?: unknown) => void) | null = null;
  private readonly listeners = new Set<(event: SyncEvent) => void>();
  private estimatedClockOffsetMs = 0;
  private hasClockSample = false;
  private lastRttMs = 0;
  private lastError: string | null = null;

  constructor(localPlayerId = createPlayerId()) {
    this.localPlayerId = localPlayerId;
  }

  public async connect(endpoint: string, roomId: string, displayName: string): Promise<void> {
    if (typeof WebSocket === 'undefined') {
      throw new Error('当前运行环境不支持 WebSocket。');
    }
    const trimmedUrl = endpoint.trim();
    if (!/^wss?:\/\/.+/i.test(trimmedUrl)) {
      throw new Error('请输入有效的 WebSocket 地址（以 ws:// 或 wss:// 开头）。');
    }
    const cleanRoom = sanitizeRoomId(roomId);
    if (cleanRoom.length === 0) {
      throw new Error('请输入有效的房间号。');
    }

    await this.disconnect();

    const gen = ++this.connectionGen;
    const cleanName = sanitizeDisplayName(displayName);
    this.lastError = null;
    this.estimatedClockOffsetMs = 0;
    this.hasClockSample = false;
    this.lastRttMs = 0;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (message: string): void => {
        if (settled) return;
        settled = true;
        this.pendingReject = null;
        this.lastError = message;
        if (gen === this.connectionGen) {
          this.cleanupSocket(true);
        }
        reject(new Error(message));
      };

      this.pendingReject = (reason) => {
        if (settled) return;
        settled = true;
        reject(reason instanceof Error ? reason : new Error(String(reason)));
      };

      let ws: WebSocket;
      try {
        ws = new WebSocket(trimmedUrl);
      } catch (err) {
        fail(err instanceof Error ? err.message : '无法创建 WebSocket 连接。');
        return;
      }

      this.ws = ws;
      this.connectTimer = setTimeout(() => {
        fail('连接 WebSocket 服务器超时，请检查地址与网络。');
      }, WS_CONNECT_TIMEOUT_MS);

      ws.onopen = () => {
        if (gen !== this.connectionGen) {
          ws.close();
          return;
        }
        this.clearConnectTimer();
        this.connected = true;
        settled = true;
        this.pendingReject = null;

        try {
          ws.send(
            JSON.stringify({
              type: 'join',
              roomId: cleanRoom,
              playerId: this.localPlayerId,
              displayName: cleanName,
              joinedAtMs: Date.now(),
            }),
          );
        } catch {
          // Ignore send failure; onclose will report disconnection.
        }

        this.sendClockPing();
        this.pingTimer = setInterval(() => {
          if (this.connected) {
            this.sendClockPing();
          }
        }, CLOCK_PING_INTERVAL_MS);

        resolve();
      };

      ws.onmessage = (msg: MessageEvent<unknown>) => {
        if (gen !== this.connectionGen || typeof msg.data !== 'string') return;
        let parsed: unknown;
        try {
          parsed = JSON.parse(msg.data);
        } catch {
          return;
        }
        if (!isValidSyncEvent(parsed)) return;

        if (parsed.type === 'clockPong' && parsed.clientId === this.localPlayerId) {
          const now = Date.now();
          const rtt = Math.max(0, now - parsed.sentAtMs);
          const sampleOffset = parsed.serverTimeMs + rtt / 2 - now;
          this.lastRttMs = Math.round(rtt);
          this.estimatedClockOffsetMs = this.hasClockSample
            ? this.estimatedClockOffsetMs * 0.65 + sampleOffset * 0.35
            : sampleOffset;
          this.hasClockSample = true;
          return;
        }

        for (const listener of this.listeners) {
          listener(parsed);
        }
      };

      ws.onerror = () => {
        if (gen !== this.connectionGen) return;
        if (!settled) {
          fail(`无法连接到 ${trimmedUrl}`);
        } else {
          this.lastError = 'WebSocket 连接发生错误。';
        }
      };

      ws.onclose = (ev: CloseEvent) => {
        if (gen !== this.connectionGen) return;
        const wasConnected = this.connected;
        this.cleanupSocket(false);
        if (!settled) {
          fail(ev.reason || 'WebSocket 连接已关闭。');
        } else if (wasConnected && ev.code !== 1000) {
          this.lastError = ev.reason || `连接中断 (code ${ev.code})`;
          for (const listener of this.listeners) {
            listener({ type: 'abortMatch', reason: this.lastError });
          }
        }
      };
    });
  }

  public async disconnect(): Promise<void> {
    this.connectionGen += 1;
    const rejectPending = this.pendingReject;
    this.pendingReject = null;
    this.cleanupSocket(true);
    if (rejectPending) {
      rejectPending(new Error('已取消连接。'));
    }
  }

  public isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  public send(event: SyncEvent): void {
    if (!this.isConnected() || !this.ws) return;
    try {
      this.ws.send(JSON.stringify(event));
    } catch {
      this.lastError = '发送同步消息失败。';
    }
  }

  public subscribe(listener: (event: SyncEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getEstimatedClockOffsetMs(): number {
    return this.estimatedClockOffsetMs;
  }

  public getLastRttMs(): number {
    return this.lastRttMs;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  private sendClockPing(): void {
    this.send({
      type: 'clockPing',
      clientId: this.localPlayerId,
      sentAtMs: Date.now(),
    });
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private cleanupSocket(closeSocket: boolean): void {
    this.connected = false;
    this.clearConnectTimer();
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (closeSocket && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        try {
          ws.close(1000, 'client disconnect');
        } catch {
          // Ignore close failure.
        }
      }
    }
  }
}

/**
 * Lightweight coordinator wrapping any `MultiplayerTransport` for UI and `InkAndBeatApp`.
 */
export class MultiplayerSession {
  public readonly localPlayerId: string;

  private transport: MultiplayerTransport | null = null;
  private unsubscribeTransport: (() => void) | null = null;
  private readonly callbacks: MultiplayerEventCallbacks;
  private readonly listeners = new Set<MultiplayerSessionListener>();
  private readonly eventListeners = new Set<(event: SyncEvent) => void>();

  private transportKind: MultiplayerTransportKind = 'broadcast';
  private endpoint = '';
  private _roomId = '';
  private _displayName = DEFAULT_DISPLAY_NAME;
  private _hostId = '';
  private _localReady = false;
  private _chartId = '';
  private _connected = false;
  private _connecting = false;
  private _players: PlayerScoreSnapshot[] = [];
  private _matchConfig: MultiplayerMatchConfig | null = null;
  private _error: string | null = null;
  private lastScoreSentMs = 0;

  constructor(callbacks: MultiplayerEventCallbacks = {}, localPlayerId = createPlayerId()) {
    this.localPlayerId = localPlayerId;
    this.callbacks = callbacks;
  }

  public get players(): PlayerScoreSnapshot[] {
    return this._players;
  }

  public get isHost(): boolean {
    return this._connected && this._hostId === this.localPlayerId;
  }

  public get roomId(): string {
    return this._roomId;
  }

  public get localReady(): boolean {
    return this._localReady;
  }

  public get opponent(): PlayerScoreSnapshot | null {
    return this._players.find((p) => p.playerId !== this.localPlayerId) ?? null;
  }

  public get connected(): boolean {
    return this._connected;
  }

  public get connecting(): boolean {
    return this._connecting;
  }

  public get hostId(): string {
    return this._hostId;
  }

  public get displayName(): string {
    return this._displayName;
  }

  public get chartId(): string {
    return this._chartId;
  }

  public get matchConfig(): MultiplayerMatchConfig | null {
    return this._matchConfig;
  }

  public get error(): string | null {
    return this._error;
  }

  public getState(): MultiplayerSessionState {
    return {
      connected: this._connected,
      connecting: this._connecting,
      transportKind: this.transportKind,
      endpoint: this.endpoint,
      roomId: this._roomId,
      localPlayerId: this.localPlayerId,
      displayName: this._displayName,
      hostId: this._hostId,
      isHost: this.isHost,
      localReady: this._localReady,
      chartId: this._chartId,
      players: this._players.map(cloneSnapshot),
      opponent: this.opponent ? cloneSnapshot(this.opponent) : null,
      matchConfig: this._matchConfig
        ? { ...this._matchConfig, modifiers: [...this._matchConfig.modifiers] }
        : null,
      clockOffsetMs: Math.round(this.transport?.getEstimatedClockOffsetMs() ?? 0),
      rttMs: this.readRttMs(),
      error: this._error,
    };
  }

  public async connect(options: MultiplayerConnectOptions): Promise<void> {
    await this.disconnect();

    const kind: MultiplayerTransportKind = options.transport ?? 'broadcast';
    const cleanRoom = sanitizeRoomId(options.roomId);
    const cleanName = sanitizeDisplayName(options.displayName);
    const endpoint = options.endpoint?.trim() ?? '';

    this.transportKind = kind;
    this.endpoint = endpoint;
    this._roomId = cleanRoom;
    this._displayName = cleanName;
    this._localReady = false;
    this._error = null;
    this._connecting = true;
    this.notify();

    const transport =
      options.customTransport ??
      (kind === 'websocket'
        ? new WebSocketTransport(this.localPlayerId)
        : new BroadcastChannelTransport(this.localPlayerId));

    this.transport = transport;
    this.unsubscribeTransport = transport.subscribe((event) => {
      this.handleSyncEvent(event);
    });

    try {
      await transport.connect(endpoint, cleanRoom, cleanName);
      this._connecting = false;
      this._connected = true;
      if (!this._players.some((p) => p.playerId === this.localPlayerId)) {
        this._players = [createEmptyPlayerSnapshot(this.localPlayerId, cleanName)];
      }
      if (!this._hostId) {
        this._hostId = this.localPlayerId;
      }
      this.notify();
    } catch (err) {
      const message = err instanceof Error ? err.message : '加入房间失败。';
      this._connecting = false;
      this._connected = false;
      this._error = message;
      this.teardownTransport();
      this.notify();
      throw err;
    }
  }

  public async disconnect(): Promise<void> {
    const transport = this.transport;
    this.teardownTransport();
    if (transport) {
      try {
        await transport.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    const wasActive = this._connected || this._connecting || this._players.length > 0;
    this._connected = false;
    this._connecting = false;
    this._hostId = '';
    this._localReady = false;
    this._players = [];
    this._matchConfig = null;
    this._error = null;
    this.lastScoreSentMs = 0;
    if (wasActive) {
      this.notify();
    }
  }

  public toggleReady(forceValue?: boolean): boolean {
    if (!this._connected || !this.transport) return this._localReady;
    this._localReady = forceValue !== undefined ? Boolean(forceValue) : !this._localReady;
    const local = this.ensureLocalSnapshot();
    local.ready = this._localReady;
    local.updatedAtMs = Date.now();
    this.syncLocalToTransport(local);
    this.transport.send({ type: 'scoreUpdate', snapshot: cloneSnapshot(local) });
    this.notify();
    return this._localReady;
  }

  public setMatchConfig(config: MultiplayerMatchConfig): void {
    const next: MultiplayerMatchConfig = {
      ...config,
      modifiers: [...config.modifiers],
    };
    this._chartId = next.chartId;
    this._matchConfig = next;
    if (this._connected && this.transport && this.isHost) {
      this.transport.send({
        type: 'matchConfig',
        hostId: this.localPlayerId,
        chartId: next.chartId,
        mode: next.mode,
        modifiers: [...next.modifiers],
        ...(next.feihuaChar !== undefined ? { feihuaChar: next.feihuaChar } : {}),
        ...(next.synthTrackId !== undefined ? { synthTrackId: next.synthTrackId } : {}),
      });
    }
    this.notify();
  }

  public startMatch(
    chartId?: string,
    leadTimeMs = DEFAULT_START_LEAD_MS,
    config?: Partial<MultiplayerMatchConfig>,
  ): number {
    if (!this._connected || !this.transport) {
      throw new Error('尚未连接到联机房间。');
    }
    const resolvedChartId = chartId ?? this._chartId ?? this._matchConfig?.chartId ?? 'demo';
    this._chartId = resolvedChartId;

    if (config && this.isHost) {
      this.setMatchConfig({
        chartId: resolvedChartId,
        mode: config.mode ?? this._matchConfig?.mode ?? 'duel',
        modifiers: config.modifiers ? [...config.modifiers] : [...(this._matchConfig?.modifiers ?? [])],
        feihuaChar: config.feihuaChar ?? this._matchConfig?.feihuaChar ?? null,
        synthTrackId: config.synthTrackId ?? this._matchConfig?.synthTrackId,
      });
    }

    this.resetMatchScores(false);
    const startAtServerTimeMs = this.getSyncedNowMs() + Math.max(0, Math.round(leadTimeMs));
    const event: Extract<SyncEvent, { type: 'startMatch' }> = {
      type: 'startMatch',
      chartId: resolvedChartId,
      startAtServerTimeMs,
    };
    this.transport.send(event);
    this.dispatchEvent(event);
    return startAtServerTimeMs;
  }

  public broadcastScore(
    stats: ScoreStats,
    songTimeMs: number,
    finished = false,
    force = false,
  ): void {
    if (!this._connected || !this.transport) return;
    const now = Date.now();
    if (!force && !finished && now - this.lastScoreSentMs < SCORE_THROTTLE_MS) {
      return;
    }
    this.lastScoreSentMs = now;
    const local = this.ensureLocalSnapshot();
    local.songTimeMs = songTimeMs;
    local.stats = {
      ...stats,
      // Omit heavy judgedRecords array from frequent live score broadcasts.
      judgedRecords: [],
    };
    local.finished = finished;
    local.updatedAtMs = now;
    this.syncLocalToTransport(local);
    this.transport.send({ type: 'scoreUpdate', snapshot: cloneSnapshot(local) });
  }

  public sendDuelClaim(label: string, songTimeMs: number, hits: number): void {
    if (!this._connected || !this.transport) return;
    this.transport.send({
      type: 'duelClaim',
      playerId: this.localPlayerId,
      label,
      songTimeMs,
      hits,
    });
  }

  public sendInterference(
    kind: InterferenceKind,
    durationMs = INTERFERENCE_DEFAULT_DURATION_MS,
    targetPlayerId?: string,
  ): void {
    if (!this._connected || !this.transport) return;
    this.transport.send({
      type: 'interference',
      fromPlayerId: this.localPlayerId,
      ...(targetPlayerId !== undefined ? { targetPlayerId } : {}),
      kind,
      durationMs,
    });
  }

  public sendEmote(glyph: string, label?: string): void {
    if (!this._connected || !this.transport) return;
    this.transport.send({
      type: 'emote',
      playerId: this.localPlayerId,
      glyph,
      ...(label !== undefined ? { label } : {}),
      sentAtMs: Date.now(),
    });
  }

  public sendFinished(stats: ScoreStats, songTimeMs = 0): void {
    if (!this._connected || !this.transport) return;
    const compactStats: ScoreStats = { ...stats, judgedRecords: [] };
    this.broadcastScore(compactStats, songTimeMs, true, true);
    this.transport.send({
      type: 'playerFinished',
      playerId: this.localPlayerId,
      stats: compactStats,
    });
    this.notify();
  }

  public abortMatch(reason = 'host_aborted'): void {
    if (!this._connected || !this.transport) return;
    this.transport.send({ type: 'abortMatch', reason });
  }

  public resetMatchScores(emit = true): void {
    const now = Date.now();
    const mode = this._matchConfig?.mode ?? 'duel';
    this._players = this._players.map((p) => ({
      ...p,
      songTimeMs: 0,
      stats: createEmptyScoreStats(mode),
      finished: false,
      updatedAtMs: now,
    }));
    this.lastScoreSentMs = 0;
    const local = this._players.find((p) => p.playerId === this.localPlayerId);
    if (local) {
      this.syncLocalToTransport(local);
    }
    if (emit) {
      this.notify();
    }
  }

  public getSyncedNowMs(): number {
    const offset = this.transport?.getEstimatedClockOffsetMs() ?? 0;
    return Math.round(Date.now() + offset);
  }

  public getLocalStartDelayMs(startAtServerTimeMs: number): number {
    return Math.max(0, startAtServerTimeMs - this.getSyncedNowMs());
  }

  public subscribe(listener: MultiplayerSessionListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onEvent(listener: (event: SyncEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  public dispose(): void {
    this.listeners.clear();
    this.eventListeners.clear();
    void this.disconnect();
  }

  private ensureLocalSnapshot(): PlayerScoreSnapshot {
    let local = this._players.find((p) => p.playerId === this.localPlayerId);
    if (!local) {
      local = createEmptyPlayerSnapshot(this.localPlayerId, this._displayName);
      local.ready = this._localReady;
      this._players.push(local);
      this._players.sort((a, b) => a.playerId.localeCompare(b.playerId));
    }
    return local;
  }

  private syncLocalToTransport(local: PlayerScoreSnapshot): void {
    if (this.transport instanceof BroadcastChannelTransport) {
      this.transport.updateLocalSnapshot(local);
    }
  }

  private readRttMs(): number {
    if (
      this.transport instanceof BroadcastChannelTransport ||
      this.transport instanceof WebSocketTransport
    ) {
      return this.transport.getLastRttMs();
    }
    return 0;
  }

  private teardownTransport(): void {
    if (this.unsubscribeTransport) {
      this.unsubscribeTransport();
      this.unsubscribeTransport = null;
    }
    this.transport = null;
  }

  private handleSyncEvent(event: SyncEvent): void {
    switch (event.type) {
      case 'roomState': {
        const hadPeers = this._players.length;
        this._roomId = event.roomId || this._roomId;
        this._hostId = event.hostId;
        if (event.chartId) this._chartId = event.chartId;
        this._players = event.players.map(cloneSnapshot);
        const local = this.ensureLocalSnapshot();
        local.ready = this._localReady;
        local.displayName = this._displayName;
        this.syncLocalToTransport(local);
        // Re-share current matchConfig when host sees a newcomer join.
        if (this.isHost && this._matchConfig && this._players.length > hadPeers && this.transport) {
          this.setMatchConfig(this._matchConfig);
          this.dispatchEvent(event);
          return;
        }
        break;
      }
      case 'scoreUpdate': {
        if (event.snapshot.playerId === this.localPlayerId) return;
        const idx = this._players.findIndex((p) => p.playerId === event.snapshot.playerId);
        if (idx >= 0) {
          if (event.snapshot.updatedAtMs >= this._players[idx]!.updatedAtMs) {
            this._players[idx] = cloneSnapshot(event.snapshot);
          }
        } else {
          this._players.push(cloneSnapshot(event.snapshot));
          this._players.sort((a, b) => a.playerId.localeCompare(b.playerId));
        }
        break;
      }
      case 'playerFinished': {
        if (event.playerId === this.localPlayerId) return;
        const target = this._players.find((p) => p.playerId === event.playerId);
        if (target) {
          target.stats = { ...event.stats };
          target.finished = true;
          target.updatedAtMs = Date.now();
        }
        break;
      }
      case 'matchConfig': {
        this._chartId = event.chartId;
        this._matchConfig = {
          chartId: event.chartId,
          mode: event.mode,
          modifiers: [...event.modifiers],
          feihuaChar: event.feihuaChar ?? null,
          synthTrackId: event.synthTrackId,
        };
        break;
      }
      case 'startMatch': {
        this._chartId = event.chartId;
        this.resetMatchScores(false);
        break;
      }
      case 'interference': {
        if (
          event.fromPlayerId === this.localPlayerId ||
          (event.targetPlayerId !== undefined && event.targetPlayerId !== this.localPlayerId)
        ) {
          return;
        }
        break;
      }
      case 'duelClaim': {
        if (event.playerId === this.localPlayerId) return;
        break;
      }
      case 'abortMatch': {
        if (this.transport && !this.transport.isConnected()) {
          this._connected = false;
          this._error = event.reason;
        }
        break;
      }
      case 'clockPing':
      case 'clockPong':
      case 'emote':
        break;
    }

    this.dispatchEvent(event);
  }

  private dispatchEvent(event: SyncEvent): void {
    this.callbacks.onSyncEvent?.(event);
    switch (event.type) {
      case 'startMatch':
        this.callbacks.onStartMatch?.(event);
        break;
      case 'duelClaim':
        this.callbacks.onDuelClaim?.(event);
        break;
      case 'interference':
        this.callbacks.onInterference?.(event);
        break;
      case 'emote':
        this.callbacks.onEmote?.(event);
        break;
      case 'matchConfig':
        this.callbacks.onMatchConfig?.(event);
        break;
      case 'abortMatch':
        this.callbacks.onAbortMatch?.(event);
        break;
      default:
        break;
    }
    for (const listener of this.eventListeners) {
      listener(event);
    }
    this.notify(event);
  }

  private notify(event?: SyncEvent): void {
    const state = this.getState();
    this.callbacks.onStateChange?.(state);
    for (const listener of this.listeners) {
      listener(state, event);
    }
  }
}
