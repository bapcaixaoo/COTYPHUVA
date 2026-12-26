import type { FairLogEntry } from './fair';

export type Phase =
  | 'preRoll'
  | 'awaitBuy'
  | 'awaitUpgrade'
  | 'awaitFestival'
  | 'awaitAirport'
  | 'awaitDemolish'
  | 'awaitBlackout'
  | 'awaitForcedGift'
  | 'awaitForcedSell'
  | 'awaitDebt'
  | 'auction'
  | 'gameOver';

export const TARGET_SELECT_SECONDS = 22;

export type WinKind = 'monopoly3' | 'hotels6' | 'beaches4' | 'bankrupt' | 'time';
export type TokenKey = 'fox' | 'duck' | 'panda' | 'penguin';
export type DeckKind = 'chance' | 'chest';

export const PLAYER_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6'];
export const TOKENS: TokenKey[] = ['fox', 'duck', 'panda', 'penguin'];
export const TOKEN_NAMES: Record<TokenKey, string> = {
  fox: 'Cáo Cam',
  duck: 'Vịt Vàng',
  panda: 'Gấu Trúc',
  penguin: 'Cánh Cụt',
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
  rentFreeCards: number;
  bankrupt: boolean;
  connected: boolean;
}

export interface PropState {
  owner: string | null;
  /** 0-4 nhà, 5 = khách sạn */
  houses: number;
  mortgaged: boolean;
  /** ô đang mở Lễ Hội (×2 tiền thuê) */
  festival: boolean;
  /** số vòng của CHỦ NHÀ còn bị cúp điện (0 = bình thường, 1..3 = miễn tiền thuê) */
  blackoutTurns: number;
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
  startMoney: 2000,
  turnSeconds: 60,
  auction: false,
  timeLimitMin: 0,
};

export interface LogEntry {
  t: number;
  text: string;
  kind?: 'info' | 'money' | 'card' | 'jail' | 'trade' | 'warn' | 'win' | 'corner';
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
  pendingCell: number | null;
  decks: Record<DeckKind, number[]>;
  lastCard: LastCard | null;
  debts: Debt[];
  trade: Trade | null;
  tradeCounter: number;
  auction: Auction | null;
  log: LogEntry[];
  turnNo: number;
  winner: string | null;
  winKind: WinKind | null;
  endReason: string | null;
  options: GameOptions;
  startedAt: number;
  endsAt: number | null;
  turnDeadline: number | null;
  /** tổng thời gian của đồng hồ lượt hiện tại (giây) để UI vẽ đúng thanh tiến trình */
  turnDurationSec: number;
  /** server khoá tạm đồng hồ lượt trong khi client phát hiệu ứng (tối đa 16s) */
  animLockUntil: number | null;
  fair: { commit: string; clientSeed: string; count: number; recent: FairLogEntry[] };
}

export type Action =
  | { type: 'roll' }
  | { type: 'buy'; level?: 0 | 1 | 2 | 3 }
  | { type: 'upgrade'; level: 1 | 2 | 3 | 4 | 5 }
  | { type: 'decline' }
  | { type: 'chooseFestival'; cell: number }
  | { type: 'chooseAirport'; cell: number }
  | { type: 'chooseDemolish'; cell: number }
  | { type: 'chooseBlackout'; cell: number }
  | { type: 'chooseForcedGift'; cell: number; to?: string }
  | { type: 'chooseForcedSell'; cell: number }
  | { type: 'sellProperty'; cell: number }
  | { type: 'giftProperty'; cell: number; to: string }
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
  | { type: 'dice'; playerId: string; d: [number, number] }
  | { type: 'move'; playerId: string; from: number; to: number; steps: number; mode: 'walk' | 'jump' | 'fly'; passedGo?: boolean }
  | { type: 'passGo'; playerId: string; amount: number }
  | { type: 'card'; deck: DeckKind; text: string; playerId: string }
  | {
      type: 'corner';
      corner: 'startGift' | 'jail' | 'festival' | 'airport';
      playerId: string;
      giftKind?: 'cash' | 'upgrade' | 'rentFree' | 'festival';
      cell?: number;
      amount?: number;
      label?: string;
    }
  | { type: 'festivalSet'; playerId: string; cell: number }
  | { type: 'rentFreeUsed'; playerId: string; cell: number; saved: number }
  | { type: 'demolish'; byPlayerId: string; ownerId: string; cell: number; prevHouses: number; houses: number }
  | { type: 'blackoutSet'; byPlayerId: string; ownerId: string; cell: number; turns: number }
  | { type: 'blackoutTick'; ownerId: string; cell: number; turnsLeft: number }
  | { type: 'blackoutSkipRent'; playerId: string; ownerId: string; cell: number; saved: number }
  | { type: 'giftProperty'; fromId: string; toId: string; cell: number; forced: boolean }
  | { type: 'sellProperty'; playerId: string; cell: number; amount: number; forced: boolean }
  | { type: 'money'; playerId: string; delta: number; reason?: string; fromId?: string; toId?: string; cell?: number }
  | { type: 'buy'; playerId: string; cell: number; level: number }
  | { type: 'build'; cell: number; houses: number }
  | { type: 'sell'; cell: number; houses: number }
  | { type: 'mortgage'; cell: number; mortgaged: boolean }
  | { type: 'jail'; playerId: string }
  | { type: 'freed'; playerId: string }
  | { type: 'bankrupt'; playerId: string }
  | { type: 'trade'; status: 'proposed' | 'accepted' | 'rejected' | 'cancelled' | 'expired' }
  | { type: 'auction'; status: 'start' | 'bid' | 'end'; cell: number }
  | { type: 'nearWin'; playerId: string; label: string }
  | { type: 'turnChange'; nextPlayerId: string; turnNo: number; extraRoll?: boolean }
  | { type: 'gameOver'; winner: string | null; winKind: WinKind; reason: string };

export interface Rng {
  draw(purpose: FairLogEntry['purpose'], ranges: number[], label: (values: number[]) => string): number[];
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  events: GameEvent[];
}
