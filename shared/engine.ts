// Engine luật Cờ Tỷ Phú 3D Việt Nam (32 ô) – thuần logic, chạy trên server
import {
  AIRPORT_INDEX,
  ALL_GROUPS,
  BEACHES,
  BEACH_RENT,
  BOARD,
  BOARD_SIZE,
  FESTIVAL_INDEX,
  GO_SALARY,
  GROUP_MEMBERS,
  JAIL_FINE,
  JAIL_INDEX,
  MAX_HOTELS,
  MAX_HOUSES,
  START_INDEX,
  WIN_BEACHES,
  WIN_HOTELS,
  WIN_MONOPOLIES,
  buyTotalCost,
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
  Phase,
  PlayerState,
  PropState,
  Rng,
  TradeBundle,
  WinKind,
} from './types';

const LOG_MAX = 60;
const DECK_NAMES: Record<DeckKind, string> = { chance: 'Cơ Hội', chest: 'Khí Vận' };
export const TRADE_TIMEOUT_MS = 45_000;
export const AUCTION_FIRST_MS = 15_000;
export const AUCTION_BID_MS = 8_000;

export interface NewPlayer {
  id: string;
  name: string;
  color: string;
  token: PlayerState['token'];
}

export interface WinProgress {
  monopolies: number;
  hotels: number;
  beaches: number;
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

export function isTargetSelectPhase(phase: Phase): boolean {
  return (
    phase === 'awaitFestival' ||
    phase === 'awaitAirport' ||
    phase === 'awaitDemolish' ||
    phase === 'awaitBlackout' ||
    phase === 'awaitForcedGift' ||
    phase === 'awaitForcedSell'
  );
}

export function eligibleFestivalCells(s: GameState, playerId: string): number[] {
  return ownedBy(s, playerId).filter((i) => {
    const p = s.props[i];
    return p && !p.mortgaged && !p.festival;
  });
}

export function eligibleDemolishCells(s: GameState, playerId: string): number[] {
  return s.props
    .map((p, i) => (p && p.owner && p.owner !== playerId && p.houses >= 1 ? i : -1))
    .filter((i) => i >= 0);
}

export function eligibleBlackoutCells(s: GameState, playerId: string): number[] {
  return s.props
    .map((p, i) => (p && p.owner && p.owner !== playerId && !p.mortgaged ? i : -1))
    .filter((i) => i >= 0);
}

export function sellHouseRefund(cell: number): number {
  return Math.floor((BOARD[cell]?.houseCost ?? 0) * 0.6);
}

export function sellPropertyRefund(s: GameState, cell: number, rate = 0.65): number {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!c || !p) return 0;
  const totalVal = (c.price ?? 0) + p.houses * (c.houseCost ?? 0);
  const base = Math.floor(totalVal * rate);
  return p.mortgaged ? Math.max(0, base - mortgageValue(cell)) : base;
}

export function canSellProperty(s: GameState, playerId: string, cell: number): string | null {
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  return null;
}

export function canGiftProperty(s: GameState, playerId: string, cell: number, toId: string): string | null {
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  const to = getPlayer(s, toId);
  if (!to || to.bankrupt || to.id === playerId) return 'Người nhận không hợp lệ';
  return null;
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

export function winProgress(s: GameState, playerId: string): WinProgress {
  let monopolies = 0;
  for (const g of ALL_GROUPS) {
    if (ownsGroup(s, playerId, g)) monopolies++;
  }
  let hotels = 0;
  let beaches = 0;
  for (const i of ownedBy(s, playerId)) {
    const p = s.props[i]!;
    if (p.houses === 5) hotels++;
    if (BOARD[i].type === 'beach') beaches++;
  }
  return { monopolies, hotels, beaches };
}

/** tiền thuê gốc chưa xét cúp điện (dùng để hiển thị số tiền đã được miễn) */
export function rawRentWithoutBlackout(s: GameState, cell: number, opts: { beachX2?: boolean } = {}) {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!p || !p.owner || p.mortgaged) return 0;
  let base = 0;
  if (c.type === 'property') {
    if (p.houses > 0) base = c.rent![p.houses];
    else base = c.rent![0] * (ownsGroup(s, p.owner, c.group!) ? 2 : 1);
  } else if (c.type === 'beach') {
    const n = BEACHES.filter((i) => s.props[i]?.owner === p.owner).length;
    base = BEACH_RENT[Math.max(0, n - 1)] * (opts.beachX2 ? 2 : 1);
  }
  return p.festival ? base * 2 : base;
}

/** tiền thuê hiện tại của ô (khi người khác dừng chân; cúp điện => 0) */
export function rentFor(s: GameState, cell: number, opts: { beachX2?: boolean } = {}) {
  const p = s.props[cell];
  if (!p || !p.owner || p.mortgaged || p.blackoutTurns > 0) return 0;
  return rawRentWithoutBlackout(s, cell, opts);
}

/** Tổng số tiền có thể huy động (tiền mặt + tối đa giữa bán nhà/thế chấp và bán đứt 65%) */
export function liquidationValue(s: GameState, playerId: string) {
  const pl = getPlayer(s, playerId);
  if (!pl) return 0;
  let v = pl.money;
  for (const i of ownedBy(s, playerId)) {
    const p = s.props[i]!;
    const mortPlusHouses =
      (p.houses > 0 ? sellHouseRefund(i) * p.houses : 0) + (!p.mortgaged ? mortgageValue(i) : 0);
    const outright = sellPropertyRefund(s, i, 0.65);
    v += Math.max(mortPlusHouses, outright);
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
    v += p.mortgaged ? mortgageValue(i) : (c.price ?? 0);
    v += (c.houseCost ?? 0) * p.houses;
  }
  return v;
}

function log(s: GameState, text: string, kind?: GameState['log'][number]['kind']) {
  s.log.push({ t: Date.now(), text, kind });
  if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
}

/** Cập nhật kho nhà/khách sạn ngân hàng an toàn, đảm bảo invariant tuyệt đối */
function applyHouseDelta(s: GameState, prop: PropState, newHouses: number): void {
  const old = prop.houses;
  if (newHouses === old) return;
  if (newHouses === 5 && old < 5) {
    s.hotelsLeft--;
    s.housesLeft += old;
  } else if (old === 5 && newHouses < 5) {
    s.hotelsLeft++;
    s.housesLeft -= newHouses;
  } else {
    s.housesLeft -= newHouses - old;
  }
  prop.houses = newHouses;
}

function emitNearWinIfCrossed(s: GameState, ev: GameEvent[], playerId: string, before: WinProgress): void {
  const after = winProgress(s, playerId);
  const pl = getPlayer(s, playerId);
  const name = pl?.name ?? 'Người chơi';
  if (before.monopolies < WIN_MONOPOLIES - 1 && after.monopolies === WIN_MONOPOLIES - 1) {
    const label = `${name} còn 1 nhóm màu nữa là Độc Quyền!`;
    ev.push({ type: 'nearWin', playerId, label });
    log(s, `🔥 ${label}`, 'warn');
  }
  if (before.hotels < WIN_HOTELS - 1 && after.hotels === WIN_HOTELS - 1) {
    const label = `${name} còn 1 Khách Sạn nữa là Ông Trùm!`;
    ev.push({ type: 'nearWin', playerId, label });
    log(s, `🔥 ${label}`, 'warn');
  }
  if (before.beaches < WIN_BEACHES - 1 && after.beaches === WIN_BEACHES - 1) {
    const label = `${name} còn 1 Bãi Biển nữa là Chúa Đảo!`;
    ev.push({ type: 'nearWin', playerId, label });
    log(s, `🔥 ${label}`, 'warn');
  }
}

