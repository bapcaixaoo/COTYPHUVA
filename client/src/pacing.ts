// Bộ điều phối nhịp game (Pacing Queue):
// - Tách biệt displayedMoney (hiển thị) khỏi số dư thật server
// - Nhịp riêng cho Cơ Hội / Khí Vận: đáp -> lật thẻ -> giữ thẻ ~3.5s (có nút Tiếp tục ngay)
//   -> đóng thẻ -> diễn hiệu ứng 3D bàn cờ (Kenney) -> cập nhật displayedMoney -> nghỉ nhịp thở 900ms
// - PixelFX chỉ chạy nền ngoài bàn cờ (sứa/bướm/đom đóm); mọi hiệu ứng trên bàn cờ dùng 3D Kenney
import {
  BOARD,
  BOARD_SIZE,
  FESTIVAL_INDEX,
  JAIL_INDEX,
  START_INDEX,
  formatMoney,
} from '../../shared/board';
import { getPlayer } from '../../shared/engine';
import type { RoomSnapshot } from '../../shared/protocol';
import type { GameEvent, GameState, WinKind } from '../../shared/types';
import type { FxManager } from './fx';
import type { PixelFxOverlay } from './fx/pixelFxOverlay';
import type { BoardScene } from './scene/boardScene';
import type { SoundManager } from './sound';
import { store } from './state';

const VICTORY_TITLES: Record<WinKind, string> = {
  bankrupt: 'Tỷ Phú Độc Tôn',
  time: 'Tỷ Phú Độc Tôn',
  monopoly3: 'Độc Quyền 3 Nhóm Màu',
  hotels6: 'Ông Trùm 6 Khách Sạn',
  beaches4: 'Chúa Đảo 4 Bãi Biển',
};

interface QueuedBatch {
  prevGame: GameState;
  nextSnapshot: RoomSnapshot;
  events: GameEvent[];
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function cloneGameLight(g: GameState): GameState {
  return {
    ...g,
    players: g.players.map((p) => ({ ...p, jailCards: [...p.jailCards] })),
    props: g.props.map((pr) => (pr ? { ...pr } : null)),
    dice: g.dice ? [g.dice[0], g.dice[1]] : null,
    log: [...g.log],
  };
}

export class PacingController {
  private readonly pendingEvents = new Map<number, GameEvent[]>();
  private readonly queue: QueuedBatch[] = [];
  private processing = false;
  private displayedGame: GameState | null = null;
  private lastRoomStatus: RoomSnapshot['status'] | null = null;

  constructor(
    private readonly boardScene: BoardScene,
    private readonly sound: SoundManager,
    private readonly fx: FxManager,
    private readonly pixelFx: PixelFxOverlay,
    private readonly onCommitSnapshot: (snapshot: RoomSnapshot) => void,
    private readonly onWorkingState: (game: GameState) => void,
    private readonly onAnimDone: (seq: number) => void,
  ) {}

  onEvents(seq: number, events: GameEvent[]): void {
    this.pendingEvents.set(seq, events);
    if (this.pendingEvents.size > 16) {
      const oldest = this.pendingEvents.keys().next().value;
      if (oldest !== undefined) this.pendingEvents.delete(oldest);
    }
  }

