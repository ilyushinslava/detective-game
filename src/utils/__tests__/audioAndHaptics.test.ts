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
    it("повторяет resume после прерывания, возврата на страницу и жеста", async () => {
      const manager = soundManager as any;
      const previous = manager.ctx;
      const warmedUp = manager.warmedUp;
      const ctx = {
        state: "running",
        onstatechange: () => {},
        resume: vi.fn().mockRejectedValue(new Error("gesture required")),
      };
      vi.stubGlobal("AudioContext", class { constructor() { return ctx; } });
      try {
        manager.warmedUp = true;
        manager.ctx = null;
        soundManager.unlockAudioContext();
        ctx.state = "interrupted";
        ctx.onstatechange();
        await vi.waitFor(() => expect(manager.resumePending).toBe(false));
        expect(ctx.resume).toHaveBeenCalledTimes(1);
        for (const [target, event] of [
          [document, "visibilitychange"], [window, "pageshow"], [window, "pointerdown"],
        ] as const) {
          ctx.resume.mockClear();
          target.dispatchEvent(new Event(event));
          expect(ctx.resume).toHaveBeenCalledTimes(1);
          await vi.waitFor(() => expect(manager.resumePending).toBe(false));
        }
        ctx.state = "running";
        ctx.onstatechange();
        expect(manager.unlockHandler).toBeNull();
      } finally {
        manager.ctx = previous;
        manager.warmedUp = warmedUp;
        manager.addUnlockListeners();
        vi.unstubAllGlobals();
      }
    });

    it.each(["stopJingles", "stopAll"] as const)("%s продолжает остановку после InvalidStateError", (method) => {
      const manager = soundManager as any;
      const sources = [true, true, false].map((jingle) => {
        const source = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
        manager.startSource({}, source, jingle);
        return source;
      });
      sources[0].stop.mockImplementation(() => { throw new DOMException("", "InvalidStateError"); });
      try {
        soundManager[method]();
        expect(sources[0].disconnect).toHaveBeenCalledOnce();
        expect(sources[1].stop).toHaveBeenCalledOnce();
        expect(sources[2].stop).toHaveBeenCalledTimes(method === "stopAll" ? 1 : 0);
      } finally {
        soundManager.stopAll();
      }
    });

    it("фильтрует тихий тик по SFX, громкости и интервалу 85 мс", () => {
      const start = vi.fn();
      const ramp = vi.fn();
      const manager = soundManager as any;
      const previous = manager.ctx;
      const enabled = manager.isSfxEnabled;
      const now = vi.spyOn(Date, "now").mockReturnValue(1000);
      manager.ctx = {
        state: "running", currentTime: 0,
        createOscillator: () => ({ frequency: { setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn() }),
        createGain: () => ({ connect: vi.fn(), disconnect: vi.fn(), gain: {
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
        soundManager.stopAll();
        manager.ctx = previous;
        manager.isSfxEnabled = enabled;
        manager.lastPlayTime.delete("tensionTick");
        now.mockRestore();
      }
    });

    it("воспроизводит все типы эффектов без ошибок", () => {
      const soundTypes = [
        "splash", "slide", "kill", "disguise", "radar",
        "arrest", "error", "deny", "click", "confirm", "tapMenu", "impact", "win", "lose", "patrol", "steal"
      ] as const;

      soundTypes.forEach((type) => {
        expect(() => soundManager.play(type)).not.toThrow();
      });
    });

    it("сохраняет SFX после перезагрузки и не запускает музыку даже со старой настройкой", async () => {
      localStorage.setItem("crime_city_ambient", "true");
      vi.resetModules();
      const first = (await import("../audio")).soundManager;
      first.playAmbient();
      first.startTvAmbient();
      expect(first.toggleSfx()).toBe(false);
      expect(localStorage.getItem("crime_city_sfx")).toBe("false");
      vi.resetModules();
      const restored = (await import("../audio")).soundManager;
      expect(restored.getMuted()).toBe(true);
      restored.play("win");
      expect(restored.toggleMute()).toBe(false);
      expect(localStorage.getItem("crime_city_sfx")).toBe("true");
      restored.toggleAmbient();
      restored.toggleAmbient();
      expect(restored.isTvAmbientActive()).toBe(false);
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    });

    it("startMorseTone и stopMorseTone управляют непрерывным осциллятором без вызова confirm", () => {
      const manager = soundManager as any;
      const previous = manager.ctx;
      const enabled = manager.isSfxEnabled;
      const playSpy = vi.spyOn(soundManager, "play").mockImplementation(() => {});

      const oscStart = vi.fn();
      const oscStop = vi.fn();
      const oscDisconnect = vi.fn();
      const setFreq = vi.fn();
      const gainSet = vi.fn();
      const gainRamp = vi.fn();
      const gainCancel = vi.fn();
      const gainDisconnect = vi.fn();

      manager.isSfxEnabled = true;
      manager.ctx = {
        state: "running",
        currentTime: 1,
        destination: {},
        resume: vi.fn().mockResolvedValue(undefined),
        createOscillator: () => ({
          type: "sine",
          frequency: { setValueAtTime: setFreq },
          connect: vi.fn(),
          disconnect: oscDisconnect,
          start: oscStart,
          stop: oscStop,
          onended: null as null | (() => void),
        }),
        createGain: () => ({
          connect: vi.fn(),
          disconnect: gainDisconnect,
          gain: {
            value: 0.18,
            setValueAtTime: gainSet,
            linearRampToValueAtTime: gainRamp,
            cancelScheduledValues: gainCancel,
          },
        }),
      };

      try {
        soundManager.startMorseTone(700);
        expect(playSpy).not.toHaveBeenCalled();
        expect(setFreq).toHaveBeenCalledWith(700, 1);
        expect(oscStart).toHaveBeenCalledWith(1);
        expect(oscStop).not.toHaveBeenCalled();

        soundManager.stopMorseTone();
        expect(gainCancel).toHaveBeenCalledWith(1);
        expect(gainRamp).toHaveBeenCalledWith(0, 1.015);
        expect(oscStop).toHaveBeenCalledWith(1.02);
      } finally {
        soundManager.stopMorseTone();
        manager.ctx = previous;
        manager.isSfxEnabled = enabled;
        playSpy.mockRestore();
      }
    });

    it("startMorseTone не запускается, если SFX отключен", () => {
      if (soundManager.getSfxEnabled()) {
        soundManager.toggleSfx();
      }
      expect(soundManager.getSfxEnabled()).toBe(false);
      const manager = soundManager as any;
      const previous = manager.ctx;
      const createOsc = vi.fn();
      manager.ctx = { state: "running", createOscillator: createOsc, createGain: vi.fn() };
      const playSpy = vi.spyOn(soundManager, "play").mockImplementation(() => {});
      try {
        soundManager.startMorseTone(700);
        expect(playSpy).not.toHaveBeenCalled();
        expect(createOsc).not.toHaveBeenCalled();
      } finally {
        manager.ctx = previous;
        soundManager.toggleSfx(); // возвращаем в исходное
        playSpy.mockRestore();
      }
    });

    it("накладывает эффекты, фильтрует повторы до 85 мс и отключает только завершённые узлы", () => {
      const manager = soundManager as any;
      soundManager.stopAll();
      manager.lastPlayTime.clear();
      const node = () => ({
        connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(),
        gain: { value: 0 }, onended: null as null | (() => void),
      });
      const sources = [node(), node(), node()];
      const gains = [node(), node(), node()];
      let count = 0;
      const previous = manager.ctx;
      const now = vi.spyOn(Date, "now").mockReturnValue(1000);
      const cache = vi.spyOn(manager.bufferCache, "get").mockReturnValue({});
      manager.ctx = {
        state: "running",
        createBufferSource: () => sources[count],
        createGain: () => gains[count++],
      };
      try {
        soundManager.play("confirm");
        soundManager.play("win");
        now.mockReturnValue(1084);
        for (let i = 0; i < 100; i++) soundManager.play("confirm");
        expect(count).toBe(2);
        now.mockReturnValue(1085);
        soundManager.play("confirm");
        expect(count).toBe(3);
        sources.forEach((source, i) => {
          expect(source.start).toHaveBeenCalledOnce();
          expect(source.connect).toHaveBeenCalledWith(gains[i]);
          expect(source.stop).not.toHaveBeenCalled();
          expect(source.disconnect).not.toHaveBeenCalled();
        });
        sources[0].onended!();
        expect(sources[0].disconnect).toHaveBeenCalledOnce();
        expect(gains[0].disconnect).toHaveBeenCalledOnce();
        soundManager.stopJingles();
        expect(sources[1].stop).toHaveBeenCalledOnce();
        expect(sources[2].stop).not.toHaveBeenCalled();
        soundManager.toggleSfx();
        expect(sources[2].stop).toHaveBeenCalledOnce();
        expect(sources[0].stop).not.toHaveBeenCalled();
        expect(manager.active.size).toBe(0);
      } finally {
        if (!soundManager.getSfxEnabled()) soundManager.toggleSfx();
        soundManager.stopAll();
        manager.ctx = previous;
        cache.mockRestore();
        now.mockRestore();
      }
    });

    it("не возвращает отложенный эффект после выключения и включения звука", async () => {
      const manager = soundManager as any;
      const previous = manager.ctx;
      const createBufferSource = vi.fn();
      manager.ctx = { state: "running", createBufferSource };
      const decode = vi.spyOn(manager, "fetchAndDecode").mockResolvedValue({});
      try {
        manager.lastPlayTime.clear();
        soundManager.play("win");
        expect(decode).toHaveBeenCalledOnce();
        soundManager.toggleSfx();
        soundManager.toggleSfx();
        await Promise.resolve();
        expect(createBufferSource).not.toHaveBeenCalled();
        expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
      } finally {
        decode.mockRestore();
        manager.ctx = previous;
      }
    });

    it("HTMLAudio не обрывает предыдущий эффект и подавляет сетевое эхо один раз", () => {
      const manager = soundManager as any;
      manager.lastPlayTime.clear();
      soundManager.suppressNextEcho("slide");
      soundManager.play("slide");
      expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
      soundManager.play("slide");
      soundManager.play("radar");
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2);
      expect(HTMLMediaElement.prototype.pause).not.toHaveBeenCalled();
      const [first, second] = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts as HTMLAudioElement[];
      first.onended!(new Event("ended"));
      second.onerror!(new Event("error"));
      expect(manager.active.size).toBe(0);
    });

    it("при скрытии вкладки (visibilitychange -> hidden) останавливает джинглы, тон Морзе и переводит ctx в suspend", () => {
      const manager = soundManager as any;
      const previous = manager.ctx;
      const suspend = vi.fn().mockResolvedValue(undefined);
      const jingleSource = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
      const morseStop = vi.fn();
      const hiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
      manager.ctx = { state: "running", currentTime: 0, suspend };
      manager.startSource({}, jingleSource, true);
      manager.morseOsc = { stop: morseStop, disconnect: vi.fn() };
      manager.morseGain = { disconnect: vi.fn(), gain: { value: 0.18, cancelScheduledValues: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() } };
      try {
        Object.defineProperty(document, "hidden", { value: true, configurable: true });
        document.dispatchEvent(new Event("visibilitychange"));
        expect(jingleSource.stop).toHaveBeenCalledOnce();
        expect(morseStop).toHaveBeenCalledOnce();
        expect(suspend).toHaveBeenCalledOnce();
      } finally {
        if (hiddenDesc) {
          Object.defineProperty(document, "hidden", hiddenDesc);
        } else {
          Object.defineProperty(document, "hidden", { value: false, configurable: true });
        }
        soundManager.stopAll();
        manager.ctx = previous;
      }
    });

    it("применяет cooldown 110 мс для игровых SFX и ограничивает одновременное проигрывание одного эффекта", () => {
      const manager = soundManager as any;
      soundManager.stopAll();
      manager.lastPlayTime.clear();

      const makeGain = () => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
        gain: {
          value: 0.75,
          cancelScheduledValues: vi.fn(),
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
        },
      });
      const makeSource = () => ({
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as null | (() => void),
      });

      const sources = [makeSource(), makeSource()];
      const gains = [makeGain(), makeGain()];
      let idx = 0;

      const previous = manager.ctx;
      const now = vi.spyOn(Date, "now").mockReturnValue(2000);
      const cache = vi.spyOn(manager.bufferCache, "get").mockReturnValue({});
      manager.ctx = {
        state: "running",
        currentTime: 5,
        destination: {},
        createBufferSource: () => sources[idx],
        createGain: () => gains[idx++],
      };

      try {
        soundManager.play("kill");
        expect(idx).toBe(1);

        // Внутри cooldown 110 мс повторный kill отфильтровывается
        now.mockReturnValue(2109);
        soundManager.play("kill");
        expect(idx).toBe(1);

        // После 110 мс запускается новый kill, а предыдущий плавно затухает и останавливается
        now.mockReturnValue(2110);
        soundManager.play("kill");
        expect(idx).toBe(2);
        expect(gains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.0001, expect.closeTo(5.018, 3));
        expect(sources[0].stop).toHaveBeenCalledWith(expect.closeTo(5.022, 3));
        expect(sources[1].start).toHaveBeenCalledOnce();
      } finally {
        soundManager.stopAll();
        manager.ctx = previous;
        cache.mockRestore();
        now.mockRestore();
      }
    });

    it("маршрутизирует SFX через мастер-шину с DynamicsCompressorNode для защиты от клиппинга", () => {
      const manager = soundManager as any;
      soundManager.stopAll();
      manager.lastPlayTime.clear();

      const compressor = {
        threshold: { setValueAtTime: vi.fn() },
        knee: { setValueAtTime: vi.fn() },
        ratio: { setValueAtTime: vi.fn() },
        attack: { setValueAtTime: vi.fn() },
        release: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
      };
      const masterGain = {
        gain: { value: 1, setValueAtTime: vi.fn() },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      const sfxGain = {
        gain: { value: 0 },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      const source = {
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null as null | (() => void),
      };

      const previous = manager.ctx;
      const prevBusCtx = manager.masterBusCtx;
      const prevBusInput = manager.masterBusInput;
      const cache = vi.spyOn(manager.bufferCache, "get").mockReturnValue({});
      let gainCalls = 0;

      const destination = { id: "dest" };
      manager.ctx = {
        state: "running",
        currentTime: 1,
        destination,
        createDynamicsCompressor: vi.fn(() => compressor),
        createGain: vi.fn(() => (gainCalls++ === 0 ? sfxGain : masterGain)),
        createBufferSource: vi.fn(() => source),
      };

      try {
        soundManager.play("arrest");
        expect(masterGain.connect).toHaveBeenCalledWith(compressor);
        expect(compressor.connect).toHaveBeenCalledWith(destination);
        expect(sfxGain.connect).toHaveBeenCalledWith(masterGain);
      } finally {
        soundManager.stopAll();
        manager.ctx = previous;
        manager.masterBusCtx = prevBusCtx;
        manager.masterBusInput = prevBusInput;
        cache.mockRestore();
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
      const prevUa = navigator.userAgent;
      vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(false);
      Object.defineProperty(navigator, "userAgent", {
        value: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
        writable: true,
        configurable: true,
      });
      Object.defineProperty(navigator, "vibrate", {
        value: undefined,
        writable: true,
        configurable: true,
      });

      try {
        setHapticsEnabled(true);
        expect(() => {
          triggerHaptic("light");
          triggerHaptic("medium");
          triggerHaptic("heavy");
        }).not.toThrow();

        const tickInput = document.getElementById("haptic-tick-input");
        expect(tickInput).not.toBeNull();
        expect(tickInput?.getAttribute("role")).toBe("switch");
      } finally {
        Object.defineProperty(navigator, "userAgent", {
          value: prevUa,
          writable: true,
          configurable: true,
        });
      }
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
