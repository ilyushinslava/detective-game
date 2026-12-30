// src/utils/audio.ts
import { safeLocalStorage } from './storage';
import { musicManager } from './musicManager';

type SoundType =
  | 'splash'
  | 'slide'
  | 'kill'
  | 'disguise'
  | 'radar'
  | 'arrest'
  | 'error'
  | 'deny'
  | 'click'
  | 'confirm'
  | 'tapMenu'
  | 'impact'
  | 'win'
  | 'lose'
  | 'patrol'
  | 'steal';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const getPath = (fileName: string) => `${basePath}/sounds/${fileName}`;

const SOUND_LIBRARY: Record<SoundType, string[]> = {
  splash: [getPath('splash.mp3')],
  slide: [getPath('slide-1.mp3'), getPath('slide-2.mp3')],
  kill: [getPath('kill-1.mp3'), getPath('kill-2.mp3'), getPath('shot-distant.mp3')],
  disguise: [getPath('disguise-1.mp3'), getPath('disguise-2.mp3'), getPath('disguise-3.mp3')],
  radar: [getPath('radar-1.mp3'), getPath('radar-2.mp3')],
  arrest: [getPath('arrest.mp3')],
  error: [getPath('error.mp3')],
  impact: [getPath('impact.mp3')],
  win: [getPath('win.mp3')],
  lose: [getPath('lose.mp3')],
  patrol: [getPath('patrol-siren.mp3')],
  steal: [getPath('coin-steal.mp3'), getPath('coin-steal2.mp3')],
  deny: [getPath('deny.mp3')],
  click: [getPath('click.mp3')],
  confirm: [getPath('confirm.mp3')],
  tapMenu: [getPath('tapInMenu.mp3')],
};

const JINGLE_SOUNDS: readonly SoundType[] = ['win', 'lose', 'splash'];
const DEBOUNCE_MS = 85;
const ACTION_COOLDOWN_MS = 110;
const JINGLE_COOLDOWN_MS = 120;
const MAX_TOTAL_CONCURRENT_SFX = 6;
const VOICE_STEAL_FADE_SEC = 0.018;
const MASTER_SFX_HEADROOM = 0.92;
const UI_SOUNDS: readonly SoundType[] = ['click', 'confirm', 'tapMenu', 'error', 'deny'];
const FAST_UI_SOUNDS: readonly SoundType[] = ['click', 'confirm', 'tapMenu'];

type VoiceKey = SoundType | 'tensionTick' | 'warmup';

interface ActiveVoice {
  key: VoiceKey;
  jingle: boolean;
  stopImmediate: () => void;
  stopSoft: () => void;
}

class SoundController {
  private isSfxEnabled: boolean = true;
  private lastPlayTime = new Map<SoundType | 'tensionTick', number>();
  private lastActionSoundTime = -Infinity;
  private echoSuppressionUntil = new Map<SoundType, number>();
  private active = new Map<() => void, boolean>(); // остановка -> джингл
  private activeSoftStops = new Map<() => void, () => void>();
  private activeVoices: ActiveVoice[] = [];
  private pending = new Map<SoundType, Promise<AudioBuffer | null>>();

