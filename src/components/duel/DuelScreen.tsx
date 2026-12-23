import { useTranslation } from "../../i18n/context";
import { ExcludedCharacters } from "../character/CharacterStamps";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { DUEL_MATCH_LIMIT_SECONDS, TURN_TIME_LIMIT_SECONDS } from "../../constants/gameRules";
import { getRoleName } from "../../constants/gameMeta";
import { gameTimerService, useGameTimerDisplay } from "../../hooks/useGameTimer";
import type { TurnClock } from "../../utils/useMultiplayer";
import type { GameAction } from "../../types/multiplayer";
import type { DuelCharacter } from "../../types/duel";
import type { GameState } from "../../types/game";
import { GameBoard } from "../GameBoard";
import { BlindfoldCurtain } from "../ui/BlindfoldCurtain";
import { Button } from "../ui/Button";
import { OnboardingTooltip } from "../ui/OnboardingTooltip";
import { getOnboardingTipCopy, useOnboardingTip } from "../../utils/onboardingTips";
import { DUEL_CHARACTERS } from "../../constants/duelCharacters";
import { DuelQuestionCatalogModal } from "./DuelQuestionCatalogModal";
import { DuelCandidatesSheet } from "./DuelCandidatesSheet";
import { DuelAccuseModal } from "./DuelAccuseModal";
import { PauseModal } from "../PauseModal";

interface DuelScreenProps {
  onPauseChange?: (paused: boolean) => void;
  onBackToMenu: () => void;
  gameState: GameState;
  onDispatchAction: (action: GameAction) => void;
  onRematch: () => void;
  turnClock?: TurnClock;
  turnTimerRemainingMs?: number | null;
  isTurnTimerPaused?: boolean;
  readOnly?: boolean;
  isOpponentConnected?: boolean;
  opponentDisconnectedNotice?: boolean | string | null;
  isLocalOffline?: boolean;
  isLocalReconnecting?: boolean;
  localReconnectExhausted?: boolean;
  onReconnect?: () => void;
}

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
};

