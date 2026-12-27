import './styles.css';
import { AIRPORT_INDEX, BOARD, GROUP_COLORS, SELL_VALUE_RATE, formatMoney, isOwnable } from '../../shared/board';
import {
  calculateVipTax,
  currentPlayer,
  eligibleBlackoutCells,
  eligibleDemolishCells,
  eligibleFestivalCells,
  eligibleForcedGiftCells,
  eligibleForcedSellCells,
  getPlayer,
  rentFor,
  sellPropertyRefund,
} from '../../shared/engine';
import type { RoomSnapshot } from '../../shared/protocol';
import type { GameState } from '../../shared/types';
import { resolveEmoteUrl } from './emotes';
import { FullscreenController } from './fullscreen';
import { FxManager } from './fx';
import { PixelFxOverlay } from './fx/pixelFxOverlay';
import { NetClient } from './net';
import { PacingController } from './pacing';
import { BoardScene } from './scene/boardScene';
import { SoundManager } from './sound';
import { loadRoomSessionToken, parseRoomIdFromPath, store, type GraphicsMode } from './state';
import { esc } from './ui/dom';
import { GameHudView } from './ui/gameHud';
import { HomeLobbyView } from './ui/homeLobby';
import { ModalsView } from './ui/modals';

const app = document.getElementById('app');
if (!app) throw new Error('Missing #app root element');

app.innerHTML = `
  <div class="canvas-layer" id="canvas-layer"></div>
  <div class="ui-root" id="ui-root"></div>
  <div class="hover-tip-layer" id="hover-tip-layer"></div>
  <div class="speech-3d-layer" id="speech-3d-layer"></div>
  <div class="fx-layer" id="fx-layer"></div>
  <div class="modal-root" id="modal-root"></div>
  <div class="toast-layer" id="toast-layer"></div>
  <div id="rotate-hint-layer"></div>
`;

const canvasLayer = document.getElementById('canvas-layer')!;
const uiRoot = document.getElementById('ui-root')!;
const hoverTipLayer = document.getElementById('hover-tip-layer')!;
const speech3dLayer = document.getElementById('speech-3d-layer')!;
const fxLayer = document.getElementById('fx-layer')!;
const modalRoot = document.getElementById('modal-root')!;
const toastLayer = document.getElementById('toast-layer')!;
const rotateHintLayer = document.getElementById('rotate-hint-layer')!;

const sound = new SoundManager(
  {
    sfxEnabled: store.state.sfxEnabled,
    sfxVolume: store.state.sfxVolume,
    voiceEnabled: store.state.voiceEnabled,
    bgmEnabled: store.state.bgmEnabled,
    bgmVolume: store.state.bgmVolume,
  },
  (status) => store.setBgmStatus(status),
  (track) => store.setBgmTrackTitle(track.title),
);

const fx = new FxManager(fxLayer);
let pixelFx!: PixelFxOverlay;

