import './styles.css';
import { currentPlayer, getPlayer } from '../../shared/engine';
import type { RoomSnapshot } from '../../shared/protocol';
import { NetClient } from './net';
import { BoardScene } from './scene/boardScene';
import { SoundManager } from './sound';
import { loadRoomSessionToken, parseRoomIdFromPath, store, type CameraPreset } from './state';
import { esc } from './ui/dom';
import { GameHudView } from './ui/gameHud';
import { HomeLobbyView } from './ui/homeLobby';
import { ModalsView } from './ui/modals';

const app = document.getElementById('app');
if (!app) throw new Error('Missing #app root element');

app.innerHTML = `
  <div class="canvas-layer" id="canvas-layer"></div>
  <div class="ui-root" id="ui-root"></div>
  <div class="modal-root" id="modal-root"></div>
  <div class="toast-layer" id="toast-layer"></div>
`;

const canvasLayer = document.getElementById('canvas-layer')!;
const uiRoot = document.getElementById('ui-root')!;
const modalRoot = document.getElementById('modal-root')!;
const toastLayer = document.getElementById('toast-layer')!;

const sound = new SoundManager();

const boardScene = new BoardScene(canvasLayer, store.state.ultraLight, (cellIndex) => {
  if (store.state.snapshot?.game) {
    store.setSelectedCell(cellIndex);
    sound.play('toggle');
  }
});

let lastUiScreen: 'home' | 'lobby' | 'game' = 'home';

function handleToggleUltra(): void {
  const next = !store.state.ultraLight;
  store.setUltraLight(next);
  boardScene.setUltraLight(next);
  sound.play('toggle');
  store.toast(next ? 'Đã bật Chế độ Siêu nhẹ (tối ưu GPU laptop)' : 'Đã tắt Chế độ Siêu nhẹ', 'info', 2200);
}

function handleToggleMute(): void {
  store.setMuted(!store.state.muted);
  if (!store.state.muted) sound.play('toggle');
}

function handleCameraPreset(preset: CameraPreset): void {
  store.state.cameraPreset = preset;
  boardScene.setCameraPreset(preset);
  store.emit('hud');
}

function handleResetCamera(): void {
  store.state.cameraPreset = 'overview';
  boardScene.resetCamera();
  store.emit('hud');
}

const net = new NetClient({
  onState: (snapshot: RoomSnapshot) => {
    const prevStatus = store.state.snapshot?.status;
    store.state.snapshot = snapshot;

    // Cập nhật bàn cờ 3D
    const inGame = snapshot.status === 'playing' || snapshot.status === 'finished';
    canvasLayer.classList.toggle('in-game', inGame);
    boardScene.syncState(snapshot.game);
    boardScene.setSelectedCell(inGame ? store.state.selectedCell : null);

    // Chuyển lại lobby sau Rematch: đóng modal game over
    if (prevStatus === 'finished' && snapshot.status === 'lobby') {
      store.state.modal = null;
      store.state.selectedCell = null;
      store.state.cardBanner = null;
      store.state.gameOverOpenedFor = null;
    }

    // Tự mở modal kết quả + Provably Fair 1 lần khi ván vừa kết thúc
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
  },

  onEvents: (payload) => {
    sound.playEventSounds(payload.events);
    boardScene.handleEvents(payload.events);

    const game = store.state.snapshot?.game;
    for (const ev of payload.events) {
      if (ev.type === 'card') {
        const pl = game ? getPlayer(game, ev.playerId) : null;
        store.showCardBanner({
          deck: ev.deck,
          text: ev.text,
          playerName: pl?.name ?? 'Người chơi',
        });
      }
    }
  },

  onChat: (msg) => {
    store.pushChat(msg);
  },

  onReveal: (reveal) => {
    if (store.state.snapshot) {
      store.state.snapshot.reveal = reveal;
      store.emit('modal');
      store.emit('hud');
    }
  },
});

const homeLobby = new HomeLobbyView(uiRoot, {
  net,
  sound,
  onToggleUltra: handleToggleUltra,
  onToggleMute: handleToggleMute,
  onOpenHelp: () => store.setModal('help'),
});

const gameHud = new GameHudView(uiRoot, {
  net,
  sound,
  onToggleUltra: handleToggleUltra,
  onToggleMute: handleToggleMute,
  onCameraPreset: handleCameraPreset,
  onResetCamera: handleResetCamera,
  onOpenTrade: (targetId) => store.setModal('trade', targetId),
  onOpenFair: () => store.setModal('fair'),
  onOpenHelp: () => store.setModal('help'),
  onOpenGameOver: () => store.setModal('gameover'),
});

const modals = new ModalsView(modalRoot, net);

