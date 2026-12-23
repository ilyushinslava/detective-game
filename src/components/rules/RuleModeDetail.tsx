import React from "react";
import type { ModeInfo } from "./rulesData";
import { useTranslation } from "../../i18n/context";

export interface RuleModeDetailProps {
  currentMode: ModeInfo;
  bannerSrc?: string;
  onOpenBanner: (e: React.MouseEvent, src: string, title: string) => void;
  onBannerError: () => void;
}

export const RuleModeDetail: React.FC<RuleModeDetailProps> = ({
  currentMode,
  bannerSrc,
  onOpenBanner,
  onBannerError,
}) => {
  const { t } = useTranslation();
  const r = t.rules;

  return (
    <>
      <div
        onClick={(e) => {
          if (bannerSrc) {
            onOpenBanner(e, bannerSrc, currentMode.title);
          }
        }}
        className={`relative w-full h-[100px] sm:h-[130px] rounded-neo-panel overflow-hidden mb-3.5 shrink-0 border ${currentMode.borderColor || "border-white/15"} border-t-white/35 shadow-xl cursor-pointer group select-none bg-background-main bg-gradient-to-r ${currentMode.bannerGradient || "from-blue-950 via-background-surface/70 to-transparent"}`}
        title={r.openImage}
      >
        <span className="neo-vf-corner neo-vf-tl" />
        <span className="neo-vf-corner neo-vf-tr" />
        <span className="neo-vf-corner neo-vf-bl" />
        <span className="neo-vf-corner neo-vf-br" />
        {bannerSrc && (
          <img
            src={bannerSrc}
            alt={currentMode.title}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-85 group-hover:scale-105 transition-transform duration-500 pointer-events-none"
            onError={onBannerError}
          />
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent pointer-events-none" />

        {bannerSrc && (
          <div className="absolute top-2.5 right-2.5 z-10 flex items-center justify-center p-1.5 rounded-full bg-black/75 sm:bg-black/60 sm:backdrop-blur-md border border-white/10 opacity-85 group-hover:opacity-100 transition-opacity pointer-events-none">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="w-3.5 h-3.5 text-zinc-300"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
              <line x1="11" y1="8" x2="11" y2="14" />
              <line x1="8" y1="11" x2="14" y2="11" />
            </svg>
          </div>
        )}

        <div className="absolute bottom-2.5 left-3.5 right-3.5 z-10 flex items-end justify-between pointer-events-none">
          <div>
            <span className={`text-[11px] font-mono font-bold tracking-widest uppercase block mb-0.5 ${currentMode.badgeColor}`}>
              {currentMode.badge}
            </span>
            <h3 className="text-base sm:text-lg font-black uppercase tracking-wider text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              {currentMode.title}
            </h3>
          </div>
        </div>
      </div>

      <div className="overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain space-y-3.5 text-left text-xs text-zinc-300 pr-1 pb-2 custom-scrollbar flex-1 min-h-0">
        <p className="neo-dossier-folder flex-col text-xs text-zinc-300 leading-relaxed font-normal tracking-normal p-3">
          {currentMode.desc}
        </p>

        <div className="space-y-1.5">
          <span className="font-mono font-bold text-zinc-400 block text-[11px] uppercase tracking-widest">
            {r.goalsHeader}
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="neo-dossier-folder flex-col p-3 space-y-1.5">
              <span
                className={`text-[11px] font-mono font-bold uppercase px-2 py-0.5 rounded-neo-badge inline-block self-start ${currentMode.role1.badgeColor}`}
              >
                {currentMode.role1.name}
              </span>
              <p className="text-[11px] text-zinc-300 leading-snug">
                {currentMode.role1.goal}
              </p>
            </div>
            <div className="neo-dossier-folder flex-col p-3 space-y-1.5">
              <span
                className={`text-[11px] font-mono font-bold uppercase px-2 py-0.5 rounded-neo-badge inline-block self-start ${currentMode.role2.badgeColor}`}
              >
                {currentMode.role2.name}
              </span>
              <p className="text-[11px] text-zinc-300 leading-snug">
                {currentMode.role2.goal}
              </p>
            </div>
          </div>
        </div>

        <div className="neo-dossier-perforation space-y-1.5 pt-3">
          <span className="font-mono font-bold text-zinc-400 block text-[11px] uppercase tracking-widest">
            {r.mechanicsHeader}
          </span>
          <div className="space-y-2">
            {currentMode.mechanics.map((m, idx) => (
              <div
                key={idx}
                className="neo-dossier-folder flex-col p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase text-zinc-100 tracking-wider">
                    {m.name}
                  </span>
                  {m.tag && (
                    <span className="text-[11px] font-mono font-bold tracking-wider text-zinc-400 uppercase bg-background-main/85 px-2 py-0.5 rounded-neo-badge border border-white/10 shrink-0">
                      {m.tag}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed font-sans">
                  {m.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
};
