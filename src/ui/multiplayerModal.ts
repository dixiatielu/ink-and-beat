import type { PlayerScoreSnapshot } from '../engine';

export type MultiplayerTransportKind = 'broadcast' | 'websocket';

export interface MultiplayerConnectRequest {
  displayName: string;
  roomId: string;
  transport: MultiplayerTransportKind;
  wsUrl?: string;
}

export interface MultiplayerRoomPlayer {
  playerId: string;
  displayName: string;
  ready: boolean;
  isHost?: boolean;
  isLocal?: boolean;
  pingMs?: number | null;
  clockOffsetMs?: number | null;
  finished?: boolean;
  score?: number;
}

export interface MultiplayerModalState {
  connected: boolean;
  connecting?: boolean;
  roomId: string;
  hostId?: string | null;
  localPlayerId?: string | null;
  isHost: boolean;
  localReady: boolean;
  transport?: MultiplayerTransportKind;
  wsUrl?: string;
  clockOffsetMs?: number | null;
  players: readonly (MultiplayerRoomPlayer | PlayerScoreSnapshot)[];
  chartTitle?: string;
  error?: string | null;
  statusNote?: string | null;
}

export interface MultiplayerModalCallbacks {
  onConnect: (request: MultiplayerConnectRequest) => void | Promise<void>;
  onDisconnect: () => void | Promise<void>;
  onToggleReady: () => void;
  onStartMatch: () => void;
  onClose?: () => void;
}

const ROOM_PREFIX_CHARS = ['墨', '风', '月', '霜', '刃', '竹', '云', '雪', '兰', '诗'] as const;
const ROOM_ALPHANUM = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateRoomCode(): string {
  const prefix = ROOM_PREFIX_CHARS[Math.floor(Math.random() * ROOM_PREFIX_CHARS.length)];
  let suffix = '';
  for (let i = 0; i < 3; i++) {
    suffix += ROOM_ALPHANUM[Math.floor(Math.random() * ROOM_ALPHANUM.length)];
  }
  return `${prefix}${suffix}`;
}

function generateDefaultName(): string {
  const num = 10 + Math.floor(Math.random() * 89);
  return `墨客${num}`;
}

function isRoomPlayer(
  p: MultiplayerRoomPlayer | PlayerScoreSnapshot,
): p is MultiplayerRoomPlayer {
  return !('stats' in p);
}

function formatOffsetMs(ms: number | null | undefined): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return null;
  const rounded = Math.round(ms);
  return rounded > 0 ? `+${rounded} ms` : `${rounded} ms`;
}

function stripOuterBookBrackets(title: string): string {
  let out = title.trim();
  while (out.startsWith('《') && out.endsWith('》')) {
    out = out.slice(1, -1).trim();
  }
  return out;
}

export class MultiplayerModal {
  public readonly el: HTMLElement;

  private readonly callbacks: MultiplayerModalCallbacks;
  private transport: MultiplayerTransportKind = 'broadcast';
  private openState = false;
  private state: MultiplayerModalState = {
    connected: false,
    connecting: false,
    roomId: '',
    isHost: false,
    localReady: false,
    players: [],
  };

  private readonly statusPillEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly nameInput: HTMLInputElement;
  private readonly roomInput: HTMLInputElement;
  private readonly genRoomBtn: HTMLButtonElement;
  private readonly transportBroadcastBtn: HTMLButtonElement;
  private readonly transportWsBtn: HTMLButtonElement;
  private readonly wsRowEl: HTMLElement;
  private readonly wsInput: HTMLInputElement;
  private readonly rosterCountEl: HTMLElement;
  private readonly clockBadgeEl: HTMLElement;
  private readonly rosterListEl: HTMLElement;
  private readonly soloNoteEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly joinBtn: HTMLButtonElement;
  private readonly leaveBtn: HTMLButtonElement;
  private readonly readyBtn: HTMLButtonElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly dismissBtn: HTMLButtonElement;

