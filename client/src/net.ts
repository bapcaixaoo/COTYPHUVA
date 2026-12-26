import { io, type Socket } from 'socket.io-client';
import type { FairReveal } from '../../shared/fair';
import type {
  Ack,
  ChatMessage,
  ChatSendPayload,
  CreateRoomPayload,
  GameEventsPayload,
  JoinResult,
  JoinRoomPayload,
  RoomSnapshot,
  UpdatePlayerPayload,
} from '../../shared/protocol';
import type { Action, GameOptions } from '../../shared/types';
import { loadRoomSessionToken, saveRoomSessionToken, setUrlRoom, store } from './state';

export interface NetCallbacks {
  onState: (snapshot: RoomSnapshot) => void;
  onEvents: (payload: GameEventsPayload) => void;
  onChat: (msg: ChatMessage) => void;
  onReveal: (reveal: FairReveal) => void;
  onReconnectRoom?: (roomId: string) => void;
}

export class NetClient {
  readonly socket: Socket;
  private wasConnected = false;
  private actionInFlight = false;

  constructor(private readonly cb: NetCallbacks) {
    this.socket = io({
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
    });

    this.socket.on('connect', () => {
      const reconnecting = this.wasConnected;
      this.wasConnected = true;
      store.state.connected = true;
      store.state.connecting = false;
      store.emit('prefs');

      if (reconnecting && store.state.session?.roomId) {
        const roomId = store.state.session.roomId;
        const sessionToken = loadRoomSessionToken(roomId) ?? store.state.session.sessionToken;
        void this.joinRoom({
          roomId,
          sessionToken,
          name: store.state.prefName || undefined,
          createIfMissing: false,
        }).then((res) => {
          if (res.ok) {
            store.toast('Đã kết nối lại phòng chơi!', 'ok');
            this.cb.onReconnectRoom?.(roomId);
          }
        });
      }
    });

    this.socket.on('disconnect', () => {
      store.state.connected = false;
      store.emit('prefs');
    });

    this.socket.on('connect_error', () => {
      store.state.connected = false;
      store.state.connecting = false;
      store.emit('prefs');
    });

    this.socket.on('room:state', (snapshot: RoomSnapshot) => {
      this.cb.onState(snapshot);
    });

    this.socket.on('game:events', (payload: GameEventsPayload) => {
      this.cb.onEvents(payload);
    });

    this.socket.on('chat:message', (msg: ChatMessage) => {
      this.cb.onChat(msg);
    });

    this.socket.on('fair:reveal', (reveal: FairReveal) => {
      this.cb.onReveal(reveal);
    });

    this.socket.on('room:closed', (payload: { roomId?: string; reason?: string }) => {
      const roomId = payload?.roomId ?? store.state.session?.roomId ?? null;
      if (roomId) saveRoomSessionToken(roomId, null);
      store.state.session = null;
      store.state.snapshot = null;
      store.state.selectedCell = null;
      store.state.modal = null;
      store.state.cardBanner = null;
      store.state.gameOverOpenedFor = null;
      setUrlRoom(null);
      store.toast(payload?.reason || 'Phòng đã tự đóng để giải phóng máy chủ.', 'warn', 4500);
      store.emit('all');
    });
  }

  private emitAck<T = undefined>(event: string, payload?: unknown): Promise<Ack<T>> {
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        resolve({ ok: false, error: 'Hết thời gian chờ phản hồi từ máy chủ' });
      }, 10_000);
      const handleAck = (res: Ack<T>) => {
        window.clearTimeout(timer);
        resolve(res ?? { ok: false, error: 'Phản hồi không hợp lệ' });
      };
      if (payload === undefined) {
        this.socket.emit(event, handleAck);
      } else {
        this.socket.emit(event, payload, handleAck);
      }
    });
  }

  async createRoom(payload: CreateRoomPayload): Promise<Ack<JoinResult>> {
    const res = await this.emitAck<JoinResult>('room:create', payload);
    if (res.ok && res.data) {
      this.applyJoin(res.data);
    }
    return res;
  }

  async joinRoom(payload: JoinRoomPayload): Promise<Ack<JoinResult>> {
    const res = await this.emitAck<JoinResult>('room:join', payload);
    if (res.ok && res.data) {
      this.applyJoin(res.data);
    }
    return res;
  }

  async leaveRoom(): Promise<Ack> {
    const prevRoomId = store.state.session?.roomId ?? store.state.snapshot?.roomId ?? null;
    const res = await this.emitAck('room:leave');
    if (prevRoomId) saveRoomSessionToken(prevRoomId, null);
    store.state.session = null;
    store.state.snapshot = null;
    store.state.selectedCell = null;
    store.state.modal = null;
    store.state.cardBanner = null;
    store.state.gameOverOpenedFor = null;
    store.state.homeError = null;
    setUrlRoom(null);
    store.emit('all');
    return res;
  }

  updatePlayer(payload: UpdatePlayerPayload): Promise<Ack> {
    return this.emitAck('lobby:updatePlayer', payload);
  }

  updateOptions(payload: Partial<GameOptions>): Promise<Ack> {
    return this.emitAck('lobby:updateOptions', payload);
  }

  startGame(): Promise<Ack> {
    return this.emitAck('lobby:start');
  }

  rematch(): Promise<Ack> {
    return this.emitAck('room:rematch');
  }

  async sendAction(action: Action): Promise<Ack> {
    if (this.actionInFlight) {
      return { ok: false, error: 'Đang xử lý thao tác trước đó...' };
    }
    this.actionInFlight = true;
    store.state.actionBusy = true;
    try {
      return await this.emitAck('game:action', action);
    } finally {
      this.actionInFlight = false;
      store.state.actionBusy = false;
    }
  }

  sendAnimDone(seq: number): void {
    this.socket.emit('game:animDone', { seq });
  }

  sendChat(payload: ChatSendPayload): Promise<Ack> {
    return this.emitAck('chat:send', payload);
  }

  private applyJoin(data: JoinResult): void {
    store.state.session = data.session;
    store.state.snapshot = data.snapshot;
    store.state.homeError = null;
    store.state.prefillRoomId = data.snapshot.roomId;
    saveRoomSessionToken(data.session.roomId, data.session.sessionToken);
    setUrlRoom(data.snapshot.roomId);
    this.cb.onState(data.snapshot);
  }

  dispose(): void {
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }
}
