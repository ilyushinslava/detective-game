import { useTranslation } from "../../i18n/context";
import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { NEO_MODAL_DURATION, NEO_MODAL_EASE } from '../ui/Modal';
import { Icons } from '../ui/Icons';

export interface TvNetworkDisconnectModalProps {
  isOpen: boolean;
  attempt?: number;
  maxAttempts?: number;
  onCancel?: () => void;
  onReconnect?: () => void;
  onReturnToTvHome?: () => void;
  hideExitToMenu?: boolean;
  failureMessage?: string | null;
  isController?: boolean;
  isOffline?: boolean;
}

/**
 * Кинематографичный оверлей разрыва сетевого соединения для ТВ-экранов.
 * Полностью блокирует игровой ввод с пульта во время дисконнекта, но предоставляет
 * гарантированную кнопку аварийного выхода в главное меню.
 */
export const TvNetworkDisconnectModal: React.FC<TvNetworkDisconnectModalProps> = ({
  isOpen,
  attempt = 1,
  maxAttempts = 10,
  onCancel,
  onReconnect,
  onReturnToTvHome,
  hideExitToMenu = false,
  failureMessage,
  isController,
  isOffline = false,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const cancelButton = useRef<HTMLButtonElement>(null);
  const tvHomeButton = useRef<HTMLButtonElement>(null);
  const reconnectButton = useRef<HTMLButtonElement>(null);

  const secondaryButtonRef = hideExitToMenu ? tvHomeButton : cancelButton;
  const secondaryAction = hideExitToMenu ? onReturnToTvHome : onCancel;

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement;
    const focusPrimary = () => {
      const target =
        onReconnect && (hideExitToMenu || failureMessage || isOffline)
          ? reconnectButton.current
          : secondaryButtonRef.current ?? reconnectButton.current;
      target?.focus({ preventScroll: true });
    };
    focusPrimary();
    const rafId = requestAnimationFrame(focusPrimary);

    const handleFocusOut = () => {
      const active = document.activeElement as HTMLElement | null;
      if (!active?.closest?.('[data-emergency-exit="true"]')) {
        requestAnimationFrame(focusPrimary);
      }
    };
    window.addEventListener('blur', handleFocusOut);
    document.addEventListener('focusin', handleFocusOut);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('blur', handleFocusOut);
      document.removeEventListener('focusin', handleFocusOut);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [isOpen, onReconnect, hideExitToMenu, failureMessage, isOffline, secondaryButtonRef]);

  // Блокировка игрового ввода с пульта (D-Pad, клавиатура, указатели), кроме кнопок восстановления и аварийного выхода
  useEffect(() => {
    if (!isOpen) return;

    const blockAllInput = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (e.type === 'keydown') {
        const { key, keyCode } = e as KeyboardEvent;
        if (key === 'Escape' || keyCode === 4 || keyCode === 8) {
          e.preventDefault();
          e.stopPropagation();
          secondaryAction?.();
          return;
        }
        if (onReconnect && secondaryButtonRef.current && (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Tab')) {
          e.preventDefault();
          e.stopPropagation();
          const next = document.activeElement === reconnectButton.current ? secondaryButtonRef.current : reconnectButton.current;
          next?.focus({ preventScroll: true });
          return;
        }
      }

      if (target?.closest?.('[data-emergency-exit="true"]') &&
          (!(e instanceof KeyboardEvent) || e.key === 'Enter' || e.key === ' ' || e.keyCode === 23 || e.keyCode === 66)) return;

      e.preventDefault();
      e.stopPropagation();
      if (typeof (e as any).stopImmediatePropagation === 'function') {
        (e as any).stopImmediatePropagation();
      }
    };

    window.addEventListener('keydown', blockAllInput, true);
    window.addEventListener('keyup', blockAllInput, true);
    window.addEventListener('pointerdown', blockAllInput, true);
    window.addEventListener('click', blockAllInput, true);

    return () => {
      window.removeEventListener('keydown', blockAllInput, true);
      window.removeEventListener('keyup', blockAllInput, true);
      window.removeEventListener('pointerdown', blockAllInput, true);
      window.removeEventListener('click', blockAllInput, true);
    };
  }, [isOpen, secondaryAction, onReconnect, secondaryButtonRef]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="tv-network-disconnect"
          role="alertdialog"
          aria-modal="true"
          aria-label={g.serverConnectionLost}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE }}
          className="fixed inset-0 h-[100dvh] z-critical bg-neo-scrim/95 sm:backdrop-blur-md flex flex-col items-center justify-center p-6 sm:p-8 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] select-none"
        >
          <div className="neo-modal-dossier neo-modal-dossier--danger w-full max-w-xl max-h-full overflow-y-auto custom-scrollbar rounded-neo-panel p-6 sm:p-8 flex flex-col items-center text-center">
            <div className="neo-modal-spine" aria-hidden="true" />
            {/* Индикатор потери связи */}
            <div className="relative z-10 flex items-center justify-center mb-6">
              <div className="w-16 h-16 rounded-2xl bg-rose-950/75 border border-rose-500/60 flex items-center justify-center shadow-[0_0_32px_rgba(225,29,72,0.45)]">
                <span className="w-5 h-5 rounded-full bg-rose-600 shadow-[0_0_15px_rgba(225,29,72,0.9)]" />
              </div>
            </div>

            {/* Акцидентный заголовок */}
            <h2 className="relative z-10 font-display text-2xl sm:text-3xl 2xl:text-4xl font-black uppercase tracking-wider text-rose-400 text-center leading-tight mb-3">
              {failureMessage ?? g.serverConnectionLostReconnectingCaps}
            </h2>

            {!failureMessage && (
              <>
                <p className="relative z-10 font-mono text-xs sm:text-sm uppercase tracking-widest text-zinc-300 text-center mb-1.5 tabular-nums">
                  {g.attempt} {attempt} {g.of} {maxAttempts}
                </p>
                <p className="relative z-10 font-mono text-xs text-zinc-400 uppercase tracking-widest text-center mb-5">
                  {isController ? g.waitingToReconnect : g.remoteDisabledUntilConnectionIsRestored}
                </p>
              </>
            )}

            {/* Переподключение и аварийный выход */}
            <div className="relative z-10 neo-dossier-perforation pt-5 w-full flex flex-wrap items-center justify-center gap-3">
              {onReconnect && (
                <button
                  type="button"
                  ref={reconnectButton}
                  data-emergency-exit="true"
                  data-testid="connection-loss-reconnect-btn"
                  onClick={() => onReconnect()}
                  className="min-h-[44px] px-6 py-3.5 rounded-xl border border-blue-500/60 hover:border-blue-400 bg-blue-600/25 hover:bg-blue-600/40 text-blue-100 hover:text-white font-display text-xs sm:text-sm font-bold uppercase tracking-widest transition-[transform,background-color,border-color,color,box-shadow] duration-200 cursor-pointer shadow-[0_0_20px_rgba(37,99,235,0.3)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 flex items-center gap-2"
                >
                  <span>{g.reconnectCaps}</span>
                </button>
              )}
              {hideExitToMenu ? (
                onReturnToTvHome && (
                  <button
                    type="button"
                    ref={tvHomeButton}
                    data-emergency-exit="true"
                    data-testid="connection-loss-tv-home-btn"
                    onClick={() => onReturnToTvHome()}
                    className="min-h-[44px] px-6 py-3.5 rounded-xl border border-white/25 hover:border-white/50 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 hover:text-white font-display text-xs sm:text-sm font-bold uppercase tracking-widest transition-[transform,background-color,border-color,color] duration-200 cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white flex items-center gap-2"
                  >
                    <span>{g.newRoomCaps}</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  ref={cancelButton}
                  data-emergency-exit="true"
                  data-testid="connection-loss-cancel-btn"
                  onClick={() => {
                    if (onCancel) {
                      onCancel();
                    }
                  }}
                  className="min-h-[44px] px-6 py-3.5 rounded-xl border border-rose-500/50 hover:border-rose-400 bg-rose-950/60 hover:bg-rose-900/70 text-rose-100 hover:text-white font-display text-xs sm:text-sm font-bold uppercase tracking-widest transition-[transform,background-color,border-color,color,box-shadow] duration-200 cursor-pointer shadow-[0_0_20px_rgba(225,29,72,0.3)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 flex items-center gap-2"
                >
                  <Icons.Close className="w-4 h-4 text-rose-300" />
                  <span>{isController ? g.connectCaps : g.mainMenuCancel}</span>
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
