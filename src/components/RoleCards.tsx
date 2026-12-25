import { useTranslation } from "../i18n/context";
import React, { useState } from "react";
import type { Character, GameState } from "../types/game";
import { getCharacterPortraitPath } from "../constants/characterImages";

export interface RoleCardsProps {
  mode?: string;
  role1Name: string;
  role2Name: string;
  killerNameText: string;
  detectiveNameText: string;
  canPeekKiller: boolean;
  canPeekDetective: boolean;
  onPeekKillerStart?: () => void;
  onPeekKillerEnd?: () => void;
  onPeekDetectiveStart?: () => void;
  onPeekDetectiveEnd?: () => void;
  showKillerRole?: boolean;
  setShowKillerRole?: (val: boolean | ((prev: boolean) => boolean)) => void;
  showDetectiveRole?: boolean;
  setShowDetectiveRole?: (val: boolean | ((prev: boolean) => boolean)) => void;
  isPVP: boolean;
  isHumanTurn?: boolean;
  isKillerTurn?: boolean;
  isDetectiveTurn?: boolean;
  gameState?: GameState;
  killerChar?: Character;
  detectiveChar?: Character;
  spyP1Char?: Character;
  spyP2Char?: Character;
  showSpyP1Role?: boolean;
  setShowSpyP1Role?: (val: boolean) => void;
  showSpyP2Role?: boolean;
  setShowSpyP2Role?: (val: boolean) => void;
  /** Встраиваемый режим внутри единой консоли действий (без внешней рамки/тени). */
  embedded?: boolean;
}

