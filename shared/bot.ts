// Bot AI – heuristic theo 3 mức độ
import { BOARD, GROUP_MEMBERS, JAIL_FINE, isOwnable, mortgageValue, unmortgageCost, type ColorGroup } from './board';
import {
  activePlayers,
  canBuild,
  canUnmortgage,
  currentPlayer,
  getPlayer,
  groupHasBuildings,
  liquidationStep,
  ownedBy,
  ownsGroup,
  rentFor,
} from './engine';
import type { Action, BotLevel, GameState, TradeBundle } from './types';

export interface BotMemory {
  /** lượt gần nhất bot đã đề nghị mua ô này */
  triedTrade: Record<number, number>;
}
export const newBotMemory = (): BotMemory => ({ triedTrade: {} });

function reserveFor(s: GameState, level: BotLevel) {
  if (level === 'easy') return 50;
  // tiền thuê lớn nhất có thể phải trả trên bàn
  let maxRent = 0;
  for (let i = 0; i < 40; i++) if (s.props[i]?.owner) maxRent = Math.max(maxRent, rentFor(s, i, 8));
  const base = level === 'hard' ? 120 : 150;
  return Math.min(600, Math.max(base, Math.round(maxRent * (level === 'hard' ? 0.6 : 0.8))));
}

const unownedCount = (s: GameState) => s.props.filter((p) => p && !p.owner).length;

function groupOwnersInfo(s: GameState, group: ColorGroup, me: string) {
  const members = GROUP_MEMBERS[group];
  const mine = members.filter((i) => s.props[i]!.owner === me).length;
  const others = members.filter((i) => s.props[i]!.owner && s.props[i]!.owner !== me);
  return { members, mine, others };
}

/** giá trị chủ quan của một ô đối với `me` */
function cellValue(s: GameState, cell: number, me: string, gaining: boolean) {
  const c = BOARD[cell];
  let v = c.price ?? 0;
  if (s.props[cell]?.mortgaged) v -= mortgageValue(cell) * 0.6;
  if (c.group) {
    const { members, mine } = groupOwnersInfo(s, c.group, me);
    const mineAfter = gaining ? mine + 1 : mine;
    if (gaining && mineAfter === members.length) v *= 2.6; // hoàn thành bộ màu
    else if (!gaining && mine === members.length) v *= 2.6; // phá bộ của mình
    else if (mineAfter >= members.length - 1) v *= 1.3;
  }
  if (c.type === 'station') {
    const n = BOARD.filter((x) => x.type === 'station' && s.props[x.index]?.owner === me).length;
    v *= 1 + 0.25 * n;
  }
  return v;
}

/** đề nghị giao dịch này có làm đối phương có bộ màu không */
function givesMonopoly(s: GameState, recipient: string, props: number[]) {
  const groups = new Set(props.map((i) => BOARD[i].group).filter(Boolean) as ColorGroup[]);
  for (const g of groups) {
    const members = GROUP_MEMBERS[g];
    if (members.every((i) => s.props[i]!.owner === recipient || props.includes(i))) return true;
  }
  return false;
}

export function evaluateTrade(s: GameState, me: string, give: TradeBundle, get: TradeBundle, level: BotLevel) {
  const other = s.trade ? (s.trade.from === me ? s.trade.to : s.trade.from) : '';
  let gain = get.money + get.jailCards * 40;
  for (const i of get.props) gain += cellValue(s, i, me, true);
  let loss = give.money + give.jailCards * 40;
  for (const i of give.props) loss += cellValue(s, i, me, false);
  // không giúp đối thủ hoàn thành bộ màu trừ khi mình cũng hoàn thành
  if (give.props.length && givesMonopoly(s, other, give.props) && !givesMonopoly(s, me, get.props)) loss += 600;
  const me_ = getPlayer(s, me)!;
  if (me_.money - give.money < 50) loss += 200;
  const factor = level === 'easy' ? 1.0 : level === 'normal' ? 1.1 : 1.25;
  return gain >= loss * factor;
}

