// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  MenuAmbient,
  MENU_AMBIENT_FADE_IN_SEC,
  MENU_AMBIENT_FADE_OUT_SEC,
  D_MINOR_SCALE_NOTES,
} from "../menuAmbient";

interface MockAudioParam {
  value: number;
  setValueAtTime: ReturnType<typeof vi.fn>;
  linearRampToValueAtTime: ReturnType<typeof vi.fn>;
  exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  cancelScheduledValues: ReturnType<typeof vi.fn>;
}

function createMockParam(initial = 0): MockAudioParam {
  const param: MockAudioParam = {
    value: initial,
    setValueAtTime: vi.fn((val: number) => {
      param.value = val;
    }),
    linearRampToValueAtTime: vi.fn((val: number) => {
      param.value = val;
    }),
    exponentialRampToValueAtTime: vi.fn((val: number) => {
      param.value = val;
    }),
    cancelScheduledValues: vi.fn(),
  };
  return param;
}

function createFakeAudioContext(initialState: AudioContextState = "running") {
  const oscillators: Array<{
    type: OscillatorType;
    frequency: MockAudioParam;
    detune: MockAudioParam;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
  }> = [];

  const gains: Array<{
    gain: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const filters: Array<{
    type: BiquadFilterType;
    frequency: MockAudioParam;
    Q: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const delays: Array<{
    delayTime: MockAudioParam;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const bufferSources: Array<{
    buffer: AudioBuffer | null;
    loop: boolean;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const ctx = {
    state: initialState as AudioContextState,
    currentTime: 10,
    sampleRate: 44100,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => {
      ctx.state = "running";
      return Promise.resolve();
    }),
    suspend: vi.fn(() => {
      ctx.state = "suspended";
      return Promise.resolve();
    }),
    close: vi.fn(() => {
      ctx.state = "closed";
      return Promise.resolve();
    }),
    createOscillator: vi.fn(() => {
      const osc = {
        type: "sine" as OscillatorType,
        frequency: createMockParam(440),
        detune: createMockParam(0),
        start: vi.fn(),
        stop: vi.fn(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        onended: null as (() => void) | null,
      };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => {
      const node = {
        gain: createMockParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => {
      const node = {
        type: "lowpass" as BiquadFilterType,
        frequency: createMockParam(350),
        Q: createMockParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      filters.push(node);
      return node;
    }),
    createDelay: vi.fn(() => {
      const node = {
        delayTime: createMockParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      delays.push(node);
      return node;
    }),
    createBuffer: vi.fn((_channels: number, length: number, sampleRate: number) => {
      const data = new Float32Array(length);
      return {
        length,
        sampleRate,
        numberOfChannels: 1,
        duration: length / sampleRate,
        getChannelData: () => data,
      } as unknown as AudioBuffer;
    }),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        loop: false,
        start: vi.fn(),
        stop: vi.fn(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      bufferSources.push(src);
      return src;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    raw: ctx,
    oscillators,
    gains,
    filters,
    delays,
    bufferSources,
  };
}

describe("menuAmbient (Procedural Neo-Noir Web Audio Ambient)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("уважает политику autoplay: не создаёт AudioContext до первого клика/тапа", () => {
    const createCtx = vi.fn(() => createFakeAudioContext().ctx);
    const ambient = new MenuAmbient({
      getEnabled: () => true,
      getVolume: () => 0.4,
      subscribe: () => () => {},
      createAudioContext: createCtx,
    });

    ambient.start();
    expect(ambient.isAwaitingGesture()).toBe(true);
    expect(ambient.isPlaying()).toBe(false);
    expect(createCtx).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("pointerdown"));
    expect(createCtx).toHaveBeenCalledTimes(1);
    expect(ambient.isPlaying()).toBe(true);
    expect(ambient.isAwaitingGesture()).toBe(false);

    ambient.dispose();
  });

  it("создаёт все 3 слоя звука (дрон с LFO, delay-шину щипков, розовый шум) и делает плавный fade-in 2.5 с", () => {
    const fake = createFakeAudioContext("running");
    const ambient = new MenuAmbient({
      getEnabled: () => true,
      getVolume: () => 0.5,
      subscribe: () => () => {},
      createAudioContext: () => fake.ctx,
    });

    ambient.start();
    window.dispatchEvent(new Event("click"));

    // 3 стартовых осциллятора: droneOsc1 (triangle D2), droneOsc2 (sine D2), droneLfo (sine 0.065Hz)
    expect(fake.oscillators).toHaveLength(3);
    expect(fake.oscillators[0].type).toBe("triangle");
    expect(fake.oscillators[0].frequency.value).toBe(D_MINOR_SCALE_NOTES.D2);
    expect(fake.oscillators[1].type).toBe("sine");
    expect(fake.oscillators[1].frequency.value).toBe(D_MINOR_SCALE_NOTES.D2);
    expect(fake.oscillators[2].type).toBe("sine");
    expect(fake.oscillators[2].frequency.value).toBeLessThan(0.2);

    // Delay узел для хвоста щипков
    expect(fake.delays).toHaveLength(1);

    // Зацикленный розовый шум для дождя/ленты
    expect(fake.bufferSources).toHaveLength(1);
    expect(fake.bufferSources[0].loop).toBe(true);
    expect(fake.bufferSources[0].start).toHaveBeenCalledTimes(1);

    // fadeGain (индекс 1 после mixBus) плавно выходит на 1 за 2.5 секунды
    const fadeGain = fake.gains[1];
    expect(fadeGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      1,
      fake.raw.currentTime + MENU_AMBIENT_FADE_IN_SEC
    );

    // После 3 секунд срабатывает первый щипок в ре миноре
    const oscBeforePluck = fake.oscillators.length;
    vi.advanceTimersByTime(3000);
    expect(fake.oscillators.length).toBeGreaterThan(oscBeforePluck);

    ambient.dispose();
  });

  it("выполняет плавный fade-out 1.5 с и останавливает граф при выходе из меню", () => {
    const fake = createFakeAudioContext("running");
    const ambient = new MenuAmbient({
      getEnabled: () => true,
      getVolume: () => 0.5,
      subscribe: () => () => {},
      createAudioContext: () => fake.ctx,
    });

    ambient.start();
    window.dispatchEvent(new Event("pointerdown"));
    expect(ambient.isPlaying()).toBe(true);

    ambient.stop();
    expect(ambient.isPlaying()).toBe(false);

    const fadeGain = fake.gains[1];
    expect(fadeGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0,
      fake.raw.currentTime + MENU_AMBIENT_FADE_OUT_SEC
    );

    // После завершения fade-out осцилляторы остановлены и AudioContext уходит в suspend
    vi.advanceTimersByTime(Math.ceil(MENU_AMBIENT_FADE_OUT_SEC * 1000) + 100);
    expect(fake.oscillators[0].stop).toHaveBeenCalled();
    expect(fake.bufferSources[0].stop).toHaveBeenCalled();
    expect(fake.raw.suspend).toHaveBeenCalled();

    ambient.dispose();
  });

  it("мгновенно реагирует на изменение громкости и переключение музыки", () => {
    const fake = createFakeAudioContext("running");
    let enabled = true;
    let volume = 0.35;
    let listener: (() => void) | null = null;

    const ambient = new MenuAmbient({
      getEnabled: () => enabled,
      getVolume: () => volume,
      subscribe: (cb) => {
        listener = cb;
        return () => {
          listener = null;
        };
      },
      createAudioContext: () => fake.ctx,
    });

    ambient.start();
    window.dispatchEvent(new Event("pointerdown"));

    // volumeGain — индекс 2 (mixBus=0, fadeGain=1, volumeGain=2)
    const volumeGain = fake.gains[2];
    volumeGain.gain.linearRampToValueAtTime.mockClear();

    volume = 0.8;
    listener?.();
    expect(volumeGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(0.8 * 0.85, 3),
      expect.any(Number)
    );

    // Выключение музыки запускает fade-out
    enabled = false;
    listener?.();
    expect(ambient.isPlaying()).toBe(false);

    // Повторное включение в меню возвращает fade-in
    enabled = true;
    listener?.();
    expect(ambient.isPlaying()).toBe(true);

    ambient.dispose();
  });

  it("не запускается в подавленном режиме (например, CONTROLLER)", () => {
    const createCtx = vi.fn(() => createFakeAudioContext().ctx);
    const ambient = new MenuAmbient({
      getEnabled: () => true,
      getVolume: () => 0.4,
      subscribe: () => () => {},
      createAudioContext: createCtx,
    });

    ambient.setSuppressed(true);
    ambient.start();
    window.dispatchEvent(new Event("pointerdown"));

    expect(ambient.isPlaying()).toBe(false);
    expect(createCtx).not.toHaveBeenCalled();

    ambient.dispose();
  });

  it("плавно переходит в fade-out без скачка при прерывании fade-in на полпути (защита от щелчков Chrome 79)", () => {
    const fake = createFakeAudioContext("running");
    const ambient = new MenuAmbient({
      getEnabled: () => true,
      getVolume: () => 0.5,
      subscribe: () => () => {},
      createAudioContext: () => fake.ctx,
    });

    ambient.start();
    window.dispatchEvent(new Event("pointerdown"));

    // Имитируем, что прошло ровно полпути fade-in, но в Chrome 79 fadeParam.value остался 1
    fake.raw.currentTime += MENU_AMBIENT_FADE_IN_SEC / 2;
    const fadeGain = fake.gains[1];
    fadeGain.gain.setValueAtTime.mockClear();
    fadeGain.gain.linearRampToValueAtTime.mockClear();

    ambient.stop();

    // Должен стартовать fade-out с интерполированного 0.5, а не со скачка к 1 или 0
    expect(fadeGain.gain.setValueAtTime).toHaveBeenCalledWith(
      expect.closeTo(0.5, 2),
      fake.raw.currentTime
    );
    expect(fadeGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0,
      fake.raw.currentTime + MENU_AMBIENT_FADE_OUT_SEC
    );

    ambient.dispose();
  });
});