function checkInstantVictory(s: GameState, ev: GameEvent[]): boolean {
  if (s.phase === 'gameOver') return true;
  for (const pl of activePlayers(s)) {
    const prog = winProgress(s, pl.id);
    if (prog.monopolies >= WIN_MONOPOLIES) {
      endGame(s, ev, pl.id, 'monopoly3', `Độc Quyền ${WIN_MONOPOLIES} nhóm màu tỉnh thành!`);
      return true;
    }
    if (prog.hotels >= WIN_HOTELS) {
      endGame(s, ev, pl.id, 'hotels6', `Ông Trùm Khách Sạn (${WIN_HOTELS} Khách Sạn)!`);
      return true;
    }
    if (prog.beaches >= WIN_BEACHES) {
      endGame(s, ev, pl.id, 'beaches4', `Chúa Đảo Bãi Biển (trọn bộ ${WIN_BEACHES} Bãi Biển)!`);
      return true;
    }
  }
  return false;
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
      position: START_INDEX,
      inJail: false,
      jailTurns: 0,
      jailCards: [],
      rentFreeCards: 0,
      bankrupt: false,
      connected: true,
    })),
    current: first,
    props: BOARD.map((c) =>
      isOwnable(c.index) ? { owner: null, houses: 0, mortgaged: false, festival: false, blackoutTurns: 0 } : null,
    ),
    housesLeft: MAX_HOUSES,
    hotelsLeft: MAX_HOTELS,
    dice: null,
    doublesCount: 0,
    extraRoll: false,
    pendingCell: null,
    decks: { chance, chest },
    lastCard: null,
    debts: [],
    trade: null,
    tradeCounter: 0,
    auction: null,
    log: [],
    turnNo: 1,
    winner: null,
    winKind: null,
    endReason: null,
    options,
    startedAt: now,
    endsAt: options.timeLimitMin > 0 ? now + options.timeLimitMin * 60_000 : null,
    turnDeadline: null,
    turnDurationSec: options.turnSeconds,
    animLockUntil: null,
    fair: { commit: fair.commit, clientSeed: fair.clientSeed, count: 0, recent: [] },
  };
  log(state, `Ván đấu bắt đầu! ${players[first].name} được chọn đi trước.`, 'info');
  return { state, events: [] };
}

// ----------------------------------------------------------------- tiền & nợ

function addMoney(
  s: GameState,
  ev: GameEvent[],
  pl: PlayerState,
  delta: number,
  reason?: string,
  meta?: { fromId?: string; toId?: string; cell?: number },
) {
  if (delta === 0) return;
  pl.money += delta;
  ev.push({
    type: 'money',
    playerId: pl.id,
    delta,
    ...(reason ? { reason } : {}),
    ...(meta?.fromId ? { fromId: meta.fromId } : {}),
    ...(meta?.toId ? { toId: meta.toId } : {}),
    ...(meta?.cell !== undefined ? { cell: meta.cell } : {}),
  });
}

/** Thu tiền: đủ thì trả ngay, thiếu thì tạo khoản nợ phải thanh lý */
function charge(
  s: GameState,
  ev: GameEvent[],
  debtor: PlayerState,
  creditorId: string | null,
  amount: number,
  reason: string,
  cell?: number,
) {
  if (amount <= 0 || debtor.bankrupt) return;
  if (debtor.money >= amount) {
    addMoney(s, ev, debtor, -amount, reason, creditorId ? { fromId: debtor.id, toId: creditorId, cell } : { cell });
    const cr = getPlayer(s, creditorId);
    if (cr) addMoney(s, ev, cr, amount, reason, { fromId: debtor.id, toId: cr.id, cell });
    log(s, `${debtor.name} trả ${formatMoney(amount)} cho ${nameOf(s, creditorId)} (${reason}).`, 'money');
  } else {
    s.debts.push({ debtor: debtor.id, creditor: creditorId, amount, reason });
    log(
      s,
      `⚠️ ${debtor.name} nợ ${formatMoney(amount)} (${reason}) nhưng chỉ có ${formatMoney(debtor.money)} – cần bán nhà / bán đứt / thế chấp để trả!`,
      'warn',
    );
  }
}

// ----------------------------------------------------------------- di chuyển

function sendToJail(s: GameState, ev: GameEvent[], pl: PlayerState) {
  if (pl.position !== JAIL_INDEX) {
    ev.push({ type: 'move', playerId: pl.id, from: pl.position, to: JAIL_INDEX, steps: 0, mode: 'jump' });
  }
  pl.position = JAIL_INDEX;
  pl.inJail = true;
  pl.jailTurns = 0;
  s.doublesCount = 0;
  s.extraRoll = false;
  ev.push({ type: 'corner', corner: 'jail', playerId: pl.id, label: `${pl.name} vào Nhà Tù!` });
  ev.push({ type: 'jail', playerId: pl.id });
  log(s, `🚨 ${pl.name} bị đưa vào Nhà Tù!`, 'jail');
}

