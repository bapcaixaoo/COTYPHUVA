import { formatMoney } from '../../shared/board';
import { store } from './state';

export class FxManager {
  private shakeTimer: number | null = null;
  private confettiCanvas: HTMLCanvasElement | null = null;
  private confettiRaf: number | null = null;

  constructor(private readonly fxLayer: HTMLElement) {}

  spawnFloatingMoney(
    delta: number,
    playerId: string,
    boardScreenPos?: { x: number; y: number } | null,
  ): void {
    if (delta === 0) return;
    const isPos = delta > 0;
    const label = `${isPos ? '+' : ''}${formatMoney(delta)}`;
    const cls = `fx-money ${isPos ? 'pos' : 'neg'}`;

    // 1) Ngay cạnh thẻ người chơi
    const cardEl = document.querySelector<HTMLElement>(`[data-player-card="${CSS.escape(playerId)}"]`);
    if (cardEl) {
      const r = cardEl.getBoundingClientRect();
      this.createMoneyBubble(label, cls, r.left + r.width * 0.65, r.top + 8);
    }

    // 2) Ngay trên ô đất 3D nếu có toạ độ
    if (boardScreenPos && boardScreenPos.x > 40 && boardScreenPos.x < window.innerWidth - 40) {
      this.createMoneyBubble(label, cls + ' on-board', boardScreenPos.x, boardScreenPos.y - 18);
    }
  }

  private createMoneyBubble(text: string, cls: string, x: number, y: number): void {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    this.fxLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1300);
  }

  triggerScreenShake(intensity: 'light' | 'heavy' = 'light'): void {
    if (store.state.ultraLight) return;
    const root = document.getElementById('app');
    if (!root) return;
    const cls = intensity === 'heavy' ? 'fx-shake-heavy' : 'fx-shake';
    root.classList.remove('fx-shake', 'fx-shake-heavy');
    void root.offsetWidth;
    root.classList.add(cls);
    if (this.shakeTimer !== null) window.clearTimeout(this.shakeTimer);
    this.shakeTimer = window.setTimeout(() => {
      root.classList.remove('fx-shake', 'fx-shake-heavy');
      this.shakeTimer = null;
    }, 380);
  }

  launchConfetti(): void {
    if (store.state.ultraLight) return;
    this.stopConfetti();

    const canvas = document.createElement('canvas');
    canvas.className = 'fx-confetti';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    this.fxLayer.appendChild(canvas);
    this.confettiCanvas = canvas;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      this.stopConfetti();
      return;
    }

    const colors = ['#f59e0b', '#10b981', '#ef4444', '#3b82f6', '#ec4899', '#fbbf24'];
    const particles = Array.from({ length: 70 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.4,
      vx: (Math.random() - 0.5) * 3.8,
      vy: 2.6 + Math.random() * 3.8,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.16,
      color: colors[Math.floor(Math.random() * colors.length)],
    }));

    const start = performance.now();
    const duration = 3800;

    const step = (now: number) => {
      const elapsed = now - start;
      if (elapsed >= duration || !this.confettiCanvas) {
        this.stopConfetti();
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const fade = elapsed > duration - 700 ? (duration - elapsed) / 700 : 1;
      ctx.globalAlpha = Math.max(0, fade);

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.045;
        p.rot += p.vrot;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.6);
        ctx.restore();
      }
      this.confettiRaf = requestAnimationFrame(step);
    };
    this.confettiRaf = requestAnimationFrame(step);
  }

  stopConfetti(): void {
    if (this.confettiRaf !== null) {
      cancelAnimationFrame(this.confettiRaf);
      this.confettiRaf = null;
    }
    if (this.confettiCanvas) {
      this.confettiCanvas.remove();
      this.confettiCanvas = null;
    }
  }

  dispose(): void {
    this.stopConfetti();
    if (this.shakeTimer !== null) window.clearTimeout(this.shakeTimer);
  }
}

export function animateMoneyCounter(
  el: HTMLElement,
  from: number,
  to: number,
  durationMs = 420,
): void {
  if (store.state.ultraLight || from === to) {
    el.textContent = formatMoney(to);
    return;
  }
  const start = performance.now();
  const diff = to - from;
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    const ease = 1 - Math.pow(1 - t, 3);
    el.textContent = formatMoney(Math.round(from + diff * ease));
    if (t < 1) requestAnimationFrame(tick);
    else el.textContent = formatMoney(to);
  };
  requestAnimationFrame(tick);
}
