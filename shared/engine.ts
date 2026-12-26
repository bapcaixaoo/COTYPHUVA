// Engine luật Cờ Tỷ Phú – thuần logic, chạy trên server (client chỉ dùng các hàm tính toán để hiển thị)
import {
  BOARD,
  GO_SALARY,
  GROUP_MEMBERS,
  JAIL_FINE,
  JAIL_INDEX,
  MAX_HOTELS,
  MAX_HOUSES,
  STATIONS,
  STATION_RENT,
  UTILITIES,
  formatMoney,
  isOwnable,
  mortgageValue,
  unmortgageCost,
  type ColorGroup,
} from './board';
import { CHANCE_CARDS, CHEST_CARDS, type Card } from './cards';
import { shuffleRanges, shuffleWith } from './fair';
import type {
  Action,
  ActionResult,
  DeckKind,
  GameEvent,
  GameOptions,
  GameState,
  PlayerState,
  Rng,
  TradeBundle,
} from './types';

const LOG_MAX = 80;
const DECK_NAMES: Record<DeckKind, string> = { chance: 'Cơ Hội', chest: 'Khí Vận' };
export const TRADE_TIMEOUT_MS = 45_000;
export const AUCTION_FIRST_MS = 15_000;
export const AUCTION_BID_MS = 8_000;

export interface NewPlayer {
  id: string;
  name: string;
  color: string;
  token: PlayerState['token'];
  isBot: boolean;
  botLevel?: PlayerState['botLevel'];
}

// ----------------------------------------------------------------- tiện ích truy vấn

export const getPlayer = (s: GameState, id: string | null | undefined) => s.players.find((p) => p.id === id);
export const currentPlayer = (s: GameState) => s.players[s.current];
export const activePlayers = (s: GameState) => s.players.filter((p) => !p.bankrupt);
const nameOf = (s: GameState, id: string | null) => (id ? (getPlayer(s, id)?.name ?? '?') : 'Ngân hàng');

export function ownsGroup(s: GameState, playerId: string, group: ColorGroup) {
  return GROUP_MEMBERS[group].every((i) => s.props[i]?.owner === playerId);
}

export function groupHasBuildings(s: GameState, group: ColorGroup | undefined) {
  if (!group) return false;
  return GROUP_MEMBERS[group].some((i) => (s.props[i]?.houses ?? 0) > 0);
}

export function ownedBy(s: GameState, playerId: string) {
  return s.props.map((p, i) => (p?.owner === playerId ? i : -1)).filter((i) => i >= 0);
}

export function countBuildings(s: GameState, playerId: string) {
  let houses = 0,
    hotels = 0;
  for (const i of ownedBy(s, playerId)) {
    const h = s.props[i]!.houses;
    if (h === 5) hotels++;
    else houses += h;
  }
  return { houses, hotels };
}

/** tiền thuê hiện tại của ô (khi người khác dừng chân), diceSum dùng cho công ty */
export function rentFor(s: GameState, cell: number, diceSum = 7, opts: { stationX2?: boolean; utility10x?: boolean } = {}) {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!p || !p.owner || p.mortgaged) return 0;
  if (c.type === 'property') {
    if (p.houses > 0) return c.rent![p.houses];
    return c.rent![0] * (ownsGroup(s, p.owner, c.group!) ? 2 : 1);
  }
  if (c.type === 'station') {
    const n = STATIONS.filter((i) => s.props[i]?.owner === p.owner).length;
    return STATION_RENT[n - 1] * (opts.stationX2 ? 2 : 1);
  }
  if (c.type === 'utility') {
    const n = UTILITIES.filter((i) => s.props[i]?.owner === p.owner).length;
    return diceSum * (opts.utility10x || n === 2 ? 10 : 4);
  }
  return 0;
}

/** Tổng số tiền có thể huy động (tiền mặt + bán nhà nửa giá + thế chấp) */
export function liquidationValue(s: GameState, playerId: string) {
  const pl = getPlayer(s, playerId);
  if (!pl) return 0;
  let v = pl.money;
  for (const i of ownedBy(s, playerId)) {
    const p = s.props[i]!;
    const c = BOARD[i];
    if (p.houses > 0) v += Math.floor((c.houseCost! * p.houses) / 2);
    if (!p.mortgaged) v += mortgageValue(i);
  }
  return v;
}

export function netWorth(s: GameState, playerId: string) {
  const pl = getPlayer(s, playerId);
  if (!pl || pl.bankrupt) return 0;
  let v = pl.money;
  for (const i of ownedBy(s, playerId)) {
    const p = s.props[i]!;
    const c = BOARD[i];
    v += p.mortgaged ? mortgageValue(i) : c.price!;
    v += (c.houseCost ?? 0) * p.houses;
  }
  return v;
}

function log(s: GameState, text: string, kind?: GameState['log'][number]['kind']) {
  s.log.push({ t: Date.now(), text, kind });
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
}

// ----------------------------------------------------------------- khởi tạo

