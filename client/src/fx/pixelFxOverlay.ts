// PixelFX 2D Canvas Overlay Engine — Tuyển chọn có Con Sứa phát sáng + Phân vùng môi trường + Tối ưu máy yếu
// - DPR khóa tối đa 1.25; KHÔNG dùng ctx.shadowBlur hay ctx.filter
// - Giới hạn cứng số hiệu ứng đồng thời (max 4 sứa, max 4 bươm bướm, max 2 đom đóm, cap trang trí 6)
// - Tự động ngủ RAF khi document.hidden hoặc hết hiệu ứng đang chạy (0% CPU)
import { clearFrame, composite, createFrame, createFx } from './pixelfx/core/index.js';
import { PIXEL_FX_REGISTRY, type PixelFxId } from './pixelfx/registry';
import type { PixelFxFrame, PixelFxInstance } from './pixelfx/types';
import { store } from '../state';

export type FxAnchor =
  | { kind: 'cell'; cellIndex: number; offsetY?: number }
  | { kind: 'player'; playerId: string; offsetY?: number }
  | { kind: 'card'; playerId: string; offsetX?: number; offsetY?: number }
  | { kind: 'screen'; x: number; y: number }
  | { kind: 'beam'; from: Exclude<FxAnchor, { kind: 'beam' }>; to: Exclude<FxAnchor, { kind: 'beam' }> };

export interface SpawnPixelFxOptions {
  anchor: FxAnchor;
  scale?: number;
  speed?: number;
  maxDuration?: number;
  light?: number;
  alpha?: number;
  decorative?: boolean;
  zoneTag?: 'jellyfish' | 'butterfly' | 'firefly';
  palette?: string[];
  glow?: string[];
  core?: string[];
  sparks?: string[];
  seed?: number;
  angle?: number;
  flip?: boolean;
  extra?: Record<string, unknown>;
}

interface PooledBuffer {
  w: number;
  h: number;
  frame: PixelFxFrame;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imgData: ImageData;
}

interface ActiveSlot {
  id: PixelFxId;
  fx: PixelFxInstance;
  anchor: FxAnchor;
  scale: number;
  speed: number;
  maxDuration: number;
  lightK: number;
  alpha: number;
  decorative: boolean;
  zoneTag?: 'jellyfish' | 'butterfly' | 'firefly';
  elapsed: number;
  frameAccum: number;
  dirty: boolean;
  w: number;
  h: number;
  ox: number;
  oy: number;
  buf: PooledBuffer;
  driftVx: number;
  driftVy: number;
  baseX: number;
  baseY: number;
}

export interface AnchorResolver {
  cellScreenPos: (cellIndex: number) => { x: number; y: number } | null;
  playerScreenPos: (playerId: string) => { x: number; y: number } | null;
}

const MAX_ACTIVE_NORMAL = 12;
const MAX_ACTIVE_ULTRA = 4;
const MAX_DECORATIVE_NORMAL = 6;
const MAX_JELLYFISH = 4;
const MAX_BUTTERFLY = 4;
const MAX_FIREFLY = 2;
const RENDER_STEP_SEC = 1 / 28;

const JELLYFISH_THEMES: Array<{ palette: string[]; glow: string[] }> = [
  {
    // Xanh ngọc phát sáng dịu
    palette: ['#042f2e', '#0f4c4c', '#0d9488', '#14b8a6', '#2dd4bf', '#5eead4', '#ccfbf1', '#ffffff'],
    glow: ['#083344', '#0891b2', '#22d3ee', '#cffafe'],
  },
  {
    // Tím hồng phát sáng mềm
    palette: ['#1e1038', '#3b1c6e', '#6d28d9', '#9333ea', '#c084fc', '#f0abfc', '#fae8ff', '#ffffff'],
    glow: ['#0b3550', '#38bdf8', '#7dd3fc', '#e0f2fe'],
  },
  {
    // Xanh dương đại dương trong trẻo
    palette: ['#082f49', '#0c4a6e', '#0369a1', '#0284c7', '#38bdf8', '#7dd3fc', '#e0f2fe', '#ffffff'],
    glow: ['#064e3b', '#10b981', '#5eead4', '#ccfbf1'],
  },
];

