import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { safeLocalStorage } from './storage';

export type HapticFeedbackType =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'error'
  | 'turn'
  | 'selection'
  | 'confirm';

const IOS_SWITCH_INPUT_ID = 'haptic-tick-input';
const IOS_SWITCH_LABEL_ID = 'haptic-tick-label';
export const IOS_SWITCH_THROTTLE_MS = 38;

let lastIosSwitchTickAt = 0;

/** Сброс внутреннего троттлинга iOS-фоллбэка (для unit-тестов). */
export const __resetHapticsForTests = () => {
  lastIosSwitchTickAt = 0;
};

export const setHapticsEnabled = (enabled: boolean) => {
  if (typeof window !== 'undefined') {
    safeLocalStorage.setItem('crime_city_haptics', enabled ? 'true' : 'false');
  }
};

export const getHapticsEnabled = (): boolean => {
  if (typeof window !== 'undefined') {
    const saved = safeLocalStorage.getItem('crime_city_haptics');
    if (saved !== null) return saved === 'true';
  }
  return true;
};

const safeVibrate = (pattern: number | number[]): boolean => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return Boolean(navigator.vibrate(pattern));
    }
  } catch {
    // Safari iOS / WebKit may throw NotAllowedError if not directly in user gesture
  }
  return false;
};

const applyOffscreenHiddenStyles = (el: HTMLElement) => {
  el.style.position = 'fixed';
  el.style.top = '-9999px';
  el.style.left = '-9999px';
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  el.style.width = '1px';
  el.style.height = '1px';
  el.style.overflow = 'hidden';
};

const isIosWebKit = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isAppleMobile = /iPhone|iPad|iPod/i.test(ua);
  const isIpadOsDesktopUa =
    navigator.platform === 'MacIntel' &&
    typeof navigator.maxTouchPoints === 'number' &&
    navigator.maxTouchPoints > 1;
  return isAppleMobile || isIpadOsDesktopUa;
};

const triggerIosSwitchFallback = (): boolean => {
  if (typeof document === 'undefined' || !document.body || !isIosWebKit()) return false;

  const now = Date.now();
  if (lastIosSwitchTickAt > 0 && now - lastIosSwitchTickAt < IOS_SWITCH_THROTTLE_MS) {
    return false;
  }

  try {
    let tickInput = document.getElementById(IOS_SWITCH_INPUT_ID) as HTMLInputElement | null;
    if (!tickInput) {
      tickInput = document.createElement('input');
      tickInput.id = IOS_SWITCH_INPUT_ID;
      tickInput.type = 'checkbox';
      tickInput.tabIndex = -1;
      tickInput.setAttribute('switch', '');
      tickInput.setAttribute('role', 'switch');
      tickInput.setAttribute('aria-hidden', 'true');
      applyOffscreenHiddenStyles(tickInput);
      document.body.appendChild(tickInput);
    }

    let tickLabel = document.getElementById(IOS_SWITCH_LABEL_ID) as HTMLLabelElement | null;
    if (!tickLabel) {
      tickLabel = document.createElement('label');
      tickLabel.id = IOS_SWITCH_LABEL_ID;
      tickLabel.htmlFor = IOS_SWITCH_INPUT_ID;
      tickLabel.setAttribute('aria-hidden', 'true');
      applyOffscreenHiddenStyles(tickLabel);
      document.body.appendChild(tickLabel);
    }

    const prevActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lastIosSwitchTickAt = now;
    tickLabel.click();
    if (prevActive && document.activeElement !== prevActive && prevActive.isConnected) {
      try {
        prevActive.focus({ preventScroll: true });
      } catch {}
    }
    return true;
  } catch {
    return false;
  }
};

/**
 * Универсальный диспетчер тактильной отдачи с каскадными фоллбэками:
 * 1. Нативный Capacitor Haptics (Android / iOS app)
 * 2. Telegram WebApp HapticFeedback
 * 3. Native WebKit iOS WebView message handler
 * 4. W3C Vibration API (Android Chrome / Web)
 * 5. iOS Safari WebKit Switch Label Click fallback (Taptic Engine, с троттлингом)
 */
