import type { ChatMessage, EmoteKey, RoomSnapshot, SessionInfo } from '../../shared/protocol';
import type { DeckKind, TokenKey } from '../../shared/types';

export type RightTab = 'log' | 'chat' | 'props';
export type ModalKind = null | 'trade' | 'fair' | 'gameover' | 'help';
export type CameraPreset = 'overview' | 'low' | 'top';

export interface ToastItem {
  id: number;
  text: string;
  kind: 'info' | 'ok' | 'err' | 'warn';
}

export interface FloatingEmote {
  id: number;
  fromName: string;
  color: string;
  emote: EmoteKey;
}

export interface CardBanner {
  deck: DeckKind;
  text: string;
  playerName: string;
}

export interface AppState {
  connected: boolean;
  connecting: boolean;
  snapshot: RoomSnapshot | null;
  session: SessionInfo | null;
  selectedCell: number | null;
  rightTab: RightTab;
  unreadChat: number;
  modal: ModalKind;
  tradeTargetId: string | null;
  ultraLight: boolean;
  muted: boolean;
  cameraPreset: CameraPreset;
  cardBanner: CardBanner | null;
  toasts: ToastItem[];
  floatingEmotes: FloatingEmote[];
  homeError: string | null;
  prefillRoomId: string;
  prefName: string;
  prefToken: TokenKey;
  prefSeed: string;
  /** Lưu lại game startedAt đã tự mở modal Game Over để không mở lặp */
  gameOverOpenedFor: number | null;
}

const LS_NAME = 'ctp_name';
const LS_TOKEN = 'ctp_token';
const LS_SEED = 'ctp_seed';
const LS_ULTRA = 'ctp_ultra_light';
const LS_MUTED = 'ctp_muted';

const VALID_TOKENS: TokenKey[] = ['taxi', 'police', 'race', 'suv'];

function safeGet(store: Storage, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store: Storage, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // bỏ qua khi bị chặn storage
  }
}

function safeRemove(store: Storage, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // bỏ qua
  }
}

export function loadRoomSessionToken(roomId: string): string | null {
  return safeGet(sessionStorage, `ctp_session_${roomId.toUpperCase()}`);
}

export function saveRoomSessionToken(roomId: string, token: string | null): void {
  const key = `ctp_session_${roomId.toUpperCase()}`;
  if (token) safeSet(sessionStorage, key, token);
  else safeRemove(sessionStorage, key);
}

export function parseRoomIdFromPath(pathname = window.location.pathname): string | null {
  const m = pathname.match(/^\/r\/([A-Za-z0-9_-]{3,16})\/?$/);
  return m ? m[1].toUpperCase() : null;
}

export function extractRoomIdInput(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/\/r\/([A-Za-z0-9_-]{3,16})/);
  if (urlMatch) return urlMatch[1].toUpperCase();
  return trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 16);
}

export function setUrlRoom(roomId: string | null): void {
  const target = roomId ? `/r/${roomId.toUpperCase()}` : '/';
  if (window.location.pathname !== target) {
    try {
      window.history.replaceState(null, '', target);
    } catch {
      // bỏ qua
    }
  }
}

export type UpdateKind = 'all' | 'hud' | 'chat' | 'modal' | 'toasts' | 'emotes' | 'banner' | 'prefs';
type Listener = (kind: UpdateKind) => void;

const savedToken = safeGet(localStorage, LS_TOKEN) as TokenKey | null;
const initialRoom = parseRoomIdFromPath();

const state: AppState = {
  connected: false,
  connecting: true,
  snapshot: null,
  session: null,
  selectedCell: null,
  rightTab: 'log',
  unreadChat: 0,
  modal: null,
  tradeTargetId: null,
  ultraLight: safeGet(localStorage, LS_ULTRA) === '1',
  muted: safeGet(localStorage, LS_MUTED) === '1',
  cameraPreset: 'overview',
  cardBanner: null,
  toasts: [],
  floatingEmotes: [],
  homeError: null,
  prefillRoomId: initialRoom ?? '',
  prefName: safeGet(localStorage, LS_NAME) ?? '',
  prefToken: savedToken && VALID_TOKENS.includes(savedToken) ? savedToken : 'taxi',
  prefSeed: safeGet(localStorage, LS_SEED) ?? '',
  gameOverOpenedFor: null,
};

