// src/utils/menuAmbient.ts
// Изолированный процедурный нео-нуар / дарк-американа фон для главного меню на Web Audio API.
// Без внешних аудиофайлов, совместим с Chrome 79+.

import { musicManager } from "./musicManager";

export const MENU_AMBIENT_BPM = 68;
export const MENU_AMBIENT_FADE_IN_SEC = 2.5;
export const MENU_AMBIENT_FADE_OUT_SEC = 1.5;
export const MENU_AMBIENT_PLUCK_MIN_MS = 4000;
export const MENU_AMBIENT_PLUCK_MAX_MS = 9000;

/**
 * Ноты ре минора (D minor pentatonic: D, F, G, A, C) в Гц.
 * Подобраны для тёплого приглушённого звучания без резких верхних частот.
 */
export const D_MINOR_SCALE_NOTES = {
  D2: 73.42,
  D3: 146.83,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  C4: 261.63,
  D4: 293.66,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  C5: 523.25,
} as const;

const SINGLE_PLUCK_FREQS: readonly number[] = [
  D_MINOR_SCALE_NOTES.D3,
  D_MINOR_SCALE_NOTES.F3,
  D_MINOR_SCALE_NOTES.G3,
  D_MINOR_SCALE_NOTES.A3,
  D_MINOR_SCALE_NOTES.C4,
  D_MINOR_SCALE_NOTES.D4,
  D_MINOR_SCALE_NOTES.F4,
  D_MINOR_SCALE_NOTES.G4,
  D_MINOR_SCALE_NOTES.A4,
];

/** Разреженные тёмные двузвучия и аккорды в ре миноре (только D, F, G, A, C) */
const SPARSE_CHORDS: readonly (readonly number[])[] = [
  [D_MINOR_SCALE_NOTES.D3, D_MINOR_SCALE_NOTES.A3, D_MINOR_SCALE_NOTES.F4], // Dm
  [D_MINOR_SCALE_NOTES.D3, D_MINOR_SCALE_NOTES.A3, D_MINOR_SCALE_NOTES.C4], // Dm7
  [D_MINOR_SCALE_NOTES.F3, D_MINOR_SCALE_NOTES.C4, D_MINOR_SCALE_NOTES.A4], // F
  [D_MINOR_SCALE_NOTES.G3, D_MINOR_SCALE_NOTES.D4, D_MINOR_SCALE_NOTES.F4], // Gm7 (no 3rd)
  [D_MINOR_SCALE_NOTES.A3, D_MINOR_SCALE_NOTES.C4, D_MINOR_SCALE_NOTES.G4], // Am7
  [D_MINOR_SCALE_NOTES.D3, D_MINOR_SCALE_NOTES.F3], // низкая терция Dm
  [D_MINOR_SCALE_NOTES.A3, D_MINOR_SCALE_NOTES.D4], // пустая кварта
];

const GESTURE_EVENTS = ["pointerdown", "touchstart", "keydown", "click"] as const;

/** Общий запас по громкости, чтобы при 100% в настройках не было клиппинга */
const MASTER_HEADROOM = 0.85;
/** Пунктирная восьмая при 68 BPM (~0.662 с) для атмосферного эха */
const DELAY_TIME_SEC = (60 / MENU_AMBIENT_BPM) * 0.75;
const DELAY_FEEDBACK_GAIN = 0.44;
const DELAY_WET_GAIN = 0.42;
const DRONE_GAIN = 0.24;
const NOISE_GAIN = 0.045;
const VOLUME_RAMP_SEC = 0.04;

export interface MenuAmbientOptions {
  getEnabled?: () => boolean;
  getVolume?: () => number;
  subscribe?: (listener: () => void) => () => void;
  createAudioContext?: () => AudioContext | null;
}

