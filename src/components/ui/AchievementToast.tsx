import { useTranslation } from "../../i18n/context";
// src/components/ui/AchievementToast.tsx
// Neo-Noir всплывающее уведомление о получении достижения

import React, { useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { Achievement } from "../../data/achievements";
import { Icons } from "./Icons";
import { soundManager } from "../../utils/audio";
import { triggerHaptic } from "../../utils/haptics";

export interface AchievementToastProps {
  achievement: Achievement | null;
  onClose: () => void;
  autoDismissMs?: number;
  obscured?: boolean;
}

export const AchievementToast: React.FC<AchievementToastProps> = ({
  achievement,
  onClose,
  autoDismissMs = 4000,
  obscured = false,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const lastPlayedAchievementKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!achievement || obscured) return;

    const achievementKey = String((achievement as { id?: string }).id || achievement.title);
    if (lastPlayedAchievementKeyRef.current !== achievementKey) {
      lastPlayedAchievementKeyRef.current = achievementKey;
      soundManager.play("win");
      triggerHaptic("success");
    }
  }, [achievement, obscured]);

  useEffect(() => {
    if (!achievement) {
      lastPlayedAchievementKeyRef.current = null;
      return;
    }

    const timer = setTimeout(() => {
      onClose();
    }, autoDismissMs);

    return () => clearTimeout(timer);
  }, [achievement, onClose, autoDismissMs]);

  return (
    <AnimatePresence>
      {achievement && (
        <motion.div
          initial={{ opacity: 0, y: -40, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -30, scale: 0.95 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed inset-x-0 mx-auto top-[calc(max(0.75rem,env(safe-area-inset-top))+7.25rem)] sm:top-[calc(max(1rem,env(safe-area-inset-top))+7.25rem)] md:top-auto md:bottom-6 md:left-auto md:right-6 md:mx-0 z-toast w-[92%] max-w-md pointer-events-auto select-none"
          role="alert"
          aria-live="polite"
          style={{ visibility: obscured ? "hidden" : undefined }}
        >
          <div className="neo-dossier-folder neo-dossier-folder--law p-3.5 sm:p-4 shadow-neo-notice items-center justify-between gap-2 sm:gap-3">
            {/* Иконка награды */}
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center shrink-0 text-blue-300">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5 sm:w-6 sm:h-6">
                <circle cx="12" cy="8" r="6" />
                <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
              </svg>
            </div>

            {/* Текстовая информация */}
            <div className="flex-1 min-w-0 flex flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                <span className="min-w-0 break-words text-[11px] font-mono font-bold uppercase text-blue-300">
                  {g.achievementUnlocked}
                </span>
              </div>
              <h4 className="text-xs sm:text-sm font-black uppercase tracking-wide text-white leading-tight">
                {achievement.title}
              </h4>
              <p className="text-[11px] font-sans text-zinc-400 break-words">
                {achievement.description}
              </p>
            </div>

            {/* Награда в CR и кнопка закрытия */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-xs font-black flex items-center gap-1">
                <Icons.Coin className="w-3.5 h-3.5 text-amber-400" />
                <span>+{achievement.rewardCoins}</span>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-11 h-11 -mr-2 flex items-center justify-center text-zinc-500 hover:text-white transition-colors cursor-pointer touch-manipulation"
                aria-label={g.closeNotification}
              >
                <span className="text-lg font-mono">✕</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
