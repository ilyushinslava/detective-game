import React from "react";
import { Badge, Card } from "../ui";
import type { TutorialStepConfig } from "./tutorialTypes";

export interface TutorialGuidePanelProps {
  stepConfig: TutorialStepConfig;
  radarSignalText?: string | null;
  radarSignalTone?: "law" | "threat" | null;
}

export const TutorialGuidePanel: React.FC<TutorialGuidePanelProps> = ({
  stepConfig,
  radarSignalText = null,
  radarSignalTone = null,
}) => {
  const isThreatRole = stepConfig.neighborRole === "red";

  return (
    <div
      data-testid="tutorial-guide-panel"
      className="w-full px-3 sm:px-4 py-1 shrink-0 z-elevated flex items-center justify-center"
    >
      <Card
        variant={isThreatRole ? "default" : "accent"}
        className={`neo-panel w-full max-w-md lg:max-w-xl px-3.5 py-2 flex flex-col gap-1 ${
          isThreatRole ? "border-rose-500/35 border-t-rose-400/60" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-xs sm:text-sm font-bold text-zinc-100 uppercase tracking-wider leading-tight whitespace-normal break-words">
            {stepConfig.title}
          </span>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {radarSignalText && (
              <Badge
                variant={radarSignalTone === "threat" ? "threat" : "law"}
                pill
                className="shrink-0 !text-[11px]"
              >
                {radarSignalText}
              </Badge>
            )}
            <Badge
              variant={isThreatRole ? "threat" : "law"}
              pill
              className="shrink-0 !text-[11px]"
            >
              ШАГ {stepConfig.step}/{stepConfig.totalSteps}
            </Badge>
          </div>
        </div>

        <p className="text-xs text-zinc-200 font-sans leading-snug m-0 whitespace-normal break-words">
          {stepConfig.instruction}
        </p>
      </Card>
    </div>
  );
};
