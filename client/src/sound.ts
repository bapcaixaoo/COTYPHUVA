import { BgmManager, type BgmStatus, type BgmTrack } from './bgm';

export type RawSfxKey =
  | 'raw_dice_1'
  | 'raw_dice_2'
  | 'raw_move'
  | 'raw_buy_1'
  | 'raw_buy_2'
  | 'raw_build_1'
  | 'raw_build_2'
  | 'raw_payfee_1'
  | 'raw_payfee_2'
  | 'raw_error_1'
  | 'raw_error_2'
  | 'raw_fes_1'
  | 'raw_plane_1'
  | 'raw_prison_1'
  | 'raw_win_1'
  | 'raw_loss_1';

export type SoundKey =
  | RawSfxKey
  | 'ui_click'
  | 'ui_hover'
  | 'ui_switch'
  | 'ui_open'
  | 'ui_close'
  | 'ui_confirm'
  | 'ui_select'
  | 'ui_error'
  | 'ui_notify'
  | 'dice_shake'
  | 'dice_land'
  | 'step_0'
  | 'step_1'
  | 'coin_gain'
  | 'coin_big'
  | 'money_loss'
  | 'build_house'
  | 'build_hammer'
  | 'build_hotel'
  | 'card_flip'
  | 'jail_slam'
  | 'jail_latch'
  | 'deal_lock'
  | 'doubles_zap'
  | 'teleport_whoosh'
  | 'airport_takeoff'
  | 'festival_firework'
  | 'start_gift'
  | 'near_win'
  | 'demolish_crash'
  | 'blackout_zap'
  | 'blackout_restore'
  | 'gift_chime'
  | 'forced_gift'
  | 'sell_cash'
  | 'forced_sell';

export type VoiceKey = 'vo_ready' | 'vo_go' | 'vo_level_up' | 'vo_you_win' | 'vo_you_lose' | 'vo_game_over' | 'vo_congrats' | 'vo_hurry';

type AnyAudioKey = SoundKey | VoiceKey;

const AUDIO_BASE = '/assets/kenney/audio/';

const RAW_SFX_FILES: Record<RawSfxKey, string> = {
  raw_dice_1: '/assets/audio/sfx_raw/dice_1.wav',
  raw_dice_2: '/assets/audio/sfx_raw/dice_2.wav',
  raw_move: '/assets/audio/sfx_raw/move.wav',
  raw_buy_1: '/assets/audio/sfx_raw/buy_1.wav',
  raw_buy_2: '/assets/audio/sfx_raw/buy_2.wav',
  raw_build_1: '/assets/audio/sfx_raw/build_1.wav',
  raw_build_2: '/assets/audio/sfx_raw/build_2.wav',
  raw_payfee_1: '/assets/audio/sfx_raw/payfee_1.wav',
  raw_payfee_2: '/assets/audio/sfx_raw/payfee_2.wav',
  raw_error_1: '/assets/audio/sfx_raw/error_1.wav',
  raw_error_2: '/assets/audio/sfx_raw/error_2.wav',
  raw_fes_1: '/assets/audio/sfx_raw/fes_1.wav',
  raw_plane_1: '/assets/audio/sfx_raw/plane_1.wav',
  raw_prison_1: '/assets/audio/sfx_raw/prison_1.wav',
  raw_win_1: '/assets/audio/sfx_raw/win_1.wav',
  raw_loss_1: '/assets/audio/sfx_raw/loss_1.wav',
};

function resolveAudioUrl(key: AnyAudioKey): string {
  if (key in RAW_SFX_FILES) {
    return RAW_SFX_FILES[key as RawSfxKey];
  }
  return `${AUDIO_BASE}${key}.ogg`;
}

