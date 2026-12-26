// Vẽ CanvasTexture độ nét cao cho 32 ô Tỉnh Thành Việt Nam & 4 Bãi Biển + Công viên trung tâm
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
  private readonly images = new Map<string, HTMLImageElement>();

  async preloadAssets(): Promise<void> {
    const paths = new Set<string>();
    for (const c of BOARD) {
      if (c.icon) paths.add(`/assets/emoji/${c.icon}.png`);
    }
    await Promise.all(
      Array.from(paths).map(async (url) => {
        const img = await loadImage(url);
        if (img) this.images.set(url, img);
      }),
    );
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

  private drawBeachGraphic(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    // Vòng biển ngọc + bãi cát vàng + mặt trời + cây dừa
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
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#0284c7';
    ctx.stroke();

    // Mặt trời
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(cx + r * 0.36, cy - r * 0.36, r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    // Sóng trắng nhẹ
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.65, cy + r * 0.1);
    ctx.quadraticCurveTo(cx, cy - r * 0.08, cx + r * 0.65, cy + r * 0.12);
    ctx.stroke();

    // Cây dừa mini
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.2, cy + r * 0.65);
    ctx.quadraticCurveTo(cx - r * 0.36, cy + r * 0.1, cx - r * 0.12, cy - r * 0.2);
    ctx.stroke();

    ctx.fillStyle = '#16a34a';
    const px = cx - r * 0.12;
    const py = cy - r * 0.2;
    for (const [dx, dy, ang] of [
      [-28, -14, -0.5],
      [26, -12, 0.45],
      [-22, 12, -2.3],
      [22, 10, 2.3],
      [0, -24, 0],
    ]) {
      ctx.save();
      ctx.translate(px + dx * 0.55, py + dy * 0.55);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawJailBarsGraphic(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const x = W * 0.22;
    const y = 108;
    const w = W * 0.56;
    const h = 152;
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
    // Đèn còi đỏ xanh
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(W * 0.38, y - 6, 20, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#3b82f6';
    ctx.beginPath();
    ctx.arc(W * 0.62, y - 6, 20, Math.PI, 0);
    ctx.fill();
  }

  createTileTexture(cell: Cell, anisotropy = 8): THREE.CanvasTexture {
    const isCorner = cell.index % 8 === 0;
    const W = isCorner ? 512 : 384;
    const H = 512;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Xoay ngược chữ trên cạnh trên (17..23) để đọc thuận mắt từ camera toàn cảnh
    const flipReadable = cell.index >= 17 && cell.index <= 23;
    ctx.save();
    if (flipReadable) {
      ctx.translate(W / 2, H / 2);
      ctx.rotate(Math.PI);
      ctx.translate(-W / 2, -H / 2);
    }

    // Nền giấy kem ấm cao cấp
    ctx.fillStyle = isCorner ? '#fff6e3' : '#fffdf7';
    ctx.fillRect(0, 0, W, H);

    // Viền nâu than sắc nét
    ctx.strokeStyle = '#3b2b1e';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, W - 12, H - 12);

    if (cell.type === 'property' && cell.group) {
      const bandH = flipReadable ? 116 : 122;
      ctx.fillStyle = GROUP_COLORS[cell.group];
      if (flipReadable) {
        ctx.fillRect(12, H - 12 - bandH, W - 24, bandH);
        const shine = ctx.createLinearGradient(0, H - 12 - bandH, 0, H - 12);
        shine.addColorStop(0, 'rgba(0,0,0,0.08)');
        shine.addColorStop(1, 'rgba(255,255,255,0.28)');
        ctx.fillStyle = shine;
        ctx.fillRect(12, H - 12 - bandH, W - 24, bandH);
        ctx.strokeStyle = '#2d2016';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(12, H - 12 - bandH);
        ctx.lineTo(W - 12, H - 12 - bandH);
        ctx.stroke();
      } else {
        ctx.fillRect(12, 12, W - 24, bandH);
        const shine = ctx.createLinearGradient(0, 12, 0, 12 + bandH);
        shine.addColorStop(0, 'rgba(255,255,255,0.32)');
        shine.addColorStop(1, 'rgba(0,0,0,0.08)');
        ctx.fillStyle = shine;
        ctx.fillRect(12, 12, W - 24, bandH);
        ctx.strokeStyle = '#2d2016';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(12, 12 + bandH);
        ctx.lineTo(W - 12, 12 + bandH);
        ctx.stroke();
      }

      // Nhãn vùng miền trên dải màu
      ctx.fillStyle = 'rgba(255,255,255,0.96)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 32px ${FONT_BODY}`;
      ctx.fillText(cell.sub?.toUpperCase() ?? '', W / 2, flipReadable ? H - 12 - bandH / 2 : 12 + bandH / 2);

      // Tên tỉnh thành cỡ lớn siêu rõ
      ctx.fillStyle = '#231b15';
      const fontSize = cell.name.length > 10 ? 48 : 54;
      ctx.font = `800 ${fontSize}px ${FONT_HEAD}`;
      const lines = wrapText(ctx, cell.name, W - 36, 2);
      const lineH = fontSize + 4;
      const midY = flipReadable ? 196 : 258;
      const startY = lines.length === 1 ? midY : midY - lineH * 0.45;
      lines.forEach((line, idx) => ctx.fillText(line, W / 2, startY + idx * lineH));

      // Pill giá tiền xanh ngọc nổi bật
      if (cell.price) {
        const pillY = flipReadable ? 46 : H - 118;
        drawRoundedRect(ctx, W / 2 - 114, pillY, 228, 74, 36);
        ctx.fillStyle = '#0f766e';
        ctx.fill();
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#064e3b';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 44px ${FONT_HEAD}`;
        ctx.fillText(formatMoney(cell.price), W / 2, pillY + 39);
      }
    } else if (cell.type === 'beach') {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#e0f2fe');
      bg.addColorStop(1, '#fef9c3');
      ctx.fillStyle = bg;
      ctx.fillRect(12, 12, W - 24, H - 24);

      this.drawBeachGraphic(ctx, W / 2, flipReadable ? 268 : 244, 92);

      ctx.fillStyle = '#0c4a6e';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 44px ${FONT_HEAD}`;
      const lines = wrapText(ctx, cell.name, W - 30, 2);
      const nameY = flipReadable ? 386 : 80;
      lines.forEach((line, idx) => ctx.fillText(line, W / 2, nameY + idx * 44));

      drawRoundedRect(ctx, W / 2 - 112, flipReadable ? 36 : H - 108, 224, 68, 34);
      ctx.fillStyle = '#0284c7';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#075985';
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 40px ${FONT_HEAD}`;
      ctx.fillText(formatMoney(cell.price ?? 200), W / 2, (flipReadable ? 36 : H - 108) + 36);
    } else if (isCorner) {
      const theme: Record<string, { bg: string; accent: string; title: string; sub: string }> = {
        start: { bg: '#dcfce7', accent: '#16a34a', title: 'BẮT ĐẦU', sub: 'Qua +200K · Mở Quà' },
        jail: { bg: '#ffe4e6', accent: '#e11d48', title: 'NHÀ TÙ', sub: 'Tối đa 3 lượt' },
        festival: { bg: '#fef3c7', accent: '#d97706', title: 'LỄ HỘI', sub: 'Chọn ô ×2 thuê' },
        airport: { bg: '#e0f2fe', accent: '#0284c7', title: 'SÂN BAY', sub: 'Bay ô bất kỳ' },
      };
      const t = theme[cell.type] ?? theme.start;
      ctx.fillStyle = t.bg;
      ctx.fillRect(12, 12, W - 24, H - 24);
      ctx.strokeStyle = t.accent;
      ctx.lineWidth = 16;
      ctx.strokeRect(28, 28, W - 56, H - 56);

      if (cell.type === 'jail') {
        this.drawJailBarsGraphic(ctx, W, H);
      } else if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 190) / 2, 74, 190, 190);
      }

      ctx.fillStyle = '#231b15';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 66px ${FONT_HEAD}`;
      ctx.fillText(t.title, W / 2, 336);

      drawRoundedRect(ctx, 56, 392, W - 112, 68, 34);
      ctx.fillStyle = t.accent;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 32px ${FONT_BODY}`;
      ctx.fillText(t.sub, W / 2, 428);
    } else {
      const tintMap: Record<string, string> = {
        chance: '#fef3c7',
        chest: '#e0f2fe',
        tax: '#ffe4e6',
      };
      ctx.fillStyle = tintMap[cell.type] ?? '#fffdf7';
      ctx.fillRect(12, 12, W - 24, H - 24);

      ctx.fillStyle = '#231b15';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 44px ${FONT_HEAD}`;
      const lines = wrapText(ctx, cell.name, W - 36, 2);
      const startY = flipReadable ? (lines.length === 1 ? 404 : 382) : lines.length === 1 ? 92 : 70;
      lines.forEach((l, i) => ctx.fillText(l, W / 2, startY + i * 48));

      if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 170) / 2, flipReadable ? 156 : 162, 170, 170);
      }

      if (cell.taxAmount) {
        drawRoundedRect(ctx, W / 2 - 114, flipReadable ? 42 : H - 114, 228, 70, 35);
        ctx.fillStyle = '#dc2626';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `800 42px ${FONT_HEAD}`;
        ctx.fillText(`-${formatMoney(cell.taxAmount)}`, W / 2, (flipReadable ? 42 : H - 114) + 37);
      } else {
        ctx.fillStyle = '#5c4636';
        ctx.font = `800 32px ${FONT_BODY}`;
        ctx.fillText(cell.type === 'chance' ? 'Rút thẻ' : 'Quà tặng', W / 2, flipReadable ? 76 : H - 72);
      }
    }

    ctx.restore();
    return this.register(canvas, anisotropy);
  }

  createCenterTexture(anisotropy = 4): THREE.CanvasTexture {
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    // Nền công viên xanh mướt tươi sáng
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

    // Lối đi đá kem chữ thập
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

    // Quảng trường trung tâm hình hoa sen / đĩa tròn
    ctx.fillStyle = '#fff5e0';
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d4b483';
    ctx.lineWidth = 12;
    ctx.stroke();

    // Chữ trang trí giữa quảng trường
    ctx.fillStyle = '#0f766e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 50px ${FONT_HEAD}`;
    ctx.fillText('VIỆT NAM', S / 2, S / 2 - 115);

    // Khung bộ thẻ Cơ Hội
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

    // Khung bộ thẻ Khí Vận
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

    // Vệt sóng lấp lánh nhẹ quanh đảo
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
    this.images.clear();
  }
}