  onSnapshot(snapshot: RoomSnapshot): void {
    const prevStatus = this.lastRoomStatus;
    this.lastRoomStatus = snapshot.status;

    if (!snapshot.game || snapshot.status === 'lobby') {
      this.queue.length = 0;
      this.pendingEvents.clear();
      this.displayedGame = null;
      store.dismissCardBanner();
      store.state.isAnimating = false;
      store.state.animLabel = '';
      this.pixelFx.setPlayingAmbient(false);
      this.onCommitSnapshot(snapshot);
      return;
    }

    this.pixelFx.setPlayingAmbient(snapshot.status === 'playing');

    const events = this.pendingEvents.get(snapshot.game.seq) ?? [];
    this.pendingEvents.delete(snapshot.game.seq);

    if (!this.displayedGame || prevStatus === 'lobby' || prevStatus === null) {
      this.displayedGame = cloneGameLight(snapshot.game);
      store.state.isAnimating = false;
      store.state.animLabel = '';
      this.onCommitSnapshot(snapshot);
      if (snapshot.status === 'playing') {
        const cur = snapshot.game.players[snapshot.game.current];
        if (cur) {
          this.sound.playMatchStart();
          this.boardScene.triggerTurnFocus(cur.id);
          store.showTurnBanner({ name: cur.name, color: cur.color, turnNo: snapshot.game.turnNo }, 750);
        }
      }
      return;
    }

    if (events.length === 0 && !this.processing && this.queue.length === 0) {
      this.displayedGame = cloneGameLight(snapshot.game);
      this.onCommitSnapshot(snapshot);
      return;
    }

    const prevGame =
      this.queue.length > 0
        ? cloneGameLight(this.queue[this.queue.length - 1].nextSnapshot.game!)
        : cloneGameLight(this.displayedGame);

    this.queue.push({ prevGame, nextSnapshot: snapshot, events });
    if (!this.processing) {
      void this.drain();
    }
  }

  reset(): void {
    this.queue.length = 0;
    this.pendingEvents.clear();
    this.displayedGame = null;
    this.lastRoomStatus = null;
    store.dismissCardBanner();
    store.state.isAnimating = false;
    store.state.animLabel = '';
    this.pixelFx.setPlayingAmbient(false);
  }

  private async drain(): Promise<void> {
    this.processing = true;
    try {
      while (this.queue.length > 0) {
        const batch = this.queue.shift()!;
        const speed = this.queue.length >= 2 ? 0.65 : 1;
        await this.playBatch(batch, speed);
      }
    } finally {
      this.processing = false;
      if (store.state.isAnimating) {
        store.state.isAnimating = false;
        store.state.animLabel = '';
        store.emit('hud');
      }
    }
  }

  private async grantPassGo(
    working: GameState,
    playerId: string,
    amount: number,
    ms: (n: number, l: number) => number,
  ): Promise<void> {
    const pl = getPlayer(working, playerId);
    if (!pl) return;
    store.toast(`+${formatMoney(amount)} Lương qua vạch Bắt Đầu!`, 'ok', 2200);
    await sleep(ms(320, 140));
    this.sound.playPassGo();
    this.boardScene.emitPassGoBurst(START_INDEX);
    const pos = this.boardScene.getCellScreenPosition(START_INDEX);
    this.fx.spawnFloatingMoney(amount, playerId, pos);
    pl.money += amount;
    this.onWorkingState(working);
    await sleep(ms(650, 260));
  }

