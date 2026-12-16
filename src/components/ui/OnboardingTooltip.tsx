import React from "react";

export interface OnboardingTooltipProps {
  message: string;
  onDismiss: () => void;
  placement?: "top" | "bottom";
  tone?: "law" | "threat";
  testId?: string;
  className?: string;
}

export const OnboardingTooltip: React.FC<OnboardingTooltipProps> = ({
  message,
  onDismiss,
  placement = "top",
  tone = "law",
  testId = "onboarding-tooltip",
  className = "",
}) => {
  const isThreat = tone === "threat";
  const borderClass = isThreat
    ? "border-rose-500/50 border-t-rose-300/60 shadow-[0_12px_28px_rgba(0,0,0,0.75),0_0_16px_rgba(225,29,72,0.22)]"
    : "border-blue-500/50 border-t-blue-300/60 shadow-[0_12px_28px_rgba(0,0,0,0.75),0_0_16px_rgba(37,99,235,0.24)]";
  const iconWrapClass = isThreat
    ? "bg-rose-950/85 border-rose-500/45 text-rose-300"
    : "bg-blue-950/85 border-blue-500/45 text-blue-300";
  const arrowBorderClass = isThreat
    ? "border-rose-500/50"
    : "border-blue-500/50";

  const positionClass =
    placement === "top"
      ? "bottom-full mb-2"
      : "top-full mt-2";

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`absolute left-0 right-0 ${positionClass} z-30 pointer-events-auto ${className}`}
    >
      <div
        className={`relative flex items-center gap-2.5 pl-3 pr-1.5 py-1.5 rounded-neo-control bg-background-panel/95 sm:backdrop-blur-md border text-zinc-100 ${borderClass}`}
      >
        <span
          aria-hidden="true"
          className={`w-7 h-7 rounded-neo-badge border shrink-0 flex items-center justify-center ${iconWrapClass}`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
          >
            <circle cx="12" cy="12" r="9" />
            <line x1="12" y1="10" x2="12" y2="16" />
            <line x1="12" y1="7" x2="12.01" y2="7" />
          </svg>
        </span>

        <p className="flex-1 min-w-0 text-xs leading-snug font-sans text-zinc-100 whitespace-normal break-words">
          {message}
        </p>

        <button
          type="button"
          onClick={onDismiss}
          data-testid={`${testId}-close`}
          aria-label="Закрыть подсказку"
          title="Закрыть подсказку"
          className="w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-lg flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 active:scale-95 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4"
            aria-hidden="true"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-6 w-2.5 h-2.5 rotate-45 bg-background-panel border ${arrowBorderClass} ${
            placement === "top"
              ? "-bottom-[6px] border-t-0 border-l-0"
              : "-top-[6px] border-b-0 border-r-0"
          }`}
        />
      </div>
    </div>
  );
};
