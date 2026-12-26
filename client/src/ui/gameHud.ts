// HUD trong trận – Thiết kế siêu thoáng cho khung 1366×768 (>82% màn hình là bàn cờ 3D)
// - Không có nút Kết thúc lượt thừa thãi (hệ thống tự động chuyển lượt sau ~800ms)
// - Thanh đồng hồ lượt đứng yên khi đang chạy animation (isAnimating || animLockUntil !== null)
// - Huy hiệu 3 điều kiện thắng: 🎨 x/3 · 🏨 x/6 · 🏖️ x/4
// - Mua đất trống kèm xây ngay 1–3 nhà, nâng tiếp lên 4 nhà & Khách Sạn
import {
  BEACH_RENT,
  BOARD,
  GROUP_COLORS,
  GROUP_NAMES,
  JAIL_FINE,
  WIN_BEACHES,
  WIN_HOTELS,
  WIN_MONOPOLIES,
  buyTotalCost,
  formatMoney,
  isOwnable,
  mortgageValue,
  unmortgageCost,
} from '../../../shared/board';
import {
  canBuild,
  canBuyLevel,
  canMortgage,
  canSell,
  canSellProperty,
  canUnmortgage,
  canUpgradeTo,
  currentPlayer,
  eligibleBlackoutCells,
  eligibleDemolishCells,
  eligibleFestivalCells,
  getPlayer,
  liquidationValue,
  ownedBy,
  ownsGroup,
  sellHouseRefund,
  sellPropertyRefund,
  winProgress,
} from '../../../shared/engine';
import { EMOTE_KEYS, QUICK_CHATS, type RoomSnapshot } from '../../../shared/protocol';
import { TOKEN_NAMES, type Action, type GameState, type PlayerState } from '../../../shared/types';
import { resolveEmoteUrl } from '../emotes';
import { animateMoneyCounter } from '../fx';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { store, type DrawerTab, type GraphicsMode } from '../state';
import { bindAudioPopoverEvents, renderAudioPopoverHtml } from './audioPopover';
import { animalAvatarSvg, chatSvg, copyText, esc, formatCountdown, kIcon } from './dom';

export interface GameHudDeps {
  net: NetClient;
  sound: SoundManager;
  onSetGraphicsMode: (mode: GraphicsMode) => void;
  onOpenTrade: (targetId: string | null) => void;
  onOpenFair: () => void;
  onOpenHelp: () => void;
  onOpenGameOver: () => void;
}

export class GameHudView {
  private lastChatDraft = '';
  private customBidValue = '';
  private lastMoneyByPlayer = new Map<string, number>();
  private emoteOpen = false;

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
    const timerPaused = store.state.isAnimating || game.animLockUntil !== null;

    this.root.innerHTML = `
      ${this.renderTopCenterBar(game, cur, timerPaused)}
      ${this.renderLeftRail(snap, me)}
      ${this.renderRightRail(isSpec)}
      ${this.renderPlayersCorners(game, me, timerPaused)}
      ${this.renderDeedInspector(game, me)}
      ${this.renderRightDrawer(snap, game, me, isSpec)}
      ${this.emoteOpen && !isSpec ? this.renderEmotePopover() : ''}
      ${this.renderTurnBanner()}
      ${this.renderCornerBanner()}
      ${this.renderFlipCard()}
      ${this.renderActionDock(snap, game, cur, me, isSpec)}
    `;

    this.animateChangedMoney(game);
    this.updateTimers(game);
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

  /** Cập nhật nhanh chỉ số tiền đang chạy mà không re-render toàn bộ HUD */
  updateMoneyOnly(game: GameState): void {
    this.animateChangedMoney(game);
  }

  private animateChangedMoney(game: GameState): void {
    for (const p of game.players) {
      const prev = this.lastMoneyByPlayer.get(p.id);
      if (prev !== undefined && prev !== p.money) {
        const el = this.root.querySelector<HTMLElement>(`[data-money-for="${CSS.escape(p.id)}"]`);
        if (el) animateMoneyCounter(el, prev, p.money, 380);
      }
      this.lastMoneyByPlayer.set(p.id, p.money);
    }
  }

  updateTimers(game: GameState): void {
    const now = Date.now();
    const paused = store.state.isAnimating || game.animLockUntil !== null;
    const turnEl = this.root.querySelector('[data-timer="turn"]');
    if (turnEl) {
      if (paused) turnEl.textContent = '⏸';
      else turnEl.textContent = game.turnDeadline ? formatCountdown(game.turnDeadline, now) : '∞';
    }

    // Thanh tiến độ thời gian lượt trên thẻ người đang tới lượt (dùng turnDurationSec để hỗ trợ đồng hồ 22s chọn mục tiêu)
    const bar = this.root.querySelector<HTMLElement>('[data-timer-bar]');
    if (bar) {
      const denomSec = game.turnDurationSec || game.options.turnSeconds;
      if (paused) {
        bar.className = 'turn-timer-fill paused';
        if (!bar.style.width) bar.style.width = '100%';
      } else if (game.turnDeadline && denomSec > 0) {
        const rem = Math.max(0, game.turnDeadline - now);
        const pct = Math.min(100, Math.max(0, (rem / (denomSec * 1000)) * 100));
        bar.style.width = `${pct.toFixed(1)}%`;
        bar.className = pct < 25 ? 'turn-timer-fill urgent' : 'turn-timer-fill';
      } else {
        bar.style.width = '100%';
        bar.className = 'turn-timer-fill';
      }
    }

    const matchEl = this.root.querySelector('[data-timer="match"]');
    if (matchEl && game.endsAt) matchEl.textContent = formatCountdown(game.endsAt, now);

    const aucEl = this.root.querySelector('[data-timer="auction"]');
    if (aucEl && game.auction) aucEl.textContent = formatCountdown(game.auction.endsAt, now);

    const tradeEl = this.root.querySelector('[data-timer="trade"]');
    if (tradeEl && game.trade) tradeEl.textContent = formatCountdown(game.trade.expiresAt, now);
  }

