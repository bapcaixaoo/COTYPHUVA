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
  ownedBy,
  ownsGroup,
} from '../../../shared/engine';
import { EMOTE_KEYS, QUICK_CHATS, type RoomSnapshot } from '../../../shared/protocol';
import { TOKEN_NAMES, type Action, type GameState, type PlayerState } from '../../../shared/types';
import { animateMoneyCounter } from '../fx';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { store, type CameraPreset, type DrawerTab } from '../state';
import { bindAudioPopoverEvents, renderAudioPopoverHtml } from './audioPopover';
import { animalAvatarSvg, boltSvg, chatSvg, copyText, esc, formatCountdown, kIcon } from './dom';

export interface GameHudDeps {
  net: NetClient;
  sound: SoundManager;
  onToggleUltra: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onResetCamera: () => void;
  onOpenTrade: (targetId: string | null) => void;
  onOpenFair: () => void;
  onOpenHelp: () => void;
  onOpenGameOver: () => void;
}

const QUICK_REACT_EMOTES = [
  { emote: 'face_with_tears_of_joy', title: 'Cười lớn' },
  { emote: 'face_screaming_in_fear', title: 'Toát mồ hôi' },
  { emote: 'clapping_hands', title: 'Vỗ tay' },
  { emote: 'red_heart', title: 'Thả tim' },
  { emote: 'fire', title: 'Cháy quá!' },
] as const;

export class GameHudView {
  private lastChatDraft = '';
  private customBidValue = '';
  private lastMoneyByPlayer = new Map<string, number>();

  constructor(
    private readonly root: HTMLElement,
    private readonly deps: GameHudDeps,
  ) {}

