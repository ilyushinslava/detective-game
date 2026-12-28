import React from "react";
import { ModeCard } from "./ModeCard";
import { Icons } from "../ui/Icons";
import { useTranslation } from "../../i18n/context";

export interface LobbyGridProps {
  onSelectSolo: () => void;
  onSelectLocalDuel: () => void;
  onOpenTvParty: () => void;
  onOpenTutorial?: () => void;
  onOpenRules?: () => void;
  className?: string;
  t: {
    menu: {
      soloCases?: string;
      soloCardDesc?: string;
      soloAction?: string;
      localDuel?: string;
      localCardDesc?: string;
      localAction?: string;
      tvMode?: string;
      tvCardDesc?: string;
      tvAction?: string;
      tutorial?: string;
      tutorialTitle?: string;
      rulebook?: string;
      rulebookTitle?: string;
    };
  };
}

export const LobbyGrid: React.FC<LobbyGridProps> = ({
  onSelectSolo,
  onSelectLocalDuel,
  onOpenTvParty,
  className = "",
  t: propT,
}) => {
  const { t: i18n } = useTranslation();
  const m = { ...i18n.menu, ...propT?.menu };
  return (
    <div className={`flex flex-col gap-3 xl:gap-4 h-full min-w-0 ${className}`}>
      {/* Верхний ряд: 2 одиночных/локальных режима рядом */}
      <div className="grid grid-cols-2 gap-3 xl:gap-4 flex-1 min-h-0">
        {/* Карточка 1: Одиночная игра (PVE) */}
        <ModeCard
          variant="pve"
          title={m.soloCases}
          description={m.soloCardDesc}
          actionText={m.soloAction}
          icon={<Icons.User className="w-5 h-5 xl:w-6 xl:h-6" />}
          onClick={onSelectSolo}
          className="h-full"
        />

        {/* Карточка 2: Игра на одном экране (PVP) */}
        <ModeCard
          variant="pvp"
          title={m.localDuel}
          description={m.localCardDesc}
          actionText={m.localAction}
          icon={<Icons.Users className="w-5 h-5 xl:w-6 xl:h-6" />}
          onClick={onSelectLocalDuel}
          className="h-full"
        />
      </div>

      {/* Нижняя компактная карточка: ТВ Режим (в спокойном графитовом стиле) */}
      <ModeCard
        wide
        variant="tv"
        title={m.tvMode}
        description={m.tvCardDesc}
        actionText={m.tvAction}
        icon={<Icons.Tv className="w-5 h-5 xl:w-6 xl:h-6" />}
        onClick={onOpenTvParty}
        className="shrink-0"
      />
    </div>
  );
};
