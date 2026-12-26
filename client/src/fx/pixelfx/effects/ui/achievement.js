// PixelFX procedural golden trophy-star celebratory burst for Victory Celebration
import { Particles, Lights, P, Rng, fit, sparkle, clamp, seg, ease, TAU, WHITE, hex, mix } from "../../core/index.js";

export const meta = {
  name: "Achievement",
  desc: "A golden trophy-star emblem pops in with radiant sparkles and celebratory ribbons.",
  tags: ["ui", "victory", "achievement", "celebration", "reward", "one-shot"],
  size: [160, 120],
  origin: [80, 60],
  duration: 2.6,
  loop: false,
  fps: 30,
  bg: "dark",
  options: {
    palette: ["#451a03", "#92400e", "#d97706", "#f59e0b", "#facc15", "#fef08a", "#ffffff"],
    accent: ["#065f46", "#10b981", "#38bdf8", "#f472b6", "#c084fc"],
    seed: 21,
  },
};

export function create(o) {
  const C = fit(o.palette, 7);
  const A = fit(o.accent, 5);
  const R = new Rng(o.seed);
  const ps = new Particles({ rng: R, sparks: [WHITE, C[5], C[4], C[3]] });
  const lights = new Lights();
  let t = 0;
  let burstDone = false;

  const fireBurst = () => {
    lights.add(0, 0, 56, WHITE, 0.7, 0.16);
    lights.add(0, 0, 74, C[4], 0.5, 0.6);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * TAU + R.range(-0.1, 0.1);
      const sp = R.range(52, 132);
      ps.spawn(P.SPARK, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.35, 0.72));
    }
    for (let i = 0; i < 10; i++) {
      const a = R.range(0, TAU);
      const sp = R.range(28, 76);
      ps.spawn(P.GLINT, 0, 0, Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.45, 0.9), R.pick(A));
    }
  };

  return {
    update(dt) {
      t += dt;
      if (!burstDone && t >= 0.08) {
        burstDone = true;
        fireBurst();
      }
      ps.update(dt);
      lights.update(dt);
    },

    drawBack(p) {
      ps.draw(p, "back");
    },

    draw(p) {
      const pop = ease.outBack(clamp(t / 0.34));
      const fade = 1 - seg(t, meta.duration - 0.5, meta.duration);
      const pulse = 1 + Math.sin(t * 7.5) * 0.06;
      const r = 18 * pop * pulse;

      // Rotating radiant rays
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + t * 1.05;
        const len = (i % 2 === 0 ? 40 : 28) * pop;
        p.line(Math.cos(a) * (r * 0.55), Math.sin(a) * (r * 0.55), Math.cos(a) * len, Math.sin(a) * len, i % 2 === 0 ? C[5] : C[4], 0.55 * fade);
      }

      // Outer golden halo ring
      p.ring(0, 0, r + 5, C[4], 0.78 * fade);
      p.ring(0, 0, r + 2, WHITE, 0.48 * fade);

      // Stylized golden star/crest center
      p.shade(-r - 2, -r - 2, r + 2, r + 2, (x, y, out) => {
        const dist = Math.hypot(x, y);
        const ang = Math.atan2(y, x);
        const starR = r * (0.64 + 0.34 * Math.cos(ang * 5 + Math.PI / 2));
        if (dist > starR) return;
        out.a = fade;
        if (dist > starR - 1.4) return hex("#451a03");
        if (y < -2 && dist < starR * 0.55) return WHITE;
        return dist < starR * 0.42 ? mix(C[5], WHITE, 0.4) : dist < starR * 0.72 ? C[4] : C[3];
      });

      // Twinkling corner glints
      if (t > 0.14) {
        const spA = (0.4 + 0.6 * Math.abs(Math.sin(t * 9))) * fade;
        sparkle(p, -22, -16, 6 * pop, WHITE, C[5], spA);
        sparkle(p, 24, -14, 7 * pop, WHITE, C[4], spA);
        sparkle(p, 0, -28, 8 * pop, WHITE, C[5], spA);
      }

      ps.draw(p, "front");
      lights.draw(p);
    },
  };
}
