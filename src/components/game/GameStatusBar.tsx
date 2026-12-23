import { useTranslation } from "../../i18n/context";
import React, { useEffect, useState } from "react";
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
  const { t: { gameplay: g }, lang } = useTranslation();
  const [isDetailCollapsed, setIsDetailCollapsed] = useState(false);

  const hasActiveDetail = Boolean(
    !gameState.winner &&
      (gameState.lastInterrogation ||
        gameState.lastSpyInterrogation ||
        (gameState.mode === "MANIAC_VS_OPERATIVE" && gameState.victimList.length > 0))
  );

  // Автоматически раскрываем оверлей при новом результате опроса
  useEffect(() => {
    if (gameState.lastInterrogation || gameState.lastSpyInterrogation) {
      setIsDetailCollapsed(false);
    }
  }, [gameState.lastInterrogation, gameState.lastSpyInterrogation]);

  const toggleButton = hasActiveDetail ? (
    <button
      type="button"
      onClick={() => setIsDetailCollapsed((prev) => !prev)}
      aria-expanded={!isDetailCollapsed}
      aria-label={isDetailCollapsed ? g.showInterviewResult : g.hideInterviewResult}
      title={isDetailCollapsed ? g.showInterviewResult : g.hideInterviewResult}
      className="inline-flex landscape:hidden items-center justify-center shrink-0 min-w-[44px] min-h-[44px] -my-3 -mr-2 px-2 rounded-neo-badge text-zinc-300 hover:text-white touch-manipulation cursor-pointer transition-colors"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        className={`w-4 h-4 transition-transform ${isDetailCollapsed ? "rotate-180" : ""}`}
      >
        <polyline points="18 15 12 9 6 15" />
      </svg>
    </button>
  ) : null;

  return (
    <div className="relative w-full shrink-0 z-30">
      {gameState.mode === "SECRET_SERVICE" ? (
        <div className="w-full px-2.5 sm:px-3 md:px-6 py-1 sm:py-1.5 md:py-2 bg-background-surface/95 sm:bg-background-surface/80 border-b border-white/[0.08] sm:backdrop-blur-md flex flex-col gap-1 text-[11px] md:text-xs text-zinc-400 shrink-0">
          <div className="flex items-center justify-between gap-2 w-full min-w-0">
            <span className="text-zinc-400 font-medium min-w-0 shrink leading-tight break-words">{g.agentIntel}</span>
            {gameState.lastSpyInterrogation && !gameState.winner && (
              <div className="hidden landscape:flex items-center gap-1.5 min-w-0 px-2.5 py-0.5 rounded-neo-badge bg-background-panel/90 border border-blue-500/40 text-zinc-200">
                <span className="font-mono uppercase text-zinc-400 shrink-0">{g.interviewLabel}</span>
                <b className="text-zinc-100 break-words">{gameState.lastSpyInterrogation.targetName}</b>
                <div className="flex items-center gap-1">
                  {gameState.spies?.map((spy) => {
                    const hasContact = gameState.lastSpyInterrogation?.raisedHandsPlayerNames.includes(spy.name);
                    return (
                      <span
                        key={`inline_${spy.id}`}
                        className={`px-1.5 py-0.5 rounded-neo-badge text-[11px] font-mono font-bold uppercase border ${
                          hasContact
                            ? "bg-rose-950 text-rose-200 border-rose-600/70"
                            : "bg-background-main text-zinc-400 border-white/10"
                        }`}
                      >
                        {spy.name.replace(g.agentLabel, "").replace("»", "")}: {hasContact ? g.nearbyCaps : g.no}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex items-center justify-end gap-1 sm:gap-1.5 text-zinc-400 font-medium min-w-0 shrink text-right leading-tight">
              <div className="flex items-center justify-end flex-wrap gap-x-1 sm:gap-x-1.5 min-w-0">
                <span className="font-bold text-zinc-300 break-words">
                  {getGameModeTitle(gameState.mode, lang)}
                </span>
                <span className="text-zinc-500">•</span>
                <span>
                  {gameState.opponent === "ONLINE"
                    ? g.online
                    : gameState.opponent === "AI"
                    ? g.vsAi
                    : g.twoPlayers}
                </span>
              </div>
              {toggleButton}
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
        <div className="w-full min-w-0 px-2.5 sm:px-3 md:px-6 py-1 md:py-1.5 bg-background-surface/95 sm:bg-background-surface/80 border-b border-white/[0.08] sm:backdrop-blur-md flex items-center justify-between gap-2 text-[11px] md:text-xs text-zinc-400 shrink-0">
          {gameState.mode === "LINE_UP" ? (
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 min-w-0 shrink leading-tight">
              <span className="text-rose-400 font-bold">{g.penalties}</span>
              <span>
                {g.investigation}{" "}
                <b className="text-zinc-200">
                  {gameState.duelPenalties?.DETECTIVE ?? 0}
                </b>
              </span>
              <span>
                {g.suspectLabel}{" "}
                <b className="text-zinc-200">
                  {gameState.duelPenalties?.KILLER ?? 0}
                </b>
              </span>
              <span>
                {g.questions} {(gameState.duelHistory || []).length}
              </span>
            </div>
          ) : gameState.mode === "THIEF_HUNT" ? (
            <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0 shrink leading-tight">
              <span>{g.loot}</span>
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
              <span>{g.clues} {gameState.evidenceDeck.length}</span>
            </div>
          ) : (
            <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0 shrink leading-tight">
              <span>
                {g.victims}{" "}
                <b className="text-rose-400">
                  {gameState.killCount}/{gameState.mode === "MANIAC_VS_OPERATIVE" ? 4 : 14}
                </b>
              </span>
              <span>{g.clues} {gameState.evidenceDeck.length}</span>
            </div>
          )}

          {/* Встроенный блок цели / итога опроса в центре статус-бара на landscape (без перекрытия верхних стрелок сдвига) */}
          {hasActiveDetail && (
            <div className="hidden landscape:flex items-center justify-center min-w-0 flex-1 px-2">
              {gameState.lastInterrogation && !gameState.winner ? (
                <div
                  className={`inline-flex items-center gap-2 max-w-full px-2.5 py-0.5 rounded-neo-badge border bg-background-panel/95 text-[11px] md:text-xs ${
                    gameState.lastInterrogation.isNear
                      ? "border-rose-500/55 text-rose-100"
                      : "border-blue-500/50 text-blue-100"
                  }`}
                >
                  <span className="font-mono uppercase text-zinc-400 shrink-0">{g.interviewLabel}</span>
                  <span className="font-bold text-zinc-100 break-words">{gameState.lastInterrogation.targetName}</span>
                  <span
                    className={`shrink-0 px-1.5 py-0.5 rounded text-[11px] font-mono font-bold uppercase border ${
                      gameState.lastInterrogation.isNear
                        ? "bg-rose-950/90 text-rose-100 border-rose-500/70"
                        : "bg-blue-950/90 text-blue-200 border-blue-600/70"
                    }`}
                  >
                    {gameState.lastInterrogation.isNear
                      ? gameState.lastInterrogation.interrogator === "DETECTIVE"
                        ? g.enemyNearby
                        : g.officerNearby
                      : g.nobodyNearby}
                  </span>
                </div>
              ) : gameState.mode === "MANIAC_VS_OPERATIVE" && gameState.victimList.length > 0 && !gameState.winner ? (
                <div className="inline-flex items-center gap-2 max-w-full px-2.5 py-0.5 rounded-neo-badge border border-rose-500/45 bg-background-panel/95 text-[11px] md:text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(225,29,72,0.8)] shrink-0" />
                  <span className="text-rose-400 font-bold uppercase tracking-wider shrink-0">{g.targetLabel}</span>
                  <span className="text-zinc-100 font-black break-words">
                    {allChars.find((c) => c.id === gameState.victimList[0])?.name ?? gameState.victimList[0]}
                  </span>
                  <span className="font-mono font-semibold text-rose-300 shrink-0">
                    (#{gameState.victimList[0].replace("c", "").padStart(2, "0")})
                  </span>
                  <span className="text-zinc-500 shrink-0">•</span>
                  <span className="text-zinc-300 shrink-0">{g.next}</span>
                  <b className="font-mono font-bold tabular-nums text-rose-200 bg-rose-950/75 border border-rose-600/60 px-1.5 py-0.5 rounded-neo-badge leading-none">
                    {gameState.victimList.length}
                  </b>
                </div>
              ) : null}
            </div>
          )}

          <div className="flex items-center justify-end gap-1 sm:gap-1.5 text-zinc-400 font-medium min-w-0 shrink text-right leading-tight">
            <div className="flex items-center justify-end flex-wrap gap-x-1 sm:gap-x-1.5 min-w-0">
              <span className="hidden md:inline">{g.mode}</span>
              <span className="font-bold text-zinc-300 break-words">
                {getGameModeTitle(gameState.mode, lang)}
              </span>
              <span className="text-zinc-500">•</span>
              <span>
                {gameState.opponent === "ONLINE"
                  ? g.online
                  : gameState.opponent === "AI"
                  ? g.vsAi
                  : g.twoPlayers}
              </span>
            </div>
            {toggleButton}
          </div>
        </div>
      )}

      {/* Потоковая строка показаний / цели на портретных экранах (над полем, без перекрытия верхних стрелок сдвига и номеров карт) */}
      {hasActiveDetail && !isDetailCollapsed && (
        <div
          data-testid="interrogation-overlay"
          className="match-status-detail w-full px-2 sm:px-4 md:px-6 py-1 bg-background-surface/90 border-b border-white/[0.06] flex landscape:hidden items-center justify-center"
        >
          {gameState.lastInterrogation && !gameState.winner ? (
            <div
              className={`neo-dossier-folder pointer-events-auto w-full max-w-xl bg-background-surface/95 shadow-neo-notice ${
                gameState.lastInterrogation.isNear
                  ? "neo-dossier-folder--threat"
                  : "neo-dossier-folder--law"
              }`}
            >
              <div className="neo-dossier-folder-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 min-w-0 py-1 px-2.5 sm:px-3 flex items-center justify-between gap-2 text-[11px] md:text-xs text-zinc-200">
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono uppercase text-zinc-400 shrink-0">{g.interviewLabel}</span>
                  <span className="min-w-0 break-words font-bold text-zinc-100">
                    {gameState.lastInterrogation.targetName}
                  </span>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-neo-badge text-[11px] md:text-xs font-mono font-bold uppercase border ${
                    gameState.lastInterrogation.isNear
                      ? "bg-rose-950/90 text-rose-100 border-rose-500/70 shadow-sm"
                      : "bg-blue-950/90 text-blue-200 border-blue-600/70"
                  }`}
                >
                  {gameState.lastInterrogation.isNear
                    ? gameState.lastInterrogation.interrogator === "DETECTIVE"
                      ? g.enemyNearby
                      : g.officerNearby
                    : g.nobodyNearby}
                </span>
              </div>
            </div>
          ) : gameState.lastSpyInterrogation && !gameState.winner ? (
            <div className="neo-dossier-folder neo-dossier-folder--law pointer-events-auto w-full max-w-xl bg-background-surface/95 shadow-neo-notice">
              <div className="neo-dossier-folder-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 min-w-0 py-1 px-2.5 sm:px-3 flex items-center justify-between gap-2 text-[11px] md:text-xs">
                <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono uppercase text-zinc-400 shrink-0">{g.interviewLabel}</span>
                  <b className="text-zinc-100 break-words">
                    {gameState.lastSpyInterrogation.targetName}
                  </b>
                </div>
                <div className="flex flex-wrap justify-end gap-1 max-w-[65%]">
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
                        {spy.name.replace(g.agentLabel, "").replace("»", "")}:{" "}
                        {hasContact ? g.nearbyCaps : g.no}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : gameState.mode === "MANIAC_VS_OPERATIVE" &&
            gameState.victimList.length > 0 &&
            !gameState.winner ? (
            <div className="neo-dossier-folder neo-dossier-folder--threat pointer-events-auto w-full max-w-xl bg-background-surface/95 shadow-neo-notice">
              <div className="neo-dossier-folder-spine" aria-hidden="true" />
              <div className="relative z-10 flex-1 min-w-0 py-1 px-2.5 sm:px-3 flex items-center justify-between text-[11px] md:text-xs">
                <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(225,29,72,0.8)] shrink-0" />
                  <span className="text-rose-400 font-bold uppercase tracking-wider shrink-0 text-[11px] md:text-xs">
                    {g.targetLabel}
                  </span>
                  <span className="min-w-0 break-words text-zinc-100 font-black">
                    {allChars.find((c) => c.id === gameState.victimList[0])?.name ??
                      gameState.victimList[0]}
                  </span>
                  <span className="text-[11px] md:text-xs font-mono font-semibold tracking-normal text-rose-300 shrink-0">
                    (#{gameState.victimList[0].replace("c", "").padStart(2, "0")})
                  </span>
                </div>
                <div className="shrink-0 font-medium tracking-normal text-[11px] md:text-xs text-zinc-300 ml-2 flex items-center gap-1.5">
                  <span>{g.next}</span>
                  <b aria-label={g.nextCount(gameState.victimList.length)} className="font-mono font-bold tabular-nums text-rose-200 bg-rose-950/75 border border-rose-600/60 px-1.5 py-0.5 rounded-neo-badge text-[11px] md:text-xs shadow-inner">
                    {gameState.victimList.length}
                  </b>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};
