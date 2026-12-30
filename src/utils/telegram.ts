import { validatePlayerName } from "./nameFilter";

/** Угольный основной цвет Neo-Noir (#07080B) для шапки и фона Telegram Mini App. */
export const NEO_NOIR_TELEGRAM_COLOR = "#07080B";

export type TelegramHapticImpactStyle = "light" | "medium" | "heavy" | "rigid" | "soft";

export interface TelegramWebAppUser {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
  is_premium?: boolean;
}

export interface TelegramBackButton {
  isVisible?: boolean;
  show?: () => void;
  hide?: () => void;
  onClick?: (callback: () => void) => void;
  offClick?: (callback: () => void) => void;
}

export interface TelegramHapticFeedback {
  impactOccurred?: (style: TelegramHapticImpactStyle) => void;
  notificationOccurred?: (type: "error" | "success" | "warning") => void;
  selectionChanged?: () => void;
}

export interface TelegramWebApp {
  initData?: string;
  initDataUnsafe?: {
    user?: TelegramWebAppUser;
    query_id?: string;
    chat_instance?: string;
    start_param?: string;
  };
  version?: string;
  platform?: string;
  isExpanded?: boolean;
  ready?: () => void;
  expand?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  disableClosingConfirmation?: () => void;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHapticFeedback;
}

export interface TelegramUserHint {
  id?: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  languageCode?: string;
  /** Безопасная клиентская подсказка позывного для гостя (не используется для авторизации). */
  suggestedCallsign: string | null;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

let isInitialized = false;
let closingConfirmationEnabled: boolean | null = null;

function safeCall(fn: (() => void) | undefined): void {
  if (typeof fn !== "function") return;
  try {
    fn();
  } catch {
    // Защитный fallback для старых версий Telegram WebApp или ограниченных WebView
  }
}

/**
 * Возвращает экземпляр `window.Telegram.WebApp`, только если приложение реально запущено
 * внутри Telegram Mini App.
 *
 * Важно: скрипт `telegram-web-app.js` при загрузке в обычном браузере или на ТВ создаёт
 * заглушку `window.Telegram.WebApp` с `platform: "unknown"` и пустым `initData`.
 * Такая заглушка отсекается, чтобы в обычном браузере и на ТВ адаптер был полным no-op.
 */
export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  const webApp = window.Telegram?.WebApp;
  if (!webApp || typeof webApp !== "object" || typeof webApp.ready !== "function") {
    return null;
  }

  const hasInitData = typeof webApp.initData === "string" && webApp.initData.trim().length > 0;
  const hasUnsafeContext = Boolean(
    webApp.initDataUnsafe?.user ||
    webApp.initDataUnsafe?.query_id ||
    webApp.initDataUnsafe?.chat_instance,
  );
  const hasKnownPlatform =
    typeof webApp.platform === "string" &&
    webApp.platform.trim().length > 0 &&
    webApp.platform !== "unknown";

  if (!hasInitData && !hasUnsafeContext && !hasKnownPlatform) {
    return null;
  }

  return webApp;
}

/** Проверяет, запущена ли игра внутри Telegram Mini App. */
export function isTelegramWebApp(): boolean {
  return getTelegramWebApp() !== null;
}

/**
 * Однократная безопасная инициализация Telegram Mini App.
 * Вне Telegram является полным no-op и возвращает `false`.
 */
export function initTelegramWebApp(): boolean {
  const webApp = getTelegramWebApp();
  if (!webApp) return false;

  if (isInitialized) return true;
  isInitialized = true;

  safeCall(() => webApp.ready?.());
  safeCall(() => webApp.expand?.());
  safeCall(() => webApp.setHeaderColor?.(NEO_NOIR_TELEGRAM_COLOR));
  safeCall(() => webApp.setBackgroundColor?.(NEO_NOIR_TELEGRAM_COLOR));

  return true;
}

