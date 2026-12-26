import { BOARD, formatMoney } from '../../../shared/board';
import { countBuildings, getPlayer, netWorth, ownedBy } from '../../../shared/engine';
import { verifyReveal, type RollPurpose } from '../../../shared/fair';
import type { RoomSnapshot } from '../../../shared/protocol';
import type { GameState, WinKind } from '../../../shared/types';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { store } from '../state';
import { TOKEN_META, animalAvatarSvg, copyText, esc } from './dom';
import { WardrobeController } from './wardrobeModal';

const PURPOSE_LABELS: Record<RollPurpose, string> = {
  dice: 'Xúc xắc',
  first: 'Chọn người đi đầu',
  'shuffle-chance': 'Xáo Cơ Hội',
  'shuffle-chest': 'Xáo Khí Vận',
  'start-gift': 'Quà Ô Bắt Đầu',
};

const WIN_KIND_BADGES: Record<WinKind, string> = {
  monopoly3: 'Độc Quyền 3 Nhóm Màu',
  hotels6: 'Ông Trùm Khách Sạn (6 KS)',
  beaches4: 'Chúa Đảo Bãi Biển (4/4)',
  bankrupt: 'Tỷ Phú Cuối Cùng',
  time: 'Hết Giờ – Tài Sản Cao Nhất',
};

export class ModalsView {
  private readonly wardrobe: WardrobeController;

  constructor(
    private readonly root: HTMLElement,
    private readonly net: NetClient,
    sound: SoundManager,
    onPauseBoard: (paused: boolean) => void,
  ) {
    this.wardrobe = new WardrobeController({
      net,
      sound,
      onPauseBoard,
      onClose: () => store.setModal(null),
    });
  }

