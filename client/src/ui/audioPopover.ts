import type { BgmStatus } from '../bgm';
import type { SoundManager } from '../sound';
import { store } from '../state';
import { kIcon } from './dom';

function bgmStatusText(status: BgmStatus, enabled: boolean): string {
  if (!enabled) return 'Đang tắt';
  switch (status) {
    case 'playing':
      return 'Đang phát · Lặp vô tận';
    case 'loading':
      return 'Đang tải YouTube...';
    case 'ready':
      return 'Chờ tương tác để phát';
    case 'unavailable':
      return 'Không tải được YouTube (đã bỏ qua an toàn)';
    case 'paused':
      return 'Tạm dừng';
    default:
      return 'Tự phát sau cú click đầu tiên';
  }
}

export function renderAudioPopoverHtml(): string {
  const s = store.state;
  const statusLine = bgmStatusText(s.bgmStatus, s.bgmEnabled);
  return `
    <div class="popover audio-popover" data-popover-box="audio">
      <div class="popover-head">
        <strong>Âm thanh</strong>
        <button class="btn-icon-sm" data-pop-close title="Đóng">${kIcon('cross', { dark: true, cls: 'k-ico-sm' })}</button>
      </div>

      <div class="audio-row">
        <div class="row-between">
          <div class="row" style="gap:7px;">
            ${kIcon(s.bgmEnabled ? 'musicOn' : 'musicOff', { dark: true, cls: 'k-ico' })}
            <span style="font-weight:700;">Nhạc nền (Chill)</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-audio-toggle="bgm" ${s.bgmEnabled ? 'checked' : ''} />
            <span class="switch-slider"></span>
          </label>
        </div>
        <div class="row" style="gap:8px;margin-top:6px;">
          <input class="vol-slider grow" type="range" min="0" max="100" value="${s.bgmVolume}" data-audio-vol="bgm" ${s.bgmEnabled ? '' : 'disabled'} />
          <span class="vol-val">${s.bgmVolume}%</span>
        </div>
        <div class="muted" style="font-size:10.5px;margin-top:2px;">${statusLine}</div>
      </div>

      <div class="popover-divider"></div>

      <div class="audio-row">
        <div class="row-between">
          <div class="row" style="gap:7px;">
            ${kIcon(s.sfxEnabled ? 'audioOn' : 'audioOff', { dark: true, cls: 'k-ico' })}
            <span style="font-weight:700;">Hiệu ứng (SFX)</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-audio-toggle="sfx" ${s.sfxEnabled ? 'checked' : ''} />
            <span class="switch-slider"></span>
          </label>
        </div>
        <div class="row" style="gap:8px;margin-top:6px;">
          <input class="vol-slider grow" type="range" min="0" max="100" value="${s.sfxVolume}" data-audio-vol="sfx" ${s.sfxEnabled ? '' : 'disabled'} />
          <span class="vol-val">${s.sfxVolume}%</span>
        </div>
        <div class="row-between" style="margin-top:8px;padding-top:7px;border-top:1px dashed var(--line-soft);">
          <span style="font-weight:700;font-size:12.5px;color:var(--ink-soft);">Giọng đọc (Voiceover)</span>
          <label class="switch">
            <input type="checkbox" data-audio-toggle="voice" ${s.voiceEnabled ? 'checked' : ''} ${s.sfxEnabled ? '' : 'disabled'} />
            <span class="switch-slider"></span>
          </label>
        </div>
      </div>
    </div>
  `;
}

export function bindAudioPopoverEvents(root: HTMLElement, sound: SoundManager): void {
  root.querySelector('[data-pop-close]')?.addEventListener('click', (e) => {
    e.stopPropagation();
    store.closePopover();
  });

  const syncSound = () => {
    const s = store.state;
    sound.applyPrefs({
      sfxEnabled: s.sfxEnabled,
      sfxVolume: s.sfxVolume,
      voiceEnabled: s.voiceEnabled,
      bgmEnabled: s.bgmEnabled,
      bgmVolume: s.bgmVolume,
    });
  };

  root.querySelector<HTMLInputElement>('[data-audio-toggle="bgm"]')?.addEventListener('change', (e) => {
    sound.unlock();
    store.setAudio({ bgmEnabled: (e.target as HTMLInputElement).checked });
    syncSound();
  });

  root.querySelector<HTMLInputElement>('[data-audio-toggle="sfx"]')?.addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    store.setAudio({ sfxEnabled: on });
    syncSound();
    if (on) sound.play('ui_switch');
  });

  root.querySelector<HTMLInputElement>('[data-audio-toggle="voice"]')?.addEventListener('change', (e) => {
    const on = (e.target as HTMLInputElement).checked;
    store.setAudio({ voiceEnabled: on });
    syncSound();
    if (on) sound.play('ui_confirm', 0.6);
  });

  root.querySelectorAll<HTMLInputElement>('[data-audio-vol]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const kind = slider.dataset.audioVol;
      const val = Number(slider.value);
      const valLabel = slider.parentElement?.querySelector('.vol-val');
      if (valLabel) valLabel.textContent = `${val}%`;
      if (kind === 'bgm') {
        store.state.bgmVolume = val;
        try {
          localStorage.setItem('ctp_bgm_vol', String(val));
        } catch {
          // ignore
        }
      } else {
        store.state.sfxVolume = val;
        try {
          localStorage.setItem('ctp_sfx_vol', String(val));
        } catch {
          // ignore
        }
      }
      syncSound();
    });
    slider.addEventListener('change', () => {
      if (slider.dataset.audioVol === 'sfx') sound.play('ui_switch');
    });
  });
}
