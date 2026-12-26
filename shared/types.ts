import type { FairLogEntry, RollPurpose } from './fair';

export type Phase = 'preRoll' | 'awaitBuy' | 'postRoll' | 'auction' | 'gameOver';
export type BotLevel = 'easy' | 'normal' | 'hard';
export type TokenKey = 'taxi' | 'police' | 'race' | 'suv';
export type DeckKind = 'chance' | 'chest';

export const PLAYER_COLORS = ['#e53935', '#1e88e5', '#43a047', '#fbc02d'];
export const TOKENS: TokenKey[] = ['taxi', 'police', 'race', 'suv'];
export const TOKEN_NAMES: Record<TokenKey, string> = {
  taxi: 'Taxi',
  police: 'Cảnh sát',
  race: 'Xe đua',
  suv: 'SUV',
};

export interface PlayerState {
  id: string;
  name: string;
  color: string;
  token: TokenKey;
  money: number;
  position: number;
  inJail: boolean;
  jailTurns: number;
  jailCards: DeckKind[];
  bankrupt: boolean;
  isBot: boolean;
  botLevel?: BotLevel;
  connected: boolean;
  /** đang được bot tạm điều khiển do rớt mạng */
  autopilot: boolean;
}

export interface PropState {
  owner: string | null;
  /** 0-4 nhà, 5 = khách sạn */
  houses: number;
  mortgaged: boolean;
}

export interface Debt {
  debtor: string;
  creditor: string | null; // null = ngân hàng
  amount: number;
  reason: string;
}

export interface TradeBundle {
  money: number;
  props: number[];
  jailCards: number;
}

export interface Trade {
  id: number;
  from: string;
  to: string;
  offer: TradeBundle;
  request: TradeBundle;
  expiresAt: number;
}

export interface Auction {
  cell: number;
  highBid: number;
  highBidder: string | null;
  passed: string[];
  endsAt: number;
}

export interface GameOptions {
  startMoney: number;
  turnSeconds: number;
  auction: boolean;
  /** 0 = tắt; >0 = ván nhanh (phút) */
  timeLimitMin: number;
}

export const DEFAULT_OPTIONS: GameOptions = {
  startMoney: 1500,
  turnSeconds: 60,
  auction: false,
  timeLimitMin: 0,
};

export interface LogEntry {
  t: number;
  text: string;
  kind?: 'info' | 'money' | 'card' | 'jail' | 'trade' | 'warn' | 'win';
}

export interface LastCard {
  deck: DeckKind;
  text: string;
  playerId: string;
  seq: number;
}

export interface GameState {
  seq: number;
  phase: Phase;
  players: PlayerState[];
  current: number;
  props: (PropState | null)[];
  housesLeft: number;
  hotelsLeft: number;
  dice: [number, number] | null;
  doublesCount: number;
  extraRoll: boolean;
  pendingBuy: number | null;
  decks: Record<DeckKind, number[]>;
  lastCard: LastCard | null;
  debts: Debt[];
  trade: Trade | null;
  tradeCounter: number;
  auction: Auction | null;
  log: LogEntry[];
  turnNo: number;
  winner: string | null;
  endReason: string | null;
  options: GameOptions;
  startedAt: number;
  endsAt: number | null;
  turnDeadline: number | null;
  fair: { commit: string; clientSeed: string; count: number; recent: FairLogEntry[] };
}

export type Action =
  | { type: 'roll' }
  | { type: 'buy' }
  | { type: 'decline' }
  | { type: 'endTurn' }
  | { type: 'payJail' }
  | { type: 'useJailCard' }
  | { type: 'build'; cell: number }
  | { type: 'sell'; cell: number }
  | { type: 'mortgage'; cell: number }
  | { type: 'unmortgage'; cell: number }
  | { type: 'bid'; amount: number }
  | { type: 'passAuction' }
  | { type: 'proposeTrade'; to: string; offer: TradeBundle; request: TradeBundle }
  | { type: 'acceptTrade' }
  | { type: 'rejectTrade' }
  | { type: 'cancelTrade' }
  | { type: 'payDebt' }
  | { type: 'bankrupt' }
  | { type: 'resign' };

export type GameEvent =
  | { type: 'dice'; playerId: string; d: [number, number]; purpose?: 'utility' }
  | { type: 'move'; playerId: string; from: number; to: number; steps: number; mode: 'walk' | 'jump' }
  | { type: 'card'; deck: DeckKind; text: string; playerId: string }
  | { type: 'money'; playerId: string; delta: number }
  | { type: 'buy'; playerId: string; cell: number }
  | { type: 'build'; cell: number; houses: number }
  | { type: 'sell'; cell: number; houses: number }
  | { type: 'mortgage'; cell: number; mortgaged: boolean }
  | { type: 'jail'; playerId: string }
  | { type: 'freed'; playerId: string }
  | { type: 'bankrupt'; playerId: string }
  | { type: 'trade'; status: 'proposed' | 'accepted' | 'rejected' | 'cancelled' | 'expired' }
  | { type: 'auction'; status: 'start' | 'bid' | 'end'; cell: number }
  | { type: 'gameOver'; winner: string | null };

export interface Rng {
  draw(purpose: RollPurpose, ranges: number[], label: (values: number[]) => string): number[];
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  events: GameEvent[];
}
