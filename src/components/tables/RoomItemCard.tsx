import React from "react";
import { Button } from "../ui/Button";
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

  const folderToneClass =
    isFull || isInGame
      ? ""
      : isPrivateRoom
        ? "neo-dossier-folder--threat"
        : "neo-dossier-folder--law";

  return (
    <div className={`neo-dossier-folder ${folderToneClass} hover:scale-[1.01] transition-[transform,border-color] duration-200 group`}>
      <span className="neo-dossier-folder-spine" />
      <div className="flex-1 p-4 flex flex-col gap-3.5 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col min-w-0 flex-1 pr-1">
            <div className="flex items-center gap-2 mb-1 min-w-0">
              <div className="w-5 h-5 rounded-full bg-background-panel border border-white/15 flex items-center justify-center text-[11px] text-zinc-200 font-mono font-bold shrink-0">
                {room.hostName ? room.hostName.charAt(0).toUpperCase() : rm.defaultHostInitial}
              </div>
              <span
                title={room.hostName || rm.defaultHostName}
                className="text-[11px] font-mono text-zinc-400 uppercase tracking-widest whitespace-normal break-words [overflow-wrap:anywhere] leading-tight min-w-0"
              >
                {room.hostName || rm.defaultHostName}
              </span>
            </div>
            <span
              title={modeTitle}
              className="text-xs sm:text-sm font-black text-zinc-100 uppercase tracking-wider whitespace-normal break-words [overflow-wrap:anywhere] leading-tight group-hover:text-white transition-colors"
            >
              {modeTitle}
            </span>
          </div>
          <div className="flex flex-col items-end shrink-0">
            <span className={`text-[11px] font-mono font-bold tracking-widest uppercase mb-1 px-2 py-0.5 rounded-md border ${
              isInGame
                ? "text-zinc-400 border-white/10 bg-black/40"
                : isFull
                ? "text-zinc-500 border-white/10 bg-black/40"
                : isPrivateRoom
                ? "text-rose-200 border-rose-500/35 bg-rose-950/40"
                : "text-blue-200 border-blue-500/35 bg-blue-950/40"
            }`}>
              {isInGame ? rm.statusInGame : isFull ? rm.statusFull : rm.statusWaiting}
            </span>
            <span className="text-[11px] text-zinc-400 font-mono tracking-wider">
              {rm.playersPrefix} {room.playersCount}/{room.maxPlayers}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between pt-3 neo-dossier-perforation">
          <div className="flex items-center gap-1.5 bg-black/50 px-3 py-1 rounded-full border border-amber-500/25 text-amber-400">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5 text-amber-400 shrink-0">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 6v12M15 9.5a3 3 0 0 0-6 0c0 3 6 2 6 5a3 3 0 0 1-6 0" />
            </svg>
            <span className="text-xs font-mono font-bold text-amber-400">{room.bet || DEFAULT_BET}</span>
          </div>

          {isPrivateRoom ? (
            <Button
              variant={isFull || isInGame ? "secondary" : "primary"}
              disabled={isFull || isInGame}
              onClick={() => onSelectPrivateRoom(room)}
              className={`px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-xl transition-[transform,background-color,border-color,color] duration-150 ${
                isFull || isInGame
                  ? "text-zinc-500 border border-white/10 bg-zinc-950/60 cursor-not-allowed"
                  : "cursor-pointer active:scale-95"
              }`}
            >
              {isInGame ? rm.matchInProgress : isFull ? rm.statusFull : rm.enterCode}
            </Button>
          ) : isJoining ? (
            <Button
              variant="secondary"
              disabled
              className="px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-xl bg-background-surface text-zinc-400 border border-white/10 flex items-center gap-2 cursor-wait shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
            >
              <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white/70 rounded-full animate-spin shrink-0" />
              {rm.joining}
            </Button>
          ) : isFull || isInGame ? (
            <Button
              variant="secondary"
              disabled
              className="px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-xl border border-white/10 text-zinc-500 bg-zinc-950/60 cursor-not-allowed"
            >
              {isInGame ? rm.matchInProgress : rm.statusFull}
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={() => onJoinRoom(room.roomCode, room.mode)}
              className="px-5 min-h-[44px] min-w-[44px] text-xs font-sans font-bold uppercase tracking-wider rounded-xl cursor-pointer transition-[transform,background-color,border-color,color] duration-150 active:scale-95"
            >
              {rm.join}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
