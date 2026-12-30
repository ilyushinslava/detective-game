// src/utils/musicManager.ts
import {
  MUSIC_AUDIO_DIR,
  MUSIC_DEFAULTS,
  MUSIC_STORAGE_KEYS,
  MUSIC_TIMINGS,
  MUSIC_TRACK_CATALOG,
  type MusicScene,
  type MusicTrackDef,
  type PlayableMusicScene,
} from "../config/musicConfig";
import { safeLocalStorage } from "./storage";

interface ResolvedTrack {
  id: string;
  url: string;
  gain: number;
}

interface MusicDeck {
  audio: HTMLAudioElement;
  scene: PlayableMusicScene;
  trackIndex: number;
  trackGain: number;
  gain: number;
  fromGain: number;
  targetGain: number;
  fadeStart: number;
  fadeDuration: number;
  stopWhenZero: boolean;
  onEnded: () => void;
  onError: () => void;
}

export interface MusicManagerOptions {
  /** Переопределение списка доступных файлов в public/audio/ (удобно для тестов) */
  availableFiles?: readonly string[];
  /** Переопределение базового пути (по умолчанию import.meta.env.BASE_URL) */
  basePath?: string;
}

type MusicListener = () => void;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function readBuildTimeAvailableFiles(): readonly string[] {
  if (typeof __AVAILABLE_AUDIO_FILES__ !== "undefined" && Array.isArray(__AVAILABLE_AUDIO_FILES__)) {
    return __AVAILABLE_AUDIO_FILES__;
  }
  return [];
}

function isPlayableScene(scene: MusicScene): scene is PlayableMusicScene {
  return scene === "menu" || scene === "match";
}

const GESTURE_EVENTS = ["pointerdown", "touchstart", "keydown", "click"] as const;

export class MusicManager {
  private enabled: boolean = MUSIC_DEFAULTS.ENABLED;
  private volume: number = MUSIC_DEFAULTS.VOLUME;
  private scene: MusicScene = "silent";
  private autoplaySuppressed = false;
  private awaitingGesture = false;
  private isPageHidden = false;

  private readonly basePath: string;
  private availableFiles: Set<string>;
  private playlistIndices: Record<PlayableMusicScene, number> = { menu: 0, match: 0 };

  private activeDeck: MusicDeck | null = null;
  private fadingOutDecks: MusicDeck[] = [];

  private duckFactor = 1;
  private duckFrom = 1;
  private duckTarget = 1;
  private duckStart = 0;
  private duckDuration = 0;
  private activeStingers = new Map<string, ReturnType<typeof setTimeout>>();
  private stingerSeq = 0;

  private rafId: number | null = null;
  private fallbackTimerId: ReturnType<typeof setTimeout> | null = null;
  private gestureHandler: (() => void) | null = null;
  private listeners = new Set<MusicListener>();

