// Tiện ích DOM, icon & chân dung linh vật 14 Con Vật Tủ Đồ 3D
import { PET_CATALOG, getPetById, type TokenKey } from '../../../shared/types';

export function esc(raw: string | number | null | undefined): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatCountdown(targetMs: number | null, now = Date.now()): string {
  if (!targetMs) return '';
  const sec = Math.max(0, Math.ceil((targetMs - now) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function kIcon(name: string, opts: { dark?: boolean; cls?: string; alt?: string } = {}): string {
  const cls = [opts.cls ?? 'k-ico', opts.dark ? 'k-ico-dark' : ''].filter(Boolean).join(' ');
  return `<img class="${cls}" src="/assets/kenney/icons/${esc(name)}.png" alt="${esc(opts.alt ?? '')}" />`;
}

export function chatSvg(): string {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" style="color:#2b2118;opacity:0.86;flex-shrink:0;" aria-hidden="true"><path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>`;
}

export function boltSvg(on: boolean): string {
  const color = on ? '#047857' : '#2b2118';
  const op = on ? '1' : '0.86';
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" style="color:${color};opacity:${op};flex-shrink:0;" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>`;
}

export const TOKEN_META: Record<TokenKey, { label: string; color: string; bg: string; edge: string; emoji: string }> =
  PET_CATALOG.reduce(
    (acc, p) => {
      acc[p.id] = { label: p.name, color: p.edge, bg: p.bg, edge: p.edge, emoji: p.emoji };
      return acc;
    },
    {} as Record<TokenKey, { label: string; color: string; bg: string; edge: string; emoji: string }>,
  );

/** Chân dung SVG đáng yêu cho 4 quân cờ kinh điển + huy hiệu emoji sắc nét cho 10 con vật Tủ Đồ 3D mới */
export function animalAvatarSvg(token: TokenKey, size = 34): string {
  const s = `width="${size}" height="${size}" viewBox="0 0 48 48"`;
  switch (token) {
    case 'fox':
      return `<svg ${s} aria-hidden="true">
        <polygon points="8,20 14,5 23,16" fill="#f97316" stroke="#2b2118" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="40,20 34,5 25,16" fill="#f97316" stroke="#2b2118" stroke-width="2.4" stroke-linejoin="round"/>
        <polygon points="12,17 15,9 20,16" fill="#fed7aa"/>
        <polygon points="36,17 33,9 28,16" fill="#fed7aa"/>
        <circle cx="24" cy="27" r="15" fill="#fb923c" stroke="#2b2118" stroke-width="2.5"/>
        <path d="M10,29 Q24,42 38,29 Q32,42 24,42 Q16,42 10,29Z" fill="#fff9ee"/>
        <circle cx="18.5" cy="25" r="2.6" fill="#2b2118"/>
        <circle cx="29.5" cy="25" r="2.6" fill="#2b2118"/>
        <circle cx="17.8" cy="24" r="0.9" fill="#fff"/>
        <circle cx="28.8" cy="24" r="0.9" fill="#fff"/>
        <ellipse cx="24" cy="31" rx="3.4" ry="2.4" fill="#2b2118"/>
      </svg>`;
    case 'duck':
      return `<svg ${s} aria-hidden="true">
        <ellipse cx="24" cy="9" rx="4" ry="3" fill="#facc15" stroke="#2b2118" stroke-width="2.2"/>
        <circle cx="24" cy="27" r="16" fill="#fde047" stroke="#2b2118" stroke-width="2.5"/>
        <ellipse cx="14.5" cy="30" rx="3.6" ry="2.2" fill="#fca5a5" opacity="0.7"/>
        <ellipse cx="33.5" cy="30" rx="3.6" ry="2.2" fill="#fca5a5" opacity="0.7"/>
        <circle cx="18" cy="24" r="2.7" fill="#2b2118"/>
        <circle cx="30" cy="24" r="2.7" fill="#2b2118"/>
        <circle cx="17.2" cy="23" r="1" fill="#fff"/>
        <circle cx="29.2" cy="23" r="1" fill="#fff"/>
        <ellipse cx="24" cy="31.5" rx="7" ry="4.2" fill="#fb923c" stroke="#2b2118" stroke-width="2.2"/>
      </svg>`;
    case 'panda':
      return `<svg ${s} aria-hidden="true">
        <circle cx="12" cy="13" r="6.5" fill="#2b2118"/>
        <circle cx="36" cy="13" r="6.5" fill="#2b2118"/>
        <circle cx="24" cy="27" r="15.5" fill="#fffdf8" stroke="#2b2118" stroke-width="2.5"/>
        <ellipse cx="17.5" cy="25.5" rx="4.8" ry="5.5" transform="rotate(-12 17.5 25.5)" fill="#2b2118"/>
        <ellipse cx="30.5" cy="25.5" rx="4.8" ry="5.5" transform="rotate(12 30.5 25.5)" fill="#2b2118"/>
        <circle cx="18" cy="24.5" r="2" fill="#fff"/>
        <circle cx="30" cy="24.5" r="2" fill="#fff"/>
        <ellipse cx="24" cy="31.5" rx="3.2" ry="2.2" fill="#2b2118"/>
        <circle cx="12.5" cy="31" r="2.6" fill="#fda4af" opacity="0.65"/>
        <circle cx="35.5" cy="31" r="2.6" fill="#fda4af" opacity="0.65"/>
      </svg>`;
    case 'penguin':
      return `<svg ${s} aria-hidden="true">
        <circle cx="24" cy="26" r="16" fill="#334155" stroke="#2b2118" stroke-width="2.5"/>
        <path d="M12,28 C12,18 20,16 24,20 C28,16 36,18 36,28 C36,37 31,42 24,42 C17,42 12,37 12,28Z" fill="#fffdf8"/>
        <circle cx="18" cy="24.5" r="2.6" fill="#2b2118"/>
        <circle cx="30" cy="24.5" r="2.6" fill="#2b2118"/>
        <circle cx="17.2" cy="23.5" r="0.95" fill="#fff"/>
        <circle cx="29.2" cy="23.5" r="0.95" fill="#fff"/>
        <polygon points="19.5,29 28.5,29 24,35" fill="#f59e0b" stroke="#2b2118" stroke-width="2" stroke-linejoin="round"/>
        <ellipse cx="14" cy="31" rx="2.6" ry="1.8" fill="#fda4af" opacity="0.65"/>
        <ellipse cx="34" cy="31" rx="2.6" ry="1.8" fill="#fda4af" opacity="0.65"/>
      </svg>`;
    default: {
      const p = getPetById(token);
      return `<span class="pet-emoji-avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.68)}px;" aria-hidden="true">${p.emoji}</span>`;
    }
  }
}
