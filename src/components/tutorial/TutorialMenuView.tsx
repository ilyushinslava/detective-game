import React, { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { useTranslation } from "../../i18n/context";
import { Badge, Button, Icons } from "../ui";
import type { CanonicalTutorialModule } from "./tutorialTypes";
import { getTutorialModulesList } from "./tutorialProgress";

export interface TutorialMenuViewProps {
  completedModules: CanonicalTutorialModule[];
  isRewardClaimed: boolean;
  claimState?: "idle" | "pending" | "failed";
  onStartModule: (module: CanonicalTutorialModule) => void;
  onExit: () => void;
  onFinish: () => void;
}

export const TutorialMenuView: React.FC<TutorialMenuViewProps> = ({
  completedModules,
  isRewardClaimed,
  claimState,
  onStartModule,
  onExit,
  onFinish,
}) => {
  const { t, lang } = useTranslation();
  const tr = t.tutorial;
  const modulesList = getTutorialModulesList(lang);
  const totalModules = modulesList.length;
  const completedCount = modulesList.filter((m) =>
    completedModules.includes(m.id)
  ).length;
  const allModulesCompleted = completedCount >= totalModules;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 h-[100dvh] w-full bg-background-main neo-controller-atmosphere-law flex justify-center overflow-hidden font-sans select-none text-zinc-100"
    >
      <div className="w-full max-w-lg md:max-w-2xl mx-auto h-full flex flex-col justify-between relative overflow-hidden">
        {/* Шапка Академии */}
        <header className="flex items-center justify-between gap-3 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2.5 shrink-0 border-b border-white/[0.08]">
          <Button
            ref={closeRef}
            variant="secondary"
            onClick={onExit}
            aria-label={tr.backToMenu}
            className="!w-11 !h-11 !min-h-[44px] !p-0 shrink-0 touch-manipulation"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-5 h-5"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </Button>

          <div className="flex-1 min-w-0 text-center flex flex-col items-center">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-wider text-zinc-100 uppercase leading-tight whitespace-normal break-words">
              {tr.academyTitle}
            </h2>
          </div>

          <div className="shrink-0 flex items-center justify-end">
            <Badge
              variant={allModulesCompleted ? "law" : "neutral"}
              pill
              className="!text-[11px] px-2.5 py-1 whitespace-nowrap"
            >
              <span>{tr.completedPrefix}</span>
              <b className="text-blue-400 font-mono font-bold">
                {completedCount}
              </b>
              <span className="font-mono text-zinc-400">/{totalModules}</span>
            </Badge>
          </div>
        </header>

        {/* Список 4 модулей (дел Академии) */}
        <div className="flex-1 min-h-0 px-3 sm:px-6 py-2 flex flex-col">
          <div className="my-auto flex flex-col divide-y divide-white/[0.08] border-y border-white/[0.08] [@media(max-height:520px)_and_(min-width:540px)]:grid [@media(max-height:520px)_and_(min-width:540px)]:grid-cols-2 [@media(max-height:520px)_and_(min-width:540px)]:divide-y-0 [@media(max-height:520px)_and_(min-width:540px)]:gap-x-4 w-full">
            {modulesList.map((mod) => {
              const isCompleted = completedModules.includes(mod.id);

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onStartModule(mod.id)}
                  data-testid={`tutorial-module-card-${mod.id}`}
                  className="w-full flex items-center gap-3 px-2 sm:px-3 py-2.5 [@media(min-height:740px)]:py-4 text-left cursor-pointer touch-manipulation min-h-[44px] hover:bg-white/[0.03] active:bg-white/[0.06] transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/75"
                >
                  <span
                    aria-hidden="true"
                    className={`w-1 self-stretch rounded-full shrink-0 ${
                      isCompleted ? "bg-blue-500" : "bg-rose-500/80"
                    }`}
                  />
                  <span className="block min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-blue-400">
                          {mod.caseNumber}
                        </span>
                        <span className="font-display text-sm sm:text-base font-bold text-white uppercase tracking-wide leading-snug whitespace-normal break-words">
                          {mod.title}
                        </span>
                      </div>

                      {isCompleted && (
                        <span
                          data-testid={`tutorial-module-status-${mod.id}`}
                          className="tv-law-stamp shrink-0 inline-flex items-center px-2.5 py-1 rounded-neo-card-compact font-mono text-[11px] font-bold uppercase tracking-wider text-blue-100 -rotate-2"
                        >
                          {tr.completedBadge}
                        </span>
                      )}
                    </div>

                    <span className="hidden [@media(min-height:640px)]:block mt-1 text-xs text-zinc-400 group-hover:text-zinc-300 font-sans leading-relaxed whitespace-normal break-words transition-colors">
                      {mod.subtitle}
                    </span>
                  </span>
                  <Icons.ChevronRight
                    aria-hidden="true"
                    className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition-[transform,color] shrink-0"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Нижний док действий в Thumb Zone */}
        <div className="px-4 sm:px-6 pt-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t border-white/[0.08] shrink-0">
          {allModulesCompleted ? (
            isRewardClaimed ? (
              <Button
                variant="secondary"
                fullWidth
                onClick={onExit}
                data-testid="tutorial-main-action-btn"
                className="min-h-[44px] text-xs font-bold uppercase tracking-wider touch-manipulation"
              >
                {tr.courseCompletedMenu}
              </Button>
            ) : (
              <Button
                variant="law"
                fullWidth
                disabled={claimState === "pending"}
                onClick={onFinish}
                data-testid="tutorial-main-action-btn"
                icon={<Icons.Coin className="w-4 h-4 text-amber-300" />}
                className="min-h-[44px] text-xs font-bold uppercase tracking-wider touch-manipulation"
              >
                {claimState === "pending"
                  ? tr.verifyingReward
                  : claimState === "failed"
                    ? tr.rewardRetry
                    : tr.claimReward}
              </Button>
            )
          ) : (
            <Button
              variant="secondary"
              fullWidth
              onClick={onExit}
              data-testid="tutorial-main-action-btn"
              className="min-h-[44px] text-xs font-bold uppercase tracking-wider touch-manipulation"
            >
              {tr.backToMenu}
            </Button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
