import { useTranslation } from "../../i18n/context";
import { ExcludedCharacters } from "../character/CharacterStamps";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DUEL_MATCH_LIMIT_SECONDS, TURN_TIME_LIMIT_SECONDS } from "../../constants/gameRules";
import { getRoleName } from "../../constants/gameMeta";
import { gameTimerService, useGameTimerDisplay } from "../../hooks/useGameTimer";
import { useSuspenseClimax } from "../../hooks/useSuspenseClimax";
import { isReducedMotionPreferred, TV_SUSPENSE_CLIMAX_MS } from "../../utils/tvDramaturgy";
import { hapticSelection, hapticConfirm, hapticError } from "../../utils/haptics";
import { SuspenseOverlay } from "../ui/SuspenseOverlay";
import type { TurnClock } from "../../utils/useMultiplayer";
import type { GameAction } from "../../types/multiplayer";
import type { DuelCharacter } from "../../types/duel";
import type { GameState } from "../../types/game";
import { GameBoard } from "../GameBoard";
import { BlindfoldCurtain } from "../ui/BlindfoldCurtain";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Icons as UiIcons } from "../ui/Icons";
import { NetworkStatusBanner } from "../ui/NetworkStatusBanner";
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
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  ),
  Question: () => (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  ),
  Folder: () => (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  ),
  Clock: () => (
    <svg aria-hidden="true" className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
  const { suspenseClimax } = useSuspenseClimax({
    gameState,
    isPaused: isPauseOpen,
  });
  const [showWinnerModal, setShowWinnerModal] = useState(() => Boolean(gameState.winner));
  const prevWinnerRef = useRef(gameState.winner);
  useEffect(() => {
    const hadWinner = Boolean(prevWinnerRef.current);
    prevWinnerRef.current = gameState.winner;
    if (!gameState.winner) {
      setShowWinnerModal(false);
      return;
    }
    if (hadWinner || isReducedMotionPreferred() || gameState.winReason !== "ACCUSATION") {
      setShowWinnerModal(true);
      return;
    }
    setShowWinnerModal(false);
    const timer = setTimeout(() => {
      setShowWinnerModal(true);
    }, TV_SUSPENSE_CLIMAX_MS);
    return () => clearTimeout(timer);
  }, [gameState.winner, gameState.winReason]);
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
      onDismiss={() => {
        hapticConfirm();
        onDispatchAction({ type: "CONFIRM_TURN_READY" });
      }} />;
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
      <header className="duel-header w-full max-w-xl lg:max-w-3xl mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-1.5 gap-y-1 sm:gap-2 shrink-0 pb-1.5 sm:pb-2 border-b border-white/10">
        <Button
          variant="secondary"
          onClick={() => setIsPauseOpen(true)}
          className="!h-11 min-h-[44px] min-w-[44px] !px-2.5 sm:!px-3 gap-1.5 text-xs lg:text-sm font-semibold uppercase tracking-wider shrink-0"
        >
          <Icons.Back />
          <span>{g.menuButton}</span>
        </Button>

        {/* Turn & Penalty Indicators */}
        <div className="order-3 w-full sm:order-none sm:w-auto min-w-0 flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-0 text-center pt-0.5 sm:pt-0">
          <div
            className={`neo-clearance-tag shrink-0 ${
              state.currentTurn === "DETECTIVE"
                ? "neo-clearance-tag--law"
                : "neo-clearance-tag--threat"
            }`}
          >
            <span className="neo-clearance-spine" />
            <span
              className={`text-[11px] lg:text-base font-black uppercase tracking-wide sm:tracking-widest px-1.5 sm:px-2.5 py-0.5 whitespace-nowrap ${
                state.currentTurn === "DETECTIVE" ? "text-blue-200" : "text-rose-200"
              }`}
            >
              {state.currentTurn === "DETECTIVE" ? g.investigatorSTurn : g.suspectSTurn}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 text-[11px] lg:text-sm font-mono text-zinc-400 sm:mt-1 shrink-0">
            <span className="text-blue-300 whitespace-nowrap">
              <span className="sm:hidden">{lang === "en" ? "Inv." : "След."}</span>
              <span className="hidden sm:inline">{g.inv}</span>{" "}
              {state.penalties.DETECTIVE}
            </span>
            <span className="text-rose-300 whitespace-nowrap">
              <span className="sm:hidden">{lang === "en" ? "Sus." : "Под."}</span>
              <span className="hidden sm:inline">{g.sus}</span>{" "}
              {state.penalties.KILLER}
            </span>
          </div>
        </div>

        <DuelTimers isOnline={isOnline} turnClock={turnClock} remainingMs={turnTimerRemainingMs} start={start} />
      </header>

      {/* Статус соединения: разделяем «нет сети у вас» и «соперник отключился» */}
      {isOnline && (
        <NetworkStatusBanner
          isLocalOffline={isLocalOffline}
          isLocalReconnecting={isLocalReconnecting}
          localReconnectExhausted={localReconnectExhausted}
          isOpponentConnected={isOpponentConnected}
          opponentDisconnectedNotice={opponentDisconnectedNotice}
          onReconnect={onReconnect}
          localTestId="duel-local-network-banner"
          opponentTestId="duel-opponent-disconnect-banner"
          className="w-full max-w-xl lg:max-w-3xl mx-auto mt-1 rounded-neo-control border"
        />
      )}

      {/* Transparent Accusation Tracking & Attempt Limit HUD */}
      <section
        className={`duel-hud w-full max-w-xl lg:max-w-3xl mx-auto my-1 border-y border-white/[0.08] border-l-2 ${
          state.currentTurn === "DETECTIVE"
            ? "border-l-blue-600/80"
            : "border-l-rose-600/80"
        } shrink-0`}
      >
        <div className="flex-1 py-1.5 px-2.5 flex flex-col divide-y divide-white/[0.08] min-w-0">
          {/* Top Row: Attempts for both sides */}
          <div className="pb-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] lg:text-sm font-mono uppercase tracking-wider">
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
                          ? "bg-rose-500 border-rose-400 shadow-neo-threat"
                          : "bg-blue-950 border-blue-600/70"
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-zinc-300 text-[11px] lg:text-sm whitespace-normal sm:whitespace-nowrap tabular-nums">
                ({g.leftLabel(maxAcc - (state.accusedTargets?.DETECTIVE?.length || 0))})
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
                          ? "bg-rose-500 border-rose-400 shadow-neo-threat"
                          : "bg-rose-950 border-rose-600/70"
                      }`}
                    />
                  );
                })}
              </div>
              <span className="text-zinc-300 text-[11px] lg:text-sm whitespace-normal sm:whitespace-nowrap tabular-nums">
                ({g.leftLabel(maxAcc - (state.accusedTargets?.KILLER?.length || 0))})
              </span>
            </div>
          </div>

          {/* Bottom Row: Clear Chain of Accusation: [Кто] -> [Кого] -> [Результат] */}
          <div className="pt-1.5 flex items-center justify-between text-[11px] lg:text-sm">
            {lastAccusation ? (
              <div className="w-full flex flex-wrap items-center gap-x-2 gap-y-1 font-mono min-w-0 sm:justify-between">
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

                <div className="break-words leading-tight font-bold text-zinc-100 min-w-0">
                  {lastAccusation.targetName}
                </div>

                <span
                  className={`max-w-full font-black px-1.5 py-0.5 rounded text-[11px] uppercase tracking-wider ${
                    lastAccusation.isHit
                      ? "bg-blue-950/90 text-blue-200 border border-blue-500/75 shadow-neo-law"
                      : "bg-rose-950/90 text-rose-300 border border-rose-700/70"
                  }`}
                >
                  {lastAccusation.isHit ? g.killerExposed : g.alibiWrong}
                </span>
              </div>
            ) : (
              <div className="w-full text-center text-zinc-300 font-mono text-[11px] lg:text-sm uppercase tracking-wider">
                {g.noAccusationsYet(maxAcc)}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5x5 Character Board */}
      <main className="duel-board-main flex-1 min-h-0 flex items-center justify-center my-1 sm:my-1.5 overflow-hidden">
        <div className="duel-board-frame h-full max-h-[min(100%,52dvh,36rem)] max-w-[min(100%,52dvh,36rem)] lg:max-h-[min(100%,64dvh,48rem)] lg:max-w-[min(100%,64dvh,48rem)] aspect-square mx-auto flex items-center justify-center">
          <ExcludedCharacters.Provider value={excluded}>
          <GameBoard
            mode="LINE_UP"
            board={gameState.board}
            selectedCharacterId={accuseTarget?.id || null}
            onSelectCharacter={(id) => {
              if (!canAct) {
                hapticError();
                return;
              }
              const found = state.board.find((c) => c.id === id);
              if (found) {
                hapticSelection();
                setAccuseTarget(found);
              }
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
            hapticSelection();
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
          onClick={() => {
            hapticSelection();
            setIsCandidatesOpen(true);
          }}
          className="flex-1 min-w-0 !h-auto min-h-[48px] py-1.5 !px-2 sm:!px-3 text-white font-bold text-xs lg:min-h-[56px] lg:text-base uppercase tracking-wider gap-1.5"
        >
          <Icons.Folder />
          <span className="whitespace-normal break-words text-center">{g.file}</span>
        </Button>

        <Button
          variant="secondary"
          onClick={() => {
            hapticConfirm();
            onDispatchAction({ type: "DUEL_TIMEOUT_PASS" });
          }}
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
      <Modal
        isOpen={Boolean(state.winner) && showWinnerModal && !suspenseClimax}
        variant={state.winner === "KILLER" ? "danger" : "center"}
        ariaLabel={g.roundResults}
        maxWidth="max-w-sm"
        closeOnBackdrop={false}
        overlayClassName="bg-neo-scrim/90"
        className="p-6 items-center text-center"
      >
        {state.winner && (
          <div className="w-full flex flex-col items-center text-center">
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center text-xl font-black mb-3 border ${
                state.winner === "DETECTIVE"
                  ? "bg-blue-950/60 border-blue-500 text-blue-400 shadow-neo-law"
                  : state.winner === "KILLER"
                  ? "bg-rose-950/60 border-rose-500 text-rose-400 shadow-neo-threat"
                  : "bg-background-panel border-white/20 text-zinc-200"
              }`}
            >
              {state.winner === "DRAW" ? (
                "="
              ) : state.winner === "KILLER" ? (
                <UiIcons.Crosshair aria-hidden="true" className="w-6 h-6" />
              ) : (
                <UiIcons.Trophy aria-hidden="true" className="w-6 h-6" />
              )}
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

            <div className="w-full flex flex-col gap-2 border-t border-white/[0.08] pt-4">
              <Button
                variant={state.winner === "KILLER" ? "danger" : "law"}
                fullWidth
                onClick={() => {
                  hapticConfirm();
                  onRematch();
                }}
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
        )}
      </Modal>

      {/* Modals */}
      <DuelQuestionCatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        onSelectQuestion={(questionId) => {
          if (canAct) {
            hapticConfirm();
            onDispatchAction({ type: "DUEL_ASK_QUESTION", payload: { questionId } });
          } else {
            hapticError();
          }
        }}
      />

      <DuelCandidatesSheet
        selectedId={accuseTarget?.id}
        isOpen={isCandidatesOpen}
        onClose={() => setIsCandidatesOpen(false)}
        board={gameState.board}
        allCharacters={state.board}
        history={state.history}
        playerRole={playerRole}
        onSelectCandidate={!canAct ? undefined : (charId) => {
          const found = state.board.find((c) => c.id === charId);
          if (found) {
            hapticSelection();
            setAccuseTarget(found);
          }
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
            hapticConfirm();
            onDispatchAction({ type: "DUEL_ACCUSE", payload: { targetId: accuseTarget.id } });
            setAccuseTarget(null);
          } else {
            hapticError();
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

      <SuspenseOverlay
        climax={suspenseClimax}
        reducedMotion={isReducedMotionPreferred()}
        testId="duel-suspense-overlay"
      />
    </div>
  );
};
