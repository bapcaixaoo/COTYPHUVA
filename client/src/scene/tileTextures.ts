import * as THREE from 'three';
import { BOARD, GROUP_COLORS, formatMoney, type Cell } from '../../../shared/board';

const FONT_STACK = "'Segoe UI', system-ui, -apple-system, Roboto, 'Noto Sans', Arial, sans-serif";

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
  // Cắt ngắn nhẹ nếu dòng cuối vẫn quá rộng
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

    // Nền kem sáng giúp chữ tiếng Việt sắc nét
    ctx.fillStyle = isCorner ? '#f5efe0' : '#f7f4eb';
    ctx.fillRect(0, 0, W, H);

    // Viền mảnh
    ctx.strokeStyle = '#1f2d28';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    if (cell.type === 'property' && cell.group) {
      const bandH = 82;
      ctx.fillStyle = GROUP_COLORS[cell.group];
      ctx.fillRect(8, 8, W - 16, bandH);
      ctx.strokeStyle = '#1f2d28';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(8, 8 + bandH);
      ctx.lineTo(W - 8, 8 + bandH);
      ctx.stroke();

      // Cờ quốc gia
      if (cell.flag) {
        const flagImg = this.images.get(`/assets/flags/${cell.flag}.svg`);
        if (flagImg) {
          const fw = 68;
          const fh = 46;
          const fx = (W - fw) / 2;
          const fy = 104;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(fx - 3, fy - 3, fw + 6, fh + 6);
          ctx.drawImage(flagImg, fx, fy, fw, fh);
          ctx.strokeStyle = 'rgba(0,0,0,0.28)';
          ctx.lineWidth = 2;
          ctx.strokeRect(fx, fy, fw, fh);
        }
      }

      // Tên thành phố
      ctx.fillStyle = '#13201c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 32px ${FONT_STACK}`;
      const lines = wrapText(ctx, cell.name, W - 28, 2);
      const lineH = 38;
      const startY = lines.length === 1 ? 215 : 200;
      lines.forEach((line, idx) => ctx.fillText(line, W / 2, startY + idx * lineH));

      // Giá
      if (cell.price) {
        ctx.fillStyle = '#14532d';
        ctx.font = `800 36px ${FONT_STACK}`;
        ctx.fillText(formatMoney(cell.price), W / 2, H - 56);
      }

      // Số ô nhỏ
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = `700 22px ${FONT_STACK}`;
      ctx.fillText(`#${cell.index}`, W - 36, 30);
    } else if (isCorner) {
      // Accent theo góc
      const bgMap: Record<string, string> = {
        go: '#dcfce7',
        jail: '#fee2e2',
        parking: '#e0f2fe',
        gotojail: '#fef3c7',
      };
      ctx.fillStyle = bgMap[cell.type] ?? '#f5efe0';
      ctx.fillRect(8, 8, W - 16, H - 16);

      const accentMap: Record<string, string> = {
        go: '#15803d',
        jail: '#b91c1c',
        parking: '#0369a1',
        gotojail: '#b45309',
      };
      ctx.strokeStyle = accentMap[cell.type] ?? '#1f2d28';
      ctx.lineWidth = 10;
      ctx.strokeRect(18, 18, W - 36, H - 36);

      // Icon
      if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 138) / 2, 76, 138, 138);
      }

      ctx.fillStyle = '#13201c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 40px ${FONT_STACK}`;
      ctx.fillText(cell.name.toUpperCase(), W / 2, 266);

      if (cell.sub) {
        ctx.fillStyle = '#334155';
        ctx.font = `700 24px ${FONT_STACK}`;
        const lines = wrapText(ctx, cell.sub, W - 56, 2);
        lines.forEach((l, i) => ctx.fillText(l, W / 2, 314 + i * 28));
      }
    } else {
      // Ô đặc biệt: Ga, Sân bay, Điện/Nước, Cơ Hội, Khí Vận, Thuế
      const tintMap: Record<string, string> = {
        chance: '#fef3c7',
        chest: '#e0f2fe',
        tax: '#fee2e2',
        station: '#eef2f6',
        utility: '#ecfccb',
      };
      ctx.fillStyle = tintMap[cell.type] ?? '#f7f4eb';
      ctx.fillRect(8, 8, W - 16, H - 16);

      // Tên ô
      ctx.fillStyle = '#13201c';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 30px ${FONT_STACK}`;
      const lines = wrapText(ctx, cell.name, W - 26, 2);
      const startY = lines.length === 1 ? 66 : 52;
      lines.forEach((l, i) => ctx.fillText(l, W / 2, startY + i * 34));

      // Icon emoji
      if (cell.icon) {
        const img = this.images.get(`/assets/emoji/${cell.icon}.png`);
        if (img) ctx.drawImage(img, (W - 118) / 2, 134, 118, 118);
      }

      // Giá hoặc mô tả thuế
      if (cell.price) {
        ctx.fillStyle = '#14532d';
        ctx.font = `800 35px ${FONT_STACK}`;
        ctx.fillText(formatMoney(cell.price), W / 2, H - 56);
      } else if (cell.taxAmount) {
        ctx.fillStyle = '#b91c1c';
        ctx.font = `800 34px ${FONT_STACK}`;
        ctx.fillText(`-${formatMoney(cell.taxAmount)}`, W / 2, H - 56);
      } else if (cell.sub) {
        ctx.fillStyle = '#475569';
        ctx.font = `700 24px ${FONT_STACK}`;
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

    // Nền sân trung tâm ngọc lục bảo sang trọng
    const grad = ctx.createRadialGradient(S / 2, S / 2, 80, S / 2, S / 2, S * 0.65);
    grad.addColorStop(0, '#234a3d');
    grad.addColorStop(1, '#163128');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, S, S);

    // Viền vàng đồng
    ctx.strokeStyle = 'rgba(244, 196, 78, 0.45)';
    ctx.lineWidth = 8;
    ctx.strokeRect(28, 28, S - 56, S - 56);

    ctx.strokeStyle = 'rgba(148, 210, 189, 0.25)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, 165, 0, Math.PI * 2);
    ctx.stroke();

    // Khung bộ thẻ Cơ Hội
    ctx.save();
    ctx.translate(230, 740);
    ctx.rotate(-0.22);
    drawRoundedRect(ctx, -105, -68, 210, 136, 14);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
    ctx.fill();
    ctx.strokeStyle = '#f4c44e';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillText('CƠ HỘI', 0, -4);
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(253, 230, 138, 0.8)';
    ctx.fillText('THẺ MAY RỦI', 0, 28);
    ctx.restore();

    // Khung bộ thẻ Khí Vận
    ctx.save();
    ctx.translate(794, 284);
    ctx.rotate(-0.22);
    drawRoundedRect(ctx, -105, -68, 210, 136, 14);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#bae6fd';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 28px ${FONT_STACK}`;
    ctx.fillText('KHÍ VẬN', 0, -4);
    ctx.font = `600 18px ${FONT_STACK}`;
    ctx.fillStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.fillText('KHO BÁU CHUNG', 0, 28);
    ctx.restore();

    // Tiêu đề chính trên mặt bàn
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f4c44e';
    ctx.font = `900 72px ${FONT_STACK}`;
    ctx.fillText('CỜ TỶ PHÚ', S / 2, 290);

    ctx.fillStyle = 'rgba(238, 246, 243, 0.85)';
    ctx.font = `700 28px ${FONT_STACK}`;
    ctx.fillText('PHIÊN BẢN 3D ONLINE', S / 2, 345);

    ctx.fillStyle = 'rgba(154, 179, 170, 0.78)';
    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.fillText('VIỆT NAM  •  THẾ GIỚI  •  PROVABLY FAIR', S / 2, S - 92);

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
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 8;
      drawRoundedRect(ctx, 5, 5, S - 10, S - 10, 18);
      ctx.stroke();

      ctx.fillStyle = v === 1 ? '#dc2626' : '#16213e';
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
