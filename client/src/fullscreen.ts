// Quản lý chế độ Toàn Màn Hình (Desktop + Mobile + fallback iOS Safari)
// - Hỗ trợ Fullscreen API chuẩn & tiền tố webkit
// - Tự động thử khóa xoay ngang trên điện thoại & hiện dải gợi ý xoay ngang gọn (có nút đóng)
// - Fallback mượt sang chế độ toàn khung 100dvh trên iOS Safari (không văng lỗi Console)

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export class FullscreenController {
  private pseudoActive = false;
  private rotateHintDismissed = false;
  private syncTimerId: number | null = null;
  private rafId: number | null = null;
  private disposed = false;

  constructor(private readonly onSyncLayout: () => void) {
    document.addEventListener('fullscreenchange', this.handleEnvChange);
    document.addEventListener('webkitfullscreenchange', this.handleEnvChange);
    window.addEventListener('orientationchange', this.handleEnvChange);
    window.addEventListener('resize', this.handleEnvChange);
    window.visualViewport?.addEventListener('resize', this.handleEnvChange);
  }

  private getNativeElement(): Element | null {
    const doc = document as WebkitDocument;
    return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  }

  private canUseNative(): boolean {
    const doc = document as WebkitDocument;
    const el = document.documentElement as WebkitElement;
    const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
    if (enabled === false) return false;
    return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
  }

  isActive(): boolean {
    return Boolean(this.getNativeElement()) || this.pseudoActive;
  }

  private isSmallPortrait(): boolean {
    return window.innerHeight > window.innerWidth && window.innerWidth <= 900;
  }

  shouldShowRotateHint(): boolean {
    return this.isActive() && this.isSmallPortrait() && !this.rotateHintDismissed;
  }

  dismissRotateHint(): void {
    this.rotateHintDismissed = true;
    this.scheduleSync();
  }

  async toggle(): Promise<void> {
    if (this.isActive()) {
      await this.exit();
    } else {
      await this.enter();
    }
  }

  private async enter(): Promise<void> {
    this.rotateHintDismissed = false;
    const el = document.documentElement as WebkitElement;
    let enteredNative = false;

    if (this.canUseNative()) {
      try {
        if (typeof el.requestFullscreen === 'function') {
          await el.requestFullscreen();
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          await el.webkitRequestFullscreen();
        }
        enteredNative = Boolean(this.getNativeElement());
      } catch {
        enteredNative = false;
      }
    }

    if (!enteredNative) {
      // Fallback toàn khung 100dvh cho iOS Safari hoặc trình duyệt chặn Fullscreen API
      this.pseudoActive = true;
      document.documentElement.classList.add('pseudo-fullscreen');
      document.body.classList.add('pseudo-fullscreen');
      try {
        window.scrollTo(0, 1);
      } catch {
        // bỏ qua
      }
    }

    // Thử khóa xoay ngang an toàn trên thiết bị cảm ứng / màn hình nhỏ
    const isMobileLike =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      Math.min(window.innerWidth, window.innerHeight) <= 900;
    if (isMobileLike) {
      try {
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (mode: string) => Promise<void>;
        };
        if (orientation && typeof orientation.lock === 'function') {
          await orientation.lock('landscape');
        }
      } catch {
        // iOS Safari / desktop không hỗ trợ orientation.lock
      }
    }

    this.scheduleSync();
  }

  private async exit(): Promise<void> {
    const doc = document as WebkitDocument;
    if (this.getNativeElement()) {
      try {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // an toàn
      }
    }
    this.pseudoActive = false;
    document.documentElement.classList.remove('pseudo-fullscreen');
    document.body.classList.remove('pseudo-fullscreen');

    try {
      const orientation = screen.orientation as ScreenOrientation & { unlock?: () => void };
      if (orientation && typeof orientation.unlock === 'function') {
        orientation.unlock();
      }
    } catch {
      // an toàn
    }

    this.scheduleSync();
  }

  private handleEnvChange = (): void => {
    if (!this.getNativeElement() && !this.pseudoActive) {
      document.documentElement.classList.remove('pseudo-fullscreen');
      document.body.classList.remove('pseudo-fullscreen');
    }
    this.scheduleSync();
  };

  private scheduleSync(): void {
    if (this.disposed) return;
    this.onSyncLayout();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      if (!this.disposed) this.onSyncLayout();
    });
    if (this.syncTimerId !== null) window.clearTimeout(this.syncTimerId);
    this.syncTimerId = window.setTimeout(() => {
      this.syncTimerId = null;
      if (!this.disposed) this.onSyncLayout();
    }, 180);
  }

  dispose(): void {
    this.disposed = true;
    document.removeEventListener('fullscreenchange', this.handleEnvChange);
    document.removeEventListener('webkitfullscreenchange', this.handleEnvChange);
    window.removeEventListener('orientationchange', this.handleEnvChange);
    window.removeEventListener('resize', this.handleEnvChange);
    window.visualViewport?.removeEventListener('resize', this.handleEnvChange);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.syncTimerId !== null) {
      window.clearTimeout(this.syncTimerId);
      this.syncTimerId = null;
    }
  }
}
