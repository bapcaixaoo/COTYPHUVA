import { EMOTE_KEYS, QUICK_CHATS, type RoomSnapshot } from '../../../shared/protocol';
import {
  PLAYER_COLOR_CATALOG,
  TOKEN_NAMES,
  getPetById,
  type GameOptions,
} from '../../../shared/types';
import { resolveEmoteUrl } from '../emotes';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { extractRoomIdInput, store, type GraphicsMode } from '../state';
import { bindAudioPopoverEvents, renderAudioPopoverHtml } from './audioPopover';
import { TOKEN_META, animalAvatarSvg, boltSvg, chatSvg, copyText, esc, kIcon } from './dom';

export interface HomeLobbyDeps {
  net: NetClient;
  sound: SoundManager;
  onSetGraphicsMode: (mode: GraphicsMode) => void;
  onOpenHelp: () => void;
  onOpenWardrobe: () => void;
}

function summarizeOptions(opts: GameOptions): string {
  const parts: string[] = [`${opts.startMoney.toLocaleString('vi-VN')}K`];
  parts.push(opts.turnSeconds > 0 ? `${opts.turnSeconds}s` : '∞');
  if (opts.timeLimitMin > 0) parts.push(`${opts.timeLimitMin}p`);
  if (opts.auction) parts.push('Đấu giá');
  return parts.join(' · ');
}

