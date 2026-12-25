import { useEffect, useRef } from "react";
import { App as CapApp } from "@capacitor/app";
import { closeTopModal } from "../components/ui/Modal";

export interface UseHardwareBackButtonOptions {
  /** Приоритет 1: закрыть открытую модалку / шторку / оверлей. Возвращает true, если слой закрыт. */
  closeOverlay?: () => boolean;
  /** Приоритет 2: обработка Back во время активного матча (ТВ-пауза, выход в ТВ-лобби при победе, пауза в обычном матче). */
  handleActiveMatchBack?: () => boolean;
  /** Приоритет 3: шаг назад на вложенных экранах (TvLobbyView, ControllerLobbyView, вкладки MainMenu, ProfileScreen). */
  handleSubscreenBack?: () => boolean;
  /** Приоритет 4: показ подсказки «Нажмите Назад ещё раз для выхода» на главном экране. */
  onExitHint: (message: string) => void;
  /** Текст подсказки для двойного нажатия Back. */
  exitHintMessage: string;
  /** Окно времени для второго нажатия Back (по умолчанию 2000 мс). */
  doubleBackWindowMs?: number;
  /** Позволяет отключить обработку (по умолчанию true). */
  enabled?: boolean;
}

const DEFAULT_DOUBLE_BACK_WINDOW_MS = 2000;

function closeTopNativeDialog(): boolean {
  if (typeof document === "undefined") return false;
  const openDialogs = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
  if (openDialogs.length === 0) return false;
  const topDialog = openDialogs[openDialogs.length - 1];
  const cancelEvent = new Event("cancel", { cancelable: true });
  topDialog.dispatchEvent(cancelEvent);
  if (!cancelEvent.defaultPrevented && typeof topDialog.close === "function") {
    topDialog.close();
  }
  return true;
}

function dispatchEscapeForOpenAriaDialog(): boolean {
  if (typeof document === "undefined" || typeof window === "undefined") return false;
  const ariaDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
  if (!ariaDialog) return false;
  const escapeEvent = new KeyboardEvent("keydown", {
    key: "Escape",
    code: "Escape",
    keyCode: 27,
    bubbles: true,
    cancelable: true,
  });
  window.dispatchEvent(escapeEvent);
  return true;
}

/**
 * Единый обработчик физической кнопки «Назад» (Android / Android TV) через Capacitor App API.
 * Иерархия приоритетов:
 * 1. Открытая модалка / шторка / правила / нативный <dialog> → закрыть верхний слой.
 * 2. Активный матч (ТВ или обычный режим) → переключить паузу (или выйти в ТВ-лобби после финала).
 * 3. Вложенный экран (ТВ-лобби, пульт, вкладки меню, профиль) → шаг назад.
 * 4. Главный экран → двойное нажатие Back за 2 с с подсказкой → CapApp.exitApp().
 */
export function useHardwareBackButton(options: UseHardwareBackButtonOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const lastRootBackAtRef = useRef(0);
  const enabled = options.enabled ?? true;

  useEffect(() => {
    if (!enabled) return;

    let isMounted = true;
    let listenerHandle: { remove?: () => Promise<void> | void } | null = null;

    const handleBackButton = () => {
      const {
        closeOverlay,
        handleActiveMatchBack,
        handleSubscreenBack,
        onExitHint,
        exitHintMessage,
        doubleBackWindowMs = DEFAULT_DOUBLE_BACK_WINDOW_MS,
      } = optionsRef.current;

      // Приоритет 1: модалки, шторки, правила, нативные <dialog> и aria-модалки
      if (closeTopModal()) {
        lastRootBackAtRef.current = 0;
        return;
      }
      if (closeOverlay?.()) {
        lastRootBackAtRef.current = 0;
        return;
      }
      if (closeTopNativeDialog()) {
        lastRootBackAtRef.current = 0;
        return;
      }
      if (dispatchEscapeForOpenAriaDialog()) {
        lastRootBackAtRef.current = 0;
        return;
      }

      // Приоритет 2: активный матч
      if (handleActiveMatchBack?.()) {
        lastRootBackAtRef.current = 0;
        return;
      }

      // Приоритет 3: вложенные экраны
      if (handleSubscreenBack?.()) {
        lastRootBackAtRef.current = 0;
        return;
      }

      // Приоритет 4: главный экран — двойное нажатие Back для выхода
      const now = Date.now();
      if (lastRootBackAtRef.current > 0 && now - lastRootBackAtRef.current <= doubleBackWindowMs) {
        lastRootBackAtRef.current = 0;
        try {
          void CapApp.exitApp();
        } catch {
          // Защитный fallback вне нативного Capacitor-контейнера
        }
        return;
      }

      lastRootBackAtRef.current = now;
      onExitHint(exitHintMessage);
    };

    try {
      Promise.resolve(CapApp.addListener("backButton", handleBackButton))
        .then((handle) => {
          if (isMounted) {
            listenerHandle = handle;
          } else {
            void handle?.remove?.();
          }
        })
        .catch(() => {
          // Окружение без Capacitor App плагина (веб / тесты)
        });
    } catch {
      // Защитный fallback
    }

    return () => {
      isMounted = false;
      try {
        void listenerHandle?.remove?.();
      } catch {
        // Защитный fallback
      }
    };
  }, [enabled]);
}
