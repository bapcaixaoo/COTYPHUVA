import type { GameEvent } from '../../shared/types';
import { store } from './state';

export type SoundKey = 'coin' | 'jump' | 'land' | 'placement-a' | 'removal-a' | 'toggle';

const SOUND_FILES: Record<SoundKey, string> = {
  coin: '/assets/sounds/coin.ogg',
  jump: '/assets/sounds/jump.ogg',
  land: '/assets/sounds/land.ogg',
  'placement-a': '/assets/sounds/placement-a.ogg',
  'removal-a': '/assets/sounds/removal-a.ogg',
  toggle: '/assets/sounds/toggle.ogg',
};

export class SoundManager {
  private readonly cache = new Map<SoundKey, HTMLAudioElement>();
  private unlocked = false;

  unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;
    for (const [key, url] of Object.entries(SOUND_FILES) as [SoundKey, string][]) {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.volume = key === 'toggle' ? 0.35 : 0.48;
      this.cache.set(key, audio);
    }
  }

  play(key: SoundKey): void {
    if (store.state.muted) return;
    this.unlock();
    const base = this.cache.get(key);
    if (!base) return;
    try {
      const node = base.cloneNode(true) as HTMLAudioElement;
      node.volume = base.volume;
      void node.play().catch(() => {
        // trình duyệt chặn autoplay trước khi tương tác
      });
    } catch {
      // bỏ qua
    }
  }

  playEventSounds(events: GameEvent[]): void {
    if (store.state.muted || events.length === 0) return;
    const played = new Set<SoundKey>();
    for (const ev of events) {
      let key: SoundKey | null = null;
      switch (ev.type) {
        case 'dice':
          key = 'jump';
          break;
        case 'move':
          key = ev.mode === 'jump' ? 'land' : 'jump';
          break;
        case 'money':
        case 'buy':
          key = 'coin';
          break;
        case 'build':
          key = 'placement-a';
          break;
        case 'sell':
        case 'mortgage':
        case 'bankrupt':
          key = 'removal-a';
          break;
        case 'jail':
          key = 'land';
          break;
        default:
          key = null;
      }
      if (key && !played.has(key)) {
        played.add(key);
        this.play(key);
      }
    }
  }
}