/** Quyết định hành động tiếp theo cho bot (hoặc null nếu bot không cần làm gì) */
export function botDecide(s: GameState, botId: string, level: BotLevel, mem: BotMemory): Action | null {
  const me = getPlayer(s, botId);
  if (!me || me.bankrupt || s.phase === 'gameOver') return null;

  // phản hồi giao dịch
  if (s.trade && s.trade.to === botId) {
    const ok = evaluateTrade(s, botId, s.trade.request, s.trade.offer, level);
    return { type: ok ? 'acceptTrade' : 'rejectTrade' };
  }

  // trả nợ
  const debt = s.debts[0];
  if (debt) {
    if (debt.debtor === botId) return liquidationStep(s, botId, debt.amount);
    return null;
  }

  // đấu giá
  if (s.phase === 'auction' && s.auction) {
    const au = s.auction;
    if (au.passed.includes(botId) || au.highBidder === botId) return null;
    const value = cellValue(s, au.cell, botId, true);
    const limit = Math.min(me.money - reserveFor(s, level) * 0.5, value * (level === 'easy' ? 0.8 : level === 'normal' ? 1.0 : 1.15));
    const step = au.highBid < 100 ? 10 : 20;
    const next = au.highBid + step;
    if (next <= limit) return { type: 'bid', amount: next };
    return { type: 'passAuction' };
  }

  if (currentPlayer(s).id !== botId) return null;
  const reserve = reserveFor(s, level);

  if (s.phase === 'awaitBuy' && s.pendingBuy != null) {
    const cell = s.pendingBuy;
    const c = BOARD[cell];
    const price = c.price!;
    let want = me.money - price >= reserve;
    if (c.group) {
      const { members, mine, others } = groupOwnersInfo(s, c.group, botId);
      if (mine === members.length - 1 && me.money >= price) want = true; // hoàn thành bộ
      if (level === 'hard' && others.length === members.length - 1 && new Set(others.map((i) => s.props[i]!.owner)).size === 1 && me.money - price >= 30)
        want = true; // chặn đối thủ
    }
    if (level === 'easy' && me.money >= price + 20) want = true;
    if (want && me.money < price) want = false;
    return { type: want ? 'buy' : 'decline' };
  }

  if (s.phase === 'preRoll' || s.phase === 'postRoll') {
    // chuộc đất khi dư dả
    for (const i of ownedBy(s, botId)) {
      if (s.props[i]!.mortgaged && !canUnmortgage(s, botId, i) && me.money - unmortgageCost(i) > reserve + 200)
        return { type: 'unmortgage', cell: i };
    }
    // xây nhà
    if (level !== 'easy' || me.money > 600) {
      const candidates = ownedBy(s, botId)
        .filter((i) => !canBuild(s, botId, i) && me.money - BOARD[i].houseCost! >= reserve)
        .sort((a, b) => s.props[a]!.houses - s.props[b]!.houses || BOARD[b].price! - BOARD[a].price!);
      if (candidates.length) return { type: 'build', cell: candidates[0] };
    }
    // đề nghị mua ô còn thiếu để hoàn thành bộ
    if (s.phase === 'preRoll' && level !== 'easy' && !s.trade) {
      const tr = proposeTradeIdea(s, botId, reserve, mem);
      if (tr) return tr;
    }
  }

  if (s.phase === 'preRoll') {
    if (me.inJail) {
      const early = unownedCount(s) > 8;
      if (me.jailCards.length && early) return { type: 'useJailCard' };
      if (early && me.money - JAIL_FINE > reserve) return { type: 'payJail' };
    }
    return { type: 'roll' };
  }
  if (s.phase === 'postRoll') return { type: 'endTurn' };
  return null;
}

function proposeTradeIdea(s: GameState, botId: string, reserve: number, mem: BotMemory): Action | null {
  const me = getPlayer(s, botId)!;
  for (const g of Object.keys(GROUP_MEMBERS) as ColorGroup[]) {
    const { members, mine, others } = groupOwnersInfo(s, g, botId);
    if (mine !== members.length - 1 || others.length !== 1) continue;
    const cell = others[0];
    const owner = s.props[cell]!.owner!;
    if (groupHasBuildings(s, g) || s.props[cell]!.mortgaged) continue;
    if ((mem.triedTrade[cell] ?? -99) > s.turnNo - 6) continue;
    const price = BOARD[cell].price!;
    const offer = Math.round((price * 1.6) / 10) * 10;
    if (me.money - offer < reserve) continue;
    if (!activePlayers(s).some((p) => p.id === owner)) continue;
    mem.triedTrade[cell] = s.turnNo;
    return {
      type: 'proposeTrade',
      to: owner,
      offer: { money: offer, props: [], jailCards: 0 },
      request: { money: 0, props: [cell], jailCards: 0 },
    };
  }
  return null;
}

export const isOwnableCell = isOwnable;
export const ownsFullGroup = ownsGroup;
