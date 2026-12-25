import { useTranslation } from "../../i18n/context";
import React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
  isOpponentConnected?: boolean;
}

const headerTarget = "flex min-w-9 min-h-[36px] h-9 sm:min-w-10 sm:min-h-[40px] sm:h-10 shrink-0 items-center justify-center rounded-neo-control touch-manipulation cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70";
const headerFace = "relative flex items-center justify-center rounded-neo-control neo-card-interactive border-t-white/25 shadow-md text-xs font-bold hover:text-white";
const iconFace = `${headerFace} w-8 h-8 sm:w-9 sm:h-9 md:w-10 md:h-10 md:text-sm text-zinc-300`;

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
  isOpponentConnected,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const liveSeconds = useGameTimerDisplay();
  const displaySeconds = secondsElapsed !== undefined ? secondsElapsed : liveSeconds;
  const isOnline = gameState.opponent === "ONLINE";
  const isConnected = isOpponentConnected !== false;
  const phaseLabel =
    gameState.winner === null
      ? gameState.phase === "SHIFT"
        ? g.shiftLabel
        : gameState.phase === "ACTION"
          ? g.action
          : null
      : null;

  return (
    <header className="match-header relative w-full px-1.5 sm:px-3 md:px-5 pt-[max(0.125rem,env(safe-area-inset-top))] pb-0.5 sm:pt-[max(0.375rem,env(safe-area-inset-top))] sm:pb-1.5 md:pb-2 border-b border-border-subtle bg-background-surface/95 grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] md:grid-cols-[minmax(11rem,1fr)_minmax(0,auto)_minmax(11rem,1fr)] items-center z-header shrink-0 shadow-lg gap-x-1 gap-y-0.5 sm:gap-1.5">
      <div className="flex items-center gap-0 sm:gap-1.5 md:gap-2 shrink-0 z-10">
        <button
          type="button"
          onClick={() => setIsMenuOpen(true)}
          className={headerTarget}
          aria-label={g.pauseAndMenu}
          title={g.pauseAndMenu}
        >
          <span className={iconFace}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 md:w-5 md:h-5">
              <rect x="6" y="4" width="4" height="16" />
              <rect x="14" y="4" width="4" height="16" />
            </svg>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setIsNotebookOpen?.(true)}
          className={headerTarget}
          aria-label={g.notebook}
          title={g.notebook}
        >
          <span className={iconFace}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4 md:w-5 md:h-5">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
            </svg>
          </span>
        </button>
        {onOpenRules && (
          <button
            type="button"
            onClick={onOpenRules}
            aria-label={g.rulesAndRoles}
            title={g.rulesAndRoles}
            className={headerTarget}
          >
            <span className={iconFace}>
              <span className="font-display font-black text-sm md:text-base leading-none">?</span>
            </span>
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
                ? g.crimeWins
                : g.lawWinsCaps
              : gameState.opponent === "ONLINE"
                ? isHumanTurn
                  ? g.yourTurn
                  : g.enemyTurn
                : currentRoleName.toUpperCase().startsWith(g.turnCaps)
                  ? currentRoleName.toUpperCase()
                  : g.turnName(currentRoleName.toUpperCase());

          return (
            <div
              data-turn-status
              className={`max-w-full min-w-0 overflow-hidden inline-flex items-center rounded-neo-control border ${
                isThreatTone
                  ? "border-rose-500/35 bg-rose-950/20"
                  : "border-blue-500/35 bg-blue-950/20"
              }`}
            >
              <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-0.5 sm:py-1 min-w-0 flex-1">
                {isOnline && (
                  <span
                    role="img"
                    aria-label={isConnected ? g.onlineLabel : g.reconnectingLabel}
                    title={isConnected ? g.onlineLabel : g.reconnectingLabel}
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isConnected
                        ? "bg-emerald-400"
                        : "bg-rose-500 animate-pulse"
                    }`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`hidden sm:inline-flex shrink-0 ${isThreatTone ? "text-rose-300" : "text-blue-300"}`}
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
                <div className="min-w-0 flex items-center justify-center gap-x-1.5">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={turnTitle}
                      initial={shouldReduceMotion ? false : { opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      transition={{ duration: shouldReduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="min-w-0 whitespace-normal break-words text-center font-display text-[11px] sm:text-sm md:text-base font-bold tracking-wide sm:tracking-wider uppercase text-white leading-tight"
                      title={turnTitle}
                    >
                      {turnTitle}
                    </motion.span>
                  </AnimatePresence>
                  {phaseLabel && (
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={phaseLabel}
                        initial={shouldReduceMotion ? false : { opacity: 0, y: -6, scale: 0.92 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.92 }}
                        transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                        className={`hidden sm:inline-flex items-center shrink-0 whitespace-nowrap font-mono text-[11px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-neo-badge border ${
                          gameState.phase === "ACTION"
                            ? isThreatTone
                              ? "text-rose-100 bg-rose-500/20 border-rose-400/40"
                              : "text-blue-100 bg-blue-500/20 border-blue-400/40"
                            : "text-zinc-200 bg-white/[0.08] border-white/15"
                        }`}
                      >
                        {phaseLabel}
                      </motion.span>
                    </AnimatePresence>
                  )}
                </div>
              </div>
              <div
                data-testid="game-timer"
                className="flex items-center justify-center self-stretch border-l border-white/15 px-2 sm:px-2.5 md:px-3 text-[11px] sm:text-xs md:text-sm font-mono font-bold tabular-nums text-zinc-100 tracking-wider shrink-0"
              >
                {formatTimer(displaySeconds)}
              </div>
            </div>
          );
        })()}
      </div>

      <div className="col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto flex justify-end items-center gap-0 sm:gap-1.5 md:gap-3 shrink-0 z-10">
        <button
          type="button"
          onClick={() => {
            setIsLogOpen(true);
            setUnreadLogCount(0);
          }}
          className={`${headerTarget} landscape:hidden match-header-log-btn`}
          aria-label={g.eventLogLabel}
          title={g.eventLogLabel}
        >
          <span className={iconFace}>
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
          </span>
        </button>
        <button
          type="button"
          onClick={onReset}
          className={headerTarget}
          aria-label={g.restartMatch}
          title={g.restartMatch}
        >
          <span className={`${headerFace} h-8 min-w-8 sm:h-9 sm:min-w-9 md:h-10 md:min-w-10 px-2 sm:px-2.5 text-zinc-200 uppercase tracking-wider gap-1.5`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3.5 h-3.5">
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span className="hidden md:inline">{g.restartLabel}</span>
          </span>
        </button>
      </div>
    </header>
  );
};