const boardScene = new BoardScene(
  canvasLayer,
  store.state.ultraLight,
  (cellIndex) => {
    const game = store.state.snapshot?.game;
    const myId = store.myPlayerId();
    if (game && myId && !store.state.isAnimating && currentPlayer(game).id === myId) {
      if (game.phase === 'awaitFestival') {
        const allowed = eligibleFestivalCells(game, myId);
        if (allowed.includes(cellIndex)) {
          void net.sendAction({ type: 'chooseFestival', cell: cellIndex }).then((r) => {
            if (!r.ok) {
              sound.playError();
              store.toast(r.error, 'err');
            }
          });
          return;
        }
        sound.playError();
        store.toast('Hãy chọn một mảnh đất của chính bạn chưa có Lễ Hội!', 'warn');
        return;
      }
      if (game.phase === 'awaitAirport') {
        if (cellIndex !== AIRPORT_INDEX) {
          void net.sendAction({ type: 'chooseAirport', cell: cellIndex }).then((r) => {
            if (!r.ok) {
              sound.playError();
              store.toast(r.error, 'err');
            }
          });
          return;
        }
        sound.playError();
        store.toast('Hãy chọn một ô khác ô Sân Bay!', 'warn');
        return;
      }
      if (game.phase === 'awaitDemolish') {
        const allowed = eligibleDemolishCells(game, myId);
        if (allowed.includes(cellIndex)) {
          void net.sendAction({ type: 'chooseDemolish', cell: cellIndex }).then((r) => {
            if (!r.ok) {
              sound.playError();
              store.toast(r.error, 'err');
            }
          });
          return;
        }
        sound.playError();
        store.toast('Hãy chọn 1 căn nhà (Lv1+) của đối thủ để phá hạ 1 cấp!', 'warn');
        return;
      }
      if (game.phase === 'awaitBlackout') {
        const allowed = eligibleBlackoutCells(game, myId);
        if (allowed.includes(cellIndex)) {
          void net.sendAction({ type: 'chooseBlackout', cell: cellIndex }).then((r) => {
            if (!r.ok) {
              sound.playError();
              store.toast(r.error, 'err');
            }
          });
          return;
        }
        sound.playError();
        store.toast('Hãy chọn 1 ô đất hợp lệ của đối thủ để cúp điện!', 'warn');
        return;
      }
      if (game.phase === 'awaitForcedGift') {
        const allowed = eligibleForcedGiftCells(game, myId);
        if (allowed.includes(cellIndex)) {
          void net.sendAction({ type: 'chooseForcedGift', cell: cellIndex }).then((r) => {
            if (!r.ok) {
              sound.playError();
              store.toast(r.error, 'err');
            }
          });
          return;
        }
        sound.playError();
        store.toast('Hãy chọn 1 ô nhà thường của bạn để buộc tặng (không tính Bãi Biển)!', 'warn');
        return;
      }
      if (game.phase === 'awaitForcedSell') {
        const allowed = eligibleForcedSellCells(game, myId);
        if (allowed.includes(cellIndex)) {
          void net.sendAction({ type: 'chooseForcedSell', cell: cellIndex }).then((r) => {
            if (!r.ok) {
              sound.playError();
              store.toast(r.error, 'err');
            }
          });
          return;
        }
        sound.playError();
        store.toast('Hãy chọn 1 ô nhà thường của bạn để buộc bán giải tỏa (không tính Bãi Biển)!', 'warn');
        return;
      }
    }
    if (game) {
      const next = store.state.selectedCell === cellIndex ? null : cellIndex;
      store.setSelectedCell(cellIndex);
      sound.playPanel(next !== null);
    }
  },
  (hoverInfo) => {
    store.setHoveredCell(hoverInfo);
  },
  () => {
    updateSpeech3DPositions();
  },
  () => {
    if (store.triggerAutoDegrade()) {
      boardScene.setUltraLight(true);
      pixelFx.setUltraLight(true);
      store.toast('Đã tự tối ưu đồ họa cho mượt hơn', 'info', 3400);
    }
  },
);

pixelFx = new PixelFxOverlay(fxLayer, {
  cellScreenPos: (idx) => boardScene.getCellScreenPosition(idx),
  playerScreenPos: (id) => boardScene.getPlayerScreenPosition(id),
});

function renderRotateHint(): void {
  if (!fullscreen.shouldShowRotateHint()) {
    rotateHintLayer.innerHTML = '';
    return;
  }
  rotateHintLayer.innerHTML = `
    <div class="rotate-hint-bar" role="status">
      <span>Xoay ngang điện thoại để xem bàn cờ rộng hơn</span>
      <button type="button" class="btn-icon-sm" data-dismiss-rotate title="Đóng">×</button>
    </div>
  `;
  rotateHintLayer.querySelector('[data-dismiss-rotate]')?.addEventListener('click', () => {
    fullscreen.dismissRotateHint();
  });
}

const fullscreen = new FullscreenController(() => {
  boardScene.resize();
  pixelFx.resize();
  renderRotateHint();
  store.emit('prefs');
});

let lastUiScreen: 'home' | 'lobby' | 'game' = 'home';
let workingGameOverlay: GameState | null = null;
let lastLobbySeatCount = 0;
let lastLobbyReadyCount = 0;
let wasInDebt = false;

