// Trình phát nhạc nền YouTube IFrame API (videoId: VrXAyA0D_wI)
// Tự động xáo trộn Fisher-Yates 19 bài không lặp liền kề, mỗi lần vào game mở ngẫu nhiên 1 bài

export type BgmStatus = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'unavailable';

export interface BgmTrack {
  index: number;
  title: string;
  start: number;
  end: number;
}

export const BGM_TRACKS: readonly BgmTrack[] = [
  { index: 0, title: 'Hạt Mưa Vương Vấn', start: 28, end: 236 },
  { index: 1, title: 'Lo Người Ướt Áo', start: 237, end: 491 },
  { index: 2, title: 'Mở Lòng Vì Ai?', start: 492, end: 753 },
  { index: 3, title: 'Khi Yêu Nào Đâu Ai Muốn?', start: 754, end: 1014 },
  { index: 4, title: 'Không Ai Nói Chia Tay', start: 1015, end: 1345 },
  { index: 5, title: 'Ngày Hai Ta Sát Vai', start: 1346, end: 1614 },
  { index: 6, title: 'Hôn Lễ Của Em', start: 1615, end: 1818 },
  { index: 7, title: 'Nhường Lại Nỗi Đau', start: 1819, end: 2030 },
  { index: 8, title: 'Có Mình Và Ta', start: 2031, end: 2272 },
  { index: 9, title: 'Thiệp Hồng Sai Tên', start: 2273, end: 2557 },
  { index: 10, title: 'Xao Xuyến', start: 2558, end: 2825 },
  { index: 11, title: 'Trả Cho Anh', start: 2826, end: 3085 },
  { index: 12, title: 'Em Thua Cô Ta', start: 3086, end: 3313 },
  { index: 13, title: 'Đổi Tình Đổi Áo Đổi Anh', start: 3314, end: 3551 },
  { index: 14, title: 'Ngày Em Đẹp Nhất', start: 3552, end: 3855 },
  { index: 15, title: 'Không Sao Em À', start: 3856, end: 4112 },
  { index: 16, title: 'Yêu Em Thật Đấy', start: 4113, end: 4351 },
  { index: 17, title: 'Hạnh Phúc Không Anh', start: 4352, end: 4586 },
  { index: 18, title: 'Chạnh Lòng Thương Cô 2', start: 4587, end: 4895 },
];

const VIDEO_ID = 'VrXAyA0D_wI';
const API_LOAD_TIMEOUT_MS = 7000;
const MONITOR_INTERVAL_MS = 2000;

function shuffleIndices(n: number, avoidFirst?: number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (avoidFirst !== undefined && n > 1 && arr[0] === avoidFirst) {
    const swapIdx = 1 + Math.floor(Math.random() * (n - 1));
    [arr[0], arr[swapIdx]] = [arr[swapIdx], arr[0]];
  }
  return arr;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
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
  private initialSeekDone = false;
  private loadTimer: number | null = null;
  private monitorTimer: number | null = null;
  private duckTimer: number | null = null;
  private duckFactor = 1;
  private queue: number[];
  private queuePos = 0;
  private lastPlayedIdx: number;
  private onStatusChange?: (status: BgmStatus) => void;
  private onTrackChange?: (track: BgmTrack) => void;

  constructor(opts: {
    enabled: boolean;
    volume: number;
    onStatusChange?: (status: BgmStatus) => void;
    onTrackChange?: (track: BgmTrack) => void;
  }) {
    this.enabled = opts.enabled;
    this.volume = Math.max(0, Math.min(100, Math.round(opts.volume)));
    this.onStatusChange = opts.onStatusChange;
    this.onTrackChange = opts.onTrackChange;
    this.queue = shuffleIndices(BGM_TRACKS.length);
    this.lastPlayedIdx = this.queue[0];
    this.onTrackChange?.(this.getCurrentTrack());
  }

  getStatus(): BgmStatus {
    return this.status;
  }

  getCurrentTrack(): BgmTrack {
    return BGM_TRACKS[this.queue[this.queuePos] ?? 0];
  }

  private setStatus(next: BgmStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.onStatusChange?.(next);
  }

  private startMonitor(): void {
    if (this.monitorTimer !== null || !this.enabled) return;
    this.monitorTimer = window.setInterval(() => {
      if (!this.enabled || !this.ready || !this.player) {
        this.stopMonitor();
        return;
      }
      try {
        const st = this.player.getPlayerState();
        if (st !== 1) return; // chỉ kiểm tra khi đang phát
        const t = this.player.getCurrentTime();
        const track = this.getCurrentTrack();
        if (Number.isFinite(t) && t >= track.end - 1) {
          this.nextTrack(true);
        }
      } catch {
        // an toàn
      }
    }, MONITOR_INTERVAL_MS);
  }

  private stopMonitor(): void {
    if (this.monitorTimer !== null) {
      window.clearInterval(this.monitorTimer);
      this.monitorTimer = null;
    }
  }

  nextTrack(autoPlay = true): BgmTrack {
    this.queuePos++;
    if (this.queuePos >= this.queue.length) {
      this.queue = shuffleIndices(BGM_TRACKS.length, this.lastPlayedIdx);
      this.queuePos = 0;
    }
    const track = this.getCurrentTrack();
    this.lastPlayedIdx = track.index;
    this.onTrackChange?.(track);

    if (this.player && this.ready) {
      try {
        this.player.seekTo(track.start, true);
        if (autoPlay && this.enabled) {
          this.setVolume(this.volume);
          this.player.playVideo();
          this.startMonitor();
        }
      } catch {
        // an toàn
      }
    } else if (autoPlay && this.enabled && this.userInteracted) {
      this.ensureLoaded();
    }
    return track;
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
      this.stopMonitor();
      this.tryPause();
    }
  }

  private applyEffectiveVolume(): void {
    if (!this.player || !this.ready) return;
    const eff = Math.max(0, Math.min(100, Math.round(this.volume * this.duckFactor)));
    try {
      this.player.setVolume(eff);
      if (eff === 0) this.player.mute();
      else this.player.unMute();
    } catch {
      // an toàn khi bị chặn
    }
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(100, Math.round(vol)));
    this.applyEffectiveVolume();
  }

  duckVolume(factor = 0.25, durationMs = 3400): void {
    if (this.duckTimer !== null) {
      window.clearTimeout(this.duckTimer);
      this.duckTimer = null;
    }
    this.duckFactor = Math.max(0.05, Math.min(1, factor));
    this.applyEffectiveVolume();
    this.duckTimer = window.setTimeout(() => {
      this.duckTimer = null;
      this.duckFactor = 1;
      this.applyEffectiveVolume();
    }, durationMs);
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
        // bỏ qua lỗi cũ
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
    const initialTrack = this.getCurrentTrack();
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
          start: initialTrack.start,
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
              if (this.enabled) this.nextTrack(true);
            } else if (ev.data === 1) {
              this.setStatus('playing');
              if (this.enabled) this.startMonitor();
            } else if (ev.data === 2) {
              this.stopMonitor();
              if (this.status !== 'unavailable') this.setStatus('paused');
            }
          },
          onError: () => {
            this.clearLoadTimer();
            this.stopMonitor();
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
      if (!this.initialSeekDone) {
        this.initialSeekDone = true;
        this.player.seekTo(this.getCurrentTrack().start, true);
      }
      this.player.playVideo();
      this.startMonitor();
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
    this.stopMonitor();
    if (this.duckTimer !== null) {
      window.clearTimeout(this.duckTimer);
      this.duckTimer = null;
    }
    this.duckFactor = 1;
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