interface ActiveGraph {
  mixBus: GainNode;
  fadeGain: GainNode;
  volumeGain: GainNode;
  compressor: DynamicsCompressorNode | null;
  droneOsc1: OscillatorNode;
  droneOsc2: OscillatorNode;
  droneLfo: OscillatorNode;
  droneLfoGain: GainNode;
  droneFilter: BiquadFilterNode;
  droneGain: GainNode;
  pluckBus: GainNode;
  pluckDryGain: GainNode;
  delayNode: DelayNode;
  delayFilter: BiquadFilterNode;
  delayFeedback: GainNode;
  delayWetGain: GainNode;
  noiseSource: AudioBufferSourceNode;
  noiseBandpass: BiquadFilterNode;
  noiseLowpass: BiquadFilterNode;
  noiseGain: GainNode;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    return new AudioCtx();
  } catch {
    return null;
  }
}

/**
 * Генерирует бесшовный буфер розового шума (фильтр Пола Келлета)
 * для мягкого фона ночного дождя за окном и аналоговой ленты.
 */
function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 3): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
    b6 = white * 0.115926;
    data[i] = Math.max(-1, Math.min(1, pink));
  }

  // Короткий кроссфейд стыка (50 мс), чтобы цикл шума был полностью бесшовным
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.05), Math.floor(length / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const ratio = i / fadeSamples;
    const tailIdx = length - fadeSamples + i;
    data[i] = data[i] * ratio + data[tailIdx] * (1 - ratio);
  }

  return buffer;
}

export class MenuAmbient {
  private ctx: AudioContext | null = null;
  private graph: ActiveGraph | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private wantPlaying = false;
  private isFadingOut = false;
  private enabled = true;
  private volume = 0.35;
  private suppressed = false;
  private isPageHidden = false;
  private hasUserGesture = false;

  // Точное отслеживание текущей амплитуды fadeGain (в Chrome 79 AudioParam.value во время рампы может не интерполироваться)
  private fadeStartVal = 0;
  private fadeTargetVal = 0;
  private fadeStartTime = 0;
  private fadeDurationSec = 0;

  private pluckTimerId: ReturnType<typeof setTimeout> | null = null;
  private stopTimerId: ReturnType<typeof setTimeout> | null = null;
  private lastMotifIndex = -1;

  private gestureHandler: (() => void) | null = null;
  private unsubscribeMusic: (() => void) | null = null;
  private readonly createAudioContextFn: () => AudioContext | null;
  private readonly getEnabledFn: () => boolean;
  private readonly getVolumeFn: () => number;

  constructor(options?: MenuAmbientOptions) {
    this.getEnabledFn = options?.getEnabled ?? (() => musicManager.getEnabled());
    this.getVolumeFn = options?.getVolume ?? (() => musicManager.getVolume());
    this.createAudioContextFn = options?.createAudioContext ?? defaultCreateAudioContext;

    this.enabled = Boolean(this.getEnabledFn());
    this.volume = clamp01(this.getVolumeFn());

    const subscribeFn = options?.subscribe ?? ((cb: () => void) => musicManager.subscribe(cb));
    this.unsubscribeMusic = subscribeFn(this.handleMusicSettingsChange);

    if (typeof window !== "undefined") {
      this.addGestureListeners();
      window.addEventListener("pagehide", this.handlePageHide);
      if (typeof document !== "undefined") {
        this.isPageHidden = document.visibilityState === "hidden";
        document.addEventListener("visibilitychange", this.handleVisibilityChange);
      }
    }
  }

  public start(): void {
    this.wantPlaying = true;
    this.syncPlaybackState();
  }

  public stop(): void {
    this.wantPlaying = false;
    this.beginFadeOut();
  }

  public setVolume(nextVolume: number): void {
    this.volume = clamp01(nextVolume);
    this.applyVolumeGain();
  }

  public setEnabled(nextEnabled: boolean): void {
    const normalized = Boolean(nextEnabled);
    if (this.enabled === normalized) return;
    this.enabled = normalized;
    this.syncPlaybackState();
  }

  public setSuppressed(nextSuppressed: boolean): void {
    const normalized = Boolean(nextSuppressed);
    if (this.suppressed === normalized) return;
    this.suppressed = normalized;
    this.syncPlaybackState();
  }