export function createGame(
  players: NewPlayer[],
  options: GameOptions,
  rng: Rng,
  fair: { commit: string; clientSeed: string },
  now = Date.now(),
): { state: GameState; events: GameEvent[] } {
  if (players.length < 2) throw new Error('Cần ít nhất 2 người chơi');
  // chọn người đi đầu bằng RNG provably fair
  const [first] = rng.draw('first', [players.length], (v) => `Người đi đầu: ${players[v[0]].name}`);
  const chance = shuffleWith(
    CHANCE_CARDS.map((_, i) => i),
    rng.draw('shuffle-chance', shuffleRanges(CHANCE_CARDS.length), () => 'Xáo bộ thẻ Cơ Hội'),
  );
  const chest = shuffleWith(
    CHEST_CARDS.map((_, i) => i),
    rng.draw('shuffle-chest', shuffleRanges(CHEST_CARDS.length), () => 'Xáo bộ thẻ Khí Vận'),
  );
  const state: GameState = {
    seq: 1,
    phase: 'preRoll',
    players: players.map((p) => ({
      ...p,
      money: options.startMoney,
      position: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: [],
      bankrupt: false,
      connected: true,
      autopilot: false,
    })),
    current: first,
    props: BOARD.map((c) => (isOwnable(c.index) ? { owner: null, houses: 0, mortgaged: false } : null)),
    housesLeft: MAX_HOUSES,
    hotelsLeft: MAX_HOTELS,
    dice: null,
    doublesCount: 0,
    extraRoll: false,
    pendingBuy: null,
    decks: { chance, chest },
    lastCard: null,
    debts: [],
    trade: null,
    tradeCounter: 0,
    auction: null,
    log: [],
    turnNo: 1,
    winner: null,
    endReason: null,
    options,
    startedAt: now,
    endsAt: options.timeLimitMin > 0 ? now + options.timeLimitMin * 60_000 : null,
    turnDeadline: null,
    fair: { commit: fair.commit, clientSeed: fair.clientSeed, count: 0, recent: [] },
  };
  log(state, `Ván đấu bắt đầu! ${players[first].name} được chọn đi trước.`, 'info');
  return { state, events: [] };
}

// ----------------------------------------------------------------- tiền & nợ

function addMoney(s: GameState, ev: GameEvent[], pl: PlayerState, delta: number) {
  if (delta === 0) return;
  pl.money += delta;
  ev.push({ type: 'money', playerId: pl.id, delta });
}

/** Thu tiền: đủ thì trả ngay, thiếu thì tạo khoản nợ phải thanh lý */
function charge(s: GameState, ev: GameEvent[], debtor: PlayerState, creditorId: string | null, amount: number, reason: string) {
  if (amount <= 0 || debtor.bankrupt) return;
  if (debtor.money >= amount) {
    addMoney(s, ev, debtor, -amount);
    const cr = getPlayer(s, creditorId);
    if (cr) addMoney(s, ev, cr, amount);
    log(s, `${debtor.name} trả ${formatMoney(amount)} cho ${nameOf(s, creditorId)} (${reason}).`, 'money');
  } else {
    s.debts.push({ debtor: debtor.id, creditor: creditorId, amount, reason });
    log(
      s,
      `⚠️ ${debtor.name} nợ ${formatMoney(amount)} (${reason}) nhưng chỉ có ${formatMoney(debtor.money)} – cần bán nhà / thế chấp để trả!`,
      'warn',
    );
  }
}

// ----------------------------------------------------------------- di chuyển

function sendToJail(s: GameState, ev: GameEvent[], pl: PlayerState) {
  ev.push({ type: 'move', playerId: pl.id, from: pl.position, to: JAIL_INDEX, steps: 0, mode: 'jump' });
  pl.position = JAIL_INDEX;
  pl.inJail = true;
  pl.jailTurns = 0;
  s.doublesCount = 0;
  s.extraRoll = false;
  ev.push({ type: 'jail', playerId: pl.id });
  log(s, `🚓 ${pl.name} bị đưa vào tù!`, 'jail');
}

function walk(s: GameState, ev: GameEvent[], pl: PlayerState, steps: number, collectGo = true) {
  const from = pl.position;
  const to = (((from + steps) % 40) + 40) % 40;
  ev.push({ type: 'move', playerId: pl.id, from, to, steps, mode: 'walk' });
  pl.position = to;
  if (steps > 0 && from + steps >= 40 && collectGo) {
    addMoney(s, ev, pl, GO_SALARY);
    log(s, `${pl.name} đi qua Bắt Đầu, nhận ${formatMoney(GO_SALARY)}.`, 'money');
  }
}

function rollDice(s: GameState, rng: Rng, pl: PlayerState, purpose: 'dice' | 'utility-dice' = 'dice'): [number, number] {
  const v = rng.draw(purpose, [6, 6], (x) => `${pl.name}: ${x[0] + 1} + ${x[1] + 1}`);
  return [v[0] + 1, v[1] + 1];
}

// ----------------------------------------------------------------- xử lý ô dừng chân