function commitSnapshot(snapshot: RoomSnapshot): void {
  const prevStatus = store.state.snapshot?.status;
  workingGameOverlay = null;
  store.state.snapshot = snapshot;

  // Cảnh báo âm thanh khi người chơi hiện tại vừa rơi vào trạng thái nợ / ít tiền
  const myIdNow = store.myPlayerId();
  const nowInDebt = Boolean(
    myIdNow &&
    snapshot.status === 'playing' &&
    snapshot.game?.phase === 'awaitDebt' &&
    snapshot.game.debts[0]?.debtor === myIdNow,
  );
  if (nowInDebt && !wasInDebt) {
    sound.playError();
  }
  wasInDebt = nowInDebt;

  // Thông báo âm thanh êm khi có người vào phòng chờ hoặc bấm sẵn sàng
  if (snapshot.status === 'lobby') {
    const readyCount = snapshot.seats.filter((s) => s.ready).length;
    if (prevStatus === 'lobby') {
      if (snapshot.seats.length > lastLobbySeatCount) sound.play('ui_notify', 0.85);
      else if (readyCount > lastLobbyReadyCount) sound.play('ui_confirm', 0.72);
    }
    lastLobbySeatCount = snapshot.seats.length;
    lastLobbyReadyCount = readyCount;
  } else {
    lastLobbySeatCount = snapshot.seats.length;
    lastLobbyReadyCount = 0;
  }

  const inGame = snapshot.status === 'playing' || snapshot.status === 'finished';
  boardScene.syncState(snapshot.game);
  boardScene.setSelectedCell(inGame ? store.state.selectedCell : null);
  if (inGame && snapshot.game) {
    const myId = store.myPlayerId();
    const isMyTurn = myId !== null && currentPlayer(snapshot.game).id === myId;
    if (isMyTurn && snapshot.game.phase === 'awaitFestival' && myId) {
      boardScene.setTargetMode('festival', eligibleFestivalCells(snapshot.game, myId));
    } else if (isMyTurn && snapshot.game.phase === 'awaitAirport') {
      boardScene.setTargetMode('airport');
    } else if (isMyTurn && snapshot.game.phase === 'awaitDemolish' && myId) {
      boardScene.setTargetMode('demolish', eligibleDemolishCells(snapshot.game, myId));
    } else if (isMyTurn && snapshot.game.phase === 'awaitBlackout' && myId) {
      boardScene.setTargetMode('blackout', eligibleBlackoutCells(snapshot.game, myId));
    } else if (isMyTurn && snapshot.game.phase === 'awaitForcedGift' && myId) {
      boardScene.setTargetMode('forcedGift', eligibleForcedGiftCells(snapshot.game, myId));
    } else if (isMyTurn && snapshot.game.phase === 'awaitForcedSell' && myId) {
      boardScene.setTargetMode('forcedSell', eligibleForcedSellCells(snapshot.game, myId));
    } else {
      boardScene.setTargetMode(null);
    }
  } else {
    boardScene.setTargetMode(null);
  }
  if (!inGame) hoverTipLayer.innerHTML = '';

  if (prevStatus === 'finished' && snapshot.status === 'lobby') {
    boardScene.stopVictoryCelebration();
    pixelFx.stopVictoryCelebration();
    store.clearVictoryBanner();
    store.state.modal = null;
    store.state.selectedCell = null;
    store.state.cardBanner = null;
    store.state.turnBanner = null;
    store.state.drawerTab = null;
    store.state.gameOverOpenedFor = null;
  }

  if (prevStatus !== 'playing' && snapshot.status === 'playing') {
    boardScene.stopVictoryCelebration();
    pixelFx.stopVictoryCelebration();
    store.clearVictoryBanner();
    store.state.openPopover = null;
    store.state.drawerTab = null;
    store.state.unreadChat = 0;
  }

  if (
    snapshot.status === 'finished' &&
    snapshot.game &&
    store.state.gameOverOpenedFor !== snapshot.game.startedAt
  ) {
    store.state.gameOverOpenedFor = snapshot.game.startedAt;
    store.state.modal = 'gameover';
    store.emit('modal');
  }

  store.emit('all');
}

const pacing = new PacingController(
  boardScene,
  sound,
  fx,
  pixelFx,
  commitSnapshot,
  (workingGame) => {
    workingGameOverlay = workingGame;
    store.emit('hud');
  },
  (seq) => {
    net.sendAnimDone(seq);
  },
);

