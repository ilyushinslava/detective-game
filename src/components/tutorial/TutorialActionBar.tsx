import React from "react";
import { Button } from "../ui";
import { getCharacterPortraitPath } from "../../constants/characterImages";
import type { Character } from "../../types/game";
import type { TutorialStepConfig } from "./tutorialTypes";

export interface TutorialActionBarProps {
  stepConfig: TutorialStepConfig;
  isActionEnabled: boolean;
  isModuleFinished: boolean;
  handCards?: Character[];
  selectedCardId?: string | null;
  errorHint?: string | null;
  onSelectHandCard?: (id: string) => void;
  onActionButtonClick: () => void;
  onFinishModuleClick: () => void;
}

export const TutorialActionBar: React.FC<TutorialActionBarProps> = ({
  stepConfig,
  isActionEnabled,
  isModuleFinished,
  handCards = [],
  selectedCardId = null,
  errorHint = null,
  onSelectHandCard,
  onActionButtonClick,
  onFinishModuleClick,
}) => {
  const defaultHint =
    stepConfig.hintMessage ||
    (stepConfig.actionType === "SHIFT"
      ? "Нажмите на подсвеченную стрелку"
      : "Выберите персонажа в радиусе 3×3");

  const variant =
    stepConfig.buttonVariant === "danger"
      ? "danger"
      : stepConfig.buttonVariant === "secondary"
        ? "secondary"
        : "law";

  const isThreatRole = stepConfig.neighborRole === "red";
  const showHandStrip = !isModuleFinished && handCards.length > 0 && Boolean(stepConfig.handSource);

  return (
    <div className="shrink-0 w-full flex flex-col items-center justify-center gap-2 px-3 sm:px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-background-panel/95 border-t border-border-subtle shadow-neo-status z-dock">
      {/* Компактная плашка карт руки в стиле Neo-Noir */}
      {showHandStrip && (
        <div
          data-testid="tutorial-hand-strip"
          className="neo-panel w-full max-w-md lg:max-w-xl px-2.5 py-2 flex flex-col gap-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-mono font-bold uppercase tracking-wider ${
                isThreatRole ? "text-rose-400" : "text-blue-400"
              }`}
            >
              {stepConfig.handTitle || "Карты в руке"}
            </span>
            <span className="text-[11px] font-sans text-zinc-400">
              Выберите карту
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {handCards.map((card) => {
              const isSelected = selectedCardId === card.id;
              const isAllowed = Boolean(
                stepConfig.allowedCardIds?.includes(card.id)
              );

              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`tutorial-hand-card-${card.id}`}
                  onClick={() => onSelectHandCard?.(card.id)}
                  className={`min-h-[44px] px-2 py-1.5 rounded-neo-control border flex items-center gap-2 text-left transition-colors touch-manipulation cursor-pointer ${
                    isSelected
                      ? isThreatRole
                        ? "bg-rose-950/75 border-rose-500 ring-1 ring-rose-400/70 text-white"
                        : "bg-blue-950/75 border-blue-500 ring-1 ring-blue-400/70 text-white"
                      : isAllowed
                        ? isThreatRole
                          ? "bg-background-surface/95 border-rose-500/50 hover:border-rose-400 text-zinc-100"
                          : "bg-background-surface/95 border-blue-500/50 hover:border-blue-400 text-zinc-100"
                        : "bg-background-surface/65 border-border-subtle text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span className="w-7 h-7 rounded-neo-card-compact overflow-hidden border border-white/15 shrink-0 bg-background-main">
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
        </div>
      )}

      {/* Основной слот кнопки действия или подсказки / ошибки 3×3 */}
      <div className="w-full max-w-md flex flex-col items-center justify-center gap-1.5">
        {errorHint && !isModuleFinished && (
          <div
            role="alert"
            data-testid="tutorial-error-hint"
            className="w-full px-3 py-1.5 rounded-neo-control bg-rose-950/70 border border-rose-500/60 text-center"
          >
            <span className="text-xs font-sans font-medium text-rose-200 leading-snug whitespace-normal break-words">
              {errorHint}
            </span>
          </div>
        )}

        <div className="w-full flex items-center justify-center min-h-[44px]">
          {isModuleFinished ? (
            <Button
              variant="law"
              fullWidth
              onClick={onFinishModuleClick}
              className="min-h-[44px] h-11 sm:h-12 touch-manipulation text-xs font-bold tracking-wider uppercase"
            >
              Завершить урок
            </Button>
          ) : stepConfig.buttonLabel && isActionEnabled ? (
            <Button
              variant={variant}
              fullWidth
              onClick={onActionButtonClick}
              className="min-h-[44px] h-11 sm:h-12 touch-manipulation text-xs font-bold tracking-wider uppercase"
            >
              {stepConfig.buttonLabel}
            </Button>
          ) : (
            <div className="w-full min-h-[44px] px-3 py-2 rounded-neo-control bg-background-surface/90 border border-border-subtle flex items-center justify-center text-center">
              <span className="text-xs font-sans text-zinc-300 leading-snug whitespace-normal break-words">
                {defaultHint}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
