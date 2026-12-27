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
export type TokenKey =
  | 'fox'
  | 'duck'
  | 'panda'
  | 'penguin'
  | 'cat'
  | 'dog'
  | 'bunny'
  | 'axolotl'
  | 'dragon'
  | 'unicorn'
  | 'tiger'
  | 'koala'
  | 'parrot'
  | 'crab';
export type DeckKind = 'chance' | 'chest';

export type ColorId = 'coral' | 'ocean' | 'saffron' | 'royal' | 'teal' | 'peach' | 'tangerine' | 'forest';

export interface PlayerColorOption {
  id: ColorId;
  name: string;
  hex: string;
  edge: string;
}

export const PLAYER_COLOR_CATALOG: readonly PlayerColorOption[] = [
  { id: 'coral', name: 'Đỏ San Hô', hex: '#E63946', edge: '#991B1B' },
  { id: 'ocean', name: 'Xanh Biển', hex: '#0077B6', edge: '#075985' },
  { id: 'saffron', name: 'Vàng Nghệ', hex: '#F59E0B', edge: '#92400E' },
  { id: 'royal', name: 'Tím Hoàng Gia', hex: '#7C3AED', edge: '#4C1D95' },
  { id: 'teal', name: 'Xanh Ngọc', hex: '#0D9488', edge: '#115E59' },
  { id: 'peach', name: 'Hồng Đào', hex: '#EC4899', edge: '#9D174D' },
  { id: 'tangerine', name: 'Cam Rực', hex: '#EA580C', edge: '#9A3412' },
  { id: 'forest', name: 'Xanh Lá Đậm', hex: '#15803D', edge: '#14532D' },
] as const;

export const PLAYER_COLORS: string[] = PLAYER_COLOR_CATALOG.map((c) => c.hex);

export function resolveAllowedColor(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return undefined;
  const byId = PLAYER_COLOR_CATALOG.find((c) => c.id === trimmed);
  if (byId) return byId.hex;
  const byHex = PLAYER_COLOR_CATALOG.find((c) => c.hex.toLowerCase() === trimmed);
  return byHex?.hex;
}

export function getColorOptionByHex(hex?: string): PlayerColorOption {
  const norm = (hex ?? '').trim().toLowerCase();
  return PLAYER_COLOR_CATALOG.find((c) => c.hex.toLowerCase() === norm) ?? PLAYER_COLOR_CATALOG[0];
}

export interface PetInfo {
  id: TokenKey;
  name: string;
  shortTag: string;
  desc: string;
  modelPath: string;
  bg: string;
  edge: string;
}

