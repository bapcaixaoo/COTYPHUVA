import * as THREE from 'three';

type SpriteKind = 'smoke' | 'star' | 'spark' | 'circle' | 'flare' | 'magic' | 'twirl';

const SPRITE_FILES: Record<SpriteKind, string> = {
  smoke: '/assets/kenney/particles/smoke_04.png',
  star: '/assets/kenney/particles/star_07.png',
  spark: '/assets/kenney/particles/spark_01.png',
  circle: '/assets/kenney/particles/circle_05.png',
  flare: '/assets/kenney/particles/flare_01.png',
  magic: '/assets/kenney/particles/magic_03.png',
  twirl: '/assets/kenney/particles/twirl_02.png',
};

interface ParticleSlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  active: boolean;
  startTime: number;
  durationMs: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  spin: number;
}

const POOL_SIZE = 104;

export class ParticleSystem {
  readonly group = new THREE.Group();
  private readonly textures = new Map<SpriteKind, THREE.Texture>();
  private readonly pool: ParticleSlot[] = [];
  private cursor = 0;
  private disposed = false;

  constructor() {
    const loader = new THREE.TextureLoader();
    for (const [kind, url] of Object.entries(SPRITE_FILES) as [SpriteKind, string][]) {
      const tex = loader.load(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.set(kind, tex);
    }

    const fallbackTex = this.textures.get('circle')!;
    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: fallbackTex,
        color: '#ffffff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.pool.push({
        sprite,
        mat,
        active: false,
        startTime: 0,
        durationMs: 500,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        startScale: 0.2,
        endScale: 0.6,
        baseOpacity: 1,
        spin: 0,
      });
    }
  }

  private spawn(opts: {
    kind: SpriteKind;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    gravity?: number;
    color: string;
    startScale: number;
    endScale: number;
    durationMs: number;
    opacity?: number;
    additive?: boolean;
    spin?: number;
  }): void {
    if (this.disposed) return;
    const slot = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % POOL_SIZE;

    const tex = this.textures.get(opts.kind);
    if (tex) slot.mat.map = tex;
    slot.mat.color.set(opts.color);
    slot.mat.blending = opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    slot.mat.opacity = opts.opacity ?? 0.92;
    slot.mat.rotation = Math.random() * Math.PI * 2;
    slot.mat.needsUpdate = true;

    slot.sprite.position.set(opts.x, opts.y, opts.z);
    slot.sprite.scale.setScalar(opts.startScale);
    slot.sprite.visible = true;

    slot.active = true;
    slot.startTime = performance.now();
    slot.durationMs = opts.durationMs;
    slot.vx = opts.vx;
    slot.vy = opts.vy;
    slot.vz = opts.vz;
    slot.gravity = opts.gravity ?? -2.4;
    slot.startScale = opts.startScale;
    slot.endScale = opts.endScale;
    slot.baseOpacity = opts.opacity ?? 0.92;
    slot.spin = opts.spin ?? (Math.random() - 0.5) * 4.5;
  }

  emitStepDust(x: number, y: number, z: number): void {
    for (let i = 0; i < 3; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.25 + Math.random() * 0.45;
      this.spawn({
        kind: 'smoke',
        x: x + Math.cos(ang) * 0.08,
        y: y + 0.06,
        z: z + Math.sin(ang) * 0.08,
        vx: Math.cos(ang) * spd,
        vy: 0.35 + Math.random() * 0.35,
        vz: Math.sin(ang) * spd,
        gravity: -0.2,
        color: '#f5ebd6',
        startScale: 0.22,
        endScale: 0.62,
        durationMs: 380 + Math.random() * 140,
        opacity: 0.55,
      });
    }
  }

  emitDiceBurst(x: number, y: number, z: number, isDouble: boolean): void {
    const count = isDouble ? 9 : 5;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = (isDouble ? 1.5 : 0.9) + Math.random() * 0.9;
      this.spawn({
        kind: i % 2 === 0 ? 'flare' : 'spark',
        x,
        y: y + 0.1,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.2 + Math.random() * (isDouble ? 1.6 : 0.9),
        vz: Math.sin(ang) * spd,
        gravity: -3.2,
        color: isDouble ? '#fde047' : '#fff7d6',
        startScale: isDouble ? 0.36 : 0.28,
        endScale: 0.08,
        durationMs: 420 + Math.random() * 180,
        opacity: 0.95,
        additive: true,
      });
    }
  }

  emitBuyBurst(x: number, y: number, z: number, color: string): void {
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.1;
      this.spawn({
        kind: i % 3 === 0 ? 'circle' : 'star',
        x,
        y: y + 0.22,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.6 + Math.random() * 1.2,
        vz: Math.sin(ang) * spd,
        gravity: -2.8,
        color: i % 2 === 0 ? '#fde047' : color,
        startScale: 0.34,
        endScale: 0.1,
        durationMs: 560 + Math.random() * 200,
        opacity: 0.95,
        additive: true,
      });
    }
  }

  emitBuildBurst(x: number, y: number, z: number, isHotel: boolean): void {
    const count = isHotel ? 16 : 10;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.7 + Math.random() * (isHotel ? 1.7 : 1.1);
      const kind: SpriteKind = isHotel
        ? i % 3 === 0
          ? 'flare'
          : i % 2 === 0
            ? 'star'
            : 'spark'
        : i % 2 === 0
          ? 'star'
          : 'spark';
      this.spawn({
        kind,
        x,
        y: y + (isHotel ? 0.52 : 0.28),
        z,
        vx: Math.cos(ang) * spd,
        vy: (isHotel ? 2.2 : 1.5) + Math.random() * 1.4,
        vz: Math.sin(ang) * spd,
        gravity: -3.1,
        color: i % 2 === 0 ? '#fbbf24' : isHotel ? '#fef08a' : '#ffffff',
        startScale: isHotel ? 0.42 : 0.3,
        endScale: 0.08,
        durationMs: (isHotel ? 720 : 540) + Math.random() * 220,
        opacity: 0.95,
        additive: true,
      });
    }
  }

  emitPassGoBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const spd = 0.9 + Math.random() * 1.4;
      this.spawn({
        kind: i % 3 === 0 ? 'circle' : 'star',
        x,
        y: y + 0.32,
        z,
        vx: Math.cos(ang) * spd,
        vy: 2.0 + Math.random() * 1.5,
        vz: Math.sin(ang) * spd,
        gravity: -2.9,
        color: i % 2 === 0 ? '#34d399' : '#fde047',
        startScale: 0.36,
        endScale: 0.1,
        durationMs: 700 + Math.random() * 260,
        opacity: 0.95,
        additive: true,
      });
    }
  }

  emitCardBurst(x: number, y: number, z: number, deck: 'chance' | 'chest'): void {
    const c1 = deck === 'chest' ? '#38bdf8' : '#fbbf24';
    const c2 = deck === 'chest' ? '#e0f2fe' : '#fef08a';
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const spd = 0.65 + Math.random() * 0.8;
      this.spawn({
        kind: i % 2 === 0 ? 'magic' : 'star',
        x,
        y: y + 0.36,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.2 + Math.random() * 0.9,
        vz: Math.sin(ang) * spd,
        gravity: -1.4,
        color: i % 2 === 0 ? c1 : c2,
        startScale: 0.38,
        endScale: 0.14,
        durationMs: 580 + Math.random() * 180,
        opacity: 0.9,
        additive: true,
      });
    }
  }

  emitJailPuff(x: number, y: number, z: number): void {
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const spd = 0.45 + Math.random() * 0.55;
      this.spawn({
        kind: 'smoke',
        x: x + Math.cos(ang) * 0.15,
        y: y + 0.2,
        z: z + Math.sin(ang) * 0.15,
        vx: Math.cos(ang) * spd,
        vy: 0.65 + Math.random() * 0.55,
        vz: Math.sin(ang) * spd,
        gravity: -0.35,
        color: i % 3 === 0 ? '#fca5a5' : '#94a3b8',
        startScale: 0.36,
        endScale: 0.92,
        durationMs: 540 + Math.random() * 200,
        opacity: 0.68,
      });
    }
  }

  emitTurnHalo(x: number, y: number, z: number, color: string): void {
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      this.spawn({
        kind: i % 2 === 0 ? 'circle' : 'star',
        x: x + Math.cos(ang) * 0.34,
        y: y + 0.18,
        z: z + Math.sin(ang) * 0.34,
        vx: Math.cos(ang) * 0.25,
        vy: 0.9 + Math.random() * 0.35,
        vz: Math.sin(ang) * 0.25,
        gravity: -0.4,
        color: i % 2 === 0 ? '#fde047' : color,
        startScale: 0.24,
        endScale: 0.08,
        durationMs: 520,
        opacity: 0.85,
        additive: true,
      });
    }
  }

  emitFireworksBurst(x: number, y: number, z: number): void {
    const colors = ['#fde047', '#fb7185', '#38bdf8', '#a78bfa', '#34d399', '#fb923c'];
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 1.0 + Math.random() * 1.9;
      this.spawn({
        kind: i % 4 === 0 ? 'flare' : i % 2 === 0 ? 'star' : 'spark',
        x,
        y: y + 0.65,
        z,
        vx: Math.cos(ang) * spd,
        vy: 2.0 + Math.random() * 1.9,
        vz: Math.sin(ang) * spd,
        gravity: -3.1,
        color: colors[i % colors.length],
        startScale: 0.44,
        endScale: 0.08,
        durationMs: 760 + Math.random() * 260,
        opacity: 0.96,
        additive: true,
      });
    }
  }

  emitStartGiftBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.4;
      this.spawn({
        kind: i % 3 === 0 ? 'twirl' : i % 2 === 0 ? 'magic' : 'star',
        x,
        y: y + 0.4,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.9 + Math.random() * 1.4,
        vz: Math.sin(ang) * spd,
        gravity: -2.4,
        color: i % 2 === 0 ? '#fde047' : '#34d399',
        startScale: 0.42,
        endScale: 0.12,
        durationMs: 720 + Math.random() * 240,
        opacity: 0.95,
        additive: true,
      });
    }
  }

  emitAirplaneContrail(x: number, y: number, z: number): void {
    this.spawn({
      kind: Math.random() > 0.35 ? 'smoke' : 'circle',
      x: x + (Math.random() - 0.5) * 0.14,
      y: y - 0.06,
      z: z + (Math.random() - 0.5) * 0.14,
      vx: (Math.random() - 0.5) * 0.2,
      vy: 0.18,
      vz: (Math.random() - 0.5) * 0.2,
      gravity: -0.15,
      color: '#ffffff',
      startScale: 0.34,
      endScale: 0.72,
      durationMs: 520,
      opacity: 0.68,
    });
  }

  emitDemolishBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.65 + Math.random() * 1.1;
      const isSmoke = i % 2 === 0;
      this.spawn({
        kind: isSmoke ? 'smoke' : 'spark',
        x: x + Math.cos(ang) * 0.16,
        y: y + 0.25,
        z: z + Math.sin(ang) * 0.16,
        vx: Math.cos(ang) * spd,
        vy: isSmoke ? 1.1 + Math.random() * 0.8 : 1.8 + Math.random() * 1.2,
        vz: Math.sin(ang) * spd,
        gravity: isSmoke ? -0.45 : -3.4,
        color: isSmoke ? '#a8a29e' : '#fb923c',
        startScale: isSmoke ? 0.38 : 0.28,
        endScale: isSmoke ? 0.96 : 0.08,
        durationMs: 620 + Math.random() * 200,
        opacity: isSmoke ? 0.72 : 0.95,
        additive: !isSmoke,
      });
    }
  }

  emitBlackoutBurst(x: number, y: number, z: number): void {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 0.8 + Math.random() * 1.2;
      this.spawn({
        kind: i % 2 === 0 ? 'spark' : 'flare',
        x,
        y: y + 0.45,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 1.4,
        vz: Math.sin(ang) * spd,
        gravity: -2.4,
        color: i % 2 === 0 ? '#818cf8' : '#38bdf8',
        startScale: 0.36,
        endScale: 0.08,
        durationMs: 560 + Math.random() * 180,
        opacity: 0.96,
        additive: true,
      });
    }
  }

  emitFlightTrail(x: number, y: number, z: number): void {
    this.spawn({
      kind: Math.random() > 0.4 ? 'spark' : 'circle',
      x: x + (Math.random() - 0.5) * 0.12,
      y: y - 0.08,
      z: z + (Math.random() - 0.5) * 0.12,
      vx: (Math.random() - 0.5) * 0.25,
      vy: 0.2,
      vz: (Math.random() - 0.5) * 0.25,
      gravity: -0.35,
      color: Math.random() > 0.5 ? '#bae6fd' : '#ffffff',
      startScale: 0.28,
      endScale: 0.06,
      durationMs: 420,
      opacity: 0.85,
      additive: true,
    });
  }

  /** Cập nhật vị trí/độ mờ các hạt; trả về true nếu còn hạt đang sống (frameloop="demand") */
  update(now: number): boolean {
    let anyActive = false;
    for (const slot of this.pool) {
      if (!slot.active) continue;
      const elapsed = now - slot.startTime;
      if (elapsed >= slot.durationMs) {
        slot.active = false;
        slot.sprite.visible = false;
        continue;
      }
      anyActive = true;
      const t = elapsed / slot.durationMs;
      const dtSec = elapsed / 1000;
      const ease = 1 - Math.pow(1 - t, 2);

      slot.sprite.position.x += slot.vx * 0.016;
      slot.sprite.position.z += slot.vz * 0.016;
      slot.sprite.position.y += (slot.vy + slot.gravity * dtSec) * 0.016;

      const scale = slot.startScale + (slot.endScale - slot.startScale) * ease;
      slot.sprite.scale.setScalar(Math.max(0.02, scale));
      slot.mat.opacity = slot.baseOpacity * (1 - t * t);
      slot.mat.rotation += slot.spin * 0.016;
    }
    return anyActive;
  }

  clear(): void {
    for (const slot of this.pool) {
      slot.active = false;
      slot.sprite.visible = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
    for (const slot of this.pool) {
      slot.mat.dispose();
    }
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
    this.group.clear();
  }
}
