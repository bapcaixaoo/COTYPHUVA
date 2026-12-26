export interface PixelFxMeta {
  name?: string;
  desc?: string;
  tags?: string[];
  size: [number, number];
  origin: [number, number];
  duration: number;
  loop?: boolean;
  fps?: number;
  bg?: string;
  options?: Record<string, unknown>;
}

export interface PixelFxModule {
  meta: PixelFxMeta;
  create?: (opts: Record<string, unknown>) => unknown;
  draw?: (p: unknown, t: number, opts: Record<string, unknown>) => void;
  drawBack?: (p: unknown, t: number, opts: Record<string, unknown>) => void;
}

export interface PixelFxFrame {
  w: number;
  h: number;
  ox: number;
  oy: number;
  color: Uint32Array;
  light: Uint32Array;
}

export interface PixelFxInstance {
  meta: PixelFxMeta;
  options: Record<string, unknown>;
  readonly t: number;
  update(dt: number): void;
  draw(frame: PixelFxFrame, layer?: 'back' | 'front'): void;
  stop(): void;
  done(): boolean;
}