function handleSetGraphicsMode(mode: GraphicsMode): void {
  const effectiveUltra = store.setGraphicsMode(mode);
  boardScene.setAutoDegradeEnabled(mode === 'auto');
  boardScene.setUltraLight(effectiveUltra);
  pixelFx.setUltraLight(effectiveUltra);
  sound.play('ui_switch');
  const label = mode === 'auto' ? 'Tự động' : mode === 'high' ? 'Đẹp' : 'Siêu nhẹ';
  store.toast(`Chế độ đồ họa: ${label}`, 'info', 1800);
}

function handleToggleUltra(): void {
  handleSetGraphicsMode(store.state.ultraLight ? 'high' : 'ultra');
}

function handleQuickMute(): void {
  const next = sound.toggleQuickMute();
  store.setAudio(next);
  sound.applyPrefs({
    sfxEnabled: store.state.sfxEnabled,
    sfxVolume: store.state.sfxVolume,
    voiceEnabled: store.state.voiceEnabled,
    bgmEnabled: store.state.bgmEnabled,
    bgmVolume: store.state.bgmVolume,
  });
  store.toast(next.sfxEnabled || next.bgmEnabled ? 'Đã bật lại âm thanh' : 'Đã tắt âm thanh', 'info', 1600);
}

const net = new NetClient({
  onState: (snapshot: RoomSnapshot) => pacing.onSnapshot(snapshot),
  onEvents: (payload) => pacing.onEvents(payload.seq, payload.events),
  onChat: (msg) => store.pushChat(msg),
});

const handleToggleFullscreen = () => {
  void fullscreen.toggle();
};

const homeLobby = new HomeLobbyView(uiRoot, {
  net,
  sound,
  onSetGraphicsMode: handleSetGraphicsMode,
  onToggleFullscreen: handleToggleFullscreen,
  isFullscreen: () => fullscreen.isActive(),
  onOpenHelp: () => store.setModal('help'),
  onOpenWardrobe: () => store.setModal('wardrobe'),
});

const gameHud = new GameHudView(uiRoot, {
  net,
  sound,
  onSetGraphicsMode: handleSetGraphicsMode,
  onToggleFullscreen: handleToggleFullscreen,
  isFullscreen: () => fullscreen.isActive(),
  onOpenHelp: () => store.setModal('help'),
  onOpenGameOver: () => store.setModal('gameover'),
});

const modals = new ModalsView(modalRoot, net, sound, (paused) => {
  boardScene.setPaused(paused);
  pixelFx.setPaused(paused);
});

function renderToasts(): void {
  toastLayer.innerHTML = store.state.toasts
    .map((t) => `<div class="toast ${t.kind}">${esc(t.text)}</div>`)
    .join('');
}

function renderHoverTip(): void {
  const info = store.state.hoveredCell;
  const game = workingGameOverlay ?? store.state.snapshot?.game;
  if (!info || !game || store.state.snapshot?.status !== 'playing') {
    hoverTipLayer.innerHTML = '';
    return;
  }
  const cell = BOARD[info.cellIndex];
  if (!cell) {
    hoverTipLayer.innerHTML = '';
    return;
  }
  const prop = game.props[cell.index];
  const owner = prop?.owner ? getPlayer(game, prop.owner) ?? null : null;
  const band = cell.group ? GROUP_COLORS[cell.group] : cell.type === 'beach' ? '#0284c7' : '#7a6652';
  const myId = store.myPlayerId();
  const detail = isOwnable(cell.index)
    ? owner
      ? `<span style="color:${esc(owner.color)};font-weight:800;">${esc(owner.name)}</span> · ${
          prop && prop.blackoutTurns > 0
            ? `<b style="color:#4f46e5;">Cúp điện (${prop.blackoutTurns}v)</b>`
            : `Thuê: <b>${formatMoney(rentFor(game, cell.index))}</b>`
        } · Bán 95%: <b>${formatMoney(sellPropertyRefund(game, cell.index, SELL_VALUE_RATE))}</b>`
      : `Giá mua: <b style="color:#0f766e;">${formatMoney(cell.price ?? 0)}</b>`
    : cell.type === 'tax'
      ? `10% tổng giá trị nhà (không tính bãi biển)${myId ? ` · Dự kiến: <b>${formatMoney(calculateVipTax(game, myId))}</b>` : ''}`
      : esc(cell.sub ?? '');

  hoverTipLayer.innerHTML = `
    <div class="board-hover-tip" style="left:${Math.round(info.x)}px;top:${Math.round(info.y)}px;">
      <div class="bht-band" style="background:${band};"></div>
      <strong style="font-family:var(--font-head);font-size:13.5px;line-height:1.1;">${esc(cell.name)}</strong>
      <span class="muted" style="font-size:11px;font-weight:700;">${detail}</span>
    </div>
  `;
}

