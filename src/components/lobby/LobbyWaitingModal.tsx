import { gatewayQuery } from "../../config/gatewaySession";
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Modal, NEO_MODAL_DURATION, NEO_MODAL_EASE } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Icons } from "../ui/Icons";
import { triggerHaptic } from "../../utils/haptics";
import { soundManager } from "../../utils/audio";

export interface LobbyWaitingModalProps {
  isOpen: boolean;
  isPrivate: boolean;
  roomCode: string;
  morseCode?: string | null;
  isHost: boolean;
  onCancel: () => void;
}

export const LobbyWaitingModal: React.FC<LobbyWaitingModalProps> = ({
  isOpen,
  isPrivate,
  roomCode,
  morseCode,
  isHost,
  onCancel,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2500);
  };

  const copyWithFallback = async (text: string): Promise<boolean> => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Fallback для HTTP без HTTPS (локальный Wi-Fi IP)
      }
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      textarea.style.top = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      textarea.setSelectionRange(0, textarea.value.length);
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };

  const handleCopyMorse = async () => {
    if (!morseCode) return;
    triggerHaptic("light");
    const ok = await copyWithFallback(morseCode);
    if (ok) {
      triggerHaptic("medium");
      soundManager.play("confirm");
      showToast("Код Морзе скопирован!");
    } else {
      triggerHaptic("error");
      soundManager.play("error");
      showToast("Не удалось скопировать код");
    }
  };

  const handleShare = async () => {
    triggerHaptic("light");
    const code = roomCode || "";
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}${gatewayQuery()}`;
    const shareData = {
      title: "Под подозрением (Prime Suspect)",
      text: `Подключайся к расследованию в комнате #${code}!`,
      url: shareUrl,
    };

    if (typeof navigator.share === "function" && navigator.canShare?.(shareData)) {
      try {
        await navigator.share(shareData);
        triggerHaptic("medium");
        soundManager.play("confirm");
        return;
      } catch (err: any) {
        if (err?.name === "AbortError") {
          return;
        }
        console.warn("Share API error:", err);
      }
    }

    const ok = await copyWithFallback(shareUrl);
    if (ok) {
      triggerHaptic("medium");
      soundManager.play("confirm");
      showToast("Ссылка скопирована!");
    } else {
      triggerHaptic("error");
      soundManager.play("error");
      showToast("Не удалось скопировать ссылку");
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        maxWidth="max-w-sm"
        scrollable={true}
        zIndexClass="z-popover"
        className="items-center p-6 sm:p-8 text-center"
      >
        <div className="text-xs font-display font-bold text-blue-400 uppercase tracking-widest mb-3">
          {isPrivate ? "ПРИВАТНЫЙ СТОЛ (КОД МОРЗЕ)" : "ОПЕРАТИВНЫЙ СТОЛ"}
        </div>

        {isPrivate ? (
          morseCode ? (
            <div className="flex flex-col items-center gap-2.5 mb-6 w-full">
              <button
                type="button"
                onClick={handleCopyMorse}
                aria-label="Копировать код Морзе"
                title="Нажмите, чтобы скопировать код Морзе"
                className="group flex flex-col items-center gap-2.5 w-full max-w-full min-h-[44px] rounded-neo-card cursor-pointer touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 active:scale-[0.98] transition-transform"
              >
                <div className="neo-dossier-folder neo-dossier-folder--law relative flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-3.5 group-hover:border-blue-400/70 transition-colors max-w-full w-full">
                  <span className="neo-vf-corner neo-vf-tl" />
                  <span className="neo-vf-corner neo-vf-tr" />
                  <span className="neo-vf-corner neo-vf-bl" />
                  <span className="neo-vf-corner neo-vf-br" />
                  {morseCode.split("").map((sym: string, i: number) => (
                    <div key={i} className="flex items-center justify-center shrink-0">
                      {sym === "." ? (
                        <div className="w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
                      ) : (
                        <div className="w-6 sm:w-8 h-3 sm:h-3.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
                      )}
                    </div>
                  ))}
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-300 group-hover:text-blue-200 transition-colors">
                  <Icons.Copy className="w-3.5 h-3.5 text-blue-400" />
                  Копировать код
                </span>
              </button>
              <span className="text-xs font-mono text-zinc-300 tracking-wider">
                {morseCode
                  .split("")
                  .map((s: string) => (s === "." ? "•" : "—"))
                  .join(" ")}
              </span>
              <span className="text-xs font-sans text-zinc-400">
                Продиктуйте или скопируйте этот 7-значный код
              </span>
            </div>
          ) : (
            <div className="neo-dossier-folder neo-dossier-folder--law text-sm font-sans text-blue-300 mb-6 px-6 py-4 w-full justify-center">
              Генерация кода комнаты...
            </div>
          )
        ) : (
          <div className="neo-dossier-folder neo-dossier-folder--law mb-6 w-full">
            <span className="neo-dossier-folder-spine" />
            <div className="flex-1 text-xs sm:text-sm font-bold text-blue-200 tracking-wider font-sans px-5 py-4 text-center">
              ОТКРЫТЫЙ СТОЛ (ВХОД БЕЗ ПАРОЛЯ)
            </div>
          </div>
        )}

        <div className="flex justify-center mb-5">
          <div className="w-12 h-12 border-2 border-zinc-800 border-t-blue-500 rounded-full animate-spin shadow-[0_0_10px_rgba(37,99,235,0.7)]" />
        </div>

        <div className="neo-clearance-tag neo-clearance-tag--law mb-6 w-full">
          <span className="neo-clearance-spine" />
          <div className="flex-1 px-3 py-2 text-xs text-blue-100 font-bold tracking-wider uppercase flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-400 shadow-[0_0_8px_rgba(37,99,235,0.8)] shrink-0" />
            <span>{isHost ? "Ожидание подключения агента..." : "Синхронизация с хостом..."}</span>
          </div>
        </div>

        <div className="neo-dossier-perforation pt-4 w-full">
          {isHost && (
            <Button
              variant="primary"
              fullWidth
              onClick={handleShare}
              className="mb-2.5 text-xs font-bold tracking-wider uppercase text-zinc-100 flex items-center justify-center gap-2"
            >
              <Icons.Share className="w-4 h-4 text-blue-400" />
              Поделиться ссылкой
            </Button>
          )}

          <Button
            variant="secondary"
            fullWidth
            onClick={onCancel}
            className="text-xs font-bold tracking-wider uppercase text-zinc-200"
          >
            Прервать операцию
          </Button>
        </div>
      </Modal>

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: NEO_MODAL_DURATION, ease: NEO_MODAL_EASE }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-toast max-w-[calc(100vw-2rem)] px-4 sm:px-5 py-2.5 neo-card rounded-neo-control text-sm font-semibold text-zinc-100 text-center shadow-neo-notice pointer-events-none select-none whitespace-normal break-words"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