export const triggerHaptic = (type: HapticFeedbackType) => {
  if (!getHapticsEnabled() || typeof window === 'undefined') return;

  // 1. Нативный плагин Capacitor Haptics (Android / iOS)
  let capacitorHandled = false;
  try {
    if (Capacitor.isPluginAvailable('Haptics')) {
      switch (type) {
        case 'light':
        case 'selection':
          Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
          capacitorHandled = true;
          break;
        case 'medium':
        case 'confirm':
          Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
          capacitorHandled = true;
          break;
        case 'heavy':
          Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
          capacitorHandled = true;
          break;
        case 'success':
          Haptics.notification({ type: NotificationType.Success }).catch(() => {});
          capacitorHandled = true;
          break;
        case 'error':
          Haptics.notification({ type: NotificationType.Error }).catch(() => {});
          capacitorHandled = true;
          break;
        case 'turn':
          Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
          capacitorHandled = true;
          break;
      }
    }
  } catch {
    // Безопасный переход на фоллбэки в десктопных браузерах
  }

  if (capacitorHandled) return;

  // 2. Telegram WebApp Haptic
  const tg = (window as unknown as {
    Telegram?: {
      WebApp?: {
        HapticFeedback?: {
          impactOccurred: (s: string) => void;
          notificationOccurred: (s: string) => void;
          selectionChanged?: () => void;
        };
      };
    };
  }).Telegram?.WebApp?.HapticFeedback;
  if (tg) {
    try {
      if (type === 'selection' && typeof tg.selectionChanged === 'function') {
        tg.selectionChanged();
      } else if (type === 'success' || type === 'error') {
        tg.notificationOccurred(type);
      } else if (type === 'turn') {
        tg.notificationOccurred('warning');
      } else {
        tg.impactOccurred(
          type === 'heavy' ? 'heavy' : type === 'medium' || type === 'confirm' ? 'medium' : 'light'
        );
      }
      return;
    } catch {}
  }

  // 3. Native WebKit iOS WebView message handler (if hosted in native iOS wrapper)
  try {
    const webkitHandler = (window as unknown as {
      webkit?: { messageHandlers?: { haptic?: { postMessage: (msg: string) => void } } };
    }).webkit?.messageHandlers?.haptic;
    if (webkitHandler && typeof webkitHandler.postMessage === 'function') {
      webkitHandler.postMessage(type);
      return;
    }
  } catch {}

  // 4. W3C Vibration API (Android / Supported Browsers)
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    let triggered = false;
    switch (type) {
      case 'selection': triggered = safeVibrate(10); break;
      case 'light': triggered = safeVibrate(15); break;
      case 'confirm': triggered = safeVibrate(30); break;
      case 'medium': triggered = safeVibrate([40, 30, 40]); break;
      case 'heavy': triggered = safeVibrate(100); break;
      case 'success': triggered = safeVibrate([20, 40, 20]); break;
      case 'error': triggered = safeVibrate([40, 30, 60]); break;
      case 'turn': triggered = safeVibrate([100, 50, 100]); break;
    }
    if (triggered) return;
  }

  // 5. iOS Safari WebKit Fallback (Taptic Engine via hidden <input type="checkbox" switch> + <label>)
  triggerIosSwitchFallback();
};

// Семантические хелперы тактильной отдачи
export const hapticSelection = () => triggerHaptic('selection');
export const hapticImpactLight = () => triggerHaptic('light');
export const hapticImpactMedium = () => triggerHaptic('medium');
export const hapticImpactHeavy = () => triggerHaptic('heavy');
export const hapticConfirm = () => triggerHaptic('confirm');
export const hapticSuccess = () => triggerHaptic('success');
export const hapticError = () => triggerHaptic('error');
export const hapticTurnStart = () => triggerHaptic('turn');
