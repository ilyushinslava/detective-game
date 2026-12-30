// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MusicManager, musicManager } from "../musicManager";
import { soundManager } from "../audio";
import { safeLocalStorage } from "../storage";
import { resolveMusicScene } from "../../hooks/useMusicScene";
import { MUSIC_DEFAULTS, MUSIC_STORAGE_KEYS, MUSIC_TIMINGS } from "../../config/musicConfig";

interface MockAudioInstance {
  src: string;
  volume: number;
  loop: boolean;
  preload: string;
  paused: boolean;
  currentTime: number;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  load: ReturnType<typeof vi.fn>;
  removeAttribute: ReturnType<typeof vi.fn>;
  addEventListener: (event: string, cb: () => void) => void;
  removeEventListener: (event: string, cb: () => void) => void;
  emit: (event: string) => void;
}

function installAudioMock(playImpl?: (inst: MockAudioInstance) => Promise<void>) {
  const created: MockAudioInstance[] = [];

  class FakeAudio implements MockAudioInstance {
    src: string;
    volume = 1;
    loop = false;
    preload = "";
    paused = true;
    currentTime = 0;
    private listeners = new Map<string, Set<() => void>>();

    play = vi.fn(() => {
      if (playImpl) return playImpl(this);
      this.paused = false;
      return Promise.resolve();
    });

    pause = vi.fn(() => {
      this.paused = true;
    });

    load = vi.fn();

    removeAttribute = vi.fn((attr: string) => {
      if (attr === "src") this.src = "";
    });

    constructor(src = "") {
      this.src = src;
      created.push(this);
    }

    addEventListener(event: string, cb: () => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(cb);
    }

    removeEventListener(event: string, cb: () => void) {
      this.listeners.get(event)?.delete(cb);
    }

    emit(event: string) {
      for (const cb of [...(this.listeners.get(event) ?? [])]) cb();
    }
  }

  vi.stubGlobal("Audio", FakeAudio);
  return created;
}