  private async playBatch(batch: QueuedBatch, speed: number): Promise<void> {
    const ultra = store.state.ultraLight;
    const ms = (normal: number, lite: number) => Math.round((ultra ? lite : normal) * speed);
    const { prevGame, nextSnapshot, events } = batch;
    const nextGame = nextSnapshot.game!;
    const working = cloneGameLight(prevGame);

    const hasSignificantEvents = events.some(
      (e) =>
        e.type === 'dice' ||
        e.type === 'move' ||
        e.type === 'passGo' ||
        e.type === 'card' ||
        e.type === 'corner' ||
        e.type === 'festivalSet' ||
        e.type === 'rentFreeUsed' ||
        e.type === 'vipTax' ||
        e.type === 'demolish' ||
        e.type === 'blackoutSet' ||
        e.type === 'blackoutTick' ||
        e.type === 'blackoutSkipRent' ||
        e.type === 'giftProperty' ||
        e.type === 'sellProperty' ||
        e.type === 'money' ||
        e.type === 'buy' ||
        e.type === 'build' ||
        e.type === 'sell' ||
        e.type === 'jail' ||
        e.type === 'nearWin' ||
        e.type === 'turnChange' ||
        e.type === 'gameOver',
    );

    if (!hasSignificantEvents) {
      this.displayedGame = cloneGameLight(nextGame);
      this.onCommitSnapshot(nextSnapshot);
      return;
    }

    store.state.isAnimating = true;
    store.emit('hud');

    let consumedPassGo = false;
    let lastEventType: GameEvent['type'] | null = null;
    const hasCardEvent = events.some((e) => e.type === 'card');

    try {
    for (const ev of events) {
      switch (ev.type) {
        case 'dice': {
          const pl = getPlayer(working, ev.playerId);
          const isDouble = ev.d[0] === ev.d[1];
          store.state.animLabel = pl ? `${pl.name} đang tung xúc xắc...` : 'Đang tung xúc xắc...';
          store.emit('hud');
          this.sound.playDiceShake();
          await this.boardScene.playDiceRoll(ev.d, () => {
            this.sound.playDiceLand(isDouble);
          });
          working.dice = [ev.d[0], ev.d[1]];
          this.onWorkingState(working);
          if (isDouble) {
            store.pushAutoReaction(ev.playerId, 'emote_exclamations', 'Đổ đôi!', 2400);
            store.toast(`Đổ Đôi ${ev.d[0]}-${ev.d[1]}! Đi thêm lượt`, 'ok', 2400);
            // Giữ rõ 2 mặt xúc xắc & banner Đổ Đôi ~1.25s rồi mới bắt đầu bước ô đầu tiên
            await sleep(ms(1250, 480));
          } else {
            // Giữ rõ 2 mặt xúc xắc ~1.15s rồi mới bắt đầu bước ô đầu tiên
            await sleep(ms(1150, 420));
          }
          break;
        }
        case 'move': {
          const pl = getPlayer(working, ev.playerId);
          if (pl) {
            store.state.animLabel =
              ev.mode === 'fly'
                ? `${pl.name} đang bay tới ${BOARD[ev.to]?.name ?? ''}...`
                : `${pl.name} đang di chuyển...`;
            store.emit('hud');

            const crossesGoMidway =
              ev.mode === 'walk' &&
              ev.passedGo &&
              ev.steps > 0 &&
              ev.from + ev.steps > BOARD_SIZE &&
              ev.to !== START_INDEX;

            if (ev.mode === 'fly') {
              this.boardScene.triggerAirportRunway();
              this.sound.playAirport();
            }

            if (crossesGoMidway) {
              const stepsToGo = (START_INDEX - ev.from + BOARD_SIZE) % BOARD_SIZE;
              const stepsAfter = ev.steps - stepsToGo;
              await this.boardScene.playTokenMove(ev.playerId, ev.from, START_INDEX, stepsToGo, 'walk', speed, (i) => {
                this.sound.playStep(i);
              });
              pl.position = START_INDEX;
              this.boardScene.syncState(working, { skipDice: true });
              await this.grantPassGo(working, ev.playerId, 200, ms);
              consumedPassGo = true;
              await this.boardScene.playTokenMove(ev.playerId, START_INDEX, ev.to, stepsAfter, 'walk', speed, (i) => {
                this.sound.playStep(i + stepsToGo);
              });
            } else {
              await this.boardScene.playTokenMove(ev.playerId, ev.from, ev.to, ev.steps, ev.mode, speed, (stepIdx, cellIdx) => {
                if (ev.mode === 'fly') {
                  if (ev.passedGo && ev.to !== START_INDEX && cellIdx === START_INDEX && !consumedPassGo) {
                    consumedPassGo = true;
                    this.sound.playPassGo();
                    this.boardScene.emitPassGoBurst(START_INDEX);
                    const pos = this.boardScene.getCellScreenPosition(START_INDEX);
                    this.fx.spawnFloatingMoney(200, ev.playerId, pos);
                    store.toast('+200K Lương bay qua Bắt Đầu!', 'ok', 2200);
                    pl.money += 200;
                    this.onWorkingState(working);
                  }
                } else {
                  this.sound.playStep(stepIdx);
                }
              });
            }

            pl.position = ev.to;
            this.boardScene.syncState(working, { skipDice: true });
            this.onWorkingState(working);

            // Dừng ~800ms cho người chơi kịp nhìn rõ ô vừa đáp xuống
            await sleep(ms(800, 320));
          }
          break;
        }
        case 'passGo': {
          if (!consumedPassGo) {
            await this.grantPassGo(working, ev.playerId, ev.amount, ms);
          }
          consumedPassGo = false;
          break;
        }
        case 'corner': {
          if (ev.corner === 'startGift') {
            this.sound.playStartGift();
            this.boardScene.emitStartGiftBurst(START_INDEX);
            store.showCornerBanner(
              { kind: 'startGift', title: 'QUÀ Ô XUẤT PHÁT!', subtitle: ev.label ?? 'Phần thưởng may mắn!' },
              ms(2100, 1200),
            );
            await sleep(ms(1300, 500));
          } else if (ev.corner === 'jail') {
            this.boardScene.triggerJailSlam();
            this.boardScene.emitJailPuff(JAIL_INDEX);
            this.sound.playJail();
            this.fx.triggerScreenShake('heavy');
            store.pushAutoReaction(ev.playerId, 'emote_exclamation', 'Vào khám!', 2400);
            store.showCornerBanner(
              { kind: 'jail', title: 'VÀO NHÀ TÙ!', subtitle: 'Giữ tối đa 3 lượt — đổ đôi hoặc nộp bảo lãnh' },
              ms(2000, 1100),
            );
            await sleep(ms(1250, 480));
          } else if (ev.corner === 'festival') {
            this.boardScene.emitFireworksBurst(FESTIVAL_INDEX);
            this.sound.playFestival();
            store.showCornerBanner(
              { kind: 'festival', title: 'LỄ HỘI!', subtitle: ev.label ?? 'Chọn 1 mảnh đất mở ×2 tiền thuê!' },
              ms(1900, 1050),
            );
            await sleep(ms(1150, 420));
          } else if (ev.corner === 'airport') {
            this.boardScene.triggerAirportRunway();
            this.sound.playAirport();
            store.showCornerBanner(
              { kind: 'airport', title: 'SÂN BAY DU LỊCH!', subtitle: 'Chọn ô bất kỳ để bay thẳng tới đó!' },
              ms(1850, 1000),
            );
            await sleep(ms(1050, 400));
          }
          break;
        }
        case 'card': {
          const pl = getPlayer(working, ev.playerId);
          store.state.animLabel = `Đang đọc thẻ ${ev.deck === 'chest' ? 'Khí Vận' : 'Cơ Hội'}...`;
          store.emit('hud');
          this.sound.playCardFlip();
          if (pl) this.boardScene.emitCardBurst(pl.position, ev.deck);
          await store.showCardBanner(
            { deck: ev.deck, text: ev.text, playerName: pl?.name ?? 'Người chơi' },
            ms(3500, 1850),
          );
          await sleep(ms(260, 100));
          break;
        }
        case 'demolish': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.houses = ev.houses;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerTileShake(ev.cell, 680);
            this.boardScene.emitDemolishBurst(ev.cell);
            this.fx.triggerScreenShake('heavy');
            this.sound.playDemolish();
            store.pushAutoReaction(ev.ownerId, 'emote_faceSad', '-1 cấp!', 2400);
            store.showCornerBanner(
              {
                kind: 'demolish',
                title: 'PHÁ NHÀ (-1 CẤP)!',
                subtitle: `${BOARD[ev.cell].name}: ${ev.prevHouses === 5 ? 'Khách Sạn' : `Lv${ev.prevHouses}`} → ${ev.houses === 0 ? 'Đất trống' : `Lv${ev.houses}`}`,
              },
              ms(1900, 1100),
            );
            this.onWorkingState(working);
            await sleep(ms(1350, 520));
          }
          break;
        }
        case 'blackoutSet': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.blackoutTurns = ev.turns;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.emitBlackoutBurst(ev.cell);
            this.fx.triggerScreenShake('light');
            this.sound.playBlackout();
            store.pushAutoReaction(ev.ownerId, 'emote_drops', 'Cúp điện!', 2300);
            store.showCornerBanner(
              {
                kind: 'blackout',
                title: 'CÚP ĐIỆN 3 VÒNG!',
                subtitle: `${BOARD[ev.cell].name} miễn tiền thuê suốt 3 vòng của chủ nhà`,
              },
              ms(1950, 1100),
            );
            this.onWorkingState(working);
            await sleep(ms(1350, 520));
          }
          break;
        }
        case 'blackoutTick': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.blackoutTurns = ev.turnsLeft;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            if (ev.turnsLeft === 0) {
              this.sound.playBlackoutRestore();
              this.boardScene.emitStartGiftBurst(ev.cell);
              store.toast(`${BOARD[ev.cell].name} đã có điện trở lại!`, 'ok', 2200);
              this.onWorkingState(working);
              await sleep(ms(420, 160));
            }
          }
          break;
        }
        case 'blackoutSkipRent': {
          this.sound.playBlackout();
          this.boardScene.emitBlackoutBurst(ev.cell);
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', 'Thoát thuê!', 2200);
          store.showCornerBanner(
            {
              kind: 'blackoutFree',
              title: 'Nhà đang cúp điện — Miễn tiền thuê!',
              subtitle: `Tiết kiệm ${formatMoney(ev.saved)} tại ${BOARD[ev.cell]?.name ?? ''}`,
            },
            ms(1900, 1050),
          );
          await sleep(ms(1250, 480));
          break;
        }
        case 'giftProperty': {
          const pr = working.props[ev.cell];
          const fromPl = getPlayer(working, ev.fromId);
          const toPl = getPlayer(working, ev.toId);
          if (pr) {
            pr.owner = ev.toId;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerBuildingPop(ev.cell);
            this.boardScene.emitBuyBurst(ev.cell, toPl?.color ?? '#10b981');
            this.sound.playGift(ev.forced);
            if (ev.forced) {
              this.fx.triggerScreenShake('heavy');
              store.pushAutoReaction(ev.fromId, 'emote_faceSad', 'Mất đất rồi!', 2500);
              store.showCornerBanner(
                {
                  kind: 'forcedGift',
                  title: 'BỊ BUỘC TẶNG NHÀ!',
                  subtitle: `${fromPl?.name ?? ''} phải chuyển ${BOARD[ev.cell].name} cho ${toPl?.name ?? ''}`,
                },
                ms(2100, 1150),
              );
            } else {
              store.pushAutoReaction(ev.toId, 'emote_hearts', 'Cảm ơn!', 2300);
              store.showCornerBanner(
                {
                  kind: 'gift',
                  title: 'ĐÃ TẶNG NHÀ!',
                  subtitle: `${fromPl?.name ?? ''} tặng ${BOARD[ev.cell].name} cho ${toPl?.name ?? ''}`,
                },
                ms(1950, 1100),
              );
            }
            this.onWorkingState(working);
            await sleep(ms(1350, 520));
          }
          break;
        }
        case 'sellProperty': {
          working.props[ev.cell] = {
            owner: null,
            houses: 0,
            mortgaged: false,
            festival: false,
            blackoutTurns: 0,
          };
          if (ev.forced) {
            this.boardScene.triggerTileShake(ev.cell, 650);
            this.boardScene.emitDemolishBurst(ev.cell);
            this.fx.triggerScreenShake('heavy');
            this.sound.playForcedSell();
            store.pushAutoReaction(ev.playerId, 'emote_exclamation', 'Giải tỏa!', 2300);
            store.showCornerBanner(
              {
                kind: 'forcedSell',
                title: 'GIẢI TỎA / BUỘC BÁN!',
                subtitle: `${BOARD[ev.cell].name} về Ngân hàng (+${formatMoney(ev.amount)})`,
              },
              ms(1950, 1100),
            );
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.onWorkingState(working);
            await sleep(ms(1300, 500));
          } else {
            this.sound.playSellCash();
            this.boardScene.emitPassGoBurst(ev.cell);
            store.showCornerBanner(
              {
                kind: 'sell',
                title: 'ĐÃ BÁN NHÀ ĐẤT!',
                subtitle: `Thu hồi +${formatMoney(ev.amount)} từ ${BOARD[ev.cell].name}`,
              },
              ms(1500, 900),
            );
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.onWorkingState(working);
            await sleep(ms(720, 260));
          }
          break;
        }
        case 'vipTax': {
          const subtitle =
            ev.amount > 0
              ? `Nộp ${formatMoney(ev.amount)} — Thuế VIP 10% tổng giá trị nhà (không tính bãi biển)`
              : '0K — Chưa sở hữu ô nhà thường nào (không tính bãi biển)';
          store.showCornerBanner(
            {
              kind: 'vipTax',
              title: ev.amount > 0 ? 'THUẾ VIP (10%)' : 'THUẾ VIP — MIỄN ĐÓNG!',
              subtitle,
            },
            ms(2000, 1100),
          );
          await sleep(ms(1150, 420));
          break;
        }
        case 'rentFreeUsed': {
          this.sound.playRentFree();
          this.boardScene.emitStartGiftBurst(ev.cell);
          const isTax = BOARD[ev.cell]?.type === 'tax';
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', isTax ? 'Miễn thuế!' : 'Thoát nạn!', 2100);
          store.showCornerBanner(
            {
              kind: 'rentFree',
              title: isTax ? 'MIỄN THUẾ THÀNH CÔNG!' : 'MIỄN TIỀN THUÊ!',
              subtitle: `Tiết kiệm ${formatMoney(ev.saved)} tại ${BOARD[ev.cell]?.name ?? ''}`,
            },
            ms(1700, 950),
          );
          await sleep(ms(920, 320));
          break;
        }
        case 'festivalSet': {
          const pr = working.props[ev.cell];
          if (pr) {
            // Bắn đèn lồng pháo hoa 3D từ ô góc Lễ Hội (16) tới thẳng căn nhà đích
            await this.boardScene.playFestivalLaunch(ev.cell);
            pr.festival = true;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerBuildingPop(ev.cell);
            this.boardScene.emitFireworksBurst(ev.cell);
            this.sound.playFestival();
            store.toast(`Mở Lễ Hội ×2 tiền thuê tại ${BOARD[ev.cell]?.name ?? ''}!`, 'ok', 2200);
            this.onWorkingState(working);
            await sleep(ms(680, 220));
          }
          break;
        }
        case 'buy': {
          const pr = working.props[ev.cell];
          const pl = getPlayer(working, ev.playerId);
          if (pr && pl) {
            pr.owner = ev.playerId;
            pr.houses = ev.level;
            this.sound.playBuy();
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerBuildingPop(ev.cell);
            this.boardScene.triggerLandingRipple(ev.cell, pl.color);
            this.boardScene.emitBuyBurst(ev.cell, pl.color);
            store.pushAutoReaction(ev.playerId, 'emote_faceHappy', undefined, 2100);
            store.toast(
              `${pl.name} chốt ${BOARD[ev.cell].name}${ev.level > 0 ? ` (+${ev.level} nhà)` : ''}!`,
              'ok',
              2200,
            );
            this.onWorkingState(working);
            await sleep(ms(420, 140));
          }
          break;
        }
        case 'build': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.houses = ev.houses;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerBuildingPop(ev.cell);
            this.boardScene.emitBuildBurst(ev.cell, ev.houses === 5);
            this.sound.playBuild(ev.houses);
            if (pr.owner) {
              store.pushAutoReaction(pr.owner, 'emote_faceHappy', undefined, 2200);
            }
            this.onWorkingState(working);
            await sleep(ms(420, 140));
          }
          break;
        }
        case 'sell': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.houses = ev.houses;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.sound.playSellCash();
            this.boardScene.emitPassGoBurst(ev.cell);
            this.onWorkingState(working);
            await sleep(ms(340, 120));
          }
          break;
        }
        case 'money': {
          if (lastEventType === 'money') {
            await sleep(ms(340, 120));
          }
          const pl = getPlayer(working, ev.playerId);
          if (pl) {
            pl.money += ev.delta;
            const pos = this.boardScene.getCellScreenPosition(pl.position);
            this.fx.spawnFloatingMoney(ev.delta, ev.playerId, pos);
            this.sound.playMoney(ev.delta);
            if (ev.delta >= 250) {
              store.pushAutoReaction(ev.playerId, 'emote_cash', undefined, 2000);
            } else if (ev.delta <= -350) {
              this.fx.triggerScreenShake('heavy');
              store.pushAutoReaction(ev.playerId, 'emote_faceSad', undefined, 2200);
            } else if (ev.delta <= -150) {
              this.fx.triggerScreenShake('light');
              store.pushAutoReaction(ev.playerId, 'emote_drops', undefined, 2000);
            }
            this.onWorkingState(working);
            await sleep(ms(hasCardEvent ? 520 : 340, 140));
          }
          break;
        }
        case 'jail':
          break;
        case 'freed': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playFreed();
          this.boardScene.emitStartGiftBurst(JAIL_INDEX);
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', 'Thoát tù!', 1900);
          store.toast(`${pl?.name ?? 'Bạn'} đã được thả khỏi Nhà Tù!`, 'info', 2200);
          break;
        }
        case 'nearWin': {
          this.sound.playNearWin();
          store.showCornerBanner(
            { kind: 'nearWin', title: 'SẮP CHIẾN THẮNG!', subtitle: ev.label },
            ms(2200, 1200),
          );
          await sleep(ms(850, 280));
          break;
        }
        case 'trade':
        case 'auction':
          break;
        case 'bankrupt': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playBankrupt();
          this.fx.triggerScreenShake('heavy');
          store.pushAutoReaction(ev.playerId, 'emote_alert', 'Phá sản!', 2600);
          store.toast(`${pl?.name ?? 'Người chơi'} đã phá sản!`, 'err', 3200);
          await sleep(ms(480, 180));
          break;
        }
        case 'turnChange': {
          // Nhịp thở ~900ms sau khi kết thúc hành động / hiệu ứng rồi mới chuyển lượt
          await sleep(ms(900, 280));
          const nextPl = getPlayer(nextGame, ev.nextPlayerId);
          if (nextPl) {
            this.sound.playTurnSwitch();
            this.boardScene.triggerTurnFocus(nextPl.id);
            store.showTurnBanner(
              { name: nextPl.name, color: nextPl.color, turnNo: ev.turnNo, extraRoll: ev.extraRoll },
              ms(750, 300),
            );
            await sleep(ms(460, 170));
          }
          break;
        }
        case 'gameOver': {
          const didIWin = ev.winner !== null && ev.winner === store.myPlayerId();
          const wPl = ev.winner ? getPlayer(nextGame, ev.winner) : null;
          store.state.animLabel = wPl ? `Chúc mừng ${wPl.name}!` : 'Trận đấu kết thúc!';
          store.emit('hud');

          this.sound.playGameOver(didIWin);
          this.fx.launchConfetti();
          this.boardScene.startVictoryCelebration(ev.winner);
          this.pixelFx.playVictoryCelebration(ev.winner);

          if (wPl) {
            this.boardScene.emitFireworksBurst(wPl.position);
            store.pushAutoReaction(ev.winner!, 'emote_hearts', 'Vô địch!', 3200);
            store.showVictoryBanner({
              winnerName: wPl.name,
              winnerColor: wPl.color,
              winnerToken: wPl.token,
              winKind: ev.winKind,
              titleBadge: VICTORY_TITLES[ev.winKind] ?? 'Tỷ Phú Độc Tôn',
              reason: ev.reason,
            });
          }

          await sleep(Math.round(2650 * speed));
          store.clearVictoryBanner();
          break;
        }
        default:
          break;
      }
      lastEventType = ev.type;
    }
    } finally {
      this.displayedGame = cloneGameLight(nextGame);
      store.state.isAnimating = false;
      store.state.animLabel = '';
      this.onCommitSnapshot(nextSnapshot);
      this.onAnimDone(nextGame.seq);
    }
  }
}
