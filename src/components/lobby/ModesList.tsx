import React from "react";
import type { GameModeType } from "../../types/game";
import type { GameModeCardData } from "../../constants/gameMeta";
import { Button } from "../ui/Button";
import { Icons } from "../ui/Icons";
import { useTranslation } from "../../i18n/context";

export interface ModesListProps {
  modes: Array<GameModeCardData & { icon?: React.ComponentType<{ className?: string }> }>;
  modeBanners: Record<GameModeType, string>;
  onBack: () => void;
  onSelectMode: (modeId: GameModeType) => void;
}

export const ModesList: React.FC<ModesListProps> = ({
  modes,
  modeBanners,
  onBack,
  onSelectMode,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex-1 flex flex-col bg-background-main overflow-hidden w-full h-full">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:pb-3 shrink-0 border-b border-border-subtle bg-background-main">
        <Button variant="ghost" onClick={onBack} className="justify-self-start h-11 min-h-[44px] px-1.5 sm:px-2 text-zinc-400 hover:text-white gap-1 min-w-0">
          <Icons.ChevronLeft className="w-5 h-5 shrink-0" />
          <span className="text-[11px] font-black uppercase tracking-wider sm:tracking-widest">{t.modeDetail.back}</span>
        </Button>
        <h2 className="text-sm md:text-base font-black tracking-wider sm:tracking-widest text-zinc-100 uppercase text-center whitespace-nowrap">
          {t.modesList.title}
        </h2>
        <div aria-hidden="true" />
      </div>

      <div className="flex-1 flex flex-col max-w-2xl mx-auto w-full px-3 sm:px-6 py-2 sm:py-6 [@media(max-height:450px)]:py-1 touch-pan-y pb-[max(0.5rem,env(safe-area-inset-bottom))] min-h-0 overflow-y-auto overscroll-contain custom-scrollbar">
        <div className="my-auto shrink-0 flex flex-col divide-y divide-white/[0.08] border-y border-white/[0.08] w-full">
          {modes.map((mode) => {
            const ModeIcon = mode.icon || Icons.Crosshair;
            const bannerPath = modeBanners[mode.id];
            const base = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");
            const bannerSrc = bannerPath ? `${base}${bannerPath.startsWith("/") ? bannerPath : "/" + bannerPath}` : null;
            const isThreatMode = mode.id === "MANIAC_VS_OPERATIVE" || mode.id === "LINE_UP";

            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onSelectMode(mode.id)}
                className={`relative w-full flex items-center gap-3.5 sm:gap-4 px-2 sm:px-3 py-3 sm:py-4 [@media(max-height:450px)]:py-2 hover:bg-white/[0.03] active:bg-white/[0.06] transition-colors cursor-pointer touch-manipulation group text-left min-h-[68px] sm:min-h-[84px] [@media(max-height:450px)]:min-h-[56px] overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset ${
                  isThreatMode
                    ? "focus-visible:ring-rose-500/75"
                    : "focus-visible:ring-blue-500/75"
                }`}
              >
                {bannerSrc && (
                  <div
                    aria-hidden="true"
                    className="absolute right-0 top-0 bottom-0 w-2/5 overflow-hidden pointer-events-none opacity-20 group-hover:opacity-35 transition-opacity"
                    style={{
                      maskImage: "linear-gradient(to right, transparent 0%, black 55%)",
                      WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 55%)",
                    }}
                  >
                    <img src={bannerSrc} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover object-center" />
                  </div>
                )}

                <span
                  aria-hidden="true"
                  className={`relative z-10 w-1 self-stretch rounded-full shrink-0 ${
                    isThreatMode ? "bg-rose-500/80" : "bg-blue-500/80"
                  }`}
                />

                <div className="relative z-10 w-9 h-9 rounded-neo-control bg-white/[0.03] border border-white/[0.08] flex items-center justify-center shrink-0" aria-hidden="true">
                  <ModeIcon className={`w-5 h-5 ${isThreatMode ? "text-rose-400" : "text-blue-400"}`} />
                </div>

                <div className="relative z-10 flex-1 min-w-0 flex flex-col gap-0.5 sm:gap-1">
                  <div className="flex items-baseline gap-2.5 flex-wrap">
                    <h3 className="font-display font-black text-base sm:text-lg text-zinc-100 uppercase tracking-wide whitespace-normal leading-tight group-hover:text-white transition-colors">
                      {mode.title}
                    </h3>
                    {mode.players && (
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400 shrink-0">
                        {mode.players}
                      </span>
                    )}
                  </div>
                  {(mode.shortDesc || mode.description) && (
                    <p className="text-xs font-sans text-zinc-400 group-hover:text-zinc-300 transition-colors leading-snug whitespace-normal">
                      {mode.shortDesc || mode.description}
                    </p>
                  )}
                </div>

                <Icons.ChevronRight aria-hidden="true" className="relative z-10 w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-[transform,color] shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
