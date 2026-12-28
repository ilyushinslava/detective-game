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

      <div className="flex-1 flex flex-col max-w-4xl mx-auto w-full px-3 sm:px-4 py-1.5 sm:py-6 [@media(max-height:450px)]:pt-1 touch-pan-y pb-[max(0.5rem,env(safe-area-inset-bottom))] min-h-0 overflow-y-auto overscroll-contain custom-scrollbar">
        <div className="my-auto shrink-0 grid grid-cols-1 md:grid-cols-2 gap-1.5 sm:gap-4 w-full">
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
                className={`w-full neo-dossier-folder ${
                  isThreatMode
                    ? "neo-dossier-folder--threat hover:border-rose-500/70 focus-visible:ring-rose-500/75"
                    : "neo-dossier-folder--law hover:border-blue-500/70 focus-visible:ring-blue-500/75"
                } hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer touch-manipulation group text-left min-h-[76px] sm:min-h-[124px] [@media(max-height:450px)]:min-h-[96px] focus-visible:outline-none focus-visible:ring-2`}
              >
                <div aria-hidden="true" className="neo-dossier-folder-spine" />
                <div className="neo-dossier-stub w-12 px-1 gap-1.5" aria-hidden="true">
                  <ModeIcon className={`w-5 h-5 ${isThreatMode ? "text-rose-400" : "text-blue-400"}`} />
                </div>

                <div className="relative flex-1 min-w-0 p-2 sm:p-5 [@media(max-height:450px)]:p-2 flex flex-col justify-between overflow-hidden">
                  {bannerSrc && (
                    <div
                      aria-hidden="true"
                      className="absolute right-0 top-0 bottom-0 w-1/2 overflow-hidden pointer-events-none opacity-25 group-hover:opacity-40 transition-opacity"
                      style={{
                        maskImage: "linear-gradient(to right, transparent 0%, black 45%)",
                        WebkitMaskImage: "linear-gradient(to right, transparent 0%, black 45%)",
                      }}
                    >
                      <img src={bannerSrc} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover object-center" />
                    </div>
                  )}
                  <div className="relative z-10 flex items-center justify-between gap-2 w-full">
                    {mode.players ? (
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                        {mode.players}
                      </span>
                    ) : (
                      <span />
                    )}
                    <Icons.ChevronRight aria-hidden="true" className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-[transform,color] shrink-0" />
                  </div>

                  <div className="relative z-10 mt-1 sm:mt-3 pt-1 sm:pt-2 border-t border-white/10">
                    <h3 className="font-display font-black text-base sm:text-lg text-zinc-100 uppercase tracking-wide whitespace-normal leading-tight group-hover:text-white transition-colors">
                      {mode.title}
                    </h3>
                    {(mode.shortDesc || mode.description) && (
                      <p className="mt-0.5 sm:mt-1 text-xs font-sans text-zinc-400 group-hover:text-zinc-300 transition-colors leading-snug whitespace-normal">
                        {mode.shortDesc || mode.description}
                      </p>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
