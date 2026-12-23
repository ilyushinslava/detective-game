import React from "react";
import { useTranslation } from "../../i18n/context";

export interface NetworkStatusBannerProps {
  isLocalOffline?: boolean;
  isLocalReconnecting?: boolean;
  localReconnectExhausted?: boolean;
  isOpponentConnected?: boolean;
  opponentDisconnectedNotice?: string | boolean | null;
  onReconnect?: () => void;
  localTestId?: string;
  opponentTestId?: string;
  className?: string;
}

export const NetworkStatusBanner: React.FC<NetworkStatusBannerProps> = ({
  isLocalOffline,
  isLocalReconnecting,
  localReconnectExhausted,
  isOpponentConnected,
  opponentDisconnectedNotice,
  onReconnect,
  localTestId = "local-network-status-banner",
  opponentTestId = "opponent-disconnect-banner",
  className = "w-full border-b",
}) => {
  const {
    t: { gameplay: g },
  } = useTranslation();

  if (isLocalOffline || isLocalReconnecting || localReconnectExhausted) {
    return (
      <div
        role="status"
        data-testid={localTestId}
        className={`${className} bg-background-surface border-dashed border-rose-500/55 text-rose-200 text-[11px] font-mono font-bold uppercase tracking-wider py-1 sm:py-1.5 px-2.5 sm:px-3 flex flex-wrap justify-center items-center gap-2 shadow-inner z-20 shrink-0`}
      >
        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
        <span>
          {isLocalOffline
            ? g.yourDeviceIsOffline
            : isLocalReconnecting
              ? g.serverConnectionLostReconnecting
              : g.disconnectedFromServer}
        </span>
        {onReconnect && (
          <button
            type="button"
            onClick={onReconnect}
            className="min-h-[44px] min-w-[44px] px-3 py-1 rounded-neo-control border border-blue-500/60 bg-blue-600/20 hover:bg-blue-600/35 active:scale-[0.98] active:bg-blue-600/45 text-blue-100 text-[11px] font-mono font-bold uppercase tracking-wider transition-[background-color,transform] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80"
          >
            {g.reconnect}
          </button>
        )}
      </div>
    );
  }

  if (isOpponentConnected === false || Boolean(opponentDisconnectedNotice)) {
    return (
      <div
        role="status"
        data-testid={opponentTestId}
        className={`${className} bg-background-surface border-dashed border-rose-500/45 text-rose-200 text-[11px] font-mono font-bold uppercase tracking-wider py-1 sm:py-2 px-2.5 sm:px-3 flex justify-center items-center gap-2 shadow-inner z-20 shrink-0`}
      >
        <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
        <span>
          {typeof opponentDisconnectedNotice === "string"
            ? opponentDisconnectedNotice
            : g.waitingForOpponentToReconnect}
        </span>
      </div>
    );
  }

  return null;
};
