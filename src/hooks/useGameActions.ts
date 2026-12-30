import { ru } from "../i18n/ru";
import { useTranslation } from "../i18n/context";
import { DEFAULT_MAX_TURNS, MANIAC_ESCAPE_MIN_CARDS, spyGoal } from "../constants/gameRules";
import { isActiveCharacter } from "../constants/gameMeta";
import { useRef, useCallback, useMemo, useEffect, type Dispatch, type SetStateAction } from "react";
import type { GameState, Role, Character, GameModeType } from "../types/game";
import type { GameAction } from "../types/multiplayer";
import { partyService } from "../utils/partyPeer";
import { soundManager } from "../utils/audio";
import { triggerHaptic } from "../utils/haptics";
import { canCleanup, getAdjacentCharacters, isPoliceAccuseTargetInRange } from "../utils/gameLogic";
import { DUEL_CHARACTERS } from "../constants/duelCharacters";
import { filterCandidates } from "../utils/duelLogic";

export interface ActionDescriptor {
  id: string;
  label: string;
  icon?: string;
  isRed?: boolean;
  requiresTarget?: boolean;
}

export function getAvailableActionDescriptors(
  gameState: GameState,
  role: Role, g = ru.gameplay
): ActionDescriptor[] {
  if (!gameState) return [];
  const cleanup: ActionDescriptor[] = [{ id: "CLEANUP", label: g.cleanup, icon: "[CLEAR]" }];
  const isKiller = role === "KILLER";
  const isSecretService = gameState.mode === "SECRET_SERVICE";

  if (gameState.mode === "LINE_UP") {
    return [
      { id: "DUEL_ASK_QUESTION", label: g.question, icon: "[?]" },
      { id: "DUEL_ACCUSE", label: g.accusationLabel, icon: "[TARGET]", isRed: true, requiresTarget: true },
    ];
  }

  if (isSecretService) {
    return [
      { id: "CAPTURE_SPY", label: g.expose, icon: "[TARGET]", isRed: true, requiresTarget: true },
      { id: "INTERROGATE", label: g.witnessInterview, icon: "[RADAR]", requiresTarget: true },
      ...cleanup,
    ];
  }

  const list: ActionDescriptor[] = [];

  if (isKiller) {
    if (gameState.mode === "THIEF_HUNT") {
      list.push(
        { id: "ROB_NEIGHBOR", label: g.steal, icon: "[STEAL]", isRed: true, requiresTarget: true },
      );
      if (gameState.evidenceDeck.length || gameState.canCallPatrol) {
        list.push({ id: "FAST_DISGUISE", label: g.disguiseLabel, icon: "[MASK]" });
      }
    } else {
      list.push(
        { id: "KILL_CHARACTER", label: g.eliminate, icon: "[TARGET]", isRed: true, requiresTarget: true }
      );
      if (gameState.mode === "MANIAC_VS_OPERATIVE") {
        list.push(
          ...cleanup,
          { id: "ESCAPE_MANIAC", label: g.disguiseLabel, icon: "[ESCAPE]" }
        );
      }
    }
  } else {
    if (gameState.mode === "MANIAC_VS_OPERATIVE") {
      list.push(
        { id: "EXONERATE", label: g.alibiCheck, icon: "[SEARCH]", requiresTarget: true },
        { id: "ACCUSE", label: g.arrestLabel, icon: "[TARGET]", isRed: true, requiresTarget: true }
      );
    } else if (gameState.mode === "THIEF_HUNT") {
      list.push(
        { id: "SWEAR_IN_OFFICER", label: g.callPatrol, icon: "[PATROL]", requiresTarget: true },
        { id: "ACCUSE", label: g.arrestLabel, icon: "[TARGET]", isRed: true, requiresTarget: true }
      );
    }
  }

  return list;
}

export interface ActionItem {
  id: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
}