const BUTTERFLY_PALETTES: string[][] = [
  ['#422006', '#713f12', '#ca8a04', '#facc15', '#fef08a', '#fef9c3', '#ffffff'],
  ['#042f2e', '#115e59', '#0d9488', '#2dd4bf', '#5eead4', '#ccfbf1', '#ffffff'],
  ['#431407', '#9a3412', '#ea580c', '#fb923c', '#fdba74', '#ffedd5', '#ffffff'],
  ['#2e1065', '#5b21b6', '#7c3aed', '#a78bfa', '#c4b5fd', '#ede9fe', '#ffffff'],
  ['#500724', '#9d174d', '#ec4899', '#f472b6', '#f9a8d4', '#fce7f3', '#ffffff'],
];

const FIREFLY_PALETTES: string[][] = [
  ['#fde047', '#6ee7b7', '#f9a8d4', '#a5b4fc', '#7dd3fc', '#fdba74'],
  ['#fef08a', '#facc15', '#34d399', '#2dd4bf', '#38bdf8', '#818cf8'],
];

const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

export class PixelFxOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly instances: ActiveSlot[] = [];
  private readonly bufferPool = new Map<string, PooledBuffer[]>();
  private rafId: number | null = null;
  private lastTickMs = 0;
  private paused = false;
  private disposed = false;

  private blackoutCells: number[] = [];
  private blackoutTimerId: number | null = null;
  private ambientActive = false;
  private ambientTimerId: number | null = null;
  private seedSeq = 1;

  constructor(
    container: HTMLElement,
    private readonly resolver: AnchorResolver,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'pixelfx-canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.resize();
    window.addEventListener('resize', this.resize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  get activeCount(): number {
    return this.instances.length;
  }

  get isRunning(): boolean {
    return this.rafId !== null;
  }

  private onVisibilityChange = (): void => {
    if (document.hidden || this.paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (this.instances.length > 0 && !this.disposed) {
      this.startLoop();
    }
  };

  /** Tạm ngủ RAF & ambient khi mở Modal Tủ Đồ 3D để 0% CPU nền */
  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else if (!document.hidden && !this.disposed && this.instances.length > 0) {
      this.startLoop();
    }
  }

  private resize = (): void => {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  };

  private acquireBuffer(w: number, h: number): PooledBuffer {
    const key = `${w}x${h}`;
    const list = this.bufferPool.get(key);
    if (list && list.length > 0) {
      return list.pop()!;
    }
    const frame = createFrame(w, h, 0, 0);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.createImageData(w, h);
    return { w, h, frame, canvas, ctx, imgData };
  }

  private releaseBuffer(buf: PooledBuffer): void {
    const key = `${buf.w}x${buf.h}`;
    let list = this.bufferPool.get(key);
    if (!list) {
      list = [];
      this.bufferPool.set(key, list);
    }
    if (list.length < 4) list.push(buf);
  }

  private resolvePoint(anchor: Exclude<FxAnchor, { kind: 'beam' }>): { x: number; y: number } | null {
    switch (anchor.kind) {
      case 'screen':
        return { x: anchor.x, y: anchor.y };
      case 'cell': {
        const p = this.resolver.cellScreenPos(anchor.cellIndex);
        if (!p) return null;
        return { x: p.x, y: p.y + (anchor.offsetY ?? 0) };
      }
      case 'player': {
        const p = this.resolver.playerScreenPos(anchor.playerId);
        if (!p) return null;
        return { x: p.x, y: p.y + (anchor.offsetY ?? 0) };
      }
      case 'card': {
        const el = document.querySelector<HTMLElement>(`[data-player-card="${CSS.escape(anchor.playerId)}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x: r.left + r.width * 0.5 + (anchor.offsetX ?? 0),
          y: r.top + r.height * 0.5 + (anchor.offsetY ?? 0),
        };
      }
    }
  }

  spawn(id: PixelFxId, opts: SpawnPixelFxOptions): void {
    if (this.disposed || document.hidden || this.paused) return;
    const ultra = store.state.ultraLight;
    if (ultra && opts.decorative) return;

    const mod = PIXEL_FX_REGISTRY[id];
    if (!mod) return;

    const cap = ultra ? MAX_ACTIVE_ULTRA : MAX_ACTIVE_NORMAL;
    if (this.instances.length >= cap) {
      const decIdx = this.instances.findIndex((s) => s.decorative);
      const dropIdx = decIdx >= 0 ? decIdx : 0;
      const dropped = this.instances.splice(dropIdx, 1)[0];
      if (dropped) this.releaseBuffer(dropped.buf);
    }

    const scale = opts.scale ?? 1.4;
    let angle = opts.angle ?? 0;
    const extra: Record<string, unknown> = { ...(opts.extra ?? {}) };

    if (opts.anchor.kind === 'beam') {
      const p1 = this.resolvePoint(opts.anchor.from);
      const p2 = this.resolvePoint(opts.anchor.to);
      if (!p1 || !p2) return;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy);
      angle = Math.atan2(dy, dx);
      if (id === 'projectiles/magic-missile') {
        extra.reach = Math.max(48, Math.min(240, dist / Math.max(0.8, scale)));
        extra.height = 18;
      }
    }

    const [rawW, rawH] = mod.meta.size;
    const [rawOx, rawOy] = mod.meta.origin;
    const w = Math.max(32, Math.min(340, rawW));
    const h = Math.max(32, Math.min(300, rawH));

    const fxOpts: Record<string, unknown> = {
      x: rawOx,
      y: rawOy,
      seed: opts.seed ?? ((this.seedSeq++ * 17) % 997) + 1,
      light: opts.light ?? (ultra ? 0.65 : 1.0),
      angle,
      flip: Boolean(opts.flip),
      ...extra,
    };
    if (opts.palette) fxOpts.palette = opts.palette;
    if (opts.glow) fxOpts.glow = opts.glow;
    if (opts.core) fxOpts.core = opts.core;
    if (opts.sparks) fxOpts.sparks = opts.sparks;

    const fx = createFx(mod, fxOpts);
    const buf = this.acquireBuffer(w, h);
    const speed = opts.speed ?? 1.15;
    const maxDuration = opts.maxDuration ?? (mod.meta.loop ? 2.4 : mod.meta.duration / speed + 0.15);

    const initPt = opts.anchor.kind === 'screen' ? { x: opts.anchor.x, y: opts.anchor.y } : { x: 0, y: 0 };
    const driftVy = opts.zoneTag === 'jellyfish' ? -5.5 - Math.random() * 4 : 0;
    const driftVx = opts.zoneTag === 'jellyfish' ? (Math.random() - 0.5) * 4 : 0;

    this.instances.push({
      id,
      fx,
      anchor: opts.anchor,
      scale,
      speed,
      maxDuration,
      lightK: opts.light ?? 1.0,
      alpha: opts.alpha ?? 1.0,
      decorative: Boolean(opts.decorative),
      zoneTag: opts.zoneTag,
      elapsed: 0,
      frameAccum: RENDER_STEP_SEC,
      dirty: true,
      w,
      h,
      ox: rawOx,
      oy: rawOy,
      buf,
      driftVx,
      driftVy,
      baseX: initPt.x,
      baseY: initPt.y,
    });

    this.startLoop();
  }

  /** Bắn tia năng lượng/pháo sáng hướng từ nguồn tới đích */
  spawnBeam(
    from: Exclude<FxAnchor, { kind: 'beam' }>,
    to: Exclude<FxAnchor, { kind: 'beam' }>,
    palette?: string[],
    scale = 1.45,
  ): void {
    this.spawn('projectiles/magic-missile', {
      anchor: { kind: 'beam', from, to },
      scale,
      speed: 1.45,
      maxDuration: 1.1,
      palette,
    });
  }

  /** Combo Con Sứa phát sáng + bọt sóng sáng mỗi khi đáp/mua 4 ô Bãi Biển */
  spawnBeachJellyfishCombo(cellIndex: number): void {
    const theme = pickOne(JELLYFISH_THEMES);
    this.spawn('critters/jellyfish', {
      anchor: { kind: 'cell', cellIndex, offsetY: -26 },
      scale: 0.72,
      speed: 1.05,
      maxDuration: 2.8,
      alpha: 0.94,
      palette: theme.palette,
      glow: theme.glow,
      zoneTag: 'jellyfish',
    });
    this.spawn('water/splash', {
      anchor: { kind: 'cell', cellIndex, offsetY: -4 },
      scale: 1.25,
      speed: 1.3,
      maxDuration: 1.15,
    });
    this.spawn('water/bubbles', {
      anchor: { kind: 'cell', cellIndex, offsetY: -8 },
      scale: 0.95,
      speed: 1.15,
      maxDuration: 1.9,
      decorative: true,
    });
    this.spawn('water/ripples', {
      anchor: { kind: 'cell', cellIndex, offsetY: 6 },
      scale: 1.0,
      speed: 1.2,
      maxDuration: 1.4,
      decorative: true,
    });
  }

  /** Cập nhật danh sách ô đang bị cúp điện để phát tia sét xẹt định kỳ */
  syncBlackoutCells(cells: number[]): void {
    this.blackoutCells = cells.slice();
    if (this.blackoutCells.length === 0) {
      if (this.blackoutTimerId !== null) {
        window.clearInterval(this.blackoutTimerId);
        this.blackoutTimerId = null;
      }
      return;
    }
    if (this.blackoutTimerId !== null || this.disposed) return;
    this.blackoutTimerId = window.setInterval(() => {
      if (this.disposed || document.hidden || this.paused || store.state.ultraLight || this.blackoutCells.length === 0) return;
      const cellIdx = this.blackoutCells[Math.floor(Math.random() * this.blackoutCells.length)];
      this.spawn('lightning/zap-hit', {
        anchor: { kind: 'cell', cellIndex: cellIdx, offsetY: -10 },
        scale: 0.95,
        speed: 1.25,
        maxDuration: 0.72,
        decorative: true,
      });
    }, 2800);
  }

  /** Xoá ngay các hiệu ứng trang trí khi bật Siêu nhẹ */
  setUltraLight(on: boolean): void {
    if (!on) return;
    for (let i = this.instances.length - 1; i >= 0; i--) {
      if (this.instances[i].decorative) {
        const removed = this.instances.splice(i, 1)[0];
        if (removed) this.releaseBuffer(removed.buf);
      }
    }
    if (this.instances.length === 0) {
      this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  /** Phân vùng môi trường ngoại vi: Con Sứa (mặt biển), Bươm bướm & Đom đóm (đảo góc & khu Lễ Hội) */
  setPlayingAmbient(active: boolean): void {
    if (this.ambientActive === active) return;
    this.ambientActive = active;
    if (!active) {
      if (this.ambientTimerId !== null) {
        window.clearInterval(this.ambientTimerId);
        this.ambientTimerId = null;
      }
      return;
    }
    if (this.ambientTimerId !== null || this.disposed) return;

    // Gieo ngay 2 con sứa bơi nhẹ ở vùng biển ngoài khi mới vào trận
    this.spawnAmbientJellyfish();
    this.spawnAmbientJellyfish();

    this.ambientTimerId = window.setInterval(() => {
      if (this.disposed || document.hidden || this.paused || store.state.ultraLight || !this.ambientActive) return;
      let decCount = 0;
      let jellyCount = 0;
      let bfCount = 0;
      let ffCount = 0;
      for (const s of this.instances) {
        if (!s.decorative) continue;
        decCount++;
        if (s.zoneTag === 'jellyfish') jellyCount++;
        else if (s.zoneTag === 'butterfly') bfCount++;
        else if (s.zoneTag === 'firefly') ffCount++;
      }
      if (decCount >= MAX_DECORATIVE_NORMAL) return;

      const roll = Math.random();
      if (jellyCount < MAX_JELLYFISH && (roll < 0.5 || jellyCount < 2)) {
        this.spawnAmbientJellyfish();
      } else if (bfCount < MAX_BUTTERFLY && roll < 0.82) {
        this.spawnAmbientButterfly();
      } else if (ffCount < MAX_FIREFLY) {
        this.spawnAmbientFirefly();
      }
    }, 3200);
  }

  private spawnAmbientJellyfish(): void {
    if (store.state.ultraLight || this.disposed || document.hidden) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    // 4 vùng mặt nước ngoại vi bên ngoài hình thoi (không bao giờ che chữ trên bàn cờ)
    const zones: Array<[number, number]> = [
      [W * (0.09 + Math.random() * 0.1), H * (0.28 + Math.random() * 0.14)],
      [W * (0.81 + Math.random() * 0.1), H * (0.28 + Math.random() * 0.14)],
      [W * (0.09 + Math.random() * 0.11), H * (0.68 + Math.random() * 0.14)],
      [W * (0.80 + Math.random() * 0.11), H * (0.68 + Math.random() * 0.14)],
    ];
    const [x, y] = pickOne(zones);
    const theme = pickOne(JELLYFISH_THEMES);
    this.spawn('critters/jellyfish', {
      anchor: { kind: 'screen', x, y },
      scale: 0.68 + Math.random() * 0.24,
      speed: 0.72 + Math.random() * 0.28,
      maxDuration: 6.2 + Math.random() * 2.2,
      alpha: 0.86,
      palette: theme.palette,
      glow: theme.glow,
      decorative: true,
      zoneTag: 'jellyfish',
    });
  }

  private spawnAmbientButterfly(): void {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const spots: Array<[number, number]> = [
      [W * 0.14, H * 0.18],
      [W * 0.86, H * 0.18],
      [W * 0.42 + Math.random() * W * 0.16, H * 0.11],
      [W * 0.12, H * 0.82],
      [W * 0.88, H * 0.82],
    ];
    const [x, y] = pickOne(spots);
    this.spawn('critters/butterfly', {
      anchor: { kind: 'screen', x, y },
      scale: 0.85 + Math.random() * 0.35,
      speed: 0.85 + Math.random() * 0.35,
      maxDuration: 3.6 + Math.random() * 1.4,
      alpha: 0.9,
      palette: pickOne(BUTTERFLY_PALETTES),
      flip: Math.random() < 0.5,
      decorative: true,
      zoneTag: 'butterfly',
    });
  }

  private spawnAmbientFirefly(): void {
    const W = window.innerWidth;
    const x = W * (0.4 + Math.random() * 0.2);
    const y = 70 + Math.random() * 80;
    this.spawn('nature/firefly-motes', {
      anchor: { kind: 'screen', x, y },
      scale: 1.0 + Math.random() * 0.25,
      speed: 0.88,
      maxDuration: 4.8,
      alpha: 0.85,
      palette: pickOne(FIREFLY_PALETTES),
      decorative: true,
      zoneTag: 'firefly',
    });
  }

  /** Hiệu ứng lấp lánh nhẹ khi đổi thú cưng trong Tủ Đồ */
  spawnWardrobeSparkle(x: number, y: number): void {
    if (store.state.ultraLight || this.disposed || this.paused) return;
    this.spawn('pickups/power-star', {
      anchor: { kind: 'screen', x, y },
      scale: 1.0,
      speed: 1.4,
      maxDuration: 0.9,
    });
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed || document.hidden || this.paused) return;
    this.lastTickMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.disposed || document.hidden || this.paused) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    this.ctx.imageSmoothingEnabled = false;

    for (let i = this.instances.length - 1; i >= 0; i--) {
      const slot = this.instances[i];
      slot.elapsed += dt;
      slot.frameAccum += dt;
      if (slot.elapsed >= slot.maxDuration || slot.fx.done()) {
        this.releaseBuffer(slot.buf);
        this.instances.splice(i, 1);
        continue;
      }

      if (slot.frameAccum >= RENDER_STEP_SEC) {
        const stepDt = Math.min(0.06, slot.frameAccum * slot.speed);
        slot.frameAccum = 0;
        slot.fx.update(stepDt);
        slot.dirty = true;
      }

      let pt =
        slot.anchor.kind === 'beam' ? this.resolvePoint(slot.anchor.from) : this.resolvePoint(slot.anchor);
      if (!pt) continue;
      if (slot.zoneTag === 'jellyfish' && slot.anchor.kind === 'screen') {
        pt = {
          x: slot.baseX + slot.driftVx * slot.elapsed + Math.sin(slot.elapsed * 1.1) * 8,
          y: slot.baseY + slot.driftVy * slot.elapsed,
        };
      }

      if (slot.dirty) {
        slot.dirty = false;
        clearFrame(slot.buf.frame);
        slot.fx.draw(slot.buf.frame);
        composite(slot.buf.frame, slot.buf.imgData.data, null, slot.lightK);
        slot.buf.ctx.putImageData(slot.buf.imgData, 0, 0);
      }

      const drawW = slot.w * slot.scale;
      const drawH = slot.h * slot.scale;
      const drawX = Math.round(pt.x - slot.ox * slot.scale);
      const drawY = Math.round(pt.y - slot.oy * slot.scale);

      const fadeIn = slot.decorative ? Math.min(1, slot.elapsed / 0.45) : 1;
      const fadeRemaining = slot.maxDuration - slot.elapsed;
      const fadeOut = fadeRemaining < 0.4 ? Math.max(0, fadeRemaining / 0.4) : 1;
      this.ctx.globalAlpha = slot.alpha * fadeIn * fadeOut;
      this.ctx.drawImage(slot.buf.canvas, drawX, drawY, drawW, drawH);
    }
    this.ctx.globalAlpha = 1;

    if (this.instances.length > 0) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.blackoutTimerId !== null) {
      window.clearInterval(this.blackoutTimerId);
      this.blackoutTimerId = null;
    }
    if (this.ambientTimerId !== null) {
      window.clearInterval(this.ambientTimerId);
      this.ambientTimerId = null;
    }
    this.instances.length = 0;
    this.bufferPool.clear();
    this.canvas.remove();
  }
}
