// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { soundManager } from "../audio";
import {
  triggerHaptic,
  setHapticsEnabled,
  getHapticsEnabled,
  hapticImpactLight,
  hapticImpactMedium,
  hapticSuccess,
  hapticError,
} from "../haptics";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

vi.mock("@capacitor/haptics", () => ({
  Haptics: {
    impact: vi.fn().mockResolvedValue(undefined),
    notification: vi.fn().mockResolvedValue(undefined),
    vibrate: vi.fn().mockResolvedValue(undefined),
  },
  ImpactStyle: {
    Heavy: "HEAVY",
    Medium: "MEDIUM",
    Light: "LIGHT",
  },
  NotificationType: {
    Success: "SUCCESS",
    Warning: "WARNING",
    Error: "ERROR",
  },
}));

describe("Звуковая система и тактильный отклик (audioAndHaptics)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.HTMLMediaElement.prototype.play = vi.fn().mockImplementation(() => Promise.resolve());
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.load = vi.fn();
  });

  describe("soundManager", () => {
    it("фильтрует тихий тик по SFX, громкости и интервалу 85 мс", () => {
      const start = vi.fn();
      const ramp = vi.fn();
      const manager = soundManager as any;
      const previous = manager.ctx;
      const enabled = manager.isSfxEnabled;
      const now = vi.spyOn(Date, "now").mockReturnValue(1000);
      manager.ctx = {
        state: "running", currentTime: 0,
        createOscillator: () => ({ frequency: { setValueAtTime: vi.fn() }, connect: vi.fn(), start, stop: vi.fn() }),
        createGain: () => ({ connect: vi.fn(), gain: {
          setValueAtTime: vi.fn(), linearRampToValueAtTime: ramp, exponentialRampToValueAtTime: vi.fn(),
        } }),
      };
      try {
        manager.isSfxEnabled = false;
        soundManager.playTensionTick(5);
        manager.isSfxEnabled = true;
        soundManager.playTensionTick(5, 0);
        expect(start).not.toHaveBeenCalled();
        soundManager.playTensionTick(5, 0.5);
        expect(ramp).toHaveBeenCalledWith(0.0225, 0.006);
        now.mockReturnValue(1084);
        soundManager.playTensionTick(5);
        expect(start).toHaveBeenCalledTimes(1);
        now.mockReturnValue(1085);
        soundManager.playTensionTick(5);
        expect(start).toHaveBeenCalledTimes(2);
      } finally {
        manager.ctx = previous;
        manager.isSfxEnabled = enabled;
        manager.lastPlayTime.delete("tensionTick");
        now.mockRestore();
      }
    });

    it("Воспроизводит все 11 ключевых звуковых типов без ошибок", () => {
      const soundTypes = [
        "splash", "slide", "kill", "disguise", "radar",
        "arrest", "error", "deny", "click", "confirm", "tapMenu", "impact", "gameStart", "win", "lose"
      ] as const;

      soundTypes.forEach((type) => {
        expect(() => soundManager.play(type)).not.toThrow();
      });
    });

    it("Переключение SFX и эмбиента корректно меняет флаги", () => {
      const initialSfx = soundManager.getSfxEnabled();
      const toggledSfx = soundManager.toggleSfx();
      expect(toggledSfx).toBe(!initialSfx);
      expect(soundManager.getSfxEnabled()).toBe(!initialSfx);

      const initialAmbient = soundManager.getAmbientEnabled();
      const toggledAmbient = soundManager.toggleAmbient();
      expect(toggledAmbient).toBe(!initialAmbient);
    });

    it("startMorseTone и stopMorseTone управляют воспроизведением сигнала Морзе", () => {
      (soundManager as any).isSfxEnabled = true;
      const playSpy = vi.spyOn(soundManager, "play").mockImplementation(() => {});

      soundManager.startMorseTone(700);
      expect(playSpy).toHaveBeenCalledWith("confirm", 0.4);

      expect(() => soundManager.stopMorseTone()).not.toThrow();
      playSpy.mockRestore();
    });

    it("startMorseTone не запускается, если SFX отключен", () => {
      if (soundManager.getSfxEnabled()) {
        soundManager.toggleSfx();
      }
      expect(soundManager.getSfxEnabled()).toBe(false);
      const playSpy = vi.spyOn(soundManager, "play").mockImplementation(() => {});
      soundManager.startMorseTone(700);
      expect(playSpy).not.toHaveBeenCalled();
      soundManager.toggleSfx(); // возвращаем в исходное
      playSpy.mockRestore();
    });

    it("startTvAmbient и stopTvAmbient управляют воспроизведением нео-нуарного эмбиента через аудиосэмплы", () => {
      (soundManager as any).isAmbientEnabled = true;
      const playAmbientSpy = vi.spyOn(soundManager, "playAmbient").mockImplementation(() => {});
      const stopAmbientSpy = vi.spyOn(soundManager, "stopAmbient").mockImplementation(() => {});

      // 1. Запуск ТВ-эмбиента
      soundManager.startTvAmbient(0.16);
      expect(playAmbientSpy).toHaveBeenCalledWith(0.16);

      // 2. Остановка ТВ-эмбиента
      soundManager.stopTvAmbient();
      expect(stopAmbientSpy).toHaveBeenCalled();

      // 3. Повторный вызов stopTvAmbient безопасен
      expect(() => soundManager.stopTvAmbient()).not.toThrow();

      // 4. Не запускается при выключенном эмбиенте
      (soundManager as any).isAmbientEnabled = false;
      playAmbientSpy.mockClear();
      soundManager.startTvAmbient(0.16);
      expect(playAmbientSpy).not.toHaveBeenCalled();
      (soundManager as any).isAmbientEnabled = true;

      playAmbientSpy.mockRestore();
      stopAmbientSpy.mockRestore();
    });

    it("Singleton BGM: повторный запуск того же эмбиента не плодит второй поток, а смена трека или остановка сбрасывает предыдущий", () => {
      soundManager.stopAll();
      (soundManager as any).isAmbientEnabled = true;
      (soundManager as any).ambientAudio = null;
      (soundManager as any).currentAmbientSrc = null;

      const createdAudios: Array<{
        src: string;
        paused: boolean;
        currentTime: number;
        volume: number;
        loop: boolean;
        play: ReturnType<typeof vi.fn>;
        pause: ReturnType<typeof vi.fn>;
      }> = [];

      const OriginalAudio = globalThis.Audio;
      class MockTrackAudio {
        public src: string;
        public paused = true;
        public currentTime = 0;
        public volume = 1;
        public loop = false;
        public preload = "none";
        public play = vi.fn(() => {
          this.paused = false;
          return Promise.resolve();
        });
        public pause = vi.fn(() => {
          this.paused = true;
        });
        constructor(src = "") {
          this.src = src;
          createdAudios.push(this);
        }
      }
      (globalThis as any).Audio = MockTrackAudio;

      try {
        // 1. Первый старт фонового трека
        soundManager.playAmbient(0.2, "ambient.mp3");
        expect(createdAudios).toHaveLength(1);
        expect(createdAudios[0].play).toHaveBeenCalledTimes(1);
        expect(createdAudios[0].paused).toBe(false);

        // 2. Повторный вызов того же трека во время проигрывания НЕ вызывает второй play() и НЕ создаёт второй Audio
        createdAudios[0].currentTime = 14.5;
        soundManager.playAmbient(0.32, "ambient.mp3");
        expect(createdAudios).toHaveLength(1);
        expect(createdAudios[0].play).toHaveBeenCalledTimes(1);
        expect(createdAudios[0].volume).toBeCloseTo(0.32);
        expect(createdAudios[0].currentTime).toBe(14.5);

        // 3. Запуск другого фонового трека гарантированно останавливает и сбрасывает первый до старта нового
        soundManager.playAmbient(0.18, "game-start.mp3");
        expect(createdAudios).toHaveLength(2);
        expect(createdAudios[0].pause).toHaveBeenCalledTimes(1);
        expect(createdAudios[0].currentTime).toBe(0);
        expect(createdAudios[1].play).toHaveBeenCalledTimes(1);

        // 4. Выход из режима (stopAmbient) глушит и сбрасывает активный трек
        createdAudios[1].currentTime = 8.2;
        soundManager.stopAmbient();
        expect(createdAudios[1].pause).toHaveBeenCalledTimes(1);
        expect(createdAudios[1].currentTime).toBe(0);

        // 5. toggleAmbient OFF -> ON вне активной сессии лобби НЕ запускает фантомный эмбиент в матче/обучении
        soundManager.toggleAmbient(); // OFF
        soundManager.toggleAmbient(); // ON (сессия закрыта через stopAmbient)
        expect(createdAudios[1].play).toHaveBeenCalledTimes(1);
      } finally {
        soundManager.stopAll();
        (soundManager as any).ambientAudio = null;
        (soundManager as any).currentAmbientSrc = null;
        (globalThis as any).Audio = OriginalAudio;
      }
    });

    it("Singleton-канал джинглов и анти-дубль SFX: длинные треки (win/lose) не накладываются в 2 потока, а спам SFX дебаунсится", () => {
      const realDateNow = Date.now;
      let now = 2_000_000;
      Date.now = vi.fn(() => now);

      const createdAudios: Array<{
        src: string;
        paused: boolean;
        currentTime: number;
        volume: number;
        play: ReturnType<typeof vi.fn>;
        pause: ReturnType<typeof vi.fn>;
      }> = [];

      const OriginalAudio = globalThis.Audio;
      class MockSfxAudio {
        public src: string;
        public paused = true;
        public currentTime = 0;
        public volume = 1;
        public preload = "none";
        public play = vi.fn(() => {
          this.paused = false;
          return Promise.resolve();
        });
        public pause = vi.fn(() => {
          this.paused = true;
        });
        constructor(src = "") {
          this.src = src;
          createdAudios.push(this);
        }
      }

      (soundManager as any).isSfxEnabled = true;
      (soundManager as any).audioPool.clear();
      (soundManager as any).poolIndex.clear();
      (soundManager as any).lastPlayTime.clear();
      (soundManager as any).bufferCache.clear();
      (globalThis as any).Audio = MockSfxAudio;

      try {
        // 1. Повторный триггер win в пределах 600 мс (например, победа + тост достижения) подавляется
        soundManager.play("win");
        const winAudiosAfterFirst = createdAudios.filter((a) => a.src.includes("win.mp3"));
        expect(winAudiosAfterFirst).toHaveLength(1);
        expect(winAudiosAfterFirst[0].play).toHaveBeenCalledTimes(1);

        now += 150;
        soundManager.play("win");
        expect(createdAudios.filter((a) => a.src.includes("win.mp3"))).toHaveLength(1);
        expect(winAudiosAfterFirst[0].play).toHaveBeenCalledTimes(1);

        // 2. Даже после истечения окна (например, повторное прохождение урока) пул win.mp3 строго размера 1,
        //    предыдущий поток останавливается и сбрасывается без второго накладывающегося элемента
        winAudiosAfterFirst[0].currentTime = 9.4;
        now += 1000;
        soundManager.play("win");
        expect(createdAudios.filter((a) => a.src.includes("win.mp3"))).toHaveLength(1);
        expect(winAudiosAfterFirst[0].pause).toHaveBeenCalled();
        expect(winAudiosAfterFirst[0].play).toHaveBeenCalledTimes(2);

        // 3. stopJingles() при выходе из обучения / реванше гарантированно глушит длинный трек
        winAudiosAfterFirst[0].currentTime = 5.0;
        soundManager.stopJingles();
        expect(winAudiosAfterFirst[0].paused).toBe(true);
        expect(winAudiosAfterFirst[0].currentTime).toBe(0);

        // 4. Анти-дубль одинаковых SFX в коротком окне (80–140 мс) и подавление сетевого эха STATE_SYNC
        now += 500;
        soundManager.play("confirm");
        const confirmAudio = createdAudios.find((a) => a.src.includes("confirm.mp3"))!;
        expect(confirmAudio.play).toHaveBeenCalledTimes(1);

        now += 60; // Повторный пакет сокета через 60 мс
        soundManager.play("confirm");
        expect(confirmAudio.play).toHaveBeenCalledTimes(1);

        now += 300;
        soundManager.play("slide");
        soundManager.suppressNextEcho("slide");
        const slidePlaysBeforeEcho = createdAudios
          .filter((a) => a.src.includes("slide-"))
          .reduce((acc, a) => acc + a.play.mock.calls.length, 0);
        expect(slidePlaysBeforeEcho).toBe(1);

        now += 450; // Пришёл STATE_SYNC от сервера через 450 мс — эхо подавлено
        soundManager.play("slide");
        const slidePlaysAfterEcho = createdAudios
          .filter((a) => a.src.includes("slide-"))
          .reduce((acc, a) => acc + a.play.mock.calls.length, 0);
        expect(slidePlaysAfterEcho).toBe(1);

        const playing = () => createdAudios.filter((audio) => !audio.paused);
        now += 500;
        soundManager.play("win");
        soundManager.play("radar");
        expect(playing().map(a => a.src)).toEqual([expect.stringContaining("radar-")]);
        now += 150;
        soundManager.play("click");
        now += 20;
        soundManager.play("tapMenu");
        expect(playing().map(a => a.src)).toEqual([expect.stringContaining("click.mp3")]);
        for (let i = 0; i < 3; i++) {
          expect(soundManager.toggleSfx()).toBe(false);
          soundManager.play("arrest");
          expect(playing()).toHaveLength(0);
          expect(soundManager.toggleSfx()).toBe(true);
          soundManager.play("tapMenu");
          expect(playing()).toHaveLength(0);
        }
        now += 90;
        soundManager.play("tapMenu");
        expect(playing()).toHaveLength(1);
      } finally {
        soundManager.stopAll();
        (soundManager as any).audioPool.clear();
        (soundManager as any).poolIndex.clear();
        (soundManager as any).lastPlayTime.clear();
        Date.now = realDateNow;
        (globalThis as any).Audio = OriginalAudio;
      }
    });
  });

  describe("triggerHaptic", () => {
    it("При доступности Capacitor Haptics вызывает нативные методы плагина", async () => {
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
      (Haptics.impact as any).mockClear();
      (Haptics.notification as any).mockClear();

      setHapticsEnabled(true);

      triggerHaptic("light");
      expect(Haptics.impact).toHaveBeenCalledWith({ style: ImpactStyle.Light });

      triggerHaptic("medium");
      expect(Haptics.impact).toHaveBeenCalledWith({ style: ImpactStyle.Medium });

      triggerHaptic("heavy");
      expect(Haptics.impact).toHaveBeenCalledWith({ style: ImpactStyle.Heavy });

      triggerHaptic("success");
      expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Success });

      triggerHaptic("error");
      expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Error });

      triggerHaptic("turn");
      expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Warning });
    });

    it("Семантические хелперы hapticImpactLight, hapticSuccess, hapticError вызывают правильные события", () => {
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
      (Haptics.impact as any).mockClear();
      (Haptics.notification as any).mockClear();

      setHapticsEnabled(true);

      hapticImpactLight();
      expect(Haptics.impact).toHaveBeenCalledWith({ style: ImpactStyle.Light });

      hapticImpactMedium();
      expect(Haptics.impact).toHaveBeenCalledWith({ style: ImpactStyle.Medium });

      hapticSuccess();
      expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Success });

      hapticError();
      expect(Haptics.notification).toHaveBeenCalledWith({ type: NotificationType.Error });
    });

    it("При недоступности Capacitor Haptics вызывает navigator.vibrate с правильными таймингами", () => {
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(false);

      const vibrateMock = vi.fn();
      Object.defineProperty(navigator, "vibrate", {
        value: vibrateMock,
        writable: true,
        configurable: true,
      });

      setHapticsEnabled(true);
      expect(getHapticsEnabled()).toBe(true);

      triggerHaptic("light");
      expect(vibrateMock).toHaveBeenCalledWith(15);

      triggerHaptic("medium");
      expect(vibrateMock).toHaveBeenCalledWith([40, 30, 40]);

      triggerHaptic("heavy");
      expect(vibrateMock).toHaveBeenCalledWith(100);

      triggerHaptic("success");
      expect(vibrateMock).toHaveBeenCalledWith([20, 40, 20]);

      triggerHaptic("error");
      expect(vibrateMock).toHaveBeenCalledWith([40, 30, 60]);

      triggerHaptic("turn");
      expect(vibrateMock).toHaveBeenCalledWith([100, 50, 100]);
    });

    it("Не вызывает вибрацию, если тактильный отклик отключен", () => {
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(true);
      (Haptics.impact as any).mockClear();

      setHapticsEnabled(false);
      triggerHaptic("heavy");
      expect(Haptics.impact).not.toHaveBeenCalled();
    });

    it("Безопасно отрабатывает на iOS Safari при отсутствии navigator.vibrate (DEBT-05)", () => {
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(false);
      Object.defineProperty(navigator, "vibrate", {
        value: undefined,
        writable: true,
        configurable: true,
      });

      setHapticsEnabled(true);
      expect(() => {
        triggerHaptic("light");
        triggerHaptic("medium");
        triggerHaptic("heavy");
      }).not.toThrow();

      const tickInput = document.getElementById("haptic-tick-input");
      expect(tickInput).not.toBeNull();
      expect(tickInput?.getAttribute("role")).toBe("switch");
    });

    it("Перехватывает исключения NotAllowedError/SecurityError из navigator.vibrate без падения приложения", () => {
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(false);
      const failingVibrate = vi.fn().mockImplementation(() => {
        throw new Error("NotAllowedError: vibration not allowed without user gesture");
      });
      Object.defineProperty(navigator, "vibrate", {
        value: failingVibrate,
        writable: true,
        configurable: true,
      });

      setHapticsEnabled(true);
      expect(() => triggerHaptic("error")).not.toThrow();
      expect(failingVibrate).toHaveBeenCalledWith([40, 30, 60]);
    });
  });
});
