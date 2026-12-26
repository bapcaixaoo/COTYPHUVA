// Tiện ích DOM & huy hiệu linh vật 14 Con Vật Tủ Đồ 3D (không dùng icon/emoji kiểu AI)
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

export const TOKEN_META: Record<TokenKey, { label: string; shortTag: string; color: string; bg: string; edge: string }> =
  PET_CATALOG.reduce(
    (acc, p) => {
      acc[p.id] = { label: p.name, shortTag: p.shortTag, color: p.edge, bg: p.bg, edge: p.edge };
      return acc;
    },
    {} as Record<TokenKey, { label: string; shortTag: string; color: string; bg: string; edge: string }>,
  );

/** Huy hiệu chữ đậm đồng bộ cho 14 linh vật Tủ Đồ 3D */
export function animalAvatarSvg(token: TokenKey, size = 34): string {
  const p = getPetById(token);
  const fs = Math.max(9, Math.round(size * (p.shortTag.length >= 4 ? 0.27 : 0.32)));
  return `<span class="pet-tag-avatar" style="width:${size}px;height:${size}px;background:${p.bg};color:${p.edge};border-color:${p.edge};font-size:${fs}px;" aria-hidden="true">${esc(p.shortTag)}</span>`;
}
