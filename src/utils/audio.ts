// src/utils/audio.ts
import { safeLocalStorage } from './storage';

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
  | 'gameStart'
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
  gameStart: [getPath('game-start.mp3')],
  win: [getPath('win.mp3')],
  lose: [getPath('lose.mp3')],
  patrol: [getPath('patrol-siren.mp3')],
  steal: [getPath('coin-steal.mp3'), getPath('coin-steal2.mp3')],
  deny: [getPath('deny.mp3')],
  click: [getPath('click.mp3')],
  confirm: [getPath('confirm.mp3')],
  tapMenu: [getPath('tapInMenu.mp3')],
};

const JINGLE_SOUNDS: readonly SoundType[] = ['win', 'lose', 'gameStart', 'splash'];
const UI_SOUNDS: readonly SoundType[] = ['click', 'confirm', 'tapMenu', 'error', 'deny'];
const ACTION_SOUNDS: readonly SoundType[] = [
  'slide',
  'kill',
  'arrest',
  'steal',
  'patrol',
  'disguise',
  'radar',
  'impact',
];

const JINGLE_PATHS = new Set<string>(
  JINGLE_SOUNDS.flatMap((type) => SOUND_LIBRARY[type] || [])
);

class SoundController {
  private isSfxEnabled: boolean = true;
  private isAmbientEnabled: boolean = true;
  private ambientAudio: HTMLAudioElement | null = null;
  private currentAmbientSrc: string | null = null;
  private isAmbientSessionActive: boolean = false;
  private currentAmbientVolume = 0.25;
  private tvAmbientTargetVolume: number = 0.16;
  private lastPlayTime: Map<string, number> = new Map();
  private echoSuppressionUntil: Map<SoundType, number> = new Map();
  private lastActionSoundTime = 0;

  // Эксклюзивные SFX-каналы (Web Audio + HTMLAudio fallback) для предотвращения наложения
  private activeUiSource: AudioBufferSourceNode | null = null;
  private activeUiHtmlAudio: HTMLAudioElement | null = null;
  private activeActionSource: AudioBufferSourceNode | null = null;
  private activeActionHtmlAudio: HTMLAudioElement | null = null;
  private activeJingleSource: AudioBufferSourceNode | null = null;
  private activeJingleHtmlAudio: HTMLAudioElement | null = null;

  // Web Audio API
  private ctx: AudioContext | null = null;
  private bufferCache: Map<string, AudioBuffer> = new Map();
  private isDecodingMap: Map<string, Promise<AudioBuffer | null>> = new Map();

  // HTMLAudio fallback pool
  private audioPool: Map<string, HTMLAudioElement[]> = new Map();
  private poolIndex: Map<string, number> = new Map();
  private readonly POOL_SIZE = 2;