  private renderTopCenterBar(game: GameState, cur: PlayerState, paused: boolean): string {
    const turnClock = paused ? '⏸' : game.turnDeadline ? formatCountdown(game.turnDeadline) : '∞';
    const matchClock = game.endsAt ? formatCountdown(game.endsAt) : '';
    return `
      <div class="hud-top-center">
        <div class="float-pill">
          <span class="status-dot" style="background:${esc(cur.color)};"></span>
          <span>Lượt ${game.turnNo} · <strong style="color:${esc(cur.color)}">${esc(cur.name)}</strong></span>
        </div>
        <div class="float-pill timer-pill ${paused ? 'paused' : ''}">
          <span class="mono" data-timer="turn">${turnClock}</span>
          ${matchClock ? `<span class="badge badge-gold mono" data-timer="match">${matchClock}</span>` : ''}
        </div>
      </div>
    `;
  }

  private renderLeftRail(snap: RoomSnapshot, me: PlayerState | null): string {
    const s = store.state;
    const copied = s.copiedLinkAt > 0;
    const settingsPop =
      s.openPopover === 'settings'
        ? `<div class="popover left-rail-pop" data-popover-box="settings">
            <div class="popover-head">
              <strong>Cài đặt & Đồ họa</strong>
              <button class="btn-icon-sm" data-pop-close>${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
            </div>
            <div class="col" style="gap:6px;">
              <span class="muted" style="font-size:11.5px;font-weight:800;">Chế độ Đồ họa</span>
              <div class="graphics-seg">
                <button type="button" class="${s.graphicsMode === 'auto' ? 'active' : ''}" data-gfx-mode="auto">Tự động</button>
                <button type="button" class="${s.graphicsMode === 'high' ? 'active' : ''}" data-gfx-mode="high">Đẹp</button>
                <button type="button" class="${s.graphicsMode === 'ultra' ? 'active' : ''}" data-gfx-mode="ultra">Siêu nhẹ</button>
              </div>
              ${s.autoDegraded && s.graphicsMode === 'auto' ? '<span class="muted" style="font-size:11px;">⚡ Đã tự tối ưu cho mượt hơn</span>' : ''}
            </div>
            <div class="popover-divider"></div>
            <button type="button" class="btn btn-sm ${copied ? 'btn-copied' : 'btn-soft'}" data-act="copy-room">
              ${copied ? '✓ Đã chép link!' : `${kIcon('share2', { dark: true, cls: 'k-ico-sm' })} Copy link (${esc(snap.roomId)})`}
            </button>
            <div class="row" style="gap:6px;">
              <button type="button" class="btn btn-sm btn-soft grow" data-act="fair">${kIcon('shield', { dark: true, cls: 'k-ico-sm' })} Fair [F]</button>
              <button type="button" class="btn btn-sm btn-soft grow" data-act="help">${kIcon('question', { dark: true, cls: 'k-ico-sm' })} Luật chơi</button>
            </div>
            ${
              snap.status === 'finished'
                ? `<button type="button" class="btn btn-sm btn-primary" data-act="open-gameover">${kIcon('trophy', { dark: true, cls: 'k-ico-sm' })} Bảng Vinh Danh</button>`
                : me && !me.bankrupt
                  ? `<button type="button" class="btn btn-sm btn-danger" data-act="resign">${kIcon('flag_square', { dark: true, cls: 'k-ico-sm' })} Xin thua</button>`
                  : ''
            }
          </div>`
        : '';

    return `
      <div class="hud-rail-left">
        <button class="btn-icon rail-btn ${s.sfxEnabled ? '' : 'muted-off'}" data-act="toggle-sfx" title="Bật/tắt nhanh SFX [M]">
          ${kIcon(s.sfxEnabled ? 'audioOn' : 'audioOff', { dark: true })}
        </button>
        <button class="btn-icon rail-btn ${s.openPopover === 'audio' ? 'active' : ''}" data-act="pop-audio" title="Nhạc nền BGM Shuffle & Âm lượng">
          ${kIcon(s.bgmEnabled ? 'musicOn' : 'musicOff', { dark: true })}
        </button>
        <button class="btn-icon rail-btn ${s.openPopover === 'settings' ? 'active' : ''}" data-act="pop-settings" title="Cài đặt / Đồ họa / Luật">
          ${kIcon('gear', { dark: true })}
        </button>
        <button class="btn-icon rail-btn" data-act="leave" title="Rời phòng">
          ${kIcon('exit', { dark: true })}
        </button>
      </div>
      ${s.openPopover === 'audio' ? `<div class="left-rail-audio-wrap">${renderAudioPopoverHtml()}</div>` : ''}
      ${settingsPop}
    `;
  }

  private renderRightRail(isSpec: boolean): string {
    const s = store.state;
    const chatActive = s.drawerTab === 'chat' || s.drawerTab === 'log';
    return `
      <div class="hud-rail-right">
        ${
          !isSpec
            ? `<button class="btn-icon rail-btn ${this.emoteOpen ? 'active' : ''}" data-act="toggle-emote" title="Thả biểu cảm nhanh">
                <img class="emote-ico-sm" src="${esc(resolveEmoteUrl('emote_laugh'))}" alt="" />
              </button>`
            : ''
        }
        <button class="btn-icon rail-btn ${s.drawerTab === 'props' ? 'active' : ''}" data-drawer="props" title="Sổ hồng tài sản">
          ${kIcon('structure_house', { dark: true })}
        </button>
        <button class="btn-icon rail-btn ${chatActive ? 'active' : ''}" data-drawer="chat" title="Chat & Nhật ký">
          ${chatSvg()}
          ${s.unreadChat > 0 ? `<span class="notif-dot">${s.unreadChat}</span>` : ''}
        </button>
      </div>
    `;
  }