function updateSpeech3DPositions(): void {
  const bubbles = store.state.speechBubbles;
  if (bubbles.length === 0 || !speech3dLayer.firstElementChild) return;
  const nodes = speech3dLayer.querySelectorAll<HTMLElement>('[data-bubble-player]');
  nodes.forEach((el) => {
    const pid = el.dataset.bubblePlayer;
    if (!pid) return;
    const pos = boardScene.getPlayerScreenPosition(pid);
    if (!pos) {
      el.style.opacity = '0';
      return;
    }
    el.style.opacity = '1';
    el.style.left = `${Math.round(pos.x)}px`;
    el.style.top = `${Math.round(pos.y - 6)}px`;
  });
}

function renderSpeech3D(): void {
  const bubbles = store.state.speechBubbles;
  const inGame = store.state.snapshot?.status === 'playing' || store.state.snapshot?.status === 'finished';
  if (!inGame || bubbles.length === 0) {
    speech3dLayer.innerHTML = '';
    return;
  }
  speech3dLayer.innerHTML = bubbles
    .map((b) => {
      const pos = boardScene.getPlayerScreenPosition(b.playerId);
      if (!pos) return '';
      const cls = b.kind === 'auto' ? 'speech-bubble-3d auto' : 'speech-bubble-3d';
      return `<div class="${cls}" data-bubble-player="${esc(b.playerId)}" style="left:${Math.round(pos.x)}px;top:${Math.round(pos.y - 6)}px;">
        ${b.emote ? `<img class="emote-ico" src="${esc(resolveEmoteUrl(b.emote))}" alt="" />` : ''}
        ${b.text ? `<span>${esc(b.text)}</span>` : ''}
      </div>`;
    })
    .join('');
}

function renderAll(kind = 'all'): void {
  const snap = store.state.snapshot;
  const screen: 'home' | 'lobby' | 'game' = !snap
    ? 'home'
    : snap.status === 'lobby'
      ? 'lobby'
      : 'game';

  const screenChanged = screen !== lastUiScreen;
  lastUiScreen = screen;

  if (kind === 'toasts') {
    renderToasts();
    return;
  }
  if (kind === 'hover') {
    renderHoverTip();
    return;
  }
  if (kind === 'bubbles') {
    renderSpeech3D();
    if (screen === 'game' && snap) {
      gameHud.render(snap, workingGameOverlay);
    }
    return;
  }
  if (kind === 'modal') {
    modals.render();
    return;
  }

  if (screen === 'home' || screen === 'lobby') {
    if (screen === 'home' && kind === 'prefs') {
      homeLobby.render(false);
    } else if (screen === 'home' && (kind === 'banner' || kind === 'chat')) {
      return;
    } else if (kind === 'popover' && store.state.openPopover === 'audio') {
      homeLobby.render(true);
    } else {
      homeLobby.render(screenChanged || kind === 'all' || kind === 'chat' || kind === 'popover' || kind === 'prefs');
    }
  } else if (snap) {
    gameHud.render(snap, workingGameOverlay);
  }

  if (screen === 'game') {
    boardScene.setSelectedCell(store.state.selectedCell);
  }

  if (kind === 'all' || screenChanged) {
    modals.render();
  }
}

store.subscribe(renderAll);

// Âm thanh click/hover nhẹ nhàng toàn cục (delegated, có throttle trong SoundManager)
document.addEventListener('pointerenter', (e) => {
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (target.closest('.btn:not(:disabled), .btn-icon, .token-card:not(:disabled), .react-btn, .emote-btn')) {
    sound.playUiHover();
  }
}, true);

