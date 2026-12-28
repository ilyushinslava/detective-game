import { localizeEvent } from "../../i18n/events";
import { useTranslation } from "../../i18n/context";
import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import type { GameState, Character } from "../../types/game";
import { CharacterCard } from "../CharacterCard";
import {
  CoinIndicator,
  getCardNameTextClass,
  getCompactStatusRowClass,
  getOfficialStatusBadge,
  isCharacterTargetVictim,
  resolveCardVisualState,
} from "../character";
import { ThinkingBanner } from "../ui/ThinkingBanner";
import { OnboardingTooltip } from "../ui/OnboardingTooltip";
import { getOnboardingTipCopy, useOnboardingTip } from "../../utils/onboardingTips";
import { hapticSelection, hapticImpactLight } from "../../utils/haptics";
import { ControllerIcons } from "./controllerIcons";
import { ControllerToolbar } from "./ControllerToolbar";
import { DetectiveNotebookModal } from "./DetectiveNotebookModal";

interface ControllerWaitingViewProps {
  isKiller: boolean;
  roleName: string;
  myCharacter: Character | null;
  neighbors: Character[];
  activeAIThinking: boolean;
  isPeeking: boolean;
  setIsPeeking: (val: boolean) => void;
  isNotebookOpen: boolean;
  setIsNotebookOpen: (val: boolean) => void;
  onExit?: () => void;
  gameState: GameState;
  currentMatchCharacters: Character[];
  marks: Record<string, any>;
  notes: string;
  cycleMark: (id: string) => void;
  setMark: (id: string, mark: any) => void;
  setNotesText: (text: string) => void;
  clearNotebook: () => void;
  renderConnectionLossOverlay: () => React.ReactNode;
  renderOpponentReconnectingBanner: () => React.ReactNode;
  isReconnecting?: boolean;
  isHost?: boolean;
  onOpenTvRemote?: () => void;
  isLocalSfxEnabled?: boolean;
  onToggleLocalSfx?: () => void;
  isAwaitingTvSync?: boolean;
}

