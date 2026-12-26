// Vẽ CanvasTexture độ nét cao (512×640 / 512×512) cho 32 ô Tỉnh Thành Việt Nam & 4 Bãi Biển
// - Đợi document.fonts.ready để đảm bảo Baloo 2 / Be Vietnam Pro ExtraBold đủ dấu tiếng Việt
// - Cụm chữ đặt gọn ở mép ngoài ô để nhà giữa ô KHÔNG BAO GIỜ che chữ
// - Cache texture theo ô & badge, cập nhật anisotropy tại chỗ khi đổi Chế độ Siêu nhẹ
import * as THREE from 'three';
import { BOARD, GROUP_COLORS, formatMoney, type Cell } from '../../../shared/board';

const FONT_HEAD = "'Baloo 2', 'Be Vietnam Pro', system-ui, sans-serif";
const FONT_BODY = "'Be Vietnam Pro', 'Nunito', system-ui, sans-serif";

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
      typeof document !== 'undefined' && document.fonts?.ready
        ? Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 1500))])
        : Promise.resolve();
    await Promise.all([
      fontWait,
      ...Array.from(paths).map(async (url) => {
        const img = await loadImage(url);
        if (img) this.images.set(url, img);
      }),
    ]);
  }

  private register(canvas: HTMLCanvasElement, anisotropy = 8): THREE.CanvasTexture {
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
    ctx.font = `800 46px ${FONT_HEAD}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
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

  private drawBeachGraphic(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    const sea = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    sea.addColorStop(0, '#38bdf8');
    sea.addColorStop(0.55, '#06b6d4');
    sea.addColorStop(0.75, '#fef08a');
    sea.addColorStop(1, '#f59e0b');
    ctx.fillStyle = sea;
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#0284c7';
    ctx.stroke();

    // Mặt trời
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx + r * 0.36, cy - r * 0.36, r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Sóng trắng
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.65, cy + r * 0.12);
    ctx.quadraticCurveTo(cx, cy - r * 0.08, cx + r * 0.65, cy + r * 0.14);
    ctx.stroke();

    // Cây dừa
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.2, cy + r * 0.65);
    ctx.quadraticCurveTo(cx - r * 0.36, cy + r * 0.1, cx - r * 0.12, cy - r * 0.2);
    ctx.stroke();

    ctx.fillStyle = '#16a34a';
    const px = cx - r * 0.12;
    const py = cy - r * 0.2;
    for (const [dx, dy, ang] of [
      [-32, -16, -0.5],
      [28, -14, 0.45],
      [-24, 14, -2.3],
      [24, 12, 2.3],
      [0, -26, 0],
    ]) {
      ctx.save();
      ctx.translate(px + dx * 0.58, py + dy * 0.58);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawJailBarsGraphic(ctx: CanvasRenderingContext2D, W: number): void {
    const x = W * 0.22;
    const y = 104;
    const w = W * 0.56;
    const h = 156;
    drawRoundedRect(ctx, x, y, w, h, 18);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 12;
    for (let i = 1; i <= 4; i++) {
      const bx = x + (w / 5) * i;
      ctx.beginPath();
      ctx.moveTo(bx, y + 6);
      ctx.lineTo(bx, y + h - 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(W * 0.38, y - 6, 20, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(W * 0.62, y - 6, 20, Math.PI, 0);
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
    // Khung nền kem đậm tương phản cao ở mép ngoài ô (nhà giữa ô không bao giờ che khuất)
    drawRoundedRect(ctx, 18, yTop, W - 36, h, 24);
    ctx.fillStyle = 'rgba(255, 253, 247, 0.96)';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#3b2b1e';
    ctx.stroke();

    // Tên tỉnh thành / bãi biển cỡ lớn đậm nét đủ dấu tiếng Việt
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = name.length > 11 ? 54 : name.length > 8 ? 60 : 66;
    ctx.font = `800 ${fontSize}px ${FONT_HEAD}`;
    const lines = wrapText(ctx, name, W - 54, 2);
    const lineH = fontSize - 4;
    const textCenterY = yTop + (price ? h * 0.37 : h * 0.5);
    const startY = lines.length === 1 ? textCenterY : textCenterY - lineH * 0.45;
    lines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(line, W / 2, ly);
      ctx.fillStyle = '#160f09';
      ctx.fillText(line, W / 2, ly);
    });

    // Pill giá tiền siêu rõ
    if (price) {
      const pillW = 268;
      const pillH = 74;
      const pillY = yTop + h - pillH - 12;
      drawRoundedRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, 37);
      ctx.fillStyle = pillBg;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = pillBorder;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 48px ${FONT_HEAD}`;
      ctx.fillText(formatMoney(price), W / 2, pillY + pillH / 2 + 2);
    }
  }

  /** Vẽ hoặc lấy texture đã cache cho 1 ô (512×640 thường, 512×512 góc) */
  createTileTexture(cell: Cell, anisotropy = 8, forceRedraw = false): THREE.CanvasTexture {
    if (!forceRedraw) {
      const cached = this.tileCache.get(cell.index);
      if (cached) {
        cached.anisotropy = anisotropy;
        return cached;
      }
    }

    const isCorner = cell.index % 8 === 0;
    const W = 512;
    const H = isCorner ? 512 : 640;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Xoay ngược cạnh trên (17..23) để đọc thuận chiều từ camera toàn cảnh
    const flipReadable = cell.index >= 17 && cell.index <= 23;
    ctx.save();
    if (flipReadable) {
      ctx.translate(W / 2, H / 2);
      ctx.rotate(Math.PI);
      ctx.translate(-W / 2, -H / 2);
    }

    // Nền kem ấm sắc nét
    ctx.fillStyle = isCorner ? '#fff6e3' : '#fffdf7';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#3b2b1e';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);

    if (cell.type === 'property' && cell.group) {
      const bandH = 68;
      ctx.fillStyle = GROUP_COLORS[cell.group];
      if (flipReadable) {
        ctx.fillRect(14, H - 14 - bandH, W - 28, bandH);
        const shine = ctx.createLinearGradient(0, H - 14 - bandH, 0, H - 14);
        shine.addColorStop(0, 'rgba(0,0,0,0.08)');
        shine.addColorStop(1, 'rgba(255,255,255,0.28)');
        ctx.fillStyle = shine;
        ctx.fillRect(14, H - 14 - bandH, W - 28, bandH);
        ctx.strokeStyle = '#2d2016';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(14, H - 14 - bandH);
        ctx.lineTo(W - 14, H - 14 - bandH);
        ctx.stroke();

        // Sân trống chính giữa (nơi đặt căn nhà Lv1-Lv5)
        ctx.fillStyle = 'rgba(244, 236, 220, 0.55)';
        drawRoundedRect(ctx, 44, 246, W - 88, 300, 24);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 96, 72, 0.28)';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Nhãn vùng miền
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 28px ${FONT_BODY}`;
        ctx.fillText(cell.sub?.toUpperCase() ?? '', W / 2, H - 14 - bandH / 2 + 2);

        // Cụm chữ mép ngoài (lúc unflipped tương ứng local +lz)
        this.drawNameAndPriceOuter(ctx, W, 14, 222, cell.name, cell.price, '#0f766e', '#064e3b');
      } else {
        ctx.fillRect(14, 14, W - 28, bandH);
        const shine = ctx.createLinearGradient(0, 14, 0, 14 + bandH);
        shine.addColorStop(0, 'rgba(255,255,255,0.32)');
        shine.addColorStop(1, 'rgba(0,0,0,0.08)');
        ctx.fillStyle = shine;
        ctx.fillRect(14, 14, W - 28, bandH);
        ctx.strokeStyle = '#2d2016';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(14, 14 + bandH);
        ctx.lineTo(W - 14, 14 + bandH);
        ctx.stroke();

        // Sân trống chính giữa (nơi đặt căn nhà Lv1-Lv5)
        ctx.fillStyle = 'rgba(244, 236, 220, 0.55)';
        drawRoundedRect(ctx, 44, 94, W - 88, 300, 24);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 96, 72, 0.28)';
        ctx.lineWidth = 4;
        ctx.stroke();

        // Nhãn vùng miền
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 28px ${FONT_BODY}`;
        ctx.fillText(cell.sub?.toUpperCase() ?? '', W / 2, 14 + bandH / 2 + 2);

        // Cụm chữ mép ngoài (+lz)
        this.drawNameAndPriceOuter(ctx, W, H - 236, 222, cell.name, cell.price, '#0f766e', '#064e3b');
      }
    } else if (cell.type === 'beach') {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#e0f2fe');
      bg.addColorStop(1, '#fef9c3');
      ctx.fillStyle = bg;
      ctx.fillRect(14, 14, W - 28, H - 28);

      const emblemY = flipReadable ? 404 : 216;
      this.drawBeachGraphic(ctx, W / 2, emblemY, 118);

      if (flipReadable) {
        this.drawNameAndPriceOuter(ctx, W, 14, 222, cell.name, cell.price ?? 200, '#0284c7', '#075985');
      } else {
        this.drawNameAndPriceOuter(ctx, W, H - 236, 222, cell.name, cell.price ?? 200, '#0284c7', '#075985');
      }
    } else if (isCorner) {
      const theme: Record<string, { bg: string; accent: string; title: string; sub: string }> = {
        start: { bg: '#dcfce7', accent: '#16a34a', title: 'BẮT ĐẦU', sub: 'Qua +200K · Mở Quà' },
        jail: { bg: '#ffe4e6', accent: '#e11d48', title: 'NHÀ TÙ', sub: 'Tối đa 3 lượt' },
        festival: { bg: '#fef3c7', accent: '#d97706', title: 'LỄ HỘI', sub: 'Chọn ô ×2 thuê' },
        airport: { bg: '#e0f2fe', accent: '#0284c7', title: 'SÂN BAY', sub: 'Bay ô bất kỳ' },
      };
      const t = theme[cell.type] ?? theme.start;
      ctx.fillStyle = t.bg;
      ctx.fillRect(14, 14, W - 28, H - 28);
      ctx.strokeStyle = t.accent;
      ctx.lineWidth = 16;
      ctx.strokeRect(28, 28, W - 56, H - 56);

      if (cell.type === 'jail') {
        this.drawJailBarsGraphic(ctx, W);
      } else if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 196) / 2, 68, 196, 196);
      }

      ctx.fillStyle = '#18110b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 68px ${FONT_HEAD}`;
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(t.title, W / 2, 336);
      ctx.fillText(t.title, W / 2, 336);

      drawRoundedRect(ctx, 48, 392, W - 96, 72, 36);
      ctx.fillStyle = t.accent;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 34px ${FONT_BODY}`;
      ctx.fillText(t.sub, W / 2, 430);
    } else {
      const tintMap: Record<string, string> = {
        chance: '#fef3c7',
        chest: '#e0f2fe',
        tax: '#ffe4e6',
      };
      ctx.fillStyle = tintMap[cell.type] ?? '#fffdf7';
      ctx.fillRect(14, 14, W - 28, H - 28);

      const iconY = flipReadable ? 260 : 196;
      if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 186) / 2, iconY, 186, 186);
      }

      if (cell.taxAmount) {
        this.drawNameAndPriceOuter(
          ctx,
          W,
          flipReadable ? 18 : H - 226,
          208,
          cell.name,
          cell.taxAmount,
          '#dc2626',
          '#7f1d1d',
        );
      } else {
        this.drawNameAndPriceOuter(
          ctx,
          W,
          flipReadable ? 18 : H - 184,
          166,
          cell.name,
          undefined,
          '#d97706',
          '#92400e',
        );
        ctx.fillStyle = cell.type === 'chance' ? '#b45309' : '#0369a1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 38px ${FONT_HEAD}`;
        ctx.fillText(cell.type === 'chance' ? 'Rút Thẻ!' : 'Quà Tặng!', W / 2, flipReadable ? 560 : 88);
      }
    }

    ctx.restore();
    const existing = this.tileCache.get(cell.index);
    if (existing) existing.dispose();
    const tex = this.register(canvas, anisotropy);
    this.tileCache.set(cell.index, tex);
    return tex;
  }

  createCenterTexture(anisotropy = 4): THREE.CanvasTexture {
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(S / 2, S / 2, 70, S / 2, S / 2, S * 0.72);
    grad.addColorStop(0, '#a7f3a0');
    grad.addColorStop(0.65, '#72d27f');
    grad.addColorStop(1, '#4ca96c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = 64; y < S; y += 96) {
      for (let x = 64; x < S; x += 96) {
        ctx.beginPath();
        ctx.arc(x + ((y / 96) % 2) * 48, y, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.strokeStyle = 'rgba(255, 249, 232, 0.56)';
    ctx.lineWidth = 58;
    ctx.beginPath();
    ctx.moveTo(S / 2, 130);
    ctx.lineTo(S / 2, S - 130);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(130, S / 2);
    ctx.lineTo(S - 130, S / 2);
    ctx.stroke();

    ctx.fillStyle = '#fff5e0';
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4b483';
    ctx.lineWidth = 12;
    ctx.stroke();

    ctx.fillStyle = '#0f766e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 50px ${FONT_HEAD}`;
    ctx.fillText('VIỆT NAM', S / 2, S / 2 - 115);

    ctx.save();
    ctx.translate(270, 745);
    ctx.rotate(-0.18);
    drawRoundedRect(ctx, -96, -62, 192, 124, 18);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(754, 279);
    ctx.rotate(-0.18);
    drawRoundedRect(ctx, -96, -62, 192, 124, 18);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.28)';
    ctx.fill();
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.restore();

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
    grad.addColorStop(0.58, '#0ea5e9');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2 + Math.sin(i * 3.1) * 0.2;
      const r = 90 + (i % 6) * 28;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, r, a, a + 0.25);
      ctx.stroke();
    }
    return this.register(canvas, 2);
  }

  createDeckTopTexture(deck: 'chance' | 'chest'): THREE.CanvasTexture {
    const W = 512;
    const H = 320;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    const isChest = deck === 'chest';
    const grad = ctx.createLinearGradient(0, 0, W, H);
    if (isChest) {
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(1, '#0284c7');
    } else {
      grad.addColorStop(0, '#fbbf24');
      grad.addColorStop(1, '#d97706');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    drawRoundedRect(ctx, 18, 18, W - 36, H - 36, 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 10;
    ctx.stroke();

    drawRoundedRect(ctx, 34, 34, W - 68, H - 68, 20);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 116px ${FONT_HEAD}`;
    ctx.fillStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeStyle = isChest ? '#0c4a6e' : '#78350f';
    const sym = isChest ? '🎁' : '?';
    ctx.strokeText(sym, W / 2, 122);
    ctx.fillText(sym, W / 2, 122);

    ctx.font = `800 58px ${FONT_HEAD}`;
    const label = isChest ? 'KHÍ VẬN' : 'CƠ HỘI';
    ctx.strokeText(label, W / 2, 238);
    ctx.fillText(label, W / 2, 238);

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

      ctx.fillStyle = v === 1 ? '#ef4444' : '#231b15';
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