  render(): void {
    const modal = store.state.modal;
    const snap = store.state.snapshot;
    if (modal !== 'wardrobe') {
      this.wardrobe.dispose();
    }
    if (!modal) {
      this.root.innerHTML = '';
      return;
    }
    switch (modal) {
      case 'wardrobe':
        this.wardrobe.mount(this.root);
        break;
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
            <h3 class="modal-title">Phím tắt & Cách chơi</h3>
            <button class="btn-icon-sm" data-modal-close>×</button>
          </div>
          <div class="modal-body">
            <div class="section-box col" style="gap:4px;">
              <strong>Luật chơi – Bản đồ 32 Tỉnh Thành Việt Nam</strong>
              <span class="muted">• Mua đất trống có thể <b>xây kèm 1–3 nhà ngay</b> (không cần đủ bộ màu).</span>
              <span class="muted">• Vào lại đất của mình để nâng tiếp lên <b>4 nhà & Khách Sạn (cấp 5)</b>.</span>
              <span class="muted">• 4 ô góc: <b>Bắt Đầu</b> (Mở Quà), <b>Nhà Tù</b>, <b>Lễ Hội</b> (×2 thuê), <b>Sân Bay</b> (bay ô bất kỳ).</span>
              <span class="muted">• <b>6 tương tác nhà đất:</b> Phá nhà (-1 cấp), Cúp điện 3 vòng (miễn thuê), Tặng / Buộc tặng nhà, Bán nhà (hạ cấp 60% / bán đứt 65%, cứu phá sản), Buộc bán giải tỏa (60%).</span>
              <span class="muted">• <b>3 cách thắng ngay:</b> Độc quyền 3 nhóm màu · 6 Khách Sạn · 4 Bãi Biển.</span>
              <span class="muted">• <b>Tự động chuyển lượt</b> sau khi xử lý xong ô đích (không cần bấm kết thúc lượt).</span>
            </div>
            <table class="data-table">
              <thead><tr><th>Phím</th><th>Chức năng</th></tr></thead>
              <tbody>
                <tr><td><span class="kbd">Space</span></td><td>Tung xúc xắc</td></tr>
                <tr><td><span class="kbd">B</span></td><td>Mua đất trống (cấp 0)</td></tr>
                <tr><td><span class="kbd">D</span></td><td>Bỏ qua</td></tr>
                <tr><td><span class="kbd">C</span></td><td>Bật/tắt nhanh Chat</td></tr>
                <tr><td><span class="kbd">E</span></td><td>Bật/tắt nhanh Biểu cảm</td></tr>
                <tr><td><span class="kbd">N</span></td><td>Đổi bài hát nền nhanh</td></tr>
                <tr><td><span class="kbd">L</span></td><td>Bật/tắt chế độ Siêu nhẹ</td></tr>
                <tr><td><span class="kbd">M</span></td><td>Tắt/bật nhanh âm thanh</td></tr>
                <tr><td><span class="kbd">F</span></td><td>Kiểm chứng Provably Fair</td></tr>
                <tr><td><span class="kbd">Esc</span></td><td>Đóng hộp thoại</td></tr>
              </tbody>
            </table>
          </div>
          <div class="modal-foot">
            <button class="btn btn-primary" data-modal-close>Rõ rồi!</button>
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
            <h3 class="modal-title">Minh bạch (Provably Fair)</h3>
            <button class="btn-icon-sm" data-modal-close>×</button>
          </div>
          <div class="modal-body">
            <div class="muted" style="font-size:12.5px;">
              Mọi lượt tung xí ngầu & xáo thẻ dùng <span class="mono">HMAC-SHA256</span>. Server cam kết
              <span class="mono">SHA-256(serverSeed)</span> trước ván và mở khoá khi hết ván để bạn tự kiểm chứng.
            </div>
            ${
              rev && verify
                ? `
                  <div class="section-box row-between" style="border-color:${verify.allOk ? 'var(--mint-edge)' : 'var(--coral-edge)'};background:${verify.allOk ? '#dcfce7' : '#fee2e2'};">
                    <strong style="color:${verify.allOk ? '#14532d' : '#7f1d1d'};">
                      ${verify.allOk ? `Chuẩn 100%! Khớp ${verify.entries.length}/${verify.entries.length} lượt.` : 'Phát hiện sai lệch dữ liệu!'}
                    </strong>
                    <span class="badge ${verify.commitOk ? 'badge-ok' : 'badge-err'}">Commit: ${verify.commitOk ? 'KHỚP' : 'LỆCH'}</span>
                  </div>
                  <div class="col" style="gap:4px;">
                    <span class="muted" style="font-size:11.5px;font-weight:800;">Commit (SHA-256)</span>
                    <div class="seed-box">${esc(rev.commit)}</div>
                    <span class="muted" style="font-size:11.5px;font-weight:800;">Server Seed (đã tiết lộ)</span>
                    <div class="seed-box">${esc(rev.serverSeed)}</div>
                    <span class="muted" style="font-size:11.5px;font-weight:800;">Client Seed</span>
                    <div class="seed-box">${esc(rev.clientSeed)}</div>
                  </div>
                  <div class="table-scroll">
                    <table class="data-table">
                      <thead><tr><th>#</th><th>Lượt</th><th>Mục đích</th><th>Kết quả</th><th>Kiểm tra</th></tr></thead>
                      <tbody>
                        ${verify.entries
                          .map((e, i) => `<tr>
                            <td class="mono">${e.nonce}</td>
                            <td>${rev.log[i]?.turn ?? '-'}</td>
                            <td>${esc(PURPOSE_LABELS[e.purpose] ?? e.purpose)}</td>
                            <td>${esc(e.label)}</td>
                            <td>${e.ok ? '<span class="text-emerald"><b>Khớp</b></span>' : '<span class="text-danger"><b>Lệch</b></span>'}</td>
                          </tr>`)
                          .join('')}
                      </tbody>
                    </table>
                  </div>
                `
                : live
                  ? `
                    <div class="section-box" style="background:#fffbeb;">
                      <strong class="text-gold">Ván đang diễn ra</strong> — Server Seed được giữ kín cho tới khi kết thúc.
                    </div>
                    <div class="col" style="gap:4px;">
                      <span class="muted" style="font-size:11.5px;font-weight:800;">Commit công khai (SHA-256)</span>
                      <div class="seed-box">${esc(live.commit)}</div>
                      <span class="muted" style="font-size:11.5px;font-weight:800;">Client Seed</span>
                      <div class="seed-box">${esc(live.clientSeed)}</div>
                      <span class="muted" style="font-size:12px;">Tổng số lượt RNG: <b>${live.count}</b></span>
                    </div>
                    <div class="table-scroll">
                      <table class="data-table">
                        <thead><tr><th>#</th><th>Lượt</th><th>Mục đích</th><th>Kết quả</th></tr></thead>
                        <tbody>
                          ${live.recent
                            .slice()
                            .reverse()
                            .map((e) => `<tr>
                              <td class="mono">${e.nonce}</td>
                              <td>${e.turn}</td>
                              <td>${esc(PURPOSE_LABELS[e.purpose] ?? e.purpose)}</td>
                              <td>${esc(e.label)}</td>
                            </tr>`)
                            .join('')}
                        </tbody>
                      </table>
                    </div>
                  `
                  : '<div class="muted">Chưa có dữ liệu Provably Fair.</div>'
            }
          </div>
          <div class="modal-foot">
            ${
              rev
                ? `<button class="btn btn-soft" data-act="reverify">Kiểm chứng lại</button>
                   <button class="btn btn-soft" data-act="copy-proof">Sao chép JSON</button>`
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
      store.toast(res.allOk ? `Khớp ${res.entries.length}/${res.entries.length} lượt!` : 'Có sai lệch!', res.allOk ? 'ok' : 'err');
      this.renderFair(snap);
    });
    this.root.querySelector('[data-act="copy-proof"]')?.addEventListener('click', () => {
      if (!rev) return;
      void copyText(JSON.stringify(rev, null, 2)).then((ok) => {
        store.toast(ok ? 'Đã copy bằng chứng JSON' : 'Không thể sao chép', ok ? 'ok' : 'warn');
      });
    });
  }

