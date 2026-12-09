import React from "react";
import { Button } from "../ui";
import type { TutorialStepConfig } from "./tutorialTypes";

export interface TutorialActionBarProps {
  stepConfig: TutorialStepConfig;
  isActionEnabled: boolean;
  isModuleFinished: boolean;
  onActionButtonClick: () => void;
  onFinishModuleClick: () => void;
}

export const TutorialActionBar: React.FC<TutorialActionBarProps> = ({
  stepConfig,
  isActionEnabled,
  isModuleFinished,
  onActionButtonClick,
  onFinishModuleClick,
}) => {
  const defaultHint =
    stepConfig.hintMessage ||
    (stepConfig.actionType === "SHIFT"
      ? "Нажмите на подсвеченную стрелку"
      : "Выберите персонажа на доске");

  const variant =
    stepConfig.buttonVariant === "danger"
      ? "danger"
      : stepConfig.buttonVariant === "secondary"
        ? "secondary"
        : "law";

  return (
    <div className="shrink-0 w-full flex items-center justify-center px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-background-panel/90 border-t border-border-subtle shadow-neo-status z-dock">
      <div className="w-full max-w-md flex items-center justify-center min-h-[44px]">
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
  );
};
