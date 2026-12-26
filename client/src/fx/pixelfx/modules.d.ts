declare module '*/pixelfx/core/index.js' {
  export function createFrame(
    w: number,
    h: number,
    ox?: number,
    oy?: number,
  ): import('./types').PixelFxFrame;
  export function clearFrame(
    f: import('./types').PixelFxFrame,
  ): import('./types').PixelFxFrame;
  export function createFx(
    mod: import('./types').PixelFxModule,
    opts?: Record<string, unknown>,
  ): import('./types').PixelFxInstance;
  export function composite(
    f: import('./types').PixelFxFrame,
    out: Uint8ClampedArray,
    bg?: number | Uint32Array | null,
    lightK?: number,
  ): Uint8ClampedArray;
}

declare module '*/effects/impacts/ground-slam.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/impacts/hit-spark.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/impacts/crit-hit.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/spawn/poof.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/spawn/coin-drop.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/spawn/summon-rise.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/pickups/collect-burst.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/pickups/chest-open.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/pickups/power-star.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/pickups/loot-beam.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/projectiles/magic-missile.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/holy/holy-pillar.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/holy/sunburst.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/holy/feather-burst.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/holy/halo.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/fire/flame-pillar.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/water/splash.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/water/bubbles.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/water/ripples.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/water/rainbow-bubbles.js' { export const meta: import('./types').PixelFxMeta; export const draw: import('./types').PixelFxModule['draw']; }
declare module '*/effects/nature/healing-bloom.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/nature/firefly-motes.js' { export const meta: import('./types').PixelFxMeta; export const draw: import('./types').PixelFxModule['draw']; }
declare module '*/effects/critters/butterfly.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/critters/jellyfish.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/critters/wisp.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/explosions/dirt-explosion.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/explosions/small-explosion.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/explosions/firework-burst.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/explosions/firework-rocket.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/lightning/lightning-strike.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/lightning/zap-hit.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/scifi/emp-blast.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/scifi/jetpack.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/arcane/magic-circle-cast.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/arcane/mana-burst.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/arcane/star-fall.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/shadow/dark-explosion.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/ui/confetti.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/ui/coin-collect.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/ui/achievement.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
declare module '*/effects/transitions/star-iris.js' { export const meta: import('./types').PixelFxMeta; export const create: import('./types').PixelFxModule['create']; }