  // ============================================================== GAME OVER: TỶ PHÚ PHỐ THỊ
  private renderGameOver(snap: RoomSnapshot, game: GameState): void {
    const winner = getPlayer(game, game.winner);
    const isHost = store.isHost();
    const ranked = game.players
      .slice()
      .sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || netWorth(game, b.id) - netWorth(game, a.id));

    const winnerProps = winner ? ownedBy(game, winner.id) : [];
    const priciest = winnerProps
      .map((idx) => BOARD[idx])
      .sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0];
    const jailCount = winner
      ? game.log.filter((l) => l.kind === 'jail' && l.text.includes(winner.name) && (l.text.includes('vào tù') || l.text.includes('đưa vào tù'))).length
      : 0;
    const wm = winner ? TOKEN_META[winner.token] : null;

    this.root.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog">
          <div class="modal-head">
            <h3 class="modal-title">TỶ PHÚ PHỐ THỊ</h3>
            <button class="btn-icon-sm" data-modal-close>×</button>
          </div>
          <div class="modal-body" style="align-items:center;text-align:center;">
            ${
              winner && wm
                ? `<div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;gap:6px;">
                    <span class="badge badge-gold" style="font-size:11px;padding:3px 10px;">QUÁN QUÂN</span>
                    <div style="width:78px;height:78px;border-radius:24px;background:${wm.bg};border:3px solid #3d2e22;box-shadow:0 5px 0 ${wm.edge};display:flex;align-items:center;justify-content:center;">
                      ${animalAvatarSvg(winner.token, 62)}
                    </div>
                  </div>`
                : ''
            }
            <h2 style="margin:2px 0 0;font-family:var(--font-head);font-size:28px;color:#b45309;line-height:1.1;">
              ${winner ? `${esc(winner.name)} đăng quang!` : 'Hết ván chơi'}
            </h2>
            ${game.winKind ? `<span class="badge badge-gold" style="font-size:12.5px;padding:4px 12px;">${esc(WIN_KIND_BADGES[game.winKind])}</span>` : ''}
            <span class="muted" style="font-weight:700;">${esc(game.endReason ?? '')}</span>

            ${
              winner
                ? `<div class="winner-stats">
                    <div class="stat-tile">
                      <span class="st-val">${formatMoney(netWorth(game, winner.id))}</span>
                      <span class="st-lbl">Tổng tài sản</span>
                    </div>
                    <div class="stat-tile">
                      <span class="st-val">${priciest ? esc(priciest.name) : '—'}</span>
                      <span class="st-lbl">Đất xịn nhất</span>
                    </div>
                    <div class="stat-tile">
                      <span class="st-val">${jailCount} lần</span>
                      <span class="st-lbl">Vào khám hóng gió</span>
                    </div>
                  </div>`
                : ''
            }

            <div class="table-scroll" style="width:100%;max-height:190px;">
              <table class="data-table">
                <thead><tr><th>Hạng</th><th>Người chơi</th><th>Tiền mặt</th><th>Đất</th><th>Nhà/KS</th><th>Tổng TS</th></tr></thead>
                <tbody>
                  ${ranked
                    .map((p, idx) => {
                      const b = countBuildings(game, p.id);
                      return `<tr>
                        <td><strong>#${idx + 1}</strong></td>
                        <td><span style="color:${esc(p.color)};font-weight:800;">${esc(p.name)}</span>${p.bankrupt ? ' <span class="badge badge-err">Phá sản</span>' : ''}</td>
                        <td class="num">${formatMoney(p.money)}</td>
                        <td>${ownedBy(game, p.id).length}</td>
                        <td>${b.houses} / ${b.hotels}</td>
                        <td class="num text-gold"><strong>${formatMoney(netWorth(game, p.id))}</strong></td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>

            ${
              snap.reveal
                ? `<div class="section-box row-between" style="width:100%;background:#dcfce7;border-color:#065f46;">
                    <strong style="color:#14532d;font-size:12.5px;">Server Seed đã sẵn sàng để kiểm chứng!</strong>
                    <button class="btn btn-xs btn-emerald" data-act="open-fair">Kiểm chứng</button>
                  </div>`
                : ''
            }
          </div>
          <div class="modal-foot" style="justify-content:space-between;">
            <button class="btn btn-danger" data-act="leave">Rời bàn</button>
            <div class="row">
              <button class="btn btn-soft" data-act="open-fair">Minh bạch</button>
              ${
                isHost
                  ? `<button class="btn btn-lg btn-primary" data-act="rematch">Tái đấu ngay!</button>`
                  : `<span class="muted" style="font-size:12px;font-weight:700;">Chờ chủ bàn bấm Tái đấu...</span>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindBackdropClose();
    this.root.querySelector('[data-act="open-fair"]')?.addEventListener('click', () => store.setModal('fair'));
    this.root.querySelector('[data-act="leave"]')?.addEventListener('click', () => void this.net.leaveRoom());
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
}