let toastSeq = 0;
let emoteSeq = 0;
let cardTimer: number | null = null;
const listeners = new Set<Listener>();

export const store = {
  state,

  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  emit(kind: UpdateKind = 'all'): void {
    for (const fn of listeners) fn(kind);
  },

  savePrefs(patch: { name?: string; token?: TokenKey; seed?: string }): void {
    if (patch.name !== undefined) {
      state.prefName = patch.name.slice(0, 20);
      safeSet(localStorage, LS_NAME, state.prefName);
    }
    if (patch.token !== undefined && VALID_TOKENS.includes(patch.token)) {
      state.prefToken = patch.token;
      safeSet(localStorage, LS_TOKEN, patch.token);
    }
    if (patch.seed !== undefined) {
      state.prefSeed = patch.seed.slice(0, 32);
      safeSet(localStorage, LS_SEED, state.prefSeed);
    }
  },

  setUltraLight(on: boolean): void {
    state.ultraLight = on;
    safeSet(localStorage, LS_ULTRA, on ? '1' : '0');
    document.body.classList.toggle('ultra-light', on);
    this.emit('prefs');
  },

  setMuted(muted: boolean): void {
    state.muted = muted;
    safeSet(localStorage, LS_MUTED, muted ? '1' : '0');
    this.emit('prefs');
  },

  setSelectedCell(cell: number | null): void {
    if (state.selectedCell === cell) return;
    state.selectedCell = cell;
    this.emit('hud');
  },

  setRightTab(tab: RightTab): void {
    state.rightTab = tab;
    if (tab === 'chat') state.unreadChat = 0;
    this.emit('hud');
  },

  setModal(modal: ModalKind, tradeTargetId: string | null = null): void {
    state.modal = modal;
    if (modal === 'trade') state.tradeTargetId = tradeTargetId;
    this.emit('modal');
  },

  toast(text: string, kind: ToastItem['kind'] = 'info', ms = 3200): void {
    const id = ++toastSeq;
    state.toasts = [...state.toasts.slice(-3), { id, text, kind }];
    this.emit('toasts');
    window.setTimeout(() => {
      state.toasts = state.toasts.filter((t) => t.id !== id);
      this.emit('toasts');
    }, ms);
  },

  showCardBanner(banner: CardBanner, ms = 5200): void {
    state.cardBanner = banner;
    if (cardTimer !== null) window.clearTimeout(cardTimer);
    this.emit('banner');
    cardTimer = window.setTimeout(() => {
      cardTimer = null;
      state.cardBanner = null;
      this.emit('banner');
    }, ms);
  },

  pushChat(msg: ChatMessage): void {
    if (state.snapshot) {
      const exists = state.snapshot.chat.some((c) => c.id === msg.id);
      if (!exists) {
        state.snapshot.chat = [...state.snapshot.chat.slice(-49), msg];
      }
    }
    if (state.snapshot?.status === 'playing' && state.rightTab !== 'chat') {
      state.unreadChat++;
    }
    if (msg.emote) {
      const id = ++emoteSeq;
      state.floatingEmotes = [
        ...state.floatingEmotes.slice(-2),
        { id, fromName: msg.fromName, color: msg.color, emote: msg.emote },
      ];
      this.emit('emotes');
      window.setTimeout(() => {
        state.floatingEmotes = state.floatingEmotes.filter((e) => e.id !== id);
        this.emit('emotes');
      }, 3000);
    }
    this.emit('chat');
  },

  myPlayerId(): string | null {
    return state.session?.playerId ?? null;
  },

  isHost(): boolean {
    const myId = this.myPlayerId();
    return Boolean(myId && state.snapshot && state.snapshot.hostId === myId);
  },

  isSpectator(): boolean {
    return Boolean(state.session?.spectator || !state.session?.playerId);
  },
};

// Áp dụng class ban đầu
document.body.classList.toggle('ultra-light', state.ultraLight);