/**
 * Включает или отключает подтверждение закрытия Telegram Mini App.
 * Рекомендуется включать только во время активного матча.
 */
export function setTelegramClosingConfirmation(enabled: boolean): void {
  const webApp = getTelegramWebApp();
  if (!webApp) return;

  if (closingConfirmationEnabled === enabled) return;
  closingConfirmationEnabled = enabled;

  if (enabled) {
    safeCall(() => webApp.enableClosingConfirmation?.());
  } else {
    safeCall(() => webApp.disableClosingConfirmation?.());
  }
}

/**
 * Управляет системной кнопкой «Назад» Telegram Mini App (`BackButton`)
 * без конфликта с `useHardwareBackButton` (Capacitor Android / Android TV).
 * Возвращает функцию очистки подписки.
 */
export function bindTelegramBackButton(visible: boolean, onBack: () => void): () => void {
  const webApp = getTelegramWebApp();
  const backButton = webApp?.BackButton;
  if (!backButton) {
    return () => {};
  }

  if (!visible) {
    safeCall(() => backButton.hide?.());
    return () => {};
  }

  const handleBackClick = () => {
    try {
      onBack();
    } catch {
      // Не допускаем неперехваченных ошибок из обработчика кнопки Telegram
    }
  };

  safeCall(() => backButton.onClick?.(handleBackClick));
  safeCall(() => backButton.show?.());

  return () => {
    safeCall(() => backButton.offClick?.(handleBackClick));
    safeCall(() => backButton.hide?.());
  };
}

/** Лёгкий тактильный отклик Telegram (`HapticFeedback.impactOccurred`). Вне TMA — no-op. */
export function triggerTelegramHaptic(style: TelegramHapticImpactStyle = "light"): void {
  const webApp = getTelegramWebApp();
  if (!webApp?.HapticFeedback?.impactOccurred) return;
  safeCall(() => webApp.HapticFeedback?.impactOccurred?.(style));
}

function sanitizeTelegramCallsignCandidate(raw?: string): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.replace(/[<>'"&]/g, "").trim().slice(0, 20);
  if (!cleaned) return null;
  return validatePlayerName(cleaned).isValid ? cleaned : null;
}

/**
 * Возвращает клиентские данные пользователя Telegram **только как подсказку**
 * (например, для предзаполнения позывного гостя).
 *
 * ВАЖНО: `initDataUnsafe` не проверяется криптографически на клиенте и НЕ может
 * использоваться для обхода серверной авторизации (`scrypt`, единый позывной).
 */
export function getTelegramUser(): TelegramUserHint | null {
  const webApp = getTelegramWebApp();
  const user = webApp?.initDataUnsafe?.user;
  if (!user || typeof user !== "object") return null;

  const username = typeof user.username === "string" && user.username.trim() ? user.username.trim() : undefined;
  const firstName = typeof user.first_name === "string" && user.first_name.trim() ? user.first_name.trim() : undefined;
  const lastName = typeof user.last_name === "string" && user.last_name.trim() ? user.last_name.trim() : undefined;
  const languageCode =
    typeof user.language_code === "string" && user.language_code.trim() ? user.language_code.trim() : undefined;

  const suggestedCallsign =
    sanitizeTelegramCallsignCandidate(username) ??
    sanitizeTelegramCallsignCandidate(firstName);

  return {
    id: typeof user.id === "number" ? user.id : undefined,
    username,
    firstName,
    lastName,
    languageCode,
    suggestedCallsign,
  };
}

/** Удобный хелпер: возвращает безопасную подсказку позывного из Telegram или `null`. */
export function getTelegramCallsignHint(): string | null {
  return getTelegramUser()?.suggestedCallsign ?? null;
}

/** Сброс внутреннего состояния адаптера (только для юнит-тестов). */
export function resetTelegramAdapterForTests(): void {
  isInitialized = false;
  closingConfirmationEnabled = null;
}
