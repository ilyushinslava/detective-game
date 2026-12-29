import React from "react";
import { Button } from "../ui/Button";
import { Icons } from "../ui/Icons";
import { getGameModeTitle } from "../../constants/gameMeta";
import { DEFAULT_BET } from "../../constants/gameRules";
import { useTranslation } from "../../i18n/context";

interface RoomItemCardProps {
  room: any;
  gameModes: any[];
  onSelectPrivateRoom: (room: any) => void;
  onJoinRoom: (roomCode: string, mode: any) => void;
  isJoining?: boolean;
}

export const RoomItemCard: React.FC<RoomItemCardProps> = ({
  room,
  gameModes,
  onSelectPrivateRoom,
  onJoinRoom,
  isJoining = false,
}) => {
  const { t, lang } = useTranslation();
  const rm = t.tables.room;
  const modeMeta = gameModes.find((m: any) => m.id === room.mode);
  const modeTitle = modeMeta?.title || getGameModeTitle(room.mode, lang) || room.mode;
  const isPrivateRoom = Boolean(room.isPrivate);
  const isFull = (room.playersCount || 0) >= (room.maxPlayers || 2);
  const isInGame = room.status === "PLAYING" || room.status === "IN_GAME";

  const spineClass =
    isFull || isInGame
      ? "bg-white/15"
      : isPrivateRoom
        ? "bg-rose-600"
        : "bg-blue-600";

  return (
    <div className="group w-full py-3.5 sm:py-4 flex items-center justify-between gap-3 sm:gap-5 hover:bg-white/[0.025] transition-colors duration-150 motion-reduce:transition-none min-w-0">
      <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
        <span aria-hidden="true" className={`w-[3px] self-stretch min-h-[36px] rounded-full shrink-0 ${spineClass}`} />

        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            {isPrivateRoom && (
              <Icons.Lock aria-hidden="true" className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            )}
            <span
              title={modeTitle}
              className="text-sm sm:text-base font-bold text-zinc-100 uppercase tracking-wide whitespace-normal break-words [overflow-wrap:anywhere] leading-tight group-hover:text-white transition-colors"
            >
              {modeTitle}
            </span>
            {!isInGame && !isFull && (
              <span
                className={`text-[11px] font-mono font-bold tracking-widest uppercase px-2 py-0.5 rounded-neo-badge border shrink-0 ${
                  isPrivateRoom
                    ? "text-rose-200 border-rose-500/35 bg-rose-950/35"
                    : "text-blue-200 border-blue-500/35 bg-blue-950/35"
                }`}
              >
                {rm.statusWaiting}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-5 h-5 rounded-full bg-background-panel border border-white/15 flex items-center justify-center text-[11px] text-zinc-200 font-mono font-bold shrink-0">
                {room.hostName ? room.hostName.charAt(0).toUpperCase() : rm.defaultHostInitial}
              </span>
              <span
                title={room.hostName || rm.defaultHostName}
                className="text-xs font-mono text-zinc-300 uppercase tracking-wider whitespace-normal break-words [overflow-wrap:anywhere] leading-tight min-w-0"
              >
                {room.hostName || rm.defaultHostName}
              </span>
            </div>

            <span aria-hidden="true" className="text-zinc-600">·</span>

            <span className="text-xs text-zinc-400 font-mono tracking-wider shrink-0">
              {rm.playersPrefix} {room.playersCount}/{room.maxPlayers}
            </span>

            <span aria-hidden="true" className="text-zinc-600">·</span>

            <span className="inline-flex items-center gap-1 text-amber-400 font-mono font-bold text-xs shrink-0">
              <Icons.Coin aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{room.bet || DEFAULT_BET}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="shrink-0 flex items-center">
        {isPrivateRoom ? (
          <Button
            variant={isFull || isInGame ? "secondary" : "primary"}
            disabled={isFull || isInGame}
            onClick={() => onSelectPrivateRoom(room)}
            className={`px-4 sm:px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-neo-control transition-[transform,background-color,border-color,color] duration-150 ${
              isFull || isInGame
                ? "text-zinc-500 border border-white/10 bg-transparent cursor-not-allowed"
                : "cursor-pointer active:scale-95"
            }`}
          >
            {isInGame ? rm.matchInProgress : isFull ? rm.statusFull : rm.enterCode}
          </Button>
        ) : isJoining ? (
          <Button
            variant="secondary"
            disabled
            className="px-4 sm:px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-neo-control bg-background-surface text-zinc-400 border border-white/10 flex items-center gap-2 cursor-wait"
          >
            <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white/70 rounded-full animate-spin shrink-0" />
            {rm.joining}
          </Button>
        ) : isFull || isInGame ? (
          <Button
            variant="secondary"
            disabled
            className="px-4 sm:px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-neo-control border border-white/10 text-zinc-500 bg-transparent cursor-not-allowed"
          >
            {isInGame ? rm.matchInProgress : rm.statusFull}
          </Button>
        ) : (
          <Button
            variant="law"
            onClick={() => onJoinRoom(room.roomCode, room.mode)}
            className="px-4 sm:px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-neo-control cursor-pointer transition-[transform,background-color,border-color,color] duration-150 active:scale-95"
          >
            {rm.join}
          </Button>
        )}
      </div>
    </div>
  );
};
