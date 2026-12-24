import { getCharacterName } from "../i18n/characterNames";
import { useTranslation } from "../i18n/context";
import { isActiveCharacter } from "../constants/gameMeta";
import { useMemo } from "react";
import type { Character, GameState, Role, OpponentType } from "../types/game";
import { SPY_COLORS } from "../types/game";
import { CHARACTERS_DATA, canCleanup, getAdjacentCharacters, getPoliceReachableNeighborIds } from "../utils/gameLogic";
import { partyService } from "../utils/partyPeer";

export interface UseBoardVisualsParams {
  gameState: GameState;
  selectedInspectorChoiceId: string | null;
  showKillerRole: boolean;
  showDetectiveRole: boolean;
  showSpyP1Role: boolean;
  showSpyP2Role: boolean;
  isAIThinking: boolean;
}

export function useBoardVisuals({
  gameState,
  selectedInspectorChoiceId,
  showKillerRole,
  showDetectiveRole,
  showSpyP1Role,
  showSpyP2Role,
  isAIThinking,
}: UseBoardVisualsParams) {
  const { t: { gameplay: g }, lang } = useTranslation();
  const allChars = useMemo(() => gameState.board.flat(), [gameState.board]);

  const rawKiller = useMemo(
    () => CHARACTERS_DATA.find((c) => c.id === gameState.killerSecretId),
    [gameState.killerSecretId]
  );
  const killerChar = useMemo(
    () =>
      allChars.find((c) => c.id === gameState.killerSecretId) ??
      (rawKiller
        ? ({ ...rawKiller, name: getCharacterName(rawKiller, lang), isAlive: true, isExonerated: false } as typeof allChars[0])
        : undefined),
    [allChars, gameState.killerSecretId, rawKiller, lang]
  );

  const rawDetective = useMemo(
    () => CHARACTERS_DATA.find((c) => c.id === gameState.detectiveSecretId),
    [gameState.detectiveSecretId]
  );
  const detectiveChar = useMemo(
    () =>
      allChars.find((c) => c.id === gameState.detectiveSecretId) ??
      (rawDetective
        ? ({ ...rawDetective, name: getCharacterName(rawDetective, lang), isAlive: true, isExonerated: false } as typeof allChars[0])
        : undefined),
    [allChars, gameState.detectiveSecretId, rawDetective, lang]
  );

  const inspectorChoices = useMemo(
    () =>
      (gameState.inspectorChoices ?? [])
        .map((id) => allChars.find((c) => c.id === id))
        .filter(Boolean) as typeof allChars,
    [gameState.inspectorChoices, allChars]
  );

  const isCleanupAvailable = useMemo(
    () => canCleanup(gameState),
    [gameState]
  );

  const isFirstTurnKiller = false;

  const spy1Id = useMemo(
    () =>
      gameState.mode === "SECRET_SERVICE" && gameState.spies
        ? gameState.spies[0]?.secretId
        : null,
    [gameState.mode, gameState.spies]
  );

  const spy2Id = useMemo(
    () =>
      gameState.mode === "SECRET_SERVICE" &&
      gameState.spies &&
      gameState.spies.length > 1
        ? gameState.spies[1]?.secretId
        : null,
    [gameState.mode, gameState.spies]
  );

  const killerAdjacentIds = useMemo(
    () =>
      getAdjacentCharacters(
        gameState.board,
        gameState.mode === "SECRET_SERVICE"
          ? (spy1Id ?? gameState.killerSecretId)
          : (spy2Id ?? gameState.killerSecretId)
      ).filter(isActiveCharacter).map((c) => c.id),
    [gameState.board, gameState.mode, gameState.killerSecretId, spy1Id, spy2Id]
  );

  const detectiveAdjacentIds = useMemo(() => {
    const targetId =
      gameState.mode === "SECRET_SERVICE"
        ? (spy2Id ?? gameState.detectiveSecretId)
        : (spy1Id ?? gameState.detectiveSecretId);

    if (!targetId) {
      if (gameState.mode === "THIEF_HUNT" && gameState.uniformedOfficers?.length) {
        return getPoliceReachableNeighborIds(
          gameState.board,
          gameState.mode,
          "",
          gameState.uniformedOfficers
        );
      }
      return [];
    }

    return getPoliceReachableNeighborIds(
      gameState.board,
      gameState.mode,
      targetId,
      gameState.uniformedOfficers
    );
  }, [
    gameState.board,
    gameState.detectiveSecretId,
    gameState.uniformedOfficers,
    gameState.mode,
    spy1Id,
    spy2Id,
  ]);

  const radarTargetId = gameState.interrogationRadar?.targetId;
  const radarCellIds = useMemo(() => {
    if (!radarTargetId) return [];
    const neighbors = getAdjacentCharacters(gameState.board, radarTargetId).map(
      (c) => c.id
    );
    return [radarTargetId, ...neighbors];
  }, [gameState.board, radarTargetId]);

  const radarColorClass = useMemo(() => {
    if (!gameState.interrogationRadar) return null;
    if (gameState.mode === "SECRET_SERVICE") {
      return `${SPY_COLORS[gameState.interrogationRadar.interrogatorIndex % SPY_COLORS.length].border} ring-2 ${SPY_COLORS[gameState.interrogationRadar.interrogatorIndex % SPY_COLORS.length].ring}`;
    }
    return "border-blue-500 ring-2 ring-blue-500/70";
  }, [gameState.interrogationRadar, gameState.mode]);

  const effectiveRadarTargetId =
    selectedInspectorChoiceId || gameState.interrogationRadar?.targetId || null;
  const effectiveRadarCellIds = selectedInspectorChoiceId
    ? [selectedInspectorChoiceId]
    : radarCellIds;
  const effectiveRadarColorClass = selectedInspectorChoiceId
    ? "ring-4 ring-blue-500 shadow-[0_0_25px_rgba(59,130,246,0.9)] scale-105 z-20 border-blue-500"
    : radarColorClass;

  const isPVP = gameState.opponent === "PVP";
  const isKillerTurn = gameState.currentTurn === "KILLER";
  const isDetectiveTurn = gameState.currentTurn === "DETECTIVE";
  const isKillerView = isPVP ? isKillerTurn : gameState.playerRole === "KILLER";
  const isDetectiveView = isPVP ? isDetectiveTurn : gameState.playerRole === "DETECTIVE";

  const mySpyIndex = gameState.mySpyIndex ?? (partyService.isHost ? 0 : 1);
  const myCharacterId = useMemo(() => {
    if (isPVP) return null;
    if (gameState.mode === "SECRET_SERVICE" && gameState.spies) {
      if (gameState.opponent === "ONLINE") {
        return gameState.spies[mySpyIndex]?.secretId ?? null;
      } else if (gameState.opponent === "AI") {
        return gameState.spies[0].secretId;
      }
    } else {
      return gameState.playerRole === "KILLER"
        ? gameState.killerSecretId
        : gameState.detectiveSecretId;
    }
    return null;
  }, [isPVP, gameState, mySpyIndex]);

  const role1Name = useMemo(() => {
    if (gameState.mode === "SECRET_SERVICE")
      return gameState.spies?.[0]?.name ?? SPY_COLORS[0].name;
    if (gameState.mode === "THIEF_HUNT") return g.thiefCaps;
    if (gameState.mode === "LINE_UP") return g.suspectCaps;
    return g.maniacCaps;
  }, [g, gameState.mode, gameState.spies]);

  const role2Name = useMemo(() => {
    if (gameState.mode === "SECRET_SERVICE")
      return gameState.spies?.[1]?.name ?? SPY_COLORS[1].name;
    if (gameState.mode === "THIEF_HUNT") return g.police;
    if (gameState.mode === "LINE_UP") return g.investigatorCaps;
    return g.operative;
  }, [g, gameState.mode, gameState.spies]);

  const currentRoleName = useMemo(() => {
    if (gameState.mode === "SECRET_SERVICE" && gameState.spies) {
      return gameState.spies[gameState.activeSpyIndex ?? 0].name;
    }
    return isKillerTurn ? role1Name : role2Name;
  }, [gameState.mode, gameState.spies, gameState.activeSpyIndex, isKillerTurn, role1Name, role2Name]);

  const actionPanelRoleName = useMemo(() => {
    if (gameState.mode === "SECRET_SERVICE") {
      if (gameState.opponent === "ONLINE") {
        return gameState.spies?.[mySpyIndex]?.name ?? currentRoleName;
      } else if (gameState.opponent === "AI") {
        return gameState.spies?.[0]?.name ?? currentRoleName;
      } else {
        return currentRoleName;
      }
    }
    return isKillerView ? role1Name : role2Name;
  }, [gameState.mode, gameState.opponent, gameState.spies, mySpyIndex, currentRoleName, isKillerView, role1Name, role2Name]);

  const isHumanTurn = useMemo(() => {
    if (gameState.opponent === "ONLINE") {
      if (gameState.mode === "SECRET_SERVICE") {
        return (gameState.activeSpyIndex ?? 0) === mySpyIndex;
      } else {
        return Boolean(
          gameState.playerRole && gameState.currentTurn === gameState.playerRole
        );
      }
    } else if (gameState.opponent === "PVP") {
      return true;
    } else {
      if (gameState.mode === "SECRET_SERVICE") {
        return gameState.spies
          ? gameState.spies[gameState.activeSpyIndex ?? 0]?.isAI === false
          : true;
      } else {
        return gameState.currentTurn === gameState.playerRole;
      }
    }
  }, [gameState.opponent, gameState.mode, gameState.activeSpyIndex, gameState.playerRole, gameState.currentTurn, gameState.spies, mySpyIndex]);

  const activeAgentAdjacentIds =
    isKillerTurn ? killerAdjacentIds : detectiveAdjacentIds;

  const canPeekKiller = useMemo(() => {
    if (gameState.mode === "SECRET_SERVICE") {
      if (gameState.opponent === "ONLINE") return mySpyIndex === 0;
      if (isPVP) return gameState.activeSpyIndex === 0;
      return true;
    } else {
      if (gameState.opponent === "ONLINE" || gameState.opponent === "AI") {
        return gameState.playerRole === "KILLER";
      }
      return isKillerTurn;
    }
  }, [gameState.mode, gameState.opponent, isPVP, mySpyIndex, gameState.activeSpyIndex, gameState.playerRole, isKillerTurn]);

  const canPeekDetective = useMemo(() => {
    if (gameState.mode === "SECRET_SERVICE") {
      if (gameState.opponent === "ONLINE") return mySpyIndex === 1;
      if (isPVP) return gameState.activeSpyIndex === 1;
      return false;
    }

    if (Boolean(gameState.inspectorChoices && gameState.inspectorChoices.length > 0)) {
      return false;
    }

    if (gameState.opponent === "ONLINE" || gameState.opponent === "AI") {
      return gameState.playerRole === "DETECTIVE";
    }

    return isDetectiveTurn;
  }, [
    gameState.mode,
    gameState.opponent,
    isPVP,
    mySpyIndex,
    gameState.activeSpyIndex,
    gameState.playerRole,
    gameState.inspectorChoices,
    isDetectiveTurn,
  ]);

  const killerNameText = useMemo(() => {
    if (showKillerRole || showSpyP1Role) {
      return gameState.mode === "SECRET_SERVICE"
        ? allChars.find((c) => c.id === gameState.spies?.[0]?.secretId)?.name ?? g.unknownLabel
        : killerChar?.name ?? g.unknownLabel;
    }
    return "••••••••";
  }, [g, showKillerRole, showSpyP1Role, gameState.mode, allChars, gameState.spies, killerChar]);

  const isInspectorPending = false;

  const detectiveNameText = useMemo(() => {
    if (isInspectorPending) return g.noneSelected;
    if (showDetectiveRole || showSpyP2Role) {
      return gameState.mode === "SECRET_SERVICE"
        ? allChars.find((c) => c.id === gameState.spies?.[1]?.secretId)?.name ?? g.unknownLabel
        : detectiveChar?.name ?? g.unknownLabel;
    }
    return "••••••••";
  }, [g, isInspectorPending, showDetectiveRole, showSpyP2Role, gameState.mode, allChars, gameState.spies, detectiveChar]);

  const isThreatTurn = gameState.mode === "SECRET_SERVICE" ? gameState.activeSpyIndex === 0 : isKillerTurn;
  const pillClasses = gameState.mode === "THIEF_HUNT" && !isThreatTurn
    ? "bg-blue-900/40 border border-blue-700/50 text-blue-300"
    : isThreatTurn
      ? "bg-rose-950/80 border border-rose-500/50 text-rose-100 shadow-neo-status"
      : "bg-blue-950/80 border border-blue-500/50 text-blue-100 shadow-neo-status";
  const dotClasses = isThreatTurn ? "bg-rose-500 animate-pulse" : "bg-blue-500 animate-pulse";

  return {
    allChars,
    killerChar,
    detectiveChar,
    inspectorChoices,
    isCleanupAvailable,
    isFirstTurnKiller,
    spy1Id,
    spy2Id,
    killerAdjacentIds,
    detectiveAdjacentIds,
    radarTargetId,
    radarCellIds,
    radarColorClass,
    effectiveRadarTargetId,
    effectiveRadarCellIds,
    effectiveRadarColorClass,
    isPVP,
    isKillerTurn,
    isDetectiveTurn,
    isKillerView,
    isDetectiveView,
    myCharacterId,
    role1Name,
    role2Name,
    currentRoleName,
    actionPanelRoleName,
    isHumanTurn,
    activeAgentAdjacentIds,
    canPeekKiller,
    canPeekDetective,
    killerNameText,
    isInspectorPending,
    detectiveNameText,
    pillClasses,
    dotClasses,
  };
}