import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { TURN_TIME_LIMIT_SECONDS } from "../../constants/gameRules";
import { getRoleName } from "../../constants/gameMeta";
import { gameTimerService, useGameTimerDisplay } from "../../hooks/useGameTimer";
import type { TurnClock } from "../../utils/useMultiplayer";
import type { GameAction } from "../../types/multiplayer";
import type { DuelCharacter } from "../../types/duel";
import type { GameState, Character } from "../../types/game";
import { GameBoard } from "../GameBoard";
import { BlindfoldCurtain } from "../ui/BlindfoldCurtain";
import { OnboardingTooltip } from "../ui/OnboardingTooltip";
import { ONBOARDING_TIP_COPY, useOnboardingTip } from "../../utils/onboardingTips";
import { DUEL_CHARACTERS } from "../../constants/duelCharacters";
import { DuelQuestionCatalogModal } from "./DuelQuestionCatalogModal";
import { DuelCandidatesSheet } from "./DuelCandidatesSheet";
import { DuelAccuseModal } from "./DuelAccuseModal";
import { PauseModal } from "../PauseModal";

interface DuelScreenProps {
  onBackToMenu: () => void;
  gameState: GameState;
  onDispatchAction: (action: GameAction) => void;
  onRematch: () => void;
  turnClock?: TurnClock;
  turnTimerRemainingMs?: number | null;
  isTurnTimerPaused?: boolean;
  readOnly?: boolean;
}