export interface UseGameActionsParams {
  gameState: GameState;
  setGameState: Dispatch<SetStateAction<GameState>>;
  dispatchAction: (action: GameAction) => void;
  isHumanTurn: boolean;
  selectedId: string | null;
  setSelectedId: Dispatch<SetStateAction<string | null>>;
  selectedCharacter: Character | null;
  killerAdjacentIds: string[];
  detectiveAdjacentIds: string[];
  activeAgentAdjacentIds: string[];
  isFirstTurnKiller: boolean;
  isCleanupAvailable: boolean;
  isKillerView: boolean;
  isKillerTurn: boolean;
  setErrorCardId: Dispatch<SetStateAction<string | null>>;
  setIsHandSheetOpen: Dispatch<SetStateAction<boolean>>;
  setIsQuestionCatalogOpen: Dispatch<SetStateAction<boolean>>;
  setIsCandidatesSheetOpen: Dispatch<SetStateAction<boolean>>;
  setIsAccuseModalOpen: Dispatch<SetStateAction<boolean>>;
  handleStartNewGame: (
    modeId: GameModeType,
    opponent: GameState["opponent"],
    playerRole: Role,
    playerCount?: number,
    targetTrophies?: number,
    maxTurns?: number,
    betAmount?: number
  ) => void;
}

const ONLINE_ACTION_DEBOUNCE_MS = 300;

