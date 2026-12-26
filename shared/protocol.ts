// Giao thức Socket.IO dùng chung giữa server và client
import type { FairReveal } from './fair';
import type { BotLevel, GameEvent, GameOptions, GameState, TokenKey } from './types';

export type RoomStatus = 'lobby' | 'playing' | 'finished';

export const MAX_PLAYERS = 4;

export const QUICK_CHATS = [
  'Nhanh lên bạn ơi!',
  'Đỏ thế nhờ!',
  'Đau ví quá 😭',
  'Chơi đẹp nhé!',
  'Bán mình ô này đi!',
  'Đúng là tỷ phú!',
  'Thôi xong rồi...',
  'GG! Ván hay quá!',
] as const;

export const EMOTE_KEYS = [
  'grinning_face',
  'face_with_tears_of_joy',
  'fire',
  'thumbs_up',
  'clapping_hands',
  'loudly_crying_face',
  'face_screaming_in_fear',
  'smiling_face_with_sunglasses',
  'smiling_face_with_horns',
  'thinking_face',
  'party_popper',
  'red_heart',
] as const;

export type EmoteKey = (typeof EMOTE_KEYS)[number];

export interface LobbySeat {
  id: string;
  name: string;
  color: string;
  token: TokenKey;
  isBot: boolean;
  botLevel?: BotLevel;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
  clientSeedPart: string;
}

export interface ChatMessage {
  id: string;
  fromId: string;
  fromName: string;
  color: string;
  text?: string;
  emote?: EmoteKey;
  t: number;
}

export interface RoomSnapshot {
  roomId: string;
  status: RoomStatus;
  hostId: string | null;
  options: GameOptions;
  seats: LobbySeat[];
  game: GameState | null;
  reveal: FairReveal | null;
  chat: ChatMessage[];
}

export interface SessionInfo {
  roomId: string;
  playerId: string | null;
  sessionToken: string | null;
  spectator: boolean;
}

export type Ack<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

export interface JoinResult {
  session: SessionInfo;
  snapshot: RoomSnapshot;
}

export interface CreateRoomPayload {
  roomId?: string;
  name?: string;
  token?: TokenKey;
  clientSeedPart?: string;
  options?: Partial<GameOptions>;
  mode?: 'online' | 'bot';
  botLevel?: BotLevel;
  autoStart?: boolean;
}

export interface JoinRoomPayload {
  roomId: string;
  name?: string;
  token?: TokenKey;
  sessionToken?: string | null;
  clientSeedPart?: string;
  createIfMissing?: boolean;
}

export interface UpdatePlayerPayload {
  name?: string;
  token?: TokenKey;
  ready?: boolean;
  clientSeedPart?: string;
}

export interface AddBotPayload {
  level?: BotLevel;
  name?: string;
}

export interface ChatSendPayload {
  text?: string;
  emote?: string;
}

export interface GameEventsPayload {
  roomId: string;
  seq: number;
  events: GameEvent[];
}