export const ControllerWaitingView: React.FC<ControllerWaitingViewProps> = ({
  isKiller,
  roleName,
  myCharacter,
  neighbors,
  activeAIThinking,
  isPeeking,
  setIsPeeking,
  isNotebookOpen,
  setIsNotebookOpen,
  onExit,
  gameState,
  currentMatchCharacters,
  marks,
  notes,
  cycleMark,
  setMark,
  setNotesText,
  clearNotebook,
  renderConnectionLossOverlay,
  renderOpponentReconnectingBanner,
  isReconnecting = false,
  isHost,
  onOpenTvRemote,
  isLocalSfxEnabled,
  onToggleLocalSfx,
  isAwaitingTvSync = false,
}) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const shouldReduceMotion = useReducedMotion();
  const roleHoldTip = useOnboardingTip(
    "role_hold_peek",
    Boolean(myCharacter && !isPeeking && !gameState.winner)
  );


  const lastEvent = gameState.log?.[gameState.log.length - 1];
  return (
    <div
      data-testid="controller-waiting"
      className="flex h-[100dvh] min-h-[100dvh] w-full max-w-full flex-col items-center justify-between bg-background-controller p-4 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-zinc-100 select-none font-sans overflow-hidden relative overscroll-none touch-manipulation"
    >
      {/* Деликатный фирменный Neo-Noir фон со свечением */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 neo-controller-atmosphere ${
          isKiller ? "neo-controller-atmosphere-threat" : "neo-controller-atmosphere-law"
        } pointer-events-none`}
      />

      {/* Верхняя статусная строка синхронизации */}
      <div className="w-full flex justify-between items-center border-b border-white/10 pb-2.5 gap-2 relative z-10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              isReconnecting
                ? "bg-amber-400 animate-pulse"
                : isKiller
                ? "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)]"
                : "bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]"
            }`}
          />
          <span
            className={`text-xs font-display uppercase tracking-wider font-bold leading-tight break-words ${
              isReconnecting ? "text-amber-200" : "text-zinc-200"
            }`}
          >
            {isReconnecting ? g.reconnectingCaps : g.connectedToTvCaps}
          </span>
        </div>
        <ControllerToolbar
          isLocalSfxEnabled={isLocalSfxEnabled}
          onToggleLocalSfx={onToggleLocalSfx}
          onOpenNotebook={() => setIsNotebookOpen(true)}
          isHost={isHost}
          onOpenTvRemote={onOpenTvRemote}
          onExit={onExit}
          showNotebookLabelOnXs
        />
      </div>

      {/* Центральный блок: Тактический радар ожидания */}
      <motion.div
        key={`waiting-stage-${isAwaitingTvSync ? 'sync' : gameState.currentTurn}`}
        initial={shouldReduceMotion ? false : { opacity: 0.78, scale: 0.985, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="flex-1 min-h-0 overflow-hidden flex flex-col items-center justify-center max-w-sm w-full px-1 py-1 sm:py-2 relative z-10"
      >
        <div className="relative [@media(max-height:650px)]:hidden size-20 sm:size-28 h-compact:size-14 shrink-0 rounded-full border border-white/10 bg-zinc-950/60 flex items-center justify-center overflow-hidden shadow-[0_0_20px_rgba(0,0,0,0.8)] mb-2 h-compact:mb-1.5 sm:mb-3">
          <div className="absolute inset-1.5 sm:inset-2 rounded-full border border-white/5" />
          <div className="absolute inset-4 sm:inset-6 rounded-full border border-white/5" />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-full h-px bg-white/5" />
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="h-full w-px bg-white/5" />
          </div>
          <div
            aria-hidden="true"
            data-testid="waiting-radar-sweep"
            className="pointer-events-none absolute inset-0 rounded-full animate-[spin_5s_linear_infinite] motion-reduce:animate-none"
            style={{
              background: isKiller
                ? "conic-gradient(from 0deg, transparent 0deg, transparent 275deg, rgba(225, 29, 72, 0.28) 355deg, rgba(251, 113, 133, 0.65) 360deg)"
                : "conic-gradient(from 0deg, transparent 0deg, transparent 275deg, rgba(37, 99, 235, 0.28) 355deg, rgba(96, 165, 250, 0.65) 360deg)",
            }}
          />

          <div
            className={`w-9 h-9 sm:w-12 sm:h-12 rounded-xl bg-zinc-950 border border-white/15 flex items-center justify-center z-10 shadow-2xl ${
              isKiller ? "text-rose-400" : "text-blue-400"
            }`}
          >
            <ControllerIcons.Radar />
          </div>
        </div>

        <h2
          data-testid="controller-waiting-phase-badge"
          aria-live="polite"
          className="font-display text-xl h-compact:text-lg sm:text-2xl font-black uppercase tracking-wider text-white mb-1.5 shrink-0"
        >
          {activeAIThinking
            ? g.opponentTurnCaps
            : isAwaitingTvSync
              ? g.sendingWaitingForTv
              : g.anotherPlayerSTurn}
        </h2>

        {activeAIThinking ? (
          <div className="w-full my-1.5">
            <ThinkingBanner label={g.analyzing} />
          </div>
        ) : (
          <p className="text-xs text-zinc-300 leading-snug max-w-xs mb-2.5 h-compact:mb-1.5 sm:mb-3 font-sans shrink-0">
            {g.watchTheTvForUpdates}
          </p>
        )}

        {lastEvent && (
          <section aria-label={g.latestEvent} className="neo-card rounded-neo-panel flex items-center gap-2 mb-2 w-full shrink-0 p-2.5 text-left">
            <div className="min-w-0 flex-1">
              <h3 className="text-[11px] font-display uppercase tracking-widest text-zinc-400">{g.latestEvent}</h3>
              <p aria-live="polite" className="text-xs leading-snug text-zinc-100 break-words max-h-[12dvh] overflow-y-auto overscroll-contain custom-scrollbar">{localizeEvent(lastEvent, g)}</p>
            </div>
          </section>
        )}

        {/* Карточка досье игрока («Тактильное досье») */}
        <div className="relative w-full shrink-0 mb-2 h-compact:mb-1.5 sm:mb-3">
          {roleHoldTip.isVisible && (
            <OnboardingTooltip
              message={getOnboardingTipCopy("role_hold_peek", lang)}
              onDismiss={roleHoldTip.dismiss}
              placement="inline"
              tone={isKiller ? "threat" : "law"}
              testId="onboarding-tip-role-hold"
            />
          )}
        <div
          className={`neo-dossier-folder ${
            isKiller ? "neo-dossier-folder--threat" : "neo-dossier-folder--law"
          } w-full text-left`}
        >
          <div className="neo-dossier-folder-spine" aria-hidden="true" />
          <div
            aria-hidden="true"
            className={`${isKiller ? "classified-stripes" : "classified-stripes-law"} absolute inset-0 pointer-events-none transition-opacity duration-200 ${
              isPeeking ? "opacity-0" : "opacity-25"
            }`}
          />
          <div className="relative z-10 flex-1 min-w-0 p-2.5 h-compact:p-2 sm:p-3">
            <div className="text-xs font-display font-bold uppercase tracking-wider text-zinc-300 mb-2 flex items-center justify-between gap-2">
              <span>{g.yourRoleYourFile}</span>
              <span className="text-zinc-400 font-mono text-[11px] tracking-wider">
                {isPeeking ? g.revealed : g.secret}
              </span>
            </div>
            <div className="neo-dossier-perforation pt-2 flex items-center gap-3 select-none">
              <div
                onPointerDown={() => {
                  hapticImpactLight();
                  setIsPeeking(true);
                  if (roleHoldTip.isVisible) roleHoldTip.dismiss();
                }}
                onPointerUp={() => setIsPeeking(false)}
                onPointerLeave={() => setIsPeeking(false)}
                onPointerCancel={() => setIsPeeking(false)}
                title={g.holdToView}
                className="relative w-11 h-11 rounded-md border border-white/15 bg-zinc-950 shrink-0 flex items-center justify-center overflow-hidden cursor-pointer"
              >
                <div className="w-full h-full rounded-md overflow-hidden flex items-center justify-center">
                  {isPeeking && myCharacter ? (
                    <CharacterCard
                      mode={gameState?.mode || "MANIAC_VS_OPERATIVE"}
                      character={myCharacter}
                      isSelected={false}
                      isUniformedOfficer={Boolean(gameState.uniformedOfficers?.includes(myCharacter.id))}
                      isTargetVictim={isCharacterTargetVictim(myCharacter.id, gameState?.mode || "MANIAC_VS_OPERATIVE", gameState.victimList)}
                      isRadarCenter={Boolean(gameState.interrogationRadar?.targetId === myCharacter.id)}
                      myRoleColor={isKiller ? "red" : "blue"}
                      isPVP={true}
                      onClick={() => {}}
                    />
                  ) : (
                    <span className="text-zinc-400">
                      <ControllerIcons.Eye />
                    </span>
                  )}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded border shadow-sm ${
                      isKiller
                        ? "bg-rose-950/90 border-rose-500/60 text-rose-100"
                        : "bg-blue-950/90 border-blue-500/60 text-blue-100"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${isKiller ? "bg-rose-400" : "bg-blue-400"}`} />
                    {roleName}
                  </span>
                  {myCharacter && (
                    <span className="text-xs font-mono text-zinc-400">
                      #{myCharacter.id.replace("c", "").padStart(2, "0")}
                    </span>
                  )}
                </div>
                <div className="text-xs sm:text-sm font-bold text-zinc-100 leading-tight break-words mt-1 font-sans">
                  {isPeeking && myCharacter ? myCharacter.name : g.hold}
                </div>
              </div>
              <button
                type="button"
                aria-pressed={isPeeking}
                aria-label={isPeeking ? g.hideRole : g.showRole}
                title={isPeeking ? g.hideRole : g.showRole}
                onClick={() => {
                  hapticSelection();
                  if (!isPeeking && roleHoldTip.isVisible) roleHoldTip.dismiss();
                  setIsPeeking(!isPeeking);
                }}
                className={`w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 rounded-neo-control border flex items-center justify-center transition-colors cursor-pointer active:scale-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${
                  isPeeking
                    ? isKiller
                      ? "bg-rose-950/85 border-rose-500/70 text-rose-200"
                      : "bg-blue-950/85 border-blue-500/70 text-blue-200"
                    : "bg-background-main/80 border-white/15 text-zinc-300 hover:border-white/30"
                }`}
              >
                <ControllerIcons.Eye />
              </button>
            </div>
          </div>
        </div>
        </div>

        {/* Сводка соседей персонажа */}
        {neighbors.length > 0 && (
          <div className="neo-dossier-folder neo-dossier-folder--law min-h-0 flex-initial w-full text-left">
            <div className="neo-dossier-folder-spine" aria-hidden="true" />
            <div className="relative z-10 flex-1 min-w-0 min-h-0 flex flex-col p-2.5 h-compact:p-2 sm:p-3 overflow-hidden">
              <div className="shrink-0 text-[11px] font-display font-bold uppercase tracking-widest text-zinc-300 mb-1.5 flex items-center justify-between">
                <span>{g.yourNeighbors}</span>
                <span className="text-zinc-300 font-mono tabular-nums">({neighbors.length})</span>
              </div>
              <div className="neo-dossier-perforation pt-2 grid grid-cols-2 overflow-y-auto overscroll-contain custom-scrollbar gap-1.5">
                {neighbors.map((c) => {
                  const mode = gameState?.mode || "MANIAC_VS_OPERATIVE";
                  const isTargetVictim = isCharacterTargetVictim(c.id, mode, gameState.victimList);
                  const isUniformedOfficer = Boolean(gameState.uniformedOfficers?.includes(c.id));
                  const isRadarCenter = Boolean(gameState.interrogationRadar?.targetId === c.id);
                  const visual = resolveCardVisualState(c, mode, { isTargetVictim });
                  const officialBadge = getOfficialStatusBadge(visual, {
                    exposed: g.exposed,
                    arrested: g.arrested,
                    killed: g.killed,
                    alibi: g.alibi,
                  });
                  const stamp = marks?.[c.id] || "NEUTRAL";
                  const nextStamp = stamp === "CLEARED" ? "NEUTRAL" : "CLEARED";
                  return (
                    <button
                      type="button"
                      key={c.id}
                      aria-pressed={stamp === "CLEARED"}
                      onClick={() => {
                        hapticSelection();
                        setMark(c.id, nextStamp);
                      }}
                      title={stamp === "CLEARED" ? g.removePersonalAlibi : g.markPersonalAlibi}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] w-full px-2.5 py-1.5 rounded-neo-control border text-xs font-mono transition-colors cursor-pointer active:scale-[0.97] touch-manipulation text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/80 ${getCompactStatusRowClass(visual, stamp)}`}
                    >
                      <span className="text-blue-400 font-bold shrink-0">#{c.id.replace("c", "").padStart(2, "0")}</span>
                      <span className={`font-sans font-semibold whitespace-normal break-words leading-tight flex-1 min-w-0 ${getCardNameTextClass(visual)}`}>{c.name}</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {visual.hasCoin && !visual.isDead && (
                          <CoinIndicator iconClassName="w-3.5 h-3.5" />
                        )}
                        {visual.isTargetVictim && (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            className="w-3 h-3 text-rose-500 shrink-0"
                            aria-hidden="true"
                          >
                            <circle cx="12" cy="12" r="10" />
                            <line x1="22" y1="12" x2="18" y2="12" />
                            <line x1="6" y1="12" x2="2" y2="12" />
                            <line x1="12" y1="6" x2="12" y2="2" />
                            <line x1="12" y1="22" x2="12" y2="18" />
                          </svg>
                        )}
                        {isUniformedOfficer && visual.active && (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="w-3 h-3 text-blue-400 shrink-0"
                            aria-hidden="true"
                          >
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                            <path d="M8 11l4 3 4-3" />
                          </svg>
                        )}
                        {isRadarCenter && visual.active && (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            className="w-3 h-3 text-blue-400 shrink-0"
                            aria-hidden="true"
                          >
                            <path d="M12 20v-8" />
                            <path d="M8 12a4 4 0 0 1 8 0" />
                            <path d="M4 12a8 8 0 0 1 16 0" />
                          </svg>
                        )}
                        {officialBadge ? (
                          <span
                            data-stamp-variant={officialBadge.variant}
                            className={`px-1 py-[1px] rounded border text-[11px] font-bold uppercase shrink-0 ${officialBadge.className}`}
                          >
                            {officialBadge.label}
                          </span>
                        ) : stamp === "CLEARED" ? (
                          <span className="px-1 py-[1px] rounded bg-blue-600 text-white text-[11px] font-bold uppercase shrink-0">{g.alibi}</span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </motion.div>

      <DetectiveNotebookModal
        isOpen={isNotebookOpen}
        onClose={() => setIsNotebookOpen(false)}
        characters={currentMatchCharacters}
        mode={gameState.mode}
        victimList={gameState.victimList}
        uniformedOfficers={gameState.uniformedOfficers}
        marks={marks}
        notes={notes}
        onCycleMark={cycleMark}
        onSetMark={setMark}
        onSetNotesText={setNotesText}
        onUpdateNote={setNotesText}
        onClearNotebook={clearNotebook}
        onClear={clearNotebook}
      />

      {renderConnectionLossOverlay()}
      {renderOpponentReconnectingBanner()}
    </div>
  );
};
