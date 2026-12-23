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
  const { lang } = useTranslation();
  const isEn = lang === "en";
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
      <div className="w-full max-w-lg md:max-w-3xl mx-auto h-full flex flex-col justify-between relative overflow-hidden bg-background-surface/95 md:border-x md:border-border-subtle shadow-neo-tv-panel">
        {/* Шапка Академии */}
        <header className="flex items-center justify-between gap-3 px-4 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1 shrink-0 border-b border-border-subtle bg-background-panel/90 shadow-neo-status">
          <Button
            ref={closeRef}
            variant="secondary"
            onClick={onExit}
            aria-label={isEn ? "Back to Main Menu" : "В главное меню"}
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
            <span className="text-[11px] font-mono text-blue-400 uppercase tracking-widest font-semibold leading-tight">
              {isEn ? "Training" : "Обучение"}
            </span>
            <h2 className="font-display text-base sm:text-lg font-bold tracking-wider text-zinc-100 uppercase leading-tight whitespace-normal break-words">
              {isEn ? "Detective Academy" : "Академия детективов"}
            </h2>
          </div>

          <div className="shrink-0 flex items-center justify-end">
            <Badge
              variant={allModulesCompleted ? "law" : "neutral"}
              pill
              className="!text-[11px] px-2.5 py-1 whitespace-nowrap"
            >
              <span>{isEn ? "Completed:" : "Пройдено:"}</span>
              <b className="text-blue-400 font-mono font-bold">
                {completedCount}
              </b>
              <span className="font-mono text-zinc-400">/{totalModules}</span>
            </Badge>
          </div>
        </header>

        {/* Список 4 модулей (дел Академии) */}
        <div className="flex-1 min-h-0 px-3 py-1 flex flex-col">
          <div className="my-auto grid grid-cols-1 [@media(max-height:520px)_and_(min-width:540px)]:grid-cols-2 gap-1 sm:gap-2 w-full">
            {modulesList.map((mod) => {
              const isCompleted = completedModules.includes(mod.id);

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onStartModule(mod.id)}
                  data-testid={`tutorial-module-card-${mod.id}`}
                  className={`neo-dossier-folder ${isCompleted ? "neo-dossier-folder--law" : "neo-dossier-folder--threat"} neo-control w-full text-left cursor-pointer touch-manipulation min-h-[44px]`}
                >
                  <span aria-hidden="true" className="neo-dossier-folder-spine" />
                  <span aria-hidden="true" className="neo-dossier-stub w-3" />
                  <span className="block min-w-0 flex-1 p-2 [@media(min-height:740px)]:p-3.5">
                  <div className="flex items-start justify-between gap-1">
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-blue-400">
                        {mod.caseNumber}
                      </span>
                      <span className="font-display text-sm sm:text-base font-bold text-white uppercase tracking-wide leading-snug whitespace-normal break-words">
                        {mod.title}
                      </span>
                    </div>

                    {isCompleted ? (
                      <span
                        data-testid={`tutorial-module-status-${mod.id}`}
                        className="tv-law-stamp shrink-0 inline-flex items-center px-2.5 py-1 rounded-neo-card-compact font-mono text-[11px] font-bold uppercase tracking-wider text-blue-100 -rotate-2"
                      >
                        {isEn ? "COMPLETED" : "ПРОЙДЕНО"}
                      </span>
                    ) : (
                      <Badge
                        data-testid={`tutorial-module-status-${mod.id}`}
                        variant="neutral"
                        className="shrink-0 !text-[11px] px-2.5 py-1"
                      >
                        {isEn ? "AVAILABLE" : "ДОСТУПНО"}
                      </Badge>
                    )}
                  </div>

                  <span className="hidden [@media(min-height:640px)]:block text-xs text-zinc-300 font-sans leading-relaxed whitespace-normal break-words">
                    {mod.subtitle}
                  </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Нижний док действий в Thumb Zone */}
        <div className="px-4 sm:px-6 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] bg-background-panel/90 border-t border-border-subtle shrink-0">
          {allModulesCompleted ? (
            isRewardClaimed ? (
              <Button
                variant="secondary"
                fullWidth
                onClick={onExit}
                data-testid="tutorial-main-action-btn"
                className="min-h-[44px] text-xs font-bold uppercase tracking-wider touch-manipulation"
              >
                {isEn ? "Course Completed (Menu)" : "Курс пройден (В меню)"}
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
                  ? isEn
                    ? "Verifying reward…"
                    : "Проверяем начисление…"
                  : claimState === "failed"
                    ? isEn
                      ? "Reward not confirmed. Retry"
                      : "Начисление не подтверждено. Повторить"
                    : isEn
                      ? "Complete Course (+500 coins)"
                      : "Завершить курс (+500 монет)"}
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
              {isEn ? "Back to Main Menu" : "В главное меню"}
            </Button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
