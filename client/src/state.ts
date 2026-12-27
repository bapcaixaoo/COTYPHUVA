import type { BgmStatus } from './bgm';
import type { ChatMessage, RoomSnapshot, SessionInfo } from '../../shared/protocol';
import {
  PLAYER_COLOR_CATALOG,
  TOKENS,
  resolveAllowedColor,
  type DeckKind,
  type TokenKey,
  type WinKind,
} from '../../shared/types';

export type DrawerTab = null | 'chat' | 'log' | 'props';
export type PopoverKind = null | 'audio' | 'settings';
export type ModalKind = null | 'gameover' | 'help' | 'wardrobe';
export type GraphicsMode = 'auto' | 'high' | 'ultra';

export interface VictoryBanner {
  winnerName: string;
  winnerColor: string;
  winnerToken: TokenKey;
  winKind: WinKind;
  titleBadge: string;
  reason: string;
}

export interface ToastItem {
  id: number;
  text: string;
  kind: 'info' | 'ok' | 'err' | 'warn';
}

export interface SpeechBubble {
  id: number;
  playerId: string;
  fromName: string;
  color: string;
  text?: string;
  emote?: string;
  kind?: 'chat' | 'auto';
}

export interface HoveredCellInfo {
  cellIndex: number;
  x: number;
  y: number;
}

export interface CardBanner {
  deck: DeckKind;
  text: string;
  playerName: string;
  flipped: boolean;
  durationMs: number;
  startedAt: number;
}

export interface TurnBanner {
  name: string;
  color: string;
  turnNo: number;
  extraRoll?: boolean;
}

export interface CornerBanner {
  kind:
    | 'startGift'
    | 'jail'
    | 'festival'
    | 'airport'
    | 'nearWin'
    | 'rentFree'
    | 'demolish'
    | 'blackout'
    | 'blackoutFree'
    | 'gift'
    | 'forcedGift'
    | 'sell'
    | 'forcedSell'
    | 'vipTax';
  title: string;
  subtitle: string;
}

export interface AppState {
  connected: boolean;
  connecting: boolean;
  snapshot: RoomSnapshot | null;
  session: SessionInfo | null;
  selectedCell: number | null;
  hoveredCell: HoveredCellInfo | null;
  drawerTab: DrawerTab;
  openPopover: PopoverKind;
  unreadChat: number;
  modal: ModalKind;
  graphicsMode: GraphicsMode;
  autoDegraded: boolean;
  ultraLight: boolean;
  sfxEnabled: boolean;
  sfxVolume: number;
  voiceEnabled: boolean;
  bgmEnabled: boolean;
  bgmVolume: number;
  bgmStatus: BgmStatus;
  bgmTrackTitle: string;
  cardBanner: CardBanner | null;
  turnBanner: TurnBanner | null;
  cornerBanner: CornerBanner | null;
  victoryBanner: VictoryBanner | null;
  copiedLinkAt: number;
  isAnimating: boolean;
  actionBusy: boolean;
  animLabel: string;
  toasts: ToastItem[];
  speechBubbles: SpeechBubble[];
  homeError: string | null;
  prefillRoomId: string;
  prefName: string;
  prefToken: TokenKey;
  prefColor: string;
  expandLobby4: boolean;
  gameOverOpenedFor: number | null;
}

const LS_NAME = 'ctp_name';
const LS_TOKEN = 'ctp_token';
const LS_COLOR = 'ctp_color';
const LS_ULTRA = 'ctp_ultra_light';
const LS_GFX = 'ctp_graphics_mode';
const LS_SFX_ON = 'ctp_sfx_on';
const LS_SFX_VOL = 'ctp_sfx_vol';
const LS_VOICE_ON = 'ctp_voice_on';
const LS_BGM_ON = 'ctp_bgm_on';
const LS_BGM_VOL = 'ctp_bgm_vol';

const VALID_TOKENS: TokenKey[] = [...TOKENS];

function safeGet(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
  } catch {
    // bỏ qua khi bị chặn storage
  }
}

function safeRemove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // bỏ qua
  }
}

function parseBoolDefault(raw: string | null, fallback: boolean): boolean {
  if (raw === '1') return true;
  if (raw === '0') return false;
  return fallback;
}

