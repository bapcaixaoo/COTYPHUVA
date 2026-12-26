import { BOARD, GROUP_COLORS, formatMoney } from '../../../shared/board';
import { countBuildings, getPlayer, groupHasBuildings, netWorth, ownedBy } from '../../../shared/engine';
import { verifyReveal, type RollPurpose } from '../../../shared/fair';
import type { RoomSnapshot } from '../../../shared/protocol';
import type { GameState } from '../../../shared/types';
import type { NetClient } from '../net';
import { store } from '../state';
import { copyText, esc } from './dom';

const PURPOSE_LABELS: Record<RollPurpose, string> = {
  dice: 'Xúc xắc',
  first: 'Chọn người đi đầu',
  'shuffle-chance': 'Xáo Cơ Hội',
  'shuffle-chest': 'Xáo Khí Vận',
  'utility-dice': 'Xúc xắc Điện/Nước',
};

export class ModalsView {
  private tradeState: {
    toId: string;
    offerMoney: number;
    requestMoney: number;
    offerProps: Set<number>;
    requestProps: Set<number>;
    offerJail: number;
    requestJail: number;
  } | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly net: NetClient,
  ) {}

  render(): void {
    const modal = store.state.modal;
    const snap = store.state.snapshot;
    if (!modal) {
      this.tradeState = null;
      this.root.innerHTML = '';
      return;
    }
    switch (modal) {
      case 'help':
        this.renderHelp();
        break;
      case 'fair':
        if (snap) this.renderFair(snap);
        else this.root.innerHTML = '';
        break;
      case 'gameover':
        if (snap && snap.game) this.renderGameOver(snap, snap.game);
        else this.root.innerHTML = '';
        break;
      case 'trade':
        if (snap && snap.game) this.renderTrade(snap.game);
        else this.root.innerHTML = '';
        break;
    }
  }

  private close(): void {
    store.setModal(null);
  }

  private bindBackdropClose(): void {
    this.root.querySelector('[data-modal-backdrop]')?.addEventListener('click', (e) => {
      if (e.target === e.currentTarget) this.close();
    });
    this.root.querySelectorAll('[data-modal-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });
  }

  // ============================================================== HELP
  private renderHelp(): void {
    this.root.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog narrow">
          <div class="modal-head">
            <h3 class="modal-title">⌨️ Phím tắt & Điều khiển</h3>
            <button class="btn btn-xs btn-ghost" data-modal-close>✕</button>
          </div>
          <div class="modal-body">
            <div class="section-box col" style="gap:5px;">
              <strong>Điều khiển chuột (Bàn cờ 3D)</strong>
              <span class="muted">• Kéo chuột trái: xoay góc nhìn xung quanh bàn</span>
              <span class="muted">• Cuộn con lăn: phóng to / thu nhỏ</span>
              <span class="muted">• Kéo chuột phải: dịch chuyển bàn cờ</span>
              <span class="muted">• Nhấp vào ô đất: xem giá thuê, xây nhà, thế chấp</span>
            </div>
            <table class="data-table">
              <thead><tr><th>Phím</th><th>Chức năng</th></tr></thead>
              <tbody>
                <tr><td><span class="kbd">Space</span></td><td>Tung xúc xắc</td></tr>
                <tr><td><span class="kbd">B</span></td><td>Mua ô đất đang đứng</td></tr>
                <tr><td><span class="kbd">D</span></td><td>Bỏ qua mua / chuyển đấu giá</td></tr>
                <tr><td><span class="kbd">E</span> / <span class="kbd">Enter</span></td><td>Kết thúc lượt</td></tr>
                <tr><td><span class="kbd">T</span></td><td>Mở hộp giao dịch</td></tr>
                <tr><td><span class="kbd">1</span> <span class="kbd">2</span> <span class="kbd">3</span></td><td>Chuyển 3 góc nhìn camera</td></tr>
                <tr><td><span class="kbd">R</span></td><td>Đặt lại camera mặc định</td></tr>
                <tr><td><span class="kbd">L</span></td><td>Bật/tắt chế độ Siêu nhẹ (GPU yếu)</td></tr>
                <tr><td><span class="kbd">M</span></td><td>Bật/tắt âm thanh</td></tr>
                <tr><td><span class="kbd">F</span></td><td>Mở kiểm chứng Provably Fair</td></tr>
                <tr><td><span class="kbd">Esc</span></td><td>Đóng hộp thoại</td></tr>
              </tbody>
            </table>
          </div>
          <div class="modal-foot">
            <button class="btn btn-primary" data-modal-close>Đã hiểu</button>
          </div>
        </div>
      </div>
    `;
    this.bindBackdropClose();
  }

  // ============================================================== PROVABLY FAIR
  private renderFair(snap: RoomSnapshot): void {
    const rev = snap.reveal;
    const live = snap.game?.fair;
    const verify = rev ? verifyReveal(rev) : null;

    this.root.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog wide">
          <div class="modal-head">
            <h3 class="modal-title">🛡️ Kiểm chứng Provably Fair (HMAC-SHA256)</h3>
            <button class="btn btn-xs btn-ghost" data-modal-close>✕</button>
          </div>
          <div class="modal-body">
            <div class="muted" style="font-size:12px;">
              Mỗi lần tung xúc xắc, chọn người đi đầu và xáo thẻ đều được tính bằng
              <span class="mono">HMAC-SHA256(serverSeed, clientSeed:nonce:round)</span> với rejection sampling không lệch.
              Trước khi bắt đầu ván, máy chủ cam kết công khai <span class="mono">SHA-256(serverSeed)</span>; hết ván sẽ tiết lộ <span class="mono">serverSeed</span> để trình duyệt tự kiểm chứng.
            </div>

            ${
              rev && verify
                ? `
                  <div class="section-box row-between" style="border-color:${verify.allOk ? 'var(--emerald)' : 'var(--danger)'};background:${verify.allOk ? 'rgba(22,163,74,0.16)' : 'rgba(185,28,28,0.22)'};">
                    <strong style="font-size:13.5px;color:${verify.allOk ? '#86efac' : '#fca5a5'};">
                      ${
                        verify.allOk
                          ? `✅ Đã xác minh hợp lệ ${verify.entries.length}/${verify.entries.length} lượt rút ngẫu nhiên`
                          : '❌ Phát hiện sai lệch dữ liệu kiểm chứng!'
                      }
                    </strong>
                    <span class="badge ${verify.commitOk ? 'badge-ok' : 'badge-err'}">
                      Commit: ${verify.commitOk ? 'KHỚP' : 'LỆCH'}
                    </span>
                  </div>
                  <div class="col" style="gap:4px;">
                    <span class="muted" style="font-size:11px;">Commit (SHA-256 của Server Seed)</span>
                    <div class="seed-box">${esc(rev.commit)}</div>
                    <span class="muted" style="font-size:11px;">Server Seed (đã tiết lộ)</span>
                    <div class="seed-box">${esc(rev.serverSeed)}</div>
                    <span class="muted" style="font-size:11px;">Client Seed (phòng + người chơi)</span>
                    <div class="seed-box">${esc(rev.clientSeed)}</div>
                  </div>
                  <div class="table-scroll">
                    <table class="data-table">
                      <thead>
                        <tr><th>#</th><th>Lượt</th><th>Mục đích</th><th>Kết quả</th><th>Kiểm tra</th></tr>
                      </thead>
                      <tbody>
                        ${verify.entries
                          .map((e, i) => {
                            const raw = rev.log[i];
                            return `<tr>
                              <td class="mono">${e.nonce}</td>
                              <td>${raw?.turn ?? '-'}</td>
                              <td>${esc(PURPOSE_LABELS[e.purpose] ?? e.purpose)}</td>
                              <td>${esc(e.label)}</td>
                              <td>${e.ok ? '<span class="text-emerald">✓ Hợp lệ</span>' : '<span class="text-danger">✕ Lệch</span>'}</td>
                            </tr>`;
                          })
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                `
                : live
                  ? `
                    <div class="section-box" style="border-color:var(--info);background:rgba(56,189,248,0.1);">
                      <strong class="text-accent">⏳ Ván đấu đang diễn ra</strong> – Server Seed được giữ kín cho tới khi kết thúc ván để không ai đoán trước kết quả.
                    </div>
                    <div class="col" style="gap:4px;">
                      <span class="muted" style="font-size:11px;">Commit công khai (SHA-256)</span>
                      <div class="seed-box">${esc(live.commit)}</div>
                      <span class="muted" style="font-size:11px;">Client Seed</span>
                      <div class="seed-box">${esc(live.clientSeed)}</div>
                      <span class="muted" style="font-size:11px;">Tổng số lượt rút RNG: <strong>${live.count}</strong></span>
                    </div>
                    <div class="table-scroll">
                      <table class="data-table">
                        <thead><tr><th>#</th><th>Lượt</th><th>Mục đích</th><th>Kết quả</th></tr></thead>
                        <tbody>
                          ${live.recent
                            .slice()
                            .reverse()
                            .map(
                              (e) => `<tr>
                                <td class="mono">${e.nonce}</td>
                                <td>${e.turn}</td>
                                <td>${esc(PURPOSE_LABELS[e.purpose] ?? e.purpose)}</td>
                                <td>${esc(e.label)}</td>
                              </tr>`,
                            )
                            .join('')}
                        </tbody>
                      </table>
                    </div>
                  `
                  : '<div class="muted">Chưa có dữ liệu Provably Fair cho phòng này.</div>'
            }
          </div>
          <div class="modal-foot">
            ${
              rev
                ? `<button class="btn" data-act="reverify">🔄 Kiểm chứng lại</button>
                   <button class="btn" data-act="copy-proof">📋 Sao chép Proof JSON</button>`
                : ''
            }
            <button class="btn btn-primary" data-modal-close>Đóng</button>
          </div>
        </div>
      </div>
    `;

    this.bindBackdropClose();
    this.root.querySelector('[data-act="reverify"]')?.addEventListener('click', () => {
      if (!rev) return;
      const res = verifyReveal(rev);
      store.toast(
        res.allOk ? `Kiểm chứng lại thành công: ${res.entries.length}/${res.entries.length} lượt hợp lệ!` : 'Có sai lệch dữ liệu!',
        res.allOk ? 'ok' : 'err',
      );
      this.renderFair(snap);
    });
    this.root.querySelector('[data-act="copy-proof"]')?.addEventListener('click', () => {
      if (!rev) return;
      void copyText(JSON.stringify(rev, null, 2)).then((ok) => {
        store.toast(ok ? 'Đã sao chép bằng chứng JSON!' : 'Không thể sao chép', ok ? 'ok' : 'warn');
      });
    });
  }

  // ============================================================== GAME OVER
  private renderGameOver(snap: RoomSnapshot, game: GameState): void {
    const winner = getPlayer(game, game.winner);
    const isHost = store.isHost();
    const ranked = game.players
      .slice()
      .sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || netWorth(game, b.id) - netWorth(game, a.id));

    this.root.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog">
          <div class="modal-head">
            <h3 class="modal-title">
              <img class="ico" src="/assets/emoji/party_popper.png" alt="" />
              Kết thúc ván đấu
            </h3>
            <button class="btn btn-xs btn-ghost" data-modal-close>✕</button>
          </div>
          <div class="modal-body" style="align-items:center;text-align:center;">
            <img style="width:52px;height:52px;" src="/assets/emoji/crown.png" alt="" />
            <h2 style="margin:0;color:var(--accent);font-size:22px;">
              ${winner ? `${esc(winner.name)} chiến thắng!` : 'Hoà / Kết thúc'}
            </h2>
            <span class="muted">${esc(game.endReason ?? '')}</span>

            <div class="table-scroll" style="width:100%;max-height:220px;">
              <table class="data-table">
                <thead>
                  <tr><th>Hạng</th><th>Người chơi</th><th>Tiền mặt</th><th>Ô đất</th><th>Nhà/KS</th><th>Tổng TS</th></tr>
                </thead>
                <tbody>
                  ${ranked
                    .map((p, idx) => {
                      const b = countBuildings(game, p.id);
                      return `<tr>
                        <td><strong>#${idx + 1}</strong></td>
                        <td><span style="color:${esc(p.color)};font-weight:700;">${esc(p.name)}</span>${p.bankrupt ? ' <span class="badge badge-err">Phá sản</span>' : ''}</td>
                        <td>${formatMoney(p.money)}</td>
                        <td>${ownedBy(game, p.id).length}</td>
                        <td>${b.houses} / ${b.hotels}</td>
                        <td class="text-accent"><strong>${formatMoney(netWorth(game, p.id))}</strong></td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>

            ${
              snap.reveal
                ? `<div class="section-box row-between" style="width:100%;border-color:var(--emerald);background:rgba(22,163,74,0.14);">
                    <span class="text-emerald" style="font-weight:700;">🛡️ Server Seed đã sẵn sàng để kiểm chứng công bằng</span>
                    <button class="btn btn-xs btn-emerald" data-act="open-fair">Kiểm chứng ngay</button>
                  </div>`
                : ''
            }
          </div>
          <div class="modal-foot" style="justify-content:space-between;">
            <button class="btn btn-danger" data-act="leave">Rời phòng</button>
            <div class="row">
              <button class="btn" data-act="open-fair">🛡️ Kiểm chứng Provably Fair</button>
              ${
                isHost
                  ? `<button class="btn btn-primary" data-act="rematch">🔄 Chơi lại (Rematch)</button>`
                  : `<span class="muted" style="font-size:12px;">Đang chờ chủ phòng bấm Chơi lại...</span>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindBackdropClose();
    this.root.querySelector('[data-act="open-fair"]')?.addEventListener('click', () => {
      store.setModal('fair');
    });
    this.root.querySelector('[data-act="leave"]')?.addEventListener('click', () => {
      void this.net.leaveRoom();
    });
    this.root.querySelector('[data-act="rematch"]')?.addEventListener('click', () => {
      void this.net.rematch().then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
        else {
          store.state.modal = null;
          store.state.gameOverOpenedFor = null;
        }
      });
    });
  }

  // ============================================================== TRADE
  private renderTrade(game: GameState): void {
    const myId = store.myPlayerId();
    const me = myId ? getPlayer(game, myId) ?? null : null;
    if (!me || me.bankrupt) {
      this.close();
      return;
    }
    const opponents = game.players.filter((p) => p.id !== me.id && !p.bankrupt);
    if (opponents.length === 0) {
      this.close();
      return;
    }

    if (!this.tradeState || !opponents.some((o) => o.id === this.tradeState!.toId)) {
      const preferred = store.state.tradeTargetId;
      const toId = opponents.some((o) => o.id === preferred) ? preferred! : opponents[0].id;
      this.tradeState = {
        toId,
        offerMoney: 0,
        requestMoney: 0,
        offerProps: new Set(),
        requestProps: new Set(),
        offerJail: 0,
        requestJail: 0,
      };
    }

    const ts = this.tradeState;
    const target = opponents.find((o) => o.id === ts.toId)!;
    const myProps = ownedBy(game, me.id);
    const targetProps = ownedBy(game, target.id);

    const renderPropChecks = (props: number[], selected: Set<number>, side: 'offer' | 'request') => {
      if (props.length === 0) return '<span class="muted" style="font-size:11.5px;">Không có ô đất nào</span>';
      return props
        .map((idx) => {
          const c = BOARD[idx];
          const blocked = groupHasBuildings(game, c.group);
          const checked = selected.has(idx);
          const color = c.group ? GROUP_COLORS[c.group] : '#64748b';
          return `
            <label class="trade-prop-item ${blocked ? 'disabled' : ''}" title="${blocked ? 'Phải bán hết nhà trong bộ màu trước khi giao dịch' : ''}">
              <input type="checkbox" data-tprop="${side}:${idx}" ${checked ? 'checked' : ''} ${blocked ? 'disabled' : ''} />
              <span style="width:8px;height:8px;border-radius:2px;background:${color};flex-shrink:0;"></span>
              <span class="grow ellipsis">${esc(c.name)}</span>
              <span class="muted">${formatMoney(c.price ?? 0)}</span>
            </label>
          `;
        })
        .join('');
    };

    this.root.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog">
          <div class="modal-head">
            <h3 class="modal-title">🤝 Đề nghị giao dịch</h3>
            <button class="btn btn-xs btn-ghost" data-modal-close>✕</button>
          </div>
          <div class="modal-body">
            <label class="field">
              <span>Chọn đối tác</span>
              <select data-in="tradeTarget">
                ${opponents
                  .map((o) => `<option value="${esc(o.id)}" ${o.id === ts.toId ? 'selected' : ''}>${esc(o.name)} (${formatMoney(o.money)})</option>`)
                  .join('')}
              </select>
            </label>

            <div class="trade-cols">
              <div class="section-box col" style="gap:6px;">
                <strong style="color:${esc(me.color)}">Bạn đưa ra</strong>
                <label class="field">
                  <span>Tiền mặt (tối đa ${formatMoney(me.money)})</span>
                  <input type="number" min="0" max="${me.money}" step="10" data-tmoney="offer" value="${ts.offerMoney}" />
                </label>
                ${
                  me.jailCards.length > 0
                    ? `<label class="field">
                        <span>Thẻ ra tù (tối đa ${me.jailCards.length})</span>
                        <input type="number" min="0" max="${me.jailCards.length}" data-tjail="offer" value="${ts.offerJail}" />
                      </label>`
                    : ''
                }
                <div class="trade-prop-list">${renderPropChecks(myProps, ts.offerProps, 'offer')}</div>
              </div>

              <div class="section-box col" style="gap:6px;">
                <strong style="color:${esc(target.color)}">Bạn muốn nhận từ ${esc(target.name)}</strong>
                <label class="field">
                  <span>Tiền mặt (tối đa ${formatMoney(target.money)})</span>
                  <input type="number" min="0" max="${target.money}" step="10" data-tmoney="request" value="${ts.requestMoney}" />
                </label>
                ${
                  target.jailCards.length > 0
                    ? `<label class="field">
                        <span>Thẻ ra tù (tối đa ${target.jailCards.length})</span>
                        <input type="number" min="0" max="${target.jailCards.length}" data-tjail="request" value="${ts.requestJail}" />
                      </label>`
                    : ''
                }
                <div class="trade-prop-list">${renderPropChecks(targetProps, ts.requestProps, 'request')}</div>
              </div>
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" data-modal-close>Huỷ</button>
            <button class="btn btn-primary" data-act="submit-trade">Gửi đề nghị</button>
          </div>
        </div>
      </div>
    `;

    this.bindBackdropClose();
    this.root.querySelector<HTMLSelectElement>('[data-in="tradeTarget"]')?.addEventListener('change', (e) => {
      if (!this.tradeState) return;
      this.tradeState.toId = (e.target as HTMLSelectElement).value;
      this.tradeState.requestProps.clear();
      this.tradeState.requestMoney = 0;
      this.tradeState.requestJail = 0;
      this.renderTrade(game);
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-tmoney]').forEach((inp) => {
      inp.addEventListener('input', () => {
        if (!this.tradeState) return;
        const val = Math.max(0, Math.floor(Number(inp.value) || 0));
        if (inp.dataset.tmoney === 'offer') this.tradeState.offerMoney = val;
        else this.tradeState.requestMoney = val;
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-tjail]').forEach((inp) => {
      inp.addEventListener('input', () => {
        if (!this.tradeState) return;
        const val = Math.max(0, Math.floor(Number(inp.value) || 0));
        if (inp.dataset.tjail === 'offer') this.tradeState.offerJail = val;
        else this.tradeState.requestJail = val;
      });
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-tprop]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (!this.tradeState) return;
        const [side, rawIdx] = (chk.dataset.tprop ?? '').split(':');
        const idx = Number(rawIdx);
        const set = side === 'offer' ? this.tradeState.offerProps : this.tradeState.requestProps;
        if (chk.checked) set.add(idx);
        else set.delete(idx);
      });
    });
    this.root.querySelector('[data-act="submit-trade"]')?.addEventListener('click', () => {
      if (!this.tradeState) return;
      const cur = this.tradeState;
      void this.net
        .sendAction({
          type: 'proposeTrade',
          to: cur.toId,
          offer: {
            money: cur.offerMoney,
            props: Array.from(cur.offerProps),
            jailCards: cur.offerJail,
          },
          request: {
            money: cur.requestMoney,
            props: Array.from(cur.requestProps),
            jailCards: cur.requestJail,
          },
        })
        .then((r) => {
          if (!r.ok) store.toast(r.error, 'err');
          else {
            store.toast('Đã gửi đề nghị giao dịch!', 'ok');
            this.close();
          }
        });
    });
  }
}
