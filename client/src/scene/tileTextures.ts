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
    ctx.fillRect(14, 14, W - 28, H - 28);

    // Sân tròn cát vàng & sóng xanh giữa ô để đặt Resort/Hải đăng mini
    const cy = flipReadable ? 388 : 244;
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, cy, 132, 0, Math.PI * 2);
    const sea = ctx.createRadialGradient(W / 2, cy, 18, W / 2, cy, 132);
    sea.addColorStop(0, '#fef3c7');
    sea.addColorStop(0.62, '#fde68a');
    sea.addColorStop(0.84, '#38bdf8');
    sea.addColorStop(1, '#0284c7');
    ctx.fillStyle = sea;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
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
    drawRoundedRect(ctx, 16, yTop, W - 32, h, 26);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.98)';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#2d2016';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = name.length > 12 ? 52 : name.length > 9 ? 60 : 68;
    ctx.font = `900 ${fontSize}px ${FONT_BODY}`;
    const lines = wrapText(ctx, name, W - 54, 2);
    const lineH = fontSize;
    const textCenterY = yTop + (price ? h * 0.36 : h * 0.52);
    const startY = lines.length === 1 ? textCenterY : textCenterY - lineH * 0.44;
    lines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      ctx.lineWidth = 11;
      ctx.strokeStyle = '#ffffff';
      ctx.lineJoin = 'round';
      ctx.strokeText(line, W / 2, ly);
      ctx.fillStyle = '#140d07';
      ctx.fillText(line, W / 2, ly);
    });

    if (price) {
      const pillW = 286;
      const pillH = 76;
      const pillY = yTop + h - pillH - 12;
      drawRoundedRect(ctx, W / 2 - pillW / 2, pillY, pillW, pillH, 38);
      ctx.fillStyle = pillBg;
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = pillBorder;
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.font = `900 50px ${FONT_BODY}`;
      ctx.strokeText(formatMoney(price), W / 2, pillY + pillH / 2 + 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(formatMoney(price), W / 2, pillY + pillH / 2 + 2);
    }
  }

  /** Vẽ hoặc lấy texture đã cache cho 1 ô (512×640 thường, 512×512 góc) */
  createTileTexture(cell: Cell, anisotropy = 4, forceRedraw = false): THREE.CanvasTexture {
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

    // Bàn cờ xoay -45°:
    // - Cạnh 1..7 (dưới-trái) & 25..31 (dưới-phải): flipReadable = false
    // - Cạnh 9..15 (trên-trái) & 17..23 (trên-phải): flipReadable = true
    const flipReadable = (cell.index >= 9 && cell.index <= 15) || (cell.index >= 17 && cell.index <= 23);

    // Nền kem ấm sắc nét
    ctx.fillStyle = isCorner ? '#fff7e6' : '#fffdf8';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#362619';
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, W - 14, H - 14);

    if (isCorner) {
      const theme: Record<string, { bg: string; accent: string; title: string; sub: string }> = {
        start: { bg: '#dcfce7', accent: '#15803d', title: 'XUẤT PHÁT', sub: 'Qua +200K · Mở Quà' },
        jail: { bg: '#ffe4e6', accent: '#be123c', title: 'NHÀ TÙ', sub: 'Tối đa 3 lượt' },
        festival: { bg: '#fef3c7', accent: '#b45309', title: 'LỄ HỘI', sub: 'Chọn ô ×2 thuê' },
        airport: { bg: '#e0f2fe', accent: '#0369a1', title: 'SÂN BAY', sub: 'Bay ô bất kỳ' },
      };
      const t = theme[cell.type] ?? theme.start;
      ctx.fillStyle = t.bg;
      ctx.fillRect(14, 14, W - 28, H - 28);
      ctx.strokeStyle = t.accent;
      ctx.lineWidth = 18;
      ctx.strokeRect(27, 27, W - 54, H - 54);

      // Xoay ngược +45° trong Canvas để khi boardRoot xoay -45°, chữ & icon 4 ô góc NẰM NGANG 100%!
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(-Math.PI / 4);
      ctx.translate(-W / 2, -H / 2);

      if (cell.type === 'jail') {
        this.drawJailBarsGraphic(ctx, W / 2, 168);
      } else if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 156) / 2, 84, 156, 156);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${cell.type === 'start' ? 56 : 64}px ${FONT_BODY}`;
      ctx.lineWidth = 12;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(t.title, W / 2, 294);
      ctx.fillStyle = '#140d07';
      ctx.fillText(t.title, W / 2, 294);

      drawRoundedRect(ctx, 74, 344, W - 148, 66, 33);
      ctx.fillStyle = t.accent;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 30px ${FONT_BODY}`;
      ctx.fillText(t.sub, W / 2, 378);
      ctx.restore();
    } else {
      ctx.save();
      if (flipReadable) {
        ctx.translate(W / 2, H / 2);
        ctx.rotate(Math.PI);
        ctx.translate(-W / 2, -H / 2);
      }

      if (cell.type === 'property' && cell.group) {
        const bandH = 74;
        const bandY = flipReadable ? H - 22 - bandH : 22;
        const bandColor = GROUP_COLORS[cell.group];

        // Dải màu nhóm bo góc ở mép trong
        drawRoundedRect(ctx, 22, bandY, W - 44, bandH, 24);
        ctx.fillStyle = bandColor;
        ctx.fill();
        ctx.lineWidth = 7;
        ctx.strokeStyle = '#2d2016';
        ctx.stroke();

        // Highlight bóng nhẹ trên dải màu
        drawRoundedRect(ctx, 32, bandY + 6, W - 64, 18, 9);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fill();

        // Nhãn vùng miền đậm nét
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 30px ${FONT_BODY}`;
        ctx.lineWidth = 5;
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.strokeText(cell.sub?.toUpperCase() ?? '', W / 2, bandY + bandH / 2 + 2);
        ctx.fillText(cell.sub?.toUpperCase() ?? '', W / 2, bandY + bandH / 2 + 2);

        // Sân trống chính giữa (nơi đặt căn nhà Lv1-Lv5)
        const lotY = flipReadable ? 250 : 112;
        ctx.fillStyle = 'rgba(244, 236, 220, 0.6)';
        drawRoundedRect(ctx, 40, lotY, W - 80, 276, 26);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 96, 72, 0.25)';
        ctx.lineWidth = 5;
        ctx.stroke();

        // Cụm chữ mép ngoài (không bao giờ bị nhà che)
        this.drawNameAndPriceOuter(
          ctx,
          W,
          flipReadable ? 14 : H - 236,
          222,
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
          flipReadable ? 14 : H - 236,
          222,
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
        ctx.fillRect(14, 14, W - 28, H - 28);

        const iconY = flipReadable ? 268 : 178;
        if (cell.icon) {
          const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
          if (img) ctx.drawImage(img, (W - 196) / 2, iconY, 196, 196);
        }

        if (cell.taxAmount) {
          this.drawNameAndPriceOuter(
            ctx,
            W,
            flipReadable ? 16 : H - 228,
            212,
            cell.name,
            cell.taxAmount,
            '#dc2626',
            '#7f1d1d',
          );
        } else {
          this.drawNameAndPriceOuter(
            ctx,
            W,
            flipReadable ? 16 : H - 188,
            172,
            cell.name,
            undefined,
            '#d97706',
            '#92400e',
          );
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 42px ${FONT_BODY}`;
          ctx.lineWidth = 8;
          ctx.strokeStyle = '#ffffff';
          const tag = cell.type === 'chance' ? 'RÚT THẺ!' : 'QUÀ TẶNG!';
          const tagY = flipReadable ? 556 : 92;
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

  /** Bản đồ Việt Nam cách điệu sắc nét 1024×1024 (dải chữ S pastel, Hoàng Sa & Trường Sa, sạch sẽ không vật cản) */
  createCenterTexture(anisotropy = 4): THREE.CanvasTexture {
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    // Nền biển xanh ngọc dịu toàn mặt phẳng
    const sea = ctx.createRadialGradient(S / 2, S / 2, 60, S / 2, S / 2, S * 0.65);
    sea.addColorStop(0, '#ecfeff');
    sea.addColorStop(0.35, '#a5f3fc');
    sea.addColorStop(0.72, '#67e8f9');
    sea.addColorStop(1, '#22d3ee');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, S, S);

    // Xoay bù -45° để bản đồ Việt Nam & tiêu đề đứng thẳng hoàn toàn trên bàn cờ hình thoi!
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(-Math.PI / 4);
    ctx.translate(-S / 2, -S / 2);

    // Đường sóng biển mềm & vòng la bàn mảnh trang nhã
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = 4;
    ctx.setLineDash([16, 18]);
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 340, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(14, 116, 144, 0.14)';
    ctx.lineWidth = 5;
    for (let i = 0; i < 10; i++) {
      const wy = 210 + i * 68;
      ctx.beginPath();
      for (let wx = 170; wx < 850; wx += 48) {
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 12, wy - 7, wx + 24, wy);
        ctx.quadraticCurveTo(wx + 36, wy + 7, wx + 48, wy);
      }
      ctx.stroke();
    }

    // Dải đất hình chữ S Việt Nam cách điệu pastel tươi sáng
    ctx.save();
    ctx.shadowColor = 'rgba(15, 118, 110, 0.22)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 6;
    ctx.shadowOffsetY = 8;

    const vnPath = new Path2D();
    vnPath.moveTo(436, 212);
    vnPath.bezierCurveTo(476, 198, 528, 224, 534, 266);
    vnPath.bezierCurveTo(536, 298, 502, 324, 492, 356);
    vnPath.bezierCurveTo(482, 392, 514, 428, 540, 468);
    vnPath.bezierCurveTo(568, 512, 578, 560, 562, 608);
    vnPath.bezierCurveTo(548, 648, 506, 682, 480, 720);
    vnPath.bezierCurveTo(466, 742, 456, 766, 444, 774);
    vnPath.bezierCurveTo(432, 778, 412, 756, 410, 734);
    vnPath.bezierCurveTo(408, 704, 434, 678, 456, 650);
    vnPath.bezierCurveTo(484, 616, 510, 586, 508, 548);
    vnPath.bezierCurveTo(506, 506, 466, 472, 446, 428);
    vnPath.bezierCurveTo(426, 386, 442, 344, 432, 308);
    vnPath.bezierCurveTo(422, 274, 396, 260, 404, 232);
    vnPath.bezierCurveTo(410, 218, 424, 216, 436, 212);
    vnPath.closePath();

    const landGrad = ctx.createLinearGradient(400, 200, 580, 780);
    landGrad.addColorStop(0, '#bbf7d0');
    landGrad.addColorStop(0.45, '#d9f99d');
    landGrad.addColorStop(1, '#fef08a');
    ctx.fillStyle = landGrad;
    ctx.fill(vnPath);
    ctx.restore();

    ctx.lineWidth = 9;
    ctx.strokeStyle = '#0f766e';
    ctx.lineJoin = 'round';
    ctx.stroke(vnPath);

    // Đảo Phú Quốc nhỏ bên Tây Nam
    ctx.fillStyle = '#bbf7d0';
    ctx.strokeStyle = '#0f766e';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(394, 718, 12, 18, 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sao nhỏ đánh dấu Hà Nội & TP.HCM
    const drawMarker = (x: number, y: number, r: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    };
    drawMarker(468, 286, 10, '#ef4444');
    drawMarker(474, 650, 10, '#f59e0b');

    // Quần đảo Hoàng Sa (Đông Miền Trung)
    const hsDots: [number, number, number][] = [
      [646, 444, 10],
      [668, 456, 8],
      [632, 466, 7],
      [662, 478, 7],
      [684, 468, 6],
    ];
    for (const [dx, dy, r] of hsDots) {
      ctx.fillStyle = '#bbf7d0';
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 24px ${FONT_BODY}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeText('Hoàng Sa', 662, 508);
    ctx.fillStyle = '#0f766e';
    ctx.fillText('Hoàng Sa', 662, 508);

    // Quần đảo Trường Sa (Đông Nam)
    const tsDots: [number, number, number][] = [
      [656, 636, 9],
      [682, 624, 7],
      [636, 654, 7],
      [672, 658, 8],
      [702, 646, 6],
      [654, 678, 6],
    ];
    for (const [dx, dy, r] of tsDots) {
      ctx.fillStyle = '#d9f99d';
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.font = `800 24px ${FONT_BODY}`;
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeText('Trường Sa', 672, 708);
    ctx.fillStyle = '#0f766e';
    ctx.fillText('Trường Sa', 672, 708);

    // Tiêu đề "VIỆT NAM" sắc nét ở phía trên lòng bàn cờ
    ctx.font = `800 72px ${FONT_HEAD}`;
    ctx.lineWidth = 14;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText('VIỆT NAM', S / 2 - 8, 152);
    ctx.fillStyle = '#0f766e';
    ctx.fillText('VIỆT NAM', S / 2 - 8, 152);

    ctx.font = `900 28px ${FONT_BODY}`;
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText('CỜ TỶ PHÚ 3D', S / 2 - 8, 832);
    ctx.fillStyle = '#b45309';
    ctx.fillText('CỜ TỶ PHÚ 3D', S / 2 - 8, 832);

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