  private renderPlayersCorners(game: GameState, me: PlayerState | null, timerPaused: boolean): string {
    const bubbles = store.state.speechBubbles;
    const cornerClasses = ['corner-tl', 'corner-tr', 'corner-bl', 'corner-br'];
    return game.players
      .map((p, idx) => {
        const isTurn = idx === game.current && game.phase !== 'gameOver';
        const prog = winProgress(game, p.id);
        const bubble = bubbles.find((bb) => bb.playerId === p.id);
        const cornerCls = cornerClasses[idx] ?? 'corner-tl';
        const canTradeWith =
          me &&
          !me.bankrupt &&
          p.id !== me.id &&
          !p.bankrupt &&
          !game.trade &&
          game.phase !== 'auction' &&
          game.phase !== 'gameOver';

        return `
          <div class="player-island player-corner ${cornerCls} ${isTurn ? 'active-turn' : ''} ${p.bankrupt ? 'bankrupt' : ''}" data-player-card="${esc(p.id)}" style="--pcolor:${esc(p.color)};">
            <div class="pi-avatar" style="border-color:${esc(p.color)};">${animalAvatarSvg(p.token, 28)}</div>
            <div class="grow" style="min-width:0;">
              <div class="row-between" style="gap:4px;">
                <span class="row" style="gap:5px;min-width:0;">
                  <span class="status-dot" style="background:${esc(p.color)};width:10px;height:10px;"></span>
                  <strong class="ellipsis" style="font-size:13.5px;font-weight:900;">${esc(p.name)}</strong>
                </span>
                ${canTradeWith ? `<button class="btn btn-xs btn-soft" style="padding:2px 6px;" data-trade-to="${esc(p.id)}" title="Đổi đất">🤝</button>` : ''}
              </div>
              <div class="pi-money ${p.money < 150 ? 'low' : ''}" data-money-for="${esc(p.id)}">${formatMoney(p.money)}</div>
              <div class="pi-progress" title="Tiến độ 3 điều kiện thắng">
                <span>🎨 ${prog.monopolies}/${WIN_MONOPOLIES}</span>
                <span>🏨 ${prog.hotels}/${WIN_HOTELS}</span>
                <span>🏖️ ${prog.beaches}/${WIN_BEACHES}</span>
              </div>
              ${
                p.inJail || p.jailCards.length || p.rentFreeCards > 0 || !p.connected || p.bankrupt
                  ? `<div class="row wrap" style="gap:3px;margin-top:3px;">
                      ${p.inJail ? `<span class="badge badge-err">Tù ${p.jailTurns}/3</span>` : ''}
                      ${p.jailCards.length ? `<span class="badge badge-gold">🗝 ${p.jailCards.length}</span>` : ''}
                      ${p.rentFreeCards > 0 ? `<span class="badge badge-ok">🛡 ${p.rentFreeCards}</span>` : ''}
                      ${!p.connected ? `<span class="badge badge-err">Offline</span>` : ''}
                      ${p.bankrupt ? `<span class="badge badge-err">Phá sản</span>` : ''}
                    </div>`
                  : ''
              }
            </div>
            ${
              isTurn
                ? `<div class="turn-timer-track"><div class="turn-timer-fill ${timerPaused ? 'paused' : ''}" data-timer-bar style="width:100%;"></div></div>`
                : ''
            }
            ${
              bubble
                ? `<div class="speech-bubble-hud ${idx === 1 || idx === 3 ? 'flip-left' : ''}">
                    ${bubble.emote ? `<img class="emote-ico" src="${esc(resolveEmoteUrl(bubble.emote))}" alt="" />` : ''}
                    ${bubble.text ? `<span>${esc(bubble.text)}</span>` : ''}
                  </div>`
                : ''
            }
          </div>
        `;
      })
      .join('');
  }

