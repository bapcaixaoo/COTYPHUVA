import { describe, expect, it } from 'vitest';
import {
  AIRPORT_INDEX,
  ALL_GROUPS,
  BEACHES,
  BOARD,
  BOARD_SIZE,
  FESTIVAL_INDEX,
  GROUP_MEMBERS,
  JAIL_INDEX,
  MAX_HOTELS,
  MAX_HOUSES,
  SELL_VALUE_RATE,
  START_INDEX,
  VIP_TAX_INDEX,
  buyTotalCost,
} from '../shared/board';
import {
  actorId,
  applyAction,
  calculateVipTax,
  canBuild,
  canBuyLevel,
  canUpgradeTo,
  countBuildings,
  createGame,
  currentPlayer,
  eligibleDemolishCells,
  eligibleForcedGiftCells,
  eligibleForcedSellCells,
  ownsGroup,
  rentFor,
  sellHouseRefund,
  sellPropertyRefund,
  tick,
  timeoutAction,
  winProgress,
} from '../shared/engine';
import crypto from 'node:crypto';
import { DEFAULT_OPTIONS, PLAYER_COLORS, TOKENS, type Action, type GameState, type Rng } from '../shared/types';

function mkGame(n = 2, opts = {}) {
  const rng: Rng = {
    nextInts: (ranges) => ranges.map((r) => crypto.randomInt(Math.max(1, r))),
  };
  const players = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i,
    name: 'Người chơi ' + (i + 1),
    color: PLAYER_COLORS[i],
    token: TOKENS[i],
  }));
  const { state } = createGame(players, { ...DEFAULT_OPTIONS, ...opts }, rng);
  return { state, rng };
}

function fixedRng(seq: number[][]): Rng {
  let k = 0;
  return { nextInts: (ranges) => (seq[k++] ?? ranges.map(() => 0)) };
}

function invariants(s: GameState) {
  let houses = 0;
  let hotels = 0;
  for (const p of s.props) {
    if (!p) continue;
    if (p.houses === 5) hotels++;
    else houses += p.houses;
    expect(p.houses).toBeGreaterThanOrEqual(0);
    expect(p.houses).toBeLessThanOrEqual(5);
  }
  expect(houses + s.housesLeft).toBe(MAX_HOUSES);
  expect(hotels + s.hotelsLeft).toBe(MAX_HOTELS);
  for (const pl of s.players) {
    if (!pl.bankrupt) expect(pl.money).toBeGreaterThanOrEqual(0);
  }
}

function simpleTestPolicy(s: GameState, playerId: string): Action | null {
  const pl = s.players.find((p) => p.id === playerId);
  if (!pl || pl.bankrupt || s.phase === 'gameOver') return null;
  if (s.debts.length && s.debts[0].debtor === playerId) return timeoutAction(s, playerId);
  if (s.phase === 'auction' && s.auction) {
    if (s.auction.passed.includes(playerId) || s.auction.highBidder === playerId) return null;
    const price = BOARD[s.auction.cell].price ?? 0;
    const nextBid = s.auction.highBid + 20;
    if (nextBid <= price && pl.money >= nextBid + 150) return { type: 'bid', amount: nextBid };
    return { type: 'passAuction' };
  }
  if (currentPlayer(s).id !== playerId) return null;
  if (s.phase === 'awaitBuy' && s.pendingCell !== null) {
    if (!canBuyLevel(s, playerId, s.pendingCell, 1) && pl.money >= buyTotalCost(s.pendingCell, 1) + 200) {
      return { type: 'buy', level: 1 };
    }
    if (!canBuyLevel(s, playerId, s.pendingCell, 0)) {
      return { type: 'buy', level: 0 };
    }
    return { type: 'decline' };
  }
  if (s.phase === 'awaitUpgrade' && s.pendingCell !== null) {
    const h = s.props[s.pendingCell]!.houses;
    const target = Math.min(5, h + 1) as 1 | 2 | 3 | 4 | 5;
    if (!canUpgradeTo(s, playerId, s.pendingCell, target)) {
      return { type: 'upgrade', level: target };
    }
    return { type: 'decline' };
  }
  if (s.phase === 'preRoll') {
    for (let i = 0; i < BOARD_SIZE; i++) {
      if (s.props[i]?.owner === playerId && BOARD[i].type === 'property' && !canBuild(s, playerId, i)) {
        if (pl.money >= (BOARD[i].houseCost ?? 0) + 250) return { type: 'build', cell: i };
      }
    }
    return { type: 'roll' };
  }
  return timeoutAction(s, playerId);
}