export const PET_CATALOG: readonly PetInfo[] = [
  { id: 'fox', name: 'Cáo Cam', shortTag: 'CÁO', desc: 'Nhanh nhẹn, tinh quái săn đất đẹp', modelPath: '/assets/kenney/animals/animal-fox.glb', bg: '#ffedd5', edge: '#c2410c' },
  { id: 'duck', name: 'Vịt Vàng', shortTag: 'VỊT', desc: 'Đáng yêu nhưng chốt kèo cực gắt', modelPath: '/assets/kenney/animals/animal-chick.glb', bg: '#fef9c3', edge: '#a16207' },
  { id: 'panda', name: 'Gấu Trúc', shortTag: 'GẤU', desc: 'Trầm tĩnh tích lũy xây Khách Sạn', modelPath: '/assets/kenney/animals/animal-panda.glb', bg: '#d1fae5', edge: '#047857' },
  { id: 'penguin', name: 'Cánh Cụt', shortTag: 'CỤT', desc: 'Lạnh lùng lướt sóng thu tiền thuê', modelPath: '/assets/kenney/animals/animal-penguin.glb', bg: '#dbeafe', edge: '#1d4ed8' },
  { id: 'cat', name: 'Mèo Mướp', shortTag: 'MÈO', desc: 'Mềm mại nhưng rất giỏi mặc cả', modelPath: '/assets/kenney/animals/animal-cat.glb', bg: '#fce7f3', edge: '#be185d' },
  { id: 'dog', name: 'Cún Cưng', shortTag: 'CÚN', desc: 'Trung thành giữ trọn dãy đất màu', modelPath: '/assets/kenney/animals/animal-dog.glb', bg: '#fef3c7', edge: '#b45309' },
  { id: 'bunny', name: 'Thỏ Trắng', shortTag: 'THỎ', desc: 'Bật nhảy nhẹ nhàng qua ô thu thuế', modelPath: '/assets/kenney/animals/animal-bunny.glb', bg: '#f3e8ff', edge: '#7e22ce' },
  { id: 'axolotl', name: 'Axolotl', shortTag: 'AXO', desc: 'Thủy quái hồng dễ thương vùng biển', modelPath: '/assets/kenney/animals/animal-axolotl.glb', bg: '#ffe4e6', edge: '#be123c' },
  { id: 'dragon', name: 'Rồng Nhỏ', shortTag: 'RỒNG', desc: 'Hơi thở tỷ phú thống trị bản đồ', modelPath: '/assets/kenney/animals/animal-dragon.glb', bg: '#dcfce7', edge: '#15803d' },
  { id: 'unicorn', name: 'Kỳ Lân', shortTag: 'LÂN', desc: 'Lấp lánh may mắn rút thẻ Khí Vận', modelPath: '/assets/kenney/animals/animal-unicorn.glb', bg: '#fae8ff', edge: '#a21caf' },
  { id: 'tiger', name: 'Hổ Con', shortTag: 'HỔ', desc: 'Mạnh mẽ mở rộng đế chế nhà đất', modelPath: '/assets/kenney/animals/animal-tiger.glb', bg: '#ffedd5', edge: '#c2410c' },
  { id: 'koala', name: 'Gấu Koala', shortTag: 'KOA', desc: 'Ôm chặt Bãi Biển không chịu buông', modelPath: '/assets/kenney/animals/animal-koala.glb', bg: '#e2e8f0', edge: '#475569' },
  { id: 'parrot', name: 'Vẹt Biển', shortTag: 'VẸT', desc: 'Rực rỡ sắc màu bay khắp Sân Bay', modelPath: '/assets/kenney/animals/animal-parrot.glb', bg: '#cffafe', edge: '#0e7490' },
  { id: 'crab', name: 'Cua Đỏ', shortTag: 'CUA', desc: 'Chúa đảo Bãi Biển, kẹp chặt ví đối thủ', modelPath: '/assets/kenney/animals/animal-crab.glb', bg: '#fee2e2', edge: '#b91c1c' },
] as const;

export const TOKENS: TokenKey[] = PET_CATALOG.map((p) => p.id);
export const TOKEN_NAMES: Record<TokenKey, string> = PET_CATALOG.reduce(
  (acc, p) => {
    acc[p.id] = p.name;
    return acc;
  },
  {} as Record<TokenKey, string>,
);

export function getPetById(id?: string): PetInfo {
  return PET_CATALOG.find((p) => p.id === id) ?? PET_CATALOG[0];
}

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
  /** server khoá tạm đồng hồ lượt trong khi client phát hiệu ứng (tối đa 26s) */
  animLockUntil: number | null;
  /** các ô nhà đã được nâng cấp/xây trong lượt hiện tại (khóa cứng tối đa +1 cấp/lượt) */
  upgradedCellsThisTurn: number[];
}

export type Action =
  | { type: 'roll' }
  | { type: 'buy'; level?: 0 | 1 }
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
  | { type: 'vipTax'; playerId: string; cell: number; amount: number; baseValue: number }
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
  /** Trả về mảng số nguyên đồng đều với out[i] ∈ [0, ranges[i]). */
  nextInts(ranges: number[]): number[];
}

export interface ActionResult {
  ok: boolean;
  error?: string;
  events: GameEvent[];
}
