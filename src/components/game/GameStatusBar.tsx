import React, { useState } from "react";
import type { Character, GameState } from "../../types/game";
import { SPY_COLORS } from "../../types/game";
import { getGameModeTitle } from "../../constants/gameMeta";

export interface GameStatusBarProps {
  gameState: GameState;
  allChars: Character[];
}

export const GameStatusBar: React.FC<GameStatusBarProps> = ({
  gameState,
  allChars,
}) => {
  const [isMobileDetailCollapsed, setIsMobileDetailCollapsed] = useState(false);

  const hasActiveDetail = Boolean(
    !gameState.winner &&
      (gameState.lastInterrogation ||
        gameState.lastSpyInterrogation ||
        (gameState.mode === "MANIAC_VS_OPERATIVE" && gameState.victimList.length > 0))
  );

  return (
    <>
      {gameState.mode === "SECRET_SERVICE" ? (
        <div className="w-full px-2.5 sm:px-3 md:px-6 py-1 sm:py-1.5 md:py-2 bg-background-surface/95 sm:bg-background-surface/80 border-b border-white/[0.08] sm:backdrop-blur-md flex flex-col gap-1 text-[11px] md:text-xs text-zinc-400 shrink-0">
          <div className="flex items-center justify-between w-full">
            <span className="text-zinc-400 font-medium">Компромат агентов:</span>
            <div className="flex items-center gap-1.5 text-zinc-500 font-medium">
              <span className="font-bold text-zinc-300">
                {getGameModeTitle(gameState.mode, "ru")}
              </span>
              <span className="text-zinc-600">•</span>
              <span>
                {gameState.opponent === "ONLINE"
                  ? "онлайн"
                  : gameState.opponent === "AI"
                  ? "против бота"
                  : "вдвоем"}
              </span>
            </div>
          </div>
          <div className="flex items-center flex-wrap gap-1.5 sm:gap-2 pt-1 border-t border-white/[0.06]">
            {gameState.spies?.map((spy, idx) => {
              const color = SPY_COLORS[idx % SPY_COLORS.length];
              return (
                <div
                  key={spy.id}
                  className="flex items-center gap-1.5 neo-card border-t-white/20 px-2 py-0.5 rounded-neo-badge font-mono text-[11px] shrink-0 shadow-sm"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${color.bg} border ${color.border} shrink-0`}
                  />
                  <span className="text-zinc-300 font-medium">{spy.name}:</span>
                  <b className={`${color.text} font-black`}>
                    {spy.trophies}/{gameState.spyTargetTrophies}
                  </b>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="w-full px-2.5 sm:px-3 md:px-6 py-1 md:py-1.5 bg-background-surface/95 sm:bg-background-surface/80 border-b border-white/[0.08] sm:backdrop-blur-md flex items-center justify-between gap-2 text-[11px] md:text-xs text-zinc-400 shrink-0">
          {gameState.mode === "LINE_UP" ? (
            <div className="flex items-center gap-3">
              <span className="text-rose-400 font-bold">Штрафы:</span>
              <span>
                Следствие:{" "}
                <b className="text-zinc-200">
                  {gameState.duelPenalties?.DETECTIVE ?? 0}
                </b>
              </span>
              <span>
                Подозреваемый:{" "}
                <b className="text-zinc-200">
                  {gameState.duelPenalties?.KILLER ?? 0}
                </b>
              </span>
              <span className="ml-2">
                | Вопросов: {(gameState.duelHistory || []).length}
              </span>
            </div>
          ) : gameState.mode === "THIEF_HUNT" ? (
            <div className="flex items-center gap-1.5">
              <span>Добыча:</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="w-3.5 h-3.5 text-amber-400 fill-amber-500/20 shrink-0"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 6v12M15 9.5a3 3 0 0 0-6 0c0 3 6 2 6 5a3 3 0 0 1-6 0" />
              </svg>
              <b className="text-amber-400 font-bold">
                {gameState.trophiesKiller ?? 0}/8
              </b>
              <span className="ml-1">| Улики: {gameState.evidenceDeck.length}</span>
            </div>
          ) : (
            <div className="flex items-center flex-wrap gap-x-1">
              <span>Жертвы:</span>
              <b className="text-rose-400">
                {gameState.killCount}/{gameState.mode === "MANIAC_VS_OPERATIVE" ? 4 : 14}
              </b>
              <span className="ml-1">| Улики: {gameState.evidenceDeck.length}</span>
            </div>
          )}
          <div className="flex items-center gap-1.5 text-zinc-500 font-medium">
            <span className="hidden md:inline">Режим:</span>
            <span className="font-bold text-zinc-300">
              {getGameModeTitle(gameState.mode, "ru")}
            </span>
            <span className="text-zinc-600">•</span>
            <span>
              {gameState.opponent === "ONLINE"
                ? "онлайн"
                : gameState.opponent === "AI"
                ? "против бота"
                : "вдвоем"}
            </span>
            {hasActiveDetail && (
              <button
                type="button"
                onClick={() => setIsMobileDetailCollapsed((prev) => !prev)}
                aria-expanded={!isMobileDetailCollapsed}
                aria-label={isMobileDetailCollapsed ? "Развернуть показания" : "Свернуть показания"}
                title={isMobileDetailCollapsed ? "Развернуть показания" : "Свернуть показания"}
                className="sm:hidden inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-3 -mr-2 px-2 rounded-neo-badge text-zinc-300 hover:text-white touch-manipulation cursor-pointer"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  className={`w-4 h-4 transition-transform ${isMobileDetailCollapsed ? "rotate-180" : ""}`}
                >
                  <polyline points="18 15 12 9 6 15" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Окно оперативных показаний / опрос (на мобильных пустой плейсхолдер скрыт, активный баннер сворачивается) */}
      <div
        className={`match-status-detail w-full px-2 sm:px-4 md:px-6 py-0.5 sm:py-1 sm:min-h-9 md:min-h-10 shrink-0 items-center justify-center ${
          !hasActiveDetail || isMobileDetailCollapsed ? "hidden sm:flex" : "flex"
        }`}
      >
        {gameState.lastInterrogation && !gameState.winner ? (
          <div
            className={`neo-dossier-folder w-full self-stretch ${
              gameState.lastInterrogation.isNear
                ? "neo-dossier-folder--threat"
                : "neo-dossier-folder--law"
            }`}
          >
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 py-1 px-3 flex items-center justify-between text-[11px] md:text-xs text-zinc-200">
              <span className="min-w-0 break-words font-semibold mr-2">
                {gameState.lastInterrogation.interrogator === "DETECTIVE"
                  ? `Алиби (${gameState.lastInterrogation.targetName}): враг рядом?`
                  : `Жертва (${gameState.lastInterrogation.targetName}): законник рядом?`}
              </span>
              <span
                className={`shrink-0 px-2 py-0.5 rounded-neo-badge text-[11px] md:text-xs font-mono font-bold uppercase border ${
                  gameState.lastInterrogation.isNear
                    ? "bg-rose-950/90 text-rose-100 border-rose-500/70 shadow-sm"
                    : "bg-blue-950/90 text-blue-200 border-blue-600/70"
                }`}
              >
                {gameState.lastInterrogation.isNear ? "Враг рядом" : "Вне зоны"}
              </span>
            </div>
          </div>
        ) : gameState.lastSpyInterrogation && !gameState.winner ? (
          <div className="neo-dossier-folder neo-dossier-folder--law w-full self-stretch">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 py-1 px-3 flex items-center justify-between text-[11px] md:text-xs">
              <span className="min-w-0 break-words font-bold text-zinc-300 mr-2">
                Допрос:{" "}
                <b className="text-zinc-100">
                  {gameState.lastSpyInterrogation.targetName}
                </b>
              </span>
              <div className="flex flex-wrap justify-end gap-1.5 max-w-[60%]">
                {gameState.spies?.map((spy) => {
                  const hasContact =
                    gameState.lastSpyInterrogation?.raisedHandsPlayerNames.includes(
                      spy.name
                    );
                  return (
                    <span
                      key={spy.id}
                      className={`px-2 py-0.5 rounded-neo-badge text-[11px] font-mono font-bold uppercase border ${
                        hasContact
                          ? "bg-rose-950 text-rose-200 border-rose-600/70 shadow-sm"
                          : "bg-background-main text-zinc-400 border-white/10"
                      }`}
                    >
                      {spy.name.replace("Агент «", "").replace("»", "")}:{" "}
                      {hasContact ? "РЯДОМ" : "НЕТ"}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        ) : gameState.mode === "MANIAC_VS_OPERATIVE" &&
          gameState.victimList.length > 0 &&
          !gameState.winner ? (
          <div className="neo-dossier-folder neo-dossier-folder--threat w-full self-stretch">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 py-1 px-3 sm:px-4 flex items-center justify-between text-[11px] md:text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(225,29,72,0.8)] shrink-0" />
                <span className="text-rose-400 font-bold uppercase tracking-wider shrink-0 text-[11px] md:text-xs">
                  Цель:
                </span>
                <span className="min-w-0 text-zinc-100 font-black">
                  {allChars.find((c) => c.id === gameState.victimList[0])?.name ??
                    gameState.victimList[0]}
                </span>
                <span className="text-[11px] md:text-xs font-mono font-semibold tracking-normal text-rose-300 shrink-0">
                  (#{gameState.victimList[0].replace("c", "").padStart(2, "0")})
                </span>
              </div>
              <div className="shrink-0 font-medium tracking-normal text-[11px] md:text-xs text-zinc-300 ml-2 flex items-center gap-1.5">
                <span>В очереди:</span>
                <b aria-label={`В очереди: ${gameState.victimList.length}`} className="font-mono font-bold tabular-nums text-rose-200 bg-rose-950/75 border border-rose-600/60 px-1.5 py-0.5 rounded-neo-badge text-[11px] md:text-xs shadow-inner">
                  {gameState.victimList.length}
                </b>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full self-stretch py-1 px-3 rounded-neo-control border border-dashed border-white/15 bg-background-surface/60 flex items-center justify-center text-[11px] md:text-xs text-zinc-400 font-medium">
            Оперативные показания: ожидание допроса
          </div>
        )}
      </div>
    </>
  );
};