function landOn(
  s: GameState,
  ev: GameEvent[],
  rng: Rng,
  pl: PlayerState,
  opts: { stationX2?: boolean; utilityCard?: boolean } = {},
) {
  const cell = BOARD[pl.position];
  switch (cell.type) {
    case 'property':
    case 'station':
    case 'utility': {
      const p = s.props[cell.index]!;
      if (!p.owner) {
        s.pendingBuy = cell.index;
        s.phase = 'awaitBuy';
        return;
      }
      if (p.owner === pl.id) return;
      if (p.mortgaged) {
        log(s, `${cell.name} đang thế chấp – không phải trả tiền thuê.`);
        return;
      }
      let diceSum = s.dice ? s.dice[0] + s.dice[1] : 7;
      if (cell.type === 'utility' && opts.utilityCard) {
        const d = rollDice(s, rng, pl, 'utility-dice');
        ev.push({ type: 'dice', playerId: pl.id, d, purpose: 'utility' });
        diceSum = d[0] + d[1];
      }
      const rent = rentFor(s, cell.index, diceSum, { stationX2: opts.stationX2, utility10x: opts.utilityCard });
      charge(s, ev, pl, p.owner, rent, `thuê ${cell.name}`);
      return;
    }
    case 'tax':
      charge(s, ev, pl, null, cell.taxAmount!, cell.name);
      return;
    case 'gotojail':
      sendToJail(s, ev, pl);
      return;
    case 'chance':
    case 'chest':
      drawCard(s, ev, rng, pl, cell.type);
      return;
    default:
      return;
  }
}

function drawCard(s: GameState, ev: GameEvent[], rng: Rng, pl: PlayerState, deck: DeckKind) {
  const cards = deck === 'chance' ? CHANCE_CARDS : CHEST_CARDS;
  const idx = s.decks[deck].shift()!;
  const card: Card = cards[idx];
  if (card.effect.kind !== 'jailFree') s.decks[deck].push(idx);
  s.lastCard = { deck, text: card.text, playerId: pl.id, seq: s.seq + 1 };
  ev.push({ type: 'card', deck, text: card.text, playerId: pl.id });
  log(s, `🃏 ${pl.name} rút thẻ ${DECK_NAMES[deck]}: “${card.text}”`, 'card');
  const e = card.effect;
  switch (e.kind) {
    case 'money':
      if (e.amount > 0) addMoney(s, ev, pl, e.amount);
      else charge(s, ev, pl, null, -e.amount, 'thẻ ' + DECK_NAMES[deck]);
      break;
    case 'moveTo': {
      const steps = (e.target - pl.position + 40) % 40;
      walk(s, ev, pl, steps === 0 ? 40 : steps);
      landOn(s, ev, rng, pl);
      break;
    }
    case 'back':
      walk(s, ev, pl, -e.steps, false);
      landOn(s, ev, rng, pl);
      break;
    case 'nearestStation': {
      const target = STATIONS.find((i) => i > pl.position) ?? STATIONS[0];
      walk(s, ev, pl, (target - pl.position + 40) % 40);
      landOn(s, ev, rng, pl, { stationX2: true });
      break;
    }
    case 'nearestUtility': {
      const target = UTILITIES.find((i) => i > pl.position) ?? UTILITIES[0];
      walk(s, ev, pl, (target - pl.position + 40) % 40);
      landOn(s, ev, rng, pl, { utilityCard: true });
      break;
    }
    case 'jail':
      sendToJail(s, ev, pl);
      break;
    case 'jailFree':
      pl.jailCards.push(deck);
      break;
    case 'repairs': {
      const { houses, hotels } = countBuildings(s, pl.id);
      const amt = houses * e.perHouse + hotels * e.perHotel;
      if (amt > 0) charge(s, ev, pl, null, amt, `sửa chữa ${houses} nhà, ${hotels} khách sạn`);
      else log(s, `${pl.name} chưa có công trình nào – không mất phí.`);
      break;
    }
    case 'payEach':
      for (const o of activePlayers(s)) if (o.id !== pl.id) charge(s, ev, pl, o.id, e.amount, 'thẻ ' + DECK_NAMES[deck]);
      break;
    case 'collectEach':
      for (const o of activePlayers(s)) if (o.id !== pl.id) charge(s, ev, o, pl.id, e.amount, 'mừng sinh nhật');
      break;
  }
}

/** sau khi xử lý xong ô dừng: còn lượt đôi thì được tung tiếp */
function finishMove(s: GameState) {
  if (s.phase === 'awaitBuy' || s.phase === 'auction' || s.phase === 'gameOver') return;
  const pl = currentPlayer(s);
  s.pendingBuy = null;
  s.phase = s.extraRoll && !pl.inJail && !pl.bankrupt ? 'preRoll' : 'postRoll';
}

// ----------------------------------------------------------------- lượt chơi

function doRoll(s: GameState, ev: GameEvent[], rng: Rng, pl: PlayerState) {
  const d = rollDice(s, rng, pl);
  s.dice = d;
  const doubles = d[0] === d[1];
  ev.push({ type: 'dice', playerId: pl.id, d });
  const sum = d[0] + d[1];
  if (pl.inJail) {
    if (doubles) {
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} – ra đôi, thoát tù!`, 'jail');
      s.extraRoll = false; // ra tù bằng đôi không được tung thêm
      walk(s, ev, pl, sum);
      landOn(s, ev, rng, pl);
      finishMove(s);
      return;
    }
    pl.jailTurns++;
    if (pl.jailTurns >= 3) {
      log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} – lần thứ 3 không ra đôi, bắt buộc nộp phạt ${formatMoney(JAIL_FINE)} để ra tù.`, 'jail');
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      charge(s, ev, pl, null, JAIL_FINE, 'phí ra tù');
      s.extraRoll = false;
      walk(s, ev, pl, sum);
      landOn(s, ev, rng, pl);
      finishMove(s);
      return;
    }
    log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} – chưa ra đôi, ở lại tù (lần ${pl.jailTurns}/3).`, 'jail');
    s.extraRoll = false;
    s.phase = 'postRoll';
    return;
  }
  if (doubles) {
    s.doublesCount++;
    if (s.doublesCount >= 3) {
      log(s, `🎲 ${pl.name} ra đôi 3 lần liên tiếp – vào tù vì "quá đỏ"!`, 'jail');
      sendToJail(s, ev, pl);
      s.phase = 'postRoll';
      return;
    }
  }
  s.extraRoll = doubles;
  log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} = ${sum}${doubles ? ' (đôi – được tung tiếp!)' : ''}.`);
  walk(s, ev, pl, sum);
  landOn(s, ev, rng, pl);
  finishMove(s);
}