function simulate(n: number, opts = {}) {
  const { state: s, rng } = mkGame(n, opts);
  let now = Date.now();
  let steps = 0;
  while (s.phase !== 'gameOver' && steps < 12000) {
    steps++;
    now += 500;
    tick(s, now);
    let acted = false;
    for (const p of s.players) {
      const a = simpleTestPolicy(s, p.id);
      if (!a) continue;
      const r = applyAction(s, p.id, a, rng, now);
      if (!r.ok) {
        const t = timeoutAction(s, p.id);
        if (t) applyAction(s, p.id, t, rng, now);
      }
      acted = true;
      invariants(s);
      break;
    }
    if (!acted) now += 10000;
    if (s.turnNo > 400) break;
  }
  return { s, steps };
}

describe('engine 32-tile Vietnam', () => {
  it('tạo ván 32 ô hợp lệ với tiền khởi đầu 2000K', () => {
    const { state } = mkGame(2);
    expect(BOARD).toHaveLength(BOARD_SIZE);
    expect(BOARD_SIZE).toBe(32);
    expect(state.players.every((p) => p.money === 2000)).toBe(true);
    expect(state.decks.chance).toHaveLength(16);
    expect(state.decks.chest).toHaveLength(16);
    expect(actorId(state)).toBe(state.players[state.current].id);
  });

  it('mua đất trống chỉ kèm tối đa 1 nhà (không nhảy cấp cao) & tự qua lượt', () => {
    const { state: s } = mkGame(2);
    s.current = 0;
    const me = s.players[0].id;
    s.players[0].position = 0;
    // Tung 1+2=3 -> Bến Tre (index 3, price 80, houseCost 40)
    const rng = fixedRng([[0, 1]]);
    const rRoll = applyAction(s, me, { type: 'roll' }, rng);
    expect(rRoll.ok).toBe(true);
    expect(s.phase).toBe('awaitBuy');
    expect(s.pendingCell).toBe(3);

    // Chặn nhảy lên 2 hoặc 3 nhà ngay lượt đầu mua
    expect(applyAction(s, me, { type: 'buy', level: 2 as unknown as 1 }, rng).ok).toBe(false);
    expect(applyAction(s, me, { type: 'buy', level: 3 as unknown as 1 }, rng).ok).toBe(false);

    const rBuy = applyAction(s, me, { type: 'buy', level: 1 }, rng);
    expect(rBuy.ok).toBe(true);
    expect(s.props[3]!.owner).toBe(me);
    expect(s.props[3]!.houses).toBe(1);
    expect(s.players[0].money).toBe(2000 - (80 + 40));
    expect(s.housesLeft).toBe(MAX_HOUSES - 1);
    // Tự động chuyển sang lượt người chơi 2
    expect(s.current).toBe(1);
    expect(s.phase).toBe('preRoll');
  });

  it('vào lại đất mình nâng tối đa +1 cấp/lượt ghé (cấm nhảy cấp) & kiểm tra kho nhà', () => {
    const { state: s } = mkGame(2);
    s.current = 0;
    const me = s.players[0].id;
    s.props[3]!.owner = me;
    s.props[3]!.houses = 3;
    s.housesLeft -= 3;
    s.players[0].position = 1;
    const rng = fixedRng([[0, 0]]); // 1+1=2 -> index 3 (đôi)
    applyAction(s, me, { type: 'roll' }, rng);
    expect(s.phase).toBe('awaitUpgrade');
    expect(s.pendingCell).toBe(3);

    // Cấm nhảy thẳng từ 3 lên 5 (Khách Sạn)
    const rJump = applyAction(s, me, { type: 'upgrade', level: 5 }, rng);
    expect(rJump.ok).toBe(false);
    expect(s.props[3]!.houses).toBe(3);

    // Chỉ được nâng +1 cấp (3 -> 4)
    const rUp1 = applyAction(s, me, { type: 'upgrade', level: 4 }, rng);
    expect(rUp1.ok).toBe(true);
    expect(s.props[3]!.houses).toBe(4);
    expect(s.housesLeft).toBe(MAX_HOUSES - 4);
    // Vì đổ đôi nên giữ lượt để tung tiếp
    expect(s.current).toBe(0);
    expect(s.phase).toBe('preRoll');

    // Khóa cứng tối đa +1 cấp/lượt trên cùng 1 ô khi chủ động build trong preRoll
    s.props[1]!.owner = me;
    s.props[1]!.houses = 1;
    s.housesLeft -= 1;
    expect(applyAction(s, me, { type: 'build', cell: 1 }, rng).ok).toBe(true);
    expect(s.props[1]!.houses).toBe(2);
    expect(canBuild(s, me, 1)).toBeTruthy();
    expect(applyAction(s, me, { type: 'build', cell: 1 }, rng).ok).toBe(false);

    // Lượt ghé sau: từ 4 lên 5 (Khách Sạn)
    s.upgradedCellsThisTurn = [];
    s.props[3]!.houses = 4;
    s.pendingCell = 3;
    s.phase = 'awaitUpgrade';
    const rUpHotel = applyAction(s, me, { type: 'upgrade', level: 5 }, rng);
    expect(rUpHotel.ok).toBe(true);
    expect(s.props[3]!.houses).toBe(5);
    expect(s.hotelsLeft).toBe(MAX_HOTELS - 1);
    expect(s.housesLeft).toBe(MAX_HOUSES - 2);
  });

  it('4 ô góc: Start Gift, Nhà Tù, Lễ Hội, Sân Bay', () => {
    // Start Gift (+400K)
    const g1 = mkGame(2);
    g1.state.current = 0;
    g1.state.players[0].position = 30;
    const rStart = applyAction(g1.state, g1.state.players[0].id, { type: 'roll' }, fixedRng([[0, 0], [0]])); // +2 -> 0, gift=0 (+400)
    expect(rStart.ok).toBe(true);
    expect(g1.state.players[0].position).toBe(START_INDEX);
    expect(g1.state.players[0].money).toBe(2000 + 200 + 400);

    // Nhà Tù (đáp thẳng ô 8)
    const g2 = mkGame(2);
    g2.state.current = 0;
    g2.state.players[0].position = 6;
    applyAction(g2.state, g2.state.players[0].id, { type: 'roll' }, fixedRng([[0, 0]])); // +2 -> 8
    expect(g2.state.players[0].position).toBe(JAIL_INDEX);
    expect(g2.state.players[0].inJail).toBe(true);

    // Lễ Hội (×2 tiền thuê)
    const g3 = mkGame(2);
    g3.state.current = 0;
    const me3 = g3.state.players[0].id;
    g3.state.props[1]!.owner = me3;
    g3.state.players[0].position = 14;
    applyAction(g3.state, me3, { type: 'roll' }, fixedRng([[0, 0]])); // +2 -> 16
    expect(g3.state.phase).toBe('awaitFestival');
    const baseRent = rentFor(g3.state, 1);
    const rFest = applyAction(g3.state, me3, { type: 'chooseFestival', cell: 1 }, fixedRng([]));
    expect(rFest.ok).toBe(true);
    expect(g3.state.props[1]!.festival).toBe(true);
    expect(rentFor(g3.state, 1)).toBe(baseRent * 2);

    // Sân Bay (luôn bay theo chiều kim đồng hồ, qua ô Start +200K)
    const g4 = mkGame(2);
    g4.state.current = 0;
    const me4 = g4.state.players[0].id;
    g4.state.players[0].position = 22;
    applyAction(g4.state, me4, { type: 'roll' }, fixedRng([[0, 0]])); // +2 -> 24
    expect(g4.state.phase).toBe('awaitAirport');
    const rFly = applyAction(g4.state, me4, { type: 'chooseAirport', cell: 31 }, fixedRng([]));
    expect(rFly.ok).toBe(true);
    expect(g4.state.players[0].position).toBe(31);
    expect(g4.state.players[0].money).toBe(2000);
    expect(rFly.events.some((e) => e.type === 'passGo')).toBe(false);
    expect(rFly.events.some((e) => e.type === 'move' && e.mode === 'fly' && e.steps === 7 && !e.passedGo)).toBe(true);
    expect(g4.state.phase).toBe('awaitBuy');

    // Sân Bay bay qua Start (24 -> 5): steps=13, +200K
    const g5 = mkGame(2);
    g5.state.current = 0;
    const me5 = g5.state.players[0].id;
    g5.state.players[0].position = AIRPORT_INDEX;
    g5.state.phase = 'awaitAirport';
    const rFlyGo = applyAction(g5.state, me5, { type: 'chooseAirport', cell: 5 }, fixedRng([]));
    expect(rFlyGo.ok).toBe(true);
    expect(g5.state.players[0].position).toBe(5);
    expect(g5.state.players[0].money).toBe(2200);
    expect(rFlyGo.events.some((e) => e.type === 'passGo' && e.amount === 200)).toBe(true);
    expect(rFlyGo.events.some((e) => e.type === 'move' && e.mode === 'fly' && e.steps === 13 && e.passedGo === true)).toBe(true);

    // Sân Bay đáp đúng Start (24 -> 0): +200K lương qua vạch + quà Start (+400K với rng [0])
    const g6 = mkGame(2);
    g6.state.current = 0;
    const me6 = g6.state.players[0].id;
    g6.state.players[0].position = AIRPORT_INDEX;
    g6.state.phase = 'awaitAirport';
    const rFlyStart = applyAction(g6.state, me6, { type: 'chooseAirport', cell: START_INDEX }, fixedRng([[0]]));
    expect(rFlyStart.ok).toBe(true);
    expect(g6.state.players[0].position).toBe(START_INDEX);
    expect(g6.state.players[0].money).toBe(2600);
    expect(rFlyStart.events.some((e) => e.type === 'passGo' && e.amount === 200)).toBe(true);
    expect(FESTIVAL_INDEX).toBe(16);
    expect(AIRPORT_INDEX).toBe(24);
  });

  it('Thẻ Miễn Tiền Thuê chặn tự động tiền thuê', () => {
    const { state: s } = mkGame(2);
    s.current = 0;
    const [a, b] = s.players;
    s.props[31]!.owner = b.id;
    s.props[31]!.houses = 5;
    a.rentFreeCards = 1;
    a.position = 29;
    const res = applyAction(s, a.id, { type: 'roll' }, fixedRng([[0, 0]])); // +2 -> 31
    expect(res.ok).toBe(true);
    expect(a.rentFreeCards).toBe(0);
    expect(a.money).toBe(2000);
    expect(s.debts).toHaveLength(0);
  });

  it('3 điều kiện thắng tức thì: Chúa Đảo (4 bãi biển), 6 Khách Sạn, 3 Nhóm Màu', () => {
    // 1) Chúa Đảo 4 Bãi Biển (4, 12, 20, 28)
    const g1 = mkGame(2);
    g1.state.current = 0;
    const me1 = g1.state.players[0].id;
    g1.state.props[4]!.owner = me1;
    g1.state.props[12]!.owner = me1;
    g1.state.props[20]!.owner = me1;
    g1.state.pendingCell = 28;
    g1.state.phase = 'awaitBuy';
    applyAction(g1.state, me1, { type: 'buy', level: 0 }, fixedRng([]));
    expect(g1.state.phase).toBe('gameOver');
    expect(g1.state.winKind).toBe('beaches4');
    expect(g1.state.winner).toBe(me1);

    // 2) Ông Trùm 6 Khách Sạn
    const g2 = mkGame(2);
    g2.state.current = 0;
    const me2 = g2.state.players[0].id;
    for (const idx of [1, 3, 5, 6, 7]) {
      g2.state.props[idx]!.owner = me2;
      g2.state.props[idx]!.houses = 5;
      g2.state.hotelsLeft--;
    }
    g2.state.props[9]!.owner = me2;
    g2.state.props[9]!.houses = 4;
    g2.state.pendingCell = 9;
    g2.state.phase = 'awaitUpgrade';
    applyAction(g2.state, me2, { type: 'upgrade', level: 5 }, fixedRng([]));
    expect(g2.state.phase).toBe('gameOver');
    expect(g2.state.winKind).toBe('hotels6');
    expect(winProgress(g2.state, me2).hotels).toBe(6);

    // 3) Độc Quyền 3 Nhóm Màu (lime: 1,3 | sky: 5,6,7 | coral: 9,11)
    const g3 = mkGame(2);
    g3.state.current = 0;
    const me3 = g3.state.players[0].id;
    for (const idx of [1, 3, 5, 6, 7, 9]) {
      g3.state.props[idx]!.owner = me3;
    }
    expect(ownsGroup(g3.state, me3, 'lime')).toBe(true);
    expect(ownsGroup(g3.state, me3, 'sky')).toBe(true);
    expect(ownsGroup(g3.state, me3, 'coral')).toBe(false);
    g3.state.pendingCell = 11;
    g3.state.phase = 'awaitBuy';
    applyAction(g3.state, me3, { type: 'buy', level: 0 }, fixedRng([]));
    expect(g3.state.phase).toBe('gameOver');
    expect(g3.state.winKind).toBe('monopoly3');
  });

  it('mô phỏng 60 ván 1v1 đảm bảo invariants', () => {
    let finished = 0;
    for (let g = 0; g < 60; g++) {
      const { s } = simulate(2);
      if (s.phase === 'gameOver') finished++;
    }
    expect(finished).toBeGreaterThan(25);
  });

  it('mô phỏng 20 ván 4 người đảm bảo invariants', () => {
    for (let g = 0; g < 20; g++) simulate(4);
  });

  it('đã tắt tính năng đấu giá và trao đổi đất', () => {
    const { state: s } = mkGame(2, { auction: true });
    s.current = 0;
    const [a, b] = s.players;
    s.pendingCell = 1;
    s.phase = 'awaitBuy';
    const rDec = applyAction(s, a.id, { type: 'decline' }, fixedRng([]));
    expect(rDec.ok).toBe(true);
    expect(s.phase).toBe('preRoll');
    expect(s.auction).toBeNull();

    const rBid = applyAction(s, a.id, { type: 'bid', amount: 100 }, fixedRng([]));
    expect(rBid.ok).toBe(false);
    const rTrade = applyAction(
      s,
      a.id,
      { type: 'proposeTrade', to: b.id, offer: { money: 10, props: [], jailCards: 0 }, request: { money: 0, props: [], jailCards: 0 } },
      fixedRng([]),
    );
    expect(rTrade.ok).toBe(false);
  });

  it('6 cơ chế mới: Phá nhà, Cúp điện 3 vòng của chủ nhà, Tặng nhà, Buộc tặng, Bán đứt/Hạ cấp & Buộc bán', () => {
    // 1) Phá nhà (Lv5 -> Lv4 giữ invariant, Lv1 -> Lv0)
    const g1 = mkGame(2);
    g1.state.current = 0;
    const [a1, b1] = g1.state.players;
    g1.state.props[3]!.owner = b1.id;
    g1.state.props[3]!.houses = 5;
    g1.state.hotelsLeft--;
    g1.state.phase = 'awaitDemolish';
    const rDem = applyAction(g1.state, a1.id, { type: 'chooseDemolish', cell: 3 }, fixedRng([]));
    expect(rDem.ok).toBe(true);
    expect(g1.state.props[3]!.houses).toBe(4);
    expect(g1.state.hotelsLeft).toBe(MAX_HOTELS);
    expect(g1.state.housesLeft).toBe(MAX_HOUSES - 4);
    invariants(g1.state);

    // 2) Cúp điện: chỉ trừ sau vòng lượt CỦA CHÍNH CHỦ NHÀ, miễn tiền thuê & không tốn thẻ rentFree
    const g2 = mkGame(2);
    g2.state.current = 0;
    const [a2, b2] = g2.state.players;
    g2.state.props[3]!.owner = b2.id;
    g2.state.props[3]!.houses = 4;
    g2.state.housesLeft -= 4;
    g2.state.phase = 'awaitBlackout';
    const rBlk = applyAction(g2.state, a2.id, { type: 'chooseBlackout', cell: 3 }, fixedRng([]));
    expect(rBlk.ok).toBe(true);
    expect(g2.state.props[3]!.blackoutTurns).toBe(3);
    // Sau lượt của a2, b2 đến lượt -> blackoutTurns vẫn là 3 (vì chưa hết vòng của chủ nhà b2)
    expect(g2.state.current).toBe(1);
    expect(g2.state.props[3]!.blackoutTurns).toBe(3);
    // b2 hết lượt -> trừ 1 còn 2
    b2.position = 16;
    applyAction(g2.state, b2.id, { type: 'roll' }, fixedRng([[0, 1]])); // -> 19 (Phan Thiết)
    applyAction(g2.state, b2.id, { type: 'decline' }, fixedRng([]));
    expect(g2.state.props[3]!.blackoutTurns).toBe(2);
    // a2 đi vào ô 3 đang cúp điện -> miễn tiền thuê & không tốn rentFreeCards
    a2.rentFreeCards = 1;
    a2.position = 1;
    const rRentSkip = applyAction(g2.state, a2.id, { type: 'roll' }, fixedRng([[0, 0]])); // -> 3
    expect(rRentSkip.ok).toBe(true);
    expect(a2.money).toBe(2000);
    expect(a2.rentFreeCards).toBe(1);
    expect(rRentSkip.events.some((e) => e.type === 'blackoutSkipRent')).toBe(true);
    expect(rentFor(g2.state, 3)).toBe(0);

    // 3) Tặng nhà chủ động -> tự tính điều kiện thắng (4 Bãi biển)
    const g3 = mkGame(2);
    g3.state.current = 0;
    const [a3, b3] = g3.state.players;
    g3.state.props[4]!.owner = b3.id;
    g3.state.props[12]!.owner = b3.id;
    g3.state.props[20]!.owner = b3.id;
    g3.state.props[28]!.owner = a3.id;
    const rGift = applyAction(g3.state, a3.id, { type: 'giftProperty', cell: 28, to: b3.id }, fixedRng([]));
    expect(rGift.ok).toBe(true);
    expect(g3.state.phase).toBe('gameOver');
    expect(g3.state.winKind).toBe('beaches4');
    expect(g3.state.winner).toBe(b3.id);

    // 4) Buộc tặng nhà
    const g4 = mkGame(2);
    g4.state.current = 0;
    const [a4, b4] = g4.state.players;
    g4.state.props[1]!.owner = a4.id;
    g4.state.props[1]!.houses = 2;
    g4.state.housesLeft -= 2;
    g4.state.phase = 'awaitForcedGift';
    const rFG = applyAction(g4.state, a4.id, { type: 'chooseForcedGift', cell: 1 }, fixedRng([]));
    expect(rFG.ok).toBe(true);
    expect(g4.state.props[1]!.owner).toBe(b4.id);
    expect(g4.state.props[1]!.houses).toBe(2);

    // 5) Bán nhà chủ động: hoàn 95% tổng giá trị + cứu phá sản khi nợ + chặn exploit thế chấp rồi bán
    const g5 = mkGame(2);
    g5.state.current = 0;
    const a5 = g5.state.players[0];
    g5.state.props[1]!.owner = a5.id; // Cần Thơ: price 70, houseCost 40
    g5.state.props[1]!.houses = 2;
    g5.state.props[1]!.festival = true;
    g5.state.props[1]!.blackoutTurns = 2;
    g5.state.housesLeft -= 2;
    // Hạ 1 cấp nhận 95% của 40 = 38K
    expect(sellHouseRefund(1)).toBe(Math.round(40 * SELL_VALUE_RATE));
    applyAction(g5.state, a5.id, { type: 'sell', cell: 1 }, fixedRng([]));
    expect(g5.state.props[1]!.houses).toBe(1);
    expect(a5.money).toBe(2000 + Math.round(40 * SELL_VALUE_RATE));
    // Đang nợ vẫn được bán đứt 95% để cứu phá sản
    g5.state.debts.push({ debtor: a5.id, creditor: null, amount: 100, reason: 'Thuế test' });
    g5.state.phase = 'awaitDebt';
    const expectedSell1 = Math.round((70 + 40) * SELL_VALUE_RATE);
    const rDebtSell = applyAction(g5.state, a5.id, { type: 'sellProperty', cell: 1 }, fixedRng([]));
    expect(rDebtSell.ok).toBe(true);
    expect(g5.state.props[1]!.owner).toBeNull();
    expect(g5.state.props[1]!.festival).toBe(false);
    expect(g5.state.props[1]!.blackoutTurns).toBe(0);
    expect(a5.money).toBe(2000 + Math.round(40 * SELL_VALUE_RATE) + expectedSell1);

    // Chặn exploit thế chấp 50% rồi bán đứt 95%
    g5.state.debts = [];
    g5.state.phase = 'preRoll';
    g5.state.props[3]!.owner = a5.id; // Bến Tre: price 80
    const beforeMort = a5.money;
    applyAction(g5.state, a5.id, { type: 'mortgage', cell: 3 }, fixedRng([]));
    applyAction(g5.state, a5.id, { type: 'sellProperty', cell: 3 }, fixedRng([]));
    expect(a5.money - beforeMort).toBe(Math.round(80 * SELL_VALUE_RATE));

    // 6) Buộc bán giải tỏa (95%) & timeout auto-pick
    const g6 = mkGame(2);
    g6.state.current = 0;
    const a6 = g6.state.players[0];
    g6.state.props[5]!.owner = a6.id; // Huế: price 100
    g6.state.phase = 'awaitForcedSell';
    const autoAct = timeoutAction(g6.state, a6.id, () => 0);
    expect(autoAct).toEqual({ type: 'chooseForcedSell', cell: 5 });
    const rFS = applyAction(g6.state, a6.id, autoAct!, fixedRng([]));
    expect(rFS.ok).toBe(true);
    expect(g6.state.props[5]!.owner).toBeNull();
    expect(a6.money).toBe(2000 + Math.round(100 * SELL_VALUE_RATE));
  });

  it('bố cục 32 ô chuẩn: mỗi cạnh đúng 2 nhóm màu (2 & 3 nhà), duy nhất 1 ô Thuế VIP & 4 Bãi Biển', () => {
    const sides = [
      [1, 2, 3, 4, 5, 6, 7],
      [9, 10, 11, 12, 13, 14, 15],
      [17, 18, 19, 20, 21, 22, 23],
      [25, 26, 27, 28, 29, 30, 31],
    ];
    expect(ALL_GROUPS).toHaveLength(8);
    for (const side of sides) {
      const sideGroups = new Set(side.map((i) => BOARD[i].group).filter(Boolean));
      expect(sideGroups.size).toBe(2);
      const sizes = [...sideGroups].map((g) => GROUP_MEMBERS[g!].length).sort();
      expect(sizes).toEqual([2, 3]);
      expect(side.filter((i) => BOARD[i].type === 'beach')).toHaveLength(1);
    }

    const taxCells = BOARD.filter((c) => c.type === 'tax');
    expect(taxCells).toHaveLength(1);
    expect(taxCells[0].index).toBe(VIP_TAX_INDEX);
    expect(taxCells[0].index).toBe(30);
    expect(BEACHES).toHaveLength(4);

    // Đường cong giá tăng mượt, các ô cuối không bị quá đắt
    const groupAvgPrices = ALL_GROUPS.map((g) => {
      const m = GROUP_MEMBERS[g];
      return m.reduce((sum, i) => sum + (BOARD[i].price ?? 0), 0) / m.length;
    });
    for (let i = 1; i < groupAvgPrices.length; i++) {
      expect(groupAvgPrices[i]).toBeGreaterThan(groupAvgPrices[i - 1]);
    }
    expect(BOARD[31].price).toBeLessThanOrEqual(320);
    expect(BOARD[31].houseCost).toBeLessThanOrEqual(140);
    expect(BOARD[31].rent![5]).toBeLessThanOrEqual(1400);
  });

  it('Thuế VIP 10% chỉ tính tổng giá trị ô nhà thường (KHÔNG tính 4 Bãi Biển)', () => {
    const g = mkGame(2);
    g.state.current = 0;
    const pl = g.state.players[0];
    const beforeMoney = pl.money;

    // 1) Chỉ có tiền mặt -> Thuế VIP = 0, không tiêu thụ thẻ miễn thuế
    pl.rentFreeCards = 1;
    pl.position = 27;
    const r0 = applyAction(g.state, pl.id, { type: 'roll' }, fixedRng([[0, 1]])); // 27 + 3 = 30
    expect(r0.ok).toBe(true);
    expect(pl.position).toBe(30);
    expect(pl.money).toBe(beforeMoney);
    expect(pl.rentFreeCards).toBe(1);

    // 2) Chỉ sở hữu 4 Bãi Biển -> Thuế VIP vẫn = 0
    for (const bIdx of BEACHES) g.state.props[bIdx]!.owner = pl.id;
    expect(calculateVipTax(g.state, pl.id)).toBe(0);
    g.state.current = 0;
    g.state.phase = 'preRoll';
    pl.position = 27;
    applyAction(g.state, pl.id, { type: 'roll' }, fixedRng([[0, 1]]));
    expect(pl.money).toBe(beforeMoney);
    expect(pl.rentFreeCards).toBe(1);

    // 3) Sở hữu thêm ô nhà thường (Cần Thơ 70 + 2*40 = 150) + Bãi Biển -> chỉ thu 10% của 150 = 15K
    g.state.props[1]!.owner = pl.id;
    g.state.props[1]!.houses = 2;
    expect(calculateVipTax(g.state, pl.id)).toBe(15);
    pl.rentFreeCards = 0;
    g.state.current = 0;
    g.state.phase = 'preRoll';
    pl.position = 27;
    const rTax = applyAction(g.state, pl.id, { type: 'roll' }, fixedRng([[0, 1]]));
    expect(rTax.ok).toBe(true);
    expect(pl.money).toBe(beforeMoney - 15);
    expect(rTax.events.some((e) => e.type === 'vipTax' && e.amount === 15 && e.baseValue === 150)).toBe(true);

    // 4) Có thẻ miễn thuế -> miễn toàn bộ Thuế VIP > 0
    pl.rentFreeCards = 1;
    g.state.current = 0;
    g.state.phase = 'preRoll';
    pl.position = 27;
    const rFree = applyAction(g.state, pl.id, { type: 'roll' }, fixedRng([[0, 1]]));
    expect(rFree.ok).toBe(true);
    expect(pl.money).toBe(beforeMoney - 15);
    expect(pl.rentFreeCards).toBe(0);
    expect(rFree.events.some((e) => e.type === 'rentFreeUsed' && e.cell === 30 && e.saved === 15)).toBe(true);
  });

  it('4 Bãi Biển miễn nhiễm hoàn toàn với hiệu ứng phá hủy, buộc bán, buộc tặng & đếm số nhà', () => {
    const g = mkGame(2);
    g.state.current = 0;
    const [a, b] = g.state.players;
    for (const bIdx of BEACHES) {
      g.state.props[bIdx]!.owner = a.id;
    }
    expect(countBuildings(g.state, a.id)).toEqual({ houses: 0, hotels: 0 });
    expect(eligibleDemolishCells(g.state, b.id)).toEqual([]);
    expect(eligibleForcedSellCells(g.state, a.id)).toEqual([]);
    expect(eligibleForcedGiftCells(g.state, a.id)).toEqual([]);

    // Từ chối trực tiếp khi chọn Bãi Biển trong pha phá nhà / buộc bán / buộc tặng
    g.state.current = 1;
    g.state.phase = 'awaitDemolish';
    expect(applyAction(g.state, b.id, { type: 'chooseDemolish', cell: 4 }, fixedRng([])).ok).toBe(false);

    g.state.current = 0;
    g.state.phase = 'awaitForcedSell';
    expect(applyAction(g.state, a.id, { type: 'chooseForcedSell', cell: 12 }, fixedRng([])).ok).toBe(false);

    g.state.phase = 'awaitForcedGift';
    expect(applyAction(g.state, a.id, { type: 'chooseForcedGift', cell: 20 }, fixedRng([])).ok).toBe(false);

    // Giá bán chủ động Bãi Biển (khi người sở hữu tự bán) vẫn tính 95%
    expect(sellPropertyRefund(g.state, 28, SELL_VALUE_RATE)).toBe(Math.round(200 * SELL_VALUE_RATE));
  });
});
