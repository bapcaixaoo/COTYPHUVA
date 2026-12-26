import { BgmManager, type BgmStatus, type BgmTrack } from './bgm';

export type SoundKey =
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

const SOUND_WEIGHT: Record<SoundKey, number> = {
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
  ui_hover: 120,
  ui_click: 45,
  ui_switch: 50,
  step_0: 55,
  step_1: 55,
  coin_gain: 80,
};

const LOW_PRIORITY = new Set<SoundKey>(['ui_hover', 'step_0', 'step_1']);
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
  private readonly buffers = new Map<AnyAudioKey, AudioBuffer>();
  private readonly loading = new Map<AnyAudioKey, Promise<AudioBuffer | null>>();
  private readonly failedDecode = new Set<AnyAudioKey>();
  private readonly lastPlayedAt = new Map<AnyAudioKey, number>();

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
        'ui_click',
        'ui_select',
        'ui_confirm',
        'dice_shake',
        'dice_land',
        'step_0',
        'step_1',
        'coin_gain',
        'money_loss',
        'card_flip',
        'build_house',
        'deal_lock',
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

  private async loadBuffer(key: AnyAudioKey): Promise<AudioBuffer | null> {
    if (this.disposed || this.failedDecode.has(key)) return null;
    const hit = this.buffers.get(key);
    if (hit) return hit;
    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const p = (async () => {
      try {
        const res = await fetch(`${AUDIO_BASE}${key}.ogg`);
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
      gain.connect(ctx.destination);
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
      g.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + dur + 0.02);
    };

    try {
      if (key === 'ui_hover') tone(680, 740, 0.04, 'sine', 0, 0.35);
      else if (key === 'ui_click' || key === 'ui_switch') tone(520, 420, 0.06, 'triangle', 0, 0.6);
      else if (key === 'ui_open' || key === 'ui_select') tone(420, 620, 0.1, 'sine', 0, 0.6);
      else if (key === 'ui_close') tone(520, 340, 0.09, 'sine', 0, 0.55);
      else if (key === 'ui_confirm' || key === 'ui_notify') {
        tone(523, 523, 0.09, 'sine', 0, 0.55);
        tone(659, 659, 0.14, 'sine', 0.07, 0.55);
      } else if (key === 'ui_error' || key === 'money_loss') tone(260, 175, 0.16, 'triangle', 0, 0.65);
      else if (key === 'dice_shake') tone(290, 210, 0.055, 'triangle', 0, 0.6);
      else if (key === 'dice_land') tone(220, 110, 0.1, 'triangle', 0, 0.75);
      else if (key === 'step_0' || key === 'step_1') tone(320, 440, 0.065, 'sine', 0, 0.5);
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
    this.play('dice_shake', 0.95, 0.96);
    window.setTimeout(() => this.play('dice_shake', 0.85, 1.08), 115);
  }

  playDiceLand(isDouble: boolean): void {
    this.play('dice_land', 1.0, isDouble ? 1.05 : 0.98);
    if (isDouble) {
      window.setTimeout(() => this.play('doubles_zap', 0.85, 1.06), 85);
    }
  }

  playStep(stepIndex = 0): void {
    const key: SoundKey = stepIndex % 2 === 0 ? 'step_0' : 'step_1';
    const rate = 0.94 + Math.min(stepIndex, 11) * 0.025;
    this.play(key, 0.85, rate);
  }

  playMoney(delta: number): void {
    if (delta >= 200) this.play('coin_big', 0.95);
    else if (delta > 0) this.play('coin_gain', 0.92);
    else if (delta < 0) this.play('money_loss', 0.9);
  }

  playBuy(): void {
    this.play('deal_lock', 0.95);
    window.setTimeout(() => this.play('coin_gain', 0.72, 1.05), 80);
  }

  playBuild(houses: number): void {
    if (houses === 5) {
      this.play('build_hotel', 0.95);
      window.setTimeout(() => this.play('coin_big', 0.82, 1.04), 120);
      this.playVoice('vo_level_up');
    } else {
      this.play('build_house', 0.95);
      window.setTimeout(() => this.play('build_hammer', 0.78, 1.0 + houses * 0.04), 95);
    }
  }

  playCardFlip(): void {
    this.play('card_flip', 0.95);
  }

  playJail(): void {
    this.play('jail_slam', 0.95);
    window.setTimeout(() => this.play('jail_latch', 0.85), 130);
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
    this.play('festival_firework', 0.95);
    window.setTimeout(() => this.play('doubles_zap', 0.72, 1.12), 120);
  }

  playAirport(): void {
    this.play('airport_takeoff', 0.95);
    window.setTimeout(() => this.play('teleport_whoosh', 0.7, 1.08), 140);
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
    this.bgm.duckVolume(0.25, 3400);
    this.play('festival_firework', 0.92);
    this.play('coin_big', 1.0);
    if (didIWin) {
      window.setTimeout(() => this.play('build_hotel', 0.88, 1.08), 180);
      window.setTimeout(() => this.playVoice('vo_you_win', true), 220);
      window.setTimeout(() => this.playVoice('vo_congrats', true), 1350);
    } else {
      window.setTimeout(() => this.play('money_loss', 0.65, 0.92), 180);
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
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // ignore
      });
      this.ctx = null;
    }
    this.buffers.clear();
  }
}
