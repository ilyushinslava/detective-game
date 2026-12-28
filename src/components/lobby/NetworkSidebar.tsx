import React from "react";
import { BiometricSlider } from "../BiometricSlider";
import { Icons } from "../ui/Icons";
import { useTranslation } from "../../i18n/context";
import { formatPlural } from "../../i18n/plural";
import { ru } from "../../i18n/ru";

export interface NetworkSidebarProps {
  hasActiveGame: boolean;
  onResumeGame?: () => void;
  isCreating: boolean;
  onQuickPlay: () => void;
  onCancelQuickPlay?: () => void;
  onOpenOnline: () => void;
  onlineRoomsCount?: number;
  className?: string;
  t: {
    menu: {
      resume?: string;
      quickPlay?: string;
      searching?: string;
    };
  };
}

export const NetworkSidebar: React.FC<NetworkSidebarProps> = ({
  hasActiveGame,
  onResumeGame,
  isCreating,
  onQuickPlay,
  onCancelQuickPlay,
  onOpenOnline,
  onlineRoomsCount = 0,
  className = "",
  t,
}) => {
  const { t: i18n, lang } = useTranslation();
  const menuText = { ...ru.menu, ...i18n?.menu };
  const roomsPlural = i18n?.plurals?.rooms ?? ru.plurals.rooms;

  return (
    <div className={`flex flex-col gap-3 xl:gap-4 h-full min-w-0 ${className}`}>
      {/* Секция: Возобновление расследования (если есть активный матч) */}
      {hasActiveGame && onResumeGame && (
        <button
          type="button"
          onClick={onResumeGame}
          className="w-full min-h-[44px] shrink-0 neo-dossier-folder neo-dossier-folder--law hover:border-blue-400/75 hover:-translate-y-0.5 active:scale-[0.99] transition-[transform,border-color] cursor-pointer group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus-visible:ring-offset-2 focus-visible:ring-offset-background-main"
        >
          <span aria-hidden="true" className="neo-dossier-folder-spine" />
          <div className="flex-1 p-2.5 xl:p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-blue-950/90 border border-blue-500/45 flex items-center justify-center text-blue-400 shadow-[0_0_12px_rgba(37,99,235,0.35)] shrink-0">
                <Icons.Play className="w-3.5 h-3.5" />
              </div>
              <div className="flex flex-col text-left min-w-0">
                <span className="text-[11px] font-mono uppercase tracking-widest text-blue-300 font-bold">
                  {menuText.activeCase}
                </span>
                <span className="text-xs xl:text-sm font-black uppercase tracking-wider text-white group-hover:text-blue-200 transition whitespace-normal leading-tight">
                  {t.menu.resume || menuText.resume}
                </span>
              </div>
            </div>
            <Icons.ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-1 transition-[transform,color] shrink-0" />
          </div>
        </button>
      )}

      {/* Блок 1: БЫСТРАЯ ИГРА (главный рубиновый акцент экрана) */}
      <div className="flex-1 min-h-0 neo-dossier-folder neo-dossier-folder--threat relative overflow-hidden">
        <div aria-hidden="true" className="neo-dossier-folder-spine" />
        <div aria-hidden="true" className="absolute -top-20 -right-20 w-64 h-64 bg-rose-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex-1 min-w-0 p-4 xl:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 xl:w-11 xl:h-11 rounded-neo-control bg-rose-950/80 border border-rose-500/45 flex items-center justify-center text-rose-400 shrink-0 shadow-[0_0_16px_rgba(225,29,72,0.28)]">
                <Icons.Fingerprint className="w-5 h-5 xl:w-6 xl:h-6" />
              </div>
              <div className="flex flex-col min-w-0">
                <h2 className="font-display font-black text-lg xl:text-xl text-white uppercase tracking-tight leading-tight whitespace-normal">
                  {t.menu.quickPlay || menuText.quickPlay}
                </h2>
                <p className="text-xs text-zinc-300/90 mt-1 leading-snug whitespace-normal">
                  {menuText.quickPlayDesc}
                </p>
              </div>
            </div>
          </div>

          <div className="w-full pt-3 border-t border-dashed border-rose-500/25">
            <BiometricSlider
              onTrigger={onQuickPlay}
              onCancel={onCancelQuickPlay}
              disabled={isCreating}
              text={isCreating ? (t.menu.searching || menuText.searching) : (t.menu.quickPlay || menuText.quickPlay)}
              price={250}
            />
          </div>
        </div>
      </div>

      {/* Блок 2: СЕТЕВЫЕ СТОЛЫ */}
      <div className="shrink-0 neo-dossier-folder neo-dossier-folder--law relative overflow-hidden">
        <div aria-hidden="true" className="neo-dossier-folder-spine" />
        <div aria-hidden="true" className="absolute -bottom-16 -right-16 w-48 h-48 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex-1 min-w-0 p-3.5 xl:p-4 flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 xl:w-8 xl:h-8 rounded-neo-badge bg-zinc-950/80 border border-white/10 flex items-center justify-center text-blue-300 shadow-inner shrink-0">
                  <Icons.Radar className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
                </div>
                <span className="text-sm xl:text-base font-display font-bold uppercase tracking-wider text-white block leading-tight whitespace-normal">
                  {menuText.networkTables}
                </span>
              </div>
              <span className="text-[11px] font-mono font-bold tabular-nums px-2.5 py-0.5 rounded-neo-badge bg-background-surface/90 border border-blue-500/30 text-blue-200 shrink-0">
                {formatPlural(onlineRoomsCount, roomsPlural, lang)}
              </span>
            </div>

            <p className="text-[11px] xl:text-xs text-zinc-400 leading-snug whitespace-normal">
              {menuText.networkTablesDesc}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenOnline}
            className="w-full min-h-[44px] h-11 px-4 rounded-neo-control neo-button-primary font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-[transform,background-color,border-color] active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/90 focus-visible:ring-offset-2 focus-visible:ring-offset-background-main"
          >
            <span>{menuText.openNetworkTables}</span>
            <Icons.ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
