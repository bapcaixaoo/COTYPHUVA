// Transparent iridescent rainbow bubbles drifting upward around Festival & Beach edges
import { fit, rand, mix, TAU, WHITE } from '../../core/index.js';

export const meta = {
  name: 'Rainbow bubbles',
  desc: 'Translucent iridescent bubbles float upward, wobble gently, and twinkle in pastel hues.',
  tags: ['water', 'bubbles', 'rainbow', 'ambient', 'loop'],
  size: [132, 132],
  origin: [66, 112],
  duration: 4.5,
  loop: true,
  fps: 30,
  bg: 'none',
  options: {
    palette: ['#7dd3fc', '#f9a8d4', '#fde047', '#6ee7b7', '#c4b5fd', '#fdba74'],
    count: 8,
    seed: 17,
  },
};

const D = meta.duration;

function drawBubble(p, x, y, r, col, alpha) {
  const rr = Math.max(1.5, r);
  p.ring(x, y, rr, 0.9, col, alpha);
  p.dot(x - rr * 0.42, y - rr * 0.42, WHITE, alpha);
  p.dot(x + rr * 0.38, y + rr * 0.38, mix(col, WHITE, 0.6), alpha * 0.85);
  p.glow(x, y, rr * 2.2, col, 0.24 * alpha);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 6);
  const count = Math.max(3, Math.min(12, o.count ?? 8));
  const S = o.seed ?? 17;
  for (let i = 0; i < count; i++) {
    const r = (n) => rand(S, i, n);
    const u = ((t / D + r(1)) % 1 + 1) % 1;
    const xBase = (r(2) - 0.5) * 86;
    const x = xBase + Math.sin(u * TAU * (1 + (i % 2)) + r(3) * TAU) * (6 + r(4) * 6);
    const y = -u * 98;
    const rad = 2.6 + r(5) * 4.4 * (0.7 + u * 0.3);
    const alpha = u < 0.14 ? u / 0.14 : u > 0.82 ? (1 - u) / 0.18 : 1;
    const col = C[i % C.length];
    drawBubble(p, x, y, rad, col, alpha * 0.92);
  }
}