const SOUND_WEIGHT: Record<SoundKey, number> = {
  raw_dice_1: 0.72,
  raw_dice_2: 0.72,
  raw_move: 0.56,
  raw_buy_1: 0.76,
  raw_buy_2: 0.76,
  raw_build_1: 0.78,
  raw_build_2: 0.82,
  raw_payfee_1: 0.72,
  raw_payfee_2: 0.72,
  raw_error_1: 0.64,
  raw_error_2: 0.64,
  raw_fes_1: 0.8,
  raw_plane_1: 0.76,
  raw_prison_1: 0.82,
  raw_win_1: 0.84,
  raw_loss_1: 0.82,
  ui_click: 0.42,
  ui_hover: 0.18,
  ui_switch: 0.42,
  ui_open: 0.46,
  ui_close: 0.42,
  ui_confirm: 0.56,
  ui_select: 0.52,
  ui_error: 0.52,
  ui_notify: 0.5,
  dice_shake: 0.62,
  dice_land: 0.72,
  step_0: 0.46,
  step_1: 0.46,
  coin_gain: 0.68,
  coin_big: 0.78,
  money_loss: 0.6,
  build_house: 0.68,
  build_hammer: 0.62,
  build_hotel: 0.74,
  card_flip: 0.66,
  jail_slam: 0.78,
  jail_latch: 0.56,
  deal_lock: 0.62,
  doubles_zap: 0.5,
  teleport_whoosh: 0.52,
  airport_takeoff: 0.62,
  festival_firework: 0.68,
  start_gift: 0.72,
  near_win: 0.66,
  demolish_crash: 0.82,
  blackout_zap: 0.78,
  blackout_restore: 0.7,
  gift_chime: 0.76,
  forced_gift: 0.78,
  sell_cash: 0.78,
  forced_sell: 0.82,
};

const THROTTLE_MS: Partial<Record<SoundKey, number>> = {
  raw_move: 55,
  raw_error_1: 90,
  raw_error_2: 90,
  raw_payfee_1: 75,
  raw_payfee_2: 75,
  ui_hover: 120,
  ui_click: 50,
  ui_switch: 50,
  step_0: 55,
  step_1: 55,
  coin_gain: 80,
};

const LOW_PRIORITY = new Set<SoundKey>(['ui_hover', 'step_0', 'step_1', 'raw_move']);
const MAX_VOICES = 8;
const VOICE_COOLDOWN_MS = 2000;

export interface AudioPrefs {
  sfxEnabled: boolean;
  sfxVolume: number;
  voiceEnabled: boolean;
  bgmEnabled: boolean;
  bgmVolume: number;
}

export class SoundManager {
  private readonly bgm: BgmManager;
  private ctx: AudioContext | null = null;
  private sfxLimiter: DynamicsCompressorNode | null = null;
  private readonly buffers = new Map<AnyAudioKey, AudioBuffer>();
  private readonly loading = new Map<AnyAudioKey, Promise<AudioBuffer | null>>();
  private readonly failedDecode = new Set<AnyAudioKey>();
  private readonly lastPlayedAt = new Map<AnyAudioKey, number>();
  private readonly variantFlip = new Map<string, number>();

  private activeVoices = 0;
  private lastVoiceAt = 0;
  private unlocked = false;
  private preloaded = false;
  private disposed = false;

  private sfxEnabled = true;
  private sfxVolume = 68;
  private voiceEnabled = true;
  private bgmEnabled = true;
  private bgmVolume = 24;
  private lastBgmWasOn = true;
  private lastSfxWasOn = true;

