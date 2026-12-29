import React, { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { motion, AnimatePresence } from "framer-motion";
import { useRegisterSW } from "virtual:pwa-register/react";
import { partyService } from "../../utils/partyPeer";
import { Button } from "../ui/Button";

export interface PwaUpdateToastProps {
  needRefreshOverride?: boolean;
  updateServiceWorkerOverride?: (reloadPage?: boolean) => Promise<void>;
  onCloseOverride?: () => void;
  /** Автоматически применять обновление SW, когда игрок находится вне активного матча (в главном меню). */
  autoUpdateWhenIdle?: boolean;
}

export const PwaUpdateToast: React.FC<PwaUpdateToastProps> = ({
  needRefreshOverride,
  updateServiceWorkerOverride,
  onCloseOverride,
  autoUpdateWhenIdle = false,
}) => {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const autoUpdatingRef = useRef(false);

  const {
    needRefresh: [swNeedRefresh, setSwNeedRefresh],
    updateServiceWorker: swUpdateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegistered(r) {
      registrationRef.current = r ?? null;
      // Сразу запрашиваем свежий sw.js с сервера при открытии приложения
      r?.update().catch(() => {});
      if (import.meta.env.DEV) {
        console.log("[PWA] Service Worker зарегистрирован:", r);
      }
    },
    onRegisterError(error) {
      console.error("[PWA] Ошибка регистрации Service Worker:", error);
    },
  });

  const [isDismissed, setIsDismissed] = useState(false);

  const hasUpdate = needRefreshOverride !== undefined ? needRefreshOverride : swNeedRefresh;

  const handleUpdate = useCallback(async () => {
    try {
      if (updateServiceWorkerOverride) {
        await updateServiceWorkerOverride(true);
      } else {
        await swUpdateServiceWorker(true);
      }
    } catch (err) {
      console.error("[PWA] Не удалось обновить Service Worker:", err);
    }
  }, [swUpdateServiceWorker, updateServiceWorkerOverride]);

  // Проверяем свежую сборку при возврате во вкладку или из фона в Capacitor.
  // SKIP_WAITING не отправляем в beforeunload, чтобы закрытие соседней вкладки не ломало lazy-чанки активной партии.
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const triggerUpdateCheck = () => {
      registrationRef.current?.update().catch(() => {});
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerUpdateCheck();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    let isMounted = true;
    let appStateHandle: { remove?: () => Promise<void> | void } | null = null;
    if (Capacitor.isNativePlatform()) {
      try {
        Promise.resolve(
          CapApp.addListener("appStateChange", ({ isActive }) => {
            if (isActive) {
              triggerUpdateCheck();
            }
          })
        )
          .then((handle) => {
            if (isMounted) {
              appStateHandle = handle;
            } else {
              void handle?.remove?.();
            }
          })
          .catch(() => {});
      } catch {
        // Окружение без Capacitor App плагина
      }
    }

    return () => {
      isMounted = false;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      try {
        void appStateHandle?.remove?.();
      } catch {
        // Защитный fallback
      }
    };
  }, []);

  const canAutoUpdate = autoUpdateWhenIdle && !partyService.roomCode;

  // В главном меню (до старта комнаты/матча и без открытых модалок) мгновенно подхватываем свежий бандл
  useEffect(() => {
    if (!canAutoUpdate || !hasUpdate || isDismissed || autoUpdatingRef.current) {
      if (!hasUpdate) {
        autoUpdatingRef.current = false;
      }
      return;
    }
    autoUpdatingRef.current = true;
    void handleUpdate();
  }, [canAutoUpdate, hasUpdate, isDismissed, handleUpdate]);

  const isVisible = !isDismissed && hasUpdate && !canAutoUpdate;

  const handleDismiss = () => {
    setIsDismissed(true);
    if (onCloseOverride) {
      onCloseOverride();
    } else {
      setSwNeedRefresh(false);
    }
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="pwa-update-toast"
          role="alert"
          aria-live="polite"
          initial={{ opacity: 0, y: 30, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed left-3 right-3 sm:left-4 sm:right-4 bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-toast mx-auto max-w-[min(28rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-max(1rem,env(safe-area-inset-top))-max(1.5rem,env(safe-area-inset-bottom)))] pointer-events-auto"
        >
          <div className="neo-card bg-background-surface/95 border border-white/15 border-t-blue-500/60 rounded-neo-panel p-4 shadow-neo-notice sm:backdrop-blur-md">
            <div className="flex items-start gap-3">
              {/* Монохромная иконка обновления */}
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center shrink-0 text-blue-400">
                <svg
                  className="w-5 h-5 animate-[spin_6s_linear_infinite]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 21h5v-5" />
                </svg>
              </div>

              {/* Текстовый блок */}
              <div className="flex-1 min-w-0 pr-1">
                <div className="text-[11px] font-mono tracking-widest text-blue-400 uppercase font-semibold">
                  ОБНОВЛЕНИЕ СИСТЕМЫ
                </div>
                <p className="text-xs text-zinc-300 font-sans mt-0.5 leading-relaxed">
                  Доступна новая версия приложения. Обновите страницу или завершите текущую партию.
                </p>
              </div>

              {/* Кнопка закрыть (крестик) */}
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Отложить обновление"
                className="min-w-[44px] min-h-[44px] w-11 h-11 shrink-0 -mr-2 -mt-2 flex items-center justify-center rounded-neo-badge text-zinc-400 hover:text-white transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            {/* Блок действий */}
            <div className="mt-3.5 flex items-center gap-2">
              <Button
                variant="primary"
                onClick={handleUpdate}
                className="flex-1 min-w-[44px] !min-h-[44px] touch-manipulation text-xs font-semibold tracking-wide uppercase"
              >
                Обновить
              </Button>
              <Button
                variant="ghost"
                onClick={handleDismiss}
                className="min-w-[44px] !min-h-[44px] px-4 touch-manipulation text-xs text-zinc-400 hover:text-white"
              >
                Позже
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
