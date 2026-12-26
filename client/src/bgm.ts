// Quản lý nhạc nền chill từ YouTube IFrame Player API (nhẹ, không phình repo)
export type BgmStatus = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'unavailable';

const VIDEO_ID = 'VrXAyA0D_wI';
const API_LOAD_TIMEOUT_MS = 7000;

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    config: {
      height: string;
      width: string;
      videoId: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: () => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: { ENDED: number; PLAYING: number; PAUSED: number };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export class BgmManager {
  private player: YTPlayerInstance | null = null;
  private hostEl: HTMLDivElement | null = null;
  private playerEl: HTMLDivElement | null = null;
  private status: BgmStatus = 'idle';
  private enabled = true;
  private volume = 28;
  private userInteracted = false;
  private apiStarted = false;
  private ready = false;
  private loadTimer: number | null = null;
  private onStatusChange?: (status: BgmStatus) => void;

  constructor(opts: {
    enabled: boolean;
    volume: number;
    onStatusChange?: (status: BgmStatus) => void;
  }) {
    this.enabled = opts.enabled;
    this.volume = Math.max(0, Math.min(100, Math.round(opts.volume)));
    this.onStatusChange = opts.onStatusChange;
  }

  getStatus(): BgmStatus {
    return this.status;
  }

  private setStatus(next: BgmStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.onStatusChange?.(next);
  }

  onFirstUserGesture(): void {
    if (this.userInteracted) return;
    this.userInteracted = true;
    if (this.enabled) {
      this.ensureLoaded();
      if (this.ready) this.tryPlay();
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) {
      if (this.userInteracted) {
        this.ensureLoaded();
        if (this.ready) this.tryPlay();
      } else if (this.ready) {
        this.setStatus('ready');
      }
    } else {
      this.tryPause();
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, Math.round(vol)));
    if (!this.player || !this.ready) return;
    try {
      this.player.setVolume(this.volume);
      if (this.volume === 0) this.player.mute();
      else this.player.unMute();
    } catch {
      // an toàn khi bị chặn
    }
  }

  private ensureLoaded(): void {
    if (this.apiStarted || this.status === 'unavailable') return;
    this.apiStarted = true;
    this.setStatus('loading');

    try {
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText =
        'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;bottom:0;left:0;overflow:hidden;z-index:-1;';
      const inner = document.createElement('div');
      host.appendChild(inner);
      document.body.appendChild(host);
      this.hostEl = host;
      this.playerEl = inner;
    } catch {
      this.setStatus('unavailable');
      return;
    }

    if (window.YT && typeof window.YT.Player === 'function') {
      this.createPlayer();
      return;
    }

    const prevCb = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      try {
        prevCb?.();
      } catch {
        // bỏ qua lỗi từ callback cũ
      }
      if (this.status !== 'unavailable') this.createPlayer();
    };

    this.loadTimer = window.setTimeout(() => {
      if (!this.ready && this.status === 'loading') {
        this.setStatus('unavailable');
      }
    }, API_LOAD_TIMEOUT_MS);

    try {
      const existing = document.querySelector<HTMLScriptElement>('script[src*="youtube.com/iframe_api"]');
      if (!existing) {
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        s.async = true;
        s.onerror = () => {
          this.clearLoadTimer();
          this.setStatus('unavailable');
        };
        document.head.appendChild(s);
      }
    } catch {
      this.clearLoadTimer();
      this.setStatus('unavailable');
    }
  }

  private clearLoadTimer(): void {
    if (this.loadTimer !== null) {
      window.clearTimeout(this.loadTimer);
      this.loadTimer = null;
    }
  }

  private createPlayer(): void {
    if (!this.playerEl || !window.YT?.Player || this.player) return;
    try {
      this.player = new window.YT.Player(this.playerEl, {
        height: '1',
        width: '1',
        videoId: VIDEO_ID,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          loop: 1,
          playlist: VIDEO_ID,
        },
        events: {
          onReady: () => {
            this.clearLoadTimer();
            this.ready = true;
            this.setVolume(this.volume);
            this.setStatus('ready');
            if (this.enabled && this.userInteracted) {
              this.tryPlay();
            }
          },
          onStateChange: (ev) => {
            // 0 = ENDED, 1 = PLAYING, 2 = PAUSED
            if (ev.data === 0) {
              if (this.enabled) {
                try {
                  this.player?.seekTo(0, true);
                  this.player?.playVideo();
                } catch {
                  // bỏ qua
                }
              }
            } else if (ev.data === 1) {
              this.setStatus('playing');
            } else if (ev.data === 2) {
              if (this.status !== 'unavailable') this.setStatus('paused');
            }
          },
          onError: () => {
            this.clearLoadTimer();
            this.setStatus('unavailable');
          },
        },
      });
    } catch {
      this.clearLoadTimer();
      this.setStatus('unavailable');
    }
  }

  private tryPlay(): void {
    if (!this.player || !this.ready) return;
    try {
      this.setVolume(this.volume);
      this.player.playVideo();
    } catch {
      // bị trình duyệt chặn autoplay
    }
  }

  private tryPause(): void {
    if (!this.player || !this.ready) return;
    try {
      this.player.pauseVideo();
      this.setStatus('paused');
    } catch {
      // bỏ qua
    }
  }

  dispose(): void {
    this.clearLoadTimer();
    try {
      this.player?.destroy();
    } catch {
      // bỏ qua
    }
    this.player = null;
    this.hostEl?.remove();
    this.hostEl = null;
    this.playerEl = null;
  }
}
