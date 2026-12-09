import React from "react";
import { Badge, Card } from "../ui";
import type { TutorialStepConfig } from "./tutorialTypes";

export interface TutorialGuidePanelProps {
  stepConfig: TutorialStepConfig;
}

export const TutorialGuidePanel: React.FC<TutorialGuidePanelProps> = ({
  stepConfig,
}) => {
  const isThreatRole = stepConfig.neighborRole === "red";

  return (
    <div
      data-testid="tutorial-guide-panel"
      className="w-full px-3 sm:px-4 py-1.5 shrink-0 z-elevated flex items-center justify-center"
    >
      <Card
        variant={isThreatRole ? "default" : "accent"}
        className={`neo-panel w-full max-w-md lg:max-w-xl px-3.5 py-2.5 flex flex-col gap-1.5 ${
          isThreatRole ? "border-rose-500/35 border-t-rose-400/60" : ""
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-xs sm:text-sm font-bold text-zinc-100 uppercase tracking-wider leading-tight whitespace-normal break-words">
            {stepConfig.title}
          </span>
          <Badge
            variant={isThreatRole ? "threat" : "law"}
            pill
            className="shrink-0 !text-[11px]"
          >
            ШАГ {stepConfig.step}/{stepConfig.totalSteps}
          </Badge>
        </div>

        <p className="text-xs text-zinc-200 font-sans leading-snug m-0 whitespace-normal break-words">
          {stepConfig.instruction}
        </p>
      </Card>
    </div>
  );
};
