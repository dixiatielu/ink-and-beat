import type { ChartData, ChartEvent, ChartNote, GameMode, SynthTrackId } from '../chart';
import type { EngineEvent, InterferenceKind, ModifierId, ScoreStats } from './types';

/**
 * Lightweight player score state broadcast across LAN/room sessions.
 */
export interface PlayerScoreSnapshot {
  playerId: string;
  displayName: string;
  songTimeMs: number;
  stats: ScoreStats;
  finished: boolean;
  ready: boolean;
  updatedAtMs: number;
}

/**
 * Synchronization messages exchanged between peers in a multiplayer room.
 */
export type SyncEvent =
  | {
      type: 'roomState';
      roomId: string;
      hostId: string;
      chartId: string;
      players: PlayerScoreSnapshot[];
    }
  | {
      type: 'clockPing';
      clientId: string;
      sentAtMs: number;
    }
  | {
      type: 'clockPong';
      clientId: string;
      sentAtMs: number;
      serverTimeMs: number;
    }
  | {
      type: 'startMatch';
      chartId: string;
      startAtServerTimeMs: number;
    }
  | {
      type: 'scoreUpdate';
      snapshot: PlayerScoreSnapshot;
    }
  | {
      type: 'playerFinished';
      playerId: string;
      stats: ScoreStats;
    }
  | {
      type: 'abortMatch';
      reason: string;
    }
  | {
      type: 'duelClaim';
      playerId: string;
      label: string;
      songTimeMs: number;
      hits: number;
    }
  | {
      type: 'interference';
      fromPlayerId: string;
      targetPlayerId?: string;
      kind: InterferenceKind;
      durationMs: number;
    }
  | {
      type: 'emote';
      playerId: string;
      glyph: string;
      label?: string;
      sentAtMs: number;
    }
  | {
      type: 'matchConfig';
      hostId: string;
      chartId: string;
      mode: GameMode;
      modifiers: ModifierId[];
      feihuaChar?: string | null;
      synthTrackId?: SynthTrackId;
    };

/**
 * Pluggable transport abstraction for future LAN (WebRTC/WebSocket) play.
 */
export interface MultiplayerTransport {
  readonly localPlayerId: string;
  connect(endpoint: string, roomId: string, displayName: string): Promise<void>;
  disconnect(): Promise<void>;
  isConnected(): boolean;
  send(event: SyncEvent): void;
  subscribe(listener: (event: SyncEvent) => void): () => void;
  getEstimatedClockOffsetMs(): number;
}

/**
 * Extension hooks for a future visual chart editor and live preview workflow.
 */
export interface ChartEditorHooks {
  onChartChange?(chart: ChartData): void;
  onSeek?(songTimeMs: number): void;
  onNoteSelect?(noteId: string | null): void;
  onNoteUpsert?(note: ChartNote): void;
  onNoteDelete?(noteId: string): void;
  onEventUpsert?(event: ChartEvent): void;
  onPreviewEvents?(events: readonly EngineEvent[]): void;
}
