// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, render, cleanup } from '@testing-library/react';
import { useIdleTimer } from '../../hooks/useIdleTimer';
import { useSpatialNavigation } from '../../hooks/useSpatialNavigation';
import { TvBoardView } from '../../components/tv/TvBoardView';
import { createInitialState } from '../gameLogic';
import { playHoverSound, playClickSound, _resetAudioContextForTesting } from '../tvAudio';

describe('Memory & Teardown Audit (Phase 6)', () => {
  let addEventListenerSpy: any;
  let removeEventListenerSpy: any;
  let docAddEventListenerSpy: any;
  let docRemoveEventListenerSpy: any;

  beforeEach(() => {
    vi.clearAllMocks();
    addEventListenerSpy = vi.spyOn(window, 'addEventListener');
    removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
    docAddEventListenerSpy = vi.spyOn(document, 'addEventListener');
    docRemoveEventListenerSpy = vi.spyOn(document, 'removeEventListener');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('useIdleTimer: attaches events on mount and removes all matching listeners on unmount', () => {
    const { unmount } = renderHook(() => useIdleTimer({ timeoutMs: 1000 }));

    expect(addEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), { passive: true });
    expect(addEventListenerSpy).toHaveBeenCalledWith('mousemove', expect.any(Function), { passive: true });
    expect(addEventListenerSpy).toHaveBeenCalledWith('touchstart', expect.any(Function), { passive: true });

    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith('mousemove', expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith('touchstart', expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith('wheel', expect.any(Function));
    expect(removeEventListenerSpy).toHaveBeenCalledWith('pointerdown', expect.any(Function));
  });

  it('useSpatialNavigation: removes keydown listener with useCapture on unmount or disable', () => {
    const { unmount } = renderHook(() => useSpatialNavigation());

    expect(addEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), true);

    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function), true);
  });

  it('TvBoardView: removes window keydown and document backbutton listeners on unmount', () => {
    const mockState = createInitialState('MANIAC_VS_OPERATIVE', 'ONLINE', 'KILLER', 2, 3, 16, 'Игрок 2');
    const { unmount } = render(
      <TvBoardView
        gameState={mockState}
        secondsLeft={60}
      />
    );

    expect(addEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(docAddEventListenerSpy).toHaveBeenCalledWith('backbutton', expect.any(Function));

    unmount();

    expect(removeEventListenerSpy).toHaveBeenCalledWith('keydown', expect.any(Function));
    expect(docRemoveEventListenerSpy).toHaveBeenCalledWith('backbutton', expect.any(Function));
  });

  it('tvAudio: calls play safely with lazy SoundController AudioContext without procedural oscillators', () => {
    _resetAudioContextForTesting();

    let constructorCallCount = 0;
    const createOscillatorSpy = vi.fn();
    const MockAudioContext = vi.fn().mockImplementation(() => {
      constructorCallCount++;
      return {
        currentTime: 0,
        state: 'running',
        destination: {},
        createOscillator: createOscillatorSpy,
        createGain: vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn() })),
        createBufferSource: vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() })),
        decodeAudioData: vi.fn().mockResolvedValue({}),
        resume: vi.fn().mockResolvedValue(undefined),
      };
    });

    (window as any).AudioContext = MockAudioContext;
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
    } as unknown as Response);

    // Вызываем звуки 20 раз подряд — play() должен отрабатывать безопасно без исключений
    expect(() => {
      for (let i = 0; i < 10; i++) {
        playHoverSound();
        playClickSound();
      }
    }).not.toThrow();

    // Проверяем ленивую инициализацию (не более одного общего AudioContext) и отсутствие процедурного синтеза
    expect(constructorCallCount).toBeLessThanOrEqual(1);
    expect(createOscillatorSpy).not.toHaveBeenCalled();
  });
});
