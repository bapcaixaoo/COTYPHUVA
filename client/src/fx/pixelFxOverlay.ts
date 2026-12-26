// PixelFX 2D Canvas Overlay Engine
// - Phủ nhẹ lên trên khung 3D (pointer-events: none)
// - Quy đổi trực tiếp toạ độ 3D (ô đất / quân cờ / thẻ người chơi) -> màn hình (x, y) mỗi frame
// - Tự động NGỦ (0% CPU) khi không có hiệu ứng nào đang chạy
// - Giới hạn số hiệu ứng đồng thời (pool/cap) & tôn trọng Chế độ Siêu nhẹ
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
  palette?: string[];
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
  elapsed: number;
  frameAccum: number;
  dirty: boolean;
  w: number;
  h: number;
  ox: number;
  oy: number;
  buf: PooledBuffer;
}

export interface AnchorResolver {
  cellScreenPos: (cellIndex: number) => { x: number; y: number } | null;
  playerScreenPos: (playerId: string) => { x: number; y: number } | null;
}

const MAX_ACTIVE_NORMAL = 10;
const MAX_ACTIVE_ULTRA = 4;
const RENDER_STEP_SEC = 1 / 30;

export class PixelFxOverlay {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly instances: ActiveSlot[] = [];
  private readonly bufferPool = new Map<string, PooledBuffer[]>();
  private rafId: number | null = null;
  private lastTickMs = 0;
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
  }

  get activeCount(): number {
    return this.instances.length;
  }

  get isRunning(): boolean {
    return this.rafId !== null;
  }

  private resize = (): void => {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.ctx.imageSmoothingEnabled = false;
    }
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
    if (this.disposed || document.hidden) return;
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

    const scale = opts.scale ?? 1.5;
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
        extra.reach = Math.max(48, Math.min(180, dist / Math.max(0.8, scale)));
        extra.height = 18;
      }
    }

    const [rawW, rawH] = mod.meta.size;
    const [rawOx, rawOy] = mod.meta.origin;
    const w = Math.max(32, Math.min(360, rawW));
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
    if (opts.core) fxOpts.core = opts.core;
    if (opts.sparks) fxOpts.sparks = opts.sparks;

    const fx = createFx(mod, fxOpts);
    const buf = this.acquireBuffer(w, h);
    const speed = opts.speed ?? 1.15;
    const maxDuration = opts.maxDuration ?? (mod.meta.loop ? 2.2 : mod.meta.duration / speed + 0.15);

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
      elapsed: 0,
      frameAccum: RENDER_STEP_SEC,
      dirty: true,
      w,
      h,
      ox: rawOx,
      oy: rawOy,
      buf,
    });

    this.startLoop();
  }

  /** Bắn tia năng lượng/đồng xu hướng từ nguồn tới đích */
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
      maxDuration: 1.15,
      palette,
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
      if (this.disposed || document.hidden || store.state.ultraLight || this.blackoutCells.length === 0) return;
      const cellIdx = this.blackoutCells[Math.floor(Math.random() * this.blackoutCells.length)];
      this.spawn('lightning/zap-hit', {
        anchor: { kind: 'cell', cellIndex: cellIdx, offsetY: -12 },
        scale: 1.0,
        speed: 1.25,
        maxDuration: 0.72,
        decorative: true,
      });
    }, 2600);
  }

  /** Bật/tắt hiệu ứng môi trường nhẹ ở rìa màn hình khi đang chơi */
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
    this.ambientTimerId = window.setInterval(() => {
      if (this.disposed || document.hidden || store.state.ultraLight || !this.ambientActive) return;
      if (this.instances.length >= 2) return;
      const isLeft = Math.random() < 0.5;
      if (Math.random() < 0.5) {
        this.spawn('critters/butterfly', {
          anchor: {
            kind: 'screen',
            x: isLeft ? 150 + Math.random() * 140 : window.innerWidth - 180 - Math.random() * 120,
            y: 180 + Math.random() * 240,
          },
          scale: 1.15,
          maxDuration: 3.1,
          alpha: 0.88,
          decorative: true,
        });
      } else {
        this.spawn('weather/cherry-blossoms', {
          anchor: { kind: 'screen', x: window.innerWidth * 0.5, y: 120 },
          scale: 2.0,
          maxDuration: 3.8,
          alpha: 0.48,
          decorative: true,
        });
      }
    }, 11500);
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed) return;
    this.lastTickMs = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.disposed) return;

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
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

      const pt =
        slot.anchor.kind === 'beam' ? this.resolvePoint(slot.anchor.from) : this.resolvePoint(slot.anchor);
      if (!pt) continue;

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

      const fadeRemaining = slot.maxDuration - slot.elapsed;
      const fadeAlpha = fadeRemaining < 0.3 ? Math.max(0, fadeRemaining / 0.3) : 1;
      this.ctx.globalAlpha = slot.alpha * fadeAlpha;
      this.ctx.drawImage(slot.buf.canvas, drawX, drawY, drawW, drawH);
    }
    this.ctx.globalAlpha = 1;

    // Tự động NGỦ (0% CPU) ngay khi hết hiệu ứng
    if (this.instances.length > 0) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.resize);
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
