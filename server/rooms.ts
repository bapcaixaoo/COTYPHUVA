// Quản lý phòng chơi PvP (1v1, mở rộng tối đa 4 người) – tối ưu cho Render Free (0.1 CPU, 512 MB RAM)
import crypto from 'node:crypto';
import {
  actorId,
  applyAction,
  createGame,
  endByTime,
  isTargetSelectPhase,
  tick,
  timeoutAction,
  type NewPlayer,
} from '../shared/engine';
import type { FairReveal } from '../shared/fair';
import {
  EMOTE_KEYS,
  MAX_PLAYERS,
  type AnimDonePayload,
  type ChatMessage,
  type ChatSendPayload,
  type CreateRoomPayload,
  type EmoteKey,
  type JoinResult,
  type JoinRoomPayload,
  type LobbySeat,
  type RoomSnapshot,
  type RoomStatus,
  type SessionInfo,
  type UpdatePlayerPayload,
} from '../shared/protocol';
import {
  DEFAULT_OPTIONS,
  PLAYER_COLORS,
  TARGET_SELECT_SECONDS,
  TOKENS,
  resolveAllowedColor,
  type Action,
  type GameEvent,
  type GameOptions,
  type GameState,
  type TokenKey,
} from '../shared/types';
import { FairRng, newClientSeed, newServerSeed } from './fairRng';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_ID_RE = /^[A-Z0-9_-]{3,16}$/;
const MAX_ROOMS = 200;
const CHAT_MAX_HISTORY = 60;
const CHAT_MAX_LEN = 120;
const CHAT_COOLDOWN_MS = 600;
const LOBBY_DISCONNECT_GRACE_MS = 30_000;
const TICK_INTERVAL_MS = 1_000;
const SWEEP_INTERVAL_MS = 60_000;
const EMPTY_IDLE_TTL_MS = 90_000;
const FINISHED_EMPTY_TTL_MS = 15_000;
const FINISHED_STALE_TTL_MS = 5 * 60_000;
const IDLE_ROOM_TTL_MS = 25 * 60_000;

interface SeatInternal extends LobbySeat {
  socketId: string | null;
  sessionToken: string | null;
  disconnectTimer: NodeJS.Timeout | null;
}

interface RoomInternal {
  roomId: string;
  status: RoomStatus;
  hostId: string | null;
  options: GameOptions;
  seats: SeatInternal[];
  spectators: Set<string>;
  game: GameState | null;
  rng: FairRng | null;
  reveal: FairReveal | null;
  chat: ChatMessage[];
  tickTimer: NodeJS.Timeout | null;
  finishedEmptyTimer: NodeJS.Timeout | null;
  animLockSeq: number;
  lastActivityAt: number;
  emptySince: number | null;
  finishedAt: number | null;
}

interface SocketBinding {
  roomId: string;
  playerId: string | null;
  spectator: boolean;
}

export interface RoomManagerCallbacks {
  onState: (roomId: string, snapshot: RoomSnapshot) => void;
  onEvents: (roomId: string, seq: number, events: GameEvent[]) => void;
  onChat: (roomId: string, message: ChatMessage) => void;
  onReveal: (roomId: string, reveal: FairReveal) => void;
  onRoomClosed?: (roomId: string, reason: string) => void;
}

export type OpResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

function generateRoomId(): string {
  let out = '';
  for (let i = 0; i < 6; i++) out += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)];
  return out;
}

export function normalizeRoomId(raw: string | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const id = raw.trim().toUpperCase();
  return ROOM_ID_RE.test(id) ? id : null;
}

function sanitizeName(raw: string | undefined, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t]/g, ' ').trim().slice(0, 20);
  return cleaned || fallback;
}

function sanitizeSeedPart(raw: string | undefined): string {
  if (typeof raw !== 'string') return newClientSeed();
  const cleaned = raw.replace(/[|\r\n\t]/g, '').trim().slice(0, 32);
  return cleaned || newClientSeed();
}

function sanitizeOptions(base: GameOptions, patch?: Partial<GameOptions>): GameOptions {
  if (!patch || typeof patch !== 'object') return { ...base };
  const startMoney = Number(patch.startMoney ?? base.startMoney);
  const turnSeconds = Number(patch.turnSeconds ?? base.turnSeconds);
  const timeLimitMin = Number(patch.timeLimitMin ?? base.timeLimitMin);
  return {
    startMoney: Number.isFinite(startMoney) ? Math.min(5000, Math.max(500, Math.round(startMoney / 50) * 50)) : base.startMoney,
    turnSeconds: Number.isFinite(turnSeconds) ? Math.min(180, Math.max(0, Math.round(turnSeconds))) : base.turnSeconds,
    auction: typeof patch.auction === 'boolean' ? patch.auction : base.auction,
    timeLimitMin: Number.isFinite(timeLimitMin) ? Math.min(120, Math.max(0, Math.round(timeLimitMin))) : base.timeLimitMin,
  };
}