const Icons = {
  Back: () => (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  ),
  Question: () => (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  Folder: () => (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  ),
  Clock: () => (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </svg>
  ),
};

const noSubscription = () => () => {};
const subscribeGameTime = (listener: () => void) => gameTimerService.subscribe(listener);

function DuelTimers({ isOnline, turnClock, remainingMs, start }: {
  isOnline: boolean;
  turnClock?: TurnClock;
  remainingMs?: number | null;
  start: number;
}) {
  const elapsed = useGameTimerDisplay();
  const ms = useSyncExternalStore(turnClock?.subscribe ?? noSubscription, () =>
    turnClock ? turnClock.getSnapshot() : remainingMs
  );
  const turnSeconds = isOnline
    ? Math.ceil((ms ?? TURN_TIME_LIMIT_SECONDS * 1000) / 1000)
    : Math.max(0, TURN_TIME_LIMIT_SECONDS - (elapsed - start));
  const isTurnUrgent = turnSeconds <= 5;
  return (
    <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
      <div className="flex items-center gap-1 bg-background-panel border border-white/15 px-2 sm:px-2.5 py-1 rounded-neo-control text-xs lg:text-base font-mono tabular-nums text-zinc-200">
        <Icons.Clock />
        <span>{formatTime(isOnline ? elapsed : Math.max(0, DUEL_MATCH_LIMIT_SECONDS - elapsed))}</span>
      </div>
      <div
        className={`px-2 py-1 rounded-neo-control text-xs lg:text-base font-mono font-bold tabular-nums border ${
          isTurnUrgent
            ? "bg-rose-950/70 border-rose-500 text-rose-300"
            : "bg-background-panel border-white/15 text-zinc-200"
        }`}
      >
        {turnSeconds}s
      </div>
    </div>
  );
}

export const DuelScreen = ({
  onPauseChange,
  onBackToMenu,
  gameState,
  onDispatchAction,
  onRematch,
  turnClock,
  turnTimerRemainingMs,
  isTurnTimerPaused = false,
  readOnly = false,
  isOpponentConnected,
  opponentDisconnectedNotice,
  isLocalOffline,
  isLocalReconnecting,
  localReconnectExhausted,
  onReconnect,
}: DuelScreenProps) => {
  const { t: { gameplay: g }, lang } = useTranslation();
  const isOnline = gameState.opponent === "ONLINE";
  const playerRole = gameState.opponent === "PVP" ? gameState.currentTurn : gameState.playerRole;
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [isCandidatesOpen, setIsCandidatesOpen] = useState(false);
  const [isPauseOpen, setIsPauseOpen] = useState(false);
  useEffect(() => {
    if (!isPauseOpen || isOnline) return;
    onPauseChange?.(true);
    return () => onPauseChange?.(false);
  }, [isPauseOpen, isOnline, onPauseChange]);
  const [accuseTarget, setAccuseTarget] = useState<DuelCharacter | null>(null);
  const isPrivacyCurtainActive =
    gameState.opponent === "PVP" && Boolean(gameState.isPrivacyScreenActive) && !gameState.winner;

  useEffect(() => {
    if (isCatalogOpen || isCandidatesOpen || accuseTarget || isPauseOpen || gameState.winner || isPrivacyCurtainActive) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsPauseOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCatalogOpen, isCandidatesOpen, accuseTarget, isPauseOpen, gameState.winner, isPrivacyCurtainActive]);
  const lineUpTip = useOnboardingTip(
    "line_up_categories",
    !gameState.winner && !isPrivacyCurtainActive
  );

  const [turnStart, setTurnStart] = useState(() => ({ role: gameState.currentTurn, elapsed: gameTimerService.getElapsedSeconds() }));
  useEffect(() => {
    setTurnStart({ role: gameState.currentTurn, elapsed: gameTimerService.getElapsedSeconds() });
    setIsCatalogOpen(false);
    setIsCandidatesOpen(false);
    setAccuseTarget(null);
  }, [gameState.currentTurn, gameState.winner]);

  const start = turnStart.role === gameState.currentTurn ? turnStart.elapsed : gameTimerService.getElapsedSeconds();
  // Поле реагирует только на истечение времени. Секунды обновляет DuelTimers.
  const timeout = useSyncExternalStore(
    isOnline ? turnClock?.subscribe ?? noSubscription : subscribeGameTime,
    () => {
      if (isOnline) return (turnClock ? turnClock.getSnapshot() : turnTimerRemainingMs) === 0 ? "turn" : null;
      if (isPrivacyCurtainActive || isPauseOpen || isTurnTimerPaused) return null;
      const elapsed = gameTimerService.getElapsedSeconds();
      if (elapsed >= DUEL_MATCH_LIMIT_SECONDS) return "match";
      return elapsed - start >= TURN_TIME_LIMIT_SECONDS ? "turn" : null;
    },
  );
  const canAct = !readOnly && !gameState.winner && !isTurnTimerPaused &&
    playerRole === gameState.currentTurn && !timeout;

  const duelActionLockReason = canAct
    ? undefined
    : gameState.winner
      ? g.matchOver
      : readOnly
        ? g.viewOnly
        : isTurnTimerPaused
          ? g.pause
          : timeout
            ? g.timeSUp
            : g.opponentTurn;

  const passDisabledReason = duelActionLockReason ?? (isOnline ? g.timed : undefined);

  useEffect(() => {
    if (isOnline || gameState.winner || !timeout) return;
    if (timeout === "match") onDispatchAction({ type: "RESOLVE_DUEL_TIE_BREAK" });
    else onDispatchAction({ type: "TURN_TIMEOUT" });
  }, [timeout, isOnline, gameState.winner, onDispatchAction]);

  const board = useMemo(() => gameState.board.flat().flatMap(card => {
    const character = DUEL_CHARACTERS.find(c => c.id === card.id);
    return character ? [{ ...character, ...card, attributes: character.attributes }] : [];
  }), [gameState.board]);
  const state = {
    ...gameState,
    board,
    penalties: gameState.duelPenalties ?? { DETECTIVE: 0, KILLER: 0 },
    accusedTargets: gameState.accusedTargets ?? { DETECTIVE: [], KILLER: [] },
    accusationHistory: gameState.duelAccusations ?? [],
    history: gameState.duelHistory ?? [],
  };

  const mySecretId = playerRole === "DETECTIVE" ? state.detectiveSecretId : state.killerSecretId;
  const isAlreadyAccused = accuseTarget
    ? state.accusedTargets[state.currentTurn].includes(accuseTarget.id)
    : false;

  const excluded = useMemo(() => new Set(gameState.duelAccusations?.filter(a => !a.isHit).map(a => a.targetId)
    ?? Object.values(gameState.accusedTargets ?? {}).flat()), [gameState.duelAccusations, gameState.accusedTargets]);

  if (isPrivacyCurtainActive) {
    return <BlindfoldCurtain isOpen gameState={gameState} nextRole={gameState.currentTurn}
      onDismiss={() => onDispatchAction({ type: "CONFIRM_TURN_READY" })} />;
  }


  const maxAcc = state.maxAccusations || 3;
  const currentAccusedCount = state.accusedTargets?.[state.currentTurn]?.length || 0;
  const remainingAttempts = Math.max(0, maxAcc - currentAccusedCount);
  const lastAccusation = (state.accusationHistory && state.accusationHistory.length > 0)
    ? state.accusationHistory[state.accusationHistory.length - 1]
    : null;

  return (
    <div className="duel-screen h-[100dvh] min-h-[100dvh] max-h-[100dvh] bg-background-main text-zinc-100 flex flex-col justify-between px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-3 sm:pt-[max(0.75rem,env(safe-area-inset-top))] sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] select-none overflow-hidden relative">
      {/* Top Header Bar */}
      <header className="duel-header w-full max-w-xl lg:max-w-3xl mx-auto flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 pb-2 border-b border-white/10">
        <Button
          variant="secondary"
          onClick={() => setIsPauseOpen(true)}
          className="!h-11 min-h-[44px] min-w-[44px] !px-2.5 sm:!px-3 gap-1.5 text-xs lg:text-sm font-semibold uppercase tracking-wider shrink-0"
        >
          <Icons.Back />
          <span>{g.menuButton}</span>
        </Button>

        {/* Turn & Penalty Indicators */}
        <div className="min-w-0 flex flex-col items-center justify-center text-center">
          <div
            className={`neo-clearance-tag ${
              state.currentTurn === "DETECTIVE"
                ? "neo-clearance-tag--law"
                : "neo-clearance-tag--threat"
            }`}
          >
            <span className="neo-clearance-spine" />
            <span
              className={`text-[11px] lg:text-base font-black uppercase tracking-wide sm:tracking-widest px-1.5 sm:px-2.5 py-0.5 ${
                state.currentTurn === "DETECTIVE" ? "text-blue-200" : "text-rose-200"
              }`}
            >
              {state.currentTurn === "DETECTIVE" ? g.investigatorSTurn : g.suspectSTurn}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] lg:text-sm font-mono text-zinc-400 mt-1">
            <span className="text-blue-300">{g.inv} {state.penalties.DETECTIVE}</span>
            <span>|</span>
            <span className="text-rose-300">{g.sus} {state.penalties.KILLER}</span>
          </div>
        </div>

        <DuelTimers isOnline={isOnline} turnClock={turnClock} remainingMs={turnTimerRemainingMs} start={start} />
      </header>

      {/* Статус соединения: разделяем «нет сети у вас» и «соперник отключился» */}
      {isOnline && (isLocalOffline || isLocalReconnecting || localReconnectExhausted) ? (
        <div
          role="status"
          data-testid="duel-local-network-banner"
          className="w-full max-w-xl lg:max-w-3xl mx-auto mt-1 rounded-neo-control bg-background-surface border border-dashed border-rose-500/55 text-rose-200 text-[11px] font-mono font-bold uppercase tracking-wider py-1 px-2.5 flex flex-wrap justify-center items-center gap-2 z-20 shrink-0"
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
              className="min-h-[36px] px-3 py-1 rounded-neo-control border border-blue-500/60 bg-blue-600/20 hover:bg-blue-600/35 text-blue-100 text-[11px] font-mono font-bold uppercase tracking-wider transition-colors cursor-pointer touch-manipulation"
            >
              {g.reconnect}
            </button>
          )}
        </div>
      ) : isOnline && (isOpponentConnected === false || Boolean(opponentDisconnectedNotice)) && (
        <div
          role="status"
          data-testid="duel-opponent-disconnect-banner"
          className="w-full max-w-xl lg:max-w-3xl mx-auto mt-1 rounded-neo-control bg-background-surface border border-dashed border-rose-500/45 text-rose-200 text-[11px] font-mono font-bold uppercase tracking-wider py-1 px-2.5 flex justify-center items-center gap-2 z-20 shrink-0"
        >
          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
          <span>
            {typeof opponentDisconnectedNotice === "string"
              ? opponentDisconnectedNotice
              : g.waitingForOpponentToReconnect}
          </span>
        </div>
      )}

      {/* Transparent Accusation Tracking & Attempt Limit HUD */}
      <section
        className={`duel-hud w-full max-w-xl lg:max-w-3xl mx-auto my-1 neo-dossier-folder ${
          state.currentTurn === "DETECTIVE"
            ? "neo-dossier-folder--law"
            : "neo-dossier-folder--threat"
        } shrink-0`}
      >
        <span className="neo-dossier-folder-spine" />
        <div className="flex-1 p-2 flex flex-col gap-1.5 min-w-0">
          {/* Top Row: Attempts for both sides */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] lg:text-sm font-mono uppercase tracking-wider">
            {/* Detective Attempts */}
            <div className="flex items-center gap-1.5">
              <span className="text-blue-400 font-bold">{g.investigator}</span>
              <div className="flex items-center gap-1" title={g.investigatorSAccusations}>
                {Array.from({ length: maxAcc }).map((_, idx) => {
                  const used = idx < (state.accusedTargets?.DETECTIVE?.length || 0);
                  return (
                    <span
                      key={`det_acc_${idx}`}
                      className={`w-2 h-2 rounded-full border ${
                        used
                          ? "bg-rose-500 border-rose-400 shadow-[0_0_6px_rgba(225,29,72,0.6)]"
                          : "bg-blue-950 border-blue-600/70"
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-zinc-300 text-[11px] lg:text-sm whitespace-normal sm:whitespace-nowrap tabular-nums">
                ({maxAcc - (state.accusedTargets?.DETECTIVE?.length || 0)} {g.leftLabel}
              </span>
            </div>

            {/* Suspect / Killer Attempts */}
            <div className="flex items-center gap-1.5">
              <span className="text-rose-400 font-bold">{g.suspectLabel}</span>
              <div className="flex items-center gap-1" title={g.suspectSAccusations}>
                {Array.from({ length: maxAcc }).map((_, idx) => {
                  const used = idx < (state.accusedTargets?.KILLER?.length || 0);
                  return (
                    <span
                      key={`kil_acc_${idx}`}
                      className={`w-2 h-2 rounded-full border ${
                        used
                          ? "bg-rose-500 border-rose-400 shadow-[0_0_6px_rgba(225,29,72,0.6)]"
                          : "bg-rose-950 border-rose-600/70"
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-zinc-300 text-[11px] lg:text-sm whitespace-normal sm:whitespace-nowrap tabular-nums">
                ({maxAcc - (state.accusedTargets?.KILLER?.length || 0)} {g.leftLabel}
              </span>
            </div>
          </div>

          {/* Bottom Row: Clear Chain of Accusation: [Кто] -> [Кого] -> [Результат] */}
          <div className="mt-0.5 pt-2 neo-dossier-perforation flex items-center justify-between text-[11px] lg:text-sm">
            {lastAccusation ? (
              <div className="w-full flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono min-w-0 sm:justify-between">
                <div className="flex flex-wrap items-center gap-1 max-w-full">
                  <span className="text-zinc-400 text-[11px] whitespace-normal sm:whitespace-nowrap">{g.accusationCaps}</span>
                  <span
                    className={`font-black uppercase px-1.5 py-0.5 rounded ${
                      lastAccusation.accuserRole === "DETECTIVE"
                        ? "bg-blue-950/80 text-blue-200 border border-blue-700/60"
                        : "bg-rose-950/80 text-rose-200 border border-rose-700/60"
                    }`}
                  >
                    {getRoleName(gameState.mode, lastAccusation.accuserRole, lang)}
                  </span>
                </div>

                <span className="text-zinc-500 shrink-0">➔</span>

                <div className="break-words leading-tight font-bold text-zinc-100 min-w-0">
                  {lastAccusation.targetName}
                </div>

                <span className="text-zinc-500 shrink-0">➔</span>

                <span
                  className={`max-w-full font-black px-1.5 py-0.5 rounded text-[11px] uppercase tracking-wider ${
                    lastAccusation.isHit
                      ? "bg-blue-950/90 text-blue-200 border border-blue-500/75 shadow-[0_0_8px_rgba(37,99,235,0.4)]"
                      : "bg-rose-950/90 text-rose-300 border border-rose-700/70"
                  }`}
                >
                  {lastAccusation.isHit ? g.killerExposed : g.alibiWrong}
                </span>
              </div>
            ) : (
              <div className="w-full text-center text-zinc-300 font-mono text-[11px] lg:text-sm uppercase tracking-wider">
                {g.noAccusationsYet} {maxAcc} {g.attemptsAvailable}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5x5 Character Board */}
      <main className="duel-board-main flex-1 min-h-0 flex items-center justify-center my-1 sm:my-1.5 overflow-hidden">
        <div className="duel-board-frame h-full max-h-[min(100%,52dvh)] lg:max-h-[min(100%,64dvh)] max-w-[min(100%,36rem)] lg:max-w-[min(100%,48rem)] aspect-square mx-auto flex items-center justify-center">
          <ExcludedCharacters.Provider value={excluded}>
          <GameBoard
            mode="LINE_UP"
            board={gameState.board}
            selectedCharacterId={accuseTarget?.id || null}
            onSelectCharacter={(id) => {
              if (!canAct) return;
              const found = state.board.find((c) => c.id === id);
              if (found) setAccuseTarget(found);
            }}
            myCharacterId={mySecretId}
            myRoleColor={playerRole === "KILLER" ? "red" : "blue"}
            onShift={() => {}}
            killerAdjacentIds={[]}
            detectiveAdjacentIds={[]}
            showKillerHints={false}
            showDetectiveHints={false}
            lastShift={null}
          />
          </ExcludedCharacters.Provider>
        </div>
      </main>

      {lineUpTip.isVisible && (
        <OnboardingTooltip
          message={getOnboardingTipCopy("line_up_categories", lang)}
          onDismiss={lineUpTip.dismiss}
          placement="inline"
          tone="law"
          testId="onboarding-tip-lineup"
          className="duel-tip w-full max-w-xl lg:max-w-3xl mx-auto !mb-1.5 shrink-0"
        />
      )}

      {/* Bottom Action Bar Slot */}
      <footer className="duel-footer relative w-full max-w-xl lg:max-w-3xl mx-auto flex items-stretch gap-1.5 sm:gap-2 shrink-0 pt-2.5 border-t border-white/10 z-20">
        <Button
          variant="law"
          onClick={() => {
            if (lineUpTip.isVisible) lineUpTip.dismiss();
            setIsCatalogOpen(true);
          }}
          disabled={!canAct}
          title={duelActionLockReason}
          className="flex-[1.35] min-w-0 !h-auto min-h-[48px] py-1.5 !px-2 sm:!px-3 font-black text-xs lg:min-h-[56px] lg:text-base uppercase tracking-wider gap-1.5"
        >
          <Icons.Question />
          <span className="flex flex-col items-center justify-center leading-tight min-w-0">
            <span className="whitespace-normal break-words text-center">{g.askAQuestion}</span>
            {duelActionLockReason && (
              <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-zinc-400 leading-tight whitespace-normal break-words text-center">
                {duelActionLockReason}
              </span>
            )}
          </span>
        </Button>

        <Button
          variant="secondary"
          onClick={() => setIsCandidatesOpen(true)}
          className="flex-1 min-w-0 !h-auto min-h-[48px] py-1.5 !px-2 sm:!px-3 text-white font-bold text-xs lg:min-h-[56px] lg:text-base uppercase tracking-wider gap-1.5"
        >
          <Icons.Folder />
          <span className="whitespace-normal break-words text-center">{g.file}</span>
        </Button>

        <Button
          variant="secondary"
          onClick={() => onDispatchAction({ type: "DUEL_TIMEOUT_PASS" })}
          disabled={!canAct || isOnline}
          title={passDisabledReason}
          className="flex-1 min-w-0 !h-auto min-h-[48px] py-1.5 !px-2 sm:!px-3 text-zinc-300 hover:text-white font-bold text-xs lg:min-h-[56px] lg:text-base uppercase tracking-wider"
        >
          <span className="flex flex-col items-center justify-center leading-tight min-w-0">
            <span className="whitespace-normal break-words text-center">{g.skip}</span>
            {passDisabledReason && (
              <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-zinc-400 leading-tight whitespace-normal break-words text-center">
                {passDisabledReason}
              </span>
            )}
          </span>
        </Button>
      </footer>

      {/* Winner Overlay Banner */}
      {state.winner && (
        <div className="fixed inset-0 h-[100dvh] z-50 bg-neo-scrim/90 flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] animate-in fade-in duration-200">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={g.roundResults}
            className={`neo-modal-dossier ${
              state.winner === "KILLER" ? "neo-modal-dossier--danger" : ""
            } rounded-neo-panel p-6 max-w-sm w-full mx-auto flex flex-col items-center text-center animate-in zoom-in-95 duration-200`}
          >
            <div className="neo-modal-spine" />
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center text-xl font-black mb-3 border ${
                state.winner === "DETECTIVE"
                  ? "bg-blue-950/60 border-blue-500 text-blue-400 shadow-[0_0_20px_rgba(37,99,235,0.35)]"
                  : state.winner === "KILLER"
                  ? "bg-rose-950/60 border-rose-500 text-rose-400 shadow-[0_0_20px_rgba(225,29,72,0.35)]"
                  : "bg-background-panel border-white/20 text-zinc-200"
              }`}
            >
              {state.winner === "DRAW" ? "=" : "VS"}
            </div>

            <h2 className="text-lg font-black uppercase tracking-widest text-zinc-100 mb-1">
              {state.winner === "DETECTIVE"
                ? g.investigatorWins
                : state.winner === "KILLER"
                ? g.suspectWins
                : g.roundTied}
            </h2>

            <p className="text-xs text-zinc-400 font-medium mb-5 leading-relaxed">
              {state.winReason === "ACCUSATION"
                ? g.identityCorrectlyExposed
                : state.winReason === "ACCUSATIONS_EXHAUSTED"
                ? g.accusationLimitReachedOpponentMade3Mistakes
                : state.winReason === "TIE_BREAK_PENALTIES"
                ? g.wonOnFewerPenalties
                : state.winReason === "TIE_BREAK_CANDIDATES"
                ? g.wonOnRemainingCandidates
                : g.allTiebreakersEqual}
            </p>

            <div className="w-full flex flex-col gap-2 neo-dossier-perforation pt-4">
              <Button
                variant={state.winner === "KILLER" ? "danger" : "law"}
                fullWidth
                onClick={onRematch}
                disabled={readOnly || Boolean(gameState.restartRequestedBy)}
                title={readOnly ? g.viewOnly : gameState.restartRequestedBy ? g.waitingForOpponentSReply : undefined}
                className="!h-auto min-h-[44px] py-2 font-black text-xs uppercase tracking-widest flex-col"
              >
                <span>{g.rematchLabel}</span>
                {(readOnly || Boolean(gameState.restartRequestedBy)) && (
                  <span className="text-[11px] font-mono font-medium normal-case tracking-normal text-zinc-400 leading-tight">
                    {readOnly ? g.viewOnly : g.requestSent}
                  </span>
                )}
              </Button>
              <Button
                variant="secondary"
                fullWidth
                onClick={onBackToMenu}
                className="!h-11 min-h-[44px] font-bold text-xs uppercase tracking-wider"
              >
                {g.menuLabel}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <DuelQuestionCatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        onSelectQuestion={(questionId) => {
          if (canAct) onDispatchAction({ type: "DUEL_ASK_QUESTION", payload: { questionId } });
        }}
      />

      <DuelCandidatesSheet
        selectedId={accuseTarget?.id}
        isOpen={isCandidatesOpen}
        onClose={() => setIsCandidatesOpen(false)}
        allCharacters={state.board}
        history={state.history}
        playerRole={playerRole}
        onSelectCandidate={(charId) => {
          if (!canAct) return;
          const found = state.board.find((c) => c.id === charId);
          if (found) setAccuseTarget(found);
        }}
      />

      <DuelAccuseModal
        isOpen={Boolean(accuseTarget)}
        targetCharacter={accuseTarget}
        alreadyAccused={isAlreadyAccused}
        remainingAttempts={remainingAttempts}
        maxAccusations={maxAcc}
        onClose={() => setAccuseTarget(null)}
        onConfirmAccusation={() => {
          if (canAct && accuseTarget && !isAlreadyAccused && remainingAttempts > 0) {
            onDispatchAction({ type: "DUEL_ACCUSE", payload: { targetId: accuseTarget.id } });
            setAccuseTarget(null);
          }
        }}
      />

      <PauseModal
        isOpen={isPauseOpen}
        onClose={() => setIsPauseOpen(false)}
        onResume={() => setIsPauseOpen(false)}
        onRemindRole={() => setIsCandidatesOpen(true)}
        onLeaveGame={onBackToMenu}
      />
    </div>
  );
};