  private renderEmotePopover(): string {
    return `
      <div class="emote-popover">
        <div class="row-between">
          <strong style="font-family:var(--font-head);font-size:14px;">Thả biểu cảm</strong>
          <button class="btn-icon-sm" data-act="toggle-emote">✕</button>
        </div>
        <div class="emote-grid">
          ${EMOTE_KEYS.map(
            (ek) => `<button type="button" class="emote-btn" data-quick-emote="${ek}">
              <img class="emote-ico-sm" src="${esc(resolveEmoteUrl(ek))}" alt="" />
            </button>`,
          ).join('')}
        </div>
        <div class="quick-chips">
          ${QUICK_CHATS.slice(0, 4)
            .map((q) => `<button type="button" class="quick-chip" data-quick-chat="${esc(q)}">${esc(q)}</button>`)
            .join('')}
        </div>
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
      : cell.type === 'beach'
        ? '#0284c7'
        : '#78624d';

    let rentTable = '';
    if (cell.type === 'property' && cell.rent && cell.group) {
      const hasMono = owner ? ownsGroup(game, owner.id, cell.group) : false;
      const mult = prop?.festival ? 2 : 1;
      const rows: [string, number, boolean][] = [
        ['Đất trống', cell.rent[0] * mult, prop?.houses === 0 && !hasMono],
        ['Đủ cụm màu (×2)', cell.rent[0] * 2 * mult, prop?.houses === 0 && hasMono],
        ['1 nhà', cell.rent[1] * mult, prop?.houses === 1],
        ['2 nhà', cell.rent[2] * mult, prop?.houses === 2],
        ['3 nhà', cell.rent[3] * mult, prop?.houses === 3],
        ['4 nhà', cell.rent[4] * mult, prop?.houses === 4],
        ['🏨 Khách sạn', cell.rent[5] * mult, prop?.houses === 5],
      ];
      rentTable = `
        <table class="rent-table">
          ${rows
            .map(([label, amt, active]) => `<tr class="${active ? 'active-rent' : ''}"><td>${label}</td><td>${formatMoney(amt)}</td></tr>`)
            .join('')}
        </table>
      `;
    } else if (cell.type === 'beach') {
      const mult = prop?.festival ? 2 : 1;
      rentTable = `
        <table class="rent-table">
          ${BEACH_RENT.map((amt, i) => `<tr><td>${i + 1} bãi biển</td><td>${formatMoney(amt * mult)}</td></tr>`).join('')}
        </table>
      `;
    } else {
      rentTable = `<div class="muted" style="font-size:12px;">${esc(cell.sub ?? 'Ô sự kiện đặc biệt.')}</div>`;
    }

    let actionBtns = '';
    if (me && !me.bankrupt && prop && prop.owner === me.id && !store.state.isAnimating) {
      const bErr = cell.type === 'property' ? canBuild(game, me.id, cellIdx) : 'N/A';
      const sErr = cell.type === 'property' ? canSell(game, me.id, cellIdx) : 'N/A';
      const spErr = canSellProperty(game, me.id, cellIdx);
      const mErr = canMortgage(game, me.id, cellIdx);
      const uErr = canUnmortgage(game, me.id, cellIdx);
      const inMyFreeTurn = currentPlayer(game).id === me.id && game.phase === 'preRoll' && game.debts.length === 0;
      const inMyDebt = game.debts[0]?.debtor === me.id;
      const opponents = game.players.filter((o) => o.id !== me.id && !o.bankrupt);
      const canSellOutright = !spErr && (inMyFreeTurn || inMyDebt);
      const canGiftNow = inMyFreeTurn && opponents.length > 0;
      const refundOut = sellPropertyRefund(game, cellIdx, 0.65);

      actionBtns = `
        <div class="inspector-actions">
          ${
            cell.type === 'property'
              ? `<button class="btn btn-xs btn-emerald" data-prop-act="build" data-cell="${cellIdx}" ${bErr ? `disabled title="${esc(bErr)}"` : ''}>
                  + Xây (${formatMoney(cell.houseCost ?? 0)})
                </button>
                <button class="btn btn-xs btn-soft" data-prop-act="sell" data-cell="${cellIdx}" ${sErr ? `disabled title="${esc(sErr)}"` : ''}>
                  - Hạ (+${formatMoney(sellHouseRefund(cellIdx))})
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
          <button class="btn btn-xs btn-danger" data-prop-act="sellProperty" data-cell="${cellIdx}" ${canSellOutright ? '' : 'disabled title="Chỉ bán đứt trong lượt mình hoặc khi đang nợ"'}>
            🏷 Bán đứt (+${formatMoney(refundOut)})
          </button>
          <button class="btn btn-xs btn-sky" data-prop-act="giftProperty" data-cell="${cellIdx}" ${canGiftNow ? '' : 'disabled title="Chỉ tặng nhà trong lượt mình"'}>
            🎁 Tặng nhà
          </button>
        </div>
      `;
    }

    const stamp = prop?.mortgaged
      ? `<div class="ink-stamp mortgage">THẾ CHẤP</div>`
      : prop?.owner
        ? `<div class="ink-stamp">ĐÃ SỞ HỮU</div>`
        : '';
    const festStamp = prop?.festival && !prop.mortgaged ? `<div class="ink-stamp festival">LỄ HỘI ×2</div>` : '';
    const blackoutStamp =
      prop && prop.blackoutTurns > 0 ? `<div class="ink-stamp blackout">⚡ CÚP ĐIỆN ${prop.blackoutTurns}V</div>` : '';

    return `
      <div class="deed-card">
        <div class="deed-inner">
          <div class="deed-head" style="background:${bandColor};">
            <strong class="ellipsis" style="font-family:var(--font-head);font-size:15px;">${esc(cell.name)}</strong>
            <button class="btn-icon-sm" style="color:#fff;" data-act="close-inspector" title="Đóng">✕</button>
          </div>
          ${stamp}${festStamp}${blackoutStamp}
          <div class="deed-body">
            <div class="row-between muted" style="font-size:11px;font-weight:700;">
              <span>${cell.group ? GROUP_NAMES[cell.group] : esc(cell.sub ?? '')}</span>
              ${cell.price ? `<strong class="num" style="color:#0f766e;font-size:13.5px;">${formatMoney(cell.price)}</strong>` : ''}
            </div>
            ${
              isOwnable(cellIdx)
                ? `<div class="row-between" style="font-size:11.5px;">
                    <span>Chủ sở hữu:</span>
                    ${owner ? `<strong style="color:${esc(owner.color)}">${esc(owner.name)}</strong>` : '<span class="muted">Đất trống</span>'}
                  </div>`
                : ''
            }
            ${rentTable}
            ${cell.houseCost ? `<div class="muted" style="font-size:10.5px;">Chi phí mỗi nhà: <b>${formatMoney(cell.houseCost)}</b></div>` : ''}
            ${actionBtns}
          </div>
        </div>
      </div>
    `;
  }

