import React from "react";
import { BiometricSlider } from "../BiometricSlider";
import { Icons } from "../ui/Icons";
import { useTranslation } from "../../i18n/context";
import { ru } from "../../i18n/ru";

export interface NetworkSidebarProps {
  hasActiveGame?: boolean;
  onResumeGame?: () => void;
  isCreating: boolean;
  onQuickPlay: () => void;
  onCancelQuickPlay?: () => void;
  onOpenOnline?: () => void;
  onlineRoomsCount?: number;
  className?: string;
  t: {
    menu: {
      resume?: string;
      quickPlay?: string;
      searching?: string;
      soloAction?: string;
    };
  };
}

export const NetworkSidebar: React.FC<NetworkSidebarProps> = ({
  isCreating,
  onQuickPlay,
  onCancelQuickPlay,
  className = "",
  t,
}) => {
  const { t: i18n } = useTranslation();
  const menuText = { ...ru.menu, ...i18n?.menu, ...t?.menu };

  return (
    <div className={`neo-dossier-folder neo-dossier-folder--threat relative overflow-hidden h-full min-w-0 ${className}`}>
      <div aria-hidden="true" className="neo-dossier-folder-spine" />
      <div aria-hidden="true" className="neo-dossier-stub w-11 xl:w-12 px-1">
        <div className="flex items-center justify-center text-rose-400">
          <Icons.Play className="w-5 h-5 xl:w-6 xl:h-6" />
        </div>
      </div>
      <div aria-hidden="true" className="absolute -top-20 -right-20 w-56 h-56 bg-rose-600/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 flex-1 min-w-0 p-4 flex flex-col justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h2 className="font-display font-black text-base xl:text-lg text-white uppercase tracking-tight leading-tight whitespace-normal">
            {menuText.quickPlay}
          </h2>
          <p className="text-xs text-zinc-300/90 mt-1 leading-snug whitespace-normal">
            {menuText.quickPlayDesc}
          </p>
        </div>

        <div className="w-full shrink-0">
          <BiometricSlider
            onTrigger={onQuickPlay}
            onCancel={onCancelQuickPlay}
            disabled={isCreating}
            text={isCreating ? menuText.searching : menuText.soloAction}
            price={250}
          />
        </div>
      </div>
    </div>
  );
};
