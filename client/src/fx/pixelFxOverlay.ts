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

  private ambientActive = false;
  private ambientTimerId: number | null = null;
  private victoryTimers: number[] = [];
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

  public resize = (): void => {
    const w = Math.max(240, window.innerWidth);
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
    // Chỉ spawn ở 4 vùng mặt nước NGOÀI bàn cờ hình thoi (tuyệt đối không đè lên bàn cờ)
    const zones: Array<[number, number]> = [
      [W * (0.04 + Math.random() * 0.09), H * (0.22 + Math.random() * 0.14)],
      [W * (0.87 + Math.random() * 0.09), H * (0.22 + Math.random() * 0.14)],
      [W * (0.04 + Math.random() * 0.1), H * (0.68 + Math.random() * 0.16)],
      [W * (0.86 + Math.random() * 0.1), H * (0.68 + Math.random() * 0.16)],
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
    // Chỉ bay ở 4 góc ngoại vi hoàn toàn ngoài bàn cờ
    const spots: Array<[number, number]> = [
      [W * (0.05 + Math.random() * 0.08), H * (0.14 + Math.random() * 0.08)],
      [W * (0.87 + Math.random() * 0.08), H * (0.14 + Math.random() * 0.08)],
      [W * (0.05 + Math.random() * 0.09), H * (0.8 + Math.random() * 0.1)],
      [W * (0.86 + Math.random() * 0.09), H * (0.8 + Math.random() * 0.1)],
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
    const H = window.innerHeight;
    const leftSide = Math.random() < 0.5;
    const x = leftSide ? W * (0.04 + Math.random() * 0.09) : W * (0.87 + Math.random() * 0.09);
    const y = H * (0.38 + Math.random() * 0.24);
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

  /** Combo pháo hoa + hoa giấy + hào quang ăn mừng chiến thắng (chạy gọn mượt cả ở Chế độ Siêu nhẹ) */
  playVictoryCelebration(winnerId: string | null): void {
    this.stopVictoryCelebration();
    if (this.disposed || document.hidden || this.paused) return;
    const ultra = store.state.ultraLight;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const scaleK = Math.max(0.72, Math.min(1.35, Math.min(W / 1280, H / 720) * 1.15));

    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        if (!this.disposed && !document.hidden && !this.paused) fn();
      }, ms);
      this.victoryTimers.push(id);
    };

    // Wave 0: Confetti + Achievement / Sunburst around center banner
    this.spawn('ui/confetti', {
      anchor: { kind: 'screen', x: W * 0.5, y: H * 0.62 },
      scale: 1.55 * scaleK,
      speed: 1.15,
      maxDuration: 2.8,
      decorative: false,
    });
    if (ultra) {
      // Giữ giới hạn hạt hợp lý cho máy yếu nhưng vẫn rực rỡ cảm xúc
      this.spawn('explosions/firework-burst', {
        anchor: { kind: 'screen', x: W * 0.25, y: H * 0.28 },
        scale: 1.05 * scaleK,
        speed: 1.25,
        maxDuration: 2.2,
        decorative: false,
      });
      later(420, () => {
        this.spawn('explosions/firework-burst', {
          anchor: { kind: 'screen', x: W * 0.75, y: H * 0.28 },
          scale: 1.05 * scaleK,
          speed: 1.25,
          maxDuration: 2.2,
          palette: ['#0c2a3a', '#0369a1', '#0ea5e9', '#38bdf8', '#7dd3fc', '#e0f2fe', '#ffffff'],
          decorative: false,
        });
      });
      later(950, () => {
        this.spawn('ui/achievement', {
          anchor: { kind: 'screen', x: W * 0.5, y: H * 0.36 },
          scale: 1.25 * scaleK,
          speed: 1.1,
          maxDuration: 2.0,
          decorative: false,
        });
      });
      return;
    }

    this.spawn('holy/sunburst', {
      anchor: { kind: 'screen', x: W * 0.5, y: H * 0.36 },
      scale: 1.65 * scaleK,
      speed: 1.1,
      maxDuration: 2.5,
      alpha: 0.78,
      decorative: false,
    });
    this.spawn('explosions/firework-rocket', {
      anchor: { kind: 'screen', x: W * 0.18, y: H * 0.85 },
      scale: 1.15 * scaleK,
      speed: 1.25,
      maxDuration: 2.5,
      decorative: false,
    });
    later(240, () => {
      this.spawn('explosions/firework-rocket', {
        anchor: { kind: 'screen', x: W * 0.82, y: H * 0.85 },
        scale: 1.15 * scaleK,
        speed: 1.25,
        maxDuration: 2.5,
        palette: ['#3d0a33', '#701560', '#be185d', '#ec4899', '#f9a8d4', '#fce7f3', '#ffffff'],
        decorative: false,
      });
    });
    later(550, () => {
      this.spawn('ui/achievement', {
        anchor: winnerId ? { kind: 'player', playerId: winnerId, offsetY: -22 } : { kind: 'screen', x: W * 0.5, y: H * 0.44 },
        scale: 1.2 * scaleK,
        speed: 1.15,
        maxDuration: 2.1,
        decorative: false,
      });
    });
    later(780, () => {
      this.spawn('explosions/firework-burst', {
        anchor: { kind: 'screen', x: W * 0.32, y: H * 0.24 },
        scale: 1.1 * scaleK,
        speed: 1.2,
        maxDuration: 2.1,
        decorative: false,
      });
      this.spawn('explosions/firework-burst', {
        anchor: { kind: 'screen', x: W * 0.68, y: H * 0.22 },
        scale: 1.1 * scaleK,
        speed: 1.2,
        maxDuration: 2.1,
        palette: ['#042f2e', '#0f766e', '#14b8a6', '#2dd4bf', '#99f6e4', '#ccfbf1', '#ffffff'],
        decorative: false,
      });
    });
    later(1450, () => {
      this.spawn('ui/confetti', {
        anchor: { kind: 'screen', x: W * 0.5, y: H * 0.58 },
        scale: 1.35 * scaleK,
        speed: 1.2,
        maxDuration: 1.9,
        decorative: false,
      });
    });
  }

  stopVictoryCelebration(): void {
    for (const id of this.victoryTimers) window.clearTimeout(id);
    this.victoryTimers.length = 0;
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
    this.stopVictoryCelebration();
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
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
