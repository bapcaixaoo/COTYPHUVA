import { QUICK_CHATS, type RoomSnapshot } from '../../../shared/protocol';
import {
  DEFAULT_OPTIONS,
  TOKENS,
  TOKEN_NAMES,
  type BotLevel,
  type GameOptions,
  type TokenKey,
} from '../../../shared/types';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { extractRoomIdInput, store } from '../state';
import { botLevelLabel, copyText, esc } from './dom';

export interface HomeLobbyDeps {
  net: NetClient;
  sound: SoundManager;
  onToggleUltra: () => void;
  onToggleMute: () => void;
  onOpenHelp: () => void;
}

export class HomeLobbyView {
  private lastMode: 'none' | 'home' | 'lobby' = 'none';
  private showOptions = false;
  private botLevel: BotLevel = 'normal';
  private opts: GameOptions = { ...DEFAULT_OPTIONS };
  private busy = false;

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

  private renderHome(): void {
    const s = store.state;
    const statusText = s.connected
      ? '<span class="badge badge-ok">● Đã kết nối</span>'
      : s.connecting
        ? '<span class="badge badge-warn">● Đang kết nối...</span>'
        : '<span class="badge badge-err">● Mất kết nối</span>';

    this.root.innerHTML = `
      <div class="home-top-utils">
        <button class="btn btn-sm ${s.ultraLight ? 'ultra-on' : ''}" data-act="ultra" title="Giảm hiệu ứng đồ hoạ cho laptop yếu">
          ⚡ Siêu nhẹ: ${s.ultraLight ? 'BẬT' : 'TẮT'}
        </button>
        <button class="btn btn-sm" data-act="mute" title="Bật/tắt âm thanh">
          ${s.muted ? '🔇 Tắt tiếng' : '🔊 Âm thanh'}
        </button>
        <button class="btn btn-sm" data-act="help" title="Phím tắt & điều khiển">❓</button>
      </div>
      <div class="screen-center">
        <div class="home-card col" style="gap:12px;">
          <div class="row-between">
            <div class="brand-head" style="margin:0;">
              <img class="ico-lg" style="width:42px;height:42px;" src="/assets/emoji/game_die.png" alt="" />
              <div>
                <h1 class="brand-title">Cờ Tỷ Phú 3D Online</h1>
                <p class="brand-sub">Bản đồ Việt Nam & Thế giới • Provably Fair • Nhẹ cho laptop</p>
              </div>
            </div>
            <div data-home-status>${statusText}</div>
          </div>

          ${
            s.homeError
              ? `<div class="section-box" style="border-color:var(--danger);background:rgba(153,27,27,0.25);">
                  <div class="row-between wrap">
                    <span class="text-danger" style="font-weight:600;">${esc(s.homeError)}</span>
                    ${
                      s.prefillRoomId
                        ? `<button class="btn btn-xs btn-primary" data-act="create-specific">Tạo phòng ${esc(s.prefillRoomId)}</button>`
                        : ''
                    }
                  </div>
                </div>`
              : ''
          }

          <div class="options-grid" style="grid-template-columns:1.2fr 1fr;">
            <label class="field">
              <span>Tên người chơi</span>
              <input type="text" maxlength="20" data-in="name" value="${esc(s.prefName)}" placeholder="VD: Minh Quân" />
            </label>
            <label class="field">
              <span>Client Seed (tuỳ chọn, Provably Fair)</span>
              <input type="text" maxlength="32" data-in="seed" value="${esc(s.prefSeed)}" placeholder="Để trống = tự sinh ngẫu nhiên" />
            </label>
          </div>

          <div class="col" style="gap:4px;">
            <span style="font-size:11.5px;color:var(--muted);">Chọn quân xe 3D</span>
            <div class="token-grid">
              ${TOKENS.map(
                (t) => `
                  <button type="button" class="token-btn ${s.prefToken === t ? 'selected' : ''}" data-token="${t}">
                    <img class="ico" src="/assets/emoji/automobile.png" alt="" />
                    <span>${TOKEN_NAMES[t]}</span>
                  </button>`,
              ).join('')}
            </div>
          </div>

          <div class="section-box col" style="gap:8px;">
            <div class="row-between">
              <span style="font-weight:700;">Chơi ngay 1v1 / Nhóm</span>
              <button type="button" class="btn btn-xs btn-ghost" data-act="toggle-opts">
                ⚙️ Cài đặt ván ${this.showOptions ? '▲' : '▼'}
              </button>
            </div>
            ${
              this.showOptions
                ? `<div class="options-grid">
                    <label class="field">
                      <span>Tiền khởi đầu</span>
                      <select data-opt="startMoney">
                        ${[1000, 1500, 2000, 2500, 3000]
                          .map((v) => `<option value="${v}" ${this.opts.startMoney === v ? 'selected' : ''}>${v.toLocaleString('vi-VN')}K</option>`)
                          .join('')}
                      </select>
                    </label>
                    <label class="field">
                      <span>Thời gian lượt</span>
                      <select data-opt="turnSeconds">
                        ${[
                          [30, '30 giây'],
                          [45, '45 giây'],
                          [60, '60 giây'],
                          [90, '90 giây'],
                          [0, 'Không giới hạn'],
                        ]
                          .map(([v, l]) => `<option value="${v}" ${this.opts.turnSeconds === v ? 'selected' : ''}>${l}</option>`)
                          .join('')}
                      </select>
                    </label>
                    <label class="field">
                      <span>Giới hạn ván nhanh</span>
                      <select data-opt="timeLimitMin">
                        ${[
                          [0, 'Tắt (đến khi phá sản)'],
                          [10, '10 phút'],
                          [20, '20 phút'],
                          [30, '30 phút'],
                        ]
                          .map(([v, l]) => `<option value="${v}" ${this.opts.timeLimitMin === v ? 'selected' : ''}>${l}</option>`)
                          .join('')}
                      </select>
                    </label>
                    <label class="row" style="font-size:12px;color:var(--text);cursor:pointer;padding-top:14px;">
                      <input type="checkbox" data-opt="auction" ${this.opts.auction ? 'checked' : ''} />
                      <span>Đấu giá khi không mua</span>
                    </label>
                  </div>`
                : ''
            }
            <div class="row wrap" style="gap:8px;">
              <button class="btn btn-primary btn-lg grow" data-act="create-online" ${this.busy ? 'disabled' : ''}>
                <img class="ico-sm" src="/assets/emoji/key.png" alt="" />
                Tạo phòng Online
              </button>
              <div class="row grow" style="gap:5px;">
                <select data-in="botLevel" title="Độ khó Bot AI" style="height:36px;">
                  <option value="easy" ${this.botLevel === 'easy' ? 'selected' : ''}>Dễ</option>
                  <option value="normal" ${this.botLevel === 'normal' ? 'selected' : ''}>Thường</option>
                  <option value="hard" ${this.botLevel === 'hard' ? 'selected' : ''}>Khó</option>
                </select>
                <button class="btn btn-emerald btn-lg grow" data-act="play-bot" ${this.busy ? 'disabled' : ''}>
                  <img class="ico-sm" src="/assets/emoji/fire.png" alt="" />
                  Đấu Bot AI
                </button>
              </div>
            </div>
          </div>

          <div class="section-box">
            <label class="field">
              <span>Vào phòng bằng mã hoặc đường dẫn <span class="mono">/r/CODE</span></span>
              <div class="row">
                <input class="grow" type="text" data-in="roomId" value="${esc(s.prefillRoomId)}" placeholder="VD: ABC123 hoặc dán link phòng" />
                <button class="btn btn-lg" data-act="join-room" ${this.busy ? 'disabled' : ''}>Vào phòng</button>
              </div>
            </label>
          </div>

          <div class="row-between muted" style="font-size:11px;">
            <span>Chuột trái: xoay bàn • Cuộn: phóng to/nhỏ • Phím tắt: <span class="kbd">Space</span> tung xúc xắc</span>
            <span>Tối đa 4 người / phòng</span>
          </div>
        </div>
      </div>
    `;

    this.bindHomeEvents();
  }

