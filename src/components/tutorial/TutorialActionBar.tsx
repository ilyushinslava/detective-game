import React from "react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import type { Character } from "../../types/game";
import type { TutorialStepConfig } from "./tutorialTypes";

export interface TutorialActionBarProps {
  stepConfig: TutorialStepConfig;
  isActionEnabled: boolean;
  isModuleFinished: boolean;
  handCards?: Character[];
  onSelectHandCard?: (id: string) => void;
  onActionButtonClick: () => void;
  onFinishModuleClick: () => void;
}

export const TutorialActionBar: React.FC<TutorialActionBarProps> = ({
  stepConfig,
  isActionEnabled,
  isModuleFinished,
  handCards = [],
  onSelectHandCard,
  onActionButtonClick,
  onFinishModuleClick,
}) => {
  const { lang } = useTranslation();
  const isEn = lang === "en";
  const variant =
    stepConfig.buttonVariant === "danger"
      ? "danger"
      : stepConfig.buttonVariant === "secondary"
        ? "secondary"
        : "law";

  const isThreatRole = stepConfig.neighborRole === "red";
  const showHandStrip =
    !isModuleFinished && !isActionEnabled && handCards.length > 0 && Boolean(stepConfig.handSource);
  const showIdleHint = !isModuleFinished && !showHandStrip && !isActionEnabled;

  return (
    <div className="shrink-0 w-full h-[64px] sm:h-[68px] flex items-center justify-center px-3 bg-background-panel/95 border-t border-border-subtle shadow-neo-status z-dock">
      {/* Компактная плашка карт руки в стиле Neo-Noir */}
      {showHandStrip && (
        <div
          data-testid="tutorial-hand-strip"
          className="w-full max-w-xl flex gap-1.5"
        >
          {handCards.map((card) => {
            const isAllowed = Boolean(
              stepConfig.allowedCardIds?.includes(card.id)
            );

            return (
              <button
                key={card.id}
                type="button"
                data-testid={`tutorial-hand-card-${card.id}`}
                onClick={() => onSelectHandCard?.(card.id)}
                className={`flex-1 min-w-[44px] min-h-[44px] max-h-[52px] px-2 py-1 rounded-neo-control border flex items-center gap-2 text-left transition-colors touch-manipulation cursor-pointer ${
                  isAllowed
                    ? isThreatRole
                      ? "bg-background-surface/95 border-rose-500/50 hover:border-rose-400 text-zinc-100"
                      : "bg-background-surface/95 border-blue-500/50 hover:border-blue-400 text-zinc-100"
                    : "bg-background-surface/65 border-border-subtle text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <span className="hidden sm:block w-7 h-7 rounded-neo-card-compact overflow-hidden border border-white/15 shrink-0 bg-background-main">
                  <img
                    src={getCharacterPortraitPath(card.id)}
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-cover grayscale contrast-125"
                  />
                </span>
                <span className="text-xs font-sans font-semibold leading-tight whitespace-normal break-words">
                  {card.name}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {showIdleHint && (
        <p className="text-xs text-zinc-400 font-medium text-center px-2">
          {stepConfig.actionType === "SHIFT"
            ? isEn
              ? "Tap the highlighted shift arrow at the edge of the board"
              : "Нажмите подсвеченную стрелку сдвига на краю поля"
            : isEn
              ? "Select the target character on the board"
              : "Выберите нужного персонажа на поле"}
        </p>
      )}

      {!showHandStrip && !showIdleHint && (
        <div className="w-full max-w-md">
          {isModuleFinished ? (
            <Button
              variant="law"
              fullWidth
              onClick={onFinishModuleClick}
              className="min-h-[44px] h-11 sm:h-12 touch-manipulation text-xs font-bold tracking-wider uppercase"
            >
              {isEn ? "Finish Lesson" : "Завершить урок"}
            </Button>
          ) : (
            <Button
              variant={variant}
              fullWidth
              onClick={onActionButtonClick}
              className="min-h-[44px] h-11 sm:h-12 touch-manipulation text-xs font-bold tracking-wider uppercase"
            >
              {stepConfig.buttonLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
