import React from "react";
import { useTranslation } from "../../i18n/context";
import type { TutorialStepConfig } from "./tutorialTypes";

export interface TutorialGuidePanelProps {
  stepConfig: TutorialStepConfig;
  errorHint: string | null;
  isModuleFinished: boolean;
  radarSignalText?: string | null;
  radarSignalTone?: "law" | "threat" | null;
}

export const TutorialGuidePanel: React.FC<TutorialGuidePanelProps> = ({
  stepConfig,
  errorHint,
  isModuleFinished,
  radarSignalText,
  radarSignalTone,
}) => {
  const { lang } = useTranslation();

  return (
    <div
      data-testid="tutorial-guide-panel"
      aria-live="polite"
      className="w-full h-[60px] sm:h-[64px] shrink-0 px-3 sm:px-4 flex items-center justify-center text-center text-xs sm:text-sm leading-snug text-zinc-200 border-b border-white/5 bg-background-surface/50 overflow-hidden"
    >
      <div className="w-full max-w-xl">
        {isModuleFinished ? (
          <p className="text-blue-300 font-semibold">
            {lang === "en"
              ? 'Case closed. Tap "Finish Lesson".'
              : "Дело закрыто. Нажмите «Завершить урок»."}
          </p>
        ) : errorHint ? (
          <p role="alert" data-testid="tutorial-error-hint" className="text-rose-300 font-medium">
            {errorHint}
          </p>
        ) : (
          <p>
            {radarSignalText && (
              <strong className={radarSignalTone === "threat" ? "text-rose-400" : "text-blue-400"}>
                {radarSignalText}.{" "}
              </strong>
            )}
            {stepConfig.instruction}
          </p>
        )}
      </div>
    </div>
  );
};
