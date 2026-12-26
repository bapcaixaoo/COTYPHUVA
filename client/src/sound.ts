import { BgmManager, type BgmStatus } from './bgm';

export type SoundKey = 'coin' | 'jump' | 'land' | 'placement-a' | 'removal-a' | 'toggle';

const SOUND_FILES: Record<SoundKey, string> = {
  coin: '/assets/sounds/coin.ogg',
  jump: '/assets/sounds/jump.ogg',
  land: '/assets/sounds/land.ogg',
  'placement-a': '/assets/sounds/placement-a.ogg',
  'removal-a': '/assets/sounds/removal-a.ogg',
  toggle: '/assets/sounds/toggle.ogg',
};

const BASE_WEIGHT: Record<SoundKey, number> = {
  coin: 0.72,
  jump: 0.58,
  land: 0.65,
  'placement-a': 0.72,
  'removal-a': 0.68,
  toggle: 0.45,
};

export interface AudioPrefs {
  sfxEnabled: boolean;
  sfxVolume: number;
  bgmEnabled: boolean;
  bgmVolume: number;
}

export class SoundManager {
  private readonly cache = new Map<SoundKey, HTMLAudioElement>();
  private readonly bgm: BgmManager;
  private unlocked = false;
  private sfxEnabled = true;
  private sfxVolume = 65;
  private bgmEnabled = true;
  private bgmVolume = 28;
  private lastBgmWasOn = true;
  private lastSfxWasOn = true;

  constructor(initial: AudioPrefs, onBgmStatus?: (status: BgmStatus) => void) {
    this.sfxEnabled = initial.sfxEnabled;
    this.sfxVolume = initial.sfxVolume;
    this.bgmEnabled = initial.bgmEnabled;
    this.bgmVolume = initial.bgmVolume;
    this.bgm = new BgmManager({
      enabled: initial.bgmEnabled,
      volume: initial.bgmVolume,
      onStatusChange: onBgmStatus,
    });
  }

  unlock(): void {
    if (!this.unlocked) {
      this.unlocked = true;
      for (const [key, url] of Object.entries(SOUND_FILES) as [SoundKey, string][]) {
        const audio = new Audio(url);
        audio.preload = 'auto';
        this.cache.set(key, audio);
      }
    }
    this.bgm.onFirstUserGesture();
  }

  applyPrefs(prefs: AudioPrefs): void {
    this.sfxEnabled = prefs.sfxEnabled;
    this.sfxVolume = Math.max(0, Math.min(100, Math.round(prefs.sfxVolume)));
    this.bgmEnabled = prefs.bgmEnabled;
    this.bgmVolume = Math.max(0, Math.min(100, Math.round(prefs.bgmVolume)));
    this.bgm.setEnabled(this.bgmEnabled);
    this.bgm.setVolume(this.bgmVolume);
  }

  getBgmStatus(): BgmStatus {
    return this.bgm.getStatus();
  }

  toggleQuickMute(): { sfxEnabled: boolean; bgmEnabled: boolean } {
    if (this.sfxEnabled || this.bgmEnabled) {
      this.lastSfxWasOn = this.sfxEnabled;
      this.lastBgmWasOn = this.bgmEnabled;
      return { sfxEnabled: false, bgmEnabled: false };
    }
    const restoreSfx = this.lastSfxWasOn || !this.lastBgmWasOn;
    const restoreBgm = this.lastBgmWasOn;
    return { sfxEnabled: restoreSfx, bgmEnabled: restoreBgm };
  }

  play(key: SoundKey, gainMultiplier = 1): void {
    if (!this.sfxEnabled || this.sfxVolume <= 0) return;
    if (!this.unlocked) this.unlock();
    const base = this.cache.get(key);
    if (!base) return;
    try {
      const node = base.cloneNode(true) as HTMLAudioElement;
      const v = (this.sfxVolume / 100) * BASE_WEIGHT[key] * gainMultiplier;
      node.volume = Math.max(0, Math.min(1, v));
      void node.play().catch(() => {
        // trình duyệt chặn autoplay trước khi tương tác
      });
    } catch {
      // bỏ qua
    }
  }

  playStep(): void {
    this.play('jump', 0.36);
  }

  playDiceRoll(): void {
    this.play('toggle', 0.9);
    window.setTimeout(() => this.play('land', 0.55), 180);
  }

  playFanfare(): void {
    this.play('coin', 0.85);
    window.setTimeout(() => this.play('placement-a', 0.8), 160);
    window.setTimeout(() => this.play('coin', 1.0), 340);
  }

  dispose(): void {
    this.bgm.dispose();
  }
}