  // Web Audio API
  private ctx: AudioContext | null = null;
  private masterBusCtx: AudioContext | null = null;
  private masterBusInput: GainNode | null = null;
  private resumePending = false;
  private warmedUp = false;
  private unlockHandler: (() => void) | null = null;
  private bufferCache: Map<string, AudioBuffer> = new Map();
  private isDecodingMap: Map<string, Promise<AudioBuffer | null>> = new Map();
  private morseOsc: OscillatorNode | null = null;
  private morseGain: GainNode | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
        try {
          (navigator as any).audioSession.type = 'ambient';
        } catch {}
      }

      const savedSfx = safeLocalStorage.getItem('crime_city_sfx');
      if (savedSfx !== null) this.isSfxEnabled = savedSfx === 'true';

      this.addUnlockListeners();
      document.addEventListener('visibilitychange', this.recoverContext);
      window.addEventListener('pageshow', this.recoverContext);
      window.addEventListener('pagehide', this.handlePageHide);
    }
  }

  private handlePageHide = (): void => {
    this.stopMorseTone();
    this.stopJingles();
    if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
      void this.ctx.suspend().catch(() => {});
    }
  };

  private recoverContext = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.stopMorseTone();
      this.stopJingles();
      if (this.ctx && this.ctx.state === 'running' && typeof this.ctx.suspend === 'function') {
        void this.ctx.suspend().catch(() => {});
      }
      return;
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'running') {
      this.removeUnlockListeners();
      return;
    }
    this.addUnlockListeners();
    this.resumeContext();
  };

  private addUnlockListeners(): void {
    if (this.unlockHandler) return;
    this.unlockHandler = () => this.unlockAudioContext();
    for (const event of ['touchstart', 'pointerdown', 'keydown']) {
      window.addEventListener(event, this.unlockHandler, { passive: true, capture: true });
    }
  }

  private removeUnlockListeners(): void {
    if (!this.unlockHandler || typeof window === 'undefined') return;
    const handler = this.unlockHandler;
    this.unlockHandler = null;
    for (const event of ['touchstart', 'pointerdown', 'keydown']) {
      window.removeEventListener(event, handler, { capture: true });
    }
  }

  private initAudioContext(): void {
    if (this.ctx || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx: AudioContext = new AudioCtx({ latencyHint: 'interactive' });
        this.ctx = ctx;
        ctx.onstatechange = this.recoverContext;
      }
    } catch (e) {
      console.warn('[Audio] Web Audio API не поддерживается:', e);
    }
  }

  private resumeContext(): void {
    if (!this.ctx || this.ctx.state === 'running' || this.resumePending) {
      if (this.ctx?.state === 'running') {
        this.removeUnlockListeners();
      }
      return;
    }
    this.resumePending = true;
    void this.ctx.resume().catch(() => {}).finally(() => {
      this.resumePending = false;
      if (this.ctx?.state === 'running') {
        this.removeUnlockListeners();
      }
    });
  }

  public unlockAudioContext(): void {
    musicManager.notifyUserGesture();
    this.initAudioContext();
    if (!this.ctx || this.resumePending) return;
    if (this.ctx.state === 'running') {
      this.removeUnlockListeners();
      if (this.warmedUp) return;
    }
    this.resumeContext();
    try {
      const source = this.ctx.createBufferSource();
      source.buffer = this.ctx.createBuffer(1, 1, 22050);
      this.startSource(this.ctx, source, false);
    } catch {}
    if (!this.warmedUp) {
      this.warmedUp = true;
      this.scheduleUiWarmup();
    }
  }

  private async fetchAndDecode(path: string): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(path)) {
      return this.bufferCache.get(path)!;
    }
    if (this.isDecodingMap.has(path)) {
      return this.isDecodingMap.get(path)!;
    }

    const decodePromise = (async () => {
      try {
        const response = await fetch(path);
        if (!response.ok) return null;
        const arrayBuffer = await response.arrayBuffer();
        if (!this.ctx) return null;
        const decoded = await this.ctx.decodeAudioData(arrayBuffer);
        this.bufferCache.set(path, decoded);
        return decoded;
      } catch (err) {
        console.warn(`[Audio] Ошибка декодирования ${path}:`, err);
        return null;
      } finally {
        this.isDecodingMap.delete(path);
      }
    })();

    this.isDecodingMap.set(path, decodePromise);
    return decodePromise;
  }

  private scheduleUiWarmup(): void {
    if (!this.isSfxEnabled || typeof window === 'undefined') return;
    const warmup = () => {
      if (!this.ctx || !this.isSfxEnabled) return;
      const uiTypes: SoundType[] = ['click', 'confirm', 'tapMenu'];
      for (const type of uiTypes) {
        for (const path of SOUND_LIBRARY[type]) {
          this.fetchAndDecode(path).catch(() => {});
        }
      }
    };
    const rIC = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
    if (typeof rIC === 'function') {
      rIC(warmup, { timeout: 2000 });
    } else {
      setTimeout(warmup, 300);
    }
  }

  private getMasterOutput(ctx: AudioContext): AudioNode {
    if (
      this.masterBusCtx === ctx &&
      this.masterBusInput
    ) {
      return this.masterBusInput;
    }

    if (
      typeof ctx.createGain === 'function' &&
      typeof ctx.createDynamicsCompressor === 'function' &&
      ctx.destination
    ) {
      try {
        const masterGain = ctx.createGain();
        const compressor = ctx.createDynamicsCompressor();
        const t = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;

        masterGain.gain?.setValueAtTime?.(MASTER_SFX_HEADROOM, t);
        if (!masterGain.gain?.setValueAtTime && masterGain.gain) {
          masterGain.gain.value = MASTER_SFX_HEADROOM;
        }

        // Мягкий лимитер-компрессор: предотвращает цифровой клиппинг при наложении нескольких SFX
        compressor.threshold?.setValueAtTime?.(-6, t);
        compressor.knee?.setValueAtTime?.(12, t);
        compressor.ratio?.setValueAtTime?.(8, t);
        compressor.attack?.setValueAtTime?.(0.003, t);
        compressor.release?.setValueAtTime?.(0.12, t);

        masterGain.connect(compressor);
        compressor.connect(ctx.destination);

        this.masterBusCtx = ctx;
        this.masterBusInput = masterGain;
        return masterGain;
      } catch {
        // Фолбэк напрямую на destination в урезанных средах
      }
    }

    return ctx.destination;
  }

  private getCooldownMs(type: SoundType | 'tensionTick'): number {
    if (type === 'tensionTick' || FAST_UI_SOUNDS.includes(type)) {
      return DEBOUNCE_MS;
    }
    if (JINGLE_SOUNDS.includes(type)) {
      return JINGLE_COOLDOWN_MS;
    }
    return ACTION_COOLDOWN_MS;
  }

  private getMaxConcurrentForType(key: VoiceKey): number {
    if (key === 'warmup') return 1;
    if (key === 'tensionTick') return 2;
    if (FAST_UI_SOUNDS.includes(key)) return 2;
    return 1;
  }

  private enforceConcurrencyLimit(key: VoiceKey): void {
    const maxForType = this.getMaxConcurrentForType(key);
    const sameTypeVoices = this.activeVoices.filter((voice) => voice.key === key);
    if (sameTypeVoices.length >= maxForType) {
      const toEvictCount = sameTypeVoices.length - maxForType + 1;
      for (let i = 0; i < toEvictCount; i++) {
        sameTypeVoices[i]?.stopSoft();
      }
    }

    while (this.activeVoices.length >= MAX_TOTAL_CONCURRENT_SFX) {
      const victim =
        this.activeVoices.find((voice) => !voice.jingle) ?? this.activeVoices[0];
      if (!victim) break;
      victim.stopSoft();
    }
  }

  private startSource(
    ctx: AudioContext,
    source: AudioScheduledSourceNode,
    jingle: boolean,
    gain?: GainNode,
    voiceKey: VoiceKey = 'warmup',
  ): void {
    const stingerToken = jingle ? musicManager.beginStinger() : null;
    let released = false;
    let softStopTimer: ReturnType<typeof setTimeout> | null = null;

    const removeFromVoices = () => {
      const idx = this.activeVoices.indexOf(voiceEntry);
      if (idx !== -1) this.activeVoices.splice(idx, 1);
    };

    const release = () => {
      if (released) return;
      released = true;
      if (softStopTimer !== null) {
        clearTimeout(softStopTimer);
        softStopTimer = null;
      }
      this.active.delete(stopImmediate);
      this.activeSoftStops.delete(stopImmediate);
      removeFromVoices();
      source.onended = null;
      source.disconnect();
      gain?.disconnect();
      if (stingerToken) musicManager.endStinger(stingerToken);
    };

    const stopImmediate = () => {
      try { source.stop(); } catch {} finally { release(); }
    };

    const stopSoft = () => {
      if (released) return;
      removeFromVoices();
      const hasGainRamp =
        Boolean(gain?.gain) &&
        typeof gain?.gain.linearRampToValueAtTime === 'function' &&
        typeof gain?.gain.setValueAtTime === 'function' &&
        typeof ctx.currentTime === 'number';

      if (!hasGainRamp) {
        stopImmediate();
        return;
      }

      try {
        const t = ctx.currentTime;
        const param = gain!.gain;
        const currentVal = Number.isFinite(param.value) && param.value > 0 ? param.value : 0.001;
        param.cancelScheduledValues?.(t);
        param.setValueAtTime(currentVal, t);
        param.linearRampToValueAtTime(0.0001, t + VOICE_STEAL_FADE_SEC);
        source.stop(t + VOICE_STEAL_FADE_SEC + 0.004);
        softStopTimer = setTimeout(release, Math.ceil((VOICE_STEAL_FADE_SEC + 0.03) * 1000));
      } catch {
        stopImmediate();
      }
    };

    const voiceEntry: ActiveVoice = {
      key: voiceKey,
      jingle,
      stopImmediate,
      stopSoft,
    };

    try {
      const outputNode = this.getMasterOutput(ctx);
      source.connect(gain ?? outputNode);
      gain?.connect(outputNode);
      source.onended = release;
      source.start();
      this.active.set(stopImmediate, jingle);
      this.activeSoftStops.set(stopImmediate, stopSoft);
      if (voiceKey !== 'warmup') {
        this.activeVoices.push(voiceEntry);
      }
    } catch (error) {
      release();
      throw error;
    }
  }

  public stopJingles(): void {
    for (const type of JINGLE_SOUNDS) this.pending.delete(type);
    for (const stop of [...this.active.keys()]) {
      if (this.active.get(stop)) {
        const stopSoft = this.activeSoftStops.get(stop);
        (stopSoft ?? stop)();
      }
    }
  }

  /**
   * Одноразовое подавление сетевого эха (STATE_SYNC) после локального оптимистичного SFX в ONLINE-матче.
   */
  public suppressNextEcho(type: SoundType, windowMs = 1200): void {
    this.echoSuppressionUntil.set(type, Date.now() + windowMs);
  }

  private isDuplicate(type: SoundType | 'tensionTick', now: number): boolean {
    const last = this.lastPlayTime.get(type);
    const cooldownMs = this.getCooldownMs(type);
    if (last !== undefined && now >= last && now - last < cooldownMs) return true;
    this.lastPlayTime.set(type, now);
    return false;
  }

  public playTensionTick(seconds: number, volume = 0.75): void {
    if (!this.isSfxEnabled || volume <= 0 || seconds < 1 || seconds > 10) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !ctx.createOscillator) return;
    if (this.isDuplicate('tensionTick', Date.now())) return;
    this.enforceConcurrencyLimit('tensionTick');

    // Короткий мягкий импульс в отдельном канале, без остановки звука действия.
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    tone.frequency.setValueAtTime(seconds <= 3 ? 640 : 480, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(Math.min(1, volume) * 0.045, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    this.startSource(ctx, tone, false, gain, 'tensionTick');
    tone.stop(t + 0.08);
  }

  public play(type: SoundType, volume = 0.75): void {
    if (!this.isSfxEnabled || !Number.isFinite(volume) || volume <= 0) return;

    const now = Date.now();

    if (type === 'deny' || type === 'error') {
      this.echoSuppressionUntil.clear();
    } else {
      const suppressUntil = this.echoSuppressionUntil.get(type);
      if (suppressUntil !== undefined) {
        this.echoSuppressionUntil.delete(type);
        if (now < suppressUntil) {
          return;
        }
      }
    }

    // У кнопки действия уже есть свой звук. Не дублируем его общим кликом.
    const elapsed = now - this.lastActionSoundTime;
    if ((type === 'click' || type === 'tapMenu') && elapsed >= 0 && elapsed < 120) return;
    if (this.pending.has(type) || this.isDuplicate(type, now)) return;
    if (!UI_SOUNDS.includes(type)) this.lastActionSoundTime = now;
    const jingle = JINGLE_SOUNDS.includes(type);
    const variations = SOUND_LIBRARY[type];
    if (!variations || variations.length === 0) return;

    const randomIndex = Math.floor(Math.random() * variations.length);
    const selectedPath = variations[randomIndex];

    this.initAudioContext();
    const ctx = this.ctx;
    if (ctx && this.warmedUp) this.resumeContext();
    const level = Math.min(1, volume);
    if (!ctx || ctx.state !== 'running') {
      this.playHtml(selectedPath, level, jingle, type);
      return;
    }

    const playBuffer = (buffer: AudioBuffer | null) => {
      if (buffer && ctx.state === 'running') {
        try {
          this.enforceConcurrencyLimit(type);
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          const gain = ctx.createGain();
          gain.gain.value = level;
          this.startSource(ctx, source, jingle, gain, type);
          return;
        } catch (error) {
          console.warn('[Audio] Web Audio playback failed:', error);
        }
      }
      this.playHtml(selectedPath, level, jingle, type);
    };
    const cached = this.bufferCache.get(selectedPath);
    if (cached) return playBuffer(cached);

    // Пока файл загружается, не копим очередь повторов. Остановка отменяет запуск.
    const request = this.fetchAndDecode(selectedPath);
    this.pending.set(type, request);
    void request.then(buffer => {
      if (this.pending.get(type) !== request) return;
      this.pending.delete(type);
      playBuffer(buffer);
    });
  }

  private playHtml(path: string, volume: number, jingle: boolean, type: SoundType = 'click'): void {
    if (typeof Audio === 'undefined') return;
    this.enforceConcurrencyLimit(type);
    const audio = new Audio(path);
    const stingerToken = jingle ? musicManager.beginStinger() : null;
    let released = false;

    const removeFromVoices = () => {
      const idx = this.activeVoices.indexOf(voiceEntry);
      if (idx !== -1) this.activeVoices.splice(idx, 1);
    };

    const release = () => {
      if (released) return;
      released = true;
      this.active.delete(stop);
      removeFromVoices();
      audio.onended = audio.onerror = null;
      if (stingerToken) musicManager.endStinger(stingerToken);
    };
    const stop = () => {
      release();
      audio.pause();
      audio.currentTime = 0;
    };
    const voiceEntry: ActiveVoice = {
      key: type,
      jingle,
      stopImmediate: stop,
      stopSoft: stop,
    };
    try {
      audio.volume = volume;
      audio.onended = audio.onerror = release;
      this.active.set(stop, jingle);
      this.activeVoices.push(voiceEntry);
      audio.play()?.catch(release);
    } catch {
      release();
    }
  }

  // Совместимость с вызовами из игры и ТВ. Фоновых треков нет.
  public playAmbient(_volume?: number, _trackFileName?: string): void {}
  public stopAmbient(): void {}
  public startTvAmbient(_volume?: number): void {}
  public stopTvAmbient(): void {}
  public isTvAmbientActive(): boolean { return false; }
  public toggleAmbient(): boolean { return false; }
  public getAmbientEnabled(): boolean { return false; }

  /**
   * Непрерывный сигнал телеграфного ключа (Морзе) строго на время удержания кнопки
   */
  public startMorseTone(frequency: number = 700): void {
    if (!this.isSfxEnabled) return;
    this.releaseMorseTone();
    this.initAudioContext();
    const ctx = this.ctx;
    if (!ctx) return;
    this.resumeContext();
    if (!ctx.createOscillator || !ctx.createGain) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const now = ctx.currentTime ?? 0;

      osc.type = 'sine';
      osc.frequency?.setValueAtTime?.(frequency, now);

      gain.gain?.setValueAtTime?.(0, now);
      gain.gain?.linearRampToValueAtTime?.(0.18, now + 0.008);

      osc.connect(gain);
      gain.connect(this.getMasterOutput(ctx));
      osc.onended = () => {
        osc.onended = null;
        try { osc.disconnect(); } catch {}
        try { gain.disconnect(); } catch {}
      };
      osc.start(now);

      this.morseOsc = osc;
      this.morseGain = gain;
    } catch {
      this.morseOsc = null;
      this.morseGain = null;
    }
  }

  private releaseMorseTone(): void {
    const osc = this.morseOsc;
    const gain = this.morseGain;
    this.morseOsc = null;
    this.morseGain = null;
    if (!osc && !gain) return;

    const now = this.ctx?.currentTime ?? 0;
    try {
      if (gain?.gain) {
        gain.gain.cancelScheduledValues?.(now);
        gain.gain.setValueAtTime?.(gain.gain.value ?? 0.18, now);
        gain.gain.linearRampToValueAtTime?.(0, now + 0.015);
      }
      if (osc) {
        osc.stop(now + 0.02);
      }
    } catch {
      try { osc?.disconnect(); } catch {}
      try { gain?.disconnect(); } catch {}
    }
  }

  /**
   * Остановка тона телеграфного ключа с плавным затуханием без щелчка
   */
  public stopMorseTone(): void {
    this.releaseMorseTone();
  }

  public stopAll(): void {
    this.stopMorseTone();
    this.lastActionSoundTime = -Infinity;
    this.pending.clear();
    this.echoSuppressionUntil.clear();
    for (const stop of [...this.active.keys()]) stop();
  }

  public toggleSfx(): boolean {
    this.isSfxEnabled = !this.isSfxEnabled;
    if (!this.isSfxEnabled) this.stopAll();
    if (typeof window !== 'undefined') {
      safeLocalStorage.setItem('crime_city_sfx', this.isSfxEnabled ? 'true' : 'false');
    }
    return this.isSfxEnabled;
  }

  public getSfxEnabled(): boolean {
    return this.isSfxEnabled;
  }

  public getMuted(): boolean {
    return !this.isSfxEnabled;
  }

  public toggleMute(): boolean {
    return !this.toggleSfx();
  }
}

export const soundManager = new SoundController();
