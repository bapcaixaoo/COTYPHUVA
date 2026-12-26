import { describe, expect, it } from 'vitest';
import { BOARD, MAX_HOTELS, MAX_HOUSES } from '../shared/board';
import {
  applyAction,
  createGame,
  actorId,
  tick,
  timeoutAction,
  rentFor,
  canBuild,
  currentPlayer,
} from '../shared/engine';
import { DEFAULT_OPTIONS, PLAYER_COLORS, TOKENS, type Action, type GameState, type Rng } from '../shared/types';
import { FairRng, newServerSeed } from '../server/fairRng';

function mkGame(n = 2, opts = {}) {
  const rng = new FairRng(newServerSeed(), 'test');
  const players = Array.from({ length: n }, (_, i) => ({
    id: 'p' + i,
    name: 'Người chơi ' + (i + 1),
    color: PLAYER_COLORS[i],
    token: TOKENS[i],
  }));
  const { state } = createGame(players, { ...DEFAULT_OPTIONS, ...opts }, rng, { commit: rng.commit, clientSeed: 'test' });
  return { state, rng };
}

/** dice cố định để test từng luật */
function fixedRng(seq: number[][]): Rng {
  let k = 0;
  return { draw: (_p, ranges) => (seq[k++] ?? ranges.map(() => 0)) };
}

function invariants(s: GameState) {
  let houses = 0,
    hotels = 0;
  for (const p of s.props) {
    if (!p) continue;
    if (p.houses === 5) hotels++;
    else houses += p.houses;
    expect(p.houses).toBeGreaterThanOrEqual(0);
    expect(p.houses).toBeLessThanOrEqual(5);
  }
  expect(houses + s.housesLeft).toBe(MAX_HOUSES);
  expect(hotels + s.hotelsLeft).toBe(MAX_HOTELS);
  for (const pl of s.players) if (!pl.bankrupt) expect(pl.money).toBeGreaterThanOrEqual(0);
}

/** chính sách đơn giản phục vụ test invariants của engine (không thuộc production code) */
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
  if (s.phase === 'awaitBuy' && s.pendingBuy !== null) {
    const price = BOARD[s.pendingBuy].price ?? 0;
    if (pl.money >= price + 50) return { type: 'buy' };
    return { type: 'decline' };
  }
  if (s.phase === 'preRoll') {
    for (let i = 0; i < 40; i++) {
      if (s.props[i]?.owner === playerId && BOARD[i].type === 'property' && !canBuild(s, playerId, i)) {
        if (pl.money >= (BOARD[i].houseCost ?? 0) + 120) return { type: 'build', cell: i };
      }
    }
    return { type: 'roll' };
  }
  if (s.phase === 'postRoll') return { type: 'endTurn' };
  return timeoutAction(s, playerId);
}

function simulate(n: number, opts = {}) {
  const { state: s, rng } = mkGame(n, opts);
  let now = Date.now();
  let steps = 0;
  while (s.phase !== 'gameOver' && steps < 20000) {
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
    if (s.turnNo > 600) break;
  }
  return { s, steps };
}

describe('engine', () => {
  it('tạo ván hợp lệ', () => {
    const { state } = mkGame(2);
    expect(state.players.every((p) => p.money === 1500)).toBe(true);
    expect(state.decks.chance).toHaveLength(16);
    expect(BOARD).toHaveLength(40);
    expect(actorId(state)).toBe(state.players[state.current].id);
  });

  it('mua đất, tiền thuê x2 khi đủ bộ, xây đều', () => {
    const { state: s } = mkGame(2);
    s.current = 0;
    const me = s.players[0].id;
    s.props[1]!.owner = me;
    s.props[3]!.owner = me;
    expect(rentFor(s, 1)).toBe(4);
    expect(canBuild(s, me, 1)).toBeNull();
    const rng = fixedRng([]);
    expect(applyAction(s, me, { type: 'build', cell: 1 }, rng).ok).toBe(true);
    expect(applyAction(s, me, { type: 'build', cell: 1 }, rng).ok).toBe(false);
    expect(applyAction(s, me, { type: 'build', cell: 3 }, rng).ok).toBe(true);
    expect(rentFor(s, 1)).toBe(10);
    expect(applyAction(s, me, { type: 'mortgage', cell: 1 }, rng).ok).toBe(false);
  });

  it('3 lần đôi liên tiếp vào tù', () => {
    const { state: s } = mkGame(2);
    s.current = 0;
    const me = s.players[0].id;
    s.players[0].position = 0;
    const rng = fixedRng([[4, 4], [4, 4], [4, 4]]);
    applyAction(s, me, { type: 'roll' }, rng);
    expect(s.phase).toBe('preRoll');
    applyAction(s, me, { type: 'roll' }, rng);
    expect(s.players[0].position).toBe(20);
    applyAction(s, me, { type: 'roll' }, rng);
    expect(s.players[0].inJail).toBe(true);
    expect(s.players[0].position).toBe(10);
    expect(s.phase).toBe('postRoll');
  });

  it('nợ → thanh lý → phá sản', () => {
    const { state: s } = mkGame(2);
    s.current = 0;
    const [a, b] = s.players;
    s.props[39]!.owner = b.id;
    s.props[39]!.houses = 5;
    s.props[37]!.owner = b.id;
    s.props[37]!.houses = 5;
    s.hotelsLeft -= 2;
    a.position = 33;
    a.money = 100;
    const rng = fixedRng([[1, 3]]);
    applyAction(s, a.id, { type: 'roll' }, rng);
    expect(s.debts).toHaveLength(1);
    expect(applyAction(s, a.id, { type: 'endTurn' }, rng).ok).toBe(false);
    const r = applyAction(s, a.id, { type: 'bankrupt' }, rng);
    expect(r.ok).toBe(true);
    expect(s.phase).toBe('gameOver');
    expect(s.winner).toBe(b.id);
  });

  it('giao dịch đất + tiền', () => {
    const { state: s } = mkGame(2);
    const [a, b] = s.players;
    s.props[1]!.owner = a.id;
    s.props[3]!.owner = b.id;
    const rng = fixedRng([]);
    const r = applyAction(
      s,
      a.id,
      { type: 'proposeTrade', to: b.id, offer: { money: 100, props: [1], jailCards: 0 }, request: { money: 0, props: [3], jailCards: 0 } },
      rng,
    );
    expect(r.ok).toBe(true);
    expect(applyAction(s, b.id, { type: 'acceptTrade' }, rng).ok).toBe(true);
    expect(s.props[1]!.owner).toBe(b.id);
    expect(s.props[3]!.owner).toBe(a.id);
    expect(b.money).toBe(1600);
  });

  it('mô phỏng 60 ván 1v1 đảm bảo invariants', () => {
    let finished = 0;
    for (let g = 0; g < 60; g++) {
      const { s } = simulate(2);
      if (s.phase === 'gameOver') finished++;
    }
    expect(finished).toBeGreaterThan(20);
  });

  it('mô phỏng 20 ván 4 người có đấu giá đảm bảo invariants', () => {
    for (let g = 0; g < 20; g++) simulate(4, { auction: true });
  });
});
