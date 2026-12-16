import React from "react";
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
  if (isModuleFinished) return null;

  return (
    <div
      data-testid="tutorial-guide-panel"
      aria-live="polite"
      className="w-full max-w-xl self-center shrink-0 px-3 py-1 text-center text-xs sm:text-sm leading-snug text-zinc-200"
    >
      {errorHint ? (
        <p role="alert" data-testid="tutorial-error-hint" className="text-rose-300">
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
  );
};