  constructor(callbacks: MultiplayerModalCallbacks, initialDisplayName?: string) {
    this.callbacks = callbacks;

    this.el = document.createElement('div');
    this.el.className = 'modal-overlay mp-modal';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-modal', 'true');
    this.el.setAttribute('aria-label', '斗诗联机对战');
    this.el.hidden = true;

    this.el.innerHTML = `
      <div class="editorial-card modal-card mp-card">
        <span class="card-corners" aria-hidden="true"></span>

        <header class="modal-header">
          <div class="modal-header-main">
            <span class="modal-kicker">DUEL LOBBY · 斗诗联机</span>
            <div class="mp-title-row">
              <h2 class="modal-title">斗诗对战</h2>
              <span class="mp-status-pill" data-role="status-pill">未连接</span>
            </div>
          </div>
          <button type="button" class="modal-close-btn" data-role="close" aria-label="关闭">×</button>
        </header>

        <div class="mp-form">
          <div class="mp-field-grid">
            <div class="mp-field">
              <label class="mp-label" for="mp-name-input">昵称 / 雅号</label>
              <input
                id="mp-name-input"
                class="mp-input"
                type="text"
                maxlength="16"
                placeholder="墨客"
                autocomplete="off"
                data-role="name-input"
              />
            </div>

            <div class="mp-field">
              <label class="mp-label" for="mp-room-input">房间号</label>
              <div class="mp-room-row">
                <input
                  id="mp-room-input"
                  class="mp-input mp-input--room"
                  type="text"
                  maxlength="12"
                  placeholder="例如 墨7K2"
                  autocomplete="off"
                  spellcheck="false"
                  data-role="room-input"
                />
                <button type="button" class="btn btn--compact mp-gen-btn" data-role="gen-room" title="生成随机 4 位房间号">随机</button>
              </div>
            </div>
          </div>

          <div class="mp-field">
            <span class="mp-label">联机通道</span>
            <div class="mp-transport-grid" role="group" aria-label="联机传输方式">
              <button type="button" class="mp-transport-btn is-active" data-transport="broadcast" aria-pressed="true">
                <span class="mp-transport-title">本机同屏 / 跨标签页</span>
                <span class="mp-transport-sub">BroadcastChannel · 零服务器</span>
              </button>
              <button type="button" class="mp-transport-btn" data-transport="websocket" aria-pressed="false">
                <span class="mp-transport-title">WebSocket 服务器</span>
                <span class="mp-transport-sub">自定义局域网 / 远程地址</span>
              </button>
            </div>
          </div>

          <div class="mp-field" data-role="ws-row" hidden>
            <label class="mp-label" for="mp-ws-input">WebSocket 地址</label>
            <input
              id="mp-ws-input"
              class="mp-input mp-input--mono"
              type="url"
              placeholder="ws://localhost:8787"
              autocomplete="off"
              spellcheck="false"
              data-role="ws-input"
            />
          </div>
        </div>

        <p class="mp-tip">
          提示：在浏览器打开第二个相同页面标签页，保持「跨标签页」并输入相同房间号，即可零配置测试实时斗诗同步与墨污干扰。
        </p>

        <div class="mp-roster-box">
          <div class="mp-roster-head">
            <span class="mp-roster-title" data-role="roster-count">房间成员 (0)</span>
            <span class="mp-clock-badge" data-role="clock-badge" hidden></span>
          </div>
          <div class="mp-roster-list" data-role="roster-list"></div>
          <p class="mp-solo-note" data-role="solo-note" hidden>
            当前仅 1 人在房：可等待对手加入，房主也可直接点击「开始斗诗」进行单人练手。
          </p>
        </div>

        <div class="inline-error mp-error" data-role="error" role="alert" hidden></div>

        <footer class="modal-footer mp-footer">
          <button type="button" class="btn btn--ghost btn--compact" data-role="dismiss">关闭</button>
          <button type="button" class="btn btn--ghost btn--compact" data-role="leave" hidden>离开</button>
          <div class="modal-footer-right">
            <button type="button" class="btn btn--primary btn--compact" data-role="join">加入房间</button>
            <button type="button" class="btn btn--compact" data-role="ready" hidden>准备</button>
            <button type="button" class="btn btn--primary btn--compact" data-role="start" hidden>开始斗诗</button>
          </div>
        </footer>
      </div>
    `;

    this.statusPillEl = this.query<HTMLElement>('[data-role="status-pill"]');
    this.closeBtn = this.query<HTMLButtonElement>('[data-role="close"]');
    this.nameInput = this.query<HTMLInputElement>('[data-role="name-input"]');
    this.roomInput = this.query<HTMLInputElement>('[data-role="room-input"]');
    this.genRoomBtn = this.query<HTMLButtonElement>('[data-role="gen-room"]');
    this.transportBroadcastBtn = this.query<HTMLButtonElement>('[data-transport="broadcast"]');
    this.transportWsBtn = this.query<HTMLButtonElement>('[data-transport="websocket"]');
    this.wsRowEl = this.query<HTMLElement>('[data-role="ws-row"]');
    this.wsInput = this.query<HTMLInputElement>('[data-role="ws-input"]');
    this.rosterCountEl = this.query<HTMLElement>('[data-role="roster-count"]');
    this.clockBadgeEl = this.query<HTMLElement>('[data-role="clock-badge"]');
    this.rosterListEl = this.query<HTMLElement>('[data-role="roster-list"]');
    this.soloNoteEl = this.query<HTMLElement>('[data-role="solo-note"]');
    this.errorEl = this.query<HTMLElement>('[data-role="error"]');
    this.joinBtn = this.query<HTMLButtonElement>('[data-role="join"]');
    this.leaveBtn = this.query<HTMLButtonElement>('[data-role="leave"]');
    this.readyBtn = this.query<HTMLButtonElement>('[data-role="ready"]');
    this.startBtn = this.query<HTMLButtonElement>('[data-role="start"]');
    this.dismissBtn = this.query<HTMLButtonElement>('[data-role="dismiss"]');

    this.nameInput.value = initialDisplayName?.trim() || generateDefaultName();
    this.roomInput.value = generateRoomCode();
    this.wsInput.value = 'ws://localhost:8787';

    this.bindEvents();
    this.render();
  }

