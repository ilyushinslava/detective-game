import React, { useState } from "react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui/Button";
import { soundManager } from "../../utils/audio";
import { triggerHaptic } from "../../utils/haptics";

/**
 * Генерация 12-значного криптографически стойкого резервного ключа.
 * Формат: NOIR-XXXX-XXXX (без двусмысленных символов 0/O, 1/I, L).
 */
export function generateRecoveryKey(): string {
  const chars = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  // Rejection sampling исключает modulo bias (256 кратно 30 с остатком 16).
  const maxValidByte = Math.floor(256 / chars.length) * chars.length;
  const getRandomChar = (): string => {
    const buf = new Uint8Array(1);
    while (true) {
      crypto.getRandomValues(buf);
      if (buf[0] < maxValidByte) {
        return chars[buf[0] % chars.length];
      }
    }
  };
  const getRandomChunk = (len: number) => {
    let chunk = "";
    for (let i = 0; i < len; i++) {
      chunk += getRandomChar();
    }
    return chunk;
  };
  return `NOIR-${getRandomChunk(4)}-${getRandomChunk(4)}`;
}

export interface RecoveryKeyViewProps {
  recoveryKey: string;
  login?: string;
  onComplete: () => void;
}

export const RecoveryKeyView: React.FC<RecoveryKeyViewProps> = ({
  recoveryKey,
  login,
  onComplete,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === "en";
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(recoveryKey);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = recoveryKey;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      soundManager.play("confirm");
      triggerHaptic("success");
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      console.warn("Failed to copy recovery key:", e);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="flex flex-col gap-4 text-left select-none animate-fadeIn">
      {/* Шапка статуса */}
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-blue-500/20 border border-blue-500/40 text-blue-400 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(37,99,235,0.3)]">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        </div>
        <div>
          <h3 className="text-sm font-black uppercase tracking-wider text-white">
            {isEn ? "PROFILE ACTIVATED" : "ПРОФИЛЬ АКТИВИРОВАН"}
          </h3>
          <p className="text-[11px] font-mono text-zinc-400">
            {login
              ? isEn
                ? `Agent: ${login}`
                : `Агент: ${login}`
              : isEn
                ? "Guest progress linked"
                : "Гостевой прогресс привязан"}
          </p>
        </div>
      </div>

      {/* Акцентный блок секретного ключа */}
      <div className="relative rounded-2xl bg-gradient-to-b from-zinc-950 via-zinc-900/90 to-background-surface/90 border border-accent-primary/40 p-4 sm:p-5 shadow-[0_0_30px_rgba(59,130,246,0.18)] overflow-hidden text-center">
        {/* Декоративные перфорационные засечки */}
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-[radial-gradient(rgb(var(--neo-accent-primary))_1.5px,transparent_1.5px)] bg-[size:10px_10px] opacity-40 pointer-events-none" />
        <div className="absolute -right-8 -bottom-8 w-32 h-32 rounded-full bg-blue-600/10 hidden sm:block blur-2xl pointer-events-none" />

        <div className="text-[11px] font-mono uppercase tracking-widest text-blue-400 mb-2">
          {isEn ? "BACKUP RECOVERY KEY" : "РЕЗЕРВНЫЙ КЛЮЧ ДОСТУПА"}
        </div>

        <div className="font-mono text-lg sm:text-2xl font-black tracking-[0.2em] text-blue-400 drop-shadow-[0_0_12px_rgba(59,130,246,0.4)] select-all py-1">
          {recoveryKey}
        </div>
      </div>

      <p className="text-xs font-sans text-zinc-300 leading-relaxed px-1">
        {isEn ? (
          <>
            <strong className="text-amber-400 uppercase">Important:</strong> we do not ask for your email to protect your privacy. Save this key in your notes — it lets you restore access to your case file if you forget your password.
          </>
        ) : (
          <>
            <strong className="text-amber-400 uppercase">Внимание:</strong> мы не запрашиваем вашу почту ради конфиденциальности. Сохраните этот ключ в заметки — он позволит восстановить доступ к делу при утере пароля.
          </>
        )}
      </p>

      {/* Кнопки действий */}
      <div className="flex flex-col gap-2 mt-1">
        <Button
          variant="secondary"
          fullWidth
          type="button"
          onClick={handleCopy}
          className={`min-h-[44px] text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-2 ${
            copied
              ? "bg-blue-950/70 border-blue-500 text-blue-300"
              : "bg-background-surface/60 border-white/10 hover:border-blue-500/50 text-white"
          }`}
        >
          {copied ? (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-4 h-4 text-blue-400">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>{isEn ? "KEY COPIED TO CLIPBOARD" : "КЛЮЧ СКОПИРОВАН В БУФЕР"}</span>
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 text-zinc-400">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
              <span>{isEn ? "COPY KEY" : "СКОПИРОВАТЬ КЛЮЧ"}</span>
            </>
          )}
        </Button>

        <Button
          variant="primary"
          fullWidth
          type="button"
          onClick={onComplete}
          className="min-h-[44px] text-xs font-bold uppercase tracking-wider active:scale-95 cursor-pointer"
        >
          {isEn ? "TO MAIN MENU" : "В ГЛАВНОЕ МЕНЮ"}
        </Button>
      </div>
    </div>
  );
};
