// Bộ điều phối nhịp game (Pacing Queue):
// - Tách biệt displayedMoney (hiển thị) khỏi số dư thật server
// - Nhịp riêng cho Cơ Hội / Khí Vận: đáp 600ms -> lật thẻ 600ms -> giữ thẻ ~3.0s (có nút Tiếp tục ngay)
//   -> đóng thẻ -> diễn hiệu ứng bàn cờ 1.3s -> cập nhật displayedMoney -> nghỉ nhịp thở 900ms
// - Tích hợp 2x hiệu ứng PixelFX Overlay bám chính xác toạ độ 3D
import {
  AIRPORT_INDEX,
  BEACHES,
  BOARD,
  BOARD_SIZE,
  FESTIVAL_INDEX,
  JAIL_INDEX,
  START_INDEX,
  formatMoney,
} from '../../shared/board';
import { getPlayer } from '../../shared/engine';
import type { RoomSnapshot } from '../../shared/protocol';
import type { GameEvent, GameState } from '../../shared/types';
import type { FxManager } from './fx';
import type { PixelFxOverlay } from './fx/pixelFxOverlay';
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

const BEACH_SET = new Set(BEACHES);

const GOLD_PALETTE = ['#3b2404', '#6b4208', '#a16207', '#ca8a04', '#facc15', '#fef08a', '#fef9c3', '#ffffff'];
const EMERALD_PALETTE = ['#022c22', '#064e3b', '#047857', '#059669', '#10b981', '#6ee7b7', '#a7f3d0', '#ffffff'];
const CRIMSON_PALETTE = ['#2b0812', '#5c1026', '#9f1239', '#e11d48', '#fb7185', '#fda4af', '#ffe4e6', '#ffffff'];