function renderToasts(): void {
  toastLayer.innerHTML = store.state.toasts
    .map((t) => `<div class="toast ${t.kind}">${esc(t.text)}</div>`)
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

  const inGame = screen === 'game';
  if (canvasLayer.classList.contains('in-game') !== inGame) {
    canvasLayer.classList.toggle('in-game', inGame);
    // Đợi CSS layout cập nhật rồi resize WebGL canvas
    requestAnimationFrame(() => boardScene.resize());
  }

  if (kind === 'toasts') {
    renderToasts();
    return;
  }

  if (kind === 'modal') {
    modals.render();
    return;
  }

  if (kind === 'all' || kind === 'hud' || kind === 'prefs' || kind === 'chat' || kind === 'banner' || kind === 'emotes') {
    if (screen === 'home' || screen === 'lobby') {
      // Nếu đang ở home và chỉ có toast/modal thì không rebuild input
      if (screen === 'home' && kind === 'prefs') {
        homeLobby.render(true);
      } else {
        homeLobby.render(screenChanged || kind === 'all' || kind === 'chat');
      }
    } else if (snap) {
      gameHud.render(snap);
    }
    boardScene.setSelectedCell(inGame ? store.state.selectedCell : null);
  }

  if (kind === 'all' || screenChanged) {
    modals.render();
  }
}

store.subscribe(renderAll);

// Vòng lặp cập nhật đồng hồ đếm ngược nhẹ nhàng (không rebuild DOM, không mất focus)
const clockTimer = window.setInterval(() => {
  const game = store.state.snapshot?.game;
  if (game && store.state.snapshot?.status === 'playing') {
    gameHud.updateTimers(game);
  }
}, 500);

// Phím tắt tiện dụng cho PC / Laptop
function onKeyDown(e: KeyboardEvent): void {
  const target = e.target as HTMLElement | null;
  const tag = target?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable;

  if (e.key === 'Escape') {
    if (store.state.modal) {
      store.setModal(null);
      e.preventDefault();
    }
    return;
  }
  if (typing) return;

  const key = e.key.toLowerCase();
  if (key === 'l') {
    handleToggleUltra();
    return;
  }
  if (key === 'm') {
    handleToggleMute();
    return;
  }
  if (key === 'f' && store.state.snapshot) {
    store.setModal(store.state.modal === 'fair' ? null : 'fair');
    return;
  }
  if (key === '1') {
    handleCameraPreset('overview');
    return;
  }
  if (key === '2') {
    handleCameraPreset('low');
    return;
  }
  if (key === '3') {
    handleCameraPreset('top');
    return;
  }
  if (key === 'r') {
    handleResetCamera();
    return;
  }

  const snap = store.state.snapshot;
  const game = snap?.game;
  const myId = store.myPlayerId();
  if (!snap || !game || snap.status !== 'playing' || !myId || store.state.modal) return;

  const isMyTurn = currentPlayer(game).id === myId;
  if (key === 't' && !game.trade && game.phase !== 'auction') {
    store.setModal('trade', null);
    return;
  }

  if (!isMyTurn) return;

  if (e.code === 'Space' && game.phase === 'preRoll' && game.debts.length === 0) {
    e.preventDefault();
    void net.sendAction({ type: 'roll' }).then((r) => {
      if (!r.ok) store.toast(r.error, 'err');
    });
  } else if (key === 'b' && game.phase === 'awaitBuy') {
    void net.sendAction({ type: 'buy' }).then((r) => {
      if (!r.ok) store.toast(r.error, 'err');
    });
  } else if (key === 'd' && game.phase === 'awaitBuy') {
    void net.sendAction({ type: 'decline' }).then((r) => {
      if (!r.ok) store.toast(r.error, 'err');
    });
  } else if ((key === 'e' || e.key === 'Enter') && game.phase === 'postRoll') {
    e.preventDefault();
    void net.sendAction({ type: 'endTurn' }).then((r) => {
      if (!r.ok) store.toast(r.error, 'err');
    });
  }
}

window.addEventListener('keydown', onKeyDown);

// Mở khoá audio ở tương tác đầu tiên
window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

// Khởi tạo giao diện ban đầu
renderAll('all');

// Nếu mở trực tiếp link phòng /r/:roomId thì tự động tham gia
const initialRoomId = parseRoomIdFromPath();
if (initialRoomId) {
  const sessionToken = loadRoomSessionToken(initialRoomId);
  void net
    .joinRoom({
      roomId: initialRoomId,
      sessionToken,
      name: store.state.prefName || undefined,
      token: store.state.prefToken,
      clientSeedPart: store.state.prefSeed || undefined,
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
  boardScene.dispose();
  net.dispose();
});