  constructor() {
    if (typeof window !== 'undefined') {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
        try {
          (navigator as any).audioSession.type = 'ambient';
        } catch {}
      }

      const savedSfx = safeLocalStorage.getItem('crime_city_sfx');
      if (savedSfx !== null) this.isSfxEnabled = savedSfx === 'true';

      const savedAmbient = safeLocalStorage.getItem('crime_city_ambient');
      if (savedAmbient !== null) this.isAmbientEnabled = savedAmbient === 'true';

      // Ленивая инициализация: буферы и HTMLAudio-пулы создаются по первому запросу
      // Глобальный триггер разблокировки AudioContext при первом касании/клике
      const unlock = () => {
        this.unlockAudioContext();
        this.scheduleUiWarmup();
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock, { once: true, passive: true });
      window.addEventListener('keydown', unlock, { once: true, passive: true });
    }
  }

  private initAudioContext(): void {
    if (typeof window === 'undefined') return;
    try {
      if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
        try {
          (navigator as any).audioSession.type = 'ambient';
        } catch {}
      }
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx && !this.ctx) {
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
      }
    } catch (e) {
      console.warn('[Audio] Web Audio API не поддерживается:', e);
    }
  }

  public unlockAudioContext(): void {
    this.initAudioContext();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      try {
        const silentBuffer = this.ctx.createBuffer(1, 1, 22050);
        const source = this.ctx.createBufferSource();
        source.buffer = silentBuffer;
        source.connect(this.ctx.destination);
        source.start(0);
      } catch (_) {}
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

  private resetHtmlAudio(audio: HTMLAudioElement | null): void {
    if (!audio) return;
    try {
      if (typeof audio.pause === 'function') {
        audio.pause();
      }
      audio.currentTime = 0;
    } catch (_) {}
  }

  private stopChannel(channel: 'ui' | 'action' | 'jingle'): void {
    if (channel === 'ui') {
      if (this.activeUiSource) {
        try {
          this.activeUiSource.stop();
        } catch (_) {}
        this.activeUiSource = null;
      }
      if (this.activeUiHtmlAudio) {
        this.resetHtmlAudio(this.activeUiHtmlAudio);
        this.activeUiHtmlAudio = null;
      }
      return;
    }

    if (channel === 'action') {
      if (this.activeActionSource) {
        try {
          this.activeActionSource.stop();
        } catch (_) {}
        this.activeActionSource = null;
      }
      if (this.activeActionHtmlAudio) {
        this.resetHtmlAudio(this.activeActionHtmlAudio);
        this.activeActionHtmlAudio = null;
      }
      return;
    }

    if (this.activeJingleSource) {
      try {
        this.activeJingleSource.stop();
      } catch (_) {}
      this.activeJingleSource = null;
    }
    if (this.activeJingleHtmlAudio) {
      this.resetHtmlAudio(this.activeJingleHtmlAudio);
      this.activeJingleHtmlAudio = null;
    }
  }

  /**
   * Гарантированная остановка длинных музыкальных джинглов (win / lose / gameStart / splash)
   * при выходе из обучения, старте реванша или возврате в лобби.
   */
  public stopJingles(): void {
    this.stopChannel('jingle');
  }

  /**
   * Одноразовое подавление сетевого эха (STATE_SYNC) после локального оптимистичного SFX в ONLINE-матче.
   */
  public suppressNextEcho(type: SoundType, windowMs = 1200): void {
    this.echoSuppressionUntil.set(type, Date.now() + windowMs);
  }

  private getMinDebounceMs(type: SoundType | 'tensionTick'): number {
    if (type !== 'tensionTick' && JINGLE_SOUNDS.includes(type)) return 600;
    if (['kill', 'arrest', 'error', 'deny', 'steal'].includes(type)) return 250;
    if (['slide', 'radar', 'patrol', 'disguise', 'impact'].includes(type)) return 140;
    if (type === 'confirm') return 110;
    return 85;
  }

  private getOrCreateAudioPool(path: string): HTMLAudioElement[] | null {
    const existing = this.audioPool.get(path);
    if (existing) return existing;
    if (typeof Audio === 'undefined') return null;

    // Для длинных музыкальных треков/джинглов строго 1 экземпляр (singleton)
    const poolSize = JINGLE_PATHS.has(path) ? 1 : this.POOL_SIZE;
    const pool: HTMLAudioElement[] = [];
    for (let i = 0; i < poolSize; i++) {
      const audio = new Audio(path);
      audio.preload = 'none';
      pool.push(audio);
    }
    this.audioPool.set(path, pool);
    this.poolIndex.set(path, 0);
    return pool;
  }

  public playTensionTick(seconds: number, volume = 0.75): void {
    if (!this.isSfxEnabled || volume <= 0 || seconds < 1 || seconds > 10) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !ctx.createOscillator) return;
    const now = Date.now();
    const last = this.lastPlayTime.get('tensionTick');
    if (last !== undefined && now - last < this.getMinDebounceMs('tensionTick')) return;
    this.lastPlayTime.set('tensionTick', now);

    // Короткий мягкий импульс в отдельном канале, без остановки звука действия.
    const tone = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    tone.frequency.setValueAtTime(seconds <= 3 ? 640 : 480, t);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(Math.min(1, volume) * 0.045, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    tone.connect(gain);
    gain.connect(ctx.destination);
    tone.start(t);
    tone.stop(t + 0.08);
  }

  public play(type: SoundType, volume = 0.75): void {
    if (!this.isSfxEnabled) return;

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

    const isJingleSound = JINGLE_SOUNDS.includes(type);
    const isActionSound = ACTION_SOUNDS.includes(type);
    const isUiSound = UI_SOUNDS.includes(type);

    if (!isJingleSound && (type === 'click' || type === 'tapMenu')) {
      if (now - this.lastActionSoundTime < 120) {
        return; // Подавляем общий клик кнопки при выполнении действия
      }
    }

    // Анти-дребезг: защита от двойного триггера одинаковых SFX в коротком окне
    const debounceKey = type === 'tapMenu' ? 'click' : type;
    const last = this.lastPlayTime.get(debounceKey);
    const minInterval = this.getMinDebounceMs(type);
    if (last !== undefined && now - last < minInterval) return;
    this.lastPlayTime.set(debounceKey, now);

    // Защита от наложения каналов (Web Audio + HTMLAudio fallback)
    if (isJingleSound || isActionSound) {
      this.lastActionSoundTime = now;
    }
    this.stopChannel('ui');
    this.stopChannel('action');
    this.stopChannel('jingle');

    const variations = SOUND_LIBRARY[type];
    if (!variations || variations.length === 0) return;

    const randomIndex = Math.floor(Math.random() * variations.length);
    const selectedPath = variations[randomIndex];

    // Приоритет 1: Web Audio API (нулевая задержка, контролируемые каналы)
    if (!this.ctx) {
      this.initAudioContext();
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      const cachedBuffer = this.bufferCache.get(selectedPath);
      if (cachedBuffer) {
        try {
          const source = this.ctx.createBufferSource();
          source.buffer = cachedBuffer;

          const gainNode = this.ctx.createGain();
          gainNode.gain.value = Math.max(0, Math.min(1, volume));

          source.connect(gainNode);
          gainNode.connect(this.ctx.destination);

          // Привязываем активный источник к соответствующему каналу
          if (isJingleSound) {
            this.activeJingleSource = source;
            source.onended = () => {
              if (this.activeJingleSource === source) {
                this.activeJingleSource = null;
              }
            };
          } else if (isActionSound) {
            this.activeActionSource = source;
            source.onended = () => {
              if (this.activeActionSource === source) {
                this.activeActionSource = null;
              }
            };
          } else if (isUiSound) {
            this.activeUiSource = source;
            source.onended = () => {
              if (this.activeUiSource === source) {
                this.activeUiSource = null;
              }
            };
          }

          source.start(0);
          return;
        } catch (e) {
          console.warn('[Audio] Ошибка воспроизведения через Web Audio API, переключение на fallback:', e);
        }
      } else {
        // Фоновая подгрузка в кеш для последующих вызовов
        this.fetchAndDecode(selectedPath).catch(() => {});
      }
    }

    // Приоритет 2: HTMLAudioElement fallback (создаётся лениво по первому запросу)
    try {
      const pool = this.getOrCreateAudioPool(selectedPath);
      let sound: HTMLAudioElement | null = null;
      if (pool && pool.length > 0) {
        const index = (this.poolIndex.get(selectedPath) || 0) % pool.length;
        sound = pool[index];
        this.poolIndex.set(selectedPath, (index + 1) % pool.length);
      } else if (typeof Audio !== 'undefined') {
        sound = new Audio(selectedPath);
      }

      if (sound) {
        this.resetHtmlAudio(sound);
        sound.volume = Math.max(0, Math.min(1, volume));

        if (isJingleSound) {
          this.activeJingleHtmlAudio = sound;
        } else if (isActionSound) {
          this.activeActionHtmlAudio = sound;
        } else if (isUiSound) {
          this.activeUiHtmlAudio = sound;
        }

        sound.play()?.catch?.(() => {});
      }
    } catch (err) {
      console.warn(`[Audio] Ошибка воспроизведения ${selectedPath}:`, err);
    }
  }

  public playAmbient(volume = 0.25, trackFileName = 'ambient.mp3'): void {
    this.currentAmbientVolume = Math.max(0, Math.min(1, volume));
    this.isAmbientSessionActive = true;
    const targetSrc = getPath(trackFileName);

    if (!this.isAmbientEnabled) {
      if (this.ambientAudio) {
        this.resetHtmlAudio(this.ambientAudio);
      }
      this.currentAmbientSrc = targetSrc;
      return;
    }

    // Строгий singleton-контроль BGM: при смене трека гарантированно останавливаем и сбрасываем предыдущий
    if (this.ambientAudio && this.currentAmbientSrc !== targetSrc) {
      this.resetHtmlAudio(this.ambientAudio);
      this.ambientAudio = null;
      this.currentAmbientSrc = null;
    }

    // Если этот же фоновый трек уже играет — обновляем громкость и не плодим повторный поток
    if (this.ambientAudio && this.currentAmbientSrc === targetSrc && !this.ambientAudio.paused) {
      this.ambientAudio.volume = this.currentAmbientVolume;
      return;
    }

    if (!this.ambientAudio) {
      if (typeof Audio === 'undefined') return;
      this.ambientAudio = new Audio(targetSrc);
      this.ambientAudio.loop = true;
      this.currentAmbientSrc = targetSrc;
    } else {
      try {
        this.ambientAudio.currentTime = 0;
      } catch (_) {}
    }

    this.ambientAudio.volume = this.currentAmbientVolume;
    this.ambientAudio.play()?.catch?.(() => {});
  }

  public stopAmbient(): void {
    this.isAmbientSessionActive = false;
    if (this.ambientAudio) {
      this.resetHtmlAudio(this.ambientAudio);
    }
  }

  /**
   * Воспроизведение сигнала телеграфного ключа (Морзе) через оригинальный аудиосэмпл
   */
  public startMorseTone(_frequency: number = 700): void {
    if (!this.isSfxEnabled) return;
    this.play('confirm', 0.4);
  }

  /**
   * Остановка тона телеграфного ключа
   */
  public stopMorseTone(): void {
    // Безопасный no-op при воспроизведении через сэмплы
  }

  /**
   * Запуск нео-нуарного эмбиента лобби ТВ через оригинальный аудиофайл public/sounds/ambient.mp3
   */
  public startTvAmbient(volume: number = 0.16): void {
    this.tvAmbientTargetVolume = volume;
    this.isAmbientSessionActive = true;
    if (!this.isAmbientEnabled) return;
    this.playAmbient(volume);
  }

  /**
   * Остановка эмбиента лобби ТВ
   */
  public stopTvAmbient(): void {
    this.stopAmbient();
  }

  public isTvAmbientActive(): boolean {
    return this.ambientAudio !== null && !this.ambientAudio.paused;
  }

  /**
   * Полная остановка всех звуковых эффектов, фонового эмбиента и тонов Морзе
   */
  public stopAll(): void {
    this.echoSuppressionUntil.clear();
    this.stopMorseTone();
    this.stopTvAmbient();
    this.stopAmbient();
    this.stopChannel('ui');
    this.stopChannel('action');
    this.stopChannel('jingle');
    if (this.audioPool) {
      for (const pool of this.audioPool.values()) {
        for (const audio of pool) {
          this.resetHtmlAudio(audio);
        }
      }
    }
  }

  public toggleSfx(): boolean {
    this.isSfxEnabled = !this.isSfxEnabled;
    if (!this.isSfxEnabled) {
      this.stopChannel('ui');
      this.stopChannel('action');
      this.stopChannel('jingle');
    }
    if (typeof window !== 'undefined') {
      safeLocalStorage.setItem('crime_city_sfx', this.isSfxEnabled ? 'true' : 'false');
    }
    return this.isSfxEnabled;
  }

  public toggleAmbient(): boolean {
    this.isAmbientEnabled = !this.isAmbientEnabled;
    if (typeof window !== 'undefined') {
      safeLocalStorage.setItem('crime_city_ambient', this.isAmbientEnabled ? 'true' : 'false');
    }

    if (!this.isAmbientEnabled) {
      if (this.ambientAudio) {
        this.resetHtmlAudio(this.ambientAudio);
      }
    } else if (this.isAmbientSessionActive) {
      this.playAmbient(this.currentAmbientVolume);
    }
    return this.isAmbientEnabled;
  }

  public getSfxEnabled(): boolean {
    return this.isSfxEnabled;
  }

  public getAmbientEnabled(): boolean {
    return this.isAmbientEnabled;
  }

  public getMuted(): boolean {
    return !this.isSfxEnabled && !this.isAmbientEnabled;
  }

  public toggleMute(): boolean {
    const isCurrentlyMuted = this.getMuted();
    if (!isCurrentlyMuted) {
      if (this.isSfxEnabled) this.toggleSfx();
      if (this.isAmbientEnabled) this.toggleAmbient();
    } else {
      if (!this.isSfxEnabled) this.toggleSfx();
      if (!this.isAmbientEnabled) this.toggleAmbient();
    }
    return this.getMuted();
  }
}

export const soundManager = new SoundController();