document.addEventListener('click', (e) => {
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (target.closest('.btn:not(:disabled), .btn-icon, .token-card:not(:disabled), .react-btn, .emote-btn, .quick-chip, .react-text-btn')) {
    sound.playUiClick();
  }
  if (!store.state.openPopover) return;
  if (
    target.closest('[data-popover-box]') ||
    target.closest('[data-act="pop-audio"]') ||
    target.closest('[data-act="pop-settings"]')
  ) {
    return;
  }
  store.closePopover();
});

const clockTimer = window.setInterval(() => {
  const game = store.state.snapshot?.game;
  if (game && store.state.snapshot?.status === 'playing') {
    gameHud.updateTimers(game);
  }
}, 500);

function onKeyDown(e: KeyboardEvent): void {
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;

  if (e.key === 'Escape') {
    if (gameHud.closeEmotePopover()) {
      e.preventDefault();
    } else if (store.state.modal) {
      store.setModal(null);
      e.preventDefault();
    } else if (store.state.openPopover) {
      store.closePopover();
      e.preventDefault();
    } else if (store.state.drawerTab) {
      store.closeDrawer();
      e.preventDefault();
    } else if (store.state.selectedCell !== null) {
      store.setSelectedCell(null);
      e.preventDefault();
    }
    return;
  }
  if (typing) return;

  const key = e.key.toLowerCase();
  if (key === 'l') { handleToggleUltra(); return; }
  if (key === 'm') { handleQuickMute(); return; }
  if (key === 'n') {
    sound.unlock();
    const next = sound.nextBgmTrack();
    store.setBgmTrackTitle(next.title);
    store.toast(`Đổi nhạc: ${next.title}`, 'info', 1800);
    return;
  }
  if (key === 'c' && store.state.snapshot && !store.state.modal) {
    store.setDrawerTab('chat');
    return;
  }
  if (key === 'e' && store.state.snapshot?.status === 'playing' && !store.isSpectator() && !store.state.modal) {
    gameHud.toggleEmotePopover();
    return;
  }

  const snap = store.state.snapshot;
  const game = snap?.game;
  const myId = store.myPlayerId();
  if (!snap || !game || snap.status !== 'playing' || !myId || store.state.modal || store.state.isAnimating) return;

  const isMyTurn = currentPlayer(game).id === myId;
  if (!isMyTurn) return;

  if (e.code === 'Space' && game.phase === 'preRoll' && game.debts.length === 0) {
    e.preventDefault();
    void net.sendAction({ type: 'roll' }).then((r) => {
      if (!r.ok) {
        sound.playError();
        store.toast(r.error, 'err');
      }
    });
  } else if (key === 'b' && game.phase === 'awaitBuy') {
    void net.sendAction({ type: 'buy', level: 0 }).then((r) => {
      if (!r.ok) {
        sound.playError();
        store.toast(r.error, 'err');
      }
    });
  } else if (key === 'd' && (game.phase === 'awaitBuy' || game.phase === 'awaitUpgrade')) {
    void net.sendAction({ type: 'decline' }).then((r) => {
      if (!r.ok) {
        sound.playError();
        store.toast(r.error, 'err');
      }
    });
  }
}

window.addEventListener('keydown', onKeyDown);

const unlockOnce = () => sound.unlock();
window.addEventListener('pointerdown', unlockOnce, { once: true });
window.addEventListener('keydown', unlockOnce, { once: true });

renderAll('all');

const initialRoomId = parseRoomIdFromPath();
if (initialRoomId) {
  const sessionToken = loadRoomSessionToken(initialRoomId);
  void net
    .joinRoom({
      roomId: initialRoomId,
      sessionToken,
      name: store.state.prefName || undefined,
      token: store.state.prefToken,
      color: store.state.prefColor,
      createIfMissing: false,
    })
    .then((res) => {
      if (!res.ok) {
        store.state.homeError = `${res.error} (Mã phòng: ${initialRoomId})`;
        store.state.prefillRoomId = initialRoomId;
        store.emit('all');
      }
    });
}

window.addEventListener('beforeunload', () => {
  window.clearInterval(clockTimer);
  window.removeEventListener('keydown', onKeyDown);
  pacing.reset();
  fullscreen.dispose();
  pixelFx.dispose();
  fx.dispose();
  sound.dispose();
  boardScene.dispose();
  net.dispose();
});