export function useGameActions({
  gameState,
  setGameState,
  dispatchAction: sendAction,
  isHumanTurn,
  selectedId,
  setSelectedId,
  selectedCharacter,
  killerAdjacentIds,
  isFirstTurnKiller,
  isCleanupAvailable,
  isKillerView,
  setErrorCardId,
  setIsHandSheetOpen,
  setIsQuestionCatalogOpen,
  setIsCandidatesSheetOpen,
  setIsAccuseModalOpen,
  handleStartNewGame,
}: UseGameActionsParams) {
  const { t: { gameplay: g } } = useTranslation();
  const lastKillSoundTimeRef = useRef(0);
  const lastOnlineActionAtRef = useRef(-Infinity);
  // MEM-RES-03: единый таймер сброса подсветки ошибочного выбора.
  // Храним id, чтобы очищать его при повторном отказе и при размонтировании.
  const errorCardTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (errorCardTimeoutRef.current) {
        clearTimeout(errorCardTimeoutRef.current);
        errorCardTimeoutRef.current = null;
      }
    };
  }, []);

  const flashErrorCard = useCallback((id: string) => {
    if (errorCardTimeoutRef.current) {
      clearTimeout(errorCardTimeoutRef.current);
      errorCardTimeoutRef.current = null;
    }
    setErrorCardId(id);
    errorCardTimeoutRef.current = setTimeout(() => {
      setErrorCardId(null);
      errorCardTimeoutRef.current = null;
    }, 500);
  }, [setErrorCardId]);

  const tryAcquireOnlineActionLock = useCallback((): boolean => {
    // CONTROLLER is a device type, independent of the match opponent.
    const params = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
    const controller = (params.get("clientType") || params.get("role"))?.toUpperCase() === "CONTROLLER" ||
      partyService.socket?.url?.includes("clientType=CONTROLLER");
    if (gameState.opponent !== "ONLINE" && !controller) return true;
    const now = Date.now();
    if (now - lastOnlineActionAtRef.current < ONLINE_ACTION_DEBOUNCE_MS) {
      return false;
    }
    lastOnlineActionAtRef.current = now;
    return true;
  }, [gameState.opponent]);

  const dispatchAction = useCallback((action: GameAction) => {
    if (!tryAcquireOnlineActionLock()) return false;
    sendAction(action);
    return true;
  }, [sendAction, tryAcquireOnlineActionLock]);

  const handleSelectDuelQuestion = useCallback((questionId: string) => {
    if (!dispatchAction({
      type: "DUEL_ASK_QUESTION",
      payload: { questionId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("radar");
    triggerHaptic("light");
  }, [dispatchAction]);

  const handleConfirmDuelAccusation = useCallback(() => {
    if (!selectedId) return;
    if (!dispatchAction({
      type: "DUEL_ACCUSE",
      payload: { targetId: selectedId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    setIsAccuseModalOpen(false);
    setSelectedId(null);
  }, [dispatchAction, selectedId, setSelectedId, setIsAccuseModalOpen]);

  const handleShift = useCallback((
    type: "ROW" | "COL",
    index: number,
    direction: "FORWARD" | "BACKWARD"
  ) => {
    if (gameState.winner || !isHumanTurn) return;
    if (isFirstTurnKiller) {
      soundManager.play("deny");
      triggerHaptic("error");
      return;
    }
    if (!dispatchAction({
      type: "SHIFT_BOARD",
      payload: { shiftType: type, index, direction },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("slide");
    if (gameState.opponent === "ONLINE") {
      soundManager.suppressNextEcho?.("slide");
    }
    triggerHaptic("light");
    setGameState((prev) =>
      prev.interrogationRadar ? { ...prev, interrogationRadar: null } : prev
    );
    setSelectedId(null);
  }, [dispatchAction, isHumanTurn, setSelectedId, setGameState, isFirstTurnKiller, gameState.winner, gameState.opponent]);

  const canKill = Boolean(selectedId && !gameState.winner && isHumanTurn && gameState.currentTurn === "KILLER" &&
    selectedId !== gameState.killerSecretId && killerAdjacentIds.includes(selectedId) &&
    gameState.board.some(row => row.some(c => c.id === selectedId && isActiveCharacter(c))));

  const handleKill = useCallback(() => {
    if (!selectedId || !canKill)
      return;
    if (!dispatchAction({
      type: "KILL_CHARACTER",
      payload: { targetId: selectedId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    if (gameState.opponent !== "ONLINE" && Date.now() - lastKillSoundTimeRef.current > 300) {
      soundManager.play("kill");
      lastKillSoundTimeRef.current = Date.now();
    }
    if (gameState.opponent !== "ONLINE") triggerHaptic("heavy");
    setGameState((prev) =>
      prev.interrogationRadar ? { ...prev, interrogationRadar: null } : prev
    );
    setSelectedId(null);
  }, [dispatchAction, selectedId, setSelectedId, setGameState, canKill, gameState.opponent]);

  const handleRob = useCallback(() => {
    if (!selectedId || gameState.currentTurn !== "KILLER" || !isHumanTurn)
      return;
    if (!dispatchAction({
      type: "ROB_NEIGHBOR",
      payload: { targetId: selectedId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("steal");
    if (gameState.opponent === "ONLINE") {
      soundManager.suppressNextEcho?.("steal");
    }
    triggerHaptic("medium");
    setSelectedId(null);
  }, [dispatchAction, selectedId, isHumanTurn, setSelectedId, gameState.currentTurn, gameState.opponent]);

  const handleEscapeManiac = useCallback(() => {
    if (gameState.currentTurn !== "KILLER" || !isHumanTurn) return;
    if (!dispatchAction({
      type: "ESCAPE_MANIAC",
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("disguise");
    triggerHaptic("medium");
    setGameState((prev) =>
      prev.interrogationRadar ? { ...prev, interrogationRadar: null } : prev
    );
    setSelectedId(null);
  }, [dispatchAction, isHumanTurn, setSelectedId, setGameState, gameState.currentTurn]);

  const handleFastDisguise = useCallback((id: string) => {
    if (gameState.currentTurn !== "KILLER" || !isHumanTurn) return;
    if (!dispatchAction({
      type: "FAST_DISGUISE",
      payload: { targetId: id },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("disguise");
    triggerHaptic("medium");
    setSelectedId(null);
  }, [dispatchAction, isHumanTurn, setSelectedId, gameState.currentTurn]);

  const handleAccuse = useCallback(() => {
    if (!selectedId || gameState.currentTurn !== "DETECTIVE" || !isHumanTurn)
      return;
    const targetChar = gameState.board.flat().find((c) => c.id === selectedId);
    if (!targetChar || !targetChar.isAlive || targetChar.isExonerated) return;

    const isOnline = gameState.opponent === "ONLINE";
    const isMiss = !isOnline && selectedId !== gameState.killerSecretId;
    if (!dispatchAction({
      type: "ACCUSE",
      payload: { targetId: selectedId, isMiss, errorCardId: isMiss ? selectedId : null },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    if (isOnline) {
      soundManager.play("arrest");
      triggerHaptic("medium");
    } else if (isMiss) {
      soundManager.play("deny");
      triggerHaptic("error");
      flashErrorCard(selectedId);
    } else {
      soundManager.play("arrest");
      triggerHaptic("medium");
    }

    setGameState((prev) =>
      prev.interrogationRadar ? { ...prev, interrogationRadar: null } : prev
    );
    setSelectedId(null);
  }, [dispatchAction, selectedId, isHumanTurn, setSelectedId, setGameState, flashErrorCard, gameState.currentTurn, gameState.board, gameState.opponent, gameState.killerSecretId]);

  const handleDisguise = useCallback(() => {
    if (gameState.currentTurn !== "KILLER" || isFirstTurnKiller || !isHumanTurn)
      return;
    if (!dispatchAction({
      type: "DISGUISE",
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("disguise");
    triggerHaptic("medium");
    setSelectedId(null);
  }, [dispatchAction, isHumanTurn, setSelectedId, isFirstTurnKiller, gameState.currentTurn]);

  const handleExonerateFromHand = useCallback((id: string) => {
    if (gameState.currentTurn !== "DETECTIVE" || !isHumanTurn) return;
    if (!dispatchAction({
      type: "EXONERATE",
      payload: { targetId: id },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("radar");
    triggerHaptic("medium");
    setSelectedId(null);
  }, [dispatchAction, isHumanTurn, setSelectedId, gameState.currentTurn]);

  const handleCleanup = useCallback(() => {
    if (!canCleanup(gameState) || !isCleanupAvailable || isFirstTurnKiller || !isHumanTurn) return;
    if (!dispatchAction({
      type: "CLEANUP",
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("slide");
    triggerHaptic("medium");
    setSelectedId(null);
  }, [dispatchAction, isHumanTurn, setSelectedId, isFirstTurnKiller, isCleanupAvailable, gameState]);

  const handleSwearInOfficer = useCallback(() => {
    if (gameState.currentTurn !== "DETECTIVE" || !isHumanTurn)
      return;
    if (!selectedId || !gameState.uniformedOfficers?.includes(selectedId)) {
      return;
    }
    const targetOfficerId = selectedId;

    if (!dispatchAction({
      type: "SWEAR_IN_OFFICER",
      payload: { targetId: targetOfficerId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("patrol");
    triggerHaptic("medium");
    setSelectedId(null);
  }, [dispatchAction, selectedId, isHumanTurn, setSelectedId, gameState.currentTurn, gameState.uniformedOfficers]);

  const handleCaptureSpy = useCallback(() => {
    if (!selectedId || gameState.mode !== "SECRET_SERVICE" || !isHumanTurn)
      return;

    if (!dispatchAction({
      type: "CAPTURE_SPY",
      payload: { targetId: selectedId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    if (gameState.opponent !== "ONLINE") {
      const hit = gameState.spies?.some((spy, index) =>
        index !== gameState.activeSpyIndex && spy.secretId === selectedId);
      soundManager.play(hit ? "arrest" : "deny");
      triggerHaptic(hit ? "medium" : "error");
      if (!hit) flashErrorCard(selectedId);
    }
    setSelectedId(null);
  }, [dispatchAction, selectedId, isHumanTurn, setSelectedId, flashErrorCard, gameState.mode, gameState.opponent, gameState.spies, gameState.activeSpyIndex]);

  const handleInterrogateSpy = useCallback(() => {
    if (!selectedId || gameState.mode !== "SECRET_SERVICE" || !isHumanTurn)
      return;
    if (!dispatchAction({
      type: "INTERROGATE",
      payload: { targetId: selectedId },
      senderId: "local",
      timestamp: Date.now(),
    })) return;
    soundManager.play("radar");
    triggerHaptic("light");
    setSelectedId(null);
  }, [dispatchAction, selectedId, isHumanTurn, setSelectedId, gameState.mode]);

  const handleReset = () => {
    if (gameState.opponent === "ONLINE" && partyService.roomCode) {
      partyService.sendAction({
        type: "REQUEST_RESTART",
        payload: { requestedBy: partyService.isHost ? "HOST" : "GUEST" },
        senderId: "local",
      });
    } else {
      handleStartNewGame(
        gameState.mode,
        gameState.opponent,
        gameState.playerRole,
        gameState.spies?.length ?? 3,
        gameState.spyTargetTrophies ?? spyGoal(gameState.spies?.length),
        gameState.maxTurns ?? DEFAULT_MAX_TURNS
      );
    }
  };

  const availableActions = useMemo<ActionItem[]>(() => {
    const actions: ActionItem[] = [];
    const isGameOver = gameState.winner !== null;

    const baseLockReason = isGameOver
      ? g.matchOver
      : !isHumanTurn
        ? g.opponentTurn
        : undefined;

    if (gameState.mode === "LINE_UP") {
      actions.push({
        id: "duel_ask",
        label: g.questionCatalog,
        onClick: () => setIsQuestionCatalogOpen(true),
        disabled: !isHumanTurn || isGameOver,
        disabledReason: baseLockReason,
        className:
          "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-blue-950 via-blue-900 to-blue-950 hover:from-blue-900 hover:via-blue-800 hover:to-blue-900 text-white shadow-[0_8px_20px_rgba(37,99,235,0.35)] border border-blue-500/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
      });
      actions.push({
        id: "duel_candidates",
        label: g.candidateCount(filterCandidates(
            DUEL_CHARACTERS,
            gameState.duelHistory || [],
            gameState.currentTurn
          ).length),
        onClick: () => setIsCandidatesSheetOpen(true),
        disabled: isGameOver,
        disabledReason: isGameOver ? g.matchOver : undefined,
        className:
          "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-blue-950 via-blue-900 to-blue-950 hover:from-blue-900 hover:via-blue-800 hover:to-blue-900 text-white shadow-[0_8px_20px_rgba(37,99,235,0.35)] border border-blue-500/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
      });
      actions.push({
        id: "duel_accuse",
        label: g.accusationLabel,
        onClick: () => setIsAccuseModalOpen(true),
        disabled: !isHumanTurn || !selectedId || isGameOver,
        disabledReason: baseLockReason ?? (!selectedId ? g.selectTarget : undefined),
        className:
          "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-red-950 via-red-900 to-red-950 hover:from-red-900 hover:via-red-800 hover:to-red-900 text-white shadow-[0_8px_20px_rgba(220,38,38,0.35)] border border-red-600/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 col-span-2 active:scale-[0.98]",
      });
    } else if (gameState.mode === "SECRET_SERVICE") {
      const activeSpySecretId =
        gameState.spies?.[gameState.activeSpyIndex ?? 0]?.secretId;
      const validNeighbors = activeSpySecretId
        ? getAdjacentCharacters(gameState.board, activeSpySecretId).map(
            (c) => c.id
          )
        : [];
      const isNeighbor = Boolean(
        selectedId && validNeighbors.includes(selectedId)
      );
      const isSelfOrNeighbor = Boolean(
        selectedId &&
          (validNeighbors.includes(selectedId) ||
            selectedId === activeSpySecretId)
      );

      actions.push({
        id: "capture_spy",
        label: g.expose,
        onClick: handleCaptureSpy,
        disabled:
          !isHumanTurn ||
          !selectedId ||
          !isNeighbor ||
          isGameOver ||
          !selectedCharacter?.isAlive,
        disabledReason:
          baseLockReason ??
          (!selectedId
            ? g.selectTarget
            : !selectedCharacter?.isAlive
              ? g.alreadyOut
              : !isNeighbor
                ? g.neighborRequired
                : undefined),
        className:
          "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-red-950 via-red-900 to-red-950 hover:from-red-900 hover:via-red-800 hover:to-red-900 text-white shadow-[0_8px_20px_rgba(220,38,38,0.35)] border border-red-600/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
      });
      actions.push({
        id: "interrogate_spy",
        label: g.witnessInterview,
        onClick: handleInterrogateSpy,
        disabled:
          !isHumanTurn ||
          !selectedId ||
          !isSelfOrNeighbor ||
          isGameOver ||
          !selectedCharacter?.isAlive,
        disabledReason:
          baseLockReason ??
          (!selectedId
            ? g.selectTarget
            : !selectedCharacter?.isAlive
              ? g.alreadyOut
              : !isSelfOrNeighbor
                ? g.neighborRequired
                : undefined),
        className:
          "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-blue-950 via-blue-900 to-blue-950 hover:from-blue-900 hover:via-blue-800 hover:to-blue-900 text-white shadow-[0_8px_20px_rgba(37,99,235,0.35)] border border-blue-500/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
      });
      actions.push({
        id: "cleanup_ss",
        label: g.cleanup,
        onClick: handleCleanup,
        disabled: !isHumanTurn || !isCleanupAvailable,
        disabledReason:
          (!isHumanTurn ? g.opponentTurn : !isCleanupAvailable ? g.noEliminations : undefined),
        className:
          "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-red-950 via-zinc-900 to-red-950 hover:from-red-900 hover:via-zinc-800 hover:to-red-900 text-red-200 hover:text-white border border-red-600/70 shadow-[0_8px_20px_rgba(220,38,38,0.35)] disabled:opacity-40 text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
      });
    } else {
      if (isKillerView) {
        if (gameState.mode === "THIEF_HUNT") {
          const isRobInRange = Boolean(
            selectedId &&
              (killerAdjacentIds.includes(selectedId) ||
                selectedId === gameState.killerSecretId)
          );
          actions.push({
            id: "rob_basic",
            label: g.steal,
            onClick: handleRob,
            disabled:
              !isHumanTurn ||
              !selectedId ||
              !isRobInRange ||
              isGameOver ||
              Boolean(selectedCharacter?.isRobbed),
            disabledReason:
              baseLockReason ??
              (!selectedId
                ? g.selectTarget
                : selectedCharacter?.isRobbed
                  ? g.alreadyRobbed
                  : !isRobInRange
                    ? g.neighborRequired
                    : undefined),
            className:
              "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-zinc-900 via-zinc-800 to-zinc-950 hover:from-zinc-800 hover:via-zinc-700 hover:to-zinc-900 text-zinc-100 shadow-[0_8px_20px_rgba(0,0,0,0.5)] border border-zinc-600/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
          });
          const hasThiefMasks = (gameState.killerHand?.length ?? 0) > 0 && Boolean(gameState.evidenceDeck.length || gameState.canCallPatrol);
          actions.push({
            id: "disguise_thief",
            label: g.disguiseLabel,
            onClick: () => setIsHandSheetOpen(true),
            disabled: !isHumanTurn || isGameOver || !hasThiefMasks,
            disabledReason: baseLockReason ?? (!hasThiefMasks ? g.noMasks : undefined),
            className:
              "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-zinc-900 via-zinc-800 to-zinc-950 hover:from-zinc-800 hover:via-zinc-700 hover:to-zinc-900 text-zinc-100 shadow-[0_8px_20px_rgba(0,0,0,0.5)] border border-zinc-600/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
          });
        } else {
          actions.push({
            id: "kill_basic",
            label: g.eliminate,
            onClick: handleKill,
            disabled: !canKill,
            disabledReason:
              baseLockReason ??
              (!selectedId
                ? g.selectTarget
                : selectedCharacter && !isActiveCharacter(selectedCharacter)
                  ? g.characterEliminated
                  : !killerAdjacentIds.includes(selectedId)
                  ? g.neighborRequired
                  : undefined),
            className:
              "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-red-950 via-red-900 to-red-950 hover:from-red-900 hover:via-red-800 hover:to-red-900 text-white shadow-[0_8px_20px_rgba(220,38,38,0.35)] border border-red-600/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
          });
        }

        if (gameState.mode === "MANIAC_VS_OPERATIVE") {
          const canEscapeManiac = gameState.canEscapeManiac ?? gameState.evidenceDeck.length >= MANIAC_ESCAPE_MIN_CARDS;
          actions.push({
            id: "escape_maniac",
            label: g.disguiseLabel,
              onClick: handleEscapeManiac,
              disabled:
                !isHumanTurn ||
                !canEscapeManiac ||
                isGameOver,
              disabledReason:
                baseLockReason ??
                (!canEscapeManiac ? g.tooFewCards : undefined),
              className:
                "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-zinc-900 via-zinc-800 to-zinc-950 hover:from-zinc-800 hover:via-zinc-700 hover:to-zinc-900 text-zinc-100 shadow-[0_8px_20px_rgba(0,0,0,0.5)] border border-zinc-600/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
          });
        }
      } else {
        const isAccuseInRange = Boolean(
          selectedId &&
            isPoliceAccuseTargetInRange(
              gameState.board,
              gameState.mode,
              gameState.detectiveSecretId,
              gameState.uniformedOfficers,
              selectedId
            )
        );
        actions.push({
          id: "accuse_basic",
          label: g.arrestLabel,
          onClick: handleAccuse,
          disabled:
            !isHumanTurn ||
            !selectedId ||
            !selectedCharacter?.isAlive ||
            Boolean(selectedCharacter?.isExonerated) ||
            isGameOver ||
            !isAccuseInRange,
          disabledReason:
            baseLockReason ??
            (!selectedId
              ? g.selectTarget
              : !selectedCharacter?.isAlive
                ? g.alreadyOut
                : selectedCharacter?.isExonerated
                  ? g.hasAlibi
                  : !isAccuseInRange
                    ? g.neighborRequired
                    : undefined),
          className:
            "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-blue-950 via-blue-900 to-blue-950 hover:from-blue-900 hover:via-blue-800 hover:to-blue-900 text-white shadow-[0_8px_20px_rgba(37,99,235,0.35)] border border-blue-500/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
        });

        if (gameState.mode === "THIEF_HUNT") {
          const canCallPatrol = gameState.canCallPatrol ?? gameState.evidenceDeck.length > 0;
          const isSelectedOfficer = Boolean(
            selectedId && gameState.uniformedOfficers?.includes(selectedId)
          );
          actions.push({
            id: "patrol_call",
            label: g.callPatrol,
            onClick: handleSwearInOfficer,
            disabled:
              !isHumanTurn ||
              isGameOver ||
              !isSelectedOfficer ||
              !canCallPatrol,
            disabledReason:
              baseLockReason ??
              (!selectedId
                ? g.selectOfficer
                : !isSelectedOfficer
                  ? g.officerRequired
                  : !canCallPatrol
                    ? g.deckEmpty
                    : undefined),
            className:
              "py-2 sm:py-2.5 md:py-3.5 bg-gradient-to-r from-blue-950 via-blue-900 to-blue-950 hover:from-blue-900 hover:via-blue-800 hover:to-blue-900 text-white shadow-[0_8px_20px_rgba(37,99,235,0.35)] border border-blue-500/70 disabled:opacity-40 disabled:shadow-none text-[11px] sm:text-xs md:text-sm font-black uppercase tracking-wider rounded-xl transition-[transform,opacity,background-color,border-color,color] cursor-pointer disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-[0.98]",
          });
        }
      }

      if (gameState.mode !== "THIEF_HUNT") {
        actions.push({
          id: "cleanup_basic",
          label: g.cleanup,
          onClick: handleCleanup,
          disabled: !isHumanTurn || !isCleanupAvailable,
          disabledReason:
            !isHumanTurn ? g.opponentTurn : !isCleanupAvailable ? g.noEliminations : undefined,
          className:
            "py-1.5 sm:py-2 md:py-3.5 bg-zinc-900 border border-zinc-700 text-zinc-300 disabled:opacity-50 text-[11px] sm:text-xs font-bold rounded-xl transition disabled:cursor-not-allowed flex items-center justify-center gap-2",
        });
      }
    }

    return actions;
  }, [g,
    gameState.mode,
    gameState.winner,
    canKill,
    gameState.killerHand?.length,
    gameState.evidenceDeck.length,
    gameState.canCallPatrol,
    gameState.canEscapeManiac,
    gameState.detectiveSecretId,
    gameState.killerSecretId,
    gameState.spies,
    gameState.activeSpyIndex,
    gameState.uniformedOfficers,
    gameState.board,
    gameState.duelHistory,
    gameState.currentTurn,
    isKillerView,
    isHumanTurn,
    selectedId,
    killerAdjacentIds,
    isCleanupAvailable,
    isFirstTurnKiller,
    selectedCharacter,
    handleSelectDuelQuestion,
    handleConfirmDuelAccusation,
    handleCaptureSpy,
    handleInterrogateSpy,
    handleCleanup,
    handleRob,
    handleKill,
    handleDisguise,
    handleEscapeManiac,
    handleAccuse,
    handleSwearInOfficer,
    setIsCandidatesSheetOpen,
    setIsAccuseModalOpen,
    setIsHandSheetOpen,
    setIsQuestionCatalogOpen,
  ]);

  const targetActions = useMemo(
    () => availableActions.filter((a) => a.id !== "cleanup_ss" && a.id !== "cleanup_basic"),
    [availableActions]
  );

  const cleanupAction = useMemo(
    () => availableActions.find((a) => a.id === "cleanup_ss" || a.id === "cleanup_basic"),
    [availableActions]
  );

  return {
    handleSelectDuelQuestion,
    handleConfirmDuelAccusation,
    handleShift,
    handleKill,
    handleRob,
    handleEscapeManiac,
    handleFastDisguise,
    handleAccuse,
    handleDisguise,
    handleExonerateFromHand,
    handleCleanup,
    handleSwearInOfficer,
    handleCaptureSpy,
    handleInterrogateSpy,
    handleReset,
    availableActions,
    targetActions,
    cleanupAction,
  };
}