function walk(s: GameState, ev: GameEvent[], pl: PlayerState, steps: number, collectGo = true) {
  const from = pl.position;
  const to = (((from + steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  const passedGo = steps > 0 && from + steps >= BOARD_SIZE && collectGo;
  ev.push({ type: 'move', playerId: pl.id, from, to, steps, mode: 'walk', passedGo });
  pl.position = to;
  if (passedGo) {
    pl.money += GO_SALARY;
    ev.push({ type: 'passGo', playerId: pl.id, amount: GO_SALARY });
    log(s, `${pl.name} đi qua Bắt Đầu, nhận ${formatMoney(GO_SALARY)} lương qua vạch.`, 'money');
  }
}

function rollDice(rng: Rng, pl: PlayerState): [number, number] {
  const v = rng.draw('dice', [6, 6], (x) => `${pl.name}: ${x[0] + 1} + ${x[1] + 1}`);
  return [v[0] + 1, v[1] + 1];
}

// ----------------------------------------------------------------- xử lý ô góc & ô dừng chân

function triggerStartGift(s: GameState, ev: GameEvent[], rng: Rng, pl: PlayerState) {
  const [roll] = rng.draw('start-gift', [4], (v) => {
    const names = ['Thưởng nóng +400K', 'Nâng miễn phí +1 cấp đất', 'Thẻ Miễn Thuê & Thuế', 'Mở Lễ Hội miễn phí'];
    return `${pl.name} mở quà Start: ${names[v[0]]}`;
  });

  if (roll === 0) {
    ev.push({
      type: 'corner',
      corner: 'startGift',
      playerId: pl.id,
      giftKind: 'cash',
      amount: 400,
      label: 'Thưởng nóng +400K!',
    });
    addMoney(s, ev, pl, 400, 'Quà Ô Bắt Đầu');
    log(s, `🎁 ${pl.name} đáp đúng Bắt Đầu – mở quà nhận thưởng nóng +400K!`, 'corner');
    return;
  }

  if (roll === 1) {
    const candidates = ownedBy(s, pl.id)
      .filter((i) => {
        const c = BOARD[i];
        const p = s.props[i]!;
        if (c.type !== 'property' || p.mortgaged || p.houses >= 5) return false;
        return p.houses === 4 ? s.hotelsLeft > 0 : s.housesLeft > 0;
      })
      .sort((a, b) => (BOARD[b].price ?? 0) - (BOARD[a].price ?? 0));

    if (candidates.length > 0) {
      const target = candidates[0];
      const before = winProgress(s, pl.id);
      const prop = s.props[target]!;
      const nextLv = prop.houses + 1;
      applyHouseDelta(s, prop, nextLv);
      const label =
        nextLv === 5
          ? `Nâng miễn phí ${BOARD[target].name} lên Khách Sạn!`
          : `Nâng miễn phí ${BOARD[target].name} lên ${nextLv} nhà!`;
      ev.push({ type: 'corner', corner: 'startGift', playerId: pl.id, giftKind: 'upgrade', cell: target, label });
      ev.push({ type: 'build', cell: target, houses: nextLv });
      log(s, `🎁 ${pl.name} mở quà Start: ${label}`, 'corner');
      emitNearWinIfCrossed(s, ev, pl.id, before);
      return;
    }

    ev.push({
      type: 'corner',
      corner: 'startGift',
      playerId: pl.id,
      giftKind: 'cash',
      amount: 300,
      label: 'Thưởng khởi nghiệp +300K!',
    });
    addMoney(s, ev, pl, 300, 'Quà Ô Bắt Đầu');
    log(s, `🎁 ${pl.name} chưa có đất để nâng – mở quà Start nhận +300K!`, 'corner');
    return;
  }

  if (roll === 2) {
    pl.rentFreeCards++;
    const label = 'Nhận Thẻ Miễn Thuê & Thuế (1 lần)!';
    ev.push({ type: 'corner', corner: 'startGift', playerId: pl.id, giftKind: 'rentFree', label });
    log(s, `🎁 ${pl.name} mở quà Start: ${label}`, 'corner');
    return;
  }

  // roll === 3: Mở Lễ Hội miễn phí
  const festCandidates = eligibleFestivalCells(s, pl.id).sort((a, b) => (BOARD[b].price ?? 0) - (BOARD[a].price ?? 0));
  if (festCandidates.length > 0) {
    const target = festCandidates[0];
    s.props[target]!.festival = true;
    const label = `Mở Lễ Hội miễn phí tại ${BOARD[target].name} (×2 thuê)!`;
    ev.push({ type: 'corner', corner: 'startGift', playerId: pl.id, giftKind: 'festival', cell: target, label });
    ev.push({ type: 'festivalSet', playerId: pl.id, cell: target });
    log(s, `🎁 ${pl.name} mở quà Start: ${label}`, 'corner');
    return;
  }

  ev.push({
    type: 'corner',
    corner: 'startGift',
    playerId: pl.id,
    giftKind: 'cash',
    amount: 300,
    label: 'Thưởng khởi nghiệp +300K!',
  });
  addMoney(s, ev, pl, 300, 'Quà Ô Bắt Đầu');
  log(s, `🎁 ${pl.name} chưa có đất để mở Lễ Hội – nhận quà Start +300K!`, 'corner');
}

function landOn(
  s: GameState,
  ev: GameEvent[],
  rng: Rng,
  pl: PlayerState,
  opts: { beachX2?: boolean } = {},
) {
  const cell = BOARD[pl.position];
  switch (cell.type) {
    case 'start':
      triggerStartGift(s, ev, rng, pl);
      return;
    case 'jail':
      sendToJail(s, ev, pl);
      return;
    case 'festival': {
      ev.push({ type: 'corner', corner: 'festival', playerId: pl.id, label: 'Mở Lễ Hội ×2 tiền thuê!' });
      const choices = eligibleFestivalCells(s, pl.id);
      if (choices.length > 0) {
        s.phase = 'awaitFestival';
        log(s, `🎉 ${pl.name} vào Lễ Hội – chọn 1 mảnh đất để nhân đôi tiền thuê!`, 'corner');
      } else {
        addMoney(s, ev, pl, 150, 'Thưởng Lễ Hội');
        log(s, `🎉 ${pl.name} vào Lễ Hội (chưa có đất trống lễ hội) – nhận ngay +150K!`, 'corner');
      }
      return;
    }
    case 'airport':
      ev.push({ type: 'corner', corner: 'airport', playerId: pl.id, label: 'Chọn điểm đến Sân Bay!' });
      s.phase = 'awaitAirport';
      log(s, `✈️ ${pl.name} tới Sân Bay – chọn ô bất kỳ trên bàn cờ để bay thẳng tới đó!`, 'corner');
      return;
    case 'property':
    case 'beach': {
      const p = s.props[cell.index]!;
      if (!p.owner) {
        s.pendingCell = cell.index;
        s.phase = 'awaitBuy';
        return;
      }
      if (p.owner === pl.id) {
        if (cell.type === 'property' && !p.mortgaged && p.houses < 5) {
          s.pendingCell = cell.index;
          s.phase = 'awaitUpgrade';
        }
        return;
      }
      if (p.mortgaged) {
        log(s, `${cell.name} đang thế chấp – không phải trả tiền thuê.`);
        return;
      }
      if (p.blackoutTurns > 0) {
        const saved = rawRentWithoutBlackout(s, cell.index, opts);
        ev.push({ type: 'blackoutSkipRent', playerId: pl.id, ownerId: p.owner, cell: cell.index, saved });
        log(
          s,
          `⚡ ${cell.name} đang cúp điện (${p.blackoutTurns} vòng) — ${pl.name} được miễn tiền thuê!`,
          'card',
        );
        return;
      }
      const rent = rentFor(s, cell.index, opts);
      if (rent > 0 && pl.rentFreeCards > 0) {
        pl.rentFreeCards--;
        ev.push({ type: 'rentFreeUsed', playerId: pl.id, cell: cell.index, saved: rent });
        log(s, `🛡️ ${pl.name} dùng Thẻ Miễn Thuê & Thuế tại ${cell.name} (tiết kiệm ${formatMoney(rent)})!`, 'card');
        return;
      }
      charge(s, ev, pl, p.owner, rent, `thuê ${cell.name}${p.festival ? ' (Lễ Hội ×2)' : ''}`, cell.index);
      return;
    }
    case 'tax':
      if (pl.rentFreeCards > 0 && (cell.taxAmount ?? 0) > 0) {
        pl.rentFreeCards--;
        ev.push({ type: 'rentFreeUsed', playerId: pl.id, cell: cell.index, saved: cell.taxAmount! });
        log(s, `🛡️ ${pl.name} dùng Thẻ Miễn Thuê & Thuế tại ${cell.name} (tiết kiệm ${formatMoney(cell.taxAmount!)})!`, 'card');
        return;
      }
      charge(s, ev, pl, null, cell.taxAmount!, cell.name);
      return;
    case 'chance':
    case 'chest':
      drawCard(s, ev, rng, pl, cell.type);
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
      if (e.amount > 0) addMoney(s, ev, pl, e.amount, 'Thẻ ' + DECK_NAMES[deck]);
      else charge(s, ev, pl, null, -e.amount, 'Thẻ ' + DECK_NAMES[deck]);
      break;
    case 'moveTo': {
      const steps = (e.target - pl.position + BOARD_SIZE) % BOARD_SIZE;
      walk(s, ev, pl, steps === 0 ? BOARD_SIZE : steps);
      landOn(s, ev, rng, pl);
      break;
    }
    case 'back':
      walk(s, ev, pl, -e.steps, false);
      landOn(s, ev, rng, pl);
      break;
    case 'nearestBeach': {
      const target = BEACHES.find((i) => i > pl.position) ?? BEACHES[0];
      walk(s, ev, pl, (target - pl.position + BOARD_SIZE) % BOARD_SIZE);
      landOn(s, ev, rng, pl, { beachX2: true });
      break;
    }
    case 'jail':
      sendToJail(s, ev, pl);
      break;
    case 'jailFree':
      pl.jailCards.push(deck);
      break;
    case 'rentFree':
      pl.rentFreeCards++;
      break;
    case 'repairs': {
      const { houses, hotels } = countBuildings(s, pl.id);
      const amt = houses * e.perHouse + hotels * e.perHotel;
      if (amt > 0) charge(s, ev, pl, null, amt, `bảo trì ${houses} nhà, ${hotels} khách sạn`);
      else log(s, `${pl.name} chưa có công trình nào – không mất phí.`);
      break;
    }
    case 'payEach':
      for (const o of activePlayers(s)) {
        if (o.id !== pl.id) charge(s, ev, pl, o.id, e.amount, 'Thẻ ' + DECK_NAMES[deck]);
      }
      break;
    case 'collectEach':
      for (const o of activePlayers(s)) {
        if (o.id !== pl.id) charge(s, ev, o, pl.id, e.amount, 'lì xì sinh nhật');
      }
      break;
    case 'demolish': {
      const targets = eligibleDemolishCells(s, pl.id);
      if (targets.length > 0) {
        s.phase = 'awaitDemolish';
      } else {
        addMoney(s, ev, pl, 150, 'Bồi thường thẻ Phá nhà');
        log(s, `Không có nhà đối thủ để phá — ${pl.name} nhận bồi thường +150K.`, 'money');
      }
      break;
    }
    case 'blackout': {
      const targets = eligibleBlackoutCells(s, pl.id);
      if (targets.length > 0) {
        s.phase = 'awaitBlackout';
      } else {
        addMoney(s, ev, pl, 150, 'Bồi thường thẻ Cúp điện');
        log(s, `Không có đất đối thủ để cúp điện — ${pl.name} nhận bồi thường +150K.`, 'money');
      }
      break;
    }
    case 'forcedGift': {
      const myProps = ownedBy(s, pl.id);
      const opponents = activePlayers(s).filter((o) => o.id !== pl.id);
      if (myProps.length > 0 && opponents.length > 0) {
        s.phase = 'awaitForcedGift';
      } else {
        charge(s, ev, pl, null, 150, 'Bồi hoàn thẻ Buộc tặng nhà');
      }
      break;
    }
    case 'forcedSell': {
      const myProps = ownedBy(s, pl.id);
      if (myProps.length > 0) {
        s.phase = 'awaitForcedSell';
      } else {
        charge(s, ev, pl, null, 150, 'Phạt giải tỏa (chưa có đất)');
      }
      break;
    }
  }
}

/** Tự động kết thúc bước hành động & chuyển lượt (hoặc mở lại lượt đôi) */
function resolvePostAction(s: GameState, ev: GameEvent[]) {
  if (checkInstantVictory(s, ev)) return;
  if (s.debts.length > 0) {
    s.phase = 'awaitDebt';
    return;
  }
  if (
    s.phase === 'awaitBuy' ||
    s.phase === 'awaitUpgrade' ||
    isTargetSelectPhase(s.phase) ||
    s.phase === 'auction' ||
    s.phase === 'gameOver'
  ) {
    return;
  }
  const pl = currentPlayer(s);
  s.pendingCell = null;
  if (s.extraRoll && !pl.inJail && !pl.bankrupt) {
    s.phase = 'preRoll';
    ev.push({ type: 'turnChange', nextPlayerId: pl.id, turnNo: s.turnNo, extraRoll: true });
    return;
  }
  nextTurn(s, ev);
}

// ----------------------------------------------------------------- lượt chơi

function doRoll(s: GameState, ev: GameEvent[], rng: Rng, pl: PlayerState) {
  const d = rollDice(rng, pl);
  s.dice = d;
  const doubles = d[0] === d[1];
  ev.push({ type: 'dice', playerId: pl.id, d });
  const sum = d[0] + d[1];

  if (pl.inJail) {
    if (doubles) {
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} – ra đôi, thoát tù miễn phí!`, 'jail');
      s.extraRoll = false;
      walk(s, ev, pl, sum);
      landOn(s, ev, rng, pl);
      resolvePostAction(s, ev);
      return;
    }
    pl.jailTurns++;
    if (pl.jailTurns >= 3) {
      log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} – lần thứ 3 không ra đôi, nộp bảo lãnh ${formatMoney(JAIL_FINE)} để ra tù.`, 'jail');
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      charge(s, ev, pl, null, JAIL_FINE, 'phí bảo lãnh ra tù');
      s.extraRoll = false;
      walk(s, ev, pl, sum);
      landOn(s, ev, rng, pl);
      resolvePostAction(s, ev);
      return;
    }
    log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} – chưa ra đôi, ở lại tù (${pl.jailTurns}/3).`, 'jail');
    s.extraRoll = false;
    resolvePostAction(s, ev);
    return;
  }

  if (doubles) {
    s.doublesCount++;
    if (s.doublesCount >= 3) {
      log(s, `🎲 ${pl.name} đổ đôi 3 lần liên tiếp – vào Nhà Tù vì quá đỏ!`, 'jail');
      sendToJail(s, ev, pl);
      resolvePostAction(s, ev);
      return;
    }
  }
  s.extraRoll = doubles;
  log(s, `🎲 ${pl.name} tung ${d[0]} + ${d[1]} = ${sum}${doubles ? ' (Đổ Đôi – đi thêm lượt!)' : ''}.`);
  walk(s, ev, pl, sum);
  landOn(s, ev, rng, pl);
  resolvePostAction(s, ev);
}

function nextTurn(s: GameState, ev: GameEvent[]) {
  if (s.phase === 'gameOver') return;
  // Cúp điện chỉ trừ 1 sau mỗi vòng lượt của CHÍNH chủ ô đất đó
  const finishing = s.players[s.current];
  if (finishing && !finishing.bankrupt) {
    for (let idx = 0; idx < BOARD_SIZE; idx++) {
      const pr = s.props[idx];
      if (pr && pr.owner === finishing.id && pr.blackoutTurns > 0) {
        pr.blackoutTurns--;
        ev.push({ type: 'blackoutTick', ownerId: finishing.id, cell: idx, turnsLeft: pr.blackoutTurns });
        if (pr.blackoutTurns === 0) {
          log(s, `💡 ${BOARD[idx].name} đã có điện trở lại!`, 'info');
        }
      }
    }
  }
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
  s.pendingCell = null;
  s.dice = null;
  s.turnNo++;
  const nextPl = s.players[i];
  ev.push({ type: 'turnChange', nextPlayerId: nextPl.id, turnNo: s.turnNo });
  log(s, `— Lượt của ${nextPl.name} —`);
}

function buyPropertyWithLevel(s: GameState, ev: GameEvent[], pl: PlayerState, cell: number, price: number, level: 0 | 1 | 2 | 3) {
  const before = winProgress(s, pl.id);
  const prop = s.props[cell]!;
  prop.owner = pl.id;
  if (level > 0) {
    applyHouseDelta(s, prop, level);
  }
  ev.push({ type: 'buy', playerId: pl.id, cell, level });
  if (level > 0) ev.push({ type: 'build', cell, houses: level });
  addMoney(s, ev, pl, -price, level > 0 ? `Mua ${BOARD[cell].name} + ${level} nhà` : `Mua ${BOARD[cell].name}`);
  log(
    s,
    `🏠 ${pl.name} mua ${BOARD[cell].name}${level > 0 ? ` kèm ${level} nhà` : ''} (${formatMoney(price)}).`,
    'money',
  );
  emitNearWinIfCrossed(s, ev, pl.id, before);
}

// ----------------------------------------------------------------- luật mua / xây mới (không cần đủ bộ màu)

export function canBuyLevel(s: GameState, playerId: string, cell: number, level: 0 | 1 | 2 | 3): string | null {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!c || !p || !isOwnable(cell)) return 'Ô này không mua được';
  if (p.owner) return 'Ô này đã có chủ';
  if (c.type === 'beach' && level > 0) return 'Bãi biển không xây nhà';
  if (level < 0 || level > 3) return 'Chỉ được xây kèm tối đa 3 nhà khi mới mua';
  if (level > s.housesLeft) return 'Ngân hàng không đủ nhà';
  const pl = getPlayer(s, playerId);
  if (!pl) return 'Người chơi không hợp lệ';
  if (pl.money < buyTotalCost(cell, level)) return 'Không đủ tiền';
  return null;
}

export function canUpgradeTo(s: GameState, playerId: string, cell: number, targetLevel: 1 | 2 | 3 | 4 | 5): string | null {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!c || c.type !== 'property' || !p) return 'Ô này không nâng cấp được';
  if (p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (p.mortgaged) return 'Ô đang thế chấp';
  if (targetLevel <= p.houses || targetLevel > 5) return 'Cấp nâng không hợp lệ';
  if (targetLevel === 5) {
    if (s.hotelsLeft <= 0) return 'Ngân hàng đã hết Khách Sạn';
  } else {
    const delta = targetLevel - p.houses;
    if (delta > s.housesLeft) return 'Ngân hàng không đủ nhà';
  }
  const cost = (targetLevel - p.houses) * c.houseCost!;
  const pl = getPlayer(s, playerId);
  if (!pl || pl.money < cost) return 'Không đủ tiền';
  return null;
}

export function canBuild(s: GameState, playerId: string, cell: number): string | null {
  const c = BOARD[cell];
  const p = s.props[cell];
  if (!c || c.type !== 'property' || !p) return 'Ô này không xây được';
  if (p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (p.mortgaged) return 'Ô đang thế chấp';
  if (p.houses >= 5) return 'Đã có Khách Sạn';
  const pl = getPlayer(s, playerId)!;
  if (pl.money < c.houseCost!) return 'Không đủ tiền';
  if (p.houses === 4 && s.hotelsLeft <= 0) return 'Ngân hàng đã hết Khách Sạn';
  if (p.houses < 4 && s.housesLeft <= 0) return 'Ngân hàng đã hết nhà';
  return null;
}

export function canSell(s: GameState, playerId: string, cell: number): string | null {
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (p.houses <= 0) return 'Không có công trình';
  return null;
}

export function canMortgage(s: GameState, playerId: string, cell: number): string | null {
  const p = s.props[cell];
  if (!p || p.owner !== playerId) return 'Bạn không sở hữu ô này';
  if (p.mortgaged) return 'Đã thế chấp';
  if (p.houses > 0) return 'Phải bán hết nhà trên ô này trước';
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
  const refundPer = sellHouseRefund(cell);
  if (p.houses === 5) {
    s.hotelsLeft++;
    const back = Math.min(4, s.housesLeft);
    s.housesLeft -= back;
    const sold = 5 - back;
    p.houses = back;
    addMoney(s, ev, pl, refundPer * sold, `Bán KS ${c.name}`, { cell });
    log(s, `${pl.name} bán hạ cấp Khách Sạn ở ${c.name}, nhận ${formatMoney(refundPer * sold)}.`, 'money');
  } else {
    p.houses--;
    s.housesLeft++;
    addMoney(s, ev, pl, refundPer, `Bán nhà ${c.name}`, { cell });
    log(s, `${pl.name} bán hạ 1 cấp nhà ở ${c.name}, nhận ${formatMoney(refundPer)}.`, 'money');
  }
  ev.push({ type: 'sell', cell, houses: p.houses });
}

function doSellProperty(s: GameState, ev: GameEvent[], pl: PlayerState, cell: number, rate: number, forced: boolean) {
  const p = s.props[cell]!;
  const c = BOARD[cell];
  const refund = sellPropertyRefund(s, cell, rate);
  if (p.houses === 5) {
    s.hotelsLeft++;
  } else if (p.houses > 0) {
    s.housesLeft += p.houses;
  }
  s.props[cell] = { owner: null, houses: 0, mortgaged: false, festival: false, blackoutTurns: 0 };
  ev.push({ type: 'sellProperty', playerId: pl.id, cell, amount: refund, forced });
  if (refund > 0) {
    addMoney(s, ev, pl, refund, forced ? `Giải tỏa ${c.name}` : `Bán đứt ${c.name}`, { cell });
  }
  log(
    s,
    forced
      ? `🔨 ${pl.name} bị buộc bán giải tỏa ${c.name} về Ngân hàng, nhận ${formatMoney(refund)}.`
      : `🏷️ ${pl.name} bán đứt ${c.name} về Ngân hàng, nhận ${formatMoney(refund)}.`,
    forced ? 'warn' : 'money',
  );
}

function doMortgage(s: GameState, ev: GameEvent[], pl: PlayerState, cell: number) {
  s.props[cell]!.mortgaged = true;
  const val = mortgageValue(cell);
  addMoney(s, ev, pl, val, `Thế chấp ${BOARD[cell].name}`);
  ev.push({ type: 'mortgage', cell, mortgaged: true });
  log(s, `${pl.name} thế chấp ${BOARD[cell].name}, nhận ${formatMoney(val)}.`, 'money');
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
    if (p.houses > 0) return `Phải bán hết nhà ở ${BOARD[i].name} trước khi giao dịch`;
  }
  return null;
}

function transferBundle(s: GameState, ev: GameEvent[], from: PlayerState, to: PlayerState, b: TradeBundle) {
  if (b.money) {
    addMoney(s, ev, from, -b.money, 'Giao dịch');
    addMoney(s, ev, to, b.money, 'Giao dịch');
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
    if (money) addMoney(s, ev, creditor, money, 'Thu hồi tài sản');
    for (const i of ownedBy(s, pl.id)) s.props[i]!.owner = creditor.id;
    creditor.jailCards.push(...pl.jailCards);
    creditor.rentFreeCards += pl.rentFreeCards;
    log(s, `💀 ${pl.name} phá sản! Toàn bộ tài sản chuyển cho ${creditor.name}.`, 'warn');
  } else {
    for (const i of ownedBy(s, pl.id)) {
      s.props[i] = { owner: null, houses: 0, mortgaged: false, festival: false, blackoutTurns: 0 };
      ev.push({ type: 'mortgage', cell: i, mortgaged: false });
    }
    for (const d of pl.jailCards) {
      const list = d === 'chance' ? CHANCE_CARDS : CHEST_CARDS;
      s.decks[d].push(list.findIndex((c) => c.effect.kind === 'jailFree'));
    }
    log(s, `💀 ${pl.name} phá sản! Tài sản được trả về ngân hàng.`, 'warn');
  }
  pl.jailCards = [];
  pl.rentFreeCards = 0;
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
    endGame(s, ev, alive[0]?.id ?? null, 'bankrupt', `${alive[0]?.name ?? '?'} là người trụ lại cuối cùng`);
    return;
  }
  if (checkInstantVictory(s, ev)) return;
  if (currentPlayer(s).id === pl.id) {
    s.auction = null;
    nextTurn(s, ev);
  }
}

export function endGame(s: GameState, ev: GameEvent[], winnerId: string | null, winKind: WinKind, reason: string) {
  s.phase = 'gameOver';
  s.winner = winnerId;
  s.winKind = winKind;
  s.endReason = reason;
  s.trade = null;
  s.auction = null;
  s.pendingCell = null;
  s.turnDeadline = null;
  s.animLockUntil = null;
  ev.push({ type: 'gameOver', winner: winnerId, winKind, reason });
  log(s, `🏆 ${nameOf(s, winnerId)} chiến thắng! (${reason})`, 'win');
}

/** Ván nhanh hết giờ: người có tổng tài sản cao nhất thắng */
export function endByTime(s: GameState): GameEvent[] {
  const ev: GameEvent[] = [];
  const ranked = activePlayers(s).sort((a, b) => netWorth(s, b.id) - netWorth(s, a.id));
  endGame(
    s,
    ev,
    ranked[0]?.id ?? null,
    'time',
    `hết giờ – tổng tài sản cao nhất ${formatMoney(netWorth(s, ranked[0].id))}`,
  );
  s.seq++;
  return ev;
}

function finishAuction(s: GameState, ev: GameEvent[]) {
  const a = s.auction!;
  s.auction = null;
  const winner = getPlayer(s, a.highBidder);
  if (winner && a.highBid > 0 && winner.money >= a.highBid) {
    buyPropertyWithLevel(s, ev, winner, a.cell, a.highBid, 0);
    log(s, `🔨 ${winner.name} thắng đấu giá ${BOARD[a.cell].name} với ${formatMoney(a.highBid)}.`, 'money');
  } else {
    log(s, `🔨 Không ai mua ${BOARD[a.cell].name}.`);
  }
  ev.push({ type: 'auction', status: 'end', cell: a.cell });
  s.phase = 'preRoll';
  resolvePostAction(s, ev);
}

function auctionMaybeEnd(s: GameState, ev: GameEvent[]) {
  const a = s.auction!;
  const bidders = activePlayers(s).filter((p) => !a.passed.includes(p.id));
  if (bidders.length === 0 || (bidders.length === 1 && a.highBidder === bidders[0].id)) finishAuction(s, ev);
}

/** Xử lý các mốc thời gian (đấu giá, giao dịch hết hạn). */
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

  if (debt) {
    const anyone = ['resign', 'rejectTrade', 'cancelTrade'];
    const debtorOnly = ['sell', 'sellProperty', 'mortgage', 'payDebt', 'bankrupt'];
    if (!anyone.includes(a.type) && !(inDebt && debtorOnly.includes(a.type))) {
      return fail(`Đang chờ ${nameOf(s, debt.debtor)} thanh toán khoản nợ`);
    }
  }

  switch (a.type) {
    case 'roll': {
      if (!isCurrent) return fail('Chưa tới lượt bạn');
      if (s.phase !== 'preRoll') return fail('Không thể tung xúc xắc lúc này');
      doRoll(s, ev, rng, pl);
      break;
    }
    case 'payJail': {
      if (!isCurrent || s.phase !== 'preRoll' || !pl.inJail) return fail('Không thể nộp bảo lãnh lúc này');
      if (pl.money < JAIL_FINE) return fail('Không đủ tiền bảo lãnh');
      addMoney(s, ev, pl, -JAIL_FINE, 'Bảo lãnh ra tù');
      pl.inJail = false;
      pl.jailTurns = 0;
      ev.push({ type: 'freed', playerId: pl.id });
      log(s, `${pl.name} nộp bảo lãnh ${formatMoney(JAIL_FINE)} để ra tù.`, 'jail');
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
      log(s, `${pl.name} dùng Thẻ Ra Khám Miễn Phí.`, 'jail');
      break;
    }
    case 'buy': {
      if (!isCurrent || s.phase !== 'awaitBuy' || s.pendingCell == null) return fail('Không thể mua lúc này');
      const cell = s.pendingCell;
      const level = (a.level ?? 0) as 0 | 1 | 2 | 3;
      const err = canBuyLevel(s, playerId, cell, level);
      if (err) return fail(err);
      const total = buyTotalCost(cell, level);
      buyPropertyWithLevel(s, ev, pl, cell, total, level);
      s.pendingCell = null;
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'upgrade': {
      if (!isCurrent || s.phase !== 'awaitUpgrade' || s.pendingCell == null) return fail('Không thể nâng cấp lúc này');
      const cell = s.pendingCell;
      const err = canUpgradeTo(s, playerId, cell, a.level);
      if (err) return fail(err);
      const before = winProgress(s, pl.id);
      const prop = s.props[cell]!;
      const c = BOARD[cell];
      const delta = a.level - prop.houses;
      const cost = delta * c.houseCost!;
      applyHouseDelta(s, prop, a.level);
      ev.push({ type: 'build', cell, houses: a.level });
      addMoney(
        s,
        ev,
        pl,
        -cost,
        a.level === 5 ? `Xây Khách Sạn ${c.name}` : `Nâng cấp ${c.name} (${a.level} nhà)`,
      );
      log(
        s,
        `🏗️ ${pl.name} nâng cấp ${c.name} lên ${a.level === 5 ? 'Khách Sạn' : a.level + ' nhà'} (${formatMoney(cost)}).`,
        'money',
      );
      emitNearWinIfCrossed(s, ev, pl.id, before);
      s.pendingCell = null;
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'decline': {
      if (!isCurrent || s.pendingCell == null || (s.phase !== 'awaitBuy' && s.phase !== 'awaitUpgrade')) {
        return fail('Không thể bỏ qua lúc này');
      }
      const cell = s.pendingCell;
      if (s.phase === 'awaitBuy' && s.options.auction) {
        s.phase = 'auction';
        s.auction = { cell, highBid: 0, highBidder: null, passed: [], endsAt: now + AUCTION_FIRST_MS };
        s.pendingCell = null;
        ev.push({ type: 'auction', status: 'start', cell });
        log(s, `🔨 ${pl.name} không mua ${BOARD[cell].name} – bắt đầu đấu giá!`);
      } else {
        log(s, s.phase === 'awaitBuy' ? `${pl.name} không mua ${BOARD[cell].name}.` : `${pl.name} giữ nguyên cấp nhà ở ${BOARD[cell].name}.`);
        s.pendingCell = null;
        s.phase = 'preRoll';
        resolvePostAction(s, ev);
      }
      break;
    }
    case 'chooseFestival': {
      if (!isCurrent || s.phase !== 'awaitFestival') return fail('Không thể chọn ô Lễ Hội lúc này');
      const p = s.props[a.cell];
      if (!p || p.owner !== playerId) return fail('Hãy chọn một mảnh đất của chính bạn');
      if (p.mortgaged) return fail('Ô đang thế chấp không mở Lễ Hội được');
      if (p.festival) return fail('Ô này đang có Lễ Hội rồi');
      p.festival = true;
      ev.push({ type: 'festivalSet', playerId: pl.id, cell: a.cell });
      log(s, `🎉 ${pl.name} mở Lễ Hội (×2 tiền thuê) tại ${BOARD[a.cell].name}!`, 'corner');
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'chooseAirport': {
      if (!isCurrent || s.phase !== 'awaitAirport') return fail('Không thể chọn điểm đến Sân Bay lúc này');
      if (!Number.isInteger(a.cell) || a.cell < 0 || a.cell >= BOARD_SIZE || a.cell === AIRPORT_INDEX) {
        return fail('Điểm đến không hợp lệ');
      }
      ev.push({ type: 'move', playerId: pl.id, from: AIRPORT_INDEX, to: a.cell, steps: 0, mode: 'fly' });
      pl.position = a.cell;
      log(s, `✈️ ${pl.name} bay thẳng từ Sân Bay tới ${BOARD[a.cell].name}!`, 'corner');
      s.phase = 'preRoll';
      landOn(s, ev, rng, pl);
      resolvePostAction(s, ev);
      break;
    }
    case 'chooseDemolish': {
      if (!isCurrent || s.phase !== 'awaitDemolish') return fail('Không thể phá nhà lúc này');
      const allowed = eligibleDemolishCells(s, playerId);
      if (!allowed.includes(a.cell)) return fail('Hãy chọn 1 căn nhà của đối thủ (Lv1+)');
      const prop = s.props[a.cell]!;
      const ownerId = prop.owner!;
      const prevHouses = prop.houses;
      let nextHouses: number;
      if (prevHouses === 5) {
        const back = Math.min(4, s.housesLeft);
        s.hotelsLeft++;
        s.housesLeft -= back;
        nextHouses = back;
      } else {
        s.housesLeft++;
        nextHouses = prevHouses - 1;
      }
      prop.houses = nextHouses;
      ev.push({ type: 'demolish', byPlayerId: playerId, ownerId, cell: a.cell, prevHouses, houses: nextHouses });
      log(
        s,
        `💥 ${pl.name} phá hạ 1 cấp tại ${BOARD[a.cell].name} của ${nameOf(s, ownerId)} (${prevHouses === 5 ? 'Khách Sạn' : `Lv${prevHouses}`} → ${nextHouses === 0 ? 'Đất trống' : `Lv${nextHouses}`})!`,
        'warn',
      );
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'chooseBlackout': {
      if (!isCurrent || s.phase !== 'awaitBlackout') return fail('Không thể cúp điện lúc này');
      const allowed = eligibleBlackoutCells(s, playerId);
      if (!allowed.includes(a.cell)) return fail('Hãy chọn 1 ô đất hợp lệ của đối thủ');
      const prop = s.props[a.cell]!;
      const ownerId = prop.owner!;
      prop.blackoutTurns = 3;
      ev.push({ type: 'blackoutSet', byPlayerId: playerId, ownerId, cell: a.cell, turns: 3 });
      log(
        s,
        `⚡ ${pl.name} cúp điện ${BOARD[a.cell].name} của ${nameOf(s, ownerId)} trong 3 vòng!`,
        'warn',
      );
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'chooseForcedGift': {
      if (!isCurrent || s.phase !== 'awaitForcedGift') return fail('Không thể tặng nhà lúc này');
      const prop = s.props[a.cell];
      if (!prop || prop.owner !== playerId) return fail('Hãy chọn 1 mảnh đất của bạn');
      const opponents = activePlayers(s).filter((o) => o.id !== playerId);
      if (opponents.length === 0) return fail('Không có đối thủ hợp lệ');
      const target =
        (a.to ? opponents.find((o) => o.id === a.to) : null) ??
        opponents.slice().sort((x, y) => netWorth(s, x.id) - netWorth(s, y.id))[0];
      const before = winProgress(s, target.id);
      prop.owner = target.id;
      ev.push({ type: 'giftProperty', fromId: playerId, toId: target.id, cell: a.cell, forced: true });
      log(
        s,
        `😱 ${pl.name} bị buộc tặng ${BOARD[a.cell].name} cho ${target.name}!`,
        'warn',
      );
      emitNearWinIfCrossed(s, ev, target.id, before);
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'chooseForcedSell': {
      if (!isCurrent || s.phase !== 'awaitForcedSell') return fail('Không thể bán giải tỏa lúc này');
      const prop = s.props[a.cell];
      if (!prop || prop.owner !== playerId) return fail('Hãy chọn 1 mảnh đất của bạn');
      doSellProperty(s, ev, pl, a.cell, 0.6, true);
      s.phase = 'preRoll';
      resolvePostAction(s, ev);
      break;
    }
    case 'sellProperty': {
      if (s.phase === 'auction' && !inDebt) return fail('Đang đấu giá');
      if (!inDebt && (!isCurrent || s.phase !== 'preRoll')) {
        return fail('Chỉ bán đứt được trong lượt của bạn hoặc khi đang nợ');
      }
      const err = canSellProperty(s, playerId, a.cell);
      if (err) return fail(err);
      doSellProperty(s, ev, pl, a.cell, 0.65, false);
      break;
    }
    case 'giftProperty': {
      if (!isCurrent || s.phase !== 'preRoll' || s.debts.length > 0) {
        return fail('Chỉ tặng nhà được trong lượt của bạn');
      }
      const err = canGiftProperty(s, playerId, a.cell, a.to);
      if (err) return fail(err);
      const target = getPlayer(s, a.to)!;
      const before = winProgress(s, target.id);
      s.props[a.cell]!.owner = target.id;
      ev.push({ type: 'giftProperty', fromId: playerId, toId: target.id, cell: a.cell, forced: false });
      log(
        s,
        `🎁 ${pl.name} hào phóng tặng ${BOARD[a.cell].name} cho ${target.name}!`,
        'corner',
      );
      emitNearWinIfCrossed(s, ev, target.id, before);
      checkInstantVictory(s, ev);
      break;
    }
    case 'build': {
      if (!isCurrent || s.phase !== 'preRoll') return fail('Chỉ được xây thêm trong lượt của bạn trước khi tung');
      const err = canBuild(s, playerId, a.cell);
      if (err) return fail(err);
      const before = winProgress(s, pl.id);
      const p = s.props[a.cell]!;
      const c = BOARD[a.cell];
      const nextLv = p.houses + 1;
      applyHouseDelta(s, p, nextLv);
      ev.push({ type: 'build', cell: a.cell, houses: nextLv });
      addMoney(s, ev, pl, -c.houseCost!, nextLv === 5 ? `Xây Khách Sạn ${c.name}` : `Xây nhà ${c.name}`);
      log(
        s,
        `🏗️ ${pl.name} xây ${nextLv === 5 ? 'Khách Sạn' : 'nhà thứ ' + nextLv} ở ${c.name} (${formatMoney(c.houseCost!)}).`,
        'money',
      );
      emitNearWinIfCrossed(s, ev, pl.id, before);
      checkInstantVictory(s, ev);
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
      if (!isCurrent || !['preRoll', 'awaitBuy', 'awaitUpgrade'].includes(s.phase)) {
        return fail('Chỉ được chuộc sổ trong lượt của bạn');
      }
      const err = canUnmortgage(s, playerId, a.cell);
      if (err) return fail(err);
      const cost = unmortgageCost(a.cell);
      s.props[a.cell]!.mortgaged = false;
      addMoney(s, ev, pl, -cost, `Chuộc sổ ${BOARD[a.cell].name}`);
      ev.push({ type: 'mortgage', cell: a.cell, mortgaged: false });
      log(s, `${pl.name} chuộc sổ ${BOARD[a.cell].name} (${formatMoney(cost)}).`, 'money');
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
      const offer = sanitizeBundle(a.offer);
      const request = sanitizeBundle(a.request);
      if (!offer || !request) return fail('Dữ liệu giao dịch không hợp lệ');
      if (!offer.money && !offer.props.length && !offer.jailCards && !request.money && !request.props.length && !request.jailCards) {
        return fail('Giao dịch trống');
      }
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
      const bFrom = winProgress(s, from.id);
      const bTo = winProgress(s, pl.id);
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
      emitNearWinIfCrossed(s, ev, from.id, bFrom);
      emitNearWinIfCrossed(s, ev, pl.id, bTo);
      checkInstantVictory(s, ev);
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
      addMoney(s, ev, pl, -debt.amount, debt.reason);
      const cr = getPlayer(s, debt.creditor);
      if (cr && !cr.bankrupt) addMoney(s, ev, cr, debt.amount, debt.reason);
      log(s, `${pl.name} đã trả xong ${formatMoney(debt.amount)} cho ${nameOf(s, debt.creditor)} (${debt.reason}).`, 'money');
      if (s.debts.length === 0) {
        s.phase = 'preRoll';
        resolvePostAction(s, ev);
      }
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
  if (
    !Number.isFinite(money) ||
    !Number.isFinite(jailCards) ||
    props.some((x) => !Number.isInteger(x) || x < 0 || x >= BOARD_SIZE)
  ) {
    return null;
  }
  return { money: Math.floor(money), jailCards: Math.floor(jailCards), props };
}

// ----------------------------------------------------------------- tự động hành động khi hết giờ

export function timeoutAction(s: GameState, playerId: string, pickRandom?: (n: number) => number): Action | null {
  const pl = getPlayer(s, playerId);
  if (!pl || pl.bankrupt || s.phase === 'gameOver') return null;
  const debt = s.debts[0];
  if (debt && debt.debtor === playerId) return liquidationStep(s, playerId, debt.amount);
  if (currentPlayer(s).id !== playerId) return null;
  const pick = (arr: number[]) => {
    const idx = pickRandom ? pickRandom(arr.length) : Math.floor(Math.random() * arr.length);
    return arr[Math.max(0, Math.min(arr.length - 1, idx))];
  };
  switch (s.phase) {
    case 'preRoll':
      return { type: 'roll' };
    case 'awaitBuy':
    case 'awaitUpgrade':
      return { type: 'decline' };
    case 'awaitFestival': {
      const choices = eligibleFestivalCells(s, playerId);
      return choices.length > 0 ? { type: 'chooseFestival', cell: pick(choices) } : null;
    }
    case 'awaitAirport': {
      const choices = Array.from({ length: BOARD_SIZE }, (_, i) => i).filter((i) => i !== AIRPORT_INDEX);
      return { type: 'chooseAirport', cell: pick(choices) };
    }
    case 'awaitDemolish': {
      const choices = eligibleDemolishCells(s, playerId);
      return choices.length > 0 ? { type: 'chooseDemolish', cell: pick(choices) } : null;
    }
    case 'awaitBlackout': {
      const choices = eligibleBlackoutCells(s, playerId);
      return choices.length > 0 ? { type: 'chooseBlackout', cell: pick(choices) } : null;
    }
    case 'awaitForcedGift': {
      const choices = ownedBy(s, playerId);
      return choices.length > 0 ? { type: 'chooseForcedGift', cell: pick(choices) } : null;
    }
    case 'awaitForcedSell': {
      const choices = ownedBy(s, playerId);
      return choices.length > 0 ? { type: 'chooseForcedSell', cell: pick(choices) } : null;
    }
    default:
      return null;
  }
}

export function liquidationStep(s: GameState, playerId: string, amount: number): Action {
  const pl = getPlayer(s, playerId)!;
  if (pl.money >= amount) return { type: 'payDebt' };
  if (liquidationValue(s, playerId) < amount) return { type: 'bankrupt' };
  const owned = ownedBy(s, playerId);
  const mortgageable = owned
    .filter((i) => !canMortgage(s, playerId, i))
    .sort((a, b) => (BOARD[a].price ?? 0) - (BOARD[b].price ?? 0));
  if (mortgageable.length) return { type: 'mortgage', cell: mortgageable[0] };
  const sellable = owned
    .filter((i) => !canSell(s, playerId, i))
    .sort((a, b) => (BOARD[a].houseCost ?? 0) - (BOARD[b].houseCost ?? 0));
  if (sellable.length) return { type: 'sell', cell: sellable[0] };
  if (owned.length) {
    const cheapest = owned.slice().sort((a, b) => sellPropertyRefund(s, a, 0.65) - sellPropertyRefund(s, b, 0.65))[0];
    return { type: 'sellProperty', cell: cheapest };
  }
  return { type: 'bankrupt' };
}