function isTokenKey(v: unknown): v is TokenKey {
  return typeof v === 'string' && (TOKENS as string[]).includes(v);
}

function isEmoteKey(v: unknown): v is EmoteKey {
  return typeof v === 'string' && (EMOTE_KEYS as readonly string[]).includes(v);
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomInternal>();
  private readonly sockets = new Map<string, SocketBinding>();
  private readonly lastChatAt = new Map<string, number>();
  private readonly sweepTimer: NodeJS.Timeout;

  constructor(private readonly cb: RoomManagerCallbacks) {
    this.sweepTimer = setInterval(() => this.sweepIdleRooms(), SWEEP_INTERVAL_MS);
    this.sweepTimer.unref();
  }

  stats() {
    let playing = 0;
    let lobby = 0;
    let finished = 0;
    for (const r of this.rooms.values()) {
      if (r.status === 'playing') playing++;
      else if (r.status === 'lobby') lobby++;
      else finished++;
    }
    return { total: this.rooms.size, lobby, playing, finished };
  }

  getRoomInfo(rawRoomId: string) {
    const roomId = normalizeRoomId(rawRoomId);
    if (!roomId) return null;
    const room = this.rooms.get(roomId);
    if (!room) return { exists: false as const, roomId, maxPlayers: MAX_PLAYERS };
    return {
      exists: true as const,
      roomId: room.roomId,
      status: room.status,
      playerCount: room.seats.length,
      maxPlayers: MAX_PLAYERS,
    };
  }

  socketRoomId(socketId: string): string | null {
    return this.sockets.get(socketId)?.roomId ?? null;
  }

  private uniqueRoomId(): string {
    for (let i = 0; i < 20; i++) {
      const id = generateRoomId();
      if (!this.rooms.has(id)) return id;
    }
    return 'R' + crypto.randomBytes(4).toString('hex').toUpperCase();
  }

  private createEmptyRoom(roomId: string, options?: Partial<GameOptions>): RoomInternal {
    const room: RoomInternal = {
      roomId,
      status: 'lobby',
      hostId: null,
      options: sanitizeOptions(DEFAULT_OPTIONS, options),
      seats: [],
      spectators: new Set(),
      game: null,
      rng: null,
      reveal: null,
      chat: [],
      tickTimer: null,
      finishedEmptyTimer: null,
      animLockSeq: 0,
      lastActivityAt: Date.now(),
      emptySince: null,
      finishedAt: null,
    };
    this.rooms.set(roomId, room);
    return room;
  }

  private firstFreeColor(room: RoomInternal, preferred?: string): string {
    const used = new Set(room.seats.map((s) => s.color.toLowerCase()));
    const resolved = resolveAllowedColor(preferred);
    if (resolved && !used.has(resolved.toLowerCase())) return resolved;
    return PLAYER_COLORS.find((c) => !used.has(c.toLowerCase())) ?? PLAYER_COLORS[room.seats.length % PLAYER_COLORS.length];
  }

  private firstFreeToken(room: RoomInternal, preferred?: TokenKey): TokenKey {
    if (preferred && isTokenKey(preferred)) return preferred;
    const used = new Set(room.seats.map((s) => s.token));
    return TOKENS.find((t) => !used.has(t)) ?? TOKENS[room.seats.length % TOKENS.length];
  }

  private addHumanSeat(
    room: RoomInternal,
    socketId: string,
    opts: { name?: string; token?: TokenKey; color?: string; clientSeedPart?: string },
  ): SeatInternal {
    const id = 'p_' + crypto.randomBytes(4).toString('hex');
    const isHost = room.hostId === null;
    if (isHost) room.hostId = id;
    const seat: SeatInternal = {
      id,
      name: sanitizeName(opts.name, `Người chơi ${room.seats.length + 1}`),
      color: this.firstFreeColor(room, opts.color),
      token: this.firstFreeToken(room, opts.token),
      ready: false,
      connected: true,
      isHost,
      clientSeedPart: sanitizeSeedPart(opts.clientSeedPart),
      socketId,
      sessionToken: crypto.randomBytes(16).toString('hex'),
      disconnectTimer: null,
    };
    room.seats.push(seat);
    this.sockets.set(socketId, { roomId: room.roomId, playerId: seat.id, spectator: false });
    return seat;
  }

  private ensureHost(room: RoomInternal) {
    if (room.hostId && room.seats.some((s) => s.id === room.hostId)) {
      for (const s of room.seats) s.isHost = s.id === room.hostId;
      return;
    }
    const next = room.seats.find((s) => s.connected) ?? room.seats[0] ?? null;
    room.hostId = next?.id ?? null;
    for (const s of room.seats) s.isHost = s.id === room.hostId;
  }

  private snapshotOf(room: RoomInternal): RoomSnapshot {
    const seats: LobbySeat[] = room.seats.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      token: s.token,
      ready: s.ready,
      connected: s.connected,
      isHost: s.id === room.hostId,
      clientSeedPart: s.clientSeedPart,
    }));
    return {
      roomId: room.roomId,
      status: room.status,
      hostId: room.hostId,
      options: { ...room.options },
      seats,
      game: room.game,
      reveal: room.reveal,
      chat: room.chat,
    };
  }

  private emitState(room: RoomInternal) {
    this.cb.onState(room.roomId, this.snapshotOf(room));
  }

  private detachSocketFromCurrentRoom(socketId: string) {
    const binding = this.sockets.get(socketId);
    if (!binding) return;
    this.handleDisconnect(socketId);
  }

  private sessionFor(room: RoomInternal, seat: SeatInternal): SessionInfo {
    return {
      roomId: room.roomId,
      playerId: seat.id,
      sessionToken: seat.sessionToken,
      spectator: false,
    };
  }

  createRoom(socketId: string, payload: CreateRoomPayload = {}): OpResult<JoinResult> {
    this.detachSocketFromCurrentRoom(socketId);
    if (this.rooms.size >= MAX_ROOMS) {
      this.sweepIdleRooms();
      if (this.rooms.size >= MAX_ROOMS) {
        return { ok: false, error: 'Máy chủ đang đầy phòng, vui lòng thử lại sau ít phút' };
      }
    }

    let roomId: string;
    if (payload.roomId) {
      const norm = normalizeRoomId(payload.roomId);
      if (!norm) return { ok: false, error: 'Mã phòng không hợp lệ (3–16 ký tự chữ/số)' };
      if (this.rooms.has(norm)) return { ok: false, error: 'Mã phòng đã tồn tại' };
      roomId = norm;
    } else {
      roomId = this.uniqueRoomId();
    }

    const room = this.createEmptyRoom(roomId, payload.options);
    const host = this.addHumanSeat(room, socketId, {
      name: payload.name,
      token: isTokenKey(payload.token) ? payload.token : undefined,
      color: payload.color,
      clientSeedPart: payload.clientSeedPart,
    });

    room.lastActivityAt = Date.now();
    const snapshot = this.snapshotOf(room);
    this.cb.onState(room.roomId, snapshot);
    return { ok: true, data: { session: this.sessionFor(room, host), snapshot } };
  }

  joinRoom(socketId: string, payload: JoinRoomPayload): OpResult<JoinResult> {
    const roomId = normalizeRoomId(payload?.roomId);
    if (!roomId) return { ok: false, error: 'Mã phòng không hợp lệ' };

    const existingBinding = this.sockets.get(socketId);
    if (existingBinding && existingBinding.roomId !== roomId) {
      this.detachSocketFromCurrentRoom(socketId);
    }

    let room = this.rooms.get(roomId);
    if (!room) {
      if (payload.createIfMissing === false) return { ok: false, error: 'Không tìm thấy phòng này' };
      if (this.rooms.size >= MAX_ROOMS) {
        this.sweepIdleRooms();
        if (this.rooms.size >= MAX_ROOMS) {
          return { ok: false, error: 'Máy chủ đang đầy phòng, vui lòng thử lại sau ít phút' };
        }
      }
      room = this.createEmptyRoom(roomId);
    }

    room.lastActivityAt = Date.now();

    // 1) Reconnect bằng sessionToken
    if (payload.sessionToken) {
      const seat = room.seats.find((s) => s.sessionToken === payload.sessionToken);
      if (seat) {
        if (seat.socketId && seat.socketId !== socketId) {
          this.sockets.delete(seat.socketId);
        }
        if (seat.disconnectTimer) {
          clearTimeout(seat.disconnectTimer);
          seat.disconnectTimer = null;
        }
        seat.socketId = socketId;
        seat.connected = true;
        if (payload.name && room.status === 'lobby') seat.name = sanitizeName(payload.name, seat.name);
        if (room.game) {
          const gp = room.game.players.find((p) => p.id === seat.id);
          if (gp) gp.connected = true;
        }
        room.spectators.delete(socketId);
        this.markRoomOccupied(room);
        this.sockets.set(socketId, { roomId: room.roomId, playerId: seat.id, spectator: false });
        const snapshot = this.snapshotOf(room);
        this.cb.onState(room.roomId, snapshot);
        return { ok: true, data: { session: this.sessionFor(room, seat), snapshot } };
      }
    }

    // 2) Socket đang gắn đúng ghế hiện tại
    const sameSeat = room.seats.find((s) => s.socketId === socketId);
    if (sameSeat) {
      const snapshot = this.snapshotOf(room);
      return { ok: true, data: { session: this.sessionFor(room, sameSeat), snapshot } };
    }

    // 3) Vào ghế trống ở lobby
    if (room.status === 'lobby' && room.seats.length < MAX_PLAYERS) {
      this.markRoomOccupied(room);
      const seat = this.addHumanSeat(room, socketId, {
        name: payload.name,
        token: isTokenKey(payload.token) ? payload.token : undefined,
        color: payload.color,
        clientSeedPart: payload.clientSeedPart,
      });
      const snapshot = this.snapshotOf(room);
      this.cb.onState(room.roomId, snapshot);
      return { ok: true, data: { session: this.sessionFor(room, seat), snapshot } };
    }

    // 4) Phòng đã bắt đầu / kết thúc / đầy -> khán giả
    this.markRoomOccupied(room);
    room.spectators.add(socketId);
    this.sockets.set(socketId, { roomId: room.roomId, playerId: null, spectator: true });
    const snapshot = this.snapshotOf(room);
    return {
      ok: true,
      data: {
        session: { roomId: room.roomId, playerId: null, sessionToken: null, spectator: true },
        snapshot,
      },
    };
  }

  leaveRoom(socketId: string): OpResult {
    const binding = this.sockets.get(socketId);
    if (!binding) return { ok: true, data: undefined };
    this.sockets.delete(socketId);
    this.lastChatAt.delete(socketId);

    const room = this.rooms.get(binding.roomId);
    if (!room) return { ok: true, data: undefined };
    room.lastActivityAt = Date.now();

    if (binding.spectator || !binding.playerId) {
      room.spectators.delete(socketId);
      return { ok: true, data: undefined };
    }

    const idx = room.seats.findIndex((s) => s.id === binding.playerId);
    if (idx < 0) return { ok: true, data: undefined };
    const seat = room.seats[idx];
    if (seat.disconnectTimer) {
      clearTimeout(seat.disconnectTimer);
      seat.disconnectTimer = null;
    }

    if (room.status === 'lobby') {
      room.seats.splice(idx, 1);
      this.ensureHost(room);
      if (room.seats.length === 0) this.destroyRoom(room.roomId);
      else this.emitState(room);
      return { ok: true, data: undefined };
    }

    // Đang chơi hoặc đã kết thúc: giữ ghế để có thể quay lại; nếu hết giờ lượt engine sẽ tự xử lý an toàn
    seat.socketId = null;
    seat.connected = false;
    if (room.game) {
      const gp = room.game.players.find((p) => p.id === seat.id);
      if (gp) gp.connected = false;
    }
    this.updateEmptyTracking(room);
    this.emitState(room);
    return { ok: true, data: undefined };
  }

  handleDisconnect(socketId: string) {
    const binding = this.sockets.get(socketId);
    if (!binding) return;
    this.sockets.delete(socketId);
    this.lastChatAt.delete(socketId);

    const room = this.rooms.get(binding.roomId);
    if (!room) return;
    room.lastActivityAt = Date.now();

    if (binding.spectator || !binding.playerId) {
      room.spectators.delete(socketId);
      this.updateEmptyTracking(room);
      return;
    }

    const seat = room.seats.find((s) => s.id === binding.playerId);
    if (!seat || seat.socketId !== socketId) return;

    seat.socketId = null;
    seat.connected = false;
    if (room.game) {
      const gp = room.game.players.find((p) => p.id === seat.id);
      if (gp) gp.connected = false;
    }
    this.updateEmptyTracking(room);
    this.emitState(room);

    if (seat.disconnectTimer) clearTimeout(seat.disconnectTimer);
    if (room.status === 'lobby') {
      seat.disconnectTimer = setTimeout(() => {
        seat.disconnectTimer = null;
        if (room.status !== 'lobby' || seat.connected) return;
        const idx = room.seats.indexOf(seat);
        if (idx >= 0) room.seats.splice(idx, 1);
        this.ensureHost(room);
        if (room.seats.length === 0) this.destroyRoom(room.roomId);
        else this.emitState(room);
      }, LOBBY_DISCONNECT_GRACE_MS);
      seat.disconnectTimer.unref();
    }
  }

  private getSeatContext(socketId: string): { room: RoomInternal; seat: SeatInternal } | null {
    const binding = this.sockets.get(socketId);
    if (!binding || !binding.playerId) return null;
    const room = this.rooms.get(binding.roomId);
    if (!room) return null;
    const seat = room.seats.find((s) => s.id === binding.playerId);
    if (!seat) return null;
    return { room, seat };
  }

  updatePlayer(socketId: string, payload: UpdatePlayerPayload): OpResult {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng' };
    const { room, seat } = ctx;
    if (room.status !== 'lobby') return { ok: false, error: 'Ván đấu đã bắt đầu' };

    if (payload.name !== undefined) seat.name = sanitizeName(payload.name, seat.name);
    if (payload.token !== undefined) {
      if (!isTokenKey(payload.token)) return { ok: false, error: 'Thú cưng không hợp lệ' };
      seat.token = payload.token;
    }
    if (payload.color !== undefined) {
      const resolved = resolveAllowedColor(payload.color);
      if (!resolved) return { ok: false, error: 'Màu đại diện không hợp lệ' };
      const taken = room.seats.some((s) => s.id !== seat.id && s.color.toLowerCase() === resolved.toLowerCase());
      if (taken) return { ok: false, error: 'Màu này đã có người chọn' };
      seat.color = resolved;
    }
    if (typeof payload.ready === 'boolean') seat.ready = payload.ready;
    if (payload.clientSeedPart !== undefined) seat.clientSeedPart = sanitizeSeedPart(payload.clientSeedPart);

    room.lastActivityAt = Date.now();
    this.emitState(room);
    return { ok: true, data: undefined };
  }

  updateOptions(socketId: string, patch: Partial<GameOptions>): OpResult {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng' };
    const { room, seat } = ctx;
    if (room.status !== 'lobby') return { ok: false, error: 'Không thể đổi cài đặt khi đang chơi' };
    if (room.hostId !== seat.id) return { ok: false, error: 'Chỉ chủ phòng được đổi cài đặt' };

    room.options = sanitizeOptions(room.options, patch);
    room.lastActivityAt = Date.now();
    this.emitState(room);
    return { ok: true, data: undefined };
  }

  startGame(socketId: string): OpResult {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng' };
    const { room, seat } = ctx;
    if (room.status !== 'lobby') return { ok: false, error: 'Ván đấu đã bắt đầu' };
    if (room.hostId !== seat.id) return { ok: false, error: 'Chỉ chủ phòng được bắt đầu ván' };
    if (room.seats.length < 2) return { ok: false, error: 'Cần ít nhất 2 người chơi để bắt đầu' };

    this.startRoomGame(room);
    this.emitState(room);
    return { ok: true, data: undefined };
  }

  rematch(socketId: string): OpResult {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng' };
    const { room, seat } = ctx;
    if (room.status !== 'finished') return { ok: false, error: 'Ván đấu chưa kết thúc' };
    if (room.hostId !== seat.id) return { ok: false, error: 'Chỉ chủ phòng được tạo ván mới' };

    this.stopRoomTimers(room);
    room.status = 'lobby';
    room.game = null;
    room.rng = null;
    room.reveal = null;
    room.finishedAt = null;
    room.seats = room.seats.filter((s) => s.connected);
    for (const s of room.seats) s.ready = false;
    this.ensureHost(room);
    room.lastActivityAt = Date.now();
    this.updateEmptyTracking(room);
    this.emitState(room);
    return { ok: true, data: undefined };
  }

  private startRoomGame(room: RoomInternal) {
    this.stopRoomTimers(room);
    const now = Date.now();
    const clientSeed = `${room.roomId}|${room.seats.map((s) => s.clientSeedPart).join('|')}`;
    const rng = new FairRng(newServerSeed(), clientSeed);
    rng.turnRef = () => room.game?.turnNo ?? 1;

    const newPlayers: NewPlayer[] = room.seats.map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      token: s.token,
    }));

    const { state } = createGame(newPlayers, { ...room.options }, rng, { commit: rng.commit, clientSeed }, now);
    for (const s of room.seats) {
      const gp = state.players.find((p) => p.id === s.id);
      if (gp) gp.connected = s.connected;
    }
    state.fair.count = rng.nonce;
    state.fair.recent = rng.log.slice(-15);
    rng.onDraw = () => {
      if (!room.game) return;
      room.game.fair.count = rng.nonce;
      room.game.fair.recent = rng.log.slice(-15);
    };

    room.rng = rng;
    room.game = state;
    room.reveal = null;
    room.status = 'playing';
    room.animLockSeq = 0;
    room.lastActivityAt = now;
    this.resetTurnDeadline(room, now);
    this.startTickLoop(room);
  }

  private estimateAnimLockMs(events: GameEvent[]): number {
    let est = 0;
    let hasAnim = false;
    for (const ev of events) {
      switch (ev.type) {
        case 'dice':
          hasAnim = true;
          est += 2100;
          break;
        case 'move':
          hasAnim = true;
          if (ev.mode === 'walk') est += Math.abs(ev.steps) * 440 + 1100 + (ev.passedGo ? 900 : 0);
          else est += 1600;
          break;
        case 'card':
          hasAnim = true;
          est += 4800;
          break;
        case 'corner':
          hasAnim = true;
          est += 1600;
          break;
        case 'demolish':
        case 'blackoutSet':
        case 'blackoutSkipRent':
        case 'giftProperty':
        case 'sellProperty':
          hasAnim = true;
          est += 1900;
          break;
        case 'buy':
        case 'build':
        case 'festivalSet':
          hasAnim = true;
          est += 700;
          break;
        case 'money':
          hasAnim = true;
          est += 420;
          break;
        case 'nearWin':
          hasAnim = true;
          est += 1000;
          break;
        case 'turnChange':
          hasAnim = true;
          est += 1200;
          break;
        default:
          break;
      }
    }
    if (!hasAnim) return 0;
    // Ngưỡng an toàn động 26 giây để không bao giờ bật đồng hồ sớm khi đi dài 12 bước + đọc thẻ Cơ Hội/Khí Vận
    return Math.min(26_000, Math.max(3_500, est + 2_500));
  }

  private resetTurnDeadline(room: RoomInternal, now: number) {
    const g = room.game;
    if (!g || g.phase === 'gameOver') {
      if (g) g.turnDeadline = null;
      return;
    }
    const actor = actorId(g);
    if (!actor) {
      g.turnDeadline = null;
      return;
    }
    if (isTargetSelectPhase(g.phase)) {
      g.turnDurationSec = TARGET_SELECT_SECONDS;
      g.turnDeadline = now + TARGET_SELECT_SECONDS * 1000;
      return;
    }
    if (g.options.turnSeconds <= 0) {
      g.turnDurationSec = 0;
      g.turnDeadline = null;
      return;
    }
    g.turnDurationSec = g.options.turnSeconds;
    g.turnDeadline = now + g.options.turnSeconds * 1000;
  }

  private finalizeGameIfOver(room: RoomInternal) {
    const g = room.game;
    if (!g || g.phase !== 'gameOver' || room.status === 'finished') return;
    room.status = 'finished';
    room.finishedAt = Date.now();
    this.stopRoomTimers(room);
    if (room.rng) {
      const reveal: FairReveal = {
        serverSeed: room.rng.serverSeed,
        commit: room.rng.commit,
        clientSeed: room.rng.clientSeed,
        log: room.rng.log,
      };
      room.reveal = reveal;
      this.cb.onReveal(room.roomId, reveal);
    }
    this.updateEmptyTracking(room);
  }

  private applyGameAction(room: RoomInternal, playerId: string, action: Action, now: number): OpResult {
    const g = room.game;
    const rng = room.rng;
    if (!g || !rng || room.status !== 'playing') return { ok: false, error: 'Ván đấu chưa diễn ra' };

    const prevActor = actorId(g);
    const prevPhase = g.phase;
    const prevDebtCount = g.debts.length;

    const res = applyAction(g, playerId, action, rng, now);
    if (!res.ok) return { ok: false, error: res.error ?? 'Hành động không hợp lệ' };

    room.lastActivityAt = now;

    if (g.phase === 'gameOver') {
      this.finalizeGameIfOver(room);
    } else {
      const lockMs = this.estimateAnimLockMs(res.events);
      if (lockMs > 0 && g.options.turnSeconds > 0 && actorId(g) !== null) {
        g.animLockUntil = now + lockMs;
        room.animLockSeq = g.seq;
        g.turnDeadline = null;
      } else if (
        actorId(g) !== prevActor ||
        g.phase !== prevPhase ||
        g.debts.length !== prevDebtCount ||
        action.type === 'roll'
      ) {
        g.animLockUntil = null;
        this.resetTurnDeadline(room, now);
      }
    }

    if (res.events.length) this.cb.onEvents(room.roomId, g.seq, res.events);
    this.emitState(room);
    return { ok: true, data: undefined };
  }

  handleAnimDone(socketId: string, payload: AnimDonePayload): void {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return;
    const { room, seat } = ctx;
    const g = room.game;
    if (!g || room.status !== 'playing' || g.animLockUntil === null) return;
    const seq = Number(payload?.seq ?? 0);
    if (!Number.isFinite(seq) || seq < room.animLockSeq) return;

    const actor = actorId(g);
    const actorSeat = actor ? room.seats.find((s) => s.id === actor) : null;
    const actorDisconnected = !actorSeat || !actorSeat.connected;

    if (seat.id === actor || actorDisconnected) {
      g.animLockUntil = null;
      this.resetTurnDeadline(room, Date.now());
      this.emitState(room);
    }
  }

  handleAction(socketId: string, action: Action): OpResult {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return { ok: false, error: 'Bạn không phải người chơi trong phòng' };
    if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
      return { ok: false, error: 'Dữ liệu hành động không hợp lệ' };
    }
    return this.applyGameAction(ctx.room, ctx.seat.id, action, Date.now());
  }

  private startTickLoop(room: RoomInternal) {
    if (room.tickTimer) clearInterval(room.tickTimer);
    room.tickTimer = setInterval(() => this.onRoomTick(room), TICK_INTERVAL_MS);
    room.tickTimer.unref();
  }

  private onRoomTick(room: RoomInternal) {
    const g = room.game;
    if (!g || room.status !== 'playing') {
      this.stopRoomTimers(room);
      return;
    }
    const now = Date.now();

    // 1) Hết giờ ván nhanh
    if (g.endsAt && now >= g.endsAt) {
      const ev = endByTime(g);
      this.finalizeGameIfOver(room);
      if (ev.length) this.cb.onEvents(room.roomId, g.seq, ev);
      this.emitState(room);
      return;
    }

    // 2) Hết hạn đấu giá / giao dịch
    const tickEvents = tick(g, now);
    if (tickEvents) {
      if (g.phase === 'gameOver') this.finalizeGameIfOver(room);
      else this.resetTurnDeadline(room, now);
      if (tickEvents.length) this.cb.onEvents(room.roomId, g.seq, tickEvents);
      this.emitState(room);
      return;
    }

    // 3) Đang khoá tạm đồng hồ trong khi client phát hiệu ứng
    if (g.animLockUntil !== null) {
      if (now >= g.animLockUntil) {
        g.animLockUntil = null;
        this.resetTurnDeadline(room, now);
        this.emitState(room);
      }
      return;
    }

    // 4) Hết giờ lượt
    if (g.turnDeadline && now >= g.turnDeadline) {
      const actor = actorId(g);
      if (!actor) return;
      const auto = timeoutAction(g, actor, (n) => crypto.randomInt(Math.max(1, n)));
      if (auto) {
        const res = this.applyGameAction(room, actor, auto, now);
        if (!res.ok) this.resetTurnDeadline(room, now);
      } else {
        this.resetTurnDeadline(room, now);
      }
    }
  }

  sendChat(socketId: string, payload: ChatSendPayload): OpResult<ChatMessage> {
    const ctx = this.getSeatContext(socketId);
    if (!ctx) return { ok: false, error: 'Bạn chưa ở trong phòng' };
    const { room, seat } = ctx;

    const now = Date.now();
    const prev = this.lastChatAt.get(socketId) ?? 0;
    if (now - prev < CHAT_COOLDOWN_MS) return { ok: false, error: 'Gửi tin hơi nhanh, chờ chút nhé' };

    const rawText = typeof payload?.text === 'string' ? payload.text.replace(/[\r\n\t]/g, ' ').trim().slice(0, CHAT_MAX_LEN) : '';
    const hasEmote = payload?.emote !== undefined && payload.emote !== '';
    if (hasEmote && !isEmoteKey(payload.emote)) return { ok: false, error: 'Biểu cảm không hợp lệ' };
    if (!rawText && !hasEmote) return { ok: false, error: 'Tin nhắn trống' };

    this.lastChatAt.set(socketId, now);
    const msg: ChatMessage = {
      id: crypto.randomBytes(6).toString('hex'),
      fromId: seat.id,
      fromName: seat.name,
      color: seat.color,
      ...(rawText ? { text: rawText } : {}),
      ...(hasEmote ? { emote: payload.emote as EmoteKey } : {}),
      t: now,
    };
    room.chat.push(msg);
    if (room.chat.length > CHAT_MAX_HISTORY) room.chat.splice(0, room.chat.length - CHAT_MAX_HISTORY);
    room.lastActivityAt = now;
    this.cb.onChat(room.roomId, msg);
    return { ok: true, data: msg };
  }

  private markRoomOccupied(room: RoomInternal) {
    room.emptySince = null;
    if (room.finishedEmptyTimer) {
      clearTimeout(room.finishedEmptyTimer);
      room.finishedEmptyTimer = null;
    }
  }

  private updateEmptyTracking(room: RoomInternal) {
    const anyConnected = room.seats.some((s) => s.connected) || room.spectators.size > 0;
    if (anyConnected) {
      this.markRoomOccupied(room);
      return;
    }
    if (room.emptySince === null) room.emptySince = Date.now();
    if (room.status === 'finished' && !room.finishedEmptyTimer) {
      room.finishedEmptyTimer = setTimeout(() => {
        room.finishedEmptyTimer = null;
        const stillEmpty = !room.seats.some((s) => s.connected) && room.spectators.size === 0;
        if (stillEmpty && room.status === 'finished') {
          this.destroyRoom(room.roomId);
        }
      }, FINISHED_EMPTY_TTL_MS);
      room.finishedEmptyTimer.unref();
    }
  }

  private stopRoomTimers(room: RoomInternal) {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
    if (room.finishedEmptyTimer) {
      clearTimeout(room.finishedEmptyTimer);
      room.finishedEmptyTimer = null;
    }
  }

  private destroyRoom(roomId: string, reason?: string) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const hadConnected = room.seats.some((s) => s.connected) || room.spectators.size > 0;
    if (reason && hadConnected) {
      this.cb.onRoomClosed?.(roomId, reason);
    }
    this.stopRoomTimers(room);
    for (const s of room.seats) {
      if (s.disconnectTimer) {
        clearTimeout(s.disconnectTimer);
        s.disconnectTimer = null;
      }
      if (s.socketId) {
        this.sockets.delete(s.socketId);
        this.lastChatAt.delete(s.socketId);
      }
    }
    for (const sid of room.spectators) {
      this.sockets.delete(sid);
      this.lastChatAt.delete(sid);
    }
    room.spectators.clear();
    room.chat.length = 0;
    room.seats.length = 0;
    room.game = null;
    room.rng = null;
    room.reveal = null;
    this.rooms.delete(roomId);
  }

  runGarbageCollection(now = Date.now()): number {
    let removed = 0;
    for (const room of Array.from(this.rooms.values())) {
      const anyConnected = room.seats.some((s) => s.connected) || room.spectators.size > 0;
      if (!anyConnected) {
        if (room.emptySince === null) room.emptySince = room.lastActivityAt;
        const emptyMs = now - room.emptySince;
        const ttl = room.status === 'finished' ? FINISHED_EMPTY_TTL_MS : EMPTY_IDLE_TTL_MS;
        if (emptyMs >= ttl) {
          this.destroyRoom(room.roomId);
          removed++;
        }
        continue;
      }
      if (room.status === 'finished') {
        const finBase = room.finishedAt ?? room.lastActivityAt;
        if (now - finBase >= FINISHED_STALE_TTL_MS) {
          this.destroyRoom(
            room.roomId,
            'Phòng đã tự đóng sau 5 phút kết thúc ván để tối ưu máy chủ.',
          );
          removed++;
        }
        continue;
      }
      if (now - room.lastActivityAt >= IDLE_ROOM_TTL_MS) {
        this.destroyRoom(
          room.roomId,
          'Phòng đã tự đóng do không có hoạt động trong 25 phút.',
        );
        removed++;
      }
    }
    return removed;
  }

  private sweepIdleRooms() {
    this.runGarbageCollection(Date.now());
  }

  shutdown() {
    clearInterval(this.sweepTimer);
    for (const roomId of Array.from(this.rooms.keys())) this.destroyRoom(roomId);
  }
}
