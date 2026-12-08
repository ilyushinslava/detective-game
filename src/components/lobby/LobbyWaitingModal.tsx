import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Modal } from "../ui/Modal";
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
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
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
        zIndexClass="z-popover"
        className="items-center p-8 text-center"
      >
        <div className="text-[9px] font-black text-blue-400 uppercase tracking-widest mb-2">
          {isPrivate ? "ПРИВАТНЫЙ СТОЛ (КОД МОРЗЕ)" : "ОПЕРАТИВНЫЙ СТОЛ"}
        </div>

        {isPrivate ? (
          morseCode ? (
            <div className="flex flex-col items-center gap-2 mb-6 w-full">
              <button
                type="button"
                onClick={handleCopyMorse}
                aria-label="Копировать код Морзе"
                title="Нажмите, чтобы скопировать код Морзе"
                className="group flex flex-col items-center gap-2 w-full max-w-full cursor-pointer focus:outline-none active:scale-[0.98] transition-transform"
              >
                <div className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 rounded-2xl bg-zinc-950/90 border border-white/20 group-hover:border-blue-400/60 shadow-neo-card transition-colors max-w-full">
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
                <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-blue-300 group-hover:text-blue-200 transition-colors">
                  <Icons.Copy className="w-3.5 h-3.5 text-blue-400" />
                  Копировать код
                </span>
              </button>
              <span className="text-[10px] font-mono text-zinc-400 tracking-wider">
                {morseCode
                  .split("")
                  .map((s: string) => (s === "." ? "•" : "—"))
                  .join(" ")}
              </span>
              <span className="text-[9px] font-sans text-zinc-400 uppercase">
                Продиктуйте или скопируйте этот 7-значный код
              </span>
            </div>
          ) : (
            <div className="text-sm font-sans text-blue-400 mb-6 border border-white/10 rounded-2xl px-6 py-4 bg-zinc-950/70 shadow-inner">
              Генерация кода комнаты...
            </div>
          )
        ) : (
          <div className="text-sm font-black text-emerald-400 tracking-widest font-sans mb-6 border border-emerald-500/20 rounded-2xl px-6 py-4 bg-zinc-950/70 shadow-inner">
            ОТКРЫТЫЙ СТОЛ (ВХОД БЕЗ ПАРОЛЯ)
          </div>
        )}

        <div className="flex justify-center mb-6">
          <div className="w-12 h-12 border-2 border-zinc-800 border-t-blue-500 rounded-full animate-spin shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
        </div>

        <div className="text-[10px] text-zinc-200 font-black tracking-widest uppercase mb-6 flex items-center justify-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse shadow-[0_0_8px_rgba(59,130,246,0.8)]" />
          <span>{isHost ? "Ожидание подключения агента..." : "Синхронизация с хостом..."}</span>
        </div>

        {isHost && (
          <Button
            variant="ghost"
            fullWidth
            onClick={handleShare}
            className="mb-3 text-[10px] font-black tracking-widest uppercase text-zinc-400 hover:text-zinc-100 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Icons.Share className="w-3.5 h-3.5" />
            Поделиться ссылкой
          </Button>
        )}

        <Button
          variant="secondary"
          fullWidth
          onClick={onCancel}
          className="text-[10px] font-black tracking-widest uppercase"
        >
          Прервать операцию
        </Button>
      </Modal>

      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ type: "tween", ease: "easeInOut", duration: 0.25 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-toast px-5 py-2.5 bg-zinc-900 border border-white/10 rounded-xl text-sm font-semibold text-zinc-100 shadow-neo-notice pointer-events-none select-none whitespace-nowrap"
          >
            {toastMessage}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