function parseVolDefault(raw: string | null, fallback: number): number {
  const n = Number(raw);
  if (raw === null || !Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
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

export type UpdateKind =
  | 'all'
  | 'hud'
  | 'chat'
  | 'modal'
  | 'toasts'
  | 'bubbles'
  | 'hover'
  | 'banner'
  | 'prefs'
  | 'popover';
type Listener = (kind: UpdateKind) => void;

const savedToken = safeGet(localStorage, LS_TOKEN) as TokenKey | null;
const savedColor = resolveAllowedColor(safeGet(localStorage, LS_COLOR) ?? undefined);
const savedGfxRaw = safeGet(localStorage, LS_GFX);
const initialGraphicsMode: GraphicsMode =
  savedGfxRaw === 'high' || savedGfxRaw === 'ultra' || savedGfxRaw === 'auto'
    ? savedGfxRaw
    : safeGet(localStorage, LS_ULTRA) === '1'
      ? 'ultra'
      : 'auto';
const initialRoom = parseRoomIdFromPath();

const state: AppState = {
  connected: false,
  connecting: true,
  snapshot: null,
  session: null,
  selectedCell: null,
  hoveredCell: null,
  drawerTab: null,
  openPopover: null,
  unreadChat: 0,
  modal: null,
  graphicsMode: initialGraphicsMode,
  autoDegraded: false,
  ultraLight: initialGraphicsMode === 'ultra',
  sfxEnabled: parseBoolDefault(safeGet(localStorage, LS_SFX_ON), true),
  sfxVolume: parseVolDefault(safeGet(localStorage, LS_SFX_VOL), 68),
  voiceEnabled: parseBoolDefault(safeGet(localStorage, LS_VOICE_ON), true),
  bgmEnabled: parseBoolDefault(safeGet(localStorage, LS_BGM_ON), true),
  bgmVolume: parseVolDefault(safeGet(localStorage, LS_BGM_VOL), 28),
  bgmStatus: 'idle',
  bgmTrackTitle: '',
  cardBanner: null,
  turnBanner: null,
  cornerBanner: null,
  victoryBanner: null,
  copiedLinkAt: 0,
  isAnimating: false,
  actionBusy: false,
  animLabel: '',
  toasts: [],
  speechBubbles: [],
  homeError: null,
  prefillRoomId: initialRoom ?? '',
  prefName: safeGet(localStorage, LS_NAME) ?? '',
  prefToken: savedToken && VALID_TOKENS.includes(savedToken) ? savedToken : 'fox',
  prefColor: savedColor ?? PLAYER_COLOR_CATALOG[0].hex,
  expandLobby4: false,
  gameOverOpenedFor: null,
};

let toastSeq = 0;
let bubbleSeq = 0;
let cardTimer: number | null = null;
let cardFlipTimer: number | null = null;
let cardResolve: (() => void) | null = null;
let turnBannerTimer: number | null = null;
let cornerBannerTimer: number | null = null;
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

  savePrefs(patch: { name?: string; token?: TokenKey; color?: string }): void {
    if (patch.name !== undefined) {
      state.prefName = patch.name.slice(0, 20);
      safeSet(localStorage, LS_NAME, state.prefName);
    }
    if (patch.token !== undefined && VALID_TOKENS.includes(patch.token)) {
      state.prefToken = patch.token;
      safeSet(localStorage, LS_TOKEN, patch.token);
    }
    if (patch.color !== undefined) {
      const resolved = resolveAllowedColor(patch.color);
      if (resolved) {
        state.prefColor = resolved;
        safeSet(localStorage, LS_COLOR, resolved);
      }
    }
  },

  setGraphicsMode(mode: GraphicsMode): boolean {
    state.graphicsMode = mode;
    if (mode !== 'auto') state.autoDegraded = false;
    safeSet(localStorage, LS_GFX, mode);
    const ultra = mode === 'ultra' || (mode === 'auto' && state.autoDegraded);
    state.ultraLight = ultra;
    safeSet(localStorage, LS_ULTRA, ultra ? '1' : '0');
    document.body.classList.toggle('ultra-light', ultra);
    this.emit('prefs');
    return ultra;
  },

  triggerAutoDegrade(): boolean {
    if (state.graphicsMode !== 'auto' || state.autoDegraded) return false;
    state.autoDegraded = true;
    state.ultraLight = true;
    document.body.classList.toggle('ultra-light', true);
    this.emit('prefs');
    return true;
  },

  setUltraLight(on: boolean): void {
    this.setGraphicsMode(on ? 'ultra' : 'high');
  },

  setAudio(patch: {
    sfxEnabled?: boolean;
    sfxVolume?: number;
    voiceEnabled?: boolean;
    bgmEnabled?: boolean;
    bgmVolume?: number;
  }): void {
    if (patch.sfxEnabled !== undefined) {
      state.sfxEnabled = patch.sfxEnabled;
      safeSet(localStorage, LS_SFX_ON, patch.sfxEnabled ? '1' : '0');
    }
    if (patch.sfxVolume !== undefined) {
      state.sfxVolume = Math.max(0, Math.min(100, Math.round(patch.sfxVolume)));
      safeSet(localStorage, LS_SFX_VOL, String(state.sfxVolume));
    }
    if (patch.voiceEnabled !== undefined) {
      state.voiceEnabled = patch.voiceEnabled;
      safeSet(localStorage, LS_VOICE_ON, patch.voiceEnabled ? '1' : '0');
    }
    if (patch.bgmEnabled !== undefined) {
      state.bgmEnabled = patch.bgmEnabled;
      safeSet(localStorage, LS_BGM_ON, patch.bgmEnabled ? '1' : '0');
    }
    if (patch.bgmVolume !== undefined) {
      state.bgmVolume = Math.max(0, Math.min(100, Math.round(patch.bgmVolume)));
      safeSet(localStorage, LS_BGM_VOL, String(state.bgmVolume));
    }
    this.emit('popover');
  },

  setBgmStatus(status: BgmStatus): void {
    if (state.bgmStatus === status) return;
    state.bgmStatus = status;
    if (state.openPopover === 'audio') {
      this.emit('popover');
    }
  },

  setBgmTrackTitle(title: string): void {
    if (state.bgmTrackTitle === title) return;
    state.bgmTrackTitle = title;
    if (state.openPopover === 'audio') {
      this.emit('popover');
    }
  },

  markLinkCopied(): void {
    state.copiedLinkAt = Date.now();
    this.emit('all');
    window.setTimeout(() => {
      if (Date.now() - state.copiedLinkAt >= 2100) {
        state.copiedLinkAt = 0;
        this.emit('all');
      }
    }, 2200);
  },

  setSelectedCell(cell: number | null): void {
    if (state.selectedCell === cell) return;
    state.selectedCell = cell;
    this.emit('hud');
  },

  setHoveredCell(info: HoveredCellInfo | null): void {
    state.hoveredCell = info;
    this.emit('hover');
  },

  setDrawerTab(tab: DrawerTab): void {
    state.drawerTab = state.drawerTab === tab ? null : tab;
    if (state.drawerTab === 'chat') state.unreadChat = 0;
    if (state.drawerTab) state.openPopover = null;
    this.emit('hud');
  },

  closeDrawer(): void {
    if (state.drawerTab === null) return;
    state.drawerTab = null;
    this.emit('hud');
  },

  togglePopover(pop: Exclude<PopoverKind, null>): void {
    state.openPopover = state.openPopover === pop ? null : pop;
    if (state.openPopover) state.drawerTab = null;
    this.emit('popover');
  },

  closePopover(): void {
    if (state.openPopover === null) return;
    state.openPopover = null;
    this.emit('popover');
  },

  setModal(modal: ModalKind): void {
    state.modal = modal;
    if (modal) state.openPopover = null;
    this.emit('modal');
  },

  toast(text: string, kind: ToastItem['kind'] = 'info', ms = 3000): void {
    const id = ++toastSeq;
    state.toasts = [...state.toasts.slice(-2), { id, text, kind }];
    this.emit('toasts');
    window.setTimeout(() => {
      state.toasts = state.toasts.filter((t) => t.id !== id);
      this.emit('toasts');
    }, ms);
  },

  showCardBanner(banner: { deck: DeckKind; text: string; playerName: string }, ms = 3600): Promise<void> {
    if (cardTimer !== null) window.clearTimeout(cardTimer);
    if (cardFlipTimer !== null) window.clearTimeout(cardFlipTimer);
    if (cardResolve) {
      const prev = cardResolve;
      cardResolve = null;
      prev();
    }
    state.cardBanner = { ...banner, flipped: false, durationMs: ms, startedAt: performance.now() };
    this.emit('banner');
    cardFlipTimer = window.setTimeout(() => {
      cardFlipTimer = null;
      if (state.cardBanner) {
        state.cardBanner = { ...state.cardBanner, flipped: true };
        this.emit('banner');
      }
    }, state.ultraLight ? 20 : 100);
    return new Promise((resolve) => {
      cardResolve = resolve;
      cardTimer = window.setTimeout(() => {
        cardTimer = null;
        state.cardBanner = null;
        const done = cardResolve;
        cardResolve = null;
        this.emit('banner');
        done?.();
      }, ms);
    });
  },

  dismissCardBanner(): void {
    if (!state.cardBanner && !cardResolve) return;
    if (cardTimer !== null) {
      window.clearTimeout(cardTimer);
      cardTimer = null;
    }
    if (cardFlipTimer !== null) {
      window.clearTimeout(cardFlipTimer);
      cardFlipTimer = null;
    }
    state.cardBanner = null;
    const done = cardResolve;
    cardResolve = null;
    this.emit('banner');
    done?.();
  },

  showTurnBanner(banner: TurnBanner, ms = 720): void {
    state.turnBanner = banner;
    if (turnBannerTimer !== null) window.clearTimeout(turnBannerTimer);
    this.emit('banner');
    turnBannerTimer = window.setTimeout(() => {
      turnBannerTimer = null;
      state.turnBanner = null;
      this.emit('banner');
    }, ms);
  },

  showCornerBanner(banner: CornerBanner, ms = 1650): void {
    state.cornerBanner = banner;
    if (cornerBannerTimer !== null) window.clearTimeout(cornerBannerTimer);
    this.emit('banner');
    cornerBannerTimer = window.setTimeout(() => {
      cornerBannerTimer = null;
      state.cornerBanner = null;
      this.emit('banner');
    }, ms);
  },

  showVictoryBanner(banner: VictoryBanner): void {
    state.victoryBanner = banner;
    state.turnBanner = null;
    state.cornerBanner = null;
    this.emit('banner');
  },

  clearVictoryBanner(): void {
    if (!state.victoryBanner) return;
    state.victoryBanner = null;
    this.emit('banner');
  },

  pushChat(msg: ChatMessage): void {
    if (state.snapshot) {
      const exists = state.snapshot.chat.some((c) => c.id === msg.id);
      if (!exists) {
        state.snapshot.chat = [...state.snapshot.chat.slice(-39), msg];
      }
    }
    if (state.drawerTab !== 'chat') {
      state.unreadChat++;
    }
    // Bật bong bóng thoại nhỏ cạnh thẻ nhân vật & trên đầu con vật 3D trong 4.5s
    const id = ++bubbleSeq;
    state.speechBubbles = [
      ...state.speechBubbles.filter((b) => b.playerId !== msg.fromId).slice(-3),
      {
        id,
        playerId: msg.fromId,
        fromName: msg.fromName,
        color: msg.color,
        text: msg.text,
        emote: msg.emote,
        kind: 'chat',
      },
    ];
    this.emit('bubbles');
    window.setTimeout(() => {
      state.speechBubbles = state.speechBubbles.filter((b) => b.id !== id);
      this.emit('bubbles');
    }, 4500);
    this.emit('chat');
  },

  pushAutoReaction(playerId: string, kenneyEmote: string, text?: string, ms = 2200): void {
    // Không ghi đè bong bóng chat của người chơi đang hiển thị
    if (state.speechBubbles.some((b) => b.playerId === playerId && b.kind === 'chat')) {
      return;
    }
    const id = ++bubbleSeq;
    state.speechBubbles = [
      ...state.speechBubbles.filter((b) => b.playerId !== playerId).slice(-3),
      {
        id,
        playerId,
        fromName: '',
        color: '#f59e0b',
        emote: kenneyEmote,
        text,
        kind: 'auto',
      },
    ];
    this.emit('bubbles');
    window.setTimeout(() => {
      state.speechBubbles = state.speechBubbles.filter((b) => b.id !== id);
      this.emit('bubbles');
    }, ms);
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

document.body.classList.toggle('ultra-light', state.ultraLight);
