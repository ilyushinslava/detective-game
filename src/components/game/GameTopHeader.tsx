import React from "react";
import type { GameState } from "../../types/game";
import { useGameTimerDisplay } from "../../hooks/useGameTimer";

export interface GameTopHeaderProps {
  gameState: GameState;
  isHumanTurn: boolean;
  currentRoleName: string;
  pillClasses: string;
  dotClasses: string;
  secondsElapsed?: number;
  formatTimer: (totalSeconds: number) => string;
  unreadLogCount: number;
  setIsLogOpen: (open: boolean) => void;
  setUnreadLogCount: (count: number) => void;
  setIsNotebookOpen?: (open: boolean) => void;
  onOpenRules?: () => void;
  setIsMenuOpen: (open: boolean) => void;
  onReset: () => void;
}

export const GameTopHeader: React.FC<GameTopHeaderProps> = ({
  gameState,
  isHumanTurn,
  currentRoleName,
  pillClasses: _pillClasses,
  dotClasses: _dotClasses,
  secondsElapsed,
  formatTimer,
  unreadLogCount,
  setIsLogOpen,
  setUnreadLogCount,
  setIsNotebookOpen,
  onOpenRules,
  setIsMenuOpen,
  onReset,
}) => {
  const liveSeconds = useGameTimerDisplay();
  const displaySeconds = secondsElapsed !== undefined ? secondsElapsed : liveSeconds;
  return (
    <header className="match-header relative w-full px-2 sm:px-3 md:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 md:py-3 border-b border-border-subtle bg-background-surface/85 backdrop-blur-xl grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[auto_minmax(0,1fr)_auto] md:grid-cols-[minmax(11rem,1fr)_minmax(0,auto)_minmax(11rem,1fr)] items-center z-header shrink-0 shadow-lg gap-1 sm:gap-2">
      <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0 z-10">
        <button
          onClick={() => setIsMenuOpen(true)}
          className="w-9 h-9 sm:w-11 sm:h-11 neo-card-interactive rounded-neo-control flex items-center justify-center font-bold text-xs md:text-sm shrink-0 cursor-pointer text-zinc-300 hover:text-white border-t-white/25 active:scale-95 shadow-md touch-manipulation"
          title="Пауза и меню"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 md:w-5 md:h-5">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setIsNotebookOpen?.(true)}
          className="w-9 h-9 sm:w-11 sm:h-11 neo-card-interactive rounded-neo-control flex items-center justify-center font-bold text-xs md:text-sm shrink-0 cursor-pointer text-zinc-300 hover:text-white border-t-white/25 active:scale-95 shadow-md touch-manipulation"
          title="Блокнот"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 md:w-5 md:h-5">
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </svg>
        </button>
        {onOpenRules && (
          <button
            type="button"
            onClick={onOpenRules}
            aria-label="Правила и роли"
            title="Правила и роли"
            className="w-9 h-9 sm:w-11 sm:h-11 neo-card-interactive rounded-neo-control flex items-center justify-center font-bold text-xs md:text-sm shrink-0 cursor-pointer text-zinc-300 hover:text-white border-t-white/25 active:scale-95 shadow-md touch-manipulation"
          >
            <span className="font-display font-black text-sm md:text-base leading-none">?</span>
          </button>
        )}
      </div>

      <div className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto flex-1 min-w-0 flex justify-center items-center px-0.5 sm:px-1 z-0">
        {(() => {
          const isThreatTone =
            gameState.winner === "KILLER" ||
            (gameState.winner === null && gameState.currentTurn === "KILLER");
          const turnTitle =
            gameState.winner !== null
              ? gameState.winner === "KILLER"
                ? "ПОБЕДА КРИМИНАЛА"
                : "ПОБЕДА ЗАКОНА"
              : gameState.opponent === "ONLINE"
                ? isHumanTurn
                  ? "ВАШ ХОД"
                  : "ХОД ВРАГА"
                : currentRoleName.toUpperCase().startsWith("ХОД ")
                  ? currentRoleName.toUpperCase()
                  : `ХОД: ${currentRoleName.toUpperCase()}`;

          return (
            <div
              data-turn-status
              className={`neo-clearance-tag max-w-full ${
                isThreatTone ? "neo-clearance-tag--threat" : "neo-clearance-tag--law"
              }`}
            >
              <div className="neo-clearance-spine" aria-hidden="true" />
              <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1 sm:py-1.5 min-w-0">
                <span
                  aria-hidden="true"
                  className={`shrink-0 ${isThreatTone ? "text-rose-300" : "text-blue-300"}`}
                >
                  {isThreatTone ? (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
                      <circle cx="12" cy="12" r="8" />
                      <line x1="22" y1="12" x2="18" y2="12" />
                      <line x1="6" y1="12" x2="2" y2="12" />
                      <line x1="12" y1="6" x2="12" y2="2" />
                      <line x1="12" y1="22" x2="12" y2="18" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-3.5 h-3.5 sm:w-4 sm:h-4">
                      <circle cx="11" cy="11" r="7" />
                      <line x1="20" y1="20" x2="16.2" y2="16.2" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0 font-display text-xs sm:text-sm md:text-base font-bold tracking-wider uppercase text-white break-words text-center leading-tight">
                  {turnTitle}
                </span>
              </div>
            </div>
          );
        })()}
      </div>

      <div className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto flex justify-end items-center gap-1 sm:gap-1.5 md:gap-3 min-w-0 z-10">
        <div
          data-testid="game-timer"
          className="neo-clearance-timer flex items-center justify-center rounded-lg border border-white/15 px-2.5 py-0.5 md:py-0 md:px-3.5 h-8 md:h-11 text-xs md:text-sm font-mono font-bold tabular-nums text-zinc-100 tracking-wider shadow-md shrink-0"
        >
          {formatTimer(displaySeconds)}
        </div>
        <button
          onClick={() => {
            setIsLogOpen(true);
            setUnreadLogCount(0);
          }}
          className="relative w-9 h-9 sm:w-11 sm:h-11 neo-card-interactive rounded-neo-control flex items-center justify-center font-bold text-xs md:text-sm shrink-0 cursor-pointer text-zinc-300 hover:text-white border-t-white/25 active:scale-95 shadow-md touch-manipulation landscape:hidden"
          title="Журнал событий"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 md:w-5 md:h-5">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
          {unreadLogCount > 0 && (
            <span className="absolute -top-1 -right-1 bg-rose-600 text-white text-[11px] font-mono font-bold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center shadow-md border border-white/25">
              {unreadLogCount}
            </span>
          )}
        </button>
        <button
          onClick={onReset}
          className="h-9 min-w-9 sm:h-11 sm:min-w-11 justify-center px-2 sm:px-3 rounded-neo-control neo-card-interactive border-t-white/25 text-zinc-200 hover:text-white text-xs font-bold uppercase tracking-wider transition-all active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer shadow-md touch-manipulation"
          title="Перезапустить партию"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          <span className="hidden md:inline">Заново</span>
        </button>
      </div>
    </header>
  );
};