export const RoleCards: React.FC<RoleCardsProps> = ({
  mode: _mode,
  role1Name,
  role2Name,
  killerNameText,
  detectiveNameText,
  canPeekKiller,
  canPeekDetective,
  onPeekKillerStart,
  onPeekKillerEnd,
  onPeekDetectiveStart,
  onPeekDetectiveEnd,
  showKillerRole,
  setShowKillerRole,
  showDetectiveRole,
  setShowDetectiveRole,
  isPVP,
  isHumanTurn,
  isKillerTurn,
  isDetectiveTurn,
  gameState,
  killerChar,
  detectiveChar,
  embedded = false,
}) => {
  const { t: { gameplay: g } } = useTranslation();
  const [localKillerPeeking, setLocalKillerPeeking] = useState(false);
  const [localDetectivePeeking, setLocalDetectivePeeking] = useState(false);

  const isKillerActive = Boolean(showKillerRole || localKillerPeeking);
  const isDetectiveActive = Boolean(showDetectiveRole || localDetectivePeeking);

  const hasTurnInfo = Boolean(
    gameState ||
      typeof isHumanTurn === "boolean" ||
      typeof isKillerTurn === "boolean" ||
      typeof isDetectiveTurn === "boolean"
  );
  const isMatchActive = !gameState?.winner;
  const killerTurnActive =
    typeof isKillerTurn === "boolean"
      ? isKillerTurn
      : Boolean(gameState && gameState.currentTurn === "KILLER");
  const detectiveTurnActive =
    typeof isDetectiveTurn === "boolean"
      ? isDetectiveTurn
      : Boolean(gameState && gameState.currentTurn === "DETECTIVE");

  const isKillerCardMyTurn =
    hasTurnInfo && isMatchActive && killerTurnActive && (isPVP || isHumanTurn !== false);
  const isDetectiveCardMyTurn =
    hasTurnInfo && isMatchActive && detectiveTurnActive && (isPVP || isHumanTurn !== false);
  const isKillerCardWaiting = hasTurnInfo && isMatchActive && !isKillerCardMyTurn;
  const isDetectiveCardWaiting = hasTurnInfo && isMatchActive && !isDetectiveCardMyTurn;

  const showKillerCard = isPVP || canPeekKiller;
  const showDetectiveCard = isPVP || canPeekDetective;
  const singleCard = (showKillerCard && !showDetectiveCard) || (!showKillerCard && showDetectiveCard);
  const containerClass = singleCard
    ? "grid grid-cols-1 w-full"
    : embedded
      ? "grid grid-cols-2 landscape:grid-cols-1 gap-1.5 w-full"
      : "grid grid-cols-2 landscape:grid-cols-1 gap-2 w-full";

  const displayedKillerName = isKillerActive
    ? (killerNameText !== "••••••••" ? killerNameText : killerChar?.name ?? g.classified)
    : killerNameText;

  const displayedDetectiveName = isDetectiveActive
    ? (detectiveNameText !== "••••••••" ? detectiveNameText : detectiveChar?.name ?? g.classified)
    : detectiveNameText;

  const killerPortrait = killerChar ? getCharacterPortraitPath(killerChar.id) : "";
  const detectivePortrait = detectiveChar ? getCharacterPortraitPath(detectiveChar.id) : "";

  // Обработчики для Киллера / Преступника (строгое удержание)
  const handleKillerPointerDown = () => {
    if (!canPeekKiller) return;
    setLocalKillerPeeking(true);
    setShowKillerRole?.(true);
    onPeekKillerStart?.();
  };

  const handleKillerPointerEnd = () => {
    if (!localKillerPeeking && !showKillerRole) return;
    setLocalKillerPeeking(false);
    setShowKillerRole?.(false);
    onPeekKillerEnd?.();
  };

  // Обработчики для Детектива / Оперативника (строгое удержание)
  const handleDetectivePointerDown = () => {
    if (!canPeekDetective) return;
    setLocalDetectivePeeking(true);
    setShowDetectiveRole?.(true);
    onPeekDetectiveStart?.();
  };

  const handleDetectivePointerEnd = () => {
    if (!localDetectivePeeking && !showDetectiveRole) return;
    setLocalDetectivePeeking(false);
    setShowDetectiveRole?.(false);
    onPeekDetectiveEnd?.();
  };

  const isCompactInlineSingle = embedded && singleCard;

  return (
    <div className={containerClass}>
      {showKillerCard && (
        <div
          className={`match-role-panel role-flip-scene relative overflow-hidden min-w-0 flex-1 flex ${
            isCompactInlineSingle ? "flex-row items-center justify-between gap-2 px-1 py-0.5" : "flex-col justify-between"
          } transition-colors duration-200 ${
            embedded
              ? singleCard
                ? "rounded-neo-control bg-transparent border border-transparent"
                : `p-1 gap-1 rounded-neo-control bg-background-panel/70 border ${
                    isKillerActive
                      ? "border-rose-500/60"
                      : isKillerCardMyTurn
                        ? "border-rose-500/45"
                        : isKillerCardWaiting
                          ? "border-white/10 opacity-80"
                          : "border-white/15"
                  }`
              : `p-2 sm:p-2.5 md:p-3 gap-1.5 sm:gap-2 neo-card rounded-neo-panel ${
                  isKillerActive
                    ? "border-rose-500/60 border-t-rose-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_30px_rgba(225,29,72,0.32)]"
                    : isKillerCardMyTurn
                      ? "border-rose-500/50 border-t-rose-400/65"
                      : isKillerCardWaiting
                        ? "border-white/10 opacity-80"
                        : "border-t-white/25"
                }`
          }`}
        >
          {/* Диагональная секретная рубашка в закрытом состоянии */}
          <div
            aria-hidden="true"
            className={`classified-stripes absolute inset-0 pointer-events-none transition-opacity duration-200 ${
              isKillerActive ? "opacity-0" : "opacity-35"
            }`}
          />
          {isKillerActive && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none bg-gradient-to-br from-rose-950/70 via-background-surface/90 to-background-main/95"
            />
          )}

          <div
            className={`match-role-details relative z-10 flex ${
              isCompactInlineSingle ? "flex-row items-center gap-2 min-w-0 flex-1" : "flex-col gap-1 w-full"
            } transition-transform duration-300`}
            style={{
              transform: isKillerActive ? "rotateX(0deg) translateZ(4px)" : "rotateX(0deg)",
            }}
          >
            {isCompactInlineSingle ? (
              <>
                {isKillerActive && killerPortrait ? (
                  <img
                    src={killerPortrait}
                    alt=""
                    className="w-8 h-9 rounded-lg object-cover object-top border border-rose-400/50 shadow-md shrink-0"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="w-8 h-9 rounded-lg bg-black/65 border border-rose-500/30 flex items-center justify-center text-rose-400/90 shrink-0 shadow-inner"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="w-3.5 h-3.5">
                      <rect x="4" y="11" width="16" height="10" rx="2" />
                      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                    </svg>
                  </div>
                )}
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 match-role-caption min-w-0">
                    <span className="text-[11px] font-display font-bold text-rose-100 uppercase bg-rose-950/90 border border-rose-500/50 border-t-rose-400/70 px-1.5 py-px rounded-neo-badge shrink-0 tracking-wider whitespace-nowrap shadow-sm">
                      {role1Name === g.operative ? g.op : role1Name}
                    </span>
                    <span
                      className={`inline-flex items-center text-[11px] font-mono uppercase tracking-wider px-1.5 py-px rounded-neo-badge border ${
                        isKillerActive
                          ? "text-rose-200 bg-rose-950/80 border-rose-500/40"
                          : isKillerCardWaiting
                            ? "text-zinc-400 bg-background-main/80 border-white/10"
                            : "text-zinc-300 bg-background-main/80 border-white/10"
                      }`}
                    >
                      {isKillerActive ? g.revealed : isKillerCardWaiting ? g.waiting : g.secret}
                    </span>
                  </div>
                  <div
                    title={displayedKillerName}
                    className="text-xs sm:text-sm font-bold text-zinc-100 uppercase tracking-wide leading-tight match-role-name whitespace-normal break-words min-w-0"
                  >
                    {displayedKillerName}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className={`flex items-center justify-between gap-1 match-role-caption w-full ${embedded ? "min-h-0" : "min-h-[24px]"}`}>
                  <span className="text-[11px] sm:text-xs font-display font-bold text-rose-100 uppercase bg-rose-950/90 border border-rose-500/50 border-t-rose-400/70 px-1.5 sm:px-2 py-0.5 rounded-neo-badge shrink-0 tracking-wider whitespace-nowrap shadow-sm">
                    {role1Name === g.operative ? g.op : role1Name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-neo-badge border ${
                      isKillerActive
                        ? "text-rose-200 bg-rose-950/80 border-rose-500/40"
                        : isKillerCardMyTurn
                          ? "text-rose-100 bg-rose-950/90 border-rose-500/60 font-bold"
                          : isKillerCardWaiting
                            ? "text-zinc-400 bg-background-main/80 border-white/10"
                            : "text-zinc-300 bg-background-main/80 border-white/10"
                    }`}
                  >
                    {!isKillerActive && isKillerCardMyTurn && !embedded && (
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-rose-400 shrink-0" />
                    )}
                    {isKillerActive
                      ? g.revealed
                      : isKillerCardMyTurn && !embedded
                        ? g.yourTurn
                        : isKillerCardWaiting
                          ? g.waiting
                          : singleCard && !embedded
                            ? g.topSecret
                            : g.secret}
                  </span>
                </div>

                <div className="flex items-center gap-2 min-w-0 w-full">
                  {isKillerActive && killerPortrait ? (
                    <img
                      src={killerPortrait}
                      alt=""
                      className={`${embedded ? "w-6 h-7" : "w-8 h-9 md:w-10 md:h-11"} rounded-lg object-cover object-top border border-rose-400/50 shadow-md shrink-0`}
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className={`${embedded ? "w-6 h-7" : "w-8 h-9 md:w-10 md:h-11"} rounded-lg bg-black/65 border border-rose-500/30 flex items-center justify-center text-rose-400/90 shrink-0 shadow-inner`}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="w-3.5 h-3.5 md:w-4 md:h-4">
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                    </div>
                  )}

                  <div
                    title={displayedKillerName}
                    className={`text-xs sm:text-sm font-bold text-zinc-100 uppercase tracking-wide leading-tight match-role-name whitespace-normal break-words min-w-0 flex-1 ${embedded ? "min-h-[1.5rem]" : "min-h-[2.25rem]"} flex items-center`}
                  >
                    {displayedKillerName}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onPointerDown={handleKillerPointerDown}
            onPointerUp={handleKillerPointerEnd}
            onPointerLeave={handleKillerPointerEnd}
            onPointerCancel={handleKillerPointerEnd}
            onClick={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            disabled={!canPeekKiller}
            className={`relative z-10 ${
              isCompactInlineSingle
                ? "shrink-0 min-h-[38px] h-9 px-3 py-1"
                : embedded
                  ? "w-full min-h-[36px] h-9 px-2 py-1"
                  : "w-full min-h-11 px-2.5 py-1.5"
            } rounded-neo-control text-xs font-display font-bold uppercase tracking-wider transition flex items-center justify-center gap-1.5 select-none pointer-events-auto touch-manipulation ${
              !canPeekKiller
                ? "bg-zinc-950/70 text-zinc-500 border border-white/10 cursor-not-allowed opacity-55"
                : isKillerActive
                  ? "neo-btn neo-button-danger scale-[0.98] shadow-[0_0_16px_rgba(225,29,72,0.5)] ring-1 ring-rose-400/60"
                  : "neo-btn neo-button-danger"
            }`}
          >
            {!canPeekKiller ? (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>{g.lock}</span>
              </>
            ) : (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>{g.role}</span>
              </>
            )}
          </button>
        </div>
      )}

      {showDetectiveCard && (
        <div
          className={`match-role-panel role-flip-scene relative overflow-hidden min-w-0 flex-1 flex ${
            isCompactInlineSingle ? "flex-row items-center justify-between gap-2 px-1 py-0.5" : "flex-col justify-between"
          } transition-colors duration-200 ${
            embedded
              ? singleCard
                ? "rounded-neo-control bg-transparent border border-transparent"
                : `p-1 gap-1 rounded-neo-control bg-background-panel/70 border ${
                    isDetectiveActive
                      ? "border-blue-500/60"
                      : isDetectiveCardMyTurn
                        ? "border-blue-500/45"
                        : isDetectiveCardWaiting
                          ? "border-white/10 opacity-80"
                          : "border-white/15"
                  }`
              : `p-2 sm:p-2.5 md:p-3 gap-1.5 sm:gap-2 neo-card rounded-neo-panel ${
                  isDetectiveActive
                    ? "border-blue-500/60 border-t-blue-300/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_12px_30px_rgba(37,99,235,0.32)]"
                    : isDetectiveCardMyTurn
                      ? "border-blue-500/50 border-t-blue-400/65"
                      : isDetectiveCardWaiting
                        ? "border-white/10 opacity-80"
                        : "border-t-white/25"
                }`
          }`}
        >
          {/* Диагональная секретная рубашка Закона в закрытом состоянии */}
          <div
            aria-hidden="true"
            className={`classified-stripes-law absolute inset-0 pointer-events-none transition-opacity duration-200 ${
              isDetectiveActive ? "opacity-0" : "opacity-35"
            }`}
          />
          {isDetectiveActive && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none bg-gradient-to-br from-blue-950/75 via-background-surface/90 to-background-main/95"
            />
          )}

          <div
            className={`match-role-details relative z-10 flex ${
              isCompactInlineSingle ? "flex-row items-center gap-2 min-w-0 flex-1" : "flex-col gap-1 w-full"
            } transition-transform duration-300`}
            style={{
              transform: isDetectiveActive ? "rotateX(0deg) translateZ(4px)" : "rotateX(0deg)",
            }}
          >
            {isCompactInlineSingle ? (
              <>
                {isDetectiveActive && detectivePortrait ? (
                  <img
                    src={detectivePortrait}
                    alt=""
                    className="w-8 h-9 rounded-lg object-cover object-top border border-blue-400/50 shadow-md shrink-0"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="w-8 h-9 rounded-lg bg-black/65 border border-blue-500/30 flex items-center justify-center text-blue-400/90 shrink-0 shadow-inner"
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="w-3.5 h-3.5">
                      <rect x="4" y="11" width="16" height="10" rx="2" />
                      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                    </svg>
                  </div>
                )}
                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 match-role-caption min-w-0">
                    <span className="text-[11px] font-display font-bold uppercase px-1.5 py-px rounded-neo-badge shrink-0 tracking-wider whitespace-nowrap shadow-sm text-blue-100 bg-blue-950/90 border border-blue-500/50 border-t-blue-400/70">
                      {role2Name === g.operative ? g.op : role2Name}
                    </span>
                    <span
                      className={`inline-flex items-center text-[11px] font-mono uppercase tracking-wider px-1.5 py-px rounded-neo-badge border ${
                        isDetectiveActive
                          ? "text-blue-200 bg-blue-950/80 border-blue-500/40"
                          : isDetectiveCardWaiting
                            ? "text-zinc-400 bg-background-main/80 border-white/10"
                            : "text-zinc-300 bg-background-main/80 border-white/10"
                      }`}
                    >
                      {isDetectiveActive ? g.revealed : isDetectiveCardWaiting ? g.waiting : g.secret}
                    </span>
                  </div>
                  <div
                    title={displayedDetectiveName}
                    className="text-xs sm:text-sm font-bold text-zinc-100 uppercase tracking-wide leading-tight match-role-name whitespace-normal break-words min-w-0"
                  >
                    {displayedDetectiveName}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className={`flex items-center justify-between gap-1 match-role-caption w-full ${embedded ? "min-h-0" : "min-h-[24px]"}`}>
                  <span className="text-[11px] sm:text-xs font-display font-bold uppercase px-1.5 sm:px-2 py-0.5 rounded-neo-badge shrink-0 tracking-wider whitespace-nowrap shadow-sm text-blue-100 bg-blue-950/90 border border-blue-500/50 border-t-blue-400/70">
                    {role2Name === g.operative ? g.op : role2Name}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-neo-badge border ${
                      isDetectiveActive
                        ? "text-blue-200 bg-blue-950/80 border-blue-500/40"
                        : isDetectiveCardMyTurn
                          ? "text-blue-100 bg-blue-950/90 border-blue-500/60 font-bold"
                          : isDetectiveCardWaiting
                            ? "text-zinc-400 bg-background-main/80 border-white/10"
                            : "text-zinc-300 bg-background-main/80 border-white/10"
                    }`}
                  >
                    {!isDetectiveActive && isDetectiveCardMyTurn && !embedded && (
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0" />
                    )}
                    {isDetectiveActive
                      ? g.revealed
                      : isDetectiveCardMyTurn && !embedded
                        ? g.yourTurn
                        : isDetectiveCardWaiting
                          ? g.waiting
                          : singleCard && !embedded
                            ? g.topSecret
                            : g.secret}
                  </span>
                </div>

                <div className="flex items-center gap-2 min-w-0 w-full">
                  {isDetectiveActive && detectivePortrait ? (
                    <img
                      src={detectivePortrait}
                      alt=""
                      className={`${embedded ? "w-6 h-7" : "w-8 h-9 md:w-10 md:h-11"} rounded-lg object-cover object-top border border-blue-400/50 shadow-md shrink-0`}
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className={`${embedded ? "w-6 h-7" : "w-8 h-9 md:w-10 md:h-11"} rounded-lg bg-black/65 border border-blue-500/30 flex items-center justify-center text-blue-400/90 shrink-0 shadow-inner`}
                    >
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="w-3.5 h-3.5 md:w-4 md:h-4">
                        <rect x="4" y="11" width="16" height="10" rx="2" />
                        <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                      </svg>
                    </div>
                  )}

                  <div
                    title={displayedDetectiveName}
                    className={`text-xs sm:text-sm font-bold text-zinc-100 uppercase tracking-wide leading-tight match-role-name whitespace-normal break-words min-w-0 flex-1 ${embedded ? "min-h-[1.5rem]" : "min-h-[2.25rem]"} flex items-center`}
                  >
                    {displayedDetectiveName}
                  </div>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            onPointerDown={handleDetectivePointerDown}
            onPointerUp={handleDetectivePointerEnd}
            onPointerLeave={handleDetectivePointerEnd}
            onPointerCancel={handleDetectivePointerEnd}
            onClick={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            disabled={!canPeekDetective}
            className={`relative z-10 ${
              isCompactInlineSingle
                ? "shrink-0 min-h-[38px] h-9 px-3 py-1"
                : embedded
                  ? "w-full min-h-[36px] h-9 px-2 py-1"
                  : "w-full min-h-11 px-2.5 py-1.5"
            } rounded-neo-control text-xs font-display font-bold uppercase tracking-wider transition flex items-center justify-center gap-1.5 select-none pointer-events-auto touch-manipulation ${
              !canPeekDetective
                ? "bg-zinc-950/70 text-zinc-500 border border-white/10 cursor-not-allowed opacity-55"
                : isDetectiveActive
                  ? "neo-btn neo-button-law scale-[0.98] shadow-[0_0_16px_rgba(37,99,235,0.5)] ring-1 ring-blue-400/60"
                  : "neo-btn neo-button-law"
            }`}
          >
            {!canPeekDetective ? (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                <span>{g.lock}</span>
              </>
            ) : (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-3.5 h-3.5 md:w-4 md:h-4 shrink-0">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>{g.role}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