function buildOwnerPalette(color: string): string[] {
  return ['#1a1410', '#2d241c', color, color, color, '#fde68a', '#fef9c3', '#ffffff'];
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

  private syncBlackoutAmbient(g: GameState | null): void {
    if (!g) {
      this.pixelFx.syncBlackoutCells([]);
      return;
    }
    const cells: number[] = [];
    for (let i = 0; i < BOARD_SIZE; i++) {
      if ((g.props[i]?.blackoutTurns ?? 0) > 0) cells.push(i);
    }
    this.pixelFx.syncBlackoutCells(cells);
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
      this.pixelFx.syncBlackoutCells([]);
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
      this.syncBlackoutAmbient(snapshot.game);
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
      this.syncBlackoutAmbient(snapshot.game);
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
    this.pixelFx.syncBlackoutCells([]);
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
    this.pixelFx.spawn('pickups/collect-burst', {
      anchor: { kind: 'cell', cellIndex: START_INDEX, offsetY: -12 },
      scale: 1.5,
      speed: 1.2,
    });
    this.pixelFx.spawn('holy/sunburst', {
      anchor: { kind: 'cell', cellIndex: START_INDEX, offsetY: -18 },
      scale: 1.25,
      maxDuration: 1.1,
      decorative: true,
    });
    await sleep(ms(420, 180));
    this.sound.playMoney(amount);
    this.boardScene.emitPassGoBurst(START_INDEX);
    const pos = this.boardScene.getCellScreenPosition(START_INDEX);
    this.fx.spawnFloatingMoney(amount, playerId, pos);
    pl.money += amount;
    this.onWorkingState(working);
    // Dừng ~650ms để người chơi thấy rõ +200K qua vạch rồi mới nhảy tiếp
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
      this.syncBlackoutAmbient(nextGame);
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
            const trayPt = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.56 };
            this.pixelFx.spawn('impacts/ground-slam', {
              anchor: { kind: 'screen', x: trayPt.x, y: trayPt.y },
              scale: 0.72,
              speed: 1.8,
              maxDuration: 0.85,
              decorative: !isDouble,
            });
            if (isDouble) {
              this.pixelFx.spawn('impacts/crit-hit', {
                anchor: { kind: 'screen', x: trayPt.x, y: trayPt.y - 20 },
                scale: 1.25,
                speed: 1.35,
              });
              this.pixelFx.spawn('lightning/zap-hit', {
                anchor: { kind: 'screen', x: trayPt.x, y: trayPt.y - 12 },
                scale: 1.15,
                speed: 1.4,
                maxDuration: 0.72,
              });
            }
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
              this.pixelFx.spawn('scifi/jetpack', {
                anchor: { kind: 'cell', cellIndex: ev.from, offsetY: -8 },
                scale: 1.35,
                maxDuration: 1.0,
              });
              this.pixelFx.spawnBeam(
                { kind: 'cell', cellIndex: ev.from },
                { kind: 'cell', cellIndex: ev.to },
                ['#0c4a6e', '#0284c7', '#38bdf8', '#7dd3fc', '#bae6fd', '#ffffff'],
                1.4,
              );
              this.sound.playAirport();
            }

            if (crossesGoMidway) {
              const stepsToGo = (START_INDEX - ev.from + BOARD_SIZE) % BOARD_SIZE;
              const stepsAfter = ev.steps - stepsToGo;
              await this.boardScene.playTokenMove(ev.playerId, ev.from, START_INDEX, stepsToGo, 'walk', speed, (i) => {
                this.sound.playStep(i);
                this.pixelFx.spawn('spawn/poof', {
                  anchor: { kind: 'player', playerId: ev.playerId, offsetY: 16 },
                  scale: 0.72,
                  speed: 2.0,
                  maxDuration: 0.45,
                  decorative: true,
                });
              });
              pl.position = START_INDEX;
              this.boardScene.syncState(working, { skipDice: true });
              await this.grantPassGo(working, ev.playerId, 200, ms);
              consumedPassGo = true;
              await this.boardScene.playTokenMove(ev.playerId, START_INDEX, ev.to, stepsAfter, 'walk', speed, (i) => {
                this.sound.playStep(i + stepsToGo);
                this.pixelFx.spawn('spawn/poof', {
                  anchor: { kind: 'player', playerId: ev.playerId, offsetY: 16 },
                  scale: 0.72,
                  speed: 2.0,
                  maxDuration: 0.45,
                  decorative: true,
                });
              });
            } else {
              await this.boardScene.playTokenMove(ev.playerId, ev.from, ev.to, ev.steps, ev.mode, speed, (stepIdx) => {
                this.sound.playStep(stepIdx);
                this.pixelFx.spawn('spawn/poof', {
                  anchor: { kind: 'player', playerId: ev.playerId, offsetY: 16 },
                  scale: 0.72,
                  speed: 2.0,
                  maxDuration: 0.45,
                  decorative: true,
                });
              });
            }

            pl.position = ev.to;
            this.boardScene.syncState(working, { skipDice: true });
            this.onWorkingState(working);

            // Hiệu ứng đáp xuống ô + combo Con Sứa & bọt sóng sáng cho 4 Bãi Biển & Sân Bay
            this.pixelFx.spawn('impacts/hit-spark', {
              anchor: { kind: 'cell', cellIndex: ev.to, offsetY: -6 },
              scale: 1.0,
              speed: 1.45,
              maxDuration: 0.55,
              decorative: true,
            });
            if (BEACH_SET.has(ev.to)) {
              this.pixelFx.spawnBeachJellyfishCombo(ev.to);
            } else if (ev.mode === 'fly') {
              this.pixelFx.spawn('scifi/emp-blast', {
                anchor: { kind: 'cell', cellIndex: ev.to, offsetY: -6 },
                scale: 1.25,
                speed: 1.4,
                maxDuration: 1.0,
              });
            }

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
            this.pixelFx.spawn('pickups/loot-beam', {
              anchor: { kind: 'cell', cellIndex: START_INDEX, offsetY: -10 },
              scale: 1.15,
              speed: 1.25,
              maxDuration: 1.8,
              palette: GOLD_PALETTE,
            });
            this.pixelFx.spawn('pickups/chest-open', {
              anchor: { kind: 'cell', cellIndex: START_INDEX, offsetY: -10 },
              scale: 1.28,
              speed: 1.45,
              maxDuration: 1.6,
            });
            this.pixelFx.spawn('arcane/star-fall', {
              anchor: { kind: 'cell', cellIndex: START_INDEX, offsetY: -36 },
              scale: 0.9,
              speed: 1.25,
              maxDuration: 1.5,
              decorative: true,
            });
            this.pixelFx.spawn('ui/confetti', {
              anchor: { kind: 'cell', cellIndex: START_INDEX, offsetY: -30 },
              scale: 1.1,
              maxDuration: 1.8,
              decorative: true,
            });
            store.showCornerBanner(
              { kind: 'startGift', title: '🎁 QUÀ Ô XUẤT PHÁT!', subtitle: ev.label ?? 'Phần thưởng may mắn!' },
              ms(2100, 1200),
            );
            await sleep(ms(1300, 500));
          } else if (ev.corner === 'jail') {
            this.boardScene.triggerJailSlam();
            this.boardScene.emitJailPuff(JAIL_INDEX);
            this.pixelFx.spawn('shadow/dark-explosion', {
              anchor: { kind: 'cell', cellIndex: JAIL_INDEX, offsetY: -12 },
              scale: 1.0,
              speed: 1.55,
              maxDuration: 1.4,
            });
            this.pixelFx.spawn('impacts/ground-slam', {
              anchor: { kind: 'cell', cellIndex: JAIL_INDEX, offsetY: -4 },
              scale: 0.65,
              speed: 1.6,
              maxDuration: 1.0,
            });
            this.sound.playJail();
            this.fx.triggerScreenShake('heavy');
            store.pushAutoReaction(ev.playerId, 'emote_exclamation', 'Vào khám!', 2400);
            store.showCornerBanner(
              { kind: 'jail', title: '🚨 VÀO NHÀ TÙ!', subtitle: 'Giữ tối đa 3 lượt — đổ đôi hoặc nộp bảo lãnh' },
              ms(2000, 1100),
            );
            await sleep(ms(1250, 480));
          } else if (ev.corner === 'festival') {
            this.boardScene.emitFireworksBurst(FESTIVAL_INDEX);
            this.pixelFx.spawn('explosions/firework-rocket', {
              anchor: { kind: 'cell', cellIndex: FESTIVAL_INDEX, offsetY: -30 },
              scale: 0.9,
              speed: 1.4,
              maxDuration: 1.8,
            });
            this.pixelFx.spawn('explosions/firework-burst', {
              anchor: { kind: 'cell', cellIndex: FESTIVAL_INDEX, offsetY: -42 },
              scale: 1.15,
              speed: 1.35,
              maxDuration: 1.6,
            });
            this.pixelFx.spawn('arcane/star-fall', {
              anchor: { kind: 'cell', cellIndex: FESTIVAL_INDEX, offsetY: -24 },
              scale: 0.9,
              speed: 1.25,
              maxDuration: 1.6,
              decorative: true,
            });
            this.pixelFx.spawn('holy/sunburst', {
              anchor: { kind: 'cell', cellIndex: FESTIVAL_INDEX, offsetY: -12 },
              scale: 1.1,
              maxDuration: 1.4,
              decorative: true,
            });
            this.sound.playFestival();
            store.showCornerBanner(
              { kind: 'festival', title: '🎉 LỄ HỘI!', subtitle: ev.label ?? 'Chọn 1 mảnh đất mở ×2 tiền thuê!' },
              ms(1900, 1050),
            );
            await sleep(ms(1150, 420));
          } else if (ev.corner === 'airport') {
            this.boardScene.triggerAirportRunway();
            this.pixelFx.spawn('scifi/emp-blast', {
              anchor: { kind: 'cell', cellIndex: AIRPORT_INDEX, offsetY: -8 },
              scale: 1.35,
              speed: 1.35,
              maxDuration: 1.2,
            });
            this.sound.playAirport();
            store.showCornerBanner(
              { kind: 'airport', title: '✈️ SÂN BAY DU LỊCH!', subtitle: 'Chọn ô bất kỳ để bay thẳng tới đó!' },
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
          this.pixelFx.spawn('arcane/magic-circle-cast', {
            anchor: { kind: 'screen', x: window.innerWidth * 0.5, y: 205 },
            scale: 1.55,
            speed: 1.2,
            maxDuration: 1.85,
            alpha: 0.78,
          });
          // Giữ thẻ Cơ Hội/Khí Vận đủ lâu (~3.5s) để cả 2 người chơi đọc rõ, đóng thẻ XONG mới chạy hiệu ứng bàn cờ!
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
            this.fx.triggerScreenShake('heavy');
            this.sound.playDemolish();
            this.pixelFx.spawn('explosions/dirt-explosion', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -10 },
              scale: 1.15,
              speed: 1.35,
              maxDuration: 1.35,
            });
            this.pixelFx.spawn('impacts/ground-slam', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -2 },
              scale: 0.72,
              speed: 1.65,
              maxDuration: 1.0,
            });
            store.pushAutoReaction(ev.ownerId, 'emote_faceSad', '-1 cấp!', 2400);
            store.showCornerBanner(
              {
                kind: 'demolish',
                title: '💥 PHÁ NHÀ (-1 CẤP)!',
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
            this.syncBlackoutAmbient(working);
            this.fx.triggerScreenShake('light');
            this.sound.playBlackout();
            this.pixelFx.spawn('lightning/lightning-strike', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -10 },
              scale: 1.25,
              speed: 1.55,
              maxDuration: 1.35,
            });
            this.pixelFx.spawn('scifi/emp-blast', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -8 },
              scale: 1.2,
              speed: 1.45,
              maxDuration: 1.15,
            });
            store.pushAutoReaction(ev.ownerId, 'emote_drops', 'Cúp điện!', 2300);
            store.showCornerBanner(
              {
                kind: 'blackout',
                title: '⚡ CÚP ĐIỆN 3 VÒNG!',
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
            this.syncBlackoutAmbient(working);
            if (ev.turnsLeft === 0) {
              this.sound.playBlackoutRestore();
              this.pixelFx.spawn('scifi/emp-blast', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -8 },
                scale: 1.15,
                speed: 1.45,
                maxDuration: 1.0,
                palette: GOLD_PALETTE,
              });
              this.pixelFx.spawn('holy/sunburst', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -14 },
                scale: 1.1,
                maxDuration: 1.1,
                decorative: true,
              });
              store.toast(`💡 ${BOARD[ev.cell].name} đã có điện trở lại!`, 'ok', 2200);
              this.onWorkingState(working);
              await sleep(ms(420, 160));
            }
          }
          break;
        }
        case 'blackoutSkipRent': {
          this.sound.playBlackout();
          this.pixelFx.spawn('lightning/zap-hit', {
            anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -12 },
            scale: 1.25,
            speed: 1.35,
            maxDuration: 0.85,
          });
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', 'Thoát thuê!', 2200);
          store.showCornerBanner(
            {
              kind: 'blackoutFree',
              title: '⚡ Nhà đang cúp điện — Miễn tiền thuê!',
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
            this.sound.playGift(ev.forced);
            if (ev.forced) {
              this.fx.triggerScreenShake('heavy');
              this.pixelFx.spawn('arcane/mana-burst', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -12 },
                scale: 1.15,
                speed: 1.35,
                maxDuration: 1.2,
                palette: CRIMSON_PALETTE,
              });
              this.pixelFx.spawnBeam(
                { kind: 'cell', cellIndex: ev.cell },
                { kind: 'card', playerId: ev.toId },
                CRIMSON_PALETTE,
                1.45,
              );
              store.pushAutoReaction(ev.fromId, 'emote_faceSad', 'Mất đất rồi!', 2500);
              store.showCornerBanner(
                {
                  kind: 'forcedGift',
                  title: '😱 BỊ BUỘC TẶNG NHÀ!',
                  subtitle: `${fromPl?.name ?? ''} phải chuyển ${BOARD[ev.cell].name} cho ${toPl?.name ?? ''}`,
                },
                ms(2100, 1150),
              );
            } else {
              this.pixelFx.spawn('holy/halo', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -18 },
                scale: 1.25,
                maxDuration: 1.35,
              });
              this.pixelFx.spawnBeam(
                { kind: 'cell', cellIndex: ev.cell },
                { kind: 'card', playerId: ev.toId },
                EMERALD_PALETTE,
                1.45,
              );
              store.pushAutoReaction(ev.toId, 'emote_hearts', 'Cảm ơn!', 2300);
              store.showCornerBanner(
                {
                  kind: 'gift',
                  title: '🎁 ĐÃ TẶNG NHÀ!',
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
          this.syncBlackoutAmbient(working);
          if (ev.forced) {
            this.boardScene.triggerTileShake(ev.cell, 650);
            this.fx.triggerScreenShake('heavy');
            this.sound.playForcedSell();
            this.pixelFx.spawn('explosions/small-explosion', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -8 },
              scale: 0.9,
              speed: 1.65,
              maxDuration: 1.25,
            });
            this.pixelFx.spawn('impacts/ground-slam', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -2 },
              scale: 0.68,
              speed: 1.7,
              maxDuration: 0.9,
            });
            store.pushAutoReaction(ev.playerId, 'emote_exclamation', 'Giải tỏa!', 2300);
            store.showCornerBanner(
              {
                kind: 'forcedSell',
                title: '🔨 GIẢI TỎA / BUỘC BÁN!',
                subtitle: `${BOARD[ev.cell].name} về Ngân hàng (+${formatMoney(ev.amount)})`,
              },
              ms(1950, 1100),
            );
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.onWorkingState(working);
            await sleep(ms(1300, 500));
          } else {
            this.sound.playSellCash();
            this.pixelFx.spawn('pickups/collect-burst', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -10 },
              scale: 1.35,
              speed: 1.3,
              maxDuration: 1.1,
            });
            this.pixelFx.spawn('spawn/coin-drop', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -14 },
              scale: 1.1,
              speed: 1.45,
              maxDuration: 1.2,
              decorative: true,
            });
            store.showCornerBanner(
              {
                kind: 'sell',
                title: '💰 ĐÃ BÁN NHÀ ĐẤT!',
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
        case 'rentFreeUsed': {
          this.sound.playRentFree();
          this.pixelFx.spawn('holy/sunburst', {
            anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -14 },
            scale: 1.15,
            maxDuration: 1.0,
          });
          const isTax = BOARD[ev.cell]?.type === 'tax';
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', isTax ? 'Miễn thuế!' : 'Thoát nạn!', 2100);
          store.showCornerBanner(
            {
              kind: 'rentFree',
              title: isTax ? '🛡️ MIỄN THUẾ THÀNH CÔNG!' : '🛡️ MIỄN TIỀN THUÊ!',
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
            // Bắn luồng ánh sáng/pháo hoa từ ô góc Lễ Hội (16) tới thẳng căn nhà đích
            this.pixelFx.spawnBeam(
              { kind: 'cell', cellIndex: FESTIVAL_INDEX },
              { kind: 'cell', cellIndex: ev.cell },
              GOLD_PALETTE,
              1.55,
            );
            await sleep(ms(280, 100));
            pr.festival = true;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.emitFireworksBurst(ev.cell);
            this.pixelFx.spawn('explosions/firework-burst', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -36 },
              scale: 1.15,
              speed: 1.35,
              maxDuration: 1.5,
            });
            this.pixelFx.spawn('pickups/power-star', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -22 },
              scale: 1.1,
              maxDuration: 1.5,
              decorative: true,
            });
            this.sound.playFestival();
            store.toast(`🎉 Mở Lễ Hội ×2 tiền thuê tại ${BOARD[ev.cell]?.name ?? ''}!`, 'ok', 2200);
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
            this.pixelFx.spawn('impacts/hit-spark', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -10 },
              scale: 1.2,
              speed: 1.4,
            });
            this.pixelFx.spawn('pickups/collect-burst', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -18 },
              scale: 1.05,
              speed: 1.35,
              maxDuration: 1.05,
            });
            if (BEACH_SET.has(ev.cell)) {
              this.pixelFx.spawnBeachJellyfishCombo(ev.cell);
            }
            store.pushAutoReaction(ev.playerId, 'emote_star', undefined, 1900);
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
            const owner = pr.owner ? getPlayer(working, pr.owner) : null;
            this.boardScene.syncState(working, { skipTokens: true, skipDice: true });
            this.boardScene.triggerBuildingPop(ev.cell);
            this.boardScene.emitBuildBurst(ev.cell, ev.houses === 5);
            this.sound.playBuild(ev.houses);
            if (ev.houses === 5) {
              this.pixelFx.spawn('pickups/loot-beam', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -12 },
                scale: 1.15,
                speed: 1.3,
                maxDuration: 1.8,
                palette: GOLD_PALETTE,
              });
              this.pixelFx.spawn('holy/holy-pillar', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -10 },
                scale: 1.15,
                speed: 1.35,
                maxDuration: 1.6,
              });
              this.pixelFx.spawn('explosions/firework-rocket', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -44 },
                scale: 0.85,
                speed: 1.4,
                maxDuration: 1.7,
              });
            } else {
              this.pixelFx.spawn('spawn/summon-rise', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -6 },
                scale: 1.05,
                speed: 1.65,
                maxDuration: 1.15,
                palette: owner ? buildOwnerPalette(owner.color) : GOLD_PALETTE,
              });
              this.pixelFx.spawn('pickups/power-star', {
                anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -18 },
                scale: 0.9,
                maxDuration: 1.1,
                decorative: true,
              });
            }
            if (pr.owner) {
              store.pushAutoReaction(pr.owner, ev.houses === 5 ? 'emote_stars' : 'emote_idea', undefined, 2000);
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
            this.pixelFx.spawn('pickups/collect-burst', {
              anchor: { kind: 'cell', cellIndex: ev.cell, offsetY: -10 },
              scale: 1.2,
              speed: 1.35,
              maxDuration: 0.95,
            });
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
            // Bắn tia đồng xu hướng từ người trả -> chủ nhà
            if (ev.delta > 0 && ev.fromId && ev.toId && ev.fromId !== ev.toId) {
              this.pixelFx.spawnBeam(
                ev.cell !== undefined ? { kind: 'cell', cellIndex: ev.cell } : { kind: 'card', playerId: ev.fromId },
                { kind: 'card', playerId: ev.toId },
                GOLD_PALETTE,
                1.35,
              );
              this.pixelFx.spawn('pickups/power-star', {
                anchor: { kind: 'card', playerId: ev.toId },
                scale: 0.9,
                speed: 1.4,
                maxDuration: 0.95,
                decorative: true,
              });
            }
            // CHỈ cập nhật displayedMoney ở bước CUỐI này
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
          this.pixelFx.spawn('nature/healing-bloom', {
            anchor: { kind: 'cell', cellIndex: JAIL_INDEX, offsetY: -10 },
            scale: 1.1,
            speed: 1.35,
            maxDuration: 1.25,
          });
          store.pushAutoReaction(ev.playerId, 'emote_faceHappy', 'Thoát tù!', 1900);
          store.toast(`${pl?.name ?? 'Bạn'} đã được thả khỏi Nhà Tù!`, 'info', 2200);
          break;
        }
        case 'nearWin': {
          this.sound.playNearWin();
          this.pixelFx.spawn('fire/flame-pillar', {
            anchor: { kind: 'player', playerId: ev.playerId, offsetY: 14 },
            scale: 1.15,
            speed: 1.45,
            maxDuration: 1.45,
          });
          store.showCornerBanner(
            { kind: 'nearWin', title: '🔥 SẮP CHIẾN THẮNG!', subtitle: ev.label },
            ms(2200, 1200),
          );
          await sleep(ms(850, 280));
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
          this.sound.playGameOver(didIWin);
          this.fx.launchConfetti();
          this.pixelFx.spawn('transitions/star-iris', {
            anchor: { kind: 'screen', x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 },
            scale: 2.2,
            speed: 1.15,
            maxDuration: 1.6,
          });
          this.pixelFx.spawn('ui/confetti', {
            anchor: { kind: 'screen', x: window.innerWidth * 0.5, y: window.innerHeight * 0.35 },
            scale: 2.0,
            maxDuration: 2.6,
          });
          this.pixelFx.spawn('explosions/firework-rocket', {
            anchor: { kind: 'screen', x: window.innerWidth * 0.32, y: window.innerHeight * 0.45 },
            scale: 0.95,
            maxDuration: 2.2,
          });
          this.pixelFx.spawn('arcane/star-fall', {
            anchor: { kind: 'screen', x: window.innerWidth * 0.68, y: window.innerHeight * 0.35 },
            scale: 1.0,
            maxDuration: 2.0,
            decorative: true,
          });
          if (ev.winner) {
            const wPl = getPlayer(nextGame, ev.winner);
            if (wPl) {
              this.boardScene.emitFireworksBurst(wPl.position);
              this.pixelFx.spawn('explosions/firework-burst', {
                anchor: { kind: 'cell', cellIndex: wPl.position, offsetY: -45 },
                scale: 1.35,
                maxDuration: 2.2,
              });
              store.pushAutoReaction(ev.winner, 'emote_hearts', 'Vô địch!', 3200);
            }
          }
          await sleep(ms(1050, 340));
          break;
        }
        default:
          break;
      }
      lastEventType = ev.type;
    }
    } finally {
      this.displayedGame = cloneGameLight(nextGame);
      this.syncBlackoutAmbient(nextGame);
      store.state.isAnimating = false;
      store.state.animLabel = '';
      this.onCommitSnapshot(nextSnapshot);
      this.onAnimDone(nextGame.seq);
    }
  }
}
