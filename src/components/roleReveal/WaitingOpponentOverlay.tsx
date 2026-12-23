import { useTranslation } from "../../i18n/context";
import React from "react";

export interface WaitingOpponentOverlayProps {
  afkSecondsLeft: number;
  onCancelMatch?: () => void;
}

export const WaitingOpponentOverlay: React.FC<WaitingOpponentOverlayProps> = ({
  afkSecondsLeft,
  onCancelMatch,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background-main/95 sm:backdrop-blur-xl p-4 select-none modal-backdrop touch-none"
      onTouchMove={(e) => e.stopPropagation()}
    >
      <div className="w-full max-w-md h-[90dvh] max-h-[760px] neo-modal-dossier rounded-2xl p-5 sm:p-6 flex flex-col justify-between text-center overflow-y-auto custom-scrollbar touch-pan-y">
        <div className="neo-modal-spine" aria-hidden="true" />
        <div className="relative z-10 flex flex-col items-center justify-center flex-1 my-auto">
          <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider mb-3">
            {g.networkProtocol}
          </div>
          <div className="w-12 h-12 border-2 border-white/15 border-t-blue-400 rounded-full animate-spin mb-6" />
          <h2 className="text-lg font-display font-bold text-white uppercase tracking-wider mb-2">
            {g.waitingForOpponent}
          </h2>
          <p className="text-xs font-medium tracking-normal text-zinc-300 mb-6 leading-relaxed">
            {g.youReReadyWaitingForTheOther}
          </p>
          <div className="neo-dossier-folder neo-dossier-folder--law w-full mb-6">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 p-3 w-full flex items-center justify-between font-mono">
              <span className="text-[11px] text-zinc-300 uppercase">{g.autoCancelAfk}</span>
              <span className="text-xs font-bold tabular-nums text-blue-200 font-mono">
                {afkSecondsLeft} {g.sec}
              </span>
            </div>
          </div>
          {onCancelMatch && (
            <button
              onClick={onCancelMatch}
              className="w-full min-h-[44px] py-3 neo-button-secondary text-zinc-200 text-[11px] font-bold uppercase tracking-wider rounded-xl transition cursor-pointer"
            >
              {g.cancelMatch}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
