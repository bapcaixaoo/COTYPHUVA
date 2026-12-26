import {
  BOARD,
  GROUP_COLORS,
  GROUP_NAMES,
  JAIL_FINE,
  STATION_RENT,
  formatMoney,
  isOwnable,
  mortgageValue,
  unmortgageCost,
} from '../../../shared/board';
import {
  canBuild,
  canMortgage,
  canSell,
  canUnmortgage,
  countBuildings,
  currentPlayer,
  getPlayer,
  liquidationValue,
  netWorth,
  ownedBy,
  ownsGroup,
} from '../../../shared/engine';
import { EMOTE_KEYS, QUICK_CHATS, type RoomSnapshot } from '../../../shared/protocol';
import { TOKEN_NAMES, type Action, type GameState, type PlayerState } from '../../../shared/types';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { store, type CameraPreset, type RightTab } from '../state';
import { botLevelLabel, copyText, esc, formatCountdown } from './dom';

export interface GameHudDeps {
  net: NetClient;
  sound: SoundManager;
  onToggleUltra: () => void;
  onToggleMute: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
  onOpenTrade: (targetId: string | null) => void;
  onOpenFair: () => void;
  onOpenHelp: () => void;
  onOpenGameOver: () => void;
}

export class GameHudView {
  private lastChatDraft = '';
  private customBidValue = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly deps: GameHudDeps,
  ) {}

  render(snap: RoomSnapshot): void {
    const game = snap.game;
    if (!game) return;

    const myId = store.myPlayerId();
    const me = myId ? getPlayer(game, myId) ?? null : null;
    const isSpec = store.isSpectator();

    // Lưu draft chat nếu đang gõ
    const activeChat = this.root.querySelector<HTMLInputElement>('[data-chat-input="1"]');
    const wasChatFocused = document.activeElement === activeChat;
    if (activeChat) this.lastChatDraft = activeChat.value;

    const activeBid = this.root.querySelector<HTMLInputElement>('[data-bid-input="1"]');
    if (activeBid) this.customBidValue = activeBid.value;

    const cur = currentPlayer(game);
    const shareUrl = `${window.location.origin}/r/${snap.roomId}`;

    this.root.innerHTML = `
      ${this.renderTopBar(snap, game, cur, me, shareUrl)}
      ${this.renderLeftSidebar(game, me)}
      ${this.renderRightSidebar(snap, game, me, isSpec)}
      <div class="canvas-badge">Chuột trái: xoay • Cuộn: zoom • Click ô: xem chi tiết</div>
      ${this.renderCardBanner()}
      ${this.renderFloatingEmotes()}
      ${this.renderActionDock(snap, game, cur, me, isSpec)}
    `;

    this.bindEvents(snap, game, me);

    // Tự cuộn nhật ký / chat xuống cuối
    const logBox = this.root.querySelector<HTMLElement>('[data-scroll="log"]');
    if (logBox) logBox.scrollTop = logBox.scrollHeight;
    const chatBox = this.root.querySelector<HTMLElement>('[data-scroll="chat"]');
    if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;

    if (wasChatFocused) {
      const inp = this.root.querySelector<HTMLInputElement>('[data-chat-input="1"]');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }
  }

  updateTimers(game: GameState): void {
    const now = Date.now();
    const turnEl = this.root.querySelector('[data-timer="turn"]');
    if (turnEl) {
      turnEl.textContent = game.turnDeadline ? formatCountdown(game.turnDeadline, now) : '∞';
    }
    const matchEl = this.root.querySelector('[data-timer="match"]');
    if (matchEl && game.endsAt) {
      matchEl.textContent = formatCountdown(game.endsAt, now);
    }
    const aucEl = this.root.querySelector('[data-timer="auction"]');
    if (aucEl && game.auction) {
      aucEl.textContent = formatCountdown(game.auction.endsAt, now);
    }
    const tradeEl = this.root.querySelector('[data-timer="trade"]');
    if (tradeEl && game.trade) {
      tradeEl.textContent = formatCountdown(game.trade.expiresAt, now);
    }
  }

  private renderTopBar(
    snap: RoomSnapshot,
    game: GameState,
    cur: PlayerState,
    me: PlayerState | null,
    _shareUrl: string,
  ): string {
    const s = store.state;
    const turnClock = game.turnDeadline ? formatCountdown(game.turnDeadline) : '∞';
    const matchClock = game.endsAt ? formatCountdown(game.endsAt) : '';

    return `
      <header class="topbar">
        <div class="row" style="gap:7px;">
          <img class="ico" src="/assets/emoji/game_die.png" alt="" />
          <strong style="color:var(--accent);font-size:13.5px;">CỜ TỶ PHÚ 3D</strong>
          <button class="btn btn-xs" data-act="copy-room" title="Sao chép link mời /r/${esc(snap.roomId)}">
            <span class="mono">${esc(snap.roomId)}</span> 📋
          </button>
          <span class="badge" style="border-color:${esc(cur.color)};">
            Lượt ${game.turnNo}: <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong>
          </span>
          <span class="badge badge-warn mono" title="Thời gian còn lại của lượt">⏱ <span data-timer="turn">${turnClock}</span></span>
          ${
            matchClock
              ? `<span class="badge badge-bot mono" title="Thời gian ván nhanh">⌛ <span data-timer="match">${matchClock}</span></span>`
              : ''
          }
          <span class="badge" title="Số nhà / khách sạn còn lại trong ngân hàng">🏠 ${game.housesLeft} • 🏨 ${game.hotelsLeft}</span>
        </div>

        <div class="row" style="gap:4px;">
          <button class="btn btn-xs ${s.cameraPreset === 'overview' ? 'active' : ''}" data-cam="overview" title="Góc nhìn tổng quan [1]">1</button>
          <button class="btn btn-xs ${s.cameraPreset === 'low' ? 'active' : ''}" data-cam="low" title="Góc nhìn 3D thấp [2]">2</button>
          <button class="btn btn-xs ${s.cameraPreset === 'top' ? 'active' : ''}" data-cam="top" title="Nhìn từ trên cao [3]">3</button>
          <button class="btn btn-xs" data-act="cam-reset" title="Đặt lại camera [R]">↺</button>
          <button class="btn btn-xs ${s.ultraLight ? 'ultra-on' : ''}" data-act="ultra" title="Chế độ Siêu nhẹ cho laptop không card rời">
            ⚡ ${s.ultraLight ? 'Siêu nhẹ: BẬT' : 'Siêu nhẹ'}
          </button>
          <button class="btn btn-xs" data-act="mute" title="Bật/tắt âm thanh">${s.muted ? '🔇' : '🔊'}</button>
          <button class="btn btn-xs" data-act="fair" title="Kiểm chứng Provably Fair [F]">🛡️ Fair</button>
          <button class="btn btn-xs" data-act="help" title="Phím tắt & điều khiển">❓</button>
          ${
            snap.status === 'finished'
              ? `<button class="btn btn-xs btn-primary" data-act="open-gameover">🏆 Kết quả</button>`
              : me && !me.bankrupt
                ? `<button class="btn btn-xs btn-danger" data-act="resign" title="Xin thua">🏳️</button>`
                : ''
          }
          <button class="btn btn-xs" data-act="leave" title="Rời phòng">Thoát</button>
        </div>
      </header>
    `;
  }

  private renderLeftSidebar(game: GameState, me: PlayerState | null): string {
    const selectedCell = store.state.selectedCell ?? (me ? me.position : 0);
    return `
      <aside class="sidebar-left">
        <div class="players-list">
          ${game.players
            .map((p, idx) => {
              const isTurn = idx === game.current && game.phase !== 'gameOver';
              const propsCount = ownedBy(game, p.id).length;
              const b = countBuildings(game, p.id);
              const nw = netWorth(game, p.id);
              const canTradeWith = me && !me.bankrupt && p.id !== me.id && !p.bankrupt && !game.trade && game.phase !== 'auction' && game.phase !== 'gameOver';
              return `
                <div class="player-card ${isTurn ? 'active-turn' : ''} ${p.bankrupt ? 'bankrupt' : ''}" style="--pcolor:${esc(p.color)};">
                  <div class="row-between">
                    <div class="row" style="gap:4px;min-width:0;">
                      <strong class="ellipsis" style="font-size:12.5px;">${esc(p.name)}</strong>
                      ${p.id === me?.id ? '<span class="badge" style="font-size:9px;padding:0 4px;">Bạn</span>' : ''}
                      ${p.isBot ? `<span class="badge badge-bot" style="font-size:9px;padding:0 4px;">AI ${botLevelLabel(p.botLevel)}</span>` : ''}
                    </div>
                    <span class="player-money ${p.money < 150 ? 'low' : ''}">${formatMoney(p.money)}</span>
                  </div>
                  <div class="row-between" style="margin-top:2px;">
                    <div class="player-stats">
                      <span title="Quân xe">${TOKEN_NAMES[p.token]}</span>
                      <span title="Số ô đất">🗺️ ${propsCount}</span>
                      ${b.houses || b.hotels ? `<span>🏠${b.houses}${b.hotels ? ` 🏨${b.hotels}` : ''}</span>` : ''}
                      <span title="Tổng tài sản">≈${formatMoney(nw)}</span>
                    </div>
                    ${
                      canTradeWith
                        ? `<button class="btn btn-xs" data-trade-to="${esc(p.id)}" title="Đề nghị giao dịch với ${esc(p.name)}">🤝</button>`
                        : ''
                    }
                  </div>
                  <div class="row wrap" style="gap:3px;margin-top:2px;">
                    ${p.inJail ? '<span class="badge badge-err" style="font-size:9.5px;">🚓 Trong tù</span>' : ''}
                    ${p.jailCards.length ? `<span class="badge badge-gold" style="font-size:9.5px;">🗝️ ${p.jailCards.length} thẻ ra tù</span>` : ''}
                    ${p.autopilot ? '<span class="badge badge-warn" style="font-size:9.5px;">Bot lái thay</span>' : ''}
                    ${!p.connected && !p.isBot ? '<span class="badge badge-err" style="font-size:9.5px;">Offline</span>' : ''}
                    ${p.bankrupt ? '<span class="badge badge-err" style="font-size:9.5px;">Phá sản</span>' : ''}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>

        ${this.renderInspector(game, me, selectedCell)}
      </aside>
    `;
  }

  private renderInspector(game: GameState, me: PlayerState | null, cellIdx: number): string {
    const cell = BOARD[cellIdx];
    if (!cell) return '';
    const prop = game.props[cellIdx];
    const owner = prop?.owner ? getPlayer(game, prop.owner) ?? null : null;
    const bandColor = cell.group
      ? GROUP_COLORS[cell.group]
      : cell.type === 'station'
        ? '#475569'
        : cell.type === 'utility'
          ? '#65a30d'
          : '#334155';

    const iconHtml = cell.flag
      ? `<img class="flag-sm" src="/assets/flags/${esc(cell.flag)}.svg" alt="" />`
      : cell.icon
        ? `<img class="ico" src="/assets/emoji/${esc(cell.icon)}.png" alt="" />`
        : '';

    let rentTable = '';
    if (cell.type === 'property' && cell.rent && cell.group) {
      const hasMono = owner ? ownsGroup(game, owner.id, cell.group) : false;
      const rows: [string, number, boolean][] = [
        ['Đất trống', cell.rent[0], prop?.houses === 0 && !hasMono],
        ['Đủ bộ màu (×2)', cell.rent[0] * 2, prop?.houses === 0 && hasMono],
        ['1 nhà', cell.rent[1], prop?.houses === 1],
        ['2 nhà', cell.rent[2], prop?.houses === 2],
        ['3 nhà', cell.rent[3], prop?.houses === 3],
        ['4 nhà', cell.rent[4], prop?.houses === 4],
        ['Khách sạn', cell.rent[5], prop?.houses === 5],
      ];
      rentTable = `
        <table class="rent-table">
          ${rows
            .map(
              ([label, amt, active]) =>
                `<tr class="${active ? 'active-rent' : ''}"><td>${label}</td><td>${formatMoney(amt)}</td></tr>`,
            )
            .join('')}
        </table>
      `;
    } else if (cell.type === 'station') {
      rentTable = `
        <table class="rent-table">
          ${STATION_RENT.map((amt, i) => `<tr><td>Sở hữu ${i + 1} ga/sân bay</td><td>${formatMoney(amt)}</td></tr>`).join('')}
        </table>
      `;
    } else if (cell.type === 'utility') {
      rentTable = `
        <div class="muted" style="font-size:11.5px;">
          • Sở hữu 1 công ty: <strong>4 × tổng xúc xắc</strong><br/>
          • Sở hữu 2 công ty: <strong>10 × tổng xúc xắc</strong>
        </div>
      `;
    } else {
      rentTable = `<div class="muted" style="font-size:12px;">${esc(cell.sub ?? 'Ô sự kiện đặc biệt trên bàn cờ.')}</div>`;
    }

    let actionBtns = '';
    if (me && !me.bankrupt && prop && prop.owner === me.id) {
      const bErr = cell.type === 'property' ? canBuild(game, me.id, cellIdx) : 'Không xây được';
      const sErr = cell.type === 'property' ? canSell(game, me.id, cellIdx) : 'Không có nhà';
      const mErr = canMortgage(game, me.id, cellIdx);
      const uErr = canUnmortgage(game, me.id, cellIdx);

      actionBtns = `
        <div class="inspector-actions">
          ${
            cell.type === 'property'
              ? `<button class="btn btn-xs btn-emerald" data-prop-act="build" data-cell="${cellIdx}" ${bErr ? `disabled title="${esc(bErr)}"` : ''}>
                  + Xây (${formatMoney(cell.houseCost ?? 0)})
                </button>
                <button class="btn btn-xs" data-prop-act="sell" data-cell="${cellIdx}" ${sErr ? `disabled title="${esc(sErr)}"` : ''}>
                  - Bán (+${formatMoney(Math.floor((cell.houseCost ?? 0) / 2))})
                </button>`
              : ''
          }
          ${
            prop.mortgaged
              ? `<button class="btn btn-xs btn-primary" style="grid-column:span 2;" data-prop-act="unmortgage" data-cell="${cellIdx}" ${uErr ? `disabled title="${esc(uErr)}"` : ''}>
                  Chuộc lại (-${formatMoney(unmortgageCost(cellIdx))})
                </button>`
              : `<button class="btn btn-xs btn-warn" style="grid-column:span 2;" data-prop-act="mortgage" data-cell="${cellIdx}" ${mErr ? `disabled title="${esc(mErr)}"` : ''}>
                  Thế chấp (+${formatMoney(mortgageValue(cellIdx))})
                </button>`
          }
        </div>
      `;
    }

    return `
      <div class="inspector">
        <div class="inspector-band" style="background:${bandColor};"></div>
        <div class="inspector-body">
          <div class="row-between">
            <div class="row" style="gap:5px;min-width:0;">
              ${iconHtml}
              <h3 class="inspector-title ellipsis">${esc(cell.name)}</h3>
            </div>
            <span class="muted mono" style="font-size:10.5px;">#${cell.index}</span>
          </div>
          <div class="row-between muted" style="font-size:11px;">
            <span>${cell.group ? `Nhóm ${GROUP_NAMES[cell.group]}` : esc(cell.sub ?? '')}</span>
            ${cell.price ? `<strong class="text-accent">${formatMoney(cell.price)}</strong>` : ''}
          </div>
          ${
            isOwnable(cellIdx)
              ? `<div class="row-between" style="font-size:11px;">
                  <span>Chủ sở hữu:</span>
                  ${
                    owner
                      ? `<strong style="color:${esc(owner.color)}">${esc(owner.name)}${prop?.mortgaged ? ' (Thế chấp)' : ''}</strong>`
                      : '<span class="muted">Chưa có chủ</span>'
                  }
                </div>`
              : ''
          }
          ${rentTable}
          ${
            cell.houseCost
              ? `<div class="muted" style="font-size:10.5px;">Giá xây mỗi nhà / khách sạn: <strong>${formatMoney(cell.houseCost)}</strong></div>`
              : ''
          }
          ${actionBtns}
        </div>
      </div>
    `;
  }

  private renderRightSidebar(
    snap: RoomSnapshot,
    game: GameState,
    me: PlayerState | null,
    isSpec: boolean,
  ): string {
    const tab = store.state.rightTab;
    const unread = store.state.unreadChat;
    const myProps = me ? ownedBy(game, me.id) : [];

    return `
      <aside class="sidebar-right">
        <div class="tab-bar">
          <button class="tab-btn ${tab === 'log' ? 'active' : ''}" data-tab="log">Nhật ký</button>
          <button class="tab-btn ${tab === 'chat' ? 'active' : ''}" data-tab="chat">
            Chat${unread > 0 ? `<span class="tab-dot">${unread}</span>` : ''}
          </button>
          <button class="tab-btn ${tab === 'props' ? 'active' : ''}" data-tab="props">Tài sản (${myProps.length})</button>
        </div>

        ${
          tab === 'log'
            ? `<div class="tab-pane">
                <div class="log-list" data-scroll="log">
                  ${game.log
                    .map((entry) => `<div class="log-item ${entry.kind ?? 'info'}">${esc(entry.text)}</div>`)
                    .join('')}
                </div>
              </div>`
            : tab === 'chat'
              ? `<div class="tab-pane">
                  <div class="chat-list" data-scroll="chat">
                    ${
                      snap.chat.length === 0
                        ? '<span class="muted" style="font-size:11.5px;">Chưa có tin nhắn nào.</span>'
                        : snap.chat
                            .map(
                              (m) => `<div class="chat-msg">
                                <span class="chat-name" style="color:${esc(m.color)}">${esc(m.fromName)}:</span>
                                ${
                                  m.emote
                                    ? `<img class="chat-emote" src="/assets/emoji/${esc(m.emote)}.png" alt="" />`
                                    : esc(m.text)
                                }
                              </div>`,
                            )
                            .join('')
                    }
                  </div>
                  ${
                    !isSpec
                      ? `<div class="chat-controls">
                          <div class="emote-row">
                            ${EMOTE_KEYS.map(
                              (ek) => `<button type="button" class="emote-btn" data-emote="${ek}" title="Gửi biểu cảm">
                                <img class="ico" src="/assets/emoji/${ek}.png" alt="" />
                              </button>`,
                            ).join('')}
                          </div>
                          <div class="quick-chips">
                            ${QUICK_CHATS.slice(0, 4)
                              .map((q) => `<button type="button" class="chip" data-quick-chat="${esc(q)}">${esc(q)}</button>`)
                              .join('')}
                          </div>
                          <div class="row" style="gap:4px;">
                            <input class="grow" type="text" maxlength="120" data-chat-input="1" placeholder="Nhắn tin... (Enter)" value="${esc(this.lastChatDraft)}" />
                            <button class="btn btn-sm btn-primary" data-act="send-chat">Gửi</button>
                          </div>
                        </div>`
                      : '<div class="chat-controls muted" style="font-size:11px;text-align:center;">Khán giả chỉ xem chat</div>'
                  }
                </div>`
              : `<div class="tab-pane">
                  <div class="props-list">
                    ${
                      me && !me.bankrupt
                        ? `<button class="btn btn-sm btn-primary" data-act="open-trade" ${game.trade || game.phase === 'auction' || game.phase === 'gameOver' ? 'disabled' : ''}>
                            🤝 Đề nghị giao dịch [T]
                          </button>`
                        : ''
                    }
                    ${
                      myProps.length === 0
                        ? '<span class="muted" style="font-size:12px;">Bạn chưa sở hữu ô đất nào.</span>'
                        : myProps
                            .map((idx) => {
                              const c = BOARD[idx];
                              const p = game.props[idx]!;
                              const bErr = c.type === 'property' ? canBuild(game, me!.id, idx) : 'N/A';
                              const sErr = c.type === 'property' ? canSell(game, me!.id, idx) : 'N/A';
                              const mErr = canMortgage(game, me!.id, idx);
                              const uErr = canUnmortgage(game, me!.id, idx);
                              const gcol = c.group ? GROUP_COLORS[c.group] : c.type === 'station' ? '#64748b' : '#84cc16';
                              return `
                                <div class="prop-row ${store.state.selectedCell === idx ? 'selected' : ''} ${p.mortgaged ? 'mortgaged' : ''}" style="--gcolor:${gcol};" data-select-cell="${idx}">
                                  <div class="row-between">
                                    <strong style="font-size:12px;">${esc(c.name)}</strong>
                                    <span style="font-size:10.5px;">
                                      ${p.mortgaged ? '<span class="text-warn">Thế chấp</span>' : p.houses === 5 ? '🏨' : p.houses > 0 ? '🏠'.repeat(p.houses) : formatMoney(c.price ?? 0)}
                                    </span>
                                  </div>
                                  <div class="row wrap" style="gap:3px;">
                                    ${
                                      c.type === 'property'
                                        ? `<button class="btn btn-xs btn-emerald" data-prop-act="build" data-cell="${idx}" ${bErr ? `disabled title="${esc(bErr)}"` : ''}>+Nhà</button>
                                           <button class="btn btn-xs" data-prop-act="sell" data-cell="${idx}" ${sErr ? `disabled title="${esc(sErr)}"` : ''}>-Nhà</button>`
                                        : ''
                                    }
                                    ${
                                      p.mortgaged
                                        ? `<button class="btn btn-xs btn-primary" data-prop-act="unmortgage" data-cell="${idx}" ${uErr ? `disabled title="${esc(uErr)}"` : ''}>Chuộc ${formatMoney(unmortgageCost(idx))}</button>`
                                        : `<button class="btn btn-xs btn-warn" data-prop-act="mortgage" data-cell="${idx}" ${mErr ? `disabled title="${esc(mErr)}"` : ''}>TC +${formatMoney(mortgageValue(idx))}</button>`
                                    }
                                  </div>
                                </div>
                              `;
                            })
                            .join('')
                    }
                  </div>
                </div>`
        }
      </aside>
    `;
  }

  private renderCardBanner(): string {
    const b = store.state.cardBanner;
    if (!b) return '';
    const isChest = b.deck === 'chest';
    return `
      <div class="card-banner ${isChest ? 'chest' : ''}">
        <img class="ico-lg" src="/assets/emoji/${isChest ? 'wrapped_gift' : 'red_question_mark'}.png" alt="" />
        <div class="col" style="gap:2px;">
          <strong style="color:${isChest ? '#7dd3fc' : 'var(--accent)'};font-size:12px;">
            ${isChest ? 'THẺ KHÍ VẬN' : 'THẺ CƠ HỘI'} • ${esc(b.playerName)}
          </strong>
          <span style="font-size:12.5px;">${esc(b.text)}</span>
        </div>
      </div>
    `;
  }

  private renderFloatingEmotes(): string {
    const emotes = store.state.floatingEmotes;
    if (emotes.length === 0) return '';
    return `
      <div class="emote-float-layer">
        ${emotes
          .map(
            (e) => `<div class="emote-float">
              <img class="ico" style="width:24px;height:24px;" src="/assets/emoji/${esc(e.emote)}.png" alt="" />
              <span style="color:${esc(e.color)}">${esc(e.fromName)}</span>
            </div>`,
          )
          .join('')}
      </div>
    `;
  }

  private renderDicePill(dice: [number, number] | null): string {
    if (!dice) return '';
    return `
      <div class="dice-pill" title="Kết quả xúc xắc gần nhất">
        <span class="die-face ${dice[0] === 1 ? 'one' : ''}">${dice[0]}</span>
        <span class="die-face ${dice[1] === 1 ? 'one' : ''}">${dice[1]}</span>
        <span class="muted">= ${dice[0] + dice[1]}</span>
      </div>
    `;
  }

  private renderActionDock(
    snap: RoomSnapshot,
    game: GameState,
    cur: PlayerState,
    me: PlayerState | null,
    isSpec: boolean,
  ): string {
    if (snap.status === 'finished' || game.phase === 'gameOver') {
      const winner = getPlayer(game, game.winner);
      return `
        <div class="action-dock">
          ${this.renderDicePill(game.dice)}
          <img class="ico" src="/assets/emoji/crown.png" alt="" />
          <strong>${winner ? `${esc(winner.name)} chiến thắng!` : 'Ván đấu kết thúc'}</strong>
          <button class="btn btn-sm btn-primary" data-act="open-gameover">🏆 Xem tổng kết</button>
          <button class="btn btn-sm" data-act="fair">🛡️ Provably Fair</button>
        </div>
      `;
    }

    if (isSpec || !me) {
      return `
        <div class="action-dock waiting">
          ${this.renderDicePill(game.dice)}
          <span class="muted">Đang xem trực tiếp • Lượt của <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong></span>
        </div>
      `;
    }

    // 1) Đang có nợ cần thanh lý
    const debt = game.debts[0];
    if (debt && debt.debtor === me.id) {
      const canPay = me.money >= debt.amount;
      const canSurvive = liquidationValue(game, me.id) >= debt.amount;
      return `
        <div class="action-dock urgent">
          <span style="font-weight:700;">⚠️ Nợ ${formatMoney(debt.amount)} (${esc(debt.reason)}) • Có ${formatMoney(me.money)}</span>
          <button class="btn btn-sm btn-emerald" data-game-act="payDebt" ${canPay ? '' : 'disabled'}>Trả nợ ngay</button>
          <button class="btn btn-sm btn-warn" data-tab-jump="props">Bán nhà / Thế chấp</button>
          <button class="btn btn-sm btn-danger" data-game-act="bankrupt">${canSurvive ? 'Chấp nhận phá sản' : 'Tuyên bố phá sản'}</button>
        </div>
      `;
    }

    // 2) Đang đấu giá
    if (game.phase === 'auction' && game.auction) {
      const au = game.auction;
      const cell = BOARD[au.cell];
      const passed = au.passed.includes(me.id);
      const isLeader = au.highBidder === me.id;
      const leader = getPlayer(game, au.highBidder);
      const minNext = au.highBid + 1;
      return `
        <div class="action-dock">
          <span>🔨 Đấu giá <strong>${esc(cell.name)}</strong>: <strong class="text-accent">${formatMoney(au.highBid)}</strong> ${leader ? `(${esc(leader.name)})` : ''}</span>
          <span class="badge badge-warn mono" data-timer="auction">${formatCountdown(au.endsAt)}</span>
          ${
            !passed && !me.bankrupt && !isLeader
              ? `<button class="btn btn-xs btn-primary" data-bid="${au.highBid + 10}" ${me.money < au.highBid + 10 ? 'disabled' : ''}>+10K</button>
                 <button class="btn btn-xs btn-primary" data-bid="${au.highBid + 50}" ${me.money < au.highBid + 50 ? 'disabled' : ''}>+50K</button>
                 <button class="btn btn-xs btn-primary" data-bid="${au.highBid + 100}" ${me.money < au.highBid + 100 ? 'disabled' : ''}>+100K</button>
                 <input type="number" data-bid-input="1" min="${minNext}" max="${me.money}" value="${esc(this.customBidValue || String(minNext + 10))}" style="width:74px;padding:3px 6px;" />
                 <button class="btn btn-xs btn-emerald" data-act="bid-custom">Trả giá</button>
                 <button class="btn btn-xs btn-danger" data-game-act="passAuction">Bỏ</button>`
              : `<span class="muted">${isLeader ? 'Bạn đang giữ giá cao nhất' : 'Bạn đã bỏ đấu giá'}</span>`
          }
        </div>
      `;
    }

    // 3) Đang có đề nghị giao dịch liên quan đến mình
    if (game.trade && (game.trade.to === me.id || game.trade.from === me.id)) {
      const tr = game.trade;
      const fromPl = getPlayer(game, tr.from);
      const toPl = getPlayer(game, tr.to);
      const isIncoming = tr.to === me.id;
      const bundleTxt = (b: { money: number; props: number[]; jailCards: number }) => {
        const parts: string[] = [];
        if (b.money) parts.push(formatMoney(b.money));
        b.props.forEach((i) => parts.push(BOARD[i].name));
        if (b.jailCards) parts.push(`${b.jailCards} thẻ tù`);
        return parts.length ? parts.join(', ') : 'trống';
      };
      return `
        <div class="action-dock">
          <span style="font-size:12px;">
            🤝 <strong>${esc(fromPl?.name)}</strong> → <strong>${esc(toPl?.name)}</strong>:
            đưa <span class="text-emerald">[${esc(bundleTxt(tr.offer))}]</span> đổi <span class="text-accent">[${esc(bundleTxt(tr.request))}]</span>
          </span>
          <span class="badge badge-warn mono" data-timer="trade">${formatCountdown(tr.expiresAt)}</span>
          ${
            isIncoming
              ? `<button class="btn btn-sm btn-emerald" data-game-act="acceptTrade">✓ Chấp nhận</button>
                 <button class="btn btn-sm btn-danger" data-game-act="rejectTrade">✕ Từ chối</button>`
              : `<button class="btn btn-sm btn-warn" data-game-act="cancelTrade">Rút lại</button>`
          }
        </div>
      `;
    }

    // 4) Không phải lượt của mình
    const isMyTurn = cur.id === me.id;
    if (!isMyTurn) {
      return `
        <div class="action-dock waiting">
          ${this.renderDicePill(game.dice)}
          <span class="muted">Đang chờ lượt của <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong>${cur.isBot ? ' (Bot AI đang tính...)' : ''}</span>
          ${
            !me.bankrupt && !game.trade
              ? `<button class="btn btn-xs" data-act="open-trade">🤝 Giao dịch</button>`
              : ''
          }
        </div>
      `;
    }

    // 5) Lượt của mình theo phase
    if (game.phase === 'preRoll') {
      return `
        <div class="action-dock">
          ${this.renderDicePill(game.dice)}
          ${game.extraRoll ? '<span class="badge badge-gold">🎯 Đổ đôi! Tung thêm</span>' : ''}
          ${
            me.inJail
              ? `<span class="badge badge-err">🚓 Trong tù (lượt ${me.jailTurns + 1}/3)</span>
                 <button class="btn btn-sm btn-warn" data-game-act="payJail" ${me.money < JAIL_FINE ? 'disabled' : ''}>Nộp phạt ${formatMoney(JAIL_FINE)}</button>
                 ${
                   me.jailCards.length > 0
                     ? `<button class="btn btn-sm btn-emerald" data-game-act="useJailCard">Dùng thẻ ra tù</button>`
                     : ''
                 }`
              : ''
          }
          <button class="btn btn-lg btn-primary" data-game-act="roll">
            🎲 Tung xúc xắc <span class="kbd" style="margin-left:3px;">Space</span>
          </button>
          <button class="btn btn-sm" data-act="open-trade" ${game.trade ? 'disabled' : ''}>🤝 Giao dịch</button>
        </div>
      `;
    }

    if (game.phase === 'awaitBuy' && game.pendingBuy !== null) {
      const cell = BOARD[game.pendingBuy];
      const price = cell.price ?? 0;
      const canAfford = me.money >= price;
      return `
        <div class="action-dock">
          ${this.renderDicePill(game.dice)}
          <span>Mua <strong>${esc(cell.name)}</strong> (${formatMoney(price)})?</span>
          <button class="btn btn-sm btn-emerald" data-game-act="buy" ${canAfford ? '' : 'disabled title="Không đủ tiền"'}>
            ✓ Mua <span class="kbd" style="margin-left:2px;">B</span>
          </button>
          <button class="btn btn-sm btn-warn" data-game-act="decline">
            ${game.options.auction ? '🔨 Đấu giá' : 'Bỏ qua'} <span class="kbd" style="margin-left:2px;">D</span>
          </button>
        </div>
      `;
    }

    return `
      <div class="action-dock">
        ${this.renderDicePill(game.dice)}
        <button class="btn btn-sm" data-act="open-trade" ${game.trade ? 'disabled' : ''}>🤝 Giao dịch [T]</button>
        <button class="btn btn-sm" data-tab-jump="props">🏠 Quản lý đất</button>
        <button class="btn btn-lg btn-primary" data-game-act="endTurn">
          Kết thúc lượt → <span class="kbd" style="margin-left:3px;">E</span>
        </button>
      </div>
    `;
  }

  private sendGameAction(action: Action): void {
    void this.deps.net.sendAction(action).then((r) => {
      if (!r.ok) store.toast(r.error, 'err');
    });
  }

  private bindEvents(snap: RoomSnapshot, _game: GameState, me: PlayerState | null): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel);

    q('[data-act="copy-room"]')?.addEventListener('click', () => {
      const url = `${window.location.origin}/r/${snap.roomId}`;
      void copyText(url).then((ok) => {
        store.toast(ok ? `Đã sao chép link phòng ${snap.roomId}!` : 'Không thể sao chép', ok ? 'ok' : 'warn');
      });
    });

    q('[data-act="ultra"]')?.addEventListener('click', () => this.deps.onToggleUltra());
    q('[data-act="mute"]')?.addEventListener('click', () => this.deps.onToggleMute());
    q('[data-act="fair"]')?.addEventListener('click', () => this.deps.onOpenFair());
    q('[data-act="help"]')?.addEventListener('click', () => this.deps.onOpenHelp());
    q('[data-act="open-gameover"]')?.addEventListener('click', () => this.deps.onOpenGameOver());
    q('[data-act="cam-reset"]')?.addEventListener('click', () => this.deps.onResetCamera());
    q('[data-act="leave"]')?.addEventListener('click', () => {
      if (snap.status === 'playing' && me && !me.bankrupt) {
        if (!window.confirm('Bạn đang trong ván đấu. Rời phòng sẽ để Bot tạm điều khiển. Tiếp tục?')) return;
      }
      void this.deps.net.leaveRoom();
    });
    q('[data-act="resign"]')?.addEventListener('click', () => {
      if (window.confirm('Bạn chắc chắn muốn xin thua ván này?')) {
        this.sendGameAction({ type: 'resign' });
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => this.deps.onCameraPreset(btn.dataset.cam as CameraPreset));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => store.setRightTab(btn.dataset.tab as RightTab));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-tab-jump]').forEach((btn) => {
      btn.addEventListener('click', () => store.setRightTab(btn.dataset.tabJump as RightTab));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-trade-to]').forEach((btn) => {
      btn.addEventListener('click', () => this.deps.onOpenTrade(btn.dataset.tradeTo ?? null));
    });
    q('[data-act="open-trade"]')?.addEventListener('click', () => this.deps.onOpenTrade(null));

    this.root.querySelectorAll<HTMLButtonElement>('[data-game-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.gameAct as Action['type'];
        if (type === 'bankrupt') {
          if (!window.confirm('Bạn chắc chắn muốn tuyên bố phá sản?')) return;
        }
        this.sendGameAction({ type } as Action);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-prop-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const act = btn.dataset.propAct as 'build' | 'sell' | 'mortgage' | 'unmortgage';
        const cell = Number(btn.dataset.cell);
        this.sendGameAction({ type: act, cell });
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-select-cell]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.selectCell);
        store.setSelectedCell(idx);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-bid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sendGameAction({ type: 'bid', amount: Number(btn.dataset.bid) });
      });
    });
    q('[data-act="bid-custom"]')?.addEventListener('click', () => {
      const val = Number(q<HTMLInputElement>('[data-bid-input="1"]')?.value ?? 0);
      if (Number.isInteger(val) && val > 0) {
        this.sendGameAction({ type: 'bid', amount: val });
      }
    });

    const sendChat = () => {
      const inp = q<HTMLInputElement>('[data-chat-input="1"]');
      const text = inp?.value.trim();
      if (!text) return;
      this.lastChatDraft = '';
      inp!.value = '';
      void this.deps.net.sendChat({ text }).then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
      });
    };
    q('[data-act="send-chat"]')?.addEventListener('click', sendChat);
    q<HTMLInputElement>('[data-chat-input="1"]')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendChat();
      }
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-chat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.deps.net.sendChat({ text: btn.dataset.quickChat });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-emote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.deps.net.sendChat({ emote: btn.dataset.emote });
      });
    });
  }
}