export class HomeLobbyView {
  private lastMode: 'none' | 'home' | 'lobby' = 'none';
  private busy = false;
  private nameDebounce: number | null = null;
  private seedDebounce: number | null = null;
  private lastChatDraft = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly deps: HomeLobbyDeps,
  ) {}

  render(force = false): void {
    const snap = store.state.snapshot;
    if (!snap) {
      const needRebuild = force || this.lastMode !== 'home';
      this.lastMode = 'home';
      if (needRebuild) this.renderHome();
      else this.updateHomeStatus();
      return;
    }
    if (snap.status === 'lobby') {
      this.lastMode = 'lobby';
      this.renderLobby(snap);
      return;
    }
    this.lastMode = 'none';
  }

  private renderTopUtils(): string {
    const s = store.state;
    const anyAudioOn = s.bgmEnabled || s.sfxEnabled;
    return `
      <div class="top-utils">
        <button class="btn-icon ${s.openPopover === 'audio' ? 'active' : ''}" data-act="pop-audio" title="Âm thanh (Nhạc nền & SFX)">
          ${kIcon(anyAudioOn ? 'audioOn' : 'audioOff', { dark: true })}
        </button>
        <button class="btn-icon ${s.ultraLight ? 'ultra-on' : ''}" data-act="ultra" title="Chế độ Siêu nhẹ (máy yếu)">
          ${boltSvg(s.ultraLight)}
        </button>
        <button class="btn-icon" data-act="help" title="Phím tắt & cách chơi">
          ${kIcon('question', { dark: true })}
        </button>
      </div>
      ${s.openPopover === 'audio' ? renderAudioPopoverHtml() : ''}
    `;
  }

  private renderHome(): void {
    const s = store.state;
    const dotCls = s.connected ? 'ok' : s.connecting ? 'warn' : 'err';
    const dotTitle = s.connected ? 'Đã kết nối' : s.connecting ? 'Đang kết nối...' : 'Mất kết nối';
    const curPet = getPetById(s.prefToken);

    this.root.innerHTML = `
      ${this.renderTopUtils()}
      <div class="screen-center">
        <div class="card-panel home-card">
          <div class="row-between">
            <div class="brand-mark">
              <div class="brand-badge">
                ${kIcon('dice_3D_detailed', { cls: 'k-ico-lg' })}
              </div>
              <div>
                <h1 class="brand-title">Cờ Tỷ Phú 3D</h1>
                <p class="brand-sub">Bản đồ Việt Nam 32 ô · PvP thuần người thật</p>
              </div>
            </div>
            <span class="status-dot ${dotCls}" data-home-dot title="${dotTitle}"></span>
          </div>

          ${
            s.homeError
              ? `<div class="error-pill row-between wrap">
                  <span>${esc(s.homeError)}</span>
                  ${
                    s.prefillRoomId
                      ? `<button class="btn btn-xs btn-primary" data-act="create-specific">Tạo ${esc(s.prefillRoomId)}</button>`
                      : ''
                  }
                </div>`
              : ''
          }

          <label class="field">
            <span>Tên của bạn</span>
            <input type="text" maxlength="20" data-in="name" value="${esc(s.prefName)}" placeholder="Đặt biệt danh thật kêu..." />
          </label>

          <div class="col" style="gap:6px;">
            <span style="font-size:12px;font-weight:800;color:var(--ink-soft);">Chọn màu đại diện (8 màu nổi bật)</span>
            <div class="color-swatches">
              ${PLAYER_COLOR_CATALOG.map((c) => {
                const selected = s.prefColor.toLowerCase() === c.hex.toLowerCase();
                return `<button
                  type="button"
                  class="color-swatch ${selected ? 'selected' : ''}"
                  data-pick-color="${c.hex}"
                  style="--sw-bg:${c.hex};--sw-edge:${c.edge};"
                  title="${esc(c.name)}"
                >${selected ? '✓' : ''}</button>`;
              }).join('')}
            </div>
          </div>

          <div class="pet-preview-bar" style="--tok-bg:${curPet.bg};--tok-edge:${curPet.edge};">
            <div class="ppb-avatar" style="border-color:${s.prefColor};">${animalAvatarSvg(curPet.id, 38)}</div>
            <div class="grow" style="min-width:0;">
              <strong style="font-family:var(--font-head);font-size:15px;display:block;line-height:1.1;">${esc(curPet.name)}</strong>
              <span class="muted ellipsis" style="font-size:11.5px;font-weight:700;display:block;">${esc(curPet.desc)}</span>
            </div>
            <button type="button" class="btn btn-sm btn-soft" data-act="open-wardrobe">🎒 Tủ Đồ 3D</button>
          </div>

          <button class="btn btn-primary btn-lg" style="width:100%;" data-act="create-online" ${this.busy ? 'disabled' : ''}>
            ${kIcon('pawns', { dark: true })}
            Tạo Phòng Mới
          </button>

          <div class="divider-text">hoặc nhập mã vào phòng</div>

          <div class="row" style="gap:8px;">
            <input class="grow" type="text" data-in="roomId" value="${esc(s.prefillRoomId)}" placeholder="Dán mã hoặc link phòng..." />
            <button class="btn btn-emerald" data-act="join-room" ${this.busy ? 'disabled' : ''}>Nhập Mã</button>
          </div>
        </div>
      </div>
    `;

    this.bindSharedUtils();
    this.bindHomeEvents();
  }

  private updateHomeStatus(): void {
    const el = this.root.querySelector('[data-home-dot]');
    if (!el) return;
    const s = store.state;
    el.className = `status-dot ${s.connected ? 'ok' : s.connecting ? 'warn' : 'err'}`;
  }

  private bindSharedUtils(): void {
    this.root.querySelector('[data-act="ultra"]')?.addEventListener('click', () => {
      const next: GraphicsMode = store.state.ultraLight ? 'high' : 'ultra';
      this.deps.onSetGraphicsMode(next);
    });
    this.root.querySelector('[data-act="help"]')?.addEventListener('click', () => this.deps.onOpenHelp());
    this.root.querySelector('[data-act="pop-audio"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.deps.sound.unlock();
      store.togglePopover('audio');
    });
    if (store.state.openPopover === 'audio') {
      bindAudioPopoverEvents(this.root, this.deps.sound);
    }
  }

  private bindHomeEvents(): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel);

    q<HTMLInputElement>('[data-in="name"]')?.addEventListener('input', (e) => {
      store.savePrefs({ name: (e.target as HTMLInputElement).value });
    });

    q<HTMLInputElement>('[data-in="roomId"]')?.addEventListener('input', (e) => {
      store.state.prefillRoomId = extractRoomIdInput((e.target as HTMLInputElement).value);
    });
    q<HTMLInputElement>('[data-in="roomId"]')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void this.doJoin();
      }
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.pickColor!;
        store.savePrefs({ color: hex });
        this.root.querySelectorAll<HTMLButtonElement>('[data-pick-color]').forEach((sw) => {
          const isSel = (sw.dataset.pickColor ?? '').toLowerCase() === hex.toLowerCase();
          sw.classList.toggle('selected', isSel);
          sw.textContent = isSel ? '✓' : '';
        });
        const av = this.root.querySelector<HTMLElement>('.ppb-avatar');
        if (av) av.style.borderColor = hex;
        this.deps.sound.unlock();
        this.deps.sound.play('ui_select');
      });
    });

    q('[data-act="open-wardrobe"]')?.addEventListener('click', () => {
      this.deps.sound.unlock();
      this.deps.onOpenWardrobe();
    });

    q('[data-act="create-online"]')?.addEventListener('click', () => void this.doCreate());
    q('[data-act="join-room"]')?.addEventListener('click', () => void this.doJoin());
    q('[data-act="create-specific"]')?.addEventListener('click', () => void this.doCreate(store.state.prefillRoomId));
  }

  private async doCreate(roomId?: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const btn = this.root.querySelector<HTMLButtonElement>('[data-act="create-online"]');
    if (btn) btn.disabled = true;
    this.deps.sound.unlock();
    const s = store.state;
    const res = await this.deps.net.createRoom({
      roomId: roomId || undefined,
      name: s.prefName.trim() || undefined,
      token: s.prefToken,
      color: s.prefColor,
      clientSeedPart: s.prefSeed.trim() || undefined,
    });
    this.busy = false;
    if (!res.ok) {
      store.state.homeError = res.error;
      store.toast(res.error, 'err');
      this.renderHome();
    } else {
      this.deps.sound.play('ui_switch');
    }
  }

  private async doJoin(): Promise<void> {
    if (this.busy) return;
    const roomId = extractRoomIdInput(store.state.prefillRoomId);
    if (roomId.length < 3) {
      store.toast('Nhập mã phòng hợp lệ (3–16 ký tự)', 'warn');
      return;
    }
    this.busy = true;
    const btn = this.root.querySelector<HTMLButtonElement>('[data-act="join-room"]');
    if (btn) btn.disabled = true;
    this.deps.sound.unlock();
    const res = await this.deps.net.joinRoom({
      roomId,
      name: store.state.prefName.trim() || undefined,
      token: store.state.prefToken,
      color: store.state.prefColor,
      clientSeedPart: store.state.prefSeed.trim() || undefined,
      createIfMissing: false,
    });
    this.busy = false;
    if (!res.ok) {
      store.state.homeError = res.error;
      store.toast(res.error, 'err');
      this.renderHome();
    } else {
      this.deps.sound.play('ui_switch');
    }
  }

  // ============================================================== LOBBY
  private renderLobby(snap: RoomSnapshot): void {
    const s = store.state;
    const myId = store.myPlayerId();
    const isHost = store.isHost();
    const isSpec = store.isSpectator();
    const me = snap.seats.find((seat) => seat.id === myId) ?? null;
    const shareUrl = `${window.location.origin}/r/${snap.roomId}`;
    const takenColors = new Map<string, string>();
    for (const seat of snap.seats) {
      if (seat.id !== myId) takenColors.set(seat.color.toLowerCase(), seat.name);
    }
    const canStart = isHost && snap.seats.length >= 2;
    const show4 = s.expandLobby4 || snap.seats.length > 2;

    const active = document.activeElement as HTMLInputElement | null;
    const focusedData =
      active?.dataset.in === 'myName'
        ? { kind: 'myName' as const, val: active.value, pos: active.selectionStart ?? active.value.length }
        : active?.dataset.in === 'mySeed'
          ? { kind: 'mySeed' as const, val: active.value, pos: active.selectionStart ?? active.value.length }
          : active?.dataset.lobbyChat === '1'
            ? { kind: 'lobbyChat' as const, val: active.value, pos: active.selectionStart ?? active.value.length }
            : null;
    if (focusedData?.kind === 'lobbyChat') this.lastChatDraft = focusedData.val;

    const renderSeat = (seat: RoomSnapshot['seats'][number]) => {
      const m = TOKEN_META[seat.token];
      return `
        <div class="player-slot ${seat.id === myId ? 'me' : ''} ${seat.ready ? 'ready' : ''}" style="border-top:5px solid ${esc(seat.color)};">
          <div style="width:60px;height:60px;border-radius:18px;background:${m.bg};border:3px solid ${esc(seat.color)};display:flex;align-items:center;justify-content:center;box-shadow:0 3px 0 ${m.edge};">
            ${animalAvatarSvg(seat.token, 48)}
          </div>
          <div class="slot-name ellipsis">${esc(seat.name)}</div>
          <div class="slot-car"><span class="status-dot" style="background:${esc(seat.color)};width:9px;height:9px;margin-right:4px;"></span>${TOKEN_NAMES[seat.token]}</div>
          <div class="row wrap" style="justify-content:center;gap:5px;">
            ${seat.isHost ? `<span class="badge badge-gold">${kIcon('crown_a', { dark: true, cls: 'k-ico-sm' })} Chủ bàn</span>` : ''}
            ${seat.ready ? `<span class="badge badge-ok">Sẵn sàng!</span>` : `<span class="badge">Đang chuẩn bị</span>`}
            ${!seat.connected ? `<span class="badge badge-err">Offline</span>` : ''}
          </div>
        </div>
      `;
    };

    const renderEmptySeat = (label: string) => `
      <div class="player-slot empty">
        <div style="font-size:26px;font-weight:800;color:#a89173;">?</div>
        <div style="font-weight:800;color:var(--ink-soft);font-size:14.5px;">${esc(label)}</div>
        <button class="btn btn-sm btn-soft" data-act="copy-link">
          ${kIcon('share2', { dark: true, cls: 'k-ico-sm' })}
          Mời bạn vào bàn
        </button>
      </div>
    `;

    const arenaHtml = show4
      ? `<div class="duel-arena grid-4">
          ${snap.seats.map(renderSeat).join('')}
          ${Array.from({ length: Math.max(0, 4 - snap.seats.length) })
            .map((_, i) => renderEmptySeat(`Ghế trống #${snap.seats.length + i + 1}`))
            .join('')}
        </div>`
      : `<div class="duel-arena">
          ${snap.seats[0] ? renderSeat(snap.seats[0]) : renderEmptySeat('Chờ người chơi 1')}
          <div class="vs-badge">VS</div>
          ${snap.seats[1] ? renderSeat(snap.seats[1]) : renderEmptySeat('Rủ đối thủ vào ngay!')}
        </div>`;

    const settingsPopover =
      s.openPopover === 'settings'
        ? `<div class="lobby-pop" data-popover-box="settings">
            <div class="popover-head">
              <strong>Cài đặt bàn chơi</strong>
              <button class="btn-icon-sm" data-pop-close>${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
            </div>
            ${!isHost ? '<div class="muted" style="font-size:12px;">Chỉ chủ bàn mới chỉnh được.</div>' : ''}
            <div class="options-grid-2">
              <label class="field">
                <span>Tiền khởi đầu</span>
                <select data-lopt="startMoney" ${isHost ? '' : 'disabled'}>
                  ${[1000, 1500, 2000, 2500, 3000]
                    .map((v) => `<option value="${v}" ${snap.options.startMoney === v ? 'selected' : ''}>${v.toLocaleString('vi-VN')}K</option>`)
                    .join('')}
                </select>
              </label>
              <label class="field">
                <span>Thời gian lượt</span>
                <select data-lopt="turnSeconds" ${isHost ? '' : 'disabled'}>
                  ${[
                    [30, '30 giây'],
                    [45, '45 giây'],
                    [60, '60 giây'],
                    [90, '90 giây'],
                    [0, 'Thoải mái'],
                  ]
                    .map(([v, l]) => `<option value="${v}" ${snap.options.turnSeconds === v ? 'selected' : ''}>${l}</option>`)
                    .join('')}
                </select>
              </label>
              <label class="field">
                <span>Ván nhanh</span>
                <select data-lopt="timeLimitMin" ${isHost ? '' : 'disabled'}>
                  ${[
                    [0, 'Tắt'],
                    [10, '10 phút'],
                    [20, '20 phút'],
                    [30, '30 phút'],
                  ]
                    .map(([v, l]) => `<option value="${v}" ${snap.options.timeLimitMin === v ? 'selected' : ''}>${l}</option>`)
                    .join('')}
                </select>
              </label>
              <label class="row" style="font-size:13px;font-weight:800;padding-top:20px;cursor:pointer;gap:6px;">
                <input type="checkbox" data-lopt="auction" ${snap.options.auction ? 'checked' : ''} ${isHost ? '' : 'disabled'} style="width:17px;height:17px;accent-color:var(--mint);" />
                <span>Đấu giá</span>
              </label>
            </div>
          </div>`
        : '';

    const fairPopover =
      s.openPopover === 'fairLobby'
        ? `<div class="lobby-pop" data-popover-box="fairLobby">
            <div class="popover-head">
              <div class="row" style="gap:6px;">
                ${kIcon('dice_shield', { dark: true })}
                <strong>Minh bạch (Fair)</strong>
              </div>
              <button class="btn-icon-sm" data-pop-close>${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
            </div>
            <div class="muted" style="font-size:12px;">
              Mọi lượt xí ngầu đều được khoá bằng HMAC-SHA256 trước khi tung. Hết ván có thể kiểm chứng 100%.
            </div>
            ${
              me
                ? `<label class="field">
                    <span>Client Seed (tự lưu)</span>
                    <input type="text" maxlength="32" data-in="mySeed" value="${esc(focusedData?.kind === 'mySeed' ? focusedData.val : me.clientSeedPart)}" placeholder="Tự động sinh ngẫu nhiên" />
                  </label>`
                : ''
            }
          </div>`
        : '';

    const chatDrawer =
      s.drawerTab === 'chat'
        ? `<aside class="right-drawer">
            <div class="drawer-head">
              <strong style="font-family:var(--font-head);font-size:16px;">Trò chuyện</strong>
              <button class="btn-icon-sm" data-drawer-close>${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
            </div>
            <div class="drawer-body" data-lobby-chat-scroll>
              ${
                snap.chat.length === 0
                  ? '<div class="muted" style="font-size:12.5px;text-align:center;margin-top:20px;">Chào nhau một câu trước khi tung xí ngầu nào!</div>'
                  : snap.chat
                      .slice(-30)
                      .map(
                        (m) => `<div class="chat-msg">
                          <span class="chat-name" style="color:${esc(m.color)}">${esc(m.fromName)}:</span>
                          ${m.emote ? `<img class="chat-emote" src="${esc(resolveEmoteUrl(m.emote))}" alt="" />` : esc(m.text)}
                        </div>`,
                      )
                      .join('')
              }
            </div>
            ${
              !isSpec
                ? `<div class="drawer-foot">
                    <div class="emote-row">
                      ${EMOTE_KEYS.slice(0, 6)
                        .map(
                          (ek) => `<button type="button" class="emote-btn" data-lobby-emote="${ek}">
                            <img class="emote-ico-sm" src="${esc(resolveEmoteUrl(ek))}" alt="" />
                          </button>`,
                        )
                        .join('')}
                    </div>
                    <div class="quick-chips">
                      ${QUICK_CHATS.slice(0, 3)
                        .map((t) => `<button type="button" class="quick-chip" data-lobby-quick="${esc(t)}">${esc(t)}</button>`)
                        .join('')}
                    </div>
                    <div class="row" style="gap:6px;">
                      <input class="grow" type="text" maxlength="120" data-lobby-chat="1" placeholder="Nhắn tin..." value="${esc(this.lastChatDraft)}" />
                      <button class="btn btn-sm btn-primary" data-act="lobby-send-chat">Gửi</button>
                    </div>
                  </div>`
                : ''
            }
          </aside>`
        : '';

    this.root.innerHTML = `
      ${this.renderTopUtils()}
      ${chatDrawer}
      <div class="screen-center">
        <div class="card-panel lobby-card">
          <div class="lobby-head">
            <div class="row" style="gap:8px;flex-wrap:wrap;">
              <div class="room-code-pill">
                <span class="mono">${esc(snap.roomId)}</span>
                <button class="btn btn-xs ${s.copiedLinkAt > 0 ? 'btn-copied' : 'btn-primary'}" data-act="copy-link">
                  ${s.copiedLinkAt > 0 ? '✓ Đã chép link!' : `${kIcon('share2', { dark: true, cls: 'k-ico-sm' })} Copy link`}
                </button>
              </div>
              <span class="chip-pill">${esc(summarizeOptions(snap.options))}</span>
            </div>

            <div class="row" style="gap:6px;">
              <div class="lobby-pop-anchor">
                <button class="btn-icon ${s.openPopover === 'settings' ? 'active' : ''}" data-act="pop-settings" title="Cài đặt bàn chơi">
                  ${kIcon('gear', { dark: true })}
                </button>
                ${settingsPopover}
              </div>
              <div class="lobby-pop-anchor">
                <button class="btn-icon ${s.openPopover === 'fairLobby' ? 'active' : ''}" data-act="pop-fair" title="Minh bạch (Provably Fair)">
                  ${kIcon('shield', { dark: true })}
                </button>
                ${fairPopover}
              </div>
              <button class="btn-icon ${s.drawerTab === 'chat' ? 'active' : ''}" data-act="toggle-chat" title="Trò chuyện">
                ${chatSvg()}
                ${s.unreadChat > 0 ? `<span class="notif-dot">${s.unreadChat}</span>` : ''}
              </button>
              <button class="btn-icon" data-act="leave" title="Rời phòng">
                ${kIcon('exit', { dark: true })}
              </button>
            </div>
          </div>

          ${arenaHtml}

          <div class="row-between" style="margin-top:-6px;">
            <span class="muted" style="font-size:12px;font-weight:700;">
              ${isSpec ? 'Bạn đang xem (khán giả)' : snap.seats.length < 2 ? 'Chép link gửi bạn mở lên là vào ngay!' : `${snap.seats.filter((seat) => seat.ready).length}/${snap.seats.length} người đã sẵn sàng`}
            </span>
            ${
              snap.seats.length <= 2
                ? `<button class="btn btn-xs btn-soft" data-act="toggle-4">${show4 ? 'Thu gọn 1v1' : '+ Mở 4 người'}</button>`
                : ''
            }
          </div>

          ${
            me
              ? `<div class="lobby-customize">
                  <div class="row" style="gap:8px;width:100%;">
                    <input class="grow" type="text" maxlength="20" data-in="myName" value="${esc(focusedData?.kind === 'myName' ? focusedData.val : me.name)}" placeholder="Tên của bạn" />
                    <button type="button" class="btn btn-sm btn-soft" data-act="open-wardrobe">🎒 Tủ Đồ 3D</button>
                  </div>
                  <div class="color-swatches">
                    ${PLAYER_COLOR_CATALOG.map((c) => {
                      const takenBy = takenColors.get(c.hex.toLowerCase());
                      const selected = me.color.toLowerCase() === c.hex.toLowerCase();
                      return `<button
                        type="button"
                        class="color-swatch ${selected ? 'selected' : ''}"
                        data-lobby-color="${c.hex}"
                        style="--sw-bg:${c.hex};--sw-edge:${c.edge};"
                        title="${takenBy ? `${c.name} — đã chọn bởi ${takenBy}` : c.name}"
                        ${takenBy ? 'disabled' : ''}
                      >${takenBy ? '🔒' : selected ? '✓' : ''}</button>`;
                    }).join('')}
                  </div>
                </div>`
              : ''
          }

          <div class="row" style="gap:10px;">
            ${
              me
                ? `<button class="btn btn-lg ${me.ready ? 'btn-soft' : 'btn-emerald'} grow" data-act="toggle-ready">
                    ${me.ready ? 'Huỷ sẵn sàng' : 'Sẵn sàng!'}
                  </button>`
                : ''
            }
            ${
              isHost
                ? `<button class="btn btn-lg btn-primary grow" data-act="start-game" ${canStart ? '' : 'disabled title="Cần ít nhất 2 người chơi"'}>
                    Bắt đầu chơi!
                  </button>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    this.bindSharedUtils();
    this.bindLobbyEvents(snap, shareUrl, me?.ready ?? false);

    const chatList = this.root.querySelector<HTMLElement>('[data-lobby-chat-scroll]');
    if (chatList) chatList.scrollTop = chatList.scrollHeight;

    if (focusedData) {
      const sel =
        focusedData.kind === 'myName'
          ? '[data-in="myName"]'
          : focusedData.kind === 'mySeed'
            ? '[data-in="mySeed"]'
            : '[data-lobby-chat="1"]';
      const el = this.root.querySelector<HTMLInputElement>(sel);
      if (el) {
        el.focus();
        try {
          el.setSelectionRange(focusedData.pos, focusedData.pos);
        } catch {
          // ignore
        }
      }
    }
  }

  private bindLobbyEvents(snap: RoomSnapshot, shareUrl: string, myReady: boolean): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel);

    q('[data-act="leave"]')?.addEventListener('click', () => {
      store.closePopover();
      store.closeDrawer();
      void this.deps.net.leaveRoom();
    });

    this.root.querySelectorAll('[data-act="copy-link"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void copyText(shareUrl).then((ok) => {
          if (ok) store.markLinkCopied();
          store.toast(ok ? 'Đã chép link mời chơi!' : 'Không chép được, hãy copy thủ công', ok ? 'ok' : 'warn');
        });
      });
    });

    q('[data-act="pop-settings"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.togglePopover('settings');
    });
    q('[data-act="pop-fair"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.togglePopover('fairLobby');
    });
    q('[data-pop-close]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.closePopover();
    });
    q('[data-act="toggle-chat"]')?.addEventListener('click', () => store.setDrawerTab('chat'));
    q('[data-drawer-close]')?.addEventListener('click', () => store.closeDrawer());
    q('[data-act="toggle-4"]')?.addEventListener('click', () => {
      store.state.expandLobby4 = !store.state.expandLobby4;
      this.renderLobby(snap);
    });

    const nameInput = q<HTMLInputElement>('[data-in="myName"]');
    if (nameInput) {
      const commitName = () => {
        const val = nameInput.value.trim();
        if (!val) return;
        store.savePrefs({ name: val });
        void this.deps.net.updatePlayer({ name: val });
      };
      nameInput.addEventListener('input', () => {
        store.savePrefs({ name: nameInput.value });
        if (this.nameDebounce !== null) window.clearTimeout(this.nameDebounce);
        this.nameDebounce = window.setTimeout(commitName, 450);
      });
      nameInput.addEventListener('blur', () => {
        if (this.nameDebounce !== null) {
          window.clearTimeout(this.nameDebounce);
          this.nameDebounce = null;
        }
        commitName();
      });
    }

    const seedInput = q<HTMLInputElement>('[data-in="mySeed"]');
    if (seedInput) {
      const commitSeed = () => {
        const val = seedInput.value.trim();
        store.savePrefs({ seed: val });
        if (val) void this.deps.net.updatePlayer({ clientSeedPart: val });
      };
      seedInput.addEventListener('input', () => {
        store.savePrefs({ seed: seedInput.value });
        if (this.seedDebounce !== null) window.clearTimeout(this.seedDebounce);
        this.seedDebounce = window.setTimeout(commitSeed, 500);
      });
      seedInput.addEventListener('blur', () => {
        if (this.seedDebounce !== null) {
          window.clearTimeout(this.seedDebounce);
          this.seedDebounce = null;
        }
        commitSeed();
      });
    }

    q('[data-act="open-wardrobe"]')?.addEventListener('click', () => {
      this.deps.sound.unlock();
      this.deps.onOpenWardrobe();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hex = btn.dataset.lobbyColor!;
        store.savePrefs({ color: hex });
        void this.deps.net.updatePlayer({ color: hex }).then((r) => {
          if (!r.ok) store.toast(r.error, 'err');
          else this.deps.sound.play('ui_select');
        });
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-lopt]').forEach((el) => {
      el.addEventListener('change', () => {
        const key = el.dataset.lopt as keyof GameOptions;
        const patch: Partial<GameOptions> =
          key === 'auction'
            ? { auction: (el as HTMLInputElement).checked }
            : { [key]: Number((el as HTMLSelectElement).value) };
        void this.deps.net.updateOptions(patch).then((r) => {
          if (!r.ok) store.toast(r.error, 'err');
        });
      });
    });

    q('[data-act="toggle-ready"]')?.addEventListener('click', () => {
      this.deps.sound.unlock();
      this.deps.sound.play('ui_switch');
      void this.deps.net.updatePlayer({ ready: !myReady });
    });

    q('[data-act="start-game"]')?.addEventListener('click', () => {
      this.deps.sound.unlock();
      void this.deps.net.startGame().then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
      });
    });

    const sendLobbyChat = () => {
      const inp = q<HTMLInputElement>('[data-lobby-chat="1"]');
      const text = inp?.value.trim();
      if (!text) return;
      this.lastChatDraft = '';
      inp!.value = '';
      void this.deps.net.sendChat({ text }).then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
      });
    };
    q('[data-act="lobby-send-chat"]')?.addEventListener('click', sendLobbyChat);
    q<HTMLInputElement>('[data-lobby-chat="1"]')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendLobbyChat();
      }
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.deps.net.sendChat({ text: btn.dataset.lobbyQuick });
      });
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-lobby-emote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.deps.net.sendChat({ emote: btn.dataset.lobbyEmote });
      });
    });
  }
}