  private bindEvents(): void {
    // Prevent typing in inputs from bubbling to global game shortcuts (except Escape to close)
    for (const input of [this.nameInput, this.roomInput, this.wsInput]) {
      input.addEventListener('keydown', (event) => {
        if (event.code === 'Escape') return;
        event.stopPropagation();
        if (event.key === 'Enter' && !this.state.connected && !this.state.connecting) {
          this.submitConnect();
        }
      });
      input.addEventListener('keyup', (event) => event.stopPropagation());
    }

    this.genRoomBtn.addEventListener('click', () => {
      if (this.state.connected || this.state.connecting) return;
      this.roomInput.value = generateRoomCode();
      this.setError(null);
    });

    this.transportBroadcastBtn.addEventListener('click', () => this.setTransport('broadcast'));
    this.transportWsBtn.addEventListener('click', () => this.setTransport('websocket'));

    this.joinBtn.addEventListener('click', () => this.submitConnect());
    this.leaveBtn.addEventListener('click', () => {
      this.leaveBtn.blur();
      void this.callbacks.onDisconnect();
    });
    this.readyBtn.addEventListener('click', () => {
      this.readyBtn.blur();
      this.callbacks.onToggleReady();
    });
    this.startBtn.addEventListener('click', () => {
      this.startBtn.blur();
      this.callbacks.onStartMatch();
    });

    this.closeBtn.addEventListener('click', () => this.close());
    this.dismissBtn.addEventListener('click', () => this.close());
    this.el.addEventListener('click', (event) => {
      if (event.target === this.el) {
        this.close();
      }
    });
  }

  private setTransport(kind: MultiplayerTransportKind): void {
    if (this.state.connected || this.state.connecting) return;
    this.transport = kind;
    this.setError(null);
    this.renderTransportUI();
  }

  private renderTransportUI(): void {
    const isBc = this.transport === 'broadcast';
    this.transportBroadcastBtn.classList.toggle('is-active', isBc);
    this.transportBroadcastBtn.setAttribute('aria-pressed', String(isBc));
    this.transportWsBtn.classList.toggle('is-active', !isBc);
    this.transportWsBtn.setAttribute('aria-pressed', String(!isBc));
    this.wsRowEl.hidden = isBc;
  }