describe("musicManager (Background Music Architecture)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    safeLocalStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    musicManager.clearStingers();
    musicManager.stop();
  });

  it("сохраняет независимые настройки enabled и volume в localStorage и восстанавливает их", () => {
    const first = new MusicManager({ availableFiles: [] });
    expect(first.getEnabled()).toBe(MUSIC_DEFAULTS.ENABLED);
    expect(first.getVolume()).toBe(MUSIC_DEFAULTS.VOLUME);

    expect(first.toggle()).toBe(false);
    expect(localStorage.getItem(MUSIC_STORAGE_KEYS.ENABLED)).toBe("false");
    expect(first.setVolume(0.65)).toBe(0.65);
    expect(localStorage.getItem(MUSIC_STORAGE_KEYS.VOLUME)).toBe("0.65");
    first.dispose();

    const restored = new MusicManager({ availableFiles: [] });
    expect(restored.getEnabled()).toBe(false);
    expect(restored.getVolume()).toBe(0.65);
    restored.dispose();
  });

  it("работает в режиме заглушки без создания Audio и без 404, если файлов в public/audio нет", () => {
    const created = installAudioMock();
    const mgr = new MusicManager({ availableFiles: [] });
    mgr.setScene("menu");
    mgr.setScene("match");
    expect(mgr.hasAnyTracks()).toBe(false);
    expect(created).toHaveLength(0);
    mgr.dispose();
  });

  it("выбирает .ogg fallback, если .mp3 отсутствует, и ставит loop=true для одиночного трека", () => {
    const created = installAudioMock();
    const mgr = new MusicManager({
      availableFiles: ["menu-noir-1.ogg"],
      basePath: "/detective-game",
    });

    mgr.setScene("menu");
    expect(created).toHaveLength(1);
    expect(created[0].src).toBe("/detective-game/audio/menu-noir-1.ogg");
    expect(created[0].loop).toBe(true);
    expect(created[0].play).toHaveBeenCalledOnce();
    mgr.dispose();
  });

  it("выполняет плавный crossfade (1.5–2 сек) при переходе между menu и match", () => {
    vi.useFakeTimers();
    let nowMs = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      setTimeout(() => cb(nowMs), 16) as unknown as number
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));

    const created = installAudioMock();
    const mgr = new MusicManager({
      availableFiles: ["menu-noir-1.mp3", "match-tension-1.mp3"],
      basePath: "/detective-game",
    });
    mgr.setVolume(0.5);

    mgr.setScene("menu");
    expect(created).toHaveLength(1);
    const menuAudio = created[0];

    // Завершаем fade-in меню
    nowMs += MUSIC_TIMINGS.FADE_IN_MS + 50;
    vi.advanceTimersByTime(MUSIC_TIMINGS.FADE_IN_MS + 50);
    expect(menuAudio.volume).toBeCloseTo(0.5, 2);

    // Переходим в match -> должен начаться кроссфейд (1800ms)
    expect(MUSIC_TIMINGS.CROSSFADE_MS).toBeGreaterThanOrEqual(1500);
    expect(MUSIC_TIMINGS.CROSSFADE_MS).toBeLessThanOrEqual(2000);
    mgr.setScene("match");
    expect(created).toHaveLength(2);
    const matchAudio = created[1];
    expect(matchAudio.src).toBe("/detective-game/audio/match-tension-1.mp3");

    // На середине кроссфейда оба трека звучат на ~половине целевой громкости
    nowMs += MUSIC_TIMINGS.CROSSFADE_MS / 2;
    vi.advanceTimersByTime(MUSIC_TIMINGS.CROSSFADE_MS / 2);
    expect(menuAudio.volume).toBeGreaterThan(0.1);
    expect(menuAudio.volume).toBeLessThan(0.4);
    expect(matchAudio.volume).toBeGreaterThan(0.1);

    // После завершения кроссфейда старый трек остановлен, новый на полной громкости (0.5 * 0.95)
    nowMs += MUSIC_TIMINGS.CROSSFADE_MS;
    vi.advanceTimersByTime(MUSIC_TIMINGS.CROSSFADE_MS);
    expect(menuAudio.pause).toHaveBeenCalled();
    expect(matchAudio.volume).toBeCloseTo(0.5 * 0.95, 2);

    mgr.dispose();
  });

  it("делает автоматический fade-out/ducking при запуске stinger и плавно возвращается после завершения", () => {
    vi.useFakeTimers();
    let nowMs = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => nowMs);
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) =>
      setTimeout(() => cb(nowMs), 16) as unknown as number
    );
    vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));

    const created = installAudioMock();
    const mgr = new MusicManager({
      availableFiles: ["match-tension-1.mp3"],
      basePath: "",
    });
    mgr.setVolume(0.4);
    mgr.setScene("match");

    nowMs += MUSIC_TIMINGS.FADE_IN_MS + 50;
    vi.advanceTimersByTime(MUSIC_TIMINGS.FADE_IN_MS + 50);
    expect(created[0].volume).toBeCloseTo(0.4 * 0.95, 2);

    // Старт джингла
    const token = mgr.beginStinger();
    expect(mgr.isDucked()).toBe(true);
    nowMs += MUSIC_TIMINGS.DUCK_OUT_MS + 50;
    vi.advanceTimersByTime(MUSIC_TIMINGS.DUCK_OUT_MS + 50);
    expect(mgr.getDuckFactor()).toBe(0);
    expect(created[0].volume).toBe(0);

    // Окончание джингла -> возврат громкости
    mgr.endStinger(token);
    expect(mgr.isDucked()).toBe(false);
    nowMs += MUSIC_TIMINGS.DUCK_IN_MS + 50;
    vi.advanceTimersByTime(MUSIC_TIMINGS.DUCK_IN_MS + 50);
    expect(mgr.getDuckFactor()).toBe(1);
    expect(created[0].volume).toBeCloseTo(0.4 * 0.95, 2);

    mgr.dispose();
  });

  it("soundManager автоматически вызывает ducking у musicManager при проигрывании джинглов (win/lose/splash)", () => {
    const beginSpy = vi.spyOn(musicManager, "beginStinger");
    const endSpy = vi.spyOn(musicManager, "endStinger");
    const manager = soundManager as any;
    const previousCtx = manager.ctx;

    const source = {
      start: vi.fn(),
      stop: vi.fn(),
      connect: vi.fn(),
      disconnect: vi.fn(),
      onended: null as null | (() => void),
    };
    manager.ctx = { state: "running", destination: {} };

    try {
      manager.startSource(manager.ctx, source, true);
      expect(beginSpy).toHaveBeenCalledOnce();
      const token = beginSpy.mock.results[0].value;

      source.onended!();
      expect(endSpy).toHaveBeenCalledWith(token);
    } finally {
      soundManager.stopAll();
      manager.ctx = previousCtx;
      beginSpy.mockRestore();
      endSpy.mockRestore();
    }
  });

  it("не запускает фоновую музыку автоматически на мобильном ТВ-контроллере (CONTROLLER)", () => {
    const created = installAudioMock();
    const mgr = new MusicManager({
      availableFiles: ["menu-noir-1.mp3", "match-tension-1.mp3"],
    });

    mgr.setAutoplaySuppressed(true);
    mgr.setScene("menu");
    mgr.setScene("match");
    mgr.notifyUserGesture();

    expect(created).toHaveLength(0);
    expect(
      resolveMusicScene({
        showSplash: false,
        isLobbyOpen: false,
        tvPartyState: "CONTROLLER",
        hasWinner: false,
        isControllerMode: true,
      })
    ).toBe("silent");

    mgr.dispose();
  });

  it("корректно обрабатывает запрет автозапуска браузера и стартует после первого клика без ошибок в консоли", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let allowAutoplay = false;

    const created = installAudioMock((inst) => {
      if (!allowAutoplay) {
        return Promise.reject(new DOMException("Autoplay blocked", "NotAllowedError"));
      }
      inst.paused = false;
      return Promise.resolve();
    });

    const mgr = new MusicManager({ availableFiles: ["menu-noir-1.mp3"] });
    mgr.setScene("menu");

    await vi.waitFor(() => {
      expect(mgr.isAwaitingGesture()).toBe(true);
    });
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errSpy).not.toHaveBeenCalled();
    expect(created[0].paused).toBe(true);

    // Пользователь кликает -> музыка запускается
    allowAutoplay = true;
    window.dispatchEvent(new Event("pointerdown"));

    await vi.waitFor(() => {
      expect(mgr.isAwaitingGesture()).toBe(false);
    });
    expect(created[0].paused).toBe(false);
    expect(created[0].play).toHaveBeenCalledTimes(2);

    mgr.dispose();
    warnSpy.mockRestore();
    errSpy.mockRestore();
  });

  it("ставит музыку на паузу при скрытии вкладки и возобновляет при возврате", () => {
    const created = installAudioMock();
    const hiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
    const mgr = new MusicManager({ availableFiles: ["menu-noir-1.mp3"] });
    try {
      mgr.setScene("menu");
      expect(created).toHaveLength(1);
      expect(created[0].paused).toBe(false);

      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(created[0].pause).toHaveBeenCalledOnce();
      expect(created[0].paused).toBe(true);

      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(created[0].play).toHaveBeenCalledTimes(2);
      expect(created[0].paused).toBe(false);
    } finally {
      if (hiddenDesc) {
        Object.defineProperty(document, "hidden", hiddenDesc);
      } else {
        Object.defineProperty(document, "hidden", { value: false, configurable: true });
      }
      mgr.dispose();
    }
  });

  it("корректно определяет сцены menu, match, stinger и silent через resolveMusicScene", () => {
    expect(
      resolveMusicScene({
        showSplash: true,
        isLobbyOpen: true,
        tvPartyState: "NONE",
        hasWinner: false,
        isControllerMode: false,
      })
    ).toBe("stinger");

    expect(
      resolveMusicScene({
        showSplash: false,
        isLobbyOpen: true,
        tvPartyState: "NONE",
        hasWinner: false,
        isControllerMode: false,
      })
    ).toBe("menu");

    expect(
      resolveMusicScene({
        showSplash: false,
        isLobbyOpen: false,
        tvPartyState: "NONE",
        hasWinner: false,
        isControllerMode: false,
      })
    ).toBe("match");

    expect(
      resolveMusicScene({
        showSplash: false,
        isLobbyOpen: false,
        tvPartyState: "TV_BOARD",
        hasWinner: false,
        isControllerMode: false,
      })
    ).toBe("match");

    expect(
      resolveMusicScene({
        showSplash: false,
        isLobbyOpen: false,
        tvPartyState: "NONE",
        hasWinner: true,
        isControllerMode: false,
      })
    ).toBe("stinger");
  });

  it("не запускает requestAnimationFrame при stinger/ducking, если активных треков нет, и освобождает src при остановке", () => {
    const rafSpy = vi.fn(() => 1);
    vi.stubGlobal("requestAnimationFrame", rafSpy);
    const created = installAudioMock();

    const emptyMgr = new MusicManager({ availableFiles: [] });
    emptyMgr.setScene("stinger");
    const token = emptyMgr.beginStinger();
    emptyMgr.endStinger(token);
    emptyMgr.setScene("menu");
    expect(rafSpy).not.toHaveBeenCalled();
    expect(emptyMgr.getDuckFactor()).toBe(1);
    emptyMgr.dispose();

    const activeMgr = new MusicManager({ availableFiles: ["menu-noir-1.mp3"] });
    activeMgr.setScene("menu");
    expect(created).toHaveLength(1);
    activeMgr.stop();
    expect(created[0].removeAttribute).toHaveBeenCalledWith("src");
    expect(created[0].load).toHaveBeenCalledOnce();
    activeMgr.dispose();
  });

  it("не блокирует Enter и Escape/Back на пульте при ожидании жеста автозапуска", async () => {
    const created = installAudioMock(() =>
      Promise.reject(new DOMException("Autoplay blocked", "NotAllowedError"))
    );
    const mgr = new MusicManager({ availableFiles: ["menu-noir-1.mp3"] });
    mgr.setScene("menu");

    await vi.waitFor(() => {
      expect(mgr.isAwaitingGesture()).toBe(true);
    });

    const enterEvent = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    const backEvent = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    window.dispatchEvent(enterEvent);
    window.dispatchEvent(backEvent);

    expect(enterEvent.defaultPrevented).toBe(false);
    expect(backEvent.defaultPrevented).toBe(false);
    expect(created).toHaveLength(1);
    mgr.dispose();
  });
});
