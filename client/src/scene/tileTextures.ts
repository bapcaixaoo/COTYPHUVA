// Vẽ CanvasTexture độ nét cao cho bàn cờ Hình Thoi Isometric 45° (32 ô Tỉnh Thành Việt Nam & 4 Bãi Biển)
// - Đợi document.fonts.ready + nạp rõ weight 800/900 của Baloo 2 & Be Vietnam Pro trước khi vẽ
// - 4 ô góc và bản đồ Việt Nam trung tâm xoay bù -45° để hiển thị nằm ngang 100% xuôi mắt
// - Chữ dày đậm sắc nét, dải màu nhóm bo góc ở mép trong, khoảng giữa để trống đặt nhà/bãi biển
import * as THREE from 'three';
import { BOARD, GROUP_COLORS, formatMoney, type Cell } from '../../../shared/board';

const FONT_HEAD = "'Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif";
const FONT_BODY = "'Be Vietnam Pro', 'Baloo 2', system-ui, sans-serif";

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current) {
    const remainingIdx = lines.join(' ').split(/\s+/).filter(Boolean).length;
    const rest = words.slice(remainingIdx).join(' ');
    lines.push(rest || current);
  }
  if (lines.length > maxLines) lines.length = maxLines;
  const last = lines.length - 1;
  if (last >= 0 && ctx.measureText(lines[last]).width > maxWidth) {
    let s = lines[last];
    while (s.length > 2 && ctx.measureText(s + '…').width > maxWidth) {
      s = s.slice(0, -1);
    }
    lines[last] = s + '…';
  }
  return lines;
}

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
  private readonly tileCache = new Map<number, THREE.CanvasTexture>();
  private readonly badgeCache = new Map<string, THREE.CanvasTexture>();
  private readonly images = new Map<string, HTMLImageElement>();

  async preloadAssets(): Promise<void> {
    const paths = new Set<string>();
    for (const c of BOARD) {
      if (c.icon) paths.add(`/assets/emoji/${c.icon}.png`);
    }
    const fontWait =
      typeof document !== 'undefined' && document.fonts
        ? Promise.race([
            Promise.all([
              document.fonts.ready,
              document.fonts.load(`800 64px 'Baloo 2'`),
              document.fonts.load(`900 56px 'Be Vietnam Pro'`),
              document.fonts.load(`800 40px 'Be Vietnam Pro'`),
            ]).catch(() => undefined),
            new Promise((r) => window.setTimeout(r, 2000)),
          ])
        : Promise.resolve();
    await Promise.all([
      fontWait,
      ...Array.from(paths).map(async (url) => {
        const img = await loadImage(url);
        if (img) this.images.set(url, img);
      }),
    ]);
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

  /** Huy hiệu nổi cực rõ trên nóc nhà Lễ Hội: ✨ x2 LỄ HỘI ✨ */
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
    ctx.font = `800 44px ${FONT_HEAD}`;
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#451a03';
    ctx.strokeText('✨ x2 LỄ HỘI ✨', W / 2, H / 2 + 2);
    ctx.fillStyle = '#fef9c3';
    ctx.fillText('✨ x2 LỄ HỘI ✨', W / 2, H / 2 + 2);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.badgeCache.set(key, tex);
    this.textures.push(tex);
    return tex;
  }

  private drawBeachPattern(ctx: CanvasRenderingContext2D, W: number, H: number, flipReadable: boolean): void {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#e0f2fe');
    bg.addColorStop(0.45, '#bae6fd');
    bg.addColorStop(0.75, '#fef9c3');
    bg.addColorStop(1, '#fde68a');
    ctx.fillStyle = bg;
    ctx.fillRect(16, 16, W - 32, H - 32);

    // Sân tròn cát vàng & sóng xanh giữa ô để đặt Resort/Hải đăng mini
    const cy = flipReadable ? Math.round(H * 0.61) : Math.round(H * 0.38);
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, cy, Math.round(W * 0.255), 0, Math.PI * 2);
    const sea = ctx.createRadialGradient(W / 2, cy, 22, W / 2, cy, Math.round(W * 0.255));
    sea.addColorStop(0, '#fef3c7');
    sea.addColorStop(0.62, '#fde68a');
    sea.addColorStop(0.84, '#38bdf8');
    sea.addColorStop(1, '#0284c7');
    ctx.fillStyle = sea;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(255,255,255,0.88)';
    ctx.stroke();
    ctx.restore();
  }

  private drawJailBarsGraphic(ctx: CanvasRenderingContext2D, cx: number, cy: number): void {
    const w = 180;
    const h = 114;
    const x = cx - w / 2;
    const y = cy - h / 2;
    drawRoundedRect(ctx, x, y, w, h, 16);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 11;
    for (let i = 1; i <= 4; i++) {
      const bx = x + (w / 5) * i;
      ctx.beginPath();
      ctx.moveTo(bx, y + 6);
      ctx.lineTo(bx, y + h - 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(cx - 32, y - 4, 18, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(cx + 32, y - 4, 18, Math.PI, 0);
    ctx.fill();
  }

  private drawNameAndPriceOuter(
    ctx: CanvasRenderingContext2D,
    W: number,
    yTop: number,
    h: number,
    name: string,
    price: number | undefined,
    pillBg: string,
    pillBorder: string,
  ): void {
    drawRoundedRect(ctx, 18, yTop, W - 36, h, 30);
    ctx.fillStyle = 'rgba(255, 254, 250, 0.99)';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#1f1610';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = name.length <= 7 ? 96 : name.length <= 9 ? 86 : 76;
    ctx.font = `900 ${fontSize}px ${FONT_BODY}`;
    const lines = wrapText(ctx, name, W - 48, 2);
    const lineH = fontSize * 1.02;
    const textCenterY = yTop + (price ? h * 0.37 : h * 0.52);
    const startY = lines.length === 1 ? textCenterY : textCenterY - lineH * 0.44;
    lines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      ctx.lineWidth = 16;
      ctx.strokeStyle = '#ffffff';
      ctx.lineJoin = 'round';
      ctx.strokeText(line, W / 2, ly);
      ctx.fillStyle = '#0b0704';
      ctx.fillText(line, W / 2, ly);
    });

    if (price) {
      const pillW = 372;
      const pillH = 94;
      const pillY = yTop + h - pillH - 14;
      drawRoundedRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, 47);
      ctx.fillStyle = pillBg;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = pillBorder;
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.38)';
      ctx.font = `900 64px ${FONT_BODY}`;
      ctx.strokeText(formatMoney(price), W / 2, pillY + pillH / 2 + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(formatMoney(price), W / 2, pillY + pillH / 2 + 2);
    }
  }

  /** Vẽ hoặc lấy texture đã cache cho 1 ô (640×800 thường, 640×640 góc — siêu nét ở góc lài 32°) */
  createTileTexture(cell: Cell, anisotropy = 4, forceRedraw = false): THREE.CanvasTexture {
    if (!forceRedraw) {
      const cached = this.tileCache.get(cell.index);
      if (cached) {
        cached.anisotropy = anisotropy;
        return cached;
      }
    }

    const isCorner = cell.index % 8 === 0;
    const W = 640;
    const H = isCorner ? 640 : 800;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Bàn cờ xoay -45°:
    // - Cạnh 1..7 (dưới-trái) & 25..31 (dưới-phải): flipReadable = false
    // - Cạnh 9..15 (trên-trái) & 17..23 (trên-phải): flipReadable = true
    const flipReadable = (cell.index >= 9 && cell.index <= 15) || (cell.index >= 17 && cell.index <= 23);

    // Nền kem ấm sắc nét
    ctx.fillStyle = isCorner ? '#fff7e6' : '#fffdf8';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#2d2016';
    ctx.lineWidth = 16;
    ctx.strokeRect(8, 8, W - 16, H - 16);

    if (isCorner) {
      const theme: Record<string, { bg: string; accent: string; title: string; sub: string }> = {
        start: { bg: '#dcfce7', accent: '#15803d', title: 'XUẤT PHÁT', sub: '+200K · QUÀ' },
        jail: { bg: '#ffe4e6', accent: '#be123c', title: 'NHÀ TÙ', sub: 'GIỮ 3 LƯỢT' },
        festival: { bg: '#fef3c7', accent: '#b45309', title: 'LỄ HỘI', sub: '×2 THUÊ' },
        airport: { bg: '#e0f2fe', accent: '#0369a1', title: 'SÂN BAY', sub: 'BAY TỰ DO' },
      };
      const t = theme[cell.type] ?? theme.start;
      ctx.fillStyle = t.bg;
      ctx.fillRect(16, 16, W - 32, H - 32);
      ctx.strokeStyle = t.accent;
      ctx.lineWidth = 22;
      ctx.strokeRect(32, 32, W - 64, H - 64);

      // Xoay bù +45° để chữ 4 ô góc nằm ngang 100%, bệ tròn ở giữa dành cho asset 3D đặt ngay tâm ô
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-Math.PI / 4);
      ctx.translate(-W / 2, -H / 2);

      // Vòng bệ trang trí sáng ở tâm (bỏ icon/song sắt 2D vì asset 3D nằm ngay giữa ô)
      ctx.beginPath();
      ctx.arc(W / 2, 224, 138, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = t.accent;
      ctx.stroke();

      // Nhãn góc dạng pill đậm tương phản cực cao phía trước chân công trình
      const pillW = cell.type === 'start' ? 500 : 440;
      const pillH = 92;
      drawRoundedRect(ctx, W / 2 - pillW / 2, 422, pillW, pillH, 46);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = t.accent;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${cell.type === 'start' ? 72 : 80}px ${FONT_BODY}`;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t.title, W / 2, 468);

      drawRoundedRect(ctx, 130, 522, W - 260, 62, 31);
      ctx.fillStyle = t.accent;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 38px ${FONT_BODY}`;
      ctx.fillText(t.sub, W / 2, 554);
      ctx.restore();
    } else {
      ctx.save();
      if (flipReadable) {
        ctx.translate(W / 2, H / 2);
        ctx.rotate(Math.PI);
        ctx.translate(-W / 2, -H / 2);
      }

      if (cell.type === 'property' && cell.group) {
        const bandH = 92;
        const bandY = flipReadable ? H - 26 - bandH : 26;
        const bandColor = GROUP_COLORS[cell.group];

        // Dải màu nhóm bo góc ở mép trong
        drawRoundedRect(ctx, 26, bandY, W - 52, bandH, 30);
        ctx.fillStyle = bandColor;
        ctx.fill();
        ctx.lineWidth = 8;
        ctx.strokeStyle = '#1f1610';
        ctx.stroke();

        // Highlight bóng nhẹ trên dải màu
        drawRoundedRect(ctx, 38, bandY + 8, W - 76, 22, 11);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fill();

        // Nhãn vùng miền đậm nét
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 44px ${FONT_BODY}`;
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.strokeText(cell.sub?.toUpperCase() ?? '', W / 2, bandY + bandH / 2 + 2);
        ctx.fillText(cell.sub?.toUpperCase() ?? '', W / 2, bandY + bandH / 2 + 2);

        // Sân trống chính giữa (nơi đặt căn nhà Lv1-Lv5)
        const lotY = flipReadable ? 310 : 140;
        ctx.fillStyle = 'rgba(244, 236, 220, 0.62)';
        drawRoundedRect(ctx, 48, lotY, W - 96, 336, 30);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 96, 72, 0.25)';
        ctx.lineWidth = 6;
        ctx.stroke();

        // Cụm chữ mép ngoài (không bao giờ bị nhà che)
        this.drawNameAndPriceOuter(
          ctx,
          W,
          flipReadable ? 18 : H - 294,
          276,
          cell.name,
          cell.price,
          '#0f766e',
          '#064e3b',
        );
      } else if (cell.type === 'beach') {
        this.drawBeachPattern(ctx, W, H, flipReadable);
        this.drawNameAndPriceOuter(
          ctx,
          W,
          flipReadable ? 18 : H - 294,
          276,
          cell.name,
          cell.price ?? 200,
          '#0284c7',
          '#075985',
        );
      } else {
        const tintMap: Record<string, string> = {
          chance: '#fef3c7',
          chest: '#e0f2fe',
          tax: '#ffe4e6',
        };
        ctx.fillStyle = tintMap[cell.type] ?? '#fffdf7';
        ctx.fillRect(16, 16, W - 32, H - 32);

        const iconY = flipReadable ? 336 : 220;
        if (cell.icon) {
          const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
          if (img) ctx.drawImage(img, (W - 220) / 2, iconY, 220, 220);
        }

        if (cell.taxAmount) {
          this.drawNameAndPriceOuter(
            ctx,
            W,
            flipReadable ? 20 : H - 284,
            264,
            cell.name,
            cell.taxAmount,
            '#dc2626',
            '#7f1d1d',
          );
        } else {
          this.drawNameAndPriceOuter(
            ctx,
            W,
            flipReadable ? 20 : H - 234,
            214,
            cell.name,
            undefined,
            '#d97706',
            '#92400e',
          );
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 56px ${FONT_BODY}`;
          ctx.lineWidth = 11;
          ctx.strokeStyle = '#ffffff';
          const tag = cell.type === 'chance' ? 'RÚT THẺ!' : 'QUÀ TẶNG!';
          const tagY = flipReadable ? 694 : 114;
          ctx.strokeText(tag, W / 2, tagY);
          ctx.fillStyle = cell.type === 'chance' ? '#b45309' : '#0369a1';
          ctx.fillText(tag, W / 2, tagY);
        }
      }
      ctx.restore();
    }

    const existing = this.tileCache.get(cell.index);
    if (existing) existing.dispose();
    const tex = this.register(canvas, anisotropy);
    this.tileCache.set(cell.index, tex);
    return tex;
  }

  /** Nền Quảng Trường & Đường Phố Thành Phố 3D (1024×1024) — 4 khu phố bo góc + đại lộ chữ + + vòng xoay trung tâm lăn xúc xắc */
  createCenterTexture(anisotropy = 4): THREE.CanvasTexture {
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    // Nền vỉa hè đá kem sáng sạch đẹp
    ctx.fillStyle = '#f5efe2';
    ctx.fillRect(0, 0, S, S);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, S - 18, S - 18);

    // 4 khối khu phố/công viên bo góc (bệ đặt cụm nhà 3D, chừa đại lộ chữ + rộng ở giữa)
    const pad = 42;
    const roadHalf = 74;
    const quadSize = S / 2 - pad - roadHalf;
    const quads: Array<{ x: number; y: number; fill: string; inner: string }> = [
      { x: pad, y: pad, fill: '#e2e8f0', inner: '#d9f99d' }, // Bắc: Cao ốc
      { x: S / 2 + roadHalf, y: pad, fill: '#e2e8f0', inner: '#fef3c7' }, // Đông: Thương mại
      { x: pad, y: S / 2 + roadHalf, fill: '#e2e8f0', inner: '#bbf7d0' }, // Tây: Dân cư
      { x: S / 2 + roadHalf, y: S / 2 + roadHalf, fill: '#e2e8f0', inner: '#a7f3d0' }, // Nam: Công viên
    ];
    for (const q of quads) {
      drawRoundedRect(ctx, q.x, q.y, quadSize, quadSize, 42);
      ctx.fillStyle = q.fill;
      ctx.fill();
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#cbd5e1';
      ctx.stroke();

      drawRoundedRect(ctx, q.x + 22, q.y + 22, quadSize - 44, quadSize - 44, 30);
      ctx.fillStyle = q.inner;
      ctx.fill();
    }

    // Đại lộ hình dấu + màu nhựa đường xám dịu
    ctx.fillStyle = '#475569';
    ctx.fillRect(0, S / 2 - roadHalf, S, roadHalf * 2);
    ctx.fillRect(S / 2 - roadHalf, 0, roadHalf * 2, S);

    // Vạch kẻ làn vàng đứt nét trên đại lộ
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 7;
    ctx.setLineDash([28, 22]);
    ctx.beginPath();
    ctx.moveTo(16, S / 2);
    ctx.lineTo(S - 16, S / 2);
    ctx.moveTo(S / 2, 16);
    ctx.lineTo(S / 2, S - 16);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vạch ngựa vằn đi bộ trắng tại 4 cửa vào vòng xoay trung tâm
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    for (let i = -2; i <= 2; i++) {
      const off = i * 24;
      ctx.fillRect(S / 2 + off - 7, S / 2 - 252, 14, 34);
      ctx.fillRect(S / 2 + off - 7, S / 2 + 218, 14, 34);
      ctx.fillRect(S / 2 - 252, S / 2 + off - 7, 34, 14);
      ctx.fillRect(S / 2 + 218, S / 2 + off - 7, 34, 14);
    }

    // Vòng xuyến nhựa đường bao quanh quảng trường giữa
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 232, 0, Math.PI * 2);
    ctx.fillStyle = '#475569';
    ctx.fill();

    // Quảng trường đá kem vàng nhạt thoáng sạch ở chính giữa (nơi 2 xúc xắc 3D lăn)
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 206, 0, Math.PI * 2);
    const plaza = ctx.createRadialGradient(S / 2, S / 2, 24, S / 2, S / 2, 206);
    plaza.addColorStop(0, '#fffdf7');
    plaza.addColorStop(0.75, '#fef3c7');
    plaza.addColorStop(1, '#e7dcc5');
    ctx.fillStyle = plaza;
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#cbd5e1';
    ctx.stroke();

    // Họa tiết vòng trang trí mảnh ở tâm quảng trường
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 152, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.22)';
    ctx.lineWidth = 6;
    ctx.setLineDash([14, 14]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 72, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#38bdf8';
    ctx.stroke();

    return this.register(canvas, anisotropy);
  }

  createOceanTexture(): THREE.CanvasTexture {
    const S = 512;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(S / 2, S / 2, 24, S / 2, S / 2, S * 0.54);
    grad.addColorStop(0, '#5eead4');
    grad.addColorStop(0.28, '#22d3ee');
    grad.addColorStop(0.58, '#06b6d4');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2 + Math.sin(i * 3.1) * 0.2;
      const r = 90 + (i % 6) * 28;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, r, a, a + 0.25);
      ctx.stroke();
    }
    return this.register(canvas, 2);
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
    this.images.clear();
  }
}