  private submitConnect(): void {
    const displayName = this.nameInput.value.trim() || generateDefaultName();
    this.nameInput.value = displayName;

    let roomId = this.roomInput.value.trim().toUpperCase();
    if (!roomId) {
      roomId = generateRoomCode();
      this.roomInput.value = roomId;
    }

    let wsUrl: string | undefined;
    if (this.transport === 'websocket') {
      wsUrl = this.wsInput.value.trim();
      if (!wsUrl || (!wsUrl.startsWith('ws://') && !wsUrl.startsWith('wss://'))) {
        this.setError('请输入有效的 WebSocket 地址（以 ws:// 或 wss:// 开头）。');
        this.wsInput.focus();
        return;
      }
    }

    this.setError(null);
    void this.callbacks.onConnect({
      displayName,
      roomId,
      transport: this.transport,
      wsUrl,
    });
  }

  private readonly handleWindowKeyDown = (event: KeyboardEvent): void => {
    if (!this.openState) return;
    if (event.code === 'Escape' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  };

  public open(initialState?: MultiplayerModalState): void {
    if (initialState) {
      this.updateState(initialState);
    }
    this.openState = true;
    this.el.hidden = false;
    window.addEventListener('keydown', this.handleWindowKeyDown, true);
  }

  public close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.el.hidden = true;
    window.removeEventListener('keydown', this.handleWindowKeyDown, true);
    this.callbacks.onClose?.();
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public updateState(next: MultiplayerModalState): void {
    this.state = { ...next, players: [...next.players] };
    if (next.roomId && next.roomId.trim().length > 0) {
      this.roomInput.value = next.roomId.trim();
    }
    if (next.transport) {
      this.transport = next.transport;
    }
    if (next.wsUrl !== undefined) {
      this.wsInput.value = next.wsUrl;
    }
    this.render();
  }

  public setError(message: string | null): void {
    this.state = { ...this.state, error: message };
    if (!message) {
      this.errorEl.hidden = true;
      this.errorEl.textContent = '';
    } else {
      this.errorEl.classList.remove('is-warning');
      this.errorEl.setAttribute('role', 'alert');
      this.errorEl.textContent = message;
      this.errorEl.hidden = false;
    }
  }

  private render(): void {
    const { connected, connecting, isHost, localReady, players } = this.state;
    const locked = connected || Boolean(connecting);

    this.statusPillEl.classList.toggle('is-online', connected);
    this.statusPillEl.classList.toggle('is-connecting', !connected && Boolean(connecting));
    if (connected) {
      this.statusPillEl.textContent = this.state.roomId
        ? `已连接 · ${this.state.roomId}`
        : '已连接';
    } else if (connecting) {
      this.statusPillEl.textContent = '连接中…';
    } else {
      this.statusPillEl.textContent = '未连接';
    }

    this.nameInput.disabled = locked;
    this.roomInput.disabled = locked;
    this.genRoomBtn.disabled = locked;
    this.transportBroadcastBtn.disabled = locked;
    this.transportWsBtn.disabled = locked;
    this.wsInput.disabled = locked;
    this.renderTransportUI();

    const offsetLabel = formatOffsetMs(this.state.clockOffsetMs);
    if (connected && offsetLabel !== null) {
      this.clockBadgeEl.textContent = `时钟偏移 ${offsetLabel}`;
      this.clockBadgeEl.hidden = false;
    } else {
      this.clockBadgeEl.hidden = true;
    }

    const cleanTitle = this.state.chartTitle ? stripOuterBookBrackets(this.state.chartTitle) : '';
    const titleSuffix = cleanTitle ? ` · 《${cleanTitle}》` : '';
    this.rosterCountEl.textContent = `房间成员 (${players.length})${titleSuffix}`;

    this.rosterListEl.replaceChildren();
    if (!connected && players.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mp-roster-empty';
      empty.textContent = connecting
        ? '正在建立房间连接…'
        : '尚未加入房间，输入房间号或点击「随机」创建对局。';
      this.rosterListEl.appendChild(empty);
    } else if (players.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mp-roster-empty';
      empty.textContent = '正在同步房间成员…';
      this.rosterListEl.appendChild(empty);
    } else {
      for (const raw of players) {
        this.rosterListEl.appendChild(this.createPlayerRow(raw));
      }
    }

    this.soloNoteEl.hidden = !(connected && players.length <= 1);

    if (this.state.error) {
      this.errorEl.classList.remove('is-warning');
      this.errorEl.setAttribute('role', 'alert');
      this.errorEl.textContent = this.state.error;
      this.errorEl.hidden = false;
    } else if (this.state.statusNote) {
      this.errorEl.classList.add('is-warning');
      this.errorEl.setAttribute('role', 'status');
      this.errorEl.textContent = this.state.statusNote;
      this.errorEl.hidden = false;
    } else {
      this.errorEl.hidden = true;
      this.errorEl.textContent = '';
    }

    // Footer buttons
    this.dismissBtn.hidden = connected;
    this.leaveBtn.hidden = !connected;
    this.joinBtn.hidden = connected;
    this.joinBtn.disabled = Boolean(connecting);
    this.joinBtn.textContent = connecting ? '加入中…' : '加入房间';

    this.readyBtn.hidden = !connected;
    this.readyBtn.textContent = localReady ? '取消准备' : '准备';
    this.readyBtn.classList.toggle('is-ready', localReady);

    const hasPeer = players.some((p) => {
      const isLocal = isRoomPlayer(p)
        ? Boolean(p.isLocal) || p.playerId === this.state.localPlayerId
        : p.playerId === this.state.localPlayerId;
      return !isLocal;
    });
    const canStart = connected && isHost && !connecting && (localReady || hasPeer || players.length <= 1);
    this.startBtn.hidden = !(connected && isHost);
    this.startBtn.disabled = !canStart;
    this.startBtn.textContent = players.length <= 1 ? '开始斗诗（练手）' : '开始斗诗';
  }

  private createPlayerRow(raw: MultiplayerRoomPlayer | PlayerScoreSnapshot): HTMLElement {
    const row = document.createElement('div');
    row.className = 'mp-player-row';

    const roomPlayer = isRoomPlayer(raw);
    const isLocal = roomPlayer
      ? Boolean(raw.isLocal) || raw.playerId === this.state.localPlayerId
      : raw.playerId === this.state.localPlayerId;
    const isHost = roomPlayer
      ? Boolean(raw.isHost) || raw.playerId === this.state.hostId
      : raw.playerId === this.state.hostId;
    const pingMs = roomPlayer ? raw.pingMs : null;
    const offsetMs = roomPlayer ? raw.clockOffsetMs : null;

    if (isLocal) row.classList.add('is-local');

    const left = document.createElement('div');
    left.className = 'mp-player-info';

    const name = document.createElement('span');
    name.className = 'mp-player-name';
    name.textContent = raw.displayName || '匿名墨客';
    left.appendChild(name);

    if (isLocal) {
      const me = document.createElement('span');
      me.className = 'mp-badge mp-badge--me';
      me.textContent = '我';
      left.appendChild(me);
    }
    if (isHost) {
      const host = document.createElement('span');
      host.className = 'mp-badge mp-badge--host';
      host.textContent = '房主';
      left.appendChild(host);
    }

    const right = document.createElement('div');
    right.className = 'mp-player-meta';

    const netParts: string[] = [];
    if (typeof pingMs === 'number' && Number.isFinite(pingMs)) {
      netParts.push(`${Math.max(0, Math.round(pingMs))} ms`);
    }
    const offStr = formatOffsetMs(offsetMs);
    if (offStr !== null) {
      netParts.push(`Δ${offStr}`);
    }
    if (netParts.length > 0) {
      const net = document.createElement('span');
      net.className = 'mp-player-ping';
      net.textContent = netParts.join(' · ');
      right.appendChild(net);
    }

    const ready = document.createElement('span');
    ready.className = 'mp-ready-pill';
    ready.classList.toggle('is-ready', raw.ready);
    ready.textContent = raw.ready ? '已准备 ✓' : '未准备';
    right.appendChild(ready);

    row.append(left, right);
    return row;
  }

  public dispose(): void {
    this.openState = false;
    window.removeEventListener('keydown', this.handleWindowKeyDown, true);
  }

  private query<T extends Element>(selector: string): T {
    const node = this.el.querySelector<T>(selector);
    if (!node) {
      throw new Error(`MultiplayerModal missing element: ${selector}`);
    }
    return node;
  }
}
