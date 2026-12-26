import * as impacts_ground_slam from './effects/impacts/ground-slam.js';
import * as impacts_hit_spark from './effects/impacts/hit-spark.js';
import * as impacts_crit_hit from './effects/impacts/crit-hit.js';
import * as spawn_poof from './effects/spawn/poof.js';
import * as spawn_coin_drop from './effects/spawn/coin-drop.js';
import * as spawn_summon_rise from './effects/spawn/summon-rise.js';
import * as pickups_collect_burst from './effects/pickups/collect-burst.js';
import * as pickups_chest_open from './effects/pickups/chest-open.js';
import * as projectiles_magic_missile from './effects/projectiles/magic-missile.js';
import * as holy_holy_pillar from './effects/holy/holy-pillar.js';
import * as holy_sunburst from './effects/holy/sunburst.js';
import * as holy_feather_burst from './effects/holy/feather-burst.js';
import * as fire_flame_pillar from './effects/fire/flame-pillar.js';
import * as water_splash from './effects/water/splash.js';
import * as water_wave_crash from './effects/water/wave-crash.js';
import * as nature_healing_bloom from './effects/nature/healing-bloom.js';
import * as weather_cherry_blossoms from './effects/weather/cherry-blossoms.js';
import * as critters_butterfly from './effects/critters/butterfly.js';
import * as explosions_dirt_explosion from './effects/explosions/dirt-explosion.js';
import * as explosions_small_explosion from './effects/explosions/small-explosion.js';
import * as explosions_firework_burst from './effects/explosions/firework-burst.js';
import * as lightning_lightning_strike from './effects/lightning/lightning-strike.js';
import * as lightning_spark_arc from './effects/lightning/spark-arc.js';
import * as lightning_zap_hit from './effects/lightning/zap-hit.js';
import * as scifi_emp_blast from './effects/scifi/emp-blast.js';
import * as scifi_jetpack from './effects/scifi/jetpack.js';
import * as arcane_magic_circle_cast from './effects/arcane/magic-circle-cast.js';
import * as arcane_mana_burst from './effects/arcane/mana-burst.js';
import * as shadow_dark_explosion from './effects/shadow/dark-explosion.js';
import * as ice_snowflake_burst from './effects/ice/snowflake-burst.js';
import * as ui_confetti from './effects/ui/confetti.js';
import * as ui_coin_collect from './effects/ui/coin-collect.js';
import * as transitions_star_iris from './effects/transitions/star-iris.js';
import type { PixelFxModule } from './types';

export const PIXEL_FX_REGISTRY = {
  'impacts/ground-slam': impacts_ground_slam as unknown as PixelFxModule,
  'impacts/hit-spark': impacts_hit_spark as unknown as PixelFxModule,
  'impacts/crit-hit': impacts_crit_hit as unknown as PixelFxModule,
  'spawn/poof': spawn_poof as unknown as PixelFxModule,
  'spawn/coin-drop': spawn_coin_drop as unknown as PixelFxModule,
  'spawn/summon-rise': spawn_summon_rise as unknown as PixelFxModule,
  'pickups/collect-burst': pickups_collect_burst as unknown as PixelFxModule,
  'pickups/chest-open': pickups_chest_open as unknown as PixelFxModule,
  'projectiles/magic-missile': projectiles_magic_missile as unknown as PixelFxModule,
  'holy/holy-pillar': holy_holy_pillar as unknown as PixelFxModule,
  'holy/sunburst': holy_sunburst as unknown as PixelFxModule,
  'holy/feather-burst': holy_feather_burst as unknown as PixelFxModule,
  'fire/flame-pillar': fire_flame_pillar as unknown as PixelFxModule,
  'water/splash': water_splash as unknown as PixelFxModule,
  'water/wave-crash': water_wave_crash as unknown as PixelFxModule,
  'nature/healing-bloom': nature_healing_bloom as unknown as PixelFxModule,
  'weather/cherry-blossoms': weather_cherry_blossoms as unknown as PixelFxModule,
  'critters/butterfly': critters_butterfly as unknown as PixelFxModule,
  'explosions/dirt-explosion': explosions_dirt_explosion as unknown as PixelFxModule,
  'explosions/small-explosion': explosions_small_explosion as unknown as PixelFxModule,
  'explosions/firework-burst': explosions_firework_burst as unknown as PixelFxModule,
  'lightning/lightning-strike': lightning_lightning_strike as unknown as PixelFxModule,
  'lightning/spark-arc': lightning_spark_arc as unknown as PixelFxModule,
  'lightning/zap-hit': lightning_zap_hit as unknown as PixelFxModule,
  'scifi/emp-blast': scifi_emp_blast as unknown as PixelFxModule,
  'scifi/jetpack': scifi_jetpack as unknown as PixelFxModule,
  'arcane/magic-circle-cast': arcane_magic_circle_cast as unknown as PixelFxModule,
  'arcane/mana-burst': arcane_mana_burst as unknown as PixelFxModule,
  'shadow/dark-explosion': shadow_dark_explosion as unknown as PixelFxModule,
  'ice/snowflake-burst': ice_snowflake_burst as unknown as PixelFxModule,
  'ui/confetti': ui_confetti as unknown as PixelFxModule,
  'ui/coin-collect': ui_coin_collect as unknown as PixelFxModule,
  'transitions/star-iris': transitions_star_iris as unknown as PixelFxModule,
} as const;

export type PixelFxId = keyof typeof PIXEL_FX_REGISTRY;
export const PIXEL_FX_IDS = Object.keys(PIXEL_FX_REGISTRY) as PixelFxId[];
