import { BOARD } from '../../shared/board';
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
  ) {}

  onEvents(seq: number, events: GameEvent[]): void {
    this.pendingEvents.set(seq, events);
    // tránh rò rỉ nếu nhận event lạc
    if (this.pendingEvents.size > 16) {
      const oldest = this.pendingEvents.keys().next().value;
      if (oldest !== undefined) this.pendingEvents.delete(oldest);
    }
  }

  onSnapshot(snapshot: RoomSnapshot): void {
    const prevStatus = this.lastRoomStatus;
    this.lastRoomStatus = snapshot.status;

    // Lobby hoặc chưa có game -> áp dụng ngay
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

    // Mới bắt đầu ván (lobby -> playing) hoặc mới vào/reconnect -> đồng bộ ngay + banner mở màn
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

    const prevGame = this.queue.length > 0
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
        const speed = this.queue.length >= 2 ? 0.6 : 1;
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

  private async playBatch(batch: QueuedBatch, speed: number): Promise<void> {
    const ultra = store.state.ultraLight;
    const ms = (normal: number, lite: number) => Math.round((ultra ? lite : normal) * speed);
    const { prevGame, nextSnapshot, events } = batch;
    const nextGame = nextSnapshot.game!;
    const working = cloneGameLight(prevGame);

    const turnChanged =
      nextGame.phase !== 'gameOver' &&
      (nextGame.current !== prevGame.current || nextGame.turnNo !== prevGame.turnNo);

    const hasSignificantEvents = events.some(
      (e) =>
        e.type === 'dice' ||
        e.type === 'move' ||
        e.type === 'card' ||
        e.type === 'money' ||
        e.type === 'buy' ||
        e.type === 'build' ||
        e.type === 'sell' ||
        e.type === 'jail' ||
        e.type === 'gameOver',
    );

    if (!hasSignificantEvents && !turnChanged) {
      this.displayedGame = cloneGameLight(nextGame);
      this.onCommitSnapshot(nextSnapshot);
      return;
    }

    store.state.isAnimating = true;

    // 1) Trường hợp chỉ đổi lượt (endTurn không kèm dice/move)
    if (turnChanged && !events.some((e) => e.type === 'dice' || e.type === 'move')) {
      const nextCur = nextGame.players[nextGame.current];
      if (nextCur) {
        this.sound.playTurnSwitch();
        this.boardScene.triggerTurnFocus(nextCur.id);
        store.state.animLabel = `Lượt của ${nextCur.name}`;
        store.showTurnBanner({ name: nextCur.name, color: nextCur.color, turnNo: nextGame.turnNo }, ms(680, 260));
        await sleep(ms(460, 180));
      }
    }

    // 2) Phát tuần tự từng event
    let lastEventType: GameEvent['type'] | null = null;
    for (const ev of events) {
      switch (ev.type) {
        case 'dice': {
          const pl = getPlayer(working, ev.playerId);
          const isDouble = ev.d[0] === ev.d[1];
          store.state.animLabel = pl ? `${pl.name} đang tung xí ngầu...` : 'Đang tung xí ngầu...';
          store.emit('hud');
          this.sound.playDiceShake();
          await this.boardScene.playDiceRoll(ev.d, () => this.sound.playDiceLand(isDouble));
          working.dice = [ev.d[0], ev.d[1]];
          this.onWorkingState(working);
          if (isDouble && !ev.purpose) {
            store.pushAutoReaction(ev.playerId, 'emote_exclamations', 'Đổ đôi!', 2000);
            store.toast(`Đổ đôi ${ev.d[0]}-${ev.d[1]}!`, 'ok', 1800);
            await sleep(ms(420, 180));
          } else {
            await sleep(ms(320, 140));
          }
          break;
        }
        case 'move': {
          const pl = getPlayer(working, ev.playerId);
          if (pl) {
            store.state.animLabel = `${pl.name} đang di chuyển...`;
            store.emit('hud');
            await this.boardScene.playTokenMove(
              ev.playerId,
              ev.from,
              ev.to,
              ev.steps,
              ev.mode,
              speed,
              (stepIdx) => this.sound.playStep(stepIdx),
            );
            pl.position = ev.to;
            this.boardScene.syncState(working, { skipDice: true });
            this.onWorkingState(working);
            // Dừng 1 nhịp để người chơi kịp nhìn ô đích trước khi hiện popup/trừ tiền
            await sleep(ms(450, 180));
          }
          break;
        }
        case 'card': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playCardFlip();
          if (pl) this.boardScene.emitCardBurst(pl.position, ev.deck);
          store.showCardBanner(
            {
              deck: ev.deck,
              text: ev.text,
              playerName: pl?.name ?? 'Người chơi',
            },
            ms(4400, 3200),
          );
          await sleep(ms(880, 320));
          break;
        }
        case 'money': {
          if (lastEventType === 'money') {
            await sleep(ms(380, 140));
          }
          const pl = getPlayer(working, ev.playerId);
          if (pl) {
            pl.money += ev.delta;
            const pos = this.boardScene.getCellScreenPosition(pl.position);
            this.fx.spawnFloatingMoney(ev.delta, ev.playerId, pos);
            this.sound.playMoney(ev.delta);
            if (ev.delta >= 200) {
              this.boardScene.emitPassGoBurst(pl.position);
              store.pushAutoReaction(ev.playerId, 'emote_cash', undefined, 2000);
            } else if (ev.delta <= -300) {
              this.fx.triggerScreenShake('heavy');
              store.pushAutoReaction(ev.playerId, 'emote_faceSad', undefined, 2200);
            } else if (ev.delta <= -150) {
              this.fx.triggerScreenShake('light');
              store.pushAutoReaction(ev.playerId, 'emote_drops', undefined, 2000);
            }
            this.onWorkingState(working);
            await sleep(ms(240, 100));
          }
          break;
        }
        case 'buy': {
          const pr = working.props[ev.cell];
          const pl = getPlayer(working, ev.playerId);
          if (pr && pl) {
            pr.owner = ev.playerId;
            this.sound.playBuy();
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerBuildingPop(ev.cell);
            this.boardScene.triggerLandingRipple(ev.cell, pl.color);
            this.boardScene.emitBuyBurst(ev.cell, pl.color);
            store.pushAutoReaction(ev.playerId, 'emote_star', undefined, 1900);
            store.toast(`${pl.name} đã chốt đơn ${BOARD[ev.cell].name}!`, 'ok', 2200);
            this.onWorkingState(working);
            await sleep(ms(260, 90));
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
            await sleep(ms(240, 90));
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
        case 'mortgage': {
          this.sound.playDeal();
          break;
        }
        case 'jail': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playJail();
          this.boardScene.emitJailPuff(10);
          this.fx.triggerScreenShake('heavy');
          store.pushAutoReaction(ev.playerId, 'emote_exclamation', undefined, 2400);
          store.toast(`${pl?.name ?? 'Bạn'} vào khám ngồi hóng gió!`, 'warn', 2800);
          await sleep(ms(360, 140));
          break;
        }
        case 'freed': {
          const pl = getPlayer(working, ev.playerId);
          this.sound.playFreed();
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', undefined, 1900);
          store.toast(`${pl?.name ?? 'Bạn'} đã được thả khỏi khám!`, 'info', 2200);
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
          store.pushAutoReaction(ev.playerId, 'emote_alert', undefined, 2600);
          store.toast(`${pl?.name ?? 'Người chơi'} đã phá sản!`, 'err', 3200);
          await sleep(ms(420, 150));
          break;
        }
        case 'gameOver': {
          const didIWin = ev.winner !== null && ev.winner === store.myPlayerId();
          this.sound.playGameOver(didIWin);
          this.fx.launchConfetti();
          if (ev.winner) {
            const wPl = getPlayer(nextGame, ev.winner);
            if (wPl) {
              this.boardScene.emitPassGoBurst(wPl.position);
              store.pushAutoReaction(ev.winner, 'emote_hearts', undefined, 3200);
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

    // 3) Chốt trạng thái cuối từ server
    this.displayedGame = cloneGameLight(nextGame);
    store.state.isAnimating = false;
    store.state.animLabel = '';
    this.onCommitSnapshot(nextSnapshot);

    if (turnChanged && events.some((e) => e.type === 'dice' || e.type === 'move')) {
      const nextCur = nextGame.players[nextGame.current];
      if (nextCur) {
        this.sound.playTurnSwitch();
        this.boardScene.triggerTurnFocus(nextCur.id);
      }
    }
  }
}
