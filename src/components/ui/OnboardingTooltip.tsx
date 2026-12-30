import { useTranslation } from "../../i18n/context";
import React, { useEffect } from "react";

export interface OnboardingTooltipProps {
  message: string;
  onDismiss: () => void;
  placement?: "top" | "bottom" | "inline";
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
  const { t: { gameplay: g } } = useTranslation();

  // Лёгкий пропуск подсказки по Escape без захвата или сброса фокуса (в т.ч. пульта ТВ)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onDismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onDismiss]);
  const isThreat = tone === "threat";
  const borderClass = isThreat
    ? "border-rose-500/55 border-l-2 border-l-rose-500 border-t-rose-300/60 shadow-neo-notice"
    : "border-blue-500/55 border-l-2 border-l-blue-500 border-t-blue-300/60 shadow-neo-notice";
  const iconWrapClass = isThreat
    ? "bg-rose-950/90 border-rose-500/50 text-rose-200"
    : "bg-blue-950/90 border-blue-500/50 text-blue-200";
  const arrowBorderClass = isThreat
    ? "border-rose-500/55"
    : "border-blue-500/55";

  const isInline = placement === "inline";
  const positionClass = isInline
    ? "relative mb-1.5"
    : placement === "top"
      ? "absolute left-0 right-0 bottom-full mb-2 z-30"
      : "absolute left-0 right-0 top-full mt-2 z-30";

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`${positionClass} pointer-events-auto ${className}`}
    >
      <div
        className={`relative flex items-center gap-2.5 pl-3 pr-1.5 py-1.5 rounded-neo-control bg-background-panel border text-zinc-100 ${borderClass}`}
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

        <p className="flex-1 min-w-0 text-xs leading-snug font-sans font-medium text-zinc-100 whitespace-normal break-words">
          {message}
        </p>

        <button
          type="button"
          onClick={onDismiss}
          data-testid={`${testId}-close`}
          aria-label={g.dismissTip}
          title={g.dismissTip}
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

        {!isInline && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-6 w-2.5 h-2.5 rotate-45 bg-background-panel border ${arrowBorderClass} ${
              placement === "top"
                ? "-bottom-[6px] border-t-0 border-l-0"
                : "-top-[6px] border-b-0 border-r-0"
            }`}
          />
        )}
      </div>
    </div>
  );
};