  constructor(
    initial: AudioPrefs,
    onBgmStatus?: (status: BgmStatus) => void,
    onBgmTrack?: (track: BgmTrack) => void,
  ) {
    this.sfxEnabled = initial.sfxEnabled;
    this.sfxVolume = initial.sfxVolume;
    this.voiceEnabled = initial.voiceEnabled;
    this.bgmEnabled = initial.bgmEnabled;
    this.bgmVolume = initial.bgmVolume;
    this.bgm = new BgmManager({
      enabled: initial.bgmEnabled,
      volume: initial.bgmVolume,
      onStatusChange: onBgmStatus,
      onTrackChange: onBgmTrack,
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        try {
          const lim = this.ctx.createDynamicsCompressor();
          lim.threshold.value = -10;
          lim.knee.value = 12;
          lim.ratio.value = 6;
          lim.attack.value = 0.003;
          lim.release.value = 0.15;
          lim.connect(this.ctx.destination);
          this.sfxLimiter = lim;
        } catch {
          this.sfxLimiter = null;
        }
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // chờ tương tác tiếp theo
      });
    }
    return this.ctx;
  }

  unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && !this.preloaded) {
      this.preloaded = true;
      // Nạp trước nhóm âm thanh hay dùng nhất, phần còn lại nạp lười khi cần
      const eager: AnyAudioKey[] = [
        'raw_dice_1',
        'raw_dice_2',
        'raw_move',
        'raw_buy_1',
        'raw_build_1',
        'raw_payfee_1',
        'raw_error_1',
        'ui_click',
        'ui_select',
        'ui_confirm',
        'dice_land',
        'coin_gain',
        'card_flip',
        'vo_ready',
        'vo_go',
      ];
      for (const k of eager) void this.loadBuffer(k);
    }
    this.bgm.onFirstUserGesture();
  }

  applyPrefs(prefs: AudioPrefs): void {
    this.sfxEnabled = prefs.sfxEnabled;
    this.sfxVolume = Math.max(0, Math.min(100, Math.round(prefs.sfxVolume)));
    this.voiceEnabled = prefs.voiceEnabled;
    this.bgmEnabled = prefs.bgmEnabled;
    this.bgmVolume = Math.max(0, Math.min(100, Math.round(prefs.bgmVolume)));
    this.bgm.setEnabled(this.bgmEnabled);
    this.bgm.setVolume(this.bgmVolume);
  }

  getBgmStatus(): BgmStatus {
    return this.bgm.getStatus();
  }

  getCurrentBgmTrack(): BgmTrack {
    return this.bgm.getCurrentTrack();
  }

  nextBgmTrack(): BgmTrack {
    this.unlock();
    return this.bgm.nextTrack(this.bgmEnabled);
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

  private pickPair<T>(tag: string, a: T, b: T): T {
    const n = (this.variantFlip.get(tag) ?? 0) + 1;
    this.variantFlip.set(tag, n);
    return n % 2 === 1 ? a : b;
  }

  private async loadBuffer(key: AnyAudioKey): Promise<AudioBuffer | null> {
    if (this.disposed || this.failedDecode.has(key)) return null;
    const hit = this.buffers.get(key);
    if (hit) return hit;
    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const url = resolveAudioUrl(key);
    const p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.buffers.set(key, decoded);
        return decoded;
      } catch {
        this.failedDecode.add(key);
        return null;
      } finally {
        this.loading.delete(key);
      }
    })();

    this.loading.set(key, p);
    return p;
  }

  private playBuffer(buf: AudioBuffer, volume: number, playbackRate = 1): boolean {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return false;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = playbackRate;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, volume));
      src.connect(gain);
      gain.connect(this.sfxLimiter ?? ctx.destination);
      this.activeVoices++;
      src.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      src.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Fallback WebAudio tổng hợp êm tai (Safari hoặc trình duyệt không giải mã được .ogg) */
  private playSynthFallback(key: AnyAudioKey, volume: number, rate = 1): void {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const v = Math.max(0.01, Math.min(0.45, volume * 0.45));

    const tone = (
      freqStart: number,
      freqEnd: number,
      dur: number,
      type: OscillatorType = 'sine',
      delay = 0,
      volMul = 1,
    ) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart * rate, now + delay);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd * rate), now + delay + dur);
      }
      g.gain.setValueAtTime(0.0001, now + delay);
      g.gain.linearRampToValueAtTime(v * volMul, now + delay + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
      osc.connect(g);
      g.connect(this.sfxLimiter ?? ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    try {
      if (key === 'raw_dice_1' || key === 'raw_dice_2' || key === 'dice_shake') tone(290, 210, 0.055, 'triangle', 0, 0.6);
      else if (key === 'raw_move' || key === 'step_0' || key === 'step_1') tone(320, 440, 0.065, 'sine', 0, 0.5);
      else if (key === 'raw_buy_1' || key === 'raw_buy_2') {
        tone(660, 660, 0.07, 'sine', 0, 0.55);
        tone(990, 990, 0.12, 'sine', 0.06, 0.6);
      } else if (key === 'raw_build_1' || key === 'raw_build_2') tone(210, 120, 0.12, 'square', 0, 0.4);
      else if (key === 'raw_payfee_1' || key === 'raw_payfee_2') tone(280, 175, 0.16, 'triangle', 0, 0.65);
      else if (key === 'raw_error_1' || key === 'raw_error_2') tone(220, 145, 0.14, 'sawtooth', 0, 0.42);
      else if (key === 'raw_fes_1') {
        tone(523, 784, 0.12, 'triangle', 0, 0.6);
        tone(784, 1046, 0.18, 'triangle', 0.1, 0.6);
      } else if (key === 'raw_plane_1') tone(320, 820, 0.22, 'sine', 0, 0.55);
      else if (key === 'raw_prison_1') tone(150, 72, 0.26, 'sawtooth', 0, 0.5);
      else if (key === 'raw_win_1') {
        tone(523, 523, 0.12, 'triangle', 0, 0.6);
        tone(659, 659, 0.12, 'triangle', 0.09, 0.6);
        tone(784, 1046, 0.22, 'triangle', 0.18, 0.68);
      } else if (key === 'raw_loss_1') {
        tone(340, 260, 0.16, 'triangle', 0, 0.55);
        tone(240, 150, 0.24, 'triangle', 0.14, 0.58);
      } else if (key === 'ui_hover') tone(680, 740, 0.04, 'sine', 0, 0.35);
      else if (key === 'ui_click' || key === 'ui_switch') tone(520, 420, 0.06, 'triangle', 0, 0.6);
      else if (key === 'ui_open' || key === 'ui_select') tone(420, 620, 0.1, 'sine', 0, 0.6);
      else if (key === 'ui_close') tone(520, 340, 0.09, 'sine', 0, 0.55);
      else if (key === 'ui_confirm' || key === 'ui_notify') {
        tone(523, 523, 0.09, 'sine', 0, 0.55);
        tone(659, 659, 0.14, 'sine', 0.07, 0.55);
      } else if (key === 'ui_error' || key === 'money_loss') tone(260, 175, 0.16, 'triangle', 0, 0.65);
      else if (key === 'dice_land') tone(220, 110, 0.1, 'triangle', 0, 0.75);
      else if (key === 'coin_gain') {
        tone(880, 880, 0.07, 'sine', 0, 0.6);
        tone(1175, 1175, 0.12, 'sine', 0.06, 0.65);
      } else if (key === 'coin_big' || key === 'build_hotel' || key === 'vo_you_win' || key === 'vo_level_up') {
        tone(523, 523, 0.12, 'triangle', 0, 0.6);
        tone(659, 659, 0.12, 'triangle', 0.08, 0.6);
        tone(784, 784, 0.2, 'triangle', 0.16, 0.65);
      } else if (key === 'build_house' || key === 'build_hammer' || key === 'deal_lock') {
        tone(190, 110, 0.11, 'square', 0, 0.35);
      } else if (key === 'jail_slam' || key === 'jail_latch') {
        tone(160, 75, 0.24, 'sawtooth', 0, 0.45);
      } else if (key === 'card_flip') tone(440, 660, 0.09, 'triangle', 0, 0.45);
      else if (key === 'doubles_zap') tone(660, 990, 0.12, 'sine', 0, 0.5);
      else if (key === 'teleport_whoosh') tone(320, 820, 0.18, 'sine', 0, 0.5);
      else if (key === 'demolish_crash') tone(140, 52, 0.34, 'sawtooth', 0, 0.75);
      else if (key === 'blackout_zap') {
        tone(520, 110, 0.18, 'square', 0, 0.55);
        tone(180, 75, 0.24, 'sawtooth', 0.08, 0.45);
      } else if (key === 'blackout_restore') {
        tone(340, 760, 0.2, 'sine', 0, 0.6);
      } else if (key === 'gift_chime') {
        tone(587, 587, 0.09, 'sine', 0, 0.55);
        tone(880, 880, 0.16, 'sine', 0.08, 0.6);
      } else if (key === 'forced_gift') {
        tone(320, 190, 0.22, 'sawtooth', 0, 0.5);
      } else if (key === 'sell_cash') {
        tone(960, 960, 0.07, 'sine', 0, 0.55);
        tone(1320, 1320, 0.13, 'sine', 0.06, 0.6);
      } else if (key === 'forced_sell') {
        tone(210, 95, 0.28, 'triangle', 0, 0.7);
      }
    } catch {
      // bỏ qua
    }
  }

  play(key: SoundKey, gainMultiplier = 1, playbackRate = 1): void {
    if (!this.sfxEnabled || this.sfxVolume <= 0 || this.disposed) return;
    if (!this.unlocked) this.unlock();

    const now = performance.now();
    const minGap = THROTTLE_MS[key] ?? 50;
    if (minGap > 0) {
      const prev = this.lastPlayedAt.get(key) ?? 0;
      if (now - prev < minGap) return;
    }
    if (this.activeVoices >= MAX_VOICES && LOW_PRIORITY.has(key)) return;

    this.lastPlayedAt.set(key, now);
    const vol = (this.sfxVolume / 100) * SOUND_WEIGHT[key] * gainMultiplier;

    const buf = this.buffers.get(key);
    if (buf) {
      if (!this.playBuffer(buf, vol, playbackRate)) {
        this.playSynthFallback(key, vol, playbackRate);
      }
      return;
    }
    if (this.failedDecode.has(key)) {
      this.playSynthFallback(key, vol, playbackRate);
      return;
    }
    void this.loadBuffer(key).then((decoded) => {
      if (!this.sfxEnabled || this.disposed) return;
      if (decoded) this.playBuffer(decoded, vol, playbackRate);
      else this.playSynthFallback(key, vol, playbackRate);
    });
  }

  playVoice(key: VoiceKey, force = false): void {
    if (!this.sfxEnabled || !this.voiceEnabled || this.sfxVolume <= 0 || this.disposed) return;
    if (!this.unlocked) this.unlock();

    const now = performance.now();
    if (!force && now - this.lastVoiceAt < VOICE_COOLDOWN_MS) return;
    this.lastVoiceAt = now;

    const vol = (this.sfxVolume / 100) * 0.62;
    const buf = this.buffers.get(key);
    if (buf) {
      this.playBuffer(buf, vol, 1);
      return;
    }
    if (this.failedDecode.has(key)) return;
    void this.loadBuffer(key).then((decoded) => {
      if (decoded && this.sfxEnabled && this.voiceEnabled && !this.disposed) {
        this.playBuffer(decoded, vol, 1);
      }
    });
  }

  // ---- High-level expressive SFX helpers ----

  playUiClick(): void {
    this.play('ui_click', 0.9);
  }

  playUiHover(): void {
    this.play('ui_hover', 0.8);
  }

  playPanel(open: boolean): void {
    this.play(open ? 'ui_open' : 'ui_close', 0.85);
  }

  playTurnSwitch(): void {
    this.play('ui_select', 0.9);
  }

  playDiceShake(): void {
    const key = this.pickPair<SoundKey>('dice', 'raw_dice_1', 'raw_dice_2');
    this.play(key, 0.94, 0.98 + Math.random() * 0.05);
  }

  playDiceLand(isDouble: boolean): void {
    this.play('dice_land', 0.76, isDouble ? 1.05 : 0.98);
    if (isDouble) {
      window.setTimeout(() => this.play('doubles_zap', 0.85, 1.06), 85);
    }
  }

  playStep(stepIndex = 0): void {
    const rate = 0.94 + Math.min(stepIndex, 11) * 0.025;
    this.play('raw_move', 0.84, rate);
  }

  playPassGo(): void {
    this.play('start_gift', 0.72);
    window.setTimeout(() => this.play('coin_big', 0.9, 1.05), 90);
  }

  playMoney(delta: number): void {
    if (delta >= 200) this.play('coin_big', 0.95);
    else if (delta > 0) this.play('coin_gain', 0.92);
    else if (delta < 0) {
      const key = this.pickPair<SoundKey>('payfee', 'raw_payfee_1', 'raw_payfee_2');
      this.play(key, delta <= -300 ? 0.98 : 0.88);
    }
  }

  playBuy(): void {
    const key = this.pickPair<SoundKey>('buy', 'raw_buy_1', 'raw_buy_2');
    this.play(key, 0.95);
    window.setTimeout(() => this.play('coin_gain', 0.52, 1.06), 90);
  }

  playBuild(houses: number): void {
    if (houses === 5) {
      this.play('raw_build_2', 0.96);
      window.setTimeout(() => this.play('build_hotel', 0.76, 1.04), 95);
      this.playVoice('vo_level_up');
    } else {
      const key = this.pickPair<SoundKey>('build', 'raw_build_1', 'raw_build_2');
      this.play(key, 0.94, 0.97 + houses * 0.03);
    }
  }

  playCardFlip(): void {
    this.play('card_flip', 0.95);
  }

  playJail(): void {
    this.play('raw_prison_1', 0.96);
    window.setTimeout(() => this.play('jail_latch', 0.55), 180);
  }

  playBankrupt(): void {
    this.play('raw_loss_1', 0.96);
  }

  playError(): void {
    const key = this.pickPair<SoundKey>('error', 'raw_error_1', 'raw_error_2');
    this.play(key, 0.88);
  }

  playFreed(): void {
    this.play('teleport_whoosh', 0.75);
    window.setTimeout(() => this.play('ui_confirm', 0.72), 90);
  }

  playDeal(): void {
    this.play('deal_lock', 0.9);
  }

  playStartGift(): void {
    this.play('start_gift', 0.95);
    window.setTimeout(() => this.play('coin_big', 0.85, 1.06), 110);
    this.playVoice('vo_congrats');
  }

  playFestival(): void {
    this.play('raw_fes_1', 0.96);
    window.setTimeout(() => this.play('doubles_zap', 0.52, 1.12), 140);
  }

  playAirport(): void {
    this.play('raw_plane_1', 0.95);
    window.setTimeout(() => this.play('teleport_whoosh', 0.48, 1.08), 160);
  }

  playRentFree(): void {
    this.play('start_gift', 0.8, 1.12);
    window.setTimeout(() => this.play('ui_confirm', 0.85), 90);
  }

  playNearWin(): void {
    this.play('near_win', 0.95);
    window.setTimeout(() => this.play('doubles_zap', 0.65, 0.92), 160);
    this.playVoice('vo_hurry');
  }

  playMatchStart(): void {
    this.play('ui_confirm', 0.88);
    this.playVoice('vo_ready', true);
    window.setTimeout(() => this.playVoice('vo_go', true), 560);
  }

  playGameOver(didIWin: boolean): void {
    this.bgm.duckVolume(0.25, 3600);
    if (didIWin) {
      this.play('raw_win_1', 1.0);
      window.setTimeout(() => this.playVoice('vo_you_win', true), 260);
      window.setTimeout(() => this.playVoice('vo_congrats', true), 1450);
    } else {
      this.play('raw_loss_1', 0.98);
      window.setTimeout(() => this.playVoice('vo_you_lose', true), 260);
    }
  }

  playDemolish(): void {
    this.play('demolish_crash', 0.95);
    window.setTimeout(() => this.play('build_hammer', 0.75, 0.82), 140);
  }

  playBlackout(): void {
    this.play('blackout_zap', 0.95);
    window.setTimeout(() => this.play('doubles_zap', 0.6, 0.78), 120);
  }

  playBlackoutRestore(): void {
    this.play('blackout_restore', 0.9);
  }

  playGift(forced: boolean): void {
    if (forced) {
      this.play('forced_gift', 0.95);
      window.setTimeout(() => this.play('money_loss', 0.65, 0.92), 120);
    } else {
      this.play('gift_chime', 0.95);
      window.setTimeout(() => this.play('coin_gain', 0.65, 1.08), 90);
    }
  }

  playSellCash(): void {
    this.play('sell_cash', 0.95);
  }

  playForcedSell(): void {
    this.play('forced_sell', 0.95);
    window.setTimeout(() => this.play('demolish_crash', 0.65, 0.9), 110);
  }

  dispose(): void {
    this.disposed = true;
    this.bgm.dispose();
    this.sfxLimiter = null;
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // ignore
      });
      this.ctx = null;
    }
    this.buffers.clear();
  }
}
