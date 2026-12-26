// Bộ điều phối nhịp game (Pacing Queue):
// - Tách biệt displayedMoney (hiển thị) khỏi số dư thật server
// - Mọi sự kiện chạy tuần tự rõ ràng, tiền CHỈ nhảy sau khi sự kiện diễn xong
// - Gửi game:animDone sau khi phát xong để server mở lại đồng hồ lượt
import { AIRPORT_INDEX, BOARD, BOARD_SIZE, FESTIVAL_INDEX, JAIL_INDEX, START_INDEX, formatMoney } from '../../shared/board';
import { getPlayer } from '../../shared/engine';
import type { RoomSnapshot } from '../../shared/protocol';
import type { GameEvent, GameState } from '../../shared/types';
import type { FxManager } from './fx';
import type { BoardScene } from './scene/boardScene';
import type { SoundManager } from './sound';
import { store } from './state';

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
      store.state.isAnimating = false;
      store.state.animLabel = '';
      this.onCommitSnapshot(snapshot);
      return;
    }

    const events = this.pendingEvents.get(snapshot.game.seq) ?? [];
    this.pendingEvents.delete(snapshot.game.seq);

    // Mới bắt đầu ván hoặc mới reconnect -> đồng bộ ngay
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
          if (store.state.cameraPreset === 'follow') {
            this.boardScene.focusPlayerTile(cur.position);
          }
        }
      }
      return;
    }

    // Nếu không có event (ví dụ gói tin mở khoá animLockUntil từ server)
    // và không đang bận animation -> cập nhật thẳng snapshot (để đồng hồ chạy lại)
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
    store.state.isAnimating = false;
    store.state.animLabel = '';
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

  private async grantPassGo(working: GameState, playerId: string, amount: number, ms: (n: number, l: number) => number): Promise<void> {
    const pl = getPlayer(working, playerId);
    if (!pl) return;
    store.toast(`+${formatMoney(amount)} Lương qua vạch Bắt Đầu!`, 'ok', 2200);
    await sleep(ms(420, 160));
    this.sound.playMoney(amount);
    this.boardScene.emitPassGoBurst(START_INDEX);
    const pos = this.boardScene.getCellScreenPosition(START_INDEX);
    this.fx.spawnFloatingMoney(amount, playerId, pos);
    pl.money += amount;
    this.onWorkingState(working);
    await sleep(ms(260, 100));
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

    for (const ev of events) {
      switch (ev.type) {
        case 'dice': {
          const pl = getPlayer(working, ev.playerId);
          const isDouble = ev.d[0] === ev.d[1];
          store.state.animLabel = pl ? `${pl.name} đang tung xúc xắc...` : 'Đang tung xúc xắc...';
          store.emit('hud');
          this.sound.playDiceShake();
          await this.boardScene.playDiceRoll(ev.d, () => this.sound.playDiceLand(isDouble));
          working.dice = [ev.d[0], ev.d[1]];
          this.onWorkingState(working);
          if (isDouble) {
            store.pushAutoReaction(ev.playerId, 'emote_exclamations', 'Đổ đôi!', 2000);
            store.toast(`Đổ Đôi ${ev.d[0]}-${ev.d[1]}! Đi thêm lượt`, 'ok', 2000);
            await sleep(ms(420, 160));
          } else {
            await sleep(ms(240, 100));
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

            // Nếu đi bộ ngang qua ô Bắt Đầu (và không phải đáp thẳng từ ô 0)
            const crossesGoMidway =
              ev.mode === 'walk' &&
              ev.passedGo &&
              ev.steps > 0 &&
              ev.from + ev.steps > BOARD_SIZE &&
              ev.to !== START_INDEX;

            if (crossesGoMidway) {
              const stepsToGo = (START_INDEX - ev.from + BOARD_SIZE) % BOARD_SIZE;
              const stepsAfter = ev.steps - stepsToGo;
              await this.boardScene.playTokenMove(ev.playerId, ev.from, START_INDEX, stepsToGo, 'walk', speed, (i) =>
                this.sound.playStep(i),
              );
              pl.position = START_INDEX;
              this.boardScene.syncState(working, { skipDice: true });
              await this.grantPassGo(working, ev.playerId, 200, ms);
              consumedPassGo = true;
              await this.boardScene.playTokenMove(ev.playerId, START_INDEX, ev.to, stepsAfter, 'walk', speed, (i) =>
                this.sound.playStep(i + stepsToGo),
              );
            } else {
              if (ev.mode === 'fly') this.sound.playAirport();
              await this.boardScene.playTokenMove(
                ev.playerId,
                ev.from,
                ev.to,
                ev.steps,
                ev.mode,
                speed,
                (stepIdx) => this.sound.playStep(stepIdx),
              );
            }

            pl.position = ev.to;
            this.boardScene.syncState(working, { skipDice: true });
            this.onWorkingState(working);
            if (store.state.cameraPreset === 'follow') {
              this.boardScene.focusPlayerTile(ev.to);
            }
            // Dừng nhịp ngắn để người chơi kịp nhìn rõ ô vừa đáp
            await sleep(ms(500, 180));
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
              { kind: 'startGift', title: '🎁 QUÀ Ô BẮT ĐẦU!', subtitle: ev.label ?? 'Phần thưởng may mắn!' },
              ms(1750, 1100),
            );
            await sleep(ms(950, 340));
          } else if (ev.corner === 'jail') {
            this.boardScene.triggerJailSlam();
            this.boardScene.emitJailPuff(JAIL_INDEX);
            this.sound.playJail();
            this.fx.triggerScreenShake('heavy');
            store.pushAutoReaction(ev.playerId, 'emote_exclamation', 'Vào khám!', 2400);
            store.showCornerBanner(
              { kind: 'jail', title: '🚨 VÀO NHÀ TÙ!', subtitle: 'Giữ tối đa 3 lượt — đổ đôi hoặc nộp bảo lãnh' },
              ms(1650, 1000),
            );
            await sleep(ms(850, 300));
          } else if (ev.corner === 'festival') {
            this.boardScene.emitFireworksBurst(FESTIVAL_INDEX);
            this.sound.playFestival();
            store.showCornerBanner(
              { kind: 'festival', title: '🎉 LỄ HỘI!', subtitle: ev.label ?? 'Chọn 1 mảnh đất mở ×2 tiền thuê!' },
              ms(1600, 950),
            );
            await sleep(ms(800, 280));
          } else if (ev.corner === 'airport') {
            this.boardScene.triggerAirportRunway();
            this.sound.playAirport();
            store.showCornerBanner(
              { kind: 'airport', title: '✈️ SÂN BAY DU LỊCH!', subtitle: 'Chọn ô bất kỳ để bay thẳng tới đó!' },
              ms(1550, 900),
            );
            await sleep(ms(750, 260));
          }
          break;
        }
        case 'card': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playCardFlip();
          if (pl) this.boardScene.emitCardBurst(pl.position, ev.deck);
          store.showCardBanner(
            { deck: ev.deck, text: ev.text, playerName: pl?.name ?? 'Người chơi' },
            ms(4200, 2800),
          );
          await sleep(ms(980, 360));
          break;
        }
        case 'rentFreeUsed': {
          this.sound.playRentFree();
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', 'Thoát nạn!', 2100);
          store.showCornerBanner(
            {
              kind: 'rentFree',
              title: '🛡️ MIỄN TIỀN THUÊ!',
              subtitle: `Tiết kiệm ${formatMoney(ev.saved)} tại ${BOARD[ev.cell]?.name ?? ''}`,
            },
            ms(1500, 900),
          );
          await sleep(ms(720, 240));
          break;
        }
        case 'festivalSet': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.festival = true;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.emitFireworksBurst(ev.cell);
            this.sound.playFestival();
            store.toast(`🎉 Mở Lễ Hội ×2 tiền thuê tại ${BOARD[ev.cell]?.name ?? ''}!`, 'ok', 2200);
            this.onWorkingState(working);
            await sleep(ms(480, 180));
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
            store.pushAutoReaction(ev.playerId, 'emote_star', undefined, 1900);
            store.toast(
              `${pl.name} chốt ${BOARD[ev.cell].name}${ev.level > 0 ? ` (+${ev.level} nhà)` : ''}!`,
              'ok',
              2200,
            );
            this.onWorkingState(working);
            await sleep(ms(300, 100));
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
              store.pushAutoReaction(pr.owner, ev.houses === 5 ? 'emote_stars' : 'emote_idea', undefined, 2000);
            }
            this.onWorkingState(working);
            await sleep(ms(280, 100));
          }
          break;
        }
        case 'sell': {
          const pr = working.props[ev.cell];
          if (pr) {
            pr.houses = ev.houses;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.sound.playDeal();
            this.onWorkingState(working);
          }
          break;
        }
        case 'money': {
          if (lastEventType === 'money') {
            await sleep(ms(320, 120));
          }
          const pl = getPlayer(working, ev.playerId);
          if (pl) {
            // CHỈ cập nhật displayedMoney ở đúng bước này (sau khi sự kiện/thẻ/ô góc đã hiển thị)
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
            await sleep(ms(300, 110));
          }
          break;
        }
        case 'jail': {
          // Đã chạy hiệu ứng sập song sắt ở case 'corner'
          break;
        }
        case 'freed': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playFreed();
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', 'Thoát tù!', 1900);
          store.toast(`${pl?.name ?? 'Bạn'} đã được thả khỏi Nhà Tù!`, 'info', 2200);
          break;
        }
        case 'nearWin': {
          this.sound.playNearWin();
          store.showCornerBanner(
            { kind: 'nearWin', title: '🔥 SẮP CHIẾN THẮNG!', subtitle: ev.label },
            ms(2000, 1200),
          );
          await sleep(ms(760, 260));
          break;
        }
        case 'trade': {
          if (ev.status === 'proposed') this.sound.play('ui_notify', 0.9);
          else if (ev.status === 'accepted') {
            this.sound.play('ui_confirm', 0.9);
            this.sound.playDeal();
          } else {
            this.sound.play('ui_error', 0.75);
          }
          break;
        }
        case 'auction': {
          if (ev.status === 'end') this.sound.playDeal();
          else this.sound.play('ui_notify', 0.8);
          break;
        }
        case 'bankrupt': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playJail();
          this.fx.triggerScreenShake('heavy');
          store.pushAutoReaction(ev.playerId, 'emote_alert', 'Phá sản!', 2600);
          store.toast(`${pl?.name ?? 'Người chơi'} đã phá sản!`, 'err', 3200);
          await sleep(ms(420, 150));
          break;
        }
        case 'turnChange': {
          // Nhịp thở ~800ms sau khi kết thúc hành động để người chơi kịp cảm nhận rồi tự chuyển lượt
          await sleep(ms(780, 220));
          const nextPl = getPlayer(nextGame, ev.nextPlayerId);
          if (nextPl) {
            this.sound.playTurnSwitch();
            this.boardScene.triggerTurnFocus(nextPl.id);
            store.showTurnBanner(
              { name: nextPl.name, color: nextPl.color, turnNo: ev.turnNo, extraRoll: ev.extraRoll },
              ms(720, 280),
            );
            if (store.state.cameraPreset === 'follow') {
              this.boardScene.focusPlayerTile(nextPl.position);
            }
            await sleep(ms(450, 160));
          }
          break;
        }
        case 'gameOver': {
          const didIWin = ev.winner !== null && ev.winner === store.myPlayerId();
          this.sound.playGameOver(didIWin);
          this.fx.launchConfetti();
          if (ev.winner) {
            const wPl = getPlayer(nextGame, ev.winner);
            if (wPl) {
              this.boardScene.emitFireworksBurst(wPl.position);
              store.pushAutoReaction(ev.winner, 'emote_hearts', 'Vô địch!', 3200);
            }
          }
          await sleep(ms(920, 300));
          break;
        }
        default:
          break;
      }
      lastEventType = ev.type;
    }

    // Chốt snapshot thật từ server + mở khoá đồng hồ lượt phía server
    this.displayedGame = cloneGameLight(nextGame);
    store.state.isAnimating = false;
    store.state.animLabel = '';
    this.onCommitSnapshot(nextSnapshot);
    this.onAnimDone(nextGame.seq);
  }
}