const OFFLINE_MATCH_SECONDS = 8 * 60;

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
    <div className="flex items-center gap-1.5 shrink-0">
      <div className="flex items-center gap-1 bg-background-panel border border-white/15 px-2.5 py-1 rounded-xl text-xs lg:text-base font-mono tabular-nums text-zinc-200">
        <Icons.Clock />
        <span>{formatTime(isOnline ? elapsed : Math.max(0, OFFLINE_MATCH_SECONDS - elapsed))}</span>
      </div>
      <div
        className={`px-2 py-1 rounded-xl text-xs lg:text-base font-mono font-bold tabular-nums border ${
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
  onBackToMenu,
  gameState,
  onDispatchAction,
  onRematch,
  turnClock,
  turnTimerRemainingMs,
  isTurnTimerPaused = false,
  readOnly = false,
}: DuelScreenProps) => {
  const isOnline = gameState.opponent === "ONLINE";
  const playerRole = gameState.opponent === "PVP" ? gameState.currentTurn : gameState.playerRole;
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [isCandidatesOpen, setIsCandidatesOpen] = useState(false);
  const [isPauseOpen, setIsPauseOpen] = useState(false);
  const [accuseTarget, setAccuseTarget] = useState<DuelCharacter | null>(null);
  const isPrivacyCurtainActive =
    gameState.opponent === "PVP" && Boolean(gameState.isPrivacyScreenActive) && !gameState.winner;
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
      const elapsed = gameTimerService.getElapsedSeconds();
      if (elapsed >= OFFLINE_MATCH_SECONDS) return "match";
      return elapsed - start >= TURN_TIME_LIMIT_SECONDS ? "turn" : null;
    },
  );
  const canAct = !readOnly && !gameState.winner && !isTurnTimerPaused &&
    playerRole === gameState.currentTurn && !timeout;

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

  const boardMatrix = useMemo<Character[][]>(() => {
    const flat = state.board || [];
    const accused = state.accusedTargets?.[state.currentTurn] || [];
    const matrix: Character[][] = [];
    for (let r = 0; r < 5; r++) {
      matrix.push(
        flat.slice(r * 5, r * 5 + 5).map((c) => ({
          id: c.id,
          name: c.name,
          isAlive: !accused.includes(c.id),
          isExonerated: accused.includes(c.id),
        }))
      );
    }
    return matrix;
  }, [state.board, state.accusedTargets, state.currentTurn]);

  if (gameState.opponent === "PVP" && gameState.isPrivacyScreenActive && !gameState.winner) {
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
    <div className="h-[100dvh] min-h-[100dvh] max-h-[100dvh] bg-background-main text-zinc-100 flex flex-col justify-between px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-3 sm:pt-[max(0.75rem,env(safe-area-inset-top))] select-none overflow-hidden relative">
      {/* Top Header Bar */}
      <header className="w-full max-w-xl lg:max-w-3xl mx-auto flex items-center justify-between gap-2 shrink-0 pb-2 border-b border-white/10">
        <button
          onClick={() => setIsPauseOpen(true)}
          className="h-11 min-h-[44px] min-w-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl bg-background-panel border border-white/15 text-zinc-200 hover:text-white hover:bg-white/10 active:scale-[0.97] touch-manipulation text-xs lg:text-sm font-semibold uppercase tracking-wider transition cursor-pointer shrink-0"
        >
          <Icons.Back />
          <span>Меню</span>
        </button>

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
              {state.currentTurn === "DETECTIVE" ? "Ход: Следователь" : "Ход: Подозреваемый"}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] lg:text-sm font-mono text-zinc-400 mt-1">
            <span className="text-blue-300">СЛ: {state.penalties.DETECTIVE}</span>
            <span>|</span>
            <span className="text-rose-300">ПОД: {state.penalties.KILLER}</span>
          </div>
        </div>

        <DuelTimers isOnline={isOnline} turnClock={turnClock} remainingMs={turnTimerRemainingMs} start={start} />
      </header>

      {/* Transparent Accusation Tracking & Attempt Limit HUD */}
      <section
        className={`w-full max-w-xl lg:max-w-3xl mx-auto my-1 neo-dossier-folder ${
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
              <span className="text-blue-400 font-bold">Следователь:</span>
              <div className="flex items-center gap-1" title="Попытки обвинения Следователя">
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
              <span className="text-zinc-300 text-[11px] lg:text-sm whitespace-nowrap">
                ({maxAcc - (state.accusedTargets?.DETECTIVE?.length || 0)} ост.)
              </span>
            </div>

            {/* Suspect / Killer Attempts */}
            <div className="flex items-center gap-1.5">
              <span className="text-rose-400 font-bold">Подозреваемый:</span>
              <div className="flex items-center gap-1" title="Попытки обвинения Подозреваемого">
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
              <span className="text-zinc-300 text-[11px] lg:text-sm whitespace-nowrap">
                ({maxAcc - (state.accusedTargets?.KILLER?.length || 0)} ост.)
              </span>
            </div>
          </div>

          {/* Bottom Row: Clear Chain of Accusation: [Кто] -> [Кого] -> [Результат] */}
          <div className="pt-1.5 neo-dossier-perforation flex items-center justify-between text-[11px] lg:text-sm">
            {lastAccusation ? (
              <div className="w-full flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono min-w-0 sm:justify-between">
                <div className="flex flex-wrap items-center gap-1 max-w-full">
                  <span className="text-zinc-400 text-[11px] whitespace-nowrap">ОБВИНЕНИЕ:</span>
                  <span
                    className={`font-black uppercase px-1.5 py-0.5 rounded ${
                      lastAccusation.accuserRole === "DETECTIVE"
                        ? "bg-blue-950/80 text-blue-200 border border-blue-700/60"
                        : "bg-rose-950/80 text-rose-200 border border-rose-700/60"
                    }`}
                  >
                    {getRoleName(gameState.mode, lastAccusation.accuserRole)}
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
                  {lastAccusation.isHit ? "УБИЙЦА / РАЗОБЛАЧЕН" : "АЛИБИ / ОШИБКА"}
                </span>
              </div>
            ) : (
              <div className="w-full text-center text-zinc-300 font-mono text-[11px] lg:text-sm uppercase tracking-wider">
                Обвинений не выдвигалось • Доступно {maxAcc} попытки разоблачения
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5x5 Character Board */}
      <main className="flex-1 min-h-0 flex items-center justify-center my-1 sm:my-2 overflow-hidden">
        <div className="w-full max-w-xl lg:max-w-3xl max-h-[50vh] lg:max-h-[62vh] aspect-square mx-auto flex items-center justify-center">
          <GameBoard
            mode="LINE_UP"
            board={boardMatrix}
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
        </div>
      </main>

      {/* Bottom Action Bar Slot */}
      <footer className="relative w-full max-w-xl lg:max-w-3xl mx-auto flex items-center gap-1.5 sm:gap-2 shrink-0 pt-2.5 neo-dossier-perforation z-20 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {lineUpTip.isVisible && (
          <OnboardingTooltip
            message={ONBOARDING_TIP_COPY.line_up_categories}
            onDismiss={lineUpTip.dismiss}
            placement="top"
            tone="law"
            testId="onboarding-tip-lineup"
          />
        )}
        <button
          onClick={() => {
            if (lineUpTip.isVisible) lineUpTip.dismiss();
            setIsCatalogOpen(true);
          }}
          disabled={!canAct}
          className="flex-[1.45] min-w-0 h-11 px-2.5 sm:px-3 bg-gradient-to-r from-blue-700 via-blue-600 to-blue-800 hover:from-blue-600 hover:to-blue-500 disabled:bg-background-surface disabled:text-zinc-600 disabled:border-white/10 border border-blue-400/40 text-white rounded-xl font-black text-xs lg:h-14 lg:text-base uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg shadow-blue-950/50 transition cursor-pointer disabled:cursor-not-allowed active:scale-[0.97]"
        >
          <Icons.Question />
          <span className="whitespace-nowrap">Задать вопрос</span>
        </button>

        <button
          onClick={() => setIsCandidatesOpen(true)}
          className="flex-1 min-w-0 h-11 px-2.5 sm:px-3 bg-background-panel hover:bg-white/10 border border-white/20 text-white rounded-xl font-bold text-xs lg:h-14 lg:text-base uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.97]"
        >
          <Icons.Folder />
          <span className="whitespace-nowrap">Досье</span>
        </button>

        <button
          onClick={() => onDispatchAction({ type: "DUEL_TIMEOUT_PASS" })}
          disabled={!canAct || isOnline}
          className="flex-1 min-w-0 h-11 px-2 sm:px-3 bg-background-panel hover:bg-white/10 border border-white/15 disabled:bg-background-surface disabled:text-zinc-700 text-zinc-300 hover:text-white rounded-xl font-bold text-xs lg:h-14 lg:text-base uppercase tracking-wider flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed active:scale-[0.97]"
        >
          <span className="whitespace-nowrap">Пропуск</span>
        </button>
      </footer>

      {/* Winner Overlay Banner */}
      {state.winner && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div
            className={`neo-modal-dossier ${
              state.winner === "KILLER" ? "neo-modal-dossier--danger" : ""
            } rounded-3xl p-6 max-w-sm w-full mx-auto flex flex-col items-center text-center animate-in zoom-in-95 duration-200`}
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
                ? "Победа Следователя!"
                : state.winner === "KILLER"
                ? "Победа Подозреваемого!"
                : "Ничья в раунде!"}
            </h2>

            <p className="text-xs text-zinc-400 font-medium mb-5 leading-relaxed">
              {state.winReason === "ACCUSATION"
                ? "Точное разоблачение личности"
                : state.winReason === "ACCUSATIONS_EXHAUSTED"
                ? "Лимит обвинений исчерпан: оппонент допустил 3 ошибки"
                : state.winReason === "TIE_BREAK_PENALTIES"
                ? "Победа по наименьшему числу штрафов"
                : state.winReason === "TIE_BREAK_CANDIDATES"
                ? "Победа по числу оставшихся кандидатов"
                : "Равенство всех показателей тай-брейка"}
            </p>

            <div className="w-full flex flex-col gap-2 neo-dossier-perforation pt-4">
              <button
                onClick={onRematch}
                disabled={readOnly || Boolean(gameState.restartRequestedBy)}
                className="w-full h-11 bg-zinc-100 hover:bg-white text-zinc-950 font-black text-xs uppercase tracking-widest rounded-xl transition cursor-pointer shadow-lg"
              >
                Реванш
              </button>
              <button
                onClick={onBackToMenu}
                className="w-full h-10 bg-background-panel hover:bg-white/10 border border-white/15 text-zinc-300 hover:text-white font-bold text-xs uppercase tracking-wider rounded-xl transition cursor-pointer"
              >
                В меню
              </button>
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