  render(snap: RoomSnapshot, overrideGame?: GameState | null): void {
    const game = overrideGame ?? snap.game;
    if (!game) return;

    const myId = store.myPlayerId();
    const me = myId ? getPlayer(game, myId) ?? null : null;
    const isSpec = store.isSpectator();

    const activeChat = this.root.querySelector<HTMLInputElement>('[data-chat-input="1"]');
    const wasChatFocused = document.activeElement === activeChat;
    if (activeChat) this.lastChatDraft = activeChat.value;

    const activeBid = this.root.querySelector<HTMLInputElement>('[data-bid-input="1"]');
    if (activeBid) this.customBidValue = activeBid.value;

    const cur = currentPlayer(game);

    this.root.innerHTML = `
      ${this.renderTopLeftPill(snap, game, cur)}
      ${this.renderTopRightUtils(snap, me)}
      ${this.renderPlayersFloat(game, me)}
      ${this.renderDeedInspector(game, me)}
      ${this.renderRightDrawer(snap, game, me, isSpec)}
      ${!isSpec && me ? this.renderQuickReactBar() : ''}
      ${this.renderTurnBanner()}
      ${this.renderFlipCard()}
      ${this.renderActionDock(snap, game, cur, me, isSpec)}
    `;

    this.animateChangedMoney(game);
    this.bindEvents(snap, me);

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

  private animateChangedMoney(game: GameState): void {
    for (const p of game.players) {
      const prev = this.lastMoneyByPlayer.get(p.id);
      if (prev !== undefined && prev !== p.money) {
        const el = this.root.querySelector<HTMLElement>(`[data-money-for="${CSS.escape(p.id)}"]`);
        if (el) animateMoneyCounter(el, prev, p.money, 420);
      }
      this.lastMoneyByPlayer.set(p.id, p.money);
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

  private renderTopLeftPill(snap: RoomSnapshot, game: GameState, cur: PlayerState): string {
    const turnClock = game.turnDeadline ? formatCountdown(game.turnDeadline) : '∞';
    const matchClock = game.endsAt ? formatCountdown(game.endsAt) : '';
    return `
      <div class="hud-top-left">
        <div class="float-pill">
          <span class="status-dot" style="background:${esc(cur.color)};"></span>
          <span>Lượt ${game.turnNo} · <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong></span>
          <span class="badge badge-warn mono" data-timer="turn">${turnClock}</span>
          ${matchClock ? `<span class="badge badge-gold mono" data-timer="match">${matchClock}</span>` : ''}
        </div>
        <button class="btn btn-xs btn-soft" data-act="copy-room" title="Chép link mời bạn">
          <span class="mono">${esc(snap.roomId)}</span>
          ${kIcon('share2', { dark: true, cls: 'k-ico-sm' })}
        </button>
      </div>
    `;
  }

  private renderTopRightUtils(snap: RoomSnapshot, me: PlayerState | null): string {
    const s = store.state;
    const anyAudioOn = s.bgmEnabled || s.sfxEnabled;
    return `
      <div class="top-utils">
        <div class="camera-seg">
          <button class="${s.cameraPreset === 'overview' ? 'active' : ''}" data-cam="overview" title="Góc nhìn tổng quan [1]">1</button>
          <button class="${s.cameraPreset === 'low' ? 'active' : ''}" data-cam="low" title="Góc 3D thấp [2]">2</button>
          <button class="${s.cameraPreset === 'top' ? 'active' : ''}" data-cam="top" title="Từ trên cao [3]">3</button>
          <button data-act="cam-reset" title="Đặt lại góc nhìn [R]">↺</button>
        </div>
        <button class="btn-icon ${s.drawerTab === 'props' ? 'active' : ''}" data-drawer="props" title="Sổ hồng tài sản">
          ${kIcon('structure_house', { dark: true })}
        </button>
        <button class="btn-icon ${s.drawerTab === 'log' ? 'active' : ''}" data-drawer="log" title="Nhật ký ván chơi">
          ${kIcon('card_flip', { dark: true })}
        </button>
        <button class="btn-icon ${s.drawerTab === 'chat' ? 'active' : ''}" data-drawer="chat" title="Trò chuyện">
          ${chatSvg()}
          ${s.unreadChat > 0 ? `<span class="notif-dot">${s.unreadChat}</span>` : ''}
        </button>
        <button class="btn-icon ${s.openPopover === 'audio' ? 'active' : ''}" data-act="pop-audio" title="Âm thanh [M]">
          ${kIcon(anyAudioOn ? 'audioOn' : 'audioOff', { dark: true })}
        </button>
        <button class="btn-icon ${s.ultraLight ? 'ultra-on' : ''}" data-act="ultra" title="Siêu nhẹ [L]">
          ${boltSvg(s.ultraLight)}
        </button>
        <button class="btn-icon" data-act="fair" title="Minh bạch [F]">
          ${kIcon('shield', { dark: true })}
        </button>
        <button class="btn-icon" data-act="help" title="Phím tắt & cách chơi">
          ${kIcon('question', { dark: true })}
        </button>
        ${
          snap.status === 'finished'
            ? `<button class="btn btn-sm btn-primary" data-act="open-gameover">${kIcon('trophy', { dark: true, cls: 'k-ico-sm' })} Vinh danh</button>`
            : me && !me.bankrupt
              ? `<button class="btn-icon" data-act="resign" title="Xin thua">
                  ${kIcon('flag_square', { dark: true })}
                </button>`
              : ''
        }
        <button class="btn-icon" data-act="leave" title="Rời bàn">
          ${kIcon('exit', { dark: true })}
        </button>
      </div>
      ${s.openPopover === 'audio' ? renderAudioPopoverHtml() : ''}
    `;
  }

  private renderPlayersFloat(game: GameState, me: PlayerState | null): string {
    const bubbles = store.state.speechBubbles;
    return `
      <div class="hud-players">
        ${game.players
          .map((p, idx) => {
            const isTurn = idx === game.current && game.phase !== 'gameOver';
            const propsCount = ownedBy(game, p.id).length;
            const b = countBuildings(game, p.id);
            const bubble = bubbles.find((bb) => bb.playerId === p.id);
            const canTradeWith =
              me &&
              !me.bankrupt &&
              p.id !== me.id &&
              !p.bankrupt &&
              !game.trade &&
              game.phase !== 'auction' &&
              game.phase !== 'gameOver';
            return `
              <div class="player-island ${isTurn ? 'active-turn' : ''} ${p.bankrupt ? 'bankrupt' : ''}" data-player-card="${esc(p.id)}" style="--pcolor:${esc(p.color)};">
                <div class="pi-avatar">${animalAvatarSvg(p.token, 30)}</div>
                <div class="grow" style="min-width:0;">
                  <div class="row-between" style="gap:4px;">
                    <strong class="ellipsis" style="font-size:13px;">${esc(p.name)}</strong>
                    ${canTradeWith ? `<button class="btn btn-xs btn-soft" data-trade-to="${esc(p.id)}" title="Đổi đất / giao dịch">🤝</button>` : ''}
                  </div>
                  <div class="row-between" style="gap:4px;">
                    <span class="pi-money ${p.money < 150 ? 'low' : ''}" data-money-for="${esc(p.id)}">${formatMoney(p.money)}</span>
                    <span class="pi-meta">${propsCount} đất${b.houses || b.hotels ? ` · ${b.houses}N${b.hotels ? `${b.hotels}KS` : ''}` : ''}</span>
                  </div>
                  ${
                    p.inJail || p.jailCards.length || !p.connected || p.bankrupt
                      ? `<div class="row wrap" style="gap:3px;margin-top:3px;">
                          ${p.inJail ? `<span class="badge badge-err">${kIcon('lock_closed', { dark: true, cls: 'k-ico-sm' })} Khám</span>` : ''}
                          ${p.jailCards.length ? `<span class="badge badge-gold">${p.jailCards.length} thẻ ra tù</span>` : ''}
                          ${!p.connected ? `<span class="badge badge-err">Offline</span>` : ''}
                          ${p.bankrupt ? `<span class="badge badge-err">Phá sản</span>` : ''}
                        </div>`
                      : ''
                  }
                </div>
                ${
                  bubble
                    ? `<div class="speech-bubble-hud">
                        ${bubble.emote ? `<img class="ico" src="/assets/emoji/${esc(bubble.emote)}.png" alt="" />` : ''}
                        ${bubble.text ? `<span>${esc(bubble.text)}</span>` : ''}
                      </div>`
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  private renderDeedInspector(game: GameState, me: PlayerState | null): string {
    const cellIdx = store.state.selectedCell;
    if (cellIdx === null) return '';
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
          : '#7a6652';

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
        ['1 căn nhà', cell.rent[1], prop?.houses === 1],
        ['2 căn nhà', cell.rent[2], prop?.houses === 2],
        ['3 căn nhà', cell.rent[3], prop?.houses === 3],
        ['4 căn nhà', cell.rent[4], prop?.houses === 4],
        ['Khách sạn', cell.rent[5], prop?.houses === 5],
      ];
      rentTable = `
        <table class="rent-table">
          ${rows
            .map(([label, amt, active]) => `<tr class="${active ? 'active-rent' : ''}"><td>${label}</td><td>${formatMoney(amt)}</td></tr>`)
            .join('')}
        </table>
      `;
    } else if (cell.type === 'station') {
      rentTable = `
        <table class="rent-table">
          ${STATION_RENT.map((amt, i) => `<tr><td>${i + 1} ga/sân bay</td><td>${formatMoney(amt)}</td></tr>`).join('')}
        </table>
      `;
    } else if (cell.type === 'utility') {
      rentTable = `<div class="muted" style="font-size:12px;">1 công ty: <b>4×</b> · 2 công ty: <b>10×</b> xí ngầu</div>`;
    } else {
      rentTable = `<div class="muted" style="font-size:12px;">${esc(cell.sub ?? 'Ô sự kiện đặc biệt.')}</div>`;
    }

    let actionBtns = '';
    if (me && !me.bankrupt && prop && prop.owner === me.id && !store.state.isAnimating) {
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
                <button class="btn btn-xs btn-soft" data-prop-act="sell" data-cell="${cellIdx}" ${sErr ? `disabled title="${esc(sErr)}"` : ''}>
                  - Bán (+${formatMoney(Math.floor((cell.houseCost ?? 0) / 2))})
                </button>`
              : ''
          }
          ${
            prop.mortgaged
              ? `<button class="btn btn-xs btn-primary" style="grid-column:span 2;" data-prop-act="unmortgage" data-cell="${cellIdx}" ${uErr ? `disabled title="${esc(uErr)}"` : ''}>
                  Chuộc sổ (-${formatMoney(unmortgageCost(cellIdx))})
                </button>`
              : `<button class="btn btn-xs btn-warn" style="grid-column:span 2;" data-prop-act="mortgage" data-cell="${cellIdx}" ${mErr ? `disabled title="${esc(mErr)}"` : ''}>
                  Thế chấp (+${formatMoney(mortgageValue(cellIdx))})
                </button>`
          }
        </div>
      `;
    }

    const stamp = prop?.mortgaged
      ? `<div class="ink-stamp mortgage">THẾ CHẤP</div>`
      : prop?.owner
        ? `<div class="ink-stamp">ĐÃ SỞ HỮU</div>`
        : '';

    return `
      <div class="deed-card">
        <div class="deed-inner">
          <div class="deed-head" style="background:${bandColor};">
            <div class="row" style="gap:6px;min-width:0;">
              ${iconHtml}
              <strong class="ellipsis" style="font-family:var(--font-head);font-size:15px;">${esc(cell.name)}</strong>
            </div>
            <button class="btn-icon-sm" style="color:#fff;" data-act="close-inspector" title="Đóng">✕</button>
          </div>
          ${stamp}
          <div class="deed-body">
            <div class="row-between muted" style="font-size:11.5px;font-weight:700;">
              <span>${cell.group ? `Sổ hồng · ${GROUP_NAMES[cell.group]}` : esc(cell.sub ?? '')}</span>
              ${cell.price ? `<strong class="num" style="color:#0f766e;font-size:14px;">${formatMoney(cell.price)}</strong>` : ''}
            </div>
            ${
              isOwnable(cellIdx)
                ? `<div class="row-between" style="font-size:11.5px;">
                    <span>Chủ nhà:</span>
                    ${
                      owner
                        ? `<strong style="color:${esc(owner.color)}">${esc(owner.name)}</strong>`
                        : '<span class="muted">Đất trống</span>'
                    }
                  </div>`
                : ''
            }
            ${rentTable}
            ${cell.houseCost ? `<div class="muted" style="font-size:11px;">Giá xây mỗi căn: <b>${formatMoney(cell.houseCost)}</b></div>` : ''}
            ${actionBtns}
          </div>
        </div>
      </div>
    `;
  }

  private renderQuickReactBar(): string {
    return `
      <div class="quick-react-bar" title="Thả cảm xúc nhanh">
        ${QUICK_REACT_EMOTES.map(
          (q) => `<button type="button" class="react-btn" data-quick-emote="${q.emote}" title="${q.title}">
            <img class="ico" style="width:22px;height:22px;" src="/assets/emoji/${q.emote}.png" alt="" />
          </button>`,
        ).join('')}
        <button type="button" class="react-text-btn" data-quick-chat="Sắp phá sản rồi!">Sắp phá sản!</button>
      </div>
    `;
  }

  private renderRightDrawer(
    snap: RoomSnapshot,
    game: GameState,
    me: PlayerState | null,
    isSpec: boolean,
  ): string {
    const tab = store.state.drawerTab;
    if (!tab) return '';
    const unread = store.state.unreadChat;
    const myProps = me ? ownedBy(game, me.id) : [];

    let bodyHtml = '';
    let footHtml = '';

    if (tab === 'log') {
      bodyHtml = `<div class="col" style="gap:5px;">
        ${game.log.map((entry) => `<div class="log-item ${entry.kind ?? 'info'}">${esc(entry.text)}</div>`).join('')}
      </div>`;
    } else if (tab === 'chat') {
      bodyHtml =
        snap.chat.length === 0
          ? '<div class="muted" style="font-size:12.5px;text-align:center;margin-top:20px;">Chưa có ai cà khịa... mở bát đi!</div>'
          : snap.chat
              .map(
                (m) => `<div class="chat-msg">
                  <span class="chat-name" style="color:${esc(m.color)}">${esc(m.fromName)}:</span>
                  ${m.emote ? `<img class="chat-emote" src="/assets/emoji/${esc(m.emote)}.png" alt="" />` : esc(m.text)}
                </div>`,
              )
              .join('');

      footHtml = !isSpec
        ? `<div class="drawer-foot">
            <div class="emote-row">
              ${EMOTE_KEYS.slice(0, 12)
                .map(
                  (ek) => `<button type="button" class="emote-btn" data-emote="${ek}">
                    <img class="ico" src="/assets/emoji/${ek}.png" alt="" />
                  </button>`,
                )
                .join('')}
            </div>
            <div class="quick-chips">
              ${QUICK_CHATS.slice(0, 3)
                .map((q) => `<button type="button" class="quick-chip" data-quick-chat="${esc(q)}">${esc(q)}</button>`)
                .join('')}
            </div>
            <div class="row" style="gap:6px;">
              <input class="grow" type="text" maxlength="120" data-chat-input="1" placeholder="Nhắn nhanh... (Enter)" value="${esc(this.lastChatDraft)}" />
              <button class="btn btn-sm btn-primary" data-act="send-chat">Gửi</button>
            </div>
          </div>`
        : `<div class="drawer-foot muted" style="font-size:11.5px;text-align:center;">Khán giả chỉ xem chat</div>`;
    } else {
      bodyHtml = `
        ${
          me && !me.bankrupt
            ? `<button class="btn btn-sm btn-primary" data-act="open-trade" ${game.trade || game.phase === 'auction' || game.phase === 'gameOver' ? 'disabled' : ''}>
                🤝 Đề nghị trao đổi [T]
              </button>`
            : ''
        }
        ${
          myProps.length === 0
            ? '<div class="muted" style="font-size:12.5px;text-align:center;margin-top:16px;">Bạn chưa chốt được mảnh nào.</div>'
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
                        <strong style="font-size:13px;">${esc(c.name)}</strong>
                        <span class="num" style="font-size:12px;font-weight:800;">
                          ${p.mortgaged ? '<span class="text-danger">Thế chấp</span>' : p.houses === 5 ? 'KS' : p.houses > 0 ? `${p.houses} nhà` : formatMoney(c.price ?? 0)}
                        </span>
                      </div>
                      <div class="row wrap" style="gap:4px;">
                        ${
                          c.type === 'property'
                            ? `<button class="btn btn-xs btn-emerald" data-prop-act="build" data-cell="${idx}" ${bErr ? `disabled title="${esc(bErr)}"` : ''}>+Nhà</button>
                               <button class="btn btn-xs btn-soft" data-prop-act="sell" data-cell="${idx}" ${sErr ? `disabled title="${esc(sErr)}"` : ''}>-Nhà</button>`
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
      `;
    }

    return `
      <aside class="right-drawer">
        <div class="drawer-head">
          <div class="drawer-tabs">
            <button class="drawer-tab-btn ${tab === 'props' ? 'active' : ''}" data-drawer-tab="props">Sổ đất (${myProps.length})</button>
            <button class="drawer-tab-btn ${tab === 'log' ? 'active' : ''}" data-drawer-tab="log">Nhật ký</button>
            <button class="drawer-tab-btn ${tab === 'chat' ? 'active' : ''}" data-drawer-tab="chat">
              Chat${unread > 0 ? `<span class="notif-dot" style="top:-6px;right:-6px;">${unread}</span>` : ''}
            </button>
          </div>
          <button class="btn-icon-sm" data-drawer-close title="Đóng">${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
        </div>
        <div class="drawer-body" data-scroll="${tab === 'chat' ? 'chat' : tab === 'log' ? 'log' : 'props'}">${bodyHtml}</div>
        ${footHtml}
      </aside>
    `;
  }

  private renderTurnBanner(): string {
    const tb = store.state.turnBanner;
    if (!tb || store.state.cardBanner) return '';
    return `
      <div class="turn-banner" style="--bcolor:${esc(tb.color)};">
        <span class="status-dot" style="background:${esc(tb.color)};width:12px;height:12px;"></span>
        <span>Tới lượt <span style="color:${esc(tb.color)}">${esc(tb.name)}</span> tung xí ngầu!</span>
      </div>
    `;
  }

  private renderFlipCard(): string {
    const b = store.state.cardBanner;
    if (!b) return '';
    const isChest = b.deck === 'chest';
    return `
      <div class="flip-card-stage">
        <div class="flip-card-inner ${b.flipped ? 'flipped' : ''}">
          <div class="flip-card-face flip-card-front ${isChest ? 'chest' : ''}">
            <img class="ico-lg" src="/assets/emoji/${isChest ? 'wrapped_gift' : 'red_question_mark'}.png" alt="" />
            <span>${isChest ? 'THẺ KHÍ VẬN' : 'THẺ CƠ HỘI'}</span>
          </div>
          <div class="flip-card-face flip-card-back ${isChest ? 'chest' : ''}">
            <img class="ico-lg" src="/assets/emoji/${isChest ? 'wrapped_gift' : 'red_question_mark'}.png" alt="" />
            <div class="col" style="gap:2px;">
              <strong style="font-family:var(--font-head);font-size:13px;color:${isChest ? '#0284c7' : '#b45309'};">
                ${isChest ? 'KHÍ VẬN' : 'CƠ HỘI'} · ${esc(b.playerName)}
              </strong>
              <span style="font-size:13.5px;font-weight:700;line-height:1.3;">${esc(b.text)}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderDicePill(dice: [number, number] | null): string {
    if (!dice) return '';
    return `
      <div class="dice-pill">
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
    if (store.state.isAnimating) {
      return `
        <div class="action-dock waiting">
          <span class="anim-spinner"></span>
          <span style="font-weight:800;color:var(--ink-soft);">${esc(store.state.animLabel || 'Đang chạy...')}</span>
        </div>
      `;
    }

    if (snap.status === 'finished' || game.phase === 'gameOver') {
      const winner = getPlayer(game, game.winner);
      return `
        <div class="action-dock">
          ${this.renderDicePill(game.dice)}
          ${kIcon('crown_a', { dark: true })}
          <strong style="font-family:var(--font-head);font-size:16px;">${winner ? `${esc(winner.name)} vô địch!` : 'Hết ván'}</strong>
          <button class="btn btn-sm btn-primary" data-act="open-gameover">Bảng vinh danh</button>
        </div>
      `;
    }

    if (isSpec || !me) {
      return `
        <div class="action-dock waiting">
          ${this.renderDicePill(game.dice)}
          <span class="muted">Đang xem · Lượt của <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong></span>
        </div>
      `;
    }

    const debt = game.debts[0];
    if (debt && debt.debtor === me.id) {
      const canPay = me.money >= debt.amount;
      const canSurvive = liquidationValue(game, me.id) >= debt.amount;
      return `
        <div class="action-dock urgent">
          <span style="font-weight:800;color:#991b1b;">Nợ ${formatMoney(debt.amount)} (${esc(debt.reason)}) · Có ${formatMoney(me.money)}</span>
          <button class="btn btn-sm btn-emerald" data-game-act="payDebt" ${canPay ? '' : 'disabled'}>Trả nợ ngay</button>
          <button class="btn btn-sm btn-warn" data-drawer-jump="props">Bán / Thế chấp</button>
          <button class="btn btn-sm btn-danger" data-game-act="bankrupt">${canSurvive ? 'Xin thua' : 'Phá sản!'}</button>
        </div>
      `;
    }

    if (game.phase === 'auction' && game.auction) {
      const au = game.auction;
      const cell = BOARD[au.cell];
      const passed = au.passed.includes(me.id);
      const isLeader = au.highBidder === me.id;
      const leader = getPlayer(game, au.highBidder);
      const minNext = au.highBid + 1;
      return `
        <div class="action-dock">
          <span>Đấu giá <strong>${esc(cell.name)}</strong>: <strong class="num text-gold">${formatMoney(au.highBid)}</strong> ${leader ? `(${esc(leader.name)})` : ''}</span>
          <span class="badge badge-warn mono" data-timer="auction">${formatCountdown(au.endsAt)}</span>
          ${
            !passed && !me.bankrupt && !isLeader
              ? `<button class="btn btn-xs btn-primary" data-bid="${au.highBid + 10}" ${me.money < au.highBid + 10 ? 'disabled' : ''}>+10K</button>
                 <button class="btn btn-xs btn-primary" data-bid="${au.highBid + 50}" ${me.money < au.highBid + 50 ? 'disabled' : ''}>+50K</button>
                 <input type="number" data-bid-input="1" min="${minNext}" max="${me.money}" value="${esc(this.customBidValue || String(minNext + 10))}" style="width:74px;padding:4px 7px;" />
                 <button class="btn btn-xs btn-emerald" data-act="bid-custom">Chốt giá</button>
                 <button class="btn btn-xs btn-danger" data-game-act="passAuction">Bỏ</button>`
              : `<span class="muted">${isLeader ? 'Đang dẫn đầu!' : 'Đã bỏ qua'}</span>`
          }
        </div>
      `;
    }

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
          <span style="font-size:12.5px;">
            🤝 <strong>${esc(fromPl?.name)}</strong> → <strong>${esc(toPl?.name)}</strong>:
            <span class="text-emerald">[${esc(bundleTxt(tr.offer))}]</span> ⇄ <span class="text-gold">[${esc(bundleTxt(tr.request))}]</span>
          </span>
          <span class="badge badge-warn mono" data-timer="trade">${formatCountdown(tr.expiresAt)}</span>
          ${
            isIncoming
              ? `<button class="btn btn-sm btn-emerald" data-game-act="acceptTrade">Chốt kèo</button>
                 <button class="btn btn-sm btn-danger" data-game-act="rejectTrade">Từ chối</button>`
              : `<button class="btn btn-sm btn-warn" data-game-act="cancelTrade">Rút lại</button>`
          }
        </div>
      `;
    }

    if (cur.id !== me.id) {
      return `
        <div class="action-dock waiting">
          ${this.renderDicePill(game.dice)}
          <span class="muted">Đợi <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong> (${TOKEN_NAMES[cur.token]}) ra chiêu...</span>
        </div>
      `;
    }

    if (game.phase === 'preRoll') {
      return `
        <div class="action-dock">
          ${this.renderDicePill(game.dice)}
          ${game.extraRoll ? '<span class="badge badge-gold">Đổ đôi! Tung tiếp</span>' : ''}
          ${
            me.inJail
              ? `<span class="badge badge-err">Trong khám (${me.jailTurns + 1}/3)</span>
                 <button class="btn btn-sm btn-warn" data-game-act="payJail" ${me.money < JAIL_FINE ? 'disabled' : ''}>Bảo lãnh ${formatMoney(JAIL_FINE)}</button>
                 ${
                   me.jailCards.length > 0
                     ? `<button class="btn btn-sm btn-emerald" data-game-act="useJailCard">Dùng thẻ ra khám</button>`
                     : ''
                 }`
              : ''
          }
          <button class="btn btn-lg btn-primary" data-game-act="roll">
            ${kIcon('dice_3D_detailed', { dark: true })}
            Tung xí ngầu! <span class="kbd">Space</span>
          </button>
        </div>
      `;
    }

    if (game.phase === 'awaitBuy' && game.pendingBuy !== null) {
      const cell = BOARD[game.pendingBuy];
      const price = cell.price ?? 0;
      const canAfford = me.money >= price;
      const swatch = cell.group ? GROUP_COLORS[cell.group] : cell.type === 'station' ? '#475569' : '#65a30d';
      return `
        <div class="action-dock buy-mode">
          <div class="buy-chip">
            <span class="buy-swatch" style="background:${swatch};"></span>
            <div class="col" style="gap:0;">
              <strong style="font-family:var(--font-head);font-size:16px;line-height:1.1;">${esc(cell.name)}</strong>
              <span class="num" style="font-size:14px;font-weight:800;color:#0f766e;">${formatMoney(price)}</span>
            </div>
          </div>
          <button class="btn btn-lg btn-emerald" data-game-act="buy" ${canAfford ? '' : 'disabled title="Không đủ tiền"'}>
            Chốt đơn! <span class="kbd">B</span>
          </button>
          <button class="btn btn-soft" data-game-act="decline">
            ${game.options.auction ? 'Đấu giá' : 'Thôi để sau'} <span class="kbd">D</span>
          </button>
        </div>
      `;
    }

    return `
      <div class="action-dock">
        ${this.renderDicePill(game.dice)}
        <button class="btn btn-lg btn-primary" data-game-act="endTurn">
          Xong lượt → <span class="kbd">E</span>
        </button>
      </div>
    `;
  }

  private sendGameAction(action: Action): void {
    void this.deps.net.sendAction(action).then((r) => {
      if (!r.ok) store.toast(r.error, 'err');
    });
  }

  private bindEvents(snap: RoomSnapshot, me: PlayerState | null): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel);

    q('[data-act="copy-room"]')?.addEventListener('click', () => {
      const url = `${window.location.origin}/r/${snap.roomId}`;
      void copyText(url).then((ok) => {
        store.toast(ok ? 'Đã chép link, gửi bạn ngay!' : 'Không thể sao chép', ok ? 'ok' : 'warn');
      });
    });

    q('[data-act="ultra"]')?.addEventListener('click', () => this.deps.onToggleUltra());
    q('[data-act="fair"]')?.addEventListener('click', () => this.deps.onOpenFair());
    q('[data-act="help"]')?.addEventListener('click', () => this.deps.onOpenHelp());
    q('[data-act="open-gameover"]')?.addEventListener('click', () => this.deps.onOpenGameOver());
    q('[data-act="cam-reset"]')?.addEventListener('click', () => this.deps.onResetCamera());
    q('[data-act="pop-audio"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.deps.sound.unlock();
      store.togglePopover('audio');
    });
    if (store.state.openPopover === 'audio') {
      bindAudioPopoverEvents(this.root, this.deps.sound);
    }

    q('[data-act="close-inspector"]')?.addEventListener('click', () => store.setSelectedCell(null));
    q('[data-drawer-close]')?.addEventListener('click', () => store.closeDrawer());

    q('[data-act="leave"]')?.addEventListener('click', () => {
      if (snap.status === 'playing' && me && !me.bankrupt) {
        if (!window.confirm('Bạn đang chơi dở. Chắc chắn rời bàn?')) return;
      }
      store.closeDrawer();
      store.closePopover();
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

    this.root.querySelectorAll<HTMLButtonElement>('[data-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => store.setDrawerTab(btn.dataset.drawer as DrawerTab));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-drawer-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.drawerTab as DrawerTab;
        if (store.state.drawerTab === next) return;
        store.setDrawerTab(next);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-drawer-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.drawerJump as DrawerTab;
        if (store.state.drawerTab !== target) store.setDrawerTab(target);
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-trade-to]').forEach((btn) => {
      btn.addEventListener('click', () => this.deps.onOpenTrade(btn.dataset.tradeTo ?? null));
    });
    q('[data-act="open-trade"]')?.addEventListener('click', () => this.deps.onOpenTrade(null));

    this.root.querySelectorAll<HTMLButtonElement>('[data-game-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.gameAct as Action['type'];
        if (type === 'bankrupt' && !window.confirm('Chắc chắn tuyên bố phá sản?')) return;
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
      el.addEventListener('click', () => store.setSelectedCell(Number(el.dataset.selectCell)));
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-bid]').forEach((btn) => {
      btn.addEventListener('click', () => this.sendGameAction({ type: 'bid', amount: Number(btn.dataset.bid) }));
    });
    q('[data-act="bid-custom"]')?.addEventListener('click', () => {
      const val = Number(q<HTMLInputElement>('[data-bid-input="1"]')?.value ?? 0);
      if (Number.isInteger(val) && val > 0) this.sendGameAction({ type: 'bid', amount: val });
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
      btn.addEventListener('click', () => void this.deps.net.sendChat({ text: btn.dataset.quickChat }));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-emote]').forEach((btn) => {
      btn.addEventListener('click', () => void this.deps.net.sendChat({ emote: btn.dataset.quickEmote }));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-emote]').forEach((btn) => {
      btn.addEventListener('click', () => void this.deps.net.sendChat({ emote: btn.dataset.emote }));
    });
  }
}
