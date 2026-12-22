// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Capacitor } from '@capacitor/core';
import {
  triggerHaptic,
  hapticSelection,
  hapticImpactLight,
  hapticImpactMedium,
  hapticImpactHeavy,
  hapticConfirm,
  hapticSuccess,
  hapticError,
  hapticTurnStart,
  setHapticsEnabled,
  getHapticsEnabled,
  IOS_SWITCH_THROTTLE_MS,
  __resetHapticsForTests,
} from '../haptics';

vi.mock('@capacitor/haptics', () => ({
  Haptics: {
    impact: vi.fn().mockResolvedValue(undefined),
    notification: vi.fn().mockResolvedValue(undefined),
  },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
  NotificationType: { Success: 'SUCCESS', Error: 'ERROR', Warning: 'WARNING' },
}));

describe('haptics (W3C Vibration API + iOS Taptic switch fallback)', () => {
  const originalVibrate = navigator.vibrate;
  const originalUserAgent = navigator.userAgent;
  const IOS_SAFARI_UA =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

  const setUserAgent = (ua: string) => {
    Object.defineProperty(navigator, 'userAgent', {
      value: ua,
      writable: true,
      configurable: true,
    });
  };

  const cleanupIosSwitchNodes = () => {
    document.getElementById('haptic-tick-input')?.remove();
    document.getElementById('haptic-tick-label')?.remove();
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(Capacitor, 'isPluginAvailable').mockReturnValue(false);
    cleanupIosSwitchNodes();
    __resetHapticsForTests();
    setHapticsEnabled(true);
  });

  afterEach(() => {
    cleanupIosSwitchNodes();
    Object.defineProperty(navigator, 'vibrate', {
      value: originalVibrate,
      writable: true,
      configurable: true,
    });
    setUserAgent(originalUserAgent);
    setHapticsEnabled(true);
    __resetHapticsForTests();
  });

  it('вызывает navigator.vibrate с семантическими паттернами для всех хелперов', () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      writable: true,
      configurable: true,
    });

    hapticSelection();
    expect(vibrateMock).toHaveBeenLastCalledWith(10);

    hapticImpactLight();
    expect(vibrateMock).toHaveBeenLastCalledWith(15);

    hapticConfirm();
    expect(vibrateMock).toHaveBeenLastCalledWith(30);

    hapticImpactMedium();
    expect(vibrateMock).toHaveBeenLastCalledWith([40, 30, 40]);

    hapticImpactHeavy();
    expect(vibrateMock).toHaveBeenLastCalledWith(100);

    hapticSuccess();
    expect(vibrateMock).toHaveBeenLastCalledWith([20, 40, 20]);

    hapticError();
    expect(vibrateMock).toHaveBeenLastCalledWith([40, 30, 60]);

    hapticTurnStart();
    expect(vibrateMock).toHaveBeenLastCalledWith([100, 50, 100]);

    // При успешном navigator.vibrate DOM-элементы iOS fallback не создаются
    expect(document.getElementById('haptic-tick-input')).toBeNull();
    expect(document.getElementById('haptic-tick-label')).toBeNull();
  });

  it('лениво создаёт скрытый input[type=checkbox][switch] + label и кликает label на iOS при отсутствии navigator.vibrate', () => {
    setUserAgent(IOS_SAFARI_UA);
    Object.defineProperty(navigator, 'vibrate', {
      value: undefined,
      writable: true,
      configurable: true,
    });

    const labelClickSpy = vi.spyOn(HTMLLabelElement.prototype, 'click');

    hapticSelection();

    const input = document.getElementById('haptic-tick-input') as HTMLInputElement | null;
    const label = document.getElementById('haptic-tick-label') as HTMLLabelElement | null;

    expect(input).not.toBeNull();
    expect(input?.type).toBe('checkbox');
    expect(input?.hasAttribute('switch')).toBe(true);
    expect(input?.getAttribute('role')).toBe('switch');
    expect(input?.getAttribute('aria-hidden')).toBe('true');
    expect(input?.style.position).toBe('fixed');
    expect(input?.style.left).toBe('-9999px');
    expect(input?.style.opacity).toBe('0');
    expect(input?.style.pointerEvents).toBe('none');

    expect(label).not.toBeNull();
    expect(label?.htmlFor).toBe('haptic-tick-input');
    expect(label?.getAttribute('aria-hidden')).toBe('true');
    expect(label?.style.position).toBe('fixed');
    expect(label?.style.left).toBe('-9999px');

    expect(labelClickSpy).toHaveBeenCalledTimes(1);
    expect(input?.checked).toBe(true);
  });

  it('переходит на iOS switch-fallback на iOS, если navigator.vibrate возвращает false', () => {
    setUserAgent(IOS_SAFARI_UA);
    const vibrateMock = vi.fn().mockReturnValue(false);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      writable: true,
      configurable: true,
    });

    const labelClickSpy = vi.spyOn(HTMLLabelElement.prototype, 'click');

    hapticConfirm();

    expect(vibrateMock).toHaveBeenCalledWith(30);
    expect(labelClickSpy).toHaveBeenCalledTimes(1);
    expect(document.getElementById('haptic-tick-input')).not.toBeNull();
  });

  it('троттлит iOS switch-fallback на интервале IOS_SWITCH_THROTTLE_MS и не плодит дубли в DOM', () => {
    setUserAgent(IOS_SAFARI_UA);
    Object.defineProperty(navigator, 'vibrate', {
      value: undefined,
      writable: true,
      configurable: true,
    });

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const labelClickSpy = vi.spyOn(HTMLLabelElement.prototype, 'click');

    hapticImpactLight();
    expect(labelClickSpy).toHaveBeenCalledTimes(1);

    // Повторные вызовы быстрее порога троттлинга игнорируются
    nowSpy.mockReturnValue(1000 + IOS_SWITCH_THROTTLE_MS - 1);
    hapticImpactLight();
    hapticSelection();
    expect(labelClickSpy).toHaveBeenCalledTimes(1);

    // После истечения порога клик проходит снова
    nowSpy.mockReturnValue(1000 + IOS_SWITCH_THROTTLE_MS);
    hapticImpactLight();
    expect(labelClickSpy).toHaveBeenCalledTimes(2);

    // В DOM остаётся строго по одному скрытому элементу
    expect(document.querySelectorAll('#haptic-tick-input')).toHaveLength(1);
    expect(document.querySelectorAll('#haptic-tick-label')).toHaveLength(1);
  });

  it('не создаёт DOM-узлы iOS switch-fallback на Desktop/Android/TV (non-iOS)', () => {
    setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36');
    Object.defineProperty(navigator, 'vibrate', {
      value: undefined,
      writable: true,
      configurable: true,
    });

    const labelClickSpy = vi.spyOn(HTMLLabelElement.prototype, 'click');
    hapticSelection();
    hapticTurnStart();

    expect(labelClickSpy).not.toHaveBeenCalled();
    expect(document.getElementById('haptic-tick-input')).toBeNull();
    expect(document.getElementById('haptic-tick-label')).toBeNull();
  });

  it('уважает настройку отключения вибрации (setHapticsEnabled(false))', () => {
    const vibrateMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateMock,
      writable: true,
      configurable: true,
    });

    setHapticsEnabled(false);
    expect(getHapticsEnabled()).toBe(false);

    hapticTurnStart();
    hapticConfirm();
    triggerHaptic('error');

    expect(vibrateMock).not.toHaveBeenCalled();
    expect(document.getElementById('haptic-tick-input')).toBeNull();
  });

  it('безопасно выполняет no-op при отсутствии document (SSR)', () => {
    Object.defineProperty(navigator, 'vibrate', {
      value: undefined,
      writable: true,
      configurable: true,
    });

    const originalDocument = globalThis.document;
    vi.stubGlobal('document', undefined);
    try {
      expect(() => {
        hapticSelection();
        hapticConfirm();
        hapticTurnStart();
      }).not.toThrow();
    } finally {
      vi.stubGlobal('document', originalDocument);
    }
  });
});
