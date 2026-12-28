import React from "react";
import { ModeCard } from "./ModeCard";
import { Icons } from "../ui/Icons";
import { useTranslation } from "../../i18n/context";
import { formatPlural } from "../../i18n/plural";
import { ru } from "../../i18n/ru";

export interface LobbyGridProps {
  onOpenOnline: () => void;
  onlineRoomsCount?: number;
  onOpenTvParty: () => void;
  className?: string;
  t: {
    menu: {
      networkTables?: string;
      networkTablesDesc?: string;
      openNetworkTables?: string;
      tvMode?: string;
      tvCardDesc?: string;
      tvAction?: string;
    };
  };
}

export const LobbyGrid: React.FC<LobbyGridProps> = ({
  onOpenOnline,
  onlineRoomsCount = 0,
  onOpenTvParty,
  className = "",
  t: propT,
}) => {
  const { t: i18n, lang } = useTranslation();
  const m = { ...ru.menu, ...i18n?.menu, ...propT?.menu };
  const roomsPlural = i18n?.plurals?.rooms ?? ru.plurals.rooms;

  return (
    <div className={`grid grid-cols-2 gap-4 items-stretch w-full min-w-0 ${className}`}>
      <ModeCard
        wide
        variant="online"
        title={m.networkTables}
        description={m.networkTablesDesc}
        actionText={m.openNetworkTables}
        icon={<Icons.Radar className="w-5 h-5 xl:w-6 xl:h-6" />}
        badge={
          <span className="text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-neo-badge bg-background-surface/90 border border-blue-500/30 text-blue-200 shrink-0">
            {formatPlural(onlineRoomsCount, roomsPlural, lang)}
          </span>
        }
        onClick={onOpenOnline}
        className="h-full"
      />

      <ModeCard
        wide
        variant="tv"
        title={m.tvMode}
        description={m.tvCardDesc}
        actionText={m.tvAction}
        icon={<Icons.Tv className="w-5 h-5 xl:w-6 xl:h-6" />}
        onClick={onOpenTvParty}
        className="h-full"
      />
    </div>
  );
};