  public notifyUserGesture(): void {
    this.hasUserGesture = true;
    if (this.shouldPlayNow()) {
      this.beginFadeIn();
    } else if (this.ctx && this.ctx.state === "running") {
      this.removeGestureListeners();
    }
  }

  public isPlaying(): boolean {
    return this.graph !== null && !this.isFadingOut;
  }

  public isAwaitingGesture(): boolean {
    return this.wantPlaying && this.enabled && !this.suppressed && !this.isPageHidden && !this.hasUserGesture;
  }

  public dispose(): void {
    this.wantPlaying = false;
    this.clearTimers();
    this.teardownGraph();
    this.removeGestureListeners();

    if (this.unsubscribeMusic) {
      this.unsubscribeMusic();
      this.unsubscribeMusic = null;
    }

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("pagehide", this.handlePageHide);
    }

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      this.noiseBuffer = null;
      if (typeof ctx.close === "function") {
        try {
          void ctx.close().catch(() => {});
        } catch {
          // ignore
        }
      }
    }
  }

  private shouldPlayNow(): boolean {
    return (
      this.wantPlaying &&
      this.enabled &&
      !this.suppressed &&
      !this.isPageHidden &&
      this.hasUserGesture
    );
  }

  private syncPlaybackState(): void {
    if (this.shouldPlayNow()) {
      this.beginFadeIn();
      return;
    }

    if (this.wantPlaying && this.enabled && !this.suppressed && !this.isPageHidden && !this.hasUserGesture) {
      this.addGestureListeners();
    }

    if (this.graph && !this.isFadingOut) {
      this.beginFadeOut();
    }
  }

  private handleMusicSettingsChange = (): void => {
    const nextEnabled = Boolean(this.getEnabledFn());
    const nextVolume = clamp01(this.getVolumeFn());
    const enabledChanged = nextEnabled !== this.enabled;
    const volumeChanged = Math.abs(nextVolume - this.volume) >= 0.0001;

    this.enabled = nextEnabled;
    this.volume = nextVolume;

    if (volumeChanged) {
      this.applyVolumeGain();
    }
    if (enabledChanged) {
      this.syncPlaybackState();
    }
  };

  private handlePageHide = (): void => {
    this.isPageHidden = true;
    this.clearTimers();
    this.teardownGraph();
    if (this.ctx && this.ctx.state === "running" && typeof this.ctx.suspend === "function") {
      try {
        void this.ctx.suspend().catch(() => {});
      } catch {
        // ignore
      }
    }
  };

  private handleVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.isPageHidden = Boolean(document.hidden);

    if (this.isPageHidden) {
      this.clearTimers();
      const ctx = this.ctx;
      const graph = this.graph;
      const suspendCtx = () => {
        if (this.ctx && this.ctx.state === "running" && typeof this.ctx.suspend === "function") {
          try {
            void this.ctx.suspend().catch(() => {});
          } catch {
            // ignore
          }
        }
      };

      if (graph && ctx && ctx.state === "running") {
        const now = ctx.currentTime;
        const fadeParam = graph.fadeGain.gain;
        const currentFade = this.getEstimatedFadeValue(ctx, fadeParam);
        const softFadeSec = 0.018;
        try {
          fadeParam.cancelScheduledValues(now);
          fadeParam.setValueAtTime(currentFade, now);
          fadeParam.linearRampToValueAtTime(0, now + softFadeSec);
        } catch {
          // ignore
        }
        this.fadeStartVal = currentFade;
        this.fadeTargetVal = 0;
        this.fadeStartTime = now;
        this.fadeDurationSec = softFadeSec;
        this.isFadingOut = true;
        this.stopTimerId = setTimeout(() => {
          this.stopTimerId = null;
          if (!this.isPageHidden) return;
          this.teardownGraph();
          suspendCtx();
        }, 20);
      } else {
        this.teardownGraph();
        suspendCtx();
      }
      return;
    }

    if (this.shouldPlayNow()) {
      this.beginFadeIn();
    }
  };

  private ensureAudioContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    this.ctx = this.createAudioContextFn();
    return this.ctx;
  }

  private beginFadeIn(): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    if (ctx.state !== "running" && ctx.state !== "closed" && typeof ctx.resume === "function") {
      try {
        const res = ctx.resume();
        if (res && typeof res.then === "function") {
          void res
            .then(() => {
              if (this.shouldPlayNow() && this.ctx === ctx) {
                this.removeGestureListeners();
                this.startGraphWithFadeIn(ctx);
              }
            })
            .catch(() => {
              // Autoplay всё ещё заблокирован — ждём следующий жест пользователя
              this.hasUserGesture = false;
              this.addGestureListeners();
            });
          return;
        }
      } catch {
        this.hasUserGesture = false;
        this.addGestureListeners();
        return;
      }
    }

    if (ctx.state === "closed") return;

    if (ctx.state !== "running") {
      this.hasUserGesture = false;
      this.addGestureListeners();
      return;
    }

    this.removeGestureListeners();
    this.startGraphWithFadeIn(ctx);
  }

  private getEstimatedFadeValue(ctx: AudioContext, fadeParam: AudioParam): number {
    if (this.fadeDurationSec > 0) {
      const elapsed = ctx.currentTime - this.fadeStartTime;
      const progress = clamp01(elapsed / this.fadeDurationSec);
      return clamp01(this.fadeStartVal + (this.fadeTargetVal - this.fadeStartVal) * progress);
    }
    return clamp01(Number.isFinite(fadeParam.value) ? fadeParam.value : this.fadeTargetVal);
  }

  private startGraphWithFadeIn(ctx: AudioContext): void {
    this.clearStopTimer();
    this.isFadingOut = false;

    const isFreshGraph = !this.graph;
    if (isFreshGraph) {
      this.graph = this.buildGraph(ctx);
      this.fadeStartVal = 0;
      this.fadeTargetVal = 0;
      this.fadeStartTime = ctx.currentTime;
      this.fadeDurationSec = 0;
    }

    const now = ctx.currentTime;
    const fadeParam = this.graph!.fadeGain.gain;
    const currentFade = isFreshGraph ? 0 : this.getEstimatedFadeValue(ctx, fadeParam);

    fadeParam.cancelScheduledValues(now);
    fadeParam.setValueAtTime(currentFade, now);
    fadeParam.linearRampToValueAtTime(1, now + MENU_AMBIENT_FADE_IN_SEC);

    this.fadeStartVal = currentFade;
    this.fadeTargetVal = 1;
    this.fadeStartTime = now;
    this.fadeDurationSec = MENU_AMBIENT_FADE_IN_SEC;

    this.applyVolumeGain();

    if (this.pluckTimerId === null) {
      // Первый щипок входит мягко через 1.8–2.8 с, после установления дрона и дождя
      const initialDelayMs = 1800 + Math.random() * 1000;
      this.scheduleNextPluck(initialDelayMs);
    }
  }

  private beginFadeOut(): void {
    this.clearPluckTimer();
    if (!this.graph || !this.ctx || this.isFadingOut) return;

    this.isFadingOut = true;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const fadeParam = this.graph.fadeGain.gain;
    const currentFade = this.getEstimatedFadeValue(ctx, fadeParam);

    fadeParam.cancelScheduledValues(now);
    fadeParam.setValueAtTime(currentFade, now);
    fadeParam.linearRampToValueAtTime(0, now + MENU_AMBIENT_FADE_OUT_SEC);

    this.fadeStartVal = currentFade;
    this.fadeTargetVal = 0;
    this.fadeStartTime = now;
    this.fadeDurationSec = MENU_AMBIENT_FADE_OUT_SEC;

    this.clearStopTimer();
    this.stopTimerId = setTimeout(() => {
      this.stopTimerId = null;
      if (!this.isFadingOut) return;
      if (this.graph && this.ctx) {
        const stopNow = this.ctx.currentTime;
        const param = this.graph.fadeGain.gain;
        param.cancelScheduledValues(stopNow);
        param.setValueAtTime(0, stopNow);
      }
      this.teardownGraph();
      if (this.ctx && this.ctx.state === "running" && typeof this.ctx.suspend === "function") {
        try {
          void this.ctx.suspend().catch(() => {});
        } catch {
          // ignore
        }
      }
    }, Math.ceil(MENU_AMBIENT_FADE_OUT_SEC * 1000) + 60);
  }

  private applyVolumeGain(): void {
    if (!this.graph || !this.ctx) return;
    const now = this.ctx.currentTime;
    const target = this.volume * MASTER_HEADROOM;
    const gainParam = this.graph.volumeGain.gain;
    gainParam.cancelScheduledValues(now);
    if (this.ctx.state === "running") {
      gainParam.setValueAtTime(gainParam.value, now);
      gainParam.linearRampToValueAtTime(target, now + VOLUME_RAMP_SEC);
    } else {
      gainParam.setValueAtTime(target, now);
    }
  }

  private buildGraph(ctx: AudioContext): ActiveGraph {
    const now = ctx.currentTime;

    const mixBus = ctx.createGain();
    mixBus.gain.setValueAtTime(1, now);

    const fadeGain = ctx.createGain();
    fadeGain.gain.setValueAtTime(0, now);

    const volumeGain = ctx.createGain();
    volumeGain.gain.setValueAtTime(this.volume * MASTER_HEADROOM, now);

    mixBus.connect(fadeGain);
    fadeGain.connect(volumeGain);

    let compressor: DynamicsCompressorNode | null = null;
    if (typeof ctx.createDynamicsCompressor === "function") {
      try {
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold?.setValueAtTime?.(-12, now);
        compressor.knee?.setValueAtTime?.(18, now);
        compressor.ratio?.setValueAtTime?.(4, now);
        compressor.attack?.setValueAtTime?.(0.01, now);
        compressor.release?.setValueAtTime?.(0.2, now);
        volumeGain.connect(compressor);
        compressor.connect(ctx.destination);
      } catch {
        compressor = null;
        volumeGain.connect(ctx.destination);
      }
    } else {
      volumeGain.connect(ctx.destination);
    }

    // --- Слой 1: Низкий тёплый дрон (D2, два слегка расстроенных осциллятора + lowpass + медленный LFO) ---
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.setValueAtTime(210, now);
    droneFilter.Q.setValueAtTime(1.4, now);

    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(DRONE_GAIN, now);

    const droneOsc1 = ctx.createOscillator();
    droneOsc1.type = "triangle";
    droneOsc1.frequency.setValueAtTime(D_MINOR_SCALE_NOTES.D2, now);
    droneOsc1.detune.setValueAtTime(-5, now);

    const droneOsc2 = ctx.createOscillator();
    droneOsc2.type = "sine";
    droneOsc2.frequency.setValueAtTime(D_MINOR_SCALE_NOTES.D2, now);
    droneOsc2.detune.setValueAtTime(6, now);

    const droneLfo = ctx.createOscillator();
    droneLfo.type = "sine";
    droneLfo.frequency.setValueAtTime(0.065, now); // медленный цикл ~15.4 с

    const droneLfoGain = ctx.createGain();
    droneLfoGain.gain.setValueAtTime(85, now);

    droneLfo.connect(droneLfoGain);
    droneLfoGain.connect(droneFilter.frequency);

    droneOsc1.connect(droneFilter);
    droneOsc2.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(mixBus);

    droneOsc1.start(now);
    droneOsc2.start(now);
    droneLfo.start(now);

    // --- Слой 2: Шина щипков / аккордов с тёмным tape-delay хвостом ---
    const pluckBus = ctx.createGain();
    pluckBus.gain.setValueAtTime(1, now);

    const pluckDryGain = ctx.createGain();
    pluckDryGain.gain.setValueAtTime(0.75, now);

    const delayNode = ctx.createDelay(2.0);
    delayNode.delayTime.setValueAtTime(DELAY_TIME_SEC, now);

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = "lowpass";
    delayFilter.frequency.setValueAtTime(1350, now);
    delayFilter.Q.setValueAtTime(0.7, now);

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(DELAY_FEEDBACK_GAIN, now);

    const delayWetGain = ctx.createGain();
    delayWetGain.gain.setValueAtTime(DELAY_WET_GAIN, now);

    pluckBus.connect(pluckDryGain);
    pluckDryGain.connect(mixBus);

    pluckBus.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWetGain);
    delayWetGain.connect(mixBus);

    // --- Слой 3: Тонкий фон дождя / ленты (отфильтрованный розовый шум) ---
    if (!this.noiseBuffer || this.noiseBuffer.sampleRate !== ctx.sampleRate) {
      this.noiseBuffer = createPinkNoiseBuffer(ctx, 3);
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = this.noiseBuffer;
    noiseSource.loop = true;

    const noiseBandpass = ctx.createBiquadFilter();
    noiseBandpass.type = "bandpass";
    noiseBandpass.frequency.setValueAtTime(950, now);
    noiseBandpass.Q.setValueAtTime(0.55, now);

    const noiseLowpass = ctx.createBiquadFilter();
    noiseLowpass.type = "lowpass";
    noiseLowpass.frequency.setValueAtTime(2400, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(NOISE_GAIN, now);

    noiseSource.connect(noiseBandpass);
    noiseBandpass.connect(noiseLowpass);
    noiseLowpass.connect(noiseGain);
    noiseGain.connect(mixBus);

    noiseSource.start(now);

    return {
      mixBus,
      fadeGain,
      volumeGain,
      compressor,
      droneOsc1,
      droneOsc2,
      droneLfo,
      droneLfoGain,
      droneFilter,
      droneGain,
      pluckBus,
      pluckDryGain,
      delayNode,
      delayFilter,
      delayFeedback,
      delayWetGain,
      noiseSource,
      noiseBandpass,
      noiseLowpass,
      noiseGain,
    };
  }

  private scheduleNextPluck(delayMs?: number): void {
    this.clearPluckTimer();
    const waitMs =
      typeof delayMs === "number"
        ? delayMs
        : MENU_AMBIENT_PLUCK_MIN_MS + Math.random() * (MENU_AMBIENT_PLUCK_MAX_MS - MENU_AMBIENT_PLUCK_MIN_MS);

    this.pluckTimerId = setTimeout(() => {
      this.pluckTimerId = null;
      if (!this.shouldPlayNow() || !this.graph || !this.ctx || this.isFadingOut) return;
      this.triggerPluckEvent();
      this.scheduleNextPluck();
    }, waitMs);
  }

  private triggerPluckEvent(): void {
    if (!this.ctx || !this.graph) return;

    const useChord = Math.random() < 0.45;
    if (useChord) {
      let chordIdx = Math.floor(Math.random() * SPARSE_CHORDS.length);
      if (chordIdx === this.lastMotifIndex && SPARSE_CHORDS.length > 1) {
        chordIdx = (chordIdx + 1) % SPARSE_CHORDS.length;
      }
      this.lastMotifIndex = chordIdx;
      const chord = SPARSE_CHORDS[chordIdx];
      const strumStepSec = 0.065 + Math.random() * 0.035;
      chord.forEach((freq, i) => {
        const velocity = 0.095 - i * 0.012 + Math.random() * 0.02;
        this.playPluckVoice(freq, this.ctx!.currentTime + i * strumStepSec, Math.max(0.05, velocity));
      });
    } else {
      let noteIdx = Math.floor(Math.random() * SINGLE_PLUCK_FREQS.length);
      if (noteIdx === this.lastMotifIndex && SINGLE_PLUCK_FREQS.length > 1) {
        noteIdx = (noteIdx + 2) % SINGLE_PLUCK_FREQS.length;
      }
      this.lastMotifIndex = noteIdx;
      const freq = SINGLE_PLUCK_FREQS[noteIdx];
      const velocity = 0.12 + Math.random() * 0.04;
      this.playPluckVoice(freq, this.ctx.currentTime, velocity);
    }
  }

  private playPluckVoice(freq: number, startTime: number, peakGain: number): void {
    const ctx = this.ctx;
    const graph = this.graph;
    if (!ctx || !graph) return;

    const decaySec = 3.2 + Math.random() * 1.4;
    const stopTime = startTime + decaySec + 0.1;

    // Основной тёплый тон (приглушённая гитара / Rhodes)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = "triangle";
    bodyOsc.frequency.setValueAtTime(freq, startTime);
    bodyOsc.detune.setValueAtTime((Math.random() - 0.5) * 6, startTime);

    // Мягкий обертон на октаву выше, быстро затухающий при щипке
    const overtoneOsc = ctx.createOscillator();
    overtoneOsc.type = "sine";
    overtoneOsc.frequency.setValueAtTime(freq * 2, startTime);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.18, startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.9);

    const voiceFilter = ctx.createBiquadFilter();
    voiceFilter.type = "lowpass";
    voiceFilter.frequency.setValueAtTime(1350 + Math.random() * 250, startTime);
    voiceFilter.frequency.exponentialRampToValueAtTime(320, startTime + 1.8);
    voiceFilter.Q.setValueAtTime(0.8, startTime);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, startTime);
    voiceGain.gain.linearRampToValueAtTime(peakGain, startTime + 0.035);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, startTime + decaySec);

    bodyOsc.connect(voiceFilter);
    overtoneOsc.connect(overtoneGain);
    overtoneGain.connect(voiceFilter);
    voiceFilter.connect(voiceGain);
    voiceGain.connect(graph.pluckBus);

    bodyOsc.onended = () => {
      try {
        bodyOsc.disconnect();
        overtoneOsc.disconnect();
        overtoneGain.disconnect();
        voiceFilter.disconnect();
        voiceGain.disconnect();
      } catch {
        // ignore
      }
    };

    bodyOsc.start(startTime);
    overtoneOsc.start(startTime);
    bodyOsc.stop(stopTime);
    overtoneOsc.stop(stopTime);
  }

  private teardownGraph(): void {
    this.isFadingOut = false;
    this.fadeStartVal = 0;
    this.fadeTargetVal = 0;
    this.fadeDurationSec = 0;
    const g = this.graph;
    this.graph = null;
    if (!g) return;

    if (this.ctx) {
      try {
        const now = this.ctx.currentTime;
        g.fadeGain.gain.cancelScheduledValues(now);
        g.fadeGain.gain.setValueAtTime(0, now);
      } catch {
        // ignore
      }
    }

    const stopSafely = (node: { stop: () => void }) => {
      try {
        node.stop();
      } catch {
        // ignore
      }
    };

    const disconnectSafely = (node: AudioNode) => {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    };

    stopSafely(g.droneOsc1);
    stopSafely(g.droneOsc2);
    stopSafely(g.droneLfo);
    stopSafely(g.noiseSource);

    disconnectSafely(g.droneOsc1);
    disconnectSafely(g.droneOsc2);
    disconnectSafely(g.droneLfo);
    disconnectSafely(g.droneLfoGain);
    disconnectSafely(g.droneFilter);
    disconnectSafely(g.droneGain);
    disconnectSafely(g.pluckBus);
    disconnectSafely(g.pluckDryGain);
    disconnectSafely(g.delayNode);
    disconnectSafely(g.delayFilter);
    disconnectSafely(g.delayFeedback);
    disconnectSafely(g.delayWetGain);
    disconnectSafely(g.noiseSource);
    disconnectSafely(g.noiseBandpass);
    disconnectSafely(g.noiseLowpass);
    disconnectSafely(g.noiseGain);
    disconnectSafely(g.mixBus);
    disconnectSafely(g.fadeGain);
    disconnectSafely(g.volumeGain);
    if (g.compressor) {
      disconnectSafely(g.compressor);
    }
  }

  private clearPluckTimer(): void {
    if (this.pluckTimerId !== null) {
      clearTimeout(this.pluckTimerId);
      this.pluckTimerId = null;
    }
  }

  private clearStopTimer(): void {
    if (this.stopTimerId !== null) {
      clearTimeout(this.stopTimerId);
      this.stopTimerId = null;
    }
  }

  private clearTimers(): void {
    this.clearPluckTimer();
    this.clearStopTimer();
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
}

export const menuAmbient = new MenuAmbient();
