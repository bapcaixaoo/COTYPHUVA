import { BOARD, formatMoney } from '../../../shared/board';
import { countBuildings, getPlayer, netWorth, ownedBy, winProgress } from '../../../shared/engine';
import type { RoomSnapshot } from '../../../shared/protocol';
import type { GameState, WinKind } from '../../../shared/types';
import type { NetClient } from '../net';
import type { SoundManager } from '../sound';
import { store } from '../state';
import { TOKEN_META, animalAvatarSvg, esc } from './dom';
import { WardrobeController } from './wardrobeModal';

const WIN_KIND_BADGES: Record<WinKind, string> = {
  monopoly3: 'Độc Quyền 3 Nhóm Màu',
  hotels6: 'Ông Trùm 6 Khách Sạn',
  beaches4: 'Chúa Đảo 4 Bãi Biển',
  bankrupt: 'Tỷ Phú Độc Tôn',
  time: 'Tỷ Phú Độc Tôn',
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
              <span class="muted">• <b>Bố cục 32 ô:</b> 4 cạnh, mỗi cạnh đúng <b>2 nhóm màu</b> (tổng 8 nhóm màu: nhóm 2 nhà & nhóm 3 nhà) và <b>4 Bãi Biển</b>.</span>
              <span class="muted">• Mới mua đất trống có thể <b>cắm cọc cờ (cấp 0)</b> hoặc kèm tối đa <b>1 nhà</b>; mỗi lần ghé nhà mình nâng tối đa <b>+1 cấp</b>.</span>
              <span class="muted">• Giá bán nhà/đất (chủ động hoặc thanh lý trả nợ/thuế) hoàn lại <b>95% tổng giá trị căn nhà</b>.</span>
              <span class="muted">• Toàn bàn chỉ có <b>1 ô Thuế VIP</b>: nộp <b>10% tổng giá trị nhà thường</b> (không tính 4 Bãi Biển).</span>
              <span class="muted">• <b>4 Bãi Biển miễn nhiễm hoàn toàn</b> với mọi hiệu ứng phá nhà, giáng cấp, buộc bán hay buộc tặng.</span>
              <span class="muted">• 4 ô góc: <b>Bắt Đầu</b> (Mở Quà), <b>Nhà Tù</b>, <b>Lễ Hội</b> (×2 thuê), <b>Sân Bay</b> (bay ô bất kỳ).</span>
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

  // ============================================================== GAME OVER: BẢNG VINH DANH
  private renderGameOver(_snap: RoomSnapshot, game: GameState): void {
    const winner = getPlayer(game, game.winner);
    const isHost = store.isHost();
    const ranked = game.players
      .slice()
      .sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || netWorth(game, b.id) - netWorth(game, a.id));

    const winnerProg = winner ? winProgress(game, winner.id) : null;
    const wm = winner ? TOKEN_META[winner.token] : null;
    const second = ranked[1] ?? null;
    const secondMeta = second ? TOKEN_META[second.token] : null;

    this.root.innerHTML = `
      <div class="overlay-backdrop" data-modal-backdrop>
        <div class="modal-dialog gameover-dialog">
          <div class="modal-head">
            <h3 class="modal-title">BẢNG VINH DANH</h3>
            <button class="btn-icon-sm" data-modal-close>×</button>
          </div>
          <div class="modal-body" style="align-items:center;text-align:center;">
            ${
              winner && wm
                ? `<div class="podium-stage">
                    ${
                      second && secondMeta
                        ? `<div class="podium-col rank-2">
                            <div class="podium-avatar sm" style="background:${secondMeta.bg};border-color:${esc(second.color)};">${animalAvatarSvg(second.token, 36)}</div>
                            <span class="podium-name ellipsis">${esc(second.name)}</span>
                            <div class="podium-block b2">#2</div>
                          </div>`
                        : ''
                    }
                    <div class="podium-col rank-1">
                      <span class="badge badge-gold" style="font-size:11px;padding:3px 10px;">QUÁN QUÂN</span>
                      <div class="podium-avatar lg" style="background:${wm.bg};border-color:${esc(winner.color)};box-shadow:0 0 22px ${esc(winner.color)}66, 0 5px 0 ${wm.edge};">
                        ${animalAvatarSvg(winner.token, 56)}
                      </div>
                      <span class="podium-name ellipsis" style="color:${esc(winner.color)};font-size:16px;">${esc(winner.name)}</span>
                      <div class="podium-block b1">#1</div>
                    </div>
                  </div>`
                : ''
            }
            ${game.winKind ? `<span class="badge badge-gold" style="font-size:13px;padding:4px 14px;">${esc(WIN_KIND_BADGES[game.winKind])}</span>` : ''}
            <span class="muted" style="font-weight:700;">${esc(game.endReason ?? '')}</span>

            ${
              winner && winnerProg
                ? `<div class="winner-stats">
                    <div class="stat-tile">
                      <span class="st-val">${formatMoney(netWorth(game, winner.id))}</span>
                      <span class="st-lbl">Tổng tài sản</span>
                    </div>
                    <div class="stat-tile">
                      <span class="st-val">${winnerProg.hotels} KS · ${ownedBy(game, winner.id).length} đất</span>
                      <span class="st-lbl">Cơ ngơi</span>
                    </div>
                    <div class="stat-tile">
                      <span class="st-val">${winnerProg.beaches} / 4</span>
                      <span class="st-lbl">Bãi Biển</span>
                    </div>
                  </div>`
                : ''
            }

            <div class="table-scroll" style="width:100%;max-height:190px;">
              <table class="data-table">
                <thead><tr><th>Hạng</th><th>Người chơi</th><th>Tiền mặt</th><th>Đất</th><th>KS</th><th>Biển</th><th>Tổng TS</th></tr></thead>
                <tbody>
                  ${ranked
                    .map((p, idx) => {
                      const b = countBuildings(game, p.id);
                      const prg = winProgress(game, p.id);
                      return `<tr>
                        <td><strong>#${idx + 1}</strong></td>
                        <td><span style="color:${esc(p.color)};font-weight:800;">${esc(p.name)}</span>${p.bankrupt ? ' <span class="badge badge-err">Phá sản</span>' : ''}</td>
                        <td class="num">${formatMoney(p.money)}</td>
                        <td>${ownedBy(game, p.id).length}</td>
                        <td>${b.hotels}</td>
                        <td>${prg.beaches}</td>
                        <td class="num text-gold"><strong>${formatMoney(netWorth(game, p.id))}</strong></td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
          </div>
          <div class="modal-foot" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <button class="btn btn-soft" data-act="back-lobby">Về phòng chờ</button>
            <div class="row" style="gap:8px;">
              ${
                isHost
                  ? `<button class="btn btn-lg btn-primary" data-act="rematch">Tái đấu ngay</button>`
                  : `<span class="muted" style="font-size:12px;font-weight:700;">Chờ chủ bàn tái đấu...</span>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindBackdropClose();
    this.root.querySelector('[data-act="back-lobby"]')?.addEventListener('click', () => {
      if (isHost) {
        void this.net.rematch(false).then((r) => {
          if (!r.ok) store.toast(r.error, 'err');
          else {
            store.state.modal = null;
            store.state.gameOverOpenedFor = null;
          }
        });
      } else {
        void this.net.leaveRoom();
      }
    });
    this.root.querySelector('[data-act="rematch"]')?.addEventListener('click', () => {
      void this.net.rematch(true).then((r) => {
        if (!r.ok) store.toast(r.error, 'err');
        else {
          store.state.modal = null;
          store.state.gameOverOpenedFor = null;
        }
      });
    });
  }
}