function nextTurn(s: GameState) {
  if (s.phase === 'gameOver') return;
  const n = s.players.length;
  let i = s.current;
  for (let k = 0; k < n; k++) {
    i = (i + 1) % n;
    if (!s.players[i].bankrupt) break;
  }
  s.current = i;
  s.phase = 'preRoll';
  s.doublesCount = 0;
  s.extraRoll = false;
  s.pendingBuy = null;
  s.dice = null;
  s.turnNo++;
  log(s, `— Lượt của ${s.players[i].name} —`);
}

function buyProperty(s: GameState, ev: GameEvent[], pl: PlayerState, cell: number, price: number) {
  addMoney(s, ev, pl, -price);
  s.props[cell]!.owner = pl.id;
  ev.push({ type: 'buy', playerId: pl.id, cell });
  log(s, `🏠 ${pl.name} mua ${BOARD[cell].name} với giá ${formatMoney(price)}.`, 'money');
}

// ----------------------------------------------------------------- xây dựng

export function canBuild(s: GameState, playerId: string, cell: number): string | null {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (c.type !== 'property' || !p) return 'Ô này không xây được';
  if (p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (!ownsGroup(s, playerId, c.group!)) return 'Cần sở hữu đủ bộ màu';
  const members = GROUP_MEMBERS[c.group!];
  if (members.some((i) => s.props[i]!.mortgaged)) return 'Có ô trong bộ đang thế chấp';
  if (p.houses >= 5) return 'Đã có khách sạn';
  const min = Math.min(...members.map((i) => s.props[i]!.houses));
  if (p.houses > min) return 'Phải xây đều các ô trong bộ';
  const pl = getPlayer(s, playerId)!;
  if (pl.money < c.houseCost!) return 'Không đủ tiền';
  if (p.houses === 4 && s.hotelsLeft <= 0) return 'Ngân hàng đã hết khách sạn';
  if (p.houses < 4 && s.housesLeft <= 0) return 'Ngân hàng đã hết nhà';
  return null;
}

export function canSell(s: GameState, playerId: string, cell: number): string | null {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (p.houses <= 0) return 'Không có công trình';
  const max = Math.max(...GROUP_MEMBERS[c.group!].map((i) => s.props[i]!.houses));
  if (p.houses < max) return 'Phải bán đều các ô trong bộ';
  return null;
}

export function canMortgage(s: GameState, playerId: string, cell: number): string | null {
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (p.mortgaged) return 'Đã thế chấp';
  if (groupHasBuildings(s, BOARD[cell].group)) return 'Phải bán hết nhà trong bộ màu trước';
  return null;
}

export function canUnmortgage(s: GameState, playerId: string, cell: number): string | null {
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (!p.mortgaged) return 'Ô chưa thế chấp';
  if (getPlayer(s, playerId)!.money < unmortgageCost(cell)) return 'Không đủ tiền chuộc';
  return null;
}

function doSell(s: GameState, ev: GameEvent[], pl: PlayerState, cell: number) {
  const p = s.props[cell]!;
  const c = BOARD[cell];
  const half = Math.floor(c.houseCost! / 2);
  if (p.houses === 5) {
    s.hotelsLeft++;
    const back = Math.min(4, s.housesLeft);
    s.housesLeft -= back;
    const sold = 5 - back;
    p.houses = back;
    addMoney(s, ev, pl, half * sold);
    log(s, `${pl.name} bán khách sạn ở ${c.name}, nhận ${formatMoney(half * sold)}.`, 'money');
  } else {
    p.houses--;
    s.housesLeft++;
    addMoney(s, ev, pl, half);
    log(s, `${pl.name} bán 1 nhà ở ${c.name}, nhận ${formatMoney(half)}.`, 'money');
  }
  ev.push({ type: 'sell', cell, houses: p.houses });
}

function doMortgage(s: GameState, ev: GameEvent[], pl: PlayerState, cell: number) {
  s.props[cell]!.mortgaged = true;
  addMoney(s, ev, pl, mortgageValue(cell));
  ev.push({ type: 'mortgage', cell, mortgaged: true });
  log(s, `${pl.name} thế chấp ${BOARD[cell].name}, nhận ${formatMoney(mortgageValue(cell))}.`, 'money');
}

// ----------------------------------------------------------------- giao dịch

function validateBundle(s: GameState, owner: PlayerState, b: TradeBundle): string | null {
  if (!Number.isInteger(b.money) || b.money < 0) return 'Số tiền không hợp lệ';
  if (b.money > owner.money) return `${owner.name} không đủ tiền`;
  if (!Number.isInteger(b.jailCards) || b.jailCards < 0 || b.jailCards > owner.jailCards.length) return 'Số thẻ ra tù không hợp lệ';
  if (new Set(b.props).size !== b.props.length) return 'Trùng ô đất';
  for (const i of b.props) {
    const p = s.props[i];
    if (!p || p.owner !== owner.id) return `${owner.name} không sở hữu ${BOARD[i]?.name ?? i}`;
    if (groupHasBuildings(s, BOARD[i].group)) return `Phải bán hết nhà trong bộ màu của ${BOARD[i].name} trước khi giao dịch`;
  }
  return null;
}

function transferBundle(s: GameState, ev: GameEvent[], from: PlayerState, to: PlayerState, b: TradeBundle) {
  if (b.money) {
    addMoney(s, ev, from, -b.money);
    addMoney(s, ev, to, b.money);
  }
  for (const i of b.props) s.props[i]!.owner = to.id;
  for (let k = 0; k < b.jailCards; k++) to.jailCards.push(from.jailCards.pop()!);
}

const bundleText = (b: TradeBundle) => {
  const parts: string[] = [];
  if (b.money) parts.push(formatMoney(b.money));
  for (const i of b.props) parts.push(BOARD[i].name);
  if (b.jailCards) parts.push(`${b.jailCards} thẻ ra tù`);
  return parts.length ? parts.join(', ') : 'không gì';
};

// ----------------------------------------------------------------- phá sản & kết thúc

function declareBankrupt(s: GameState, ev: GameEvent[], pl: PlayerState, creditorId: string | null) {
  const creditor = getPlayer(s, creditorId);
  // bán toàn bộ nhà về ngân hàng (nửa giá)
  for (const i of ownedBy(s, pl.id)) {
    const p = s.props[i]!;
    if (p.houses > 0) {
      const half = Math.floor(BOARD[i].houseCost! / 2);
      if (p.houses === 5) {
        s.hotelsLeft++;
        pl.money += half * 5;
      } else {
        s.housesLeft += p.houses;
        pl.money += half * p.houses;
      }
      p.houses = 0;
      ev.push({ type: 'sell', cell: i, houses: 0 });
    }
  }
  if (creditor && !creditor.bankrupt) {
    const money = Math.max(0, pl.money);
    if (money) addMoney(s, ev, creditor, money);
    for (const i of ownedBy(s, pl.id)) s.props[i]!.owner = creditor.id;
    creditor.jailCards.push(...pl.jailCards);
    log(s, `💀 ${pl.name} phá sản! Toàn bộ tài sản chuyển cho ${creditor.name}.`, 'warn');
  } else {
    for (const i of ownedBy(s, pl.id)) {
      s.props[i] = { owner: null, houses: 0, mortgaged: false };
      ev.push({ type: 'mortgage', cell: i, mortgaged: false });
    }
    for (const d of pl.jailCards) s.decks[d].push(d === 'chance' ? CHANCE_CARDS.findIndex((c) => c.effect.kind === 'jailFree') : CHEST_CARDS.findIndex((c) => c.effect.kind === 'jailFree'));
    log(s, `💀 ${pl.name} phá sản! Tài sản được trả về ngân hàng.`, 'warn');
  }
  pl.jailCards = [];
  pl.money = 0;
  pl.bankrupt = true;
  pl.inJail = false;
  s.debts = s.debts.filter((d) => d.debtor !== pl.id && d.creditor !== pl.id);
  if (s.trade && (s.trade.from === pl.id || s.trade.to === pl.id)) s.trade = null;
  if (s.auction) {
    if (s.auction.highBidder === pl.id) {
      s.auction.highBidder = null;
      s.auction.highBid = 0;
    }
    if (!s.auction.passed.includes(pl.id)) s.auction.passed.push(pl.id);
  }
  ev.push({ type: 'bankrupt', playerId: pl.id });

  const alive = activePlayers(s);
  if (alive.length <= 1) {
    endGame(s, ev, alive[0]?.id ?? null, `${alive[0]?.name ?? '?'} là người trụ lại cuối cùng`);
    return;
  }
  if (currentPlayer(s).id === pl.id) {
    s.auction = null;
    nextTurn(s);
  }
}

export function endGame(s: GameState, ev: GameEvent[], winnerId: string | null, reason: string) {
  s.phase = 'gameOver';
  s.winner = winnerId;
  s.endReason = reason;
  s.trade = null;
  s.auction = null;
  s.turnDeadline = null;
  ev.push({ type: 'gameOver', winner: winnerId });
  log(s, `🏆 ${nameOf(s, winnerId)} chiến thắng! (${reason})`, 'win');
}

/** Ván nhanh hết giờ: người có tổng tài sản cao nhất thắng */
export function endByTime(s: GameState): GameEvent[] {
  const ev: GameEvent[] = [];
  const ranked = activePlayers(s).sort((a, b) => netWorth(s, b.id) - netWorth(s, a.id));
  endGame(s, ev, ranked[0]?.id ?? null, `hết giờ – tổng tài sản cao nhất ${formatMoney(netWorth(s, ranked[0].id))}`);
  s.seq++;
  return ev;
}

function finishAuction(s: GameState, ev: GameEvent[]) {
  const a = s.auction!;
  s.auction = null;
  const winner = getPlayer(s, a.highBidder);
  if (winner && a.highBid > 0 && winner.money >= a.highBid) {
    buyProperty(s, ev, winner, a.cell, a.highBid);
    log(s, `🔨 ${winner.name} thắng đấu giá ${BOARD[a.cell].name} với ${formatMoney(a.highBid)}.`, 'money');
  } else {
    log(s, `🔨 Không ai mua ${BOARD[a.cell].name}.`);
  }
  ev.push({ type: 'auction', status: 'end', cell: a.cell });
  finishMoveAfterDecision(s);
}

function finishMoveAfterDecision(s: GameState) {
  s.pendingBuy = null;
  const pl = currentPlayer(s);
  s.phase = s.extraRoll && !pl.inJail && !pl.bankrupt ? 'preRoll' : 'postRoll';
}

function auctionMaybeEnd(s: GameState, ev: GameEvent[]) {
  const a = s.auction!;
  const bidders = activePlayers(s).filter((p) => !a.passed.includes(p.id));
  if (bidders.length === 0 || (bidders.length === 1 && a.highBidder === bidders[0].id)) finishAuction(s, ev);
}

/** Xử lý các mốc thời gian (đấu giá, giao dịch hết hạn). Trả về events nếu có thay đổi. */
export function tick(s: GameState, now: number): GameEvent[] | null {
  if (s.phase === 'gameOver') return null;
  const ev: GameEvent[] = [];
  let changed = false;
  if (s.trade && now >= s.trade.expiresAt) {
    log(s, `Đề nghị giao dịch của ${nameOf(s, s.trade.from)} đã hết hạn.`, 'trade');
    s.trade = null;
    ev.push({ type: 'trade', status: 'expired' });
    changed = true;
  }
  if (s.auction && now >= s.auction.endsAt) {
    finishAuction(s, ev);
    changed = true;
  }
  if (changed) s.seq++;
  return changed ? ev : null;
}

// ----------------------------------------------------------------- ai đang phải hành động

/** người cần hành động tiếp theo (để tính đồng hồ lượt). null = đang đấu giá (đồng hồ riêng) */
export function actorId(s: GameState): string | null {
  if (s.phase === 'gameOver') return null;
  if (s.debts.length) return s.debts[0].debtor;
  if (s.phase === 'auction') return null;
  return currentPlayer(s).id;
}

// ----------------------------------------------------------------- áp dụng hành động

export function applyAction(s: GameState, playerId: string, a: Action, rng: Rng, now = Date.now()): ActionResult {
  const ev: GameEvent[] = [];
  const fail = (error: string): ActionResult => ({ ok: false, error, events: [] });
  const pl = getPlayer(s, playerId);
  if (!pl) return fail('Bạn không ở trong ván này');
  if (s.phase === 'gameOver') return fail('Ván đấu đã kết thúc');
  if (pl.bankrupt) return fail('Bạn đã phá sản');

  const isCurrent = currentPlayer(s).id === playerId;
  const debt = s.debts[0];
  const inDebt = !!debt && debt.debtor === playerId;

  // khi có nợ chưa trả, chỉ người nợ được thao tác thanh lý
  if (debt) {
    const anyone = ['resign', 'rejectTrade', 'cancelTrade'];
    const debtorOnly = ['sell', 'mortgage', 'payDebt', 'bankrupt'];
    if (!anyone.includes(a.type) && !(inDebt && debtorOnly.includes(a.type)))
      return fail(`Đang chờ ${nameOf(s, debt.debtor)} thanh toán khoản nợ`);
  }

  switch (a.type) {
    case 'roll': {
      if (!isCurrent) return fail('Chưa tới lượt bạn');
      if (s.phase !== 'preRoll') return fail('Không thể tung xúc xắc lúc này');
      doRoll(s, ev, rng, pl);
      break;
    }
    case 'payJail': {
      if (!isCurrent || s.phase !== 'preRoll' || !pl.inJail) return fail('Không thể nộp phạt lúc này');
      if (pl.money < JAIL_FINE) return fail('Không đủ tiền nộp phạt');
      addMoney(s, ev, pl, -JAIL_FINE);
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      log(s, `${pl.name} nộp phạt ${formatMoney(JAIL_FINE)} để ra tù.`, 'jail');
      break;
    }
    case 'useJailCard': {
      if (!isCurrent || s.phase !== 'preRoll' || !pl.inJail) return fail('Không thể dùng thẻ lúc này');
      const d = pl.jailCards.pop();
      if (!d) return fail('Bạn không có thẻ ra tù');
      const cards = d === 'chance' ? CHANCE_CARDS : CHEST_CARDS;
      s.decks[d].push(cards.findIndex((c) => c.effect.kind === 'jailFree'));
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      log(s, `${pl.name} dùng Thẻ Ra Tù Miễn Phí.`, 'jail');
      break;
    }
    case 'buy': {
      if (!isCurrent || s.phase !== 'awaitBuy' || s.pendingBuy == null) return fail('Không thể mua lúc này');
      const price = BOARD[s.pendingBuy].price!;
      if (pl.money < price) return fail('Không đủ tiền – hãy thế chấp hoặc bán nhà để có tiền');
      buyProperty(s, ev, pl, s.pendingBuy, price);
      finishMoveAfterDecision(s);
      break;
    }
    case 'decline': {
      if (!isCurrent || s.phase !== 'awaitBuy' || s.pendingBuy == null) return fail('Không thể bỏ qua lúc này');
      const cell = s.pendingBuy;
      if (s.options.auction) {
        s.phase = 'auction';
        s.auction = { cell, highBid: 0, highBidder: null, passed: [], endsAt: now + AUCTION_FIRST_MS };
        s.pendingBuy = null;
        ev.push({ type: 'auction', status: 'start', cell });
        log(s, `🔨 ${pl.name} không mua ${BOARD[cell].name} – bắt đầu đấu giá!`);
      } else {
        log(s, `${pl.name} không mua ${BOARD[cell].name}.`);
        finishMoveAfterDecision(s);
      }
      break;
    }
    case 'endTurn': {
      if (!isCurrent) return fail('Chưa tới lượt bạn');
      if (s.phase !== 'postRoll') return fail(s.phase === 'preRoll' ? 'Bạn cần tung xúc xắc trước' : 'Chưa thể kết thúc lượt');
      nextTurn(s);
      break;
    }
    case 'build': {
      if (!isCurrent || !['preRoll', 'postRoll'].includes(s.phase)) return fail('Chỉ được xây trong lượt của bạn');
      const err = canBuild(s, playerId, a.cell);
      if (err) return fail(err);
      const p = s.props[a.cell]!;
      const c = BOARD[a.cell];
      if (p.houses === 4) {
        s.hotelsLeft--;
        s.housesLeft += 4;
      } else s.housesLeft--;
      p.houses++;
      addMoney(s, ev, pl, -c.houseCost!);
      ev.push({ type: 'build', cell: a.cell, houses: p.houses });
      log(s, `🏗️ ${pl.name} xây ${p.houses === 5 ? 'khách sạn' : 'nhà thứ ' + p.houses} ở ${c.name} (${formatMoney(c.houseCost!)}).`, 'money');
      break;
    }
    case 'sell': {
      if (s.phase === 'auction' && !inDebt) return fail('Đang đấu giá');
      const err = canSell(s, playerId, a.cell);
      if (err) return fail(err);
      doSell(s, ev, pl, a.cell);
      break;
    }
    case 'mortgage': {
      if (s.phase === 'auction' && !inDebt) return fail('Đang đấu giá');
      const err = canMortgage(s, playerId, a.cell);
      if (err) return fail(err);
      doMortgage(s, ev, pl, a.cell);
      break;
    }
    case 'unmortgage': {
      if (!isCurrent || !['preRoll', 'postRoll', 'awaitBuy'].includes(s.phase)) return fail('Chỉ được chuộc trong lượt của bạn');
      const err = canUnmortgage(s, playerId, a.cell);
      if (err) return fail(err);
      const cost = unmortgageCost(a.cell);
      s.props[a.cell]!.mortgaged = false;
      addMoney(s, ev, pl, -cost);
      ev.push({ type: 'mortgage', cell: a.cell, mortgaged: false });
      log(s, `${pl.name} chuộc ${BOARD[a.cell].name} (${formatMoney(cost)}).`, 'money');
      break;
    }
    case 'bid': {
      const au = s.auction;
      if (s.phase !== 'auction' || !au) return fail('Không có phiên đấu giá');
      if (au.passed.includes(playerId)) return fail('Bạn đã bỏ đấu giá');
      if (!Number.isInteger(a.amount) || a.amount <= au.highBid) return fail('Giá phải cao hơn giá hiện tại');
      if (a.amount > pl.money) return fail('Không đủ tiền');
      au.highBid = a.amount;
      au.highBidder = playerId;
      au.endsAt = Math.max(au.endsAt, now + AUCTION_BID_MS);
      ev.push({ type: 'auction', status: 'bid', cell: au.cell });
      log(s, `🔨 ${pl.name} trả ${formatMoney(a.amount)}.`);
      auctionMaybeEnd(s, ev);
      break;
    }
    case 'passAuction': {
      const au = s.auction;
      if (s.phase !== 'auction' || !au) return fail('Không có phiên đấu giá');
      if (au.passed.includes(playerId)) return fail('Bạn đã bỏ rồi');
      if (au.highBidder === playerId) return fail('Bạn đang giữ giá cao nhất');
      au.passed.push(playerId);
      log(s, `${pl.name} bỏ đấu giá.`);
      auctionMaybeEnd(s, ev);
      break;
    }
    case 'proposeTrade': {
      if (s.trade) return fail('Đang có một đề nghị giao dịch khác');
      if (s.phase === 'auction') return fail('Đang đấu giá');
      const to = getPlayer(s, a.to);
      if (!to || to.bankrupt || to.id === pl.id) return fail('Đối tác không hợp lệ');
      const offer = sanitizeBundle(a.offer),
        request = sanitizeBundle(a.request);
      if (!offer || !request) return fail('Dữ liệu giao dịch không hợp lệ');
      if (!offer.money && !offer.props.length && !offer.jailCards && !request.money && !request.props.length && !request.jailCards)
        return fail('Giao dịch trống');
      const e1 = validateBundle(s, pl, offer) || validateBundle(s, to, request);
      if (e1) return fail(e1);
      s.trade = { id: ++s.tradeCounter, from: pl.id, to: to.id, offer, request, expiresAt: now + TRADE_TIMEOUT_MS };
      ev.push({ type: 'trade', status: 'proposed' });
      log(s, `🤝 ${pl.name} đề nghị ${to.name}: đưa [${bundleText(offer)}] đổi lấy [${bundleText(request)}].`, 'trade');
      break;
    }
    case 'acceptTrade': {
      const t = s.trade;
      if (!t || t.to !== playerId) return fail('Không có đề nghị nào cho bạn');
      const from = getPlayer(s, t.from)!;
      const e1 = validateBundle(s, from, t.offer) || validateBundle(s, pl, t.request);
      if (e1) {
        s.trade = null;
        log(s, `Giao dịch bị huỷ: ${e1}.`, 'trade');
        ev.push({ type: 'trade', status: 'cancelled' });
        break;
      }
      transferBundle(s, ev, from, pl, t.offer);
      transferBundle(s, ev, pl, from, t.request);
      s.trade = null;
      ev.push({ type: 'trade', status: 'accepted' });
      log(s, `✅ ${pl.name} chấp nhận giao dịch với ${from.name}.`, 'trade');
      break;
    }
    case 'rejectTrade': {
      const t = s.trade;
      if (!t || t.to !== playerId) return fail('Không có đề nghị nào cho bạn');
      s.trade = null;
      ev.push({ type: 'trade', status: 'rejected' });
      log(s, `❌ ${pl.name} từ chối giao dịch.`, 'trade');
      break;
    }
    case 'cancelTrade': {
      const t = s.trade;
      if (!t || t.from !== playerId) return fail('Bạn không có đề nghị nào');
      s.trade = null;
      ev.push({ type: 'trade', status: 'cancelled' });
      log(s, `${pl.name} rút lại đề nghị giao dịch.`, 'trade');
      break;
    }
    case 'payDebt': {
      if (!inDebt) return fail('Bạn không có khoản nợ nào');
      if (pl.money < debt.amount) return fail(`Còn thiếu ${formatMoney(debt.amount - pl.money)}`);
      s.debts.shift();
      addMoney(s, ev, pl, -debt.amount);
      const cr = getPlayer(s, debt.creditor);
      if (cr && !cr.bankrupt) addMoney(s, ev, cr, debt.amount);
      log(s, `${pl.name} đã trả xong ${formatMoney(debt.amount)} cho ${nameOf(s, debt.creditor)} (${debt.reason}).`, 'money');
      break;
    }
    case 'bankrupt': {
      if (!inDebt) return fail('Bạn chỉ có thể tuyên bố phá sản khi không trả được nợ');
      declareBankrupt(s, ev, pl, debt.creditor);
      break;
    }
    case 'resign': {
      log(s, `🏳️ ${pl.name} xin thua.`, 'warn');
      declareBankrupt(s, ev, pl, null);
      break;
    }
    default:
      return fail('Hành động không hợp lệ');
  }
  s.seq++;
  return { ok: true, events: ev };
}

function sanitizeBundle(b: unknown): TradeBundle | null {
  if (!b || typeof b !== 'object') return null;
  const o = b as Record<string, unknown>;
  const money = Number(o.money ?? 0);
  const jailCards = Number(o.jailCards ?? 0);
  const props = Array.isArray(o.props) ? o.props.map(Number) : [];
  if (!Number.isFinite(money) || !Number.isFinite(jailCards) || props.some((x) => !Number.isInteger(x) || x < 0 || x >= 40))
    return null;
  return { money: Math.floor(money), jailCards: Math.floor(jailCards), props };
}

// ----------------------------------------------------------------- tự động hành động khi hết giờ

/** Hành động hợp lý, an toàn khi người chơi hết thời gian (không mua đất, ưu tiên thế chấp trước khi bán nhà) */
export function timeoutAction(s: GameState, playerId: string): Action | null {
  const pl = getPlayer(s, playerId);
  if (!pl || pl.bankrupt || s.phase === 'gameOver') return null;
  const debt = s.debts[0];
  if (debt && debt.debtor === playerId) return liquidationStep(s, playerId, debt.amount);
  if (currentPlayer(s).id !== playerId) return null;
  switch (s.phase) {
    case 'preRoll':
      return { type: 'roll' };
    case 'awaitBuy':
      return { type: 'decline' };
    case 'postRoll':
      return { type: 'endTurn' };
    default:
      return null;
  }
}

/** một bước thanh lý để trả nợ `amount` */
export function liquidationStep(s: GameState, playerId: string, amount: number): Action {
  const pl = getPlayer(s, playerId)!;
  if (pl.money >= amount) return { type: 'payDebt' };
  if (liquidationValue(s, playerId) < amount) return { type: 'bankrupt' };
  const owned = ownedBy(s, playerId);
  // 1) thế chấp ô lẻ (không thuộc bộ đủ màu) giá thấp trước
  const mortgageable = owned
    .filter((i) => !canMortgage(s, playerId, i))
    .sort((a, b) => {
      const ga = BOARD[a].group && ownsGroup(s, playerId, BOARD[a].group!) ? 1 : 0;
      const gb = BOARD[b].group && ownsGroup(s, playerId, BOARD[b].group!) ? 1 : 0;
      return ga - gb || BOARD[a].price! - BOARD[b].price!;
    });
  if (mortgageable.length) return { type: 'mortgage', cell: mortgageable[0] };
  // 2) bán nhà (đều)
  const sellable = owned.filter((i) => !canSell(s, playerId, i)).sort((a, b) => BOARD[a].houseCost! - BOARD[b].houseCost!);
  if (sellable.length) return { type: 'sell', cell: sellable[0] };
  return { type: 'bankrupt' };
}