  private updateHomeStatus(): void {
    const el = this.root.querySelector('[data-home-status]');
    if (!el) return;
    const s = store.state;
    el.innerHTML = s.connected
      ? '<span class="badge badge-ok">● Đã kết nối</span>'
      : s.connecting
        ? '<span class="badge badge-warn">● Đang kết nối...</span>'
        : '<span class="badge badge-err">● Mất kết nối</span>';
  }

  private bindHomeEvents(): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel);

    q('[data-act="ultra"]')?.addEventListener('click', () => this.deps.onToggleUltra());
    q('[data-act="mute"]')?.addEventListener('click', () => this.deps.onToggleMute());
    q('[data-act="help"]')?.addEventListener('click', () => this.deps.onOpenHelp());

    q<HTMLInputElement>('[data-in="name"]')?.addEventListener('input', (e) => {
      store.savePrefs({ name: (e.target as HTMLInputElement).value });
    });
    q<HTMLInputElement>('[data-in="seed"]')?.addEventListener('input', (e) => {
      store.savePrefs({ seed: (e.target as HTMLInputElement).value });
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
    q<HTMLSelectElement>('[data-in="botLevel"]')?.addEventListener('change', (e) => {
      this.botLevel = (e.target as HTMLSelectElement).value as BotLevel;
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-token]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tok = btn.dataset.token as TokenKey;
        store.savePrefs({ token: tok });
        this.root.querySelectorAll('[data-token]').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        this.deps.sound.play('toggle');
      });
    });

    q('[data-act="toggle-opts"]')?.addEventListener('click', () => {
      this.showOptions = !this.showOptions;
      this.renderHome();
    });

    this.root.querySelectorAll<HTMLElement>('[data-opt]').forEach((el) => {
      el.addEventListener('change', () => {
        const key = el.dataset.opt as keyof GameOptions;
        if (key === 'auction') {
          this.opts.auction = (el as HTMLInputElement).checked;
        } else {
          this.opts[key] = Number((el as HTMLSelectElement).value);
        }
      });
    });

    q('[data-act="create-online"]')?.addEventListener('click', () => void this.doCreate('online'));
    q('[data-act="play-bot"]')?.addEventListener('click', () => void this.doCreate('bot'));
    q('[data-act="join-room"]')?.addEventListener('click', () => void this.doJoin());
    q('[data-act="create-specific"]')?.addEventListener('click', () => void this.doCreate('online', store.state.prefillRoomId));
  }

  private async doCreate(mode: 'online' | 'bot', roomId?: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.deps.sound.unlock();
    const s = store.state;
    const res = await this.deps.net.createRoom({
      roomId: roomId || undefined,
      name: s.prefName.trim() || undefined,
      token: s.prefToken,
      clientSeedPart: s.prefSeed.trim() || undefined,
      options: this.opts,
      mode,
      botLevel: this.botLevel,
      autoStart: mode === 'bot',
    });
    this.busy = false;
    if (!res.ok) {
      store.state.homeError = res.error;
      store.toast(res.error, 'err');
      this.renderHome();
    } else {
      this.deps.sound.play('toggle');
    }
  }

  private async doJoin(): Promise<void> {
    if (this.busy) return;
    const raw = store.state.prefillRoomId;
    const roomId = extractRoomIdInput(raw);
    if (roomId.length < 3) {
      store.toast('Vui lòng nhập mã phòng hợp lệ (3–16 ký tự)', 'warn');
      return;
    }
    this.busy = true;
    this.deps.sound.unlock();
    const res = await this.deps.net.joinRoom({
      roomId,
      name: store.state.prefName.trim() || undefined,
      token: store.state.prefToken,
      clientSeedPart: store.state.prefSeed.trim() || undefined,
      createIfMissing: false,
    });
    this.busy = false;
    if (!res.ok) {
      store.state.homeError = res.error;
      store.toast(res.error, 'err');
      this.renderHome();
    } else {
      this.deps.sound.play('toggle');
    }
  }

  // ============================================================== LOBBY
  private renderLobby(snap: RoomSnapshot): void {
    const myId = store.myPlayerId();
    const isHost = store.isHost();
    const isSpec = store.isSpectator();
    const me = snap.seats.find((seat) => seat.id === myId) ?? null;
    const shareUrl = `${window.location.origin}/r/${snap.roomId}`;
    const takenByOthers = new Set(snap.seats.filter((seat) => seat.id !== myId).map((seat) => seat.token));
    const canStart = isHost && snap.seats.length >= 2;

    // Bảo toàn input chat nếu người dùng đang gõ
    const activeEl = document.activeElement as HTMLInputElement | null;
    const preserveChatVal = activeEl?.dataset.lobbyChat === '1' ? activeEl.value : null;

    this.root.innerHTML = `
      <div class="home-top-utils">
        <button class="btn btn-sm ${store.state.ultraLight ? 'ultra-on' : ''}" data-act="ultra">
          ⚡ Siêu nhẹ: ${store.state.ultraLight ? 'BẬT' : 'TẮT'}
        </button>
        <button class="btn btn-sm" data-act="mute">
          ${store.state.muted ? '🔇 Tắt tiếng' : '🔊 Âm thanh'}
        </button>
      </div>
      <div class="screen-center">
        <div class="lobby-card col" style="gap:10px;">
          <div class="row-between wrap">
            <div class="row">
              <img class="ico-lg" src="/assets/emoji/game_die.png" alt="" />
              <div>
                <h2 style="margin:0;font-size:18px;font-weight:800;">Phòng chờ <span class="mono text-accent">${esc(snap.roomId)}</span></h2>
                <span class="muted" style="font-size:11.5px;">${isSpec ? 'Bạn đang xem phòng (khán giả)' : 'Gửi link bên dưới để mời bạn chơi 1v1 hoặc thêm Bot AI'}</span>
              </div>
            </div>
            <button class="btn btn-sm btn-danger" data-act="leave">Rời phòng</button>
          </div>

          <div class="room-link-bar">
            <span class="muted" style="font-size:11px;font-weight:700;">LINK PHÒNG</span>
            <span class="mono grow ellipsis" style="font-size:12px;color:#fde68a;">${esc(shareUrl)}</span>
            <button class="btn btn-sm btn-primary" data-act="copy-link">📋 Sao chép link</button>
          </div>

          <div class="lobby-grid">
            <div class="col" style="gap:8px;">
              <div class="row-between">
                <span style="font-weight:700;">Người chơi (${snap.seats.length}/4)</span>
                ${
                  isHost && snap.seats.length < 4
                    ? `<div class="row" style="gap:4px;">
                        <select data-in="addBotLevel" style="padding:3px 6px;font-size:11.5px;">
                          <option value="easy" ${this.botLevel === 'easy' ? 'selected' : ''}>Bot Dễ</option>
                          <option value="normal" ${this.botLevel === 'normal' ? 'selected' : ''}>Bot Thường</option>
                          <option value="hard" ${this.botLevel === 'hard' ? 'selected' : ''}>Bot Khó</option>
                        </select>
                        <button class="btn btn-xs btn-emerald" data-act="add-bot">+ Thêm Bot AI</button>
                      </div>`
                    : ''
                }
              </div>

              <div class="col" style="gap:6px;">
                ${snap.seats
                  .map(
                    (seat) => `
                    <div class="seat-card">
                      <span class="seat-dot" style="background:${esc(seat.color)};"></span>
                      <div class="grow" style="min-width:0;">
                        <div class="row" style="gap:5px;flex-wrap:wrap;">
                          <strong class="ellipsis">${esc(seat.name)}</strong>
                          ${seat.isHost ? '<span class="badge badge-gold">Chủ phòng</span>' : ''}
                          ${seat.isBot ? `<span class="badge badge-bot">AI • ${botLevelLabel(seat.botLevel)}</span>` : ''}
                          ${seat.id === myId ? '<span class="badge">Bạn</span>' : ''}
                          ${!seat.connected ? '<span class="badge badge-err">Mất kết nối</span>' : ''}
                        </div>
                        <div class="muted" style="font-size:11px;">Xe: ${TOKEN_NAMES[seat.token]} • Seed: <span class="mono">${esc(seat.clientSeedPart.slice(0, 14))}</span></div>
                      </div>
                      ${seat.ready ? '<span class="badge badge-ok">Sẵn sàng</span>' : '<span class="badge">Đang chờ</span>'}
                      ${
                        isHost && seat.isBot
                          ? `<button class="btn btn-xs btn-danger" data-remove-bot="${esc(seat.id)}" title="Xoá Bot">✕</button>`
                          : ''
                      }
                    </div>`,
                  )
                  .join('')}
                ${Array.from({ length: Math.max(0, 4 - snap.seats.length) })
                  .map(() => `<div class="seat-card seat-empty">Ghế trống – mời bạn bè qua link /r/${esc(snap.roomId)}</div>`)
                  .join('')}
              </div>

              ${
                me
                  ? `<div class="section-box col" style="gap:7px;">
                      <div class="options-grid" style="grid-template-columns:1.2fr 1fr;">
                        <label class="field">
                          <span>Tên của bạn</span>
                          <div class="row" style="gap:4px;">
                            <input class="grow" type="text" maxlength="20" data-in="myName" value="${esc(me.name)}" />
                            <button class="btn btn-xs" data-act="save-name">Lưu</button>
                          </div>
                        </label>
                        <label class="field">
                          <span>Client Seed</span>
                          <div class="row" style="gap:4px;">
                            <input class="grow" type="text" maxlength="32" data-in="mySeed" value="${esc(me.clientSeedPart)}" />
                            <button class="btn btn-xs" data-act="save-seed">Lưu</button>
                          </div>
                        </label>
                      </div>
                      <div class="token-grid">
                        ${TOKENS.map((t) => {
                          const taken = takenByOthers.has(t);
                          return `<button type="button" class="token-btn ${me.token === t ? 'selected' : ''}" data-pick-token="${t}" ${taken ? 'disabled' : ''}>
                            <img class="ico-sm" src="/assets/emoji/automobile.png" alt="" />
                            <span>${TOKEN_NAMES[t]}</span>
                          </button>`;
                        }).join('')}
                      </div>
                    </div>`
                  : ''
              }
            </div>

            <div class="col" style="gap:8px;">
              <div class="section-box col" style="gap:6px;">
                <span style="font-weight:700;">Cài đặt phòng ${isHost ? '' : '<span class="muted" style="font-weight:400;">(chỉ chủ phòng sửa)</span>'}</span>
                <div class="options-grid">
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
                        [0, 'Không giới hạn'],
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
                  <label class="row" style="font-size:12px;padding-top:14px;cursor:pointer;">
                    <input type="checkbox" data-lopt="auction" ${snap.options.auction ? 'checked' : ''} ${isHost ? '' : 'disabled'} />
                    <span>Đấu giá</span>
                  </label>
                </div>
              </div>

              <div class="section-box col" style="gap:6px;flex:1;min-height:130px;">
                <span style="font-weight:700;">Trò chuyện phòng</span>
                <div class="col" style="gap:4px;max-height:120px;overflow-y:auto;" data-lobby-chat-list>
                  ${
                    snap.chat.length === 0
                      ? '<span class="muted" style="font-size:11.5px;">Chưa có tin nhắn. Chào nhau một câu nhé!</span>'
                      : snap.chat
                          .slice(-15)
                          .map(
                            (m) => `<div style="font-size:11.5px;">
                              <strong style="color:${esc(m.color)}">${esc(m.fromName)}:</strong>
                              ${m.emote ? `<img class="ico" src="/assets/emoji/${esc(m.emote)}.png" alt="" />` : esc(m.text)}
                            </div>`,
                          )
                          .join('')
                  }
                </div>
                <div class="quick-chips">
                  ${QUICK_CHATS.slice(0, 3)
                    .map((t) => `<button type="button" class="chip" data-lobby-quick="${esc(t)}">${esc(t)}</button>`)
                    .join('')}
                </div>
                <div class="row" style="gap:4px;">
                  <input class="grow" type="text" maxlength="120" data-lobby-chat="1" placeholder="Nhắn tin..." value="${esc(preserveChatVal ?? '')}" />
                  <button class="btn btn-sm" data-act="lobby-send-chat">Gửi</button>
                </div>
              </div>

              <div class="row" style="gap:6px;">
                ${
                  me
                    ? `<button class="btn btn-lg ${me.ready ? '' : 'btn-emerald'} grow" data-act="toggle-ready">
                        ${me.ready ? 'Huỷ sẵn sàng' : '✓ Sẵn sàng'}
                      </button>`
                    : ''
                }
                ${
                  isHost
                    ? `<button class="btn btn-primary btn-lg grow" data-act="start-game" ${canStart ? '' : 'disabled'} title="${canStart ? '' : 'Cần ít nhất 2 người chơi hoặc thêm Bot AI'}">
                        ▶ Bắt đầu ván đấu
                      </button>`
                    : ''
                }
              </div>
              ${
                isHost && !canStart
                  ? '<span class="muted" style="font-size:11px;text-align:right;">Cần ít nhất 2 người chơi (mời bạn qua link hoặc bấm + Thêm Bot AI).</span>'
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindLobbyEvents(snap, shareUrl, me?.ready ?? false);
    if (preserveChatVal !== null) {
      const inp = this.root.querySelector<HTMLInputElement>('[data-lobby-chat="1"]');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }
  }

  private bindLobbyEvents(snap: RoomSnapshot, shareUrl: string, myReady: boolean): void {
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel);

    q('[data-act="ultra"]')?.addEventListener('click', () => this.deps.onToggleUltra());
    q('[data-act="mute"]')?.addEventListener('click', () => this.deps.onToggleMute());
    q('[data-act="leave"]')?.addEventListener('click', () => void this.deps.net.leaveRoom());

    q('[data-act="copy-link"]')?.addEventListener('click', () => {
      void copyText(shareUrl).then((ok) => {
        store.toast(ok ? `Đã sao chép link phòng ${snap.roomId}!` : 'Không thể sao chép tự động, hãy copy thủ công', ok ? 'ok' : 'warn');
      });
    });

    q<HTMLSelectElement>('[data-in="addBotLevel"]')?.addEventListener('change', (e) => {
      this.botLevel = (e.target as HTMLSelectElement).value as BotLevel;
    });
    q('[data-act="add-bot"]')?.addEventListener('click', () => {
      void this.deps.net.addBot({ level: this.botLevel }).then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
        else this.deps.sound.play('toggle');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-remove-bot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.deps.net.removeBot(btn.dataset.removeBot);
      });
    });

    q('[data-act="save-name"]')?.addEventListener('click', () => {
      const val = q<HTMLInputElement>('[data-in="myName"]')?.value.trim();
      if (!val) return;
      store.savePrefs({ name: val });
      void this.deps.net.updatePlayer({ name: val }).then((r) => {
        if (r.ok) store.toast('Đã đổi tên', 'ok');
        else store.toast(r.error, 'err');
      });
    });

    q('[data-act="save-seed"]')?.addEventListener('click', () => {
      const val = q<HTMLInputElement>('[data-in="mySeed"]')?.value.trim();
      if (!val) return;
      store.savePrefs({ seed: val });
      void this.deps.net.updatePlayer({ clientSeedPart: val }).then((r) => {
        if (r.ok) store.toast('Đã cập nhật Client Seed', 'ok');
        else store.toast(r.error, 'err');
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-token]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tok = btn.dataset.pickToken as TokenKey;
        store.savePrefs({ token: tok });
        void this.deps.net.updatePlayer({ token: tok }).then((r) => {
          if (!r.ok) store.toast(r.error, 'err');
          else this.deps.sound.play('toggle');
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
      void this.deps.net.updatePlayer({ ready: !myReady });
    });

    q('[data-act="start-game"]')?.addEventListener('click', () => {
      void this.deps.net.startGame().then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
      });
    });

    const sendLobbyChat = () => {
      const inp = q<HTMLInputElement>('[data-lobby-chat="1"]');
      const text = inp?.value.trim();
      if (!text) return;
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
  }
}