  constructor(options?: MusicManagerOptions) {
    const rawBase = options?.basePath ?? import.meta.env.BASE_URL ?? "/";
    this.basePath = rawBase.replace(/\/$/, "");
    const files = options?.availableFiles ?? readBuildTimeAvailableFiles();
    this.availableFiles = new Set(files);

    if (typeof window !== "undefined") {
      const savedEnabled = safeLocalStorage.getItem(MUSIC_STORAGE_KEYS.ENABLED);
      if (savedEnabled === "true") this.enabled = true;
      else if (savedEnabled === "false") this.enabled = false;

      const savedVolume = safeLocalStorage.getItem(MUSIC_STORAGE_KEYS.VOLUME);
      if (savedVolume !== null) {
        const parsed = Number.parseFloat(savedVolume);
        if (Number.isFinite(parsed)) {
          this.volume = clamp01(parsed);
        }
      }

      this.isPageHidden =
        typeof document !== "undefined" ? document.visibilityState === "hidden" : false;
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", this.handleVisibilityChange);
      }
      window.addEventListener("pagehide", this.handlePageHide);
    }
  }

  public subscribe(listener: MusicListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        // Не ломаем уведомление остальных подписчиков
      }
    }
  }

  public getEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): boolean {
    const normalized = Boolean(next);
    if (this.enabled === normalized) return this.enabled;

    this.enabled = normalized;
    if (typeof window !== "undefined") {
      safeLocalStorage.setItem(MUSIC_STORAGE_KEYS.ENABLED, normalized ? "true" : "false");
    }

    if (!this.enabled) {
      this.awaitingGesture = false;
      this.removeGestureListeners();
      this.fadeOutActiveDeck(MUSIC_TIMINGS.FADE_OUT_MS);
    } else if (isPlayableScene(this.scene) && !this.autoplaySuppressed && !this.isPageHidden) {
      this.startSceneDeck(this.scene, MUSIC_TIMINGS.FADE_IN_MS);
    }

    this.emitChange();
    return this.enabled;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  public getVolume(): number {
    return this.volume;
  }

  public setVolume(next: number): number {
    const clamped = clamp01(next);
    if (Math.abs(clamped - this.volume) < 0.0001) return this.volume;

    this.volume = clamped;
    if (typeof window !== "undefined") {
      safeLocalStorage.setItem(MUSIC_STORAGE_KEYS.VOLUME, clamped.toFixed(2));
    }
    this.applyAllDeckVolumes();
    this.emitChange();
    return this.volume;
  }

  public getScene(): MusicScene {
    return this.scene;
  }

  public isAutoplaySuppressed(): boolean {
    return this.autoplaySuppressed;
  }

  public isAwaitingGesture(): boolean {
    return this.awaitingGesture;
  }

  public isDucked(): boolean {
    return this.shouldBeDucked();
  }

  public getDuckFactor(): number {
    return this.duckFactor;
  }

  public setAvailableFiles(files: readonly string[]): void {
    this.availableFiles = new Set(files);
  }

  public hasTracksForScene(scene: PlayableMusicScene): boolean {
    return this.getResolvedPlaylist(scene).length > 0;
  }

  public hasAnyTracks(): boolean {
    return this.hasTracksForScene("menu") || this.hasTracksForScene("match");
  }

  /**
   * Подавление автозапуска фоновой музыки (например, на мобильном ТВ-контроллере `clientType === 'CONTROLLER'`).
   */
  public setAutoplaySuppressed(suppressed: boolean): void {
    const normalized = Boolean(suppressed);
    if (this.autoplaySuppressed === normalized) return;
    this.autoplaySuppressed = normalized;

    if (normalized) {
      this.awaitingGesture = false;
      this.removeGestureListeners();
      this.fadeOutActiveDeck(MUSIC_TIMINGS.FADE_OUT_MS);
    } else if (this.enabled && isPlayableScene(this.scene) && !this.isPageHidden) {
      this.startSceneDeck(this.scene, MUSIC_TIMINGS.FADE_IN_MS);
    }
  }

  /**
   * Переключение текущей музыкальной сцены (`menu`, `match`, `stinger`, `silent`).
   * Между `menu` и `match` выполняется плавный кроссфейд (1.8 сек).
   */
  public setScene(nextScene: MusicScene): void {
    const prevScene = this.scene;
    this.scene = nextScene;

    if (nextScene === "stinger") {
      this.rampDuck(MUSIC_TIMINGS.DUCK_LEVEL, MUSIC_TIMINGS.DUCK_OUT_MS);
      return;
    }

    if (nextScene === "silent") {
      this.awaitingGesture = false;
      this.removeGestureListeners();
      this.fadeOutActiveDeck(MUSIC_TIMINGS.FADE_OUT_MS);
      return;
    }

    // Playable scene: "menu" | "match"
    if (!this.shouldBeDucked()) {
      this.rampDuck(1, MUSIC_TIMINGS.DUCK_IN_MS);
    }

    if (!this.enabled || this.autoplaySuppressed || this.isPageHidden) {
      return;
    }

    if (this.activeDeck && this.activeDeck.scene === nextScene) {
      this.startFade(this.activeDeck, 1, MUSIC_TIMINGS.FADE_IN_MS, false);
      if (this.activeDeck.audio.paused) {
        this.attemptPlay(this.activeDeck);
      }
      return;
    }

    const useCrossfade =
      this.activeDeck !== null &&
      this.activeDeck.scene !== nextScene &&
      (prevScene === "menu" || prevScene === "match" || prevScene === "stinger");
    const duration = useCrossfade ? MUSIC_TIMINGS.CROSSFADE_MS : MUSIC_TIMINGS.FADE_IN_MS;
    this.startSceneDeck(nextScene, duration);
  }

  /**
   * Вызывается при старте джингла (`splash`, `win`, `lose`), чтобы фон мягко ушёл в fade-out/ducking.
   */
  public beginStinger(customToken?: string): string {
    const token = customToken ?? `stinger_${++this.stingerSeq}`;
    const existing = this.activeStingers.get(token);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.endStinger(token);
    }, MUSIC_TIMINGS.STINGER_FALLBACK_TIMEOUT_MS);

    this.activeStingers.set(token, timer);
    this.rampDuck(MUSIC_TIMINGS.DUCK_LEVEL, MUSIC_TIMINGS.DUCK_OUT_MS);
    return token;
  }

  /**
   * Завершение конкретного джингла. Когда активных джинглов не осталось и сцена не `stinger`, фон плавно возвращается.
   */
  public endStinger(token: string): void {
    const timer = this.activeStingers.get(token);
    if (timer) {
      clearTimeout(timer);
      this.activeStingers.delete(token);
    }
    if (!this.shouldBeDucked()) {
      this.rampDuck(1, MUSIC_TIMINGS.DUCK_IN_MS);
    }
  }

  public clearStingers(): void {
    for (const timer of this.activeStingers.values()) {
      clearTimeout(timer);
    }
    this.activeStingers.clear();
    if (!this.shouldBeDucked()) {
      this.rampDuck(1, MUSIC_TIMINGS.DUCK_IN_MS);
    }
  }

  /**
   * Уведомление о пользовательском жесте (клик/тап/клавиша) для обхода политики автозапуска браузера.
   */
  public notifyUserGesture(): void {
    if (!this.awaitingGesture) return;
    if (!this.enabled || this.autoplaySuppressed || this.isPageHidden) {
      this.awaitingGesture = false;
      this.removeGestureListeners();
      return;
    }

    if (this.activeDeck && this.activeDeck.audio.paused) {
      this.attemptPlay(this.activeDeck);
      return;
    }

    if (isPlayableScene(this.scene) && !this.activeDeck) {
      this.startSceneDeck(this.scene, MUSIC_TIMINGS.FADE_IN_MS);
    }
  }

  public stop(): void {
    this.awaitingGesture = false;
    this.removeGestureListeners();
    if (this.activeDeck) {
      this.disposeDeck(this.activeDeck);
      this.activeDeck = null;
    }
    for (const deck of this.fadingOutDecks) {
      this.disposeDeck(deck);
    }
    this.fadingOutDecks = [];
    this.stopAnimationLoop();
  }

  public dispose(): void {
    this.stop();
    this.clearStingers();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.handlePageHide);
    }
    this.listeners.clear();
  }

  private shouldBeDucked(): boolean {
    return this.scene === "stinger" || this.activeStingers.size > 0;
  }

  private getResolvedPlaylist(scene: PlayableMusicScene): ResolvedTrack[] {
    const defs = MUSIC_TRACK_CATALOG[scene] ?? [];
    const resolved: ResolvedTrack[] = [];
    for (const def of defs) {
      const url = this.resolveTrackUrl(def);
      if (url) {
        resolved.push({
          id: def.id,
          url,
          gain: def.gain ?? 1,
        });
      }
    }
    return resolved;
  }

  private resolveTrackUrl(track: MusicTrackDef): string | null {
    if (this.availableFiles.size === 0) return null;
    if (this.availableFiles.has(track.fileName)) {
      return `${this.basePath}/${MUSIC_AUDIO_DIR}/${track.fileName}`;
    }
    if (track.fallbackFileName && this.availableFiles.has(track.fallbackFileName)) {
      return `${this.basePath}/${MUSIC_AUDIO_DIR}/${track.fallbackFileName}`;
    }
    return null;
  }

  private startSceneDeck(scene: PlayableMusicScene, fadeDurationMs: number): void {
    if (typeof Audio === "undefined") return;
    const playlist = this.getResolvedPlaylist(scene);
    // Нет файлов в public/audio/ -> тихая заглушка без 404 в консоли.
    if (playlist.length === 0) {
      this.fadeOutActiveDeck(MUSIC_TIMINGS.FADE_OUT_MS);
      return;
    }

    const trackIndex = this.playlistIndices[scene] % playlist.length;
    const track = playlist[trackIndex];

    // Переносим предыдущую деку в плавное затухание (кроссфейд)
    if (this.activeDeck) {
      this.fadeOutActiveDeck(fadeDurationMs);
    }

    const audio = new Audio(track.url);
    audio.preload = "auto";
    audio.loop = playlist.length === 1;

    const deck: MusicDeck = {
      audio,
      scene,
      trackIndex,
      trackGain: track.gain,
      gain: 0,
      fromGain: 0,
      targetGain: 1,
      fadeStart: this.now(),
      fadeDuration: Math.max(0, fadeDurationMs),
      stopWhenZero: false,
      onEnded: () => this.handleTrackEnded(deck),
      onError: () => this.handleTrackError(deck),
    };

    audio.addEventListener("ended", deck.onEnded);
    audio.addEventListener("error", deck.onError);

    this.activeDeck = deck;
    this.applyDeckVolume(deck);
    this.attemptPlay(deck);
    this.ensureAnimationLoop();
  }

  private handleTrackEnded(deck: MusicDeck): void {
    if (this.activeDeck !== deck) return;
    const playlist = this.getResolvedPlaylist(deck.scene);
    if (playlist.length <= 1) return;

    this.playlistIndices[deck.scene] = (deck.trackIndex + 1) % playlist.length;
    this.startSceneDeck(deck.scene, MUSIC_TIMINGS.CROSSFADE_MS);
  }

  private handleTrackError(deck: MusicDeck): void {
    // Тихо освобождаем проблемную деку без спама в консоль
    if (this.activeDeck === deck) {
      this.activeDeck = null;
    } else {
      this.fadingOutDecks = this.fadingOutDecks.filter((d) => d !== deck);
    }
    this.disposeDeck(deck);
  }

  private attemptPlay(deck: MusicDeck): void {
    try {
      const result = deck.audio.play();
      if (result && typeof result.then === "function") {
        void result
          .then(() => {
            if (this.activeDeck === deck) {
              this.awaitingGesture = false;
              this.removeGestureListeners();
            }
          })
          .catch(() => {
            // Политика автозапуска браузера (NotAllowedError / AbortError):
            // тихо ждём первый клик/тап пользователя без ошибок в консоли.
            if (this.activeDeck === deck && this.enabled && !this.autoplaySuppressed && !this.isPageHidden) {
              this.awaitingGesture = true;
              this.addGestureListeners();
            }
          });
      } else {
        this.awaitingGesture = false;
        this.removeGestureListeners();
      }
    } catch {
      if (this.activeDeck === deck && this.enabled && !this.autoplaySuppressed && !this.isPageHidden) {
        this.awaitingGesture = true;
        this.addGestureListeners();
      }
    }
  }

  private fadeOutActiveDeck(durationMs: number): void {
    const deck = this.activeDeck;
    if (!deck) return;
    this.activeDeck = null;

    if (durationMs <= 0 || deck.gain <= 0.001) {
      this.disposeDeck(deck);
      return;
    }

    this.startFade(deck, 0, durationMs, true);
    this.fadingOutDecks.push(deck);
    this.ensureAnimationLoop();
  }

  private startFade(deck: MusicDeck, targetGain: number, durationMs: number, stopWhenZero: boolean): void {
    deck.fromGain = deck.gain;
    deck.targetGain = clamp01(targetGain);
    deck.fadeStart = this.now();
    deck.fadeDuration = Math.max(0, durationMs);
    deck.stopWhenZero = stopWhenZero;
    if (deck.fadeDuration === 0) {
      deck.gain = deck.targetGain;
      this.applyDeckVolume(deck);
    }
    this.ensureAnimationLoop();
  }

  private rampDuck(target: number, durationMs: number): void {
    const clamped = clamp01(target);
    if (Math.abs(this.duckTarget - clamped) < 0.0001 && Math.abs(this.duckFactor - clamped) < 0.0001) {
      return;
    }
    this.duckFrom = this.duckFactor;
    this.duckTarget = clamped;
    this.duckStart = this.now();
    this.duckDuration = Math.max(0, durationMs);
    if (this.duckDuration === 0 || (!this.activeDeck && this.fadingOutDecks.length === 0)) {
      this.duckFactor = clamped;
      this.duckFrom = clamped;
      this.duckDuration = 0;
      this.applyAllDeckVolumes();
    } else {
      this.ensureAnimationLoop();
    }
  }

  private applyDeckVolume(deck: MusicDeck): void {
    const effective = clamp01(this.volume * deck.trackGain * deck.gain * this.duckFactor);
    try {
      deck.audio.volume = effective;
    } catch {
      // Игнорируем ограничения read-only volume на некоторых мобильных платформах
    }
  }

  private applyAllDeckVolumes(): void {
    if (this.activeDeck) this.applyDeckVolume(this.activeDeck);
    for (const deck of this.fadingOutDecks) {
      this.applyDeckVolume(deck);
    }
  }

  private disposeDeck(deck: MusicDeck): void {
    deck.audio.removeEventListener("ended", deck.onEnded);
    deck.audio.removeEventListener("error", deck.onError);
    try {
      deck.audio.pause();
      deck.audio.currentTime = 0;
      deck.audio.removeAttribute?.("src");
      deck.audio.load?.();
    } catch {
      // ignore
    }
  }

  private now(): number {
    if (typeof performance !== "undefined" && typeof performance.now === "function") {
      return performance.now();
    }
    return Date.now();
  }

  private ensureAnimationLoop(): void {
    if (this.rafId !== null || this.fallbackTimerId !== null) return;
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      this.rafId = window.requestAnimationFrame(this.tick);
    } else {
      this.fallbackTimerId = setTimeout(this.tick, 16);
    }
  }

  private stopAnimationLoop(): void {
    if (this.rafId !== null && typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    if (this.fallbackTimerId !== null) {
      clearTimeout(this.fallbackTimerId);
      this.fallbackTimerId = null;
    }
  }

  private tick = (): void => {
    this.rafId = null;
    this.fallbackTimerId = null;

    const currentTime = this.now();
    let needsMoreFrames = false;

    // Обновляем duckFactor
    if (Math.abs(this.duckFactor - this.duckTarget) > 0.0005) {
      if (this.duckDuration <= 0) {
        this.duckFactor = this.duckTarget;
      } else {
        const progress = Math.min(1, Math.max(0, (currentTime - this.duckStart) / this.duckDuration));
        this.duckFactor = this.duckFrom + (this.duckTarget - this.duckFrom) * progress;
        if (progress < 1) needsMoreFrames = true;
        else this.duckFactor = this.duckTarget;
      }
    }

    // Обновляем активную деку
    if (this.activeDeck) {
      if (this.advanceDeckFade(this.activeDeck, currentTime)) {
        needsMoreFrames = true;
      }
      this.applyDeckVolume(this.activeDeck);
    }

    // Обновляем затухающие деки
    const remaining: MusicDeck[] = [];
    for (const deck of this.fadingOutDecks) {
      const stillFading = this.advanceDeckFade(deck, currentTime);
      this.applyDeckVolume(deck);
      if (!stillFading && deck.stopWhenZero && deck.gain <= 0.001) {
        this.disposeDeck(deck);
      } else {
        if (stillFading) needsMoreFrames = true;
        remaining.push(deck);
      }
    }
    this.fadingOutDecks = remaining;

    if (needsMoreFrames) {
      this.ensureAnimationLoop();
    }
  };

  private advanceDeckFade(deck: MusicDeck, currentTime: number): boolean {
    if (Math.abs(deck.gain - deck.targetGain) <= 0.0005) {
      deck.gain = deck.targetGain;
      return false;
    }
    if (deck.fadeDuration <= 0) {
      deck.gain = deck.targetGain;
      return false;
    }
    const progress = Math.min(1, Math.max(0, (currentTime - deck.fadeStart) / deck.fadeDuration));
    deck.gain = deck.fromGain + (deck.targetGain - deck.fromGain) * progress;
    if (progress >= 1) {
      deck.gain = deck.targetGain;
      return false;
    }
    return true;
  }

  private addGestureListeners(): void {
    if (this.gestureHandler || typeof window === "undefined") return;
    this.gestureHandler = () => this.notifyUserGesture();
    for (const event of GESTURE_EVENTS) {
      window.addEventListener(event, this.gestureHandler, { passive: true, capture: true });
    }
  }

  private removeGestureListeners(): void {
    if (!this.gestureHandler || typeof window === "undefined") return;
    const handler = this.gestureHandler;
    this.gestureHandler = null;
    for (const event of GESTURE_EVENTS) {
      window.removeEventListener(event, handler, { capture: true });
    }
  }

  private pauseForBackground(): void {
    if (this.activeDeck && !this.activeDeck.audio.paused) {
      try {
        this.activeDeck.audio.pause();
      } catch {
        // ignore
      }
    }
    for (const deck of this.fadingOutDecks) {
      this.disposeDeck(deck);
    }
    this.fadingOutDecks = [];
    this.stopAnimationLoop();
  }

  private handlePageHide = (): void => {
    this.isPageHidden = true;
    this.pauseForBackground();
  };

  private handleVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    const hidden = Boolean(document.hidden);
    this.isPageHidden = hidden;

    if (hidden) {
      this.pauseForBackground();
      return;
    }

    if (!this.enabled || this.autoplaySuppressed || !isPlayableScene(this.scene)) return;

    if (this.activeDeck && this.activeDeck.scene === this.scene) {
      this.activeDeck.gain = 0;
      this.applyDeckVolume(this.activeDeck);
      this.startFade(this.activeDeck, 1, MUSIC_TIMINGS.FADE_IN_MS, false);
      this.attemptPlay(this.activeDeck);
    } else {
      this.startSceneDeck(this.scene, MUSIC_TIMINGS.FADE_IN_MS);
    }
  };
}

export const musicManager = new MusicManager();
