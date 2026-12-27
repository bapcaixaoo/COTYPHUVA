// Vẽ CanvasTexture độ nét cao cho bàn cờ Hình Thoi Isometric 45° (32 ô Tỉnh Thành Việt Nam & 4 Bãi Biển)
// - Đợi document.fonts.ready + nạp rõ weight 800/900 của Baloo 2 & Be Vietnam Pro trước khi vẽ
// - 4 ô góc và bản đồ Việt Nam trung tâm xoay bù -45° để hiển thị nằm ngang 100% xuôi mắt
// - Chữ dày đậm sắc nét, dải màu nhóm bo góc ở mép trong, khoảng giữa để trống đặt nhà/bãi biển
import * as THREE from 'three';
import { BOARD, GROUP_COLORS, formatMoney, type Cell } from '../../../shared/board';

const FONT_HEAD = "'Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif";
const FONT_BODY = "'Be Vietnam Pro', 'Baloo 2', system-ui, sans-serif";

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class TextureLibrary {
  readonly textures: THREE.CanvasTexture[] = [];
  private readonly tileCache = new Map<string, THREE.CanvasTexture>();
  private readonly badgeCache = new Map<string, THREE.CanvasTexture>();

  async preloadAssets(): Promise<void> {
    if (typeof document !== 'undefined' && document.fonts) {
      await Promise.race([
        Promise.all([
          document.fonts.ready,
          document.fonts.load(`800 64px 'Baloo 2'`),
          document.fonts.load(`900 56px 'Be Vietnam Pro'`),
          document.fonts.load(`800 40px 'Be Vietnam Pro'`),
        ]).catch(() => undefined),
        new Promise((r) => window.setTimeout(r, 2000)),
      ]);
    }
  }

  private register(canvas: HTMLCanvasElement, anisotropy = 4): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  setAnisotropy(anisotropy: number): void {
    for (const tex of this.tileCache.values()) {
      tex.anisotropy = anisotropy;
      tex.needsUpdate = true;
    }
  }

  /** Vẽ hoặc lấy lại texture huy hiệu cấp nhà / cúp điện từ cache */
  createBadgeTexture(label: string, bg: string, border: string, textColor = '#ffffff'): THREE.CanvasTexture {
    const key = `${label}|${bg}|${border}|${textColor}`;
    const hit = this.badgeCache.get(key);
    if (hit) return hit;

    const W = 256;
    const H = 96;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    drawRoundedRect(ctx, 10, 10, W - 20, H - 20, 38);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = border;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 46px ${FONT_HEAD}`;
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.52)';
    ctx.strokeText(label, W / 2, H / 2 + 2);
    ctx.fillStyle = textColor;
    ctx.fillText(label, W / 2, H / 2 + 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.badgeCache.set(key, tex);
    this.textures.push(tex);
    return tex;
  }

  /** Huy hiệu nổi cực rõ trên nóc nhà Lễ Hội:  x2 LỄ HỘI  */
  createFestivalBadgeTexture(forceRedraw = false): THREE.CanvasTexture {
    const key = 'festival-x2-badge-v2';
    const hit = this.badgeCache.get(key);
    if (hit && !forceRedraw) return hit;
    if (hit && forceRedraw) {
      hit.dispose();
      const idx = this.textures.indexOf(hit);
      if (idx >= 0) this.textures.splice(idx, 1);
      this.badgeCache.delete(key);
    }

    const W = 384;
    const H = 104;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    drawRoundedRect(ctx, 8, 8, W - 16, H - 16, 44);
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#dc2626');
    bg.addColorStop(0.5, '#ea580c');
    bg.addColorStop(1, '#d97706');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#fef08a';
    ctx.stroke();

    // Inner bright rim
    drawRoundedRect(ctx, 18, 18, W - 36, H - 36, 36);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 52px ${FONT_HEAD}`;
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#451a03';
    ctx.strokeText('x2 LỄ HỘI', W / 2, H / 2 + 2);
    ctx.fillStyle = '#fef9c3';
    ctx.fillText('x2 LỄ HỘI', W / 2, H / 2 + 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.badgeCache.set(key, tex);
    this.textures.push(tex);
    return tex;
  }

  private drawBeachPattern(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    ownerColor?: string | null,
  ): void {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#bae6fd');
    bg.addColorStop(0.45, '#e0f2fe');
    bg.addColorStop(0.75, '#fef9c3');
    bg.addColorStop(1, '#fde68a');
    ctx.fillStyle = bg;
    ctx.fillRect(16, 16, W - 32, H - 32);

    // Sân tròn cát vàng & sóng xanh ngay chính giữa ô — khi có chủ, nhuộm màu viền điểm nhấn & biểu tượng dù biển theo màu chủ sở hữu
    const cy = Math.round(H * 0.5);
    const radius = Math.round(W * 0.34);
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, cy, radius, 0, Math.PI * 2);
    const sea = ctx.createRadialGradient(W / 2, cy, 32, W / 2, cy, radius);
    sea.addColorStop(0, '#fffbeb');
    sea.addColorStop(0.58, '#fef3c7');
    sea.addColorStop(0.82, '#7dd3fc');
    sea.addColorStop(1, '#0284c7');
    ctx.fillStyle = sea;
    ctx.fill();
    ctx.lineWidth = ownerColor ? 22 : 10;
    ctx.strokeStyle = ownerColor ?? 'rgba(255,255,255,0.9)';
    ctx.stroke();

    if (ownerColor) {
      // Vòng nhấn sáng mảnh bên trong viền màu chủ sở hữu
      ctx.beginPath();
      ctx.arc(W / 2, cy, radius - 14, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.stroke();

      // Dải cờ/dù bãi biển cách điệu mang màu chủ sở hữu ở mép trên ô biển
      drawRoundedRect(ctx, 48, 34, W - 96, 84, 42);
      ctx.fillStyle = ownerColor;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#1f1610';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 44px ${FONT_BODY}`;
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(0,0,0,0.36)';
      ctx.strokeText('BÃI BIỂN · ĐÃ SỞ HỮU', W / 2, 78);
      ctx.fillText('BÃI BIỂN · ĐÃ SỞ HỮU', W / 2, 78);
    }
    ctx.restore();
  }

  /** Vẽ tên tỉnh/ô ngay chính GIỮA ô, mỗi dòng 1 từ (trừ TP.HCM giữ 1 dòng), chữ siêu to rõ để khi xây nhà sẽ đè lên */
  private drawCenteredWordPerLine(
    ctx: CanvasRenderingContext2D,
    W: number,
    centerY: number,
    name: string,
    maxWidth = W - 76,
    color = '#090603',
  ): void {
    const trimmed = name.trim();
    const lines = trimmed === 'TP.HCM' ? ['TP.HCM'] : trimmed.split(/\s+/).filter(Boolean);
    let fontSize = lines.length === 1 ? 156 : lines.length === 2 ? 142 : 112;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // Thu cỡ chữ nhẹ nếu có từ dài vượt bề ngang ô
    while (fontSize > 78) {
      ctx.font = `900 ${fontSize}px ${FONT_BODY}`;
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if (widest <= maxWidth) break;
      fontSize -= 6;
    }

    ctx.font = `900 ${fontSize}px ${FONT_BODY}`;
    const lineH = fontSize * 1.06;
    const totalH = (lines.length - 1) * lineH;
    const startY = centerY - totalH / 2;

    lines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      ctx.lineWidth = 22;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(line, W / 2, ly);
      ctx.fillStyle = color;
      ctx.fillText(line, W / 2, ly);
    });
  }

  /** Vẽ pill giá tiền / nhãn phụ nằm gọn ở mép ngoài ô */
  private drawOuterPricePill(
    ctx: CanvasRenderingContext2D,
    W: number,
    pillY: number,
    text: string,
    pillBg: string,
    pillBorder: string,
    fontSize = 72,
  ): void {
    const pillW = 456;
    const pillH = 112;
    drawRoundedRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, 56);
    ctx.fillStyle = pillBg;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = pillBorder;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${fontSize}px ${FONT_BODY}`;
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0,0,0,0.42)';
    ctx.strokeText(text, W / 2, pillY + pillH / 2 + 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, W / 2, pillY + pillH / 2 + 2);
  }

  /** Vẽ hoặc lấy texture đã cache cho 1 ô (768×960 thường, 768×768 góc — siêu nét chuẩn in ấn ở góc lài 32°) */
  createTileTexture(
    cell: Cell,
    anisotropy = 8,
    forceRedraw = false,
    ownerColor?: string | null,
  ): THREE.CanvasTexture {
    const cacheKey = `${cell.index}|${ownerColor ?? ''}`;
    if (!forceRedraw) {
      const cached = this.tileCache.get(cacheKey);
      if (cached) {
        cached.anisotropy = anisotropy;
        return cached;
      }
    }

    const isCorner = cell.index % 8 === 0;
    const W = 768;
    const H = isCorner ? 768 : 960;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Bàn cờ xoay -45°:
    // - Cạnh 1..7 (dưới-trái) & 25..31 (dưới-phải): flipReadable = false
    // - Cạnh 9..15 (trên-trái) & 17..23 (trên-phải): flipReadable = true
    const flipReadable = (cell.index >= 9 && cell.index <= 15) || (cell.index >= 17 && cell.index <= 23);

    // Nền trắng kem tinh khiết sạch sắc nét
    ctx.fillStyle = isCorner ? '#fffaf0' : '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1f1610';
    ctx.lineWidth = 20;
    ctx.strokeRect(10, 10, W - 20, H - 20);

    if (isCorner) {
      const theme: Record<string, { bg: string; accent: string; title: string; sub: string }> = {
        start: { bg: '#dcfce7', accent: '#15803d', title: 'XUẤT PHÁT', sub: '+200K · QUÀ' },
        jail: { bg: '#ffe4e6', accent: '#be123c', title: 'NHÀ TÙ', sub: 'GIỮ 3 LƯỢT' },
        festival: { bg: '#fef3c7', accent: '#b45309', title: 'LỄ HỘI', sub: '×2 THUÊ' },
        airport: { bg: '#e0f2fe', accent: '#0369a1', title: 'SÂN BAY', sub: 'BAY TỰ DO' },
      };
      const t = theme[cell.type] ?? theme.start;
      if (cell.type === 'festival') {
        const festGrad = ctx.createRadialGradient(W / 2, H / 2, 24, W / 2, H / 2, W * 0.72);
        festGrad.addColorStop(0, '#fef9c3');
        festGrad.addColorStop(0.38, '#fde047');
        festGrad.addColorStop(0.7, '#fb923c');
        festGrad.addColorStop(1, '#ec4899');
        ctx.fillStyle = festGrad;
        ctx.fillRect(20, 20, W - 40, H - 40);

        // Tia sáng sunburst đa sắc tỏa ra từ tâm ô Lễ Hội
        const rayColors = [
          'rgba(255,255,255,0.45)',
          'rgba(250,204,21,0.35)',
          'rgba(244,114,182,0.38)',
          'rgba(56,189,248,0.34)',
          'rgba(167,139,250,0.36)',
        ];
        const rayCount = 16;
        for (let r = 0; r < rayCount; r++) {
          const a0 = (r / rayCount) * Math.PI * 2;
          const a1 = ((r + 0.6) / rayCount) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(W / 2, H / 2);
          ctx.arc(W / 2, H / 2, W * 0.74, a0, a1);
          ctx.closePath();
          ctx.fillStyle = rayColors[r % rayColors.length];
          ctx.fill();
        }

        // Các chấm đèn màu dọc viền khung lễ hội
        const dotColors = ['#fef08a', '#f472b6', '#38bdf8', '#4ade80', '#fb923c', '#c084fc'];
        for (let d = 0; d < 8; d++) {
          const pos = 74 + d * ((W - 148) / 7);
          const col = dotColors[d % dotColors.length];
          ctx.fillStyle = col;
          for (const [dx, dy] of [
            [pos, 46],
            [pos, H - 46],
            [46, pos],
            [W - 46, pos],
          ]) {
            ctx.beginPath();
            ctx.arc(dx, dy, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
          }
        }
      } else {
        ctx.fillStyle = t.bg;
        ctx.fillRect(20, 20, W - 40, H - 40);
      }
      ctx.strokeStyle = t.accent;
      ctx.lineWidth = 26;
      ctx.strokeRect(38, 38, W - 76, H - 76);

      // Xoay bù +45° để chữ 4 ô góc nằm ngang 100%, bệ tròn ở giữa dành cho asset 3D đặt ngay tâm ô
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-Math.PI / 4);
      ctx.translate(-W / 2, -H / 2);

      // Vòng bệ trang trí sáng ở tâm
      ctx.beginPath();
      ctx.arc(W / 2, 268, 166, 0, Math.PI * 2);
      ctx.fillStyle = cell.type === 'festival' ? 'rgba(255, 251, 235, 0.92)' : 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
      ctx.lineWidth = cell.type === 'festival' ? 16 : 12;
      ctx.strokeStyle = cell.type === 'festival' ? '#ec4899' : t.accent;
      ctx.stroke();

      // Nhãn góc dạng pill đậm tương phản cực cao phía trước chân công trình
      const pillW = cell.type === 'start' ? 600 : 528;
      const pillH = 110;
      drawRoundedRect(ctx, W / 2 - pillW / 2, 506, pillW, pillH, 55);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = t.accent;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${cell.type === 'start' ? 86 : 96}px ${FONT_BODY}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t.title, W / 2, 562);

      drawRoundedRect(ctx, 156, 626, W - 312, 74, 37);
      ctx.fillStyle = t.accent;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 46px ${FONT_BODY}`;
      ctx.fillText(t.sub, W / 2, 665);
      ctx.restore();
    } else {
      ctx.save();
      if (flipReadable) {
        ctx.translate(W / 2, H / 2);
        ctx.rotate(Math.PI);
        ctx.translate(-W / 2, -H / 2);
      }

      if (cell.type === 'property' && cell.group) {
        const bandH = 110;
        const bandY = flipReadable ? H - 30 - bandH : 30;
        const bandColor = GROUP_COLORS[cell.group];

        // Dải màu nhóm bo góc ở mép trong
        drawRoundedRect(ctx, 30, bandY, W - 60, bandH, 36);
        ctx.fillStyle = bandColor;
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#1e1610';
        ctx.stroke();

        // Highlight bóng nhẹ trên dải màu
        drawRoundedRect(ctx, 44, bandY + 10, W - 88, 26, 13);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fill();

        // Nhãn vùng miền đậm nét
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 52px ${FONT_BODY}`;
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.strokeText(cell.sub?.toUpperCase() ?? '', W / 2, bandY + bandH / 2 + 2);
        ctx.fillText(cell.sub?.toUpperCase() ?? '', W / 2, bandY + bandH / 2 + 2);

        // Nền giữa ô sạch đẹp — Tên tỉnh nằm NGAY CHÍNH GIỮA Ô (mỗi dòng 1 từ, xây nhà sẽ đè lên)
        const lotY = flipReadable ? 168 : 162;
        const lotH = H - 332;
        ctx.fillStyle = '#f8f3e9';
        drawRoundedRect(ctx, 46, lotY, W - 92, lotH, 36);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 96, 72, 0.24)';
        ctx.lineWidth = 7;
        ctx.stroke();

        this.drawCenteredWordPerLine(ctx, W, H * 0.5, cell.name, W - 96, '#090603');

        // Giá tiền gọn ở mép ngoài ô
        if (cell.price) {
          this.drawOuterPricePill(
            ctx,
            W,
            flipReadable ? 34 : H - 146,
            formatMoney(cell.price),
            '#0f766e',
            '#064e3b',
          );
        }
      } else if (cell.type === 'beach') {
        this.drawBeachPattern(ctx, W, H, ownerColor);
        this.drawCenteredWordPerLine(ctx, W, H * 0.5, cell.name, W - 92, '#0c4a6e');
        this.drawOuterPricePill(
          ctx,
          W,
          flipReadable ? 34 : H - 146,
          formatMoney(cell.price ?? 200),
          ownerColor ?? '#0284c7',
          ownerColor ? '#1f1610' : '#075985',
        );
      } else {
        const tintMap: Record<string, string> = {
          chance: '#fef3c7',
          chest: '#e0f2fe',
          tax: '#ffe4e6',
        };
        const accentMap: Record<string, { bg: string; border: string; badge: string; tag: string }> = {
          chance: { bg: '#d97706', border: '#92400e', badge: '?', tag: 'RÚT THẺ' },
          chest: { bg: '#0284c7', border: '#075985', badge: 'QUÀ', tag: 'MAY MẮN' },
          tax: { bg: '#dc2626', border: '#7f1d1d', badge: '%', tag: '10% NHÀ' },
        };
        const cfg = accentMap[cell.type] ?? accentMap.chance;

        ctx.fillStyle = tintMap[cell.type] ?? '#ffffff';
        ctx.fillRect(20, 20, W - 40, H - 40);

        // Huy hiệu đồ họa hình học gọn ở mép trong (không dùng ảnh emoji PNG)
        const emblemY = flipReadable ? H - 140 : 32;
        const emblemW = 240;
        const emblemH = 108;
        drawRoundedRect(ctx, W / 2 - emblemW / 2, emblemY, emblemW, emblemH, 32);
        ctx.fillStyle = cfg.bg;
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.strokeStyle = cfg.border;
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${cfg.badge.length > 1 ? 58 : 78}px ${FONT_HEAD}`;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(cfg.badge, W / 2, emblemY + emblemH / 2 + 2);

        // Tên ô ngay chính giữa ô, mỗi dòng 1 từ
        this.drawCenteredWordPerLine(ctx, W, H * 0.5, cell.name, W - 92, cfg.border);

        // Pill nhãn phụ / số tiền thuế ở mép ngoài
        this.drawOuterPricePill(
          ctx,
          W,
          flipReadable ? 34 : H - 146,
          cfg.tag,
          cfg.bg,
          cfg.border,
          cfg.tag.length > 6 ? 56 : 70,
        );
      }
      ctx.restore();
    }

    const existing = this.tileCache.get(cacheKey);
    if (existing) existing.dispose();
    const tex = this.register(canvas, anisotropy);
    this.tileCache.set(cacheKey, tex);
    return tex;
  }

  /** Nền Quảng Trường & Đường Phố Thành Phố 3D (1536×1536) — lát gạch đá sáng, cỏ công viên nhiều sắc độ, bóng AO nhẹ & mosaic vòng xoay */
  createCenterTexture(anisotropy = 8): THREE.CanvasTexture {
    const S = 1536;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    // Nền vỉa hè đá kem sáng sạch đẹp + vân gạch lát mờ
    ctx.fillStyle = '#f8f4ea';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 2;
    for (let g = 0; g < S; g += 48) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g, S);
      ctx.moveTo(0, g);
      ctx.lineTo(S, g);
      ctx.stroke();
    }

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 24;
    ctx.strokeRect(12, 12, S - 24, S - 24);

    // 4 khối khu phố/công viên bo góc có bóng đổ tiếp xúc (AO) & cỏ nhiều sắc độ
    const pad = 62;
    const roadHalf = 110;
    const quadSize = S / 2 - pad - roadHalf;
    const quads: Array<{ x: number; y: number; fill: string; innerA: string; innerB: string }> = [
      { x: pad, y: pad, fill: '#e2e8f0', innerA: '#bbf7d0', innerB: '#86efac' },
      { x: S / 2 + roadHalf, y: pad, fill: '#e2e8f0', innerA: '#fef9c3', innerB: '#fde68a' },
      { x: pad, y: S / 2 + roadHalf, fill: '#e2e8f0', innerA: '#d9f99d', innerB: '#bef264' },
      { x: S / 2 + roadHalf, y: S / 2 + roadHalf, fill: '#e2e8f0', innerA: '#a7f3d0', innerB: '#6ee7b7' },
    ];
    for (const q of quads) {
      // Bóng mềm tiếp xúc dưới vỉa hè khu phố
      drawRoundedRect(ctx, q.x + 8, q.y + 10, quadSize, quadSize, 62);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.1)';
      ctx.fill();

      drawRoundedRect(ctx, q.x, q.y, quadSize, quadSize, 62);
      ctx.fillStyle = q.fill;
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();

      const grad = ctx.createLinearGradient(q.x, q.y, q.x + quadSize, q.y + quadSize);
      grad.addColorStop(0, q.innerA);
      grad.addColorStop(1, q.innerB);
      drawRoundedRect(ctx, q.x + 32, q.y + 32, quadSize - 64, quadSize - 64, 44);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.stroke();
    }

    // Đại lộ hình dấu + màu nhựa đường xám xanh đậm sạch
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, S / 2 - roadHalf, S, roadHalf * 2);
    ctx.fillRect(S / 2 - roadHalf, 0, roadHalf * 2, S);

    // Lề đường trắng mảnh 2 bên đại lộ
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, S / 2 - roadHalf, S, 10);
    ctx.fillRect(0, S / 2 + roadHalf - 10, S, 10);
    ctx.fillRect(S / 2 - roadHalf, 0, 10, S);
    ctx.fillRect(S / 2 + roadHalf - 10, 0, 10, S);

    // Vạch kẻ làn vàng sắc nét
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 9;
    ctx.setLineDash([42, 32]);
    ctx.beginPath();
    ctx.moveTo(20, S / 2);
    ctx.lineTo(S - 20, S / 2);
    ctx.moveTo(S / 2, 20);
    ctx.lineTo(S / 2, S - 20);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vạch ngựa vằn đi bộ trắng tại 4 cửa vào vòng xoay trung tâm
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    for (let i = -2; i <= 2; i++) {
      const off = i * 36;
      ctx.fillRect(S / 2 + off - 10, S / 2 - 378, 20, 50);
      ctx.fillRect(S / 2 + off - 10, S / 2 + 328, 20, 50);
      ctx.fillRect(S / 2 - 378, S / 2 + off - 10, 50, 20);
      ctx.fillRect(S / 2 + 328, S / 2 + off - 10, 50, 20);
    }

    // Vòng xuyến nhựa đường bao quanh quảng trường giữa
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 348, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    // Quảng trường đá mosaic vàng kem thoáng sạch ở chính giữa (nơi 2 xúc xắc 3D lăn)
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 308, 0, Math.PI * 2);
    const plaza = ctx.createRadialGradient(S / 2, S / 2, 32, S / 2, S / 2, 308);
    plaza.addColorStop(0, '#ffffff');
    plaza.addColorStop(0.65, '#fef3c7');
    plaza.addColorStop(1, '#e5d5b7');
    ctx.fillStyle = plaza;
    ctx.fill();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Tia mosaic hướng tâm & vòng đài nước xanh ngọc ở tâm quảng trường
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.14)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(S / 2 + Math.cos(a) * 116, S / 2 + Math.sin(a) * 116);
      ctx.lineTo(S / 2 + Math.cos(a) * 294, S / 2 + Math.sin(a) * 294);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 224, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.28)';
    ctx.lineWidth = 8;
    ctx.setLineDash([20, 18]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 110, 0, Math.PI * 2);
    const pond = ctx.createRadialGradient(S / 2 - 22, S / 2 - 22, 12, S / 2, S / 2, 110);
    pond.addColorStop(0, '#e0f2fe');
    pond.addColorStop(0.6, '#38bdf8');
    pond.addColorStop(1, '#0284c7');
    ctx.fillStyle = pond;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    return this.register(canvas, anisotropy);
  }

  /** Texture lá sen cách điệu (512×512) có gân lá tỏa tâm & khuyết lá tự nhiên */
  createLotusPadTexture(): THREE.CanvasTexture {
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;
    const cx = S / 2;
    const cy = S / 2;

    ctx.clearRect(0, 0, S, S);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, S * 0.46, 0.22, Math.PI * 2 - 0.14);
    ctx.closePath();

    const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, S * 0.46);
    grad.addColorStop(0, '#bef264');
    grad.addColorStop(0.35, '#4ade80');
    grad.addColorStop(0.82, '#16a34a');
    grad.addColorStop(1, '#15803d');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#166534';
    ctx.stroke();

    // Gân lá sen tỏa tâm mềm mại
    ctx.strokeStyle = 'rgba(220, 252, 231, 0.58)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 14; i++) {
      const a = 0.42 + (i / 13) * (Math.PI * 2 - 0.72);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
      ctx.lineTo(cx + Math.cos(a) * (S * 0.43), cy + Math.sin(a) * (S * 0.43));
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#dcfce7';
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.textures.push(tex);
    return tex;
  }

  createOceanTexture(): THREE.CanvasTexture {
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(S / 2, S / 2, 48, S / 2, S / 2, S * 0.56);
    grad.addColorStop(0, '#99f6e4');
    grad.addColorStop(0.28, '#2dd4bf');
    grad.addColorStop(0.62, '#06b6d4');
    grad.addColorStop(1, '#0369a1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Lớp sóng caustic lấp lánh dịu mắt
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 84; i++) {
      const a = (i / 84) * Math.PI * 2 + Math.sin(i * 2.7) * 0.25;
      const r = 130 + (i % 9) * 44;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, r, a, a + 0.22);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(236, 254, 255, 0.24)';
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r = 210 + (i % 5) * 62;
      ctx.beginPath();
      ctx.ellipse(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 24, 6, a + Math.PI / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    return this.register(canvas, 4);
  }

  createDiceTextures(): THREE.CanvasTexture[] {
    const pipMap: Record<number, [number, number][]> = {
      1: [[0.5, 0.5]],
      2: [
        [0.26, 0.26],
        [0.74, 0.74],
      ],
      3: [
        [0.26, 0.26],
        [0.5, 0.5],
        [0.74, 0.74],
      ],
      4: [
        [0.26, 0.26],
        [0.74, 0.26],
        [0.26, 0.74],
        [0.74, 0.74],
      ],
      5: [
        [0.26, 0.26],
        [0.74, 0.26],
        [0.5, 0.5],
        [0.26, 0.74],
        [0.74, 0.74],
      ],
      6: [
        [0.26, 0.24],
        [0.74, 0.24],
        [0.26, 0.5],
        [0.74, 0.5],
        [0.26, 0.76],
        [0.74, 0.76],
      ],
    };

    const faces: THREE.CanvasTexture[] = [];
    for (let v = 1; v <= 6; v++) {
      const S = 128;
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fffcf5';
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = '#d4c3a3';
      ctx.lineWidth = 8;
      drawRoundedRect(ctx, 5, 5, S - 10, S - 10, 20);
      ctx.stroke();

      ctx.fillStyle = v === 1 ? '#dc2626' : '#1e1610';
      for (const [px, py] of pipMap[v]) {
        ctx.beginPath();
        ctx.arc(px * S, py * S, v === 1 ? 18 : 13, 0, Math.PI * 2);
        ctx.fill();
      }
      faces.push(this.register(canvas, 2));
    }
    return faces;
  }

  disposeAll(): void {
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    this.tileCache.clear();
    this.badgeCache.clear();
  }
}
