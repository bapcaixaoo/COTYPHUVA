// Transparent multicolored fireflies / magic motes drifting gently around the board (no dark background)
import { fit, rand, sparkle, TAU, WHITE, mix } from '../../core/index.js';

export const meta = {
  name: 'Firefly motes',
  desc: 'Soft multicolored fireflies and glowing magic motes drift and twinkle gently.',
  tags: ['nature', 'fireflies', 'ambient', 'glow', 'loop'],
  size: [144, 120],
  origin: [72, 60],
  duration: 6.0,
  loop: true,
  fps: 30,
  bg: 'none',
  options: {
    palette: ['#fde047', '#6ee7b7', '#f9a8d4', '#a5b4fc', '#7dd3fc', '#fdba74'],
    count: 7,
    seed: 11,
  },
};

const D = meta.duration;

export function draw(p, t, o) {
  const C = fit(o.palette, 6);
  const count = Math.max(3, Math.min(12, o.count ?? 7));
  const S = o.seed ?? 11;
  for (let i = 0; i < count; i++) {
    const r = (n) => rand(S, i, n);
    const col = C[i % C.length];
    const cx = (r(1) - 0.5) * 92;
    const cy = (r(2) - 0.5) * 70;
    const ax = 12 + r(3) * 18;
    const ay = 10 + r(4) * 16;
    const ph1 = r(5) * TAU;
    const ph2 = r(6) * TAU;
    const n1 = 1 + Math.floor(r(7) * 2);
    const n2 = 1 + Math.floor(r(8) * 2);
    const x = cx + Math.sin((t / D) * TAU * n1 + ph1) * ax;
    const y = cy + Math.cos((t / D) * TAU * n2 + ph2) * ay;
    const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin((t / D) * TAU * (2 + (i % 3)) + ph1));
    if (pulse < 0.2) continue;
    const arm = 1.6 + pulse * (r(9) > 0.45 ? 2.8 : 1.5);
    sparkle(p, x, y, arm, col, mix(col, WHITE, 0.55), 0.48 * pulse);
    p.glow(x, y, 5 + pulse * 5, col, 0.34 * pulse);
  }
}
