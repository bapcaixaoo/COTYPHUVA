import * as THREE from 'three';
import { BOARD, GROUP_COLORS, formatMoney, type Cell } from '../../../shared/board';

const FONT_HEAD = "'Baloo 2', 'Nunito', 'Segoe UI', system-ui, sans-serif";
const FONT_BODY = "'Nunito', 'Segoe UI', system-ui, sans-serif";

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
  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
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
      if (c.flag) paths.add(`/assets/flags/${c.flag}.svg`);
      if (c.icon) paths.add(`/assets/emoji/${c.icon}.png`);
    }
    await Promise.all(
      Array.from(paths).map(async (url) => {
        const img = await loadImage(url);
        if (img) this.images.set(url, img);
      }),
    );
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

  createTileTexture(cell: Cell, anisotropy = 4): THREE.CanvasTexture {
    const isCorner = cell.index % 10 === 0;
    const W = isCorner ? 384 : 256;
    const H = 384;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // Nền giấy kem ấm in thủ công
    ctx.fillStyle = isCorner ? '#fff6e5' : '#fff9ee';
    ctx.fillRect(0, 0, W, H);

    // Viền nâu gỗ sắc nét kiểu thẻ in đồ chơi
    ctx.strokeStyle = '#5c4636';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    if (cell.type === 'property' && cell.group) {
      const bandH = 84;
      ctx.fillStyle = GROUP_COLORS[cell.group];
      ctx.fillRect(8, 8, W - 16, bandH);

      const shine = ctx.createLinearGradient(0, 8, 0, 8 + bandH);
      shine.addColorStop(0, 'rgba(255,255,255,0.32)');
      shine.addColorStop(1, 'rgba(0,0,0,0.08)');
      ctx.fillStyle = shine;
      ctx.fillRect(8, 8, W - 16, bandH);

      ctx.strokeStyle = '#4a3728';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(8, 8 + bandH);
      ctx.lineTo(W - 8, 8 + bandH);
      ctx.stroke();

      if (cell.flag) {
        const flagImg = this.images.get(`/assets/flags/${cell.flag}.svg`);
        if (flagImg) {
          const fw = 68;
          const fh = 46;
          const fx = (W - fw) / 2;
          const fy = 108;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(fx - 3, fy - 3, fw + 6, fh + 6);
          ctx.drawImage(flagImg, fx, fy, fw, fh);
          ctx.strokeStyle = 'rgba(43, 33, 24, 0.25)';
          ctx.lineWidth = 2;
          ctx.strokeRect(fx, fy, fw, fh);
        }
      }

      ctx.fillStyle = '#2b2118';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 31px ${FONT_BODY}`;
      const lines = wrapText(ctx, cell.name, W - 28, 2);
      const lineH = 36;
      const startY = lines.length === 1 ? 218 : 202;
      lines.forEach((line, idx) => ctx.fillText(line, W / 2, startY + idx * lineH));

      if (cell.price) {
        ctx.fillStyle = '#0f766e';
        ctx.font = `800 38px ${FONT_HEAD}`;
        ctx.fillText(formatMoney(cell.price), W / 2, H - 56);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.font = `800 21px ${FONT_BODY}`;
      ctx.fillText(`#${cell.index}`, W - 36, 30);
    } else if (isCorner) {
      const bgMap: Record<string, string> = {
        go: '#dcfce7',
        jail: '#ffe4e6',
        parking: '#dcfce7',
        gotojail: '#fef3c7',
      };
      ctx.fillStyle = bgMap[cell.type] ?? '#fff6e5';
      ctx.fillRect(8, 8, W - 16, H - 16);

      const accentMap: Record<string, string> = {
        go: '#16a34a',
        jail: '#e11d48',
        parking: '#15803d',
        gotojail: '#d97706',
      };
      ctx.strokeStyle = accentMap[cell.type] ?? '#5c4636';
      ctx.lineWidth = 10;
      ctx.strokeRect(20, 20, W - 40, H - 40);

      if (cell.type === 'parking') {
        // Vẽ biểu tượng công viên (cây xanh + hoa nhỏ) đồng bộ sa bàn diorama
        const cx = W / 2;
        ctx.fillStyle = '#86efac';
        ctx.beginPath();
        ctx.ellipse(cx, 198, 78, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8b5a2b';
        ctx.fillRect(cx - 11, 146, 22, 54);
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.arc(cx - 24, 128, 36, 0, Math.PI * 2);
        ctx.arc(cx + 24, 128, 36, 0, Math.PI * 2);
        ctx.arc(cx, 102, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(cx - 10, 96, 18, 0, Math.PI * 2);
        ctx.fill();
        // Hai bông hoa nhỏ
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(cx - 48, 192, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(cx + 46, 194, 8, 0, Math.PI * 2);
        ctx.fill();
      } else if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 132) / 2, 74, 132, 132);
      }

      ctx.fillStyle = '#2b2118';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 40px ${FONT_HEAD}`;
      const label = cell.type === 'parking' ? 'CÔNG VIÊN' : cell.name.toUpperCase();
      ctx.fillText(label, W / 2, 266);

      const sub = cell.type === 'parking' ? 'Nghỉ miễn phí' : cell.sub;
      if (sub) {
        ctx.fillStyle = '#5c4636';
        ctx.font = `700 23px ${FONT_BODY}`;
        const lines = wrapText(ctx, sub, W - 58, 2);
        lines.forEach((l, i) => ctx.fillText(l, W / 2, 314 + i * 28));
      }
    } else {
      const tintMap: Record<string, string> = {
        chance: '#fef3c7',
        chest: '#e0f2fe',
        tax: '#ffe4e6',
        station: '#f1f5f9',
        utility: '#ecfccb',
      };
      ctx.fillStyle = tintMap[cell.type] ?? '#fff9ee';
      ctx.fillRect(8, 8, W - 16, H - 16);

      ctx.fillStyle = '#2b2118';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 28px ${FONT_BODY}`;
      const lines = wrapText(ctx, cell.name, W - 26, 2);
      const startY = lines.length === 1 ? 66 : 52;
      lines.forEach((l, i) => ctx.fillText(l, W / 2, startY + i * 34));

      if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 114) / 2, 136, 114, 114);
      }

      if (cell.price) {
        ctx.fillStyle = '#0f766e';
        ctx.font = `800 37px ${FONT_HEAD}`;
        ctx.fillText(formatMoney(cell.price), W / 2, H - 56);
      } else if (cell.taxAmount) {
        ctx.fillStyle = '#dc2626';
        ctx.font = `800 36px ${FONT_HEAD}`;
        ctx.fillText(`-${formatMoney(cell.taxAmount)}`, W / 2, H - 56);
      } else if (cell.sub) {
        ctx.fillStyle = '#5c4636';
        ctx.font = `700 23px ${FONT_BODY}`;
        ctx.fillText(cell.sub, W / 2, H - 56);
      }
    }

    return this.register(canvas, anisotropy);
  }

  createCenterTexture(anisotropy = 4): THREE.CanvasTexture {
    const S = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
    const ctx = canvas.getContext('2d')!;

    // Nền công viên cỏ xanh pastel tươi sáng, ấm áp
    const grad = ctx.createRadialGradient(S / 2, S / 2, 80, S / 2, S / 2, S * 0.7);
    grad.addColorStop(0, '#9be08a');
    grad.addColorStop(0.65, '#7bc879');
    grad.addColorStop(1, '#5fb066');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Chấm cỏ nhẹ phong cách đồ chơi
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (let y = 64; y < S; y += 96) {
      for (let x = 64; x < S; x += 96) {
        ctx.beginPath();
        ctx.arc(x + ((y / 96) % 2) * 48, y, 22, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Lối đi đá kem giữa quảng trường
    ctx.strokeStyle = 'rgba(255, 249, 238, 0.45)';
    ctx.lineWidth = 54;
    ctx.beginPath();
    ctx.moveTo(S / 2, 160);
    ctx.lineTo(S / 2, S - 160);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(160, S / 2);
    ctx.lineTo(S - 160, S / 2);
    ctx.stroke();

    // Vòng quảng trường trung tâm
    ctx.fillStyle = '#f5ead6';
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 175, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d6c19e';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Khung bộ thẻ Cơ Hội
    ctx.save();
    ctx.translate(270, 725);
    ctx.rotate(-0.18);
    drawRoundedRect(ctx, -92, -60, 184, 120, 16);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();

    // Khung bộ thẻ Khí Vận
    ctx.save();
    ctx.translate(754, 299);
    ctx.rotate(-0.18);
    drawRoundedRect(ctx, -92, -60, 184, 120, 16);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();

    return this.register(canvas, anisotropy);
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

      ctx.fillStyle = v === 1 ? '#ef4444' : '#2b2118';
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
