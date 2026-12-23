import { useTranslation } from "../../i18n/context";
import React, { useState, useEffect } from "react";

export interface ThinkingBannerProps {
  label?: string;
  className?: string;
}

export const ThinkingBanner: React.FC<ThinkingBannerProps> = ({
  label,
  className = "",
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [dots, setDots] = useState("");

  useEffect(() => {
    const timer = setInterval(() => {
      setDots((prev) => (prev.length >= 3 ? "" : prev + "."));
    }, 450);
    return () => clearInterval(timer);
  }, []);

  return (
    <div
      data-testid="ai-thinking-banner"
      className={`neo-clearance-tag neo-clearance-tag--law w-full max-w-sm mx-auto min-h-[44px] pr-4 select-none ${className}`}
    >
      <div className="neo-clearance-spine" />
      <div className="flex items-center gap-2.5 min-w-0 px-3.5 py-2.5">
        <span className="inline-flex rounded-full h-2 w-2 shrink-0 bg-blue-500 shadow-[0_0_8px_rgba(37,99,235,0.85)]" />
        <span className="font-display text-xs sm:text-sm font-black uppercase tracking-wider text-zinc-100 leading-snug">
          {label ?? g.analyzing}
          <span className="inline-block w-4 text-left font-mono text-blue-400">{dots}</span>
        </span>
      </div>
    </div>
  );
};