  private renderRightDrawer(snap: RoomSnapshot, game: GameState, me: PlayerState | null, isSpec: boolean): string {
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
          ? '<div class="muted" style="font-size:12px;text-align:center;margin-top:20px;">Chưa có tin nhắn nào...</div>'
          : snap.chat
              .map(
                (m) => `<div class="chat-msg">
                  <span class="chat-name" style="color:${esc(m.color)}">${esc(m.fromName)}:</span>
                  ${m.emote ? `<img class="chat-emote" src="${esc(resolveEmoteUrl(m.emote))}" alt="" />` : esc(m.text)}
                </div>`,
              )
              .join('');

      footHtml = !isSpec
        ? `<div class="drawer-foot">
            <div class="quick-chips">
              ${QUICK_CHATS.slice(0, 3)
                .map((q) => `<button type="button" class="quick-chip" data-quick-chat="${esc(q)}">${esc(q)}</button>`)
                .join('')}
            </div>
            <div class="row" style="gap:6px;">
              <input class="grow" type="text" maxlength="120" data-chat-input="1" placeholder="Nhắn tin... (Enter)" value="${esc(this.lastChatDraft)}" />
              <button class="btn btn-sm btn-primary" data-act="send-chat">Gửi</button>
            </div>
          </div>`
        : `<div class="drawer-foot muted" style="font-size:11px;text-align:center;">Khán giả chỉ xem chat</div>`;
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
            ? '<div class="muted" style="font-size:12px;text-align:center;margin-top:16px;">Bạn chưa sở hữu ô đất nào.</div>'
            : myProps
                .map((idx) => {
                  const c = BOARD[idx];
                  const p = game.props[idx]!;
                  const bErr = c.type === 'property' ? canBuild(game, me!.id, idx) : 'N/A';
                  const sErr = c.type === 'property' ? canSell(game, me!.id, idx) : 'N/A';
                  const mErr = canMortgage(game, me!.id, idx);
                  const uErr = canUnmortgage(game, me!.id, idx);
                  const inMyFreeTurn =
                    currentPlayer(game).id === me!.id && game.phase === 'preRoll' && game.debts.length === 0;
                  const inMyDebt = game.debts[0]?.debtor === me!.id;
                  const canSellOut = inMyFreeTurn || inMyDebt;
                  const opponents = game.players.filter((o) => o.id !== me!.id && !o.bankrupt);
                  const canGiftNow = inMyFreeTurn && opponents.length > 0;
                  const refundOut = sellPropertyRefund(game, idx, 0.65);
                  const gcol = c.group ? GROUP_COLORS[c.group] : '#0284c7';
                  return `
                    <div class="prop-row ${store.state.selectedCell === idx ? 'selected' : ''} ${p.mortgaged ? 'mortgaged' : ''} ${p.blackoutTurns > 0 ? 'blackout' : ''}" style="--gcolor:${gcol};" data-select-cell="${idx}">
                      <div class="row-between">
                        <strong style="font-size:12.5px;">${esc(c.name)} ${p.festival ? '🎉' : ''} ${p.blackoutTurns > 0 ? `<span class="badge badge-blackout">⚡${p.blackoutTurns}</span>` : ''}</strong>
                        <span class="num" style="font-size:11.5px;font-weight:800;">
                          ${p.mortgaged ? '<span class="text-danger">Thế chấp</span>' : p.houses === 5 ? '🏨 KS' : p.houses > 0 ? `${p.houses} nhà` : formatMoney(c.price ?? 0)}
                        </span>
                      </div>
                      <div class="row wrap" style="gap:4px;">
                        ${
                          c.type === 'property'
                            ? `<button class="btn btn-xs btn-emerald" data-prop-act="build" data-cell="${idx}" ${bErr ? `disabled title="${esc(bErr)}"` : ''}>+Nhà</button>
                               <button class="btn btn-xs btn-soft" data-prop-act="sell" data-cell="${idx}" ${sErr ? `disabled title="${esc(sErr)}"` : ''}>-Hạ 60%</button>`
                            : ''
                        }
                        ${
                          p.mortgaged
                            ? `<button class="btn btn-xs btn-primary" data-prop-act="unmortgage" data-cell="${idx}" ${uErr ? `disabled title="${esc(uErr)}"` : ''}>Chuộc</button>`
                            : `<button class="btn btn-xs btn-warn" data-prop-act="mortgage" data-cell="${idx}" ${mErr ? `disabled title="${esc(mErr)}"` : ''}>TC +${formatMoney(mortgageValue(idx))}</button>`
                        }
                        <button class="btn btn-xs btn-danger" data-prop-act="sellProperty" data-cell="${idx}" ${canSellOut ? '' : 'disabled'}>Bán +${formatMoney(refundOut)}</button>
                        <button class="btn btn-xs btn-sky" data-prop-act="giftProperty" data-cell="${idx}" ${canGiftNow ? '' : 'disabled'}>🎁</button>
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
    if (!tb || store.state.cardBanner || store.state.cornerBanner) return '';
    return `
      <div class="turn-banner" style="--bcolor:${esc(tb.color)};">
        <span class="status-dot" style="background:${esc(tb.color)};width:12px;height:12px;"></span>
        <span>${tb.extraRoll ? `Đổ đôi! <span style="color:${esc(tb.color)}">${esc(tb.name)}</span> tung thêm lượt` : `Lượt của <span style="color:${esc(tb.color)}">${esc(tb.name)}</span>`}</span>
      </div>
    `;
  }

  private renderCornerBanner(): string {
    const cb = store.state.cornerBanner;
    if (!cb || store.state.cardBanner) return '';
    return `
      <div class="corner-banner ${cb.kind}">
        <div class="cb-title">${esc(cb.title)}</div>
        <div class="cb-sub">${esc(cb.subtitle)}</div>
      </div>
    `;
  }

  private renderFlipCard(): string {
    const b = store.state.cardBanner;
    if (!b) return '';
    const isChest = b.deck === 'chest';
    const remMs = Math.max(200, Math.round(b.durationMs - (performance.now() - b.startedAt)));
    return `
      <div class="flip-card-stage">
        <div class="flip-card-inner ${b.flipped ? 'flipped' : ''}">
          <div class="flip-card-face flip-card-front ${isChest ? 'chest' : ''}">
            <img class="ico-lg" src="/assets/emoji/${isChest ? 'wrapped_gift' : 'red_question_mark'}.png" alt="" />
            <span>${isChest ? 'THẺ KHÍ VẬN' : 'THẺ CƠ HỘI'}</span>
          </div>
          <div class="flip-card-face flip-card-back ${isChest ? 'chest' : ''}">
            <div class="row" style="gap:12px;align-items:center;width:100%;">
              <img class="ico-lg" src="/assets/emoji/${isChest ? 'wrapped_gift' : 'red_question_mark'}.png" alt="" />
              <div class="col grow" style="gap:3px;min-width:0;">
                <strong style="font-family:var(--font-head);font-size:13.5px;color:${isChest ? '#0284c7' : '#b45309'};">
                  ${isChest ? 'KHÍ VẬN' : 'CƠ HỘI'} · ${esc(b.playerName)}
                </strong>
                <span style="font-size:14px;font-weight:700;line-height:1.35;">${esc(b.text)}</span>
              </div>
            </div>
            <div class="card-progress-track">
              <div class="card-progress-fill ${isChest ? 'chest' : ''}" style="animation-duration:${remMs}ms;"></div>
            </div>
            <div class="row-between" style="width:100%;margin-top:2px;">
              <span class="muted" style="font-size:10.5px;font-weight:700;">Tự động tiếp tục sau khi đọc</span>
              <button type="button" class="btn btn-xs btn-primary" data-act="dismiss-card">Tiếp tục ngay →</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private renderDicePill(dice: [number, number] | null): string {
    if (!dice) return '';
    const isDouble = dice[0] === dice[1];
    return `
      <div class="dice-pill ${isDouble ? 'double' : ''}">
        <span class="die-face ${dice[0] === 1 ? 'one' : ''}">${dice[0]}</span>
        <span class="die-face ${dice[1] === 1 ? 'one' : ''}">${dice[1]}</span>
        <span class="muted">= ${dice[0] + dice[1]}</span>
        ${isDouble ? '<span class="badge badge-gold">Đôi!</span>' : ''}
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
          <span style="font-weight:800;color:var(--ink-soft);">${esc(store.state.animLabel || 'Đang diễn ra...')}</span>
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
                 <input type="number" data-bid-input="1" min="${minNext}" max="${me.money}" value="${esc(this.customBidValue || String(minNext + 10))}" style="width:70px;padding:4px 6px;" />
                 <button class="btn btn-xs btn-emerald" data-act="bid-custom">Trả giá</button>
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
          <span style="font-size:12px;">
            🤝 <strong>${esc(fromPl?.name)}</strong> → <strong>${esc(toPl?.name)}</strong>:
            <span class="text-emerald">[${esc(bundleTxt(tr.offer))}]</span> ⇄ <span class="text-gold">[${esc(bundleTxt(tr.request))}]</span>
          </span>
          <span class="badge badge-warn mono" data-timer="trade">${formatCountdown(tr.expiresAt)}</span>
          ${
            isIncoming
              ? `<button class="btn btn-sm btn-emerald" data-game-act="acceptTrade">Đồng ý</button>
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
          ${game.extraRoll ? '<span class="badge badge-gold">Đổ Đôi!</span>' : ''}
          ${
            me.inJail
              ? `<span class="badge badge-err">Nhà Tù (${me.jailTurns + 1}/3)</span>
                 <button class="btn btn-sm btn-warn" data-game-act="payJail" ${me.money < JAIL_FINE ? 'disabled' : ''}>Bảo lãnh ${formatMoney(JAIL_FINE)}</button>
                 ${me.jailCards.length > 0 ? `<button class="btn btn-sm btn-emerald" data-game-act="useJailCard">Dùng thẻ ra tù</button>` : ''}`
              : ''
          }
          <button class="btn btn-lg btn-primary" data-game-act="roll">
            ${kIcon('dice_3D_detailed', { dark: true })}
            Tung Xúc Xắc <span class="kbd">Space</span>
          </button>
        </div>
      `;
    }

    if (game.phase === 'awaitBuy' && game.pendingCell !== null) {
      const cell = BOARD[game.pendingCell];
      const swatch = cell.group ? GROUP_COLORS[cell.group] : '#0284c7';

      if (cell.type === 'beach') {
        const price = cell.price ?? 200;
        const canAfford = me.money >= price;
        return `
          <div class="action-dock buy-panel" style="min-width:340px;">
            <div class="buy-head">
              <div class="row" style="gap:9px;">
                <span class="buy-swatch" style="background:${swatch};"></span>
                <div class="col" style="gap:0;">
                  <strong style="font-family:var(--font-head);font-size:17px;">🏖️ ${esc(cell.name)}</strong>
                  <span class="muted" style="font-size:11px;">Thuê 1→4 bãi: ${BEACH_RENT.map(formatMoney).join(' / ')}</span>
                </div>
              </div>
              <button class="btn btn-xs btn-soft" data-game-act="decline">Bỏ qua <span class="kbd">D</span></button>
            </div>
            <button class="btn btn-lg btn-sky" data-buy-level="0" ${canAfford ? '' : 'disabled'}>
              Mua Bãi Biển · ${formatMoney(price)} <span class="kbd">B</span>
            </button>
          </div>
        `;
      }

      const tiers: Array<0 | 1 | 2 | 3> = [0, 1, 2, 3];
      return `
        <div class="action-dock buy-panel">
          <div class="buy-head">
            <div class="row" style="gap:9px;">
              <span class="buy-swatch" style="background:${swatch};"></span>
              <div class="col" style="gap:0;">
                <strong style="font-family:var(--font-head);font-size:17px;line-height:1.1;">${esc(cell.name)} · ${GROUP_NAMES[cell.group!]}</strong>
                <span class="muted" style="font-size:11px;">Đất trống ${formatMoney(cell.price ?? 0)} · Mỗi nhà ${formatMoney(cell.houseCost ?? 0)}</span>
              </div>
            </div>
            <button class="btn btn-xs btn-soft" data-game-act="decline">${game.options.auction ? 'Đấu giá' : 'Bỏ qua'} <span class="kbd">D</span></button>
          </div>
          <div class="tier-grid">
            ${tiers
              .map((lv) => {
                const err = canBuyLevel(game, me.id, cell.index, lv);
                const total = buyTotalCost(cell.index, lv);
                const rent = cell.rent![lv];
                return `<button type="button" class="tier-btn" data-buy-level="${lv}" ${err ? `disabled title="${esc(err)}"` : ''}>
                  <span class="tier-title">${lv === 0 ? 'Đất trống' : `${lv} nhà`}</span>
                  <span class="tier-price num">${formatMoney(total)}</span>
                  <span class="tier-rent num">Thuê ${formatMoney(rent)}</span>
                </button>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (game.phase === 'awaitUpgrade' && game.pendingCell !== null) {
      const cell = BOARD[game.pendingCell];
      const prop = game.props[cell.index]!;
      const swatch = cell.group ? GROUP_COLORS[cell.group] : '#0284c7';
      const levels = ([1, 2, 3, 4, 5] as const).filter((lv) => lv > prop.houses);
      const gridCls = levels.length <= 2 ? 'cols-2' : levels.length === 3 ? 'cols-3' : '';
      return `
        <div class="action-dock buy-panel">
          <div class="buy-head">
            <div class="row" style="gap:9px;">
              <span class="buy-swatch" style="background:${swatch};"></span>
              <div class="col" style="gap:0;">
                <strong style="font-family:var(--font-head);font-size:17px;line-height:1.1;">Nâng cấp ${esc(cell.name)}</strong>
                <span class="muted" style="font-size:11px;">Hiện tại: ${prop.houses === 0 ? 'Đất trống' : `${prop.houses} nhà`} · Mỗi cấp ${formatMoney(cell.houseCost ?? 0)}</span>
              </div>
            </div>
            <button class="btn btn-xs btn-soft" data-game-act="decline">Để sau <span class="kbd">D</span></button>
          </div>
          <div class="tier-grid ${gridCls}" style="${levels.length === 5 ? 'grid-template-columns:repeat(5,1fr);' : ''}">
            ${levels
              .map((lv) => {
                const err = canUpgradeTo(game, me.id, cell.index, lv);
                const cost = (lv - prop.houses) * (cell.houseCost ?? 0);
                const rent = cell.rent![lv];
                return `<button type="button" class="tier-btn ${lv === 5 ? 'hotel-btn' : ''}" data-upgrade-level="${lv}" ${err ? `disabled title="${esc(err)}"` : ''}>
                  <span class="tier-title">${lv === 5 ? '🏨 Khách Sạn' : `${lv} nhà`}</span>
                  <span class="tier-price num">+${formatMoney(cost)}</span>
                  <span class="tier-rent num">Thuê ${formatMoney(rent)}</span>
                </button>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (game.phase === 'awaitFestival') {
      const choices = eligibleFestivalCells(game, me.id);
      return `
        <div class="action-dock target-banner">
          <strong style="font-family:var(--font-head);font-size:15px;">🎉 Chọn 1 ô đất trên bàn cờ 3D để mở Lễ Hội (×2 thuê)</strong>
          <div class="row wrap" style="gap:4px;">
            ${choices
              .slice(0, 4)
              .map((i) => `<button type="button" class="btn btn-xs btn-primary" data-pick-festival="${i}">${esc(BOARD[i].name)}</button>`)
              .join('')}
          </div>
        </div>
      `;
    }

    if (game.phase === 'awaitAirport') {
      return `
        <div class="action-dock target-banner airport">
          <strong style="font-family:var(--font-head);font-size:15px;">✈️ Sân Bay: Click thẳng vào bất kỳ ô nào trên bàn cờ 3D để bay tới!</strong>
        </div>
      `;
    }

    if (game.phase === 'awaitDemolish') {
      const choices = eligibleDemolishCells(game, me.id);
      return `
        <div class="action-dock target-banner demolish">
          <strong style="font-family:var(--font-head);font-size:14.5px;">💥 Phá nhà: Chọn 1 nhà đối thủ để hạ 1 cấp!</strong>
          <div class="row wrap" style="gap:4px;">
            ${choices
              .slice(0, 4)
              .map((i) => `<button type="button" class="btn btn-xs btn-danger" data-pick-target="chooseDemolish:${i}">${esc(BOARD[i].name)}</button>`)
              .join('')}
          </div>
        </div>
      `;
    }

    if (game.phase === 'awaitBlackout') {
      const choices = eligibleBlackoutCells(game, me.id);
      return `
        <div class="action-dock target-banner blackout">
          <strong style="font-family:var(--font-head);font-size:14.5px;">⚡ Cúp điện 3 vòng: Chọn 1 ô đất đối thủ!</strong>
          <div class="row wrap" style="gap:4px;">
            ${choices
              .slice(0, 4)
              .map((i) => `<button type="button" class="btn btn-xs btn-primary" data-pick-target="chooseBlackout:${i}">${esc(BOARD[i].name)}</button>`)
              .join('')}
          </div>
        </div>
      `;
    }

    if (game.phase === 'awaitForcedGift') {
      const choices = ownedBy(game, me.id);
      return `
        <div class="action-dock target-banner forcedGift">
          <strong style="font-family:var(--font-head);font-size:14.5px;">😱 Buộc tặng nhà: Chọn 1 mảnh đất chuyển cho đối thủ!</strong>
          <div class="row wrap" style="gap:4px;">
            ${choices
              .slice(0, 4)
              .map((i) => `<button type="button" class="btn btn-xs btn-warn" data-pick-target="chooseForcedGift:${i}">${esc(BOARD[i].name)}</button>`)
              .join('')}
          </div>
        </div>
      `;
    }

    if (game.phase === 'awaitForcedSell') {
      const choices = ownedBy(game, me.id);
      return `
        <div class="action-dock target-banner forcedSell">
          <strong style="font-family:var(--font-head);font-size:14.5px;">🔨 Giải tỏa: Chọn 1 mảnh đất buộc bán về Ngân hàng (60%)!</strong>
          <div class="row wrap" style="gap:4px;">
            ${choices
              .slice(0, 4)
              .map((i) => `<button type="button" class="btn btn-xs btn-danger" data-pick-target="chooseForcedSell:${i}">${esc(BOARD[i].name)}</button>`)
              .join('')}
          </div>
        </div>
      `;
    }

    return `<div class="action-dock waiting">${this.renderDicePill(game.dice)}<span class="muted">Đang xử lý...</span></div>`;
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
        if (ok) store.markLinkCopied();
        store.toast(ok ? 'Đã chép link mời chơi!' : 'Không thể sao chép', ok ? 'ok' : 'warn');
      });
    });

    q('[data-act="toggle-sfx"]')?.addEventListener('click', () => {
      this.deps.sound.unlock();
      const on = !store.state.sfxEnabled;
      store.setAudio({ sfxEnabled: on });
      this.deps.sound.applyPrefs({
        sfxEnabled: store.state.sfxEnabled,
        sfxVolume: store.state.sfxVolume,
        voiceEnabled: store.state.voiceEnabled,
        bgmEnabled: store.state.bgmEnabled,
        bgmVolume: store.state.bgmVolume,
      });
      if (on) this.deps.sound.play('ui_switch');
      store.toast(on ? 'Đã bật SFX' : 'Đã tắt SFX', 'info', 1400);
      this.render(snap);
    });
    q('[data-act="pop-settings"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.togglePopover('settings');
    });
    q('[data-pop-close]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.closePopover();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-gfx-mode]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deps.onSetGraphicsMode(btn.dataset.gfxMode as GraphicsMode);
      });
    });
    q('[data-act="fair"]')?.addEventListener('click', () => this.deps.onOpenFair());
    q('[data-act="help"]')?.addEventListener('click', () => this.deps.onOpenHelp());
    q('[data-act="open-gameover"]')?.addEventListener('click', () => this.deps.onOpenGameOver());
    q('[data-act="toggle-emote"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.emoteOpen = !this.emoteOpen;
      this.render(snap);
    });
    q('[data-act="pop-audio"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.deps.sound.unlock();
      store.togglePopover('audio');
    });
    if (store.state.openPopover === 'audio') bindAudioPopoverEvents(this.root, this.deps.sound);

    q('[data-act="close-inspector"]')?.addEventListener('click', () => store.setSelectedCell(null));
    q('[data-act="dismiss-card"]')?.addEventListener('click', () => store.dismissCardBanner());
    q('[data-drawer-close]')?.addEventListener('click', () => store.closeDrawer());
    q('[data-act="open-trade"]')?.addEventListener('click', () => this.deps.onOpenTrade(null));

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
    this.root.querySelector('[data-drawer-jump="props"]')?.addEventListener('click', () => {
      store.state.drawerTab = 'props';
      store.emit('hud');
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-trade-to]').forEach((btn) => {
      btn.addEventListener('click', () => this.deps.onOpenTrade(btn.dataset.tradeTo ?? null));
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-select-cell]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        store.setSelectedCell(Number(el.dataset.selectCell));
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-game-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (store.state.actionBusy) return;
        this.deps.sound.unlock();
        btn.disabled = true;
        const type = btn.dataset.gameAct as Action['type'];
        this.sendGameAction({ type } as Action);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-buy-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = Number(btn.dataset.buyLevel) as 0 | 1 | 2 | 3;
        this.sendGameAction({ type: 'buy', level });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-upgrade-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const level = Number(btn.dataset.upgradeLevel) as 1 | 2 | 3 | 4 | 5;
        this.sendGameAction({ type: 'upgrade', level });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-festival]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sendGameAction({ type: 'chooseFestival', cell: Number(btn.dataset.pickFestival) });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [type, rawCell] = (btn.dataset.pickTarget ?? '').split(':');
        const cell = Number(rawCell);
        if (
          type === 'chooseDemolish' ||
          type === 'chooseBlackout' ||
          type === 'chooseForcedGift' ||
          type === 'chooseForcedSell'
        ) {
          this.sendGameAction({ type, cell });
        }
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-prop-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cell = Number(btn.dataset.cell);
        const type = btn.dataset.propAct as
          | 'build'
          | 'sell'
          | 'mortgage'
          | 'unmortgage'
          | 'sellProperty'
          | 'giftProperty';
        if (type === 'sellProperty') {
          const g = snap.game;
          const refund = g ? sellPropertyRefund(g, cell, 0.65) : 0;
          if (!window.confirm(`Bán đứt ${BOARD[cell].name} về Ngân hàng để nhận ${formatMoney(refund)}?`)) return;
          this.sendGameAction({ type: 'sellProperty', cell });
          return;
        }
        if (type === 'giftProperty') {
          const g = snap.game;
          if (!g || !me) return;
          const opponents = g.players.filter((o) => o.id !== me.id && !o.bankrupt);
          if (opponents.length === 0) return;
          const target = opponents[0];
          if (!window.confirm(`Tặng miễn phí ${BOARD[cell].name} (giữ nguyên cấp nhà) cho ${target.name}?`)) return;
          this.sendGameAction({ type: 'giftProperty', cell, to: target.id });
          return;
        }
        this.sendGameAction({ type, cell });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-bid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sendGameAction({ type: 'bid', amount: Number(btn.dataset.bid) });
      });
    });
    q('[data-act="bid-custom"]')?.addEventListener('click', () => {
      const inp = q<HTMLInputElement>('[data-bid-input="1"]');
      const amt = Math.floor(Number(inp?.value || 0));
      if (amt > 0) this.sendGameAction({ type: 'bid', amount: amt });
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
    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-emote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.emoteOpen = false;
        void this.deps.net.sendChat({ emote: btn.dataset.quickEmote });
        this.render(snap);
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-chat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.emoteOpen = false;
        void this.deps.net.sendChat({ text: btn.dataset.quickChat });
        this.render(snap);
      });
    });
  }
}
