import { useState, useEffect, type Dispatch, type SetStateAction } from "react";
import type { GameState } from "../types/game";
import { partyService } from "../utils/partyPeer";
import { soundManager } from "../utils/audio";
import { calculateNextAIMove } from "../utils/aiLogic";

interface UseAiTurnParams {
  gameState: GameState;
  setGameState: Dispatch<SetStateAction<GameState>>;
  isIntroPhase: boolean;
  isLobbyOpen: boolean;
  isPaused?: boolean;
  setSelectedId: (id: string | null) => void;
  setToastMessage: (msg: string | null) => void;
}

export function useAiTurn({
  gameState,
  setGameState,
  isIntroPhase,
  isLobbyOpen,
  isPaused = false,
  setSelectedId,
  setToastMessage,
}: UseAiTurnParams) {
  const [isAIThinking, setIsAIThinking] = useState(false);

  const inRoom = Boolean(partyService.roomCode);
  useEffect(() => {
    const hasPendingPlayerDisguise = Boolean(
      gameState.disguisedNotification &&
        (gameState.disguisedNotification.targetRole ?? "KILLER") === gameState.playerRole
    );
    const hasPendingPlayerSpyReveal = Boolean(
      gameState.justCaughtSpyId &&
        gameState.spies?.find((s) => s.id === gameState.justCaughtSpyId)?.isAI === false
    );

    if (
      isIntroPhase ||
      isLobbyOpen ||
      isPaused ||
      gameState.isPrivacyScreenActive ||
      hasPendingPlayerDisguise ||
      hasPendingPlayerSpyReveal ||
      gameState.winner ||
      gameState.opponent === "ONLINE" ||
      gameState.opponent === "PVP" ||
      inRoom
    ) {
      return;
    }

    const isAITurn =
      gameState.mode === "SECRET_SERVICE"
        ? gameState.spies
          ? gameState.spies[gameState.activeSpyIndex ?? 0]?.isAI === true
          : false
        : gameState.currentTurn !== gameState.playerRole;

    if (isAITurn) {
      setIsAIThinking(true);
      const AI_TURN_DELAY_MS = 2200;
      const timer = setTimeout(() => {
        setGameState((prev) => {
          if (prev.winner) return prev;
          const nextState = calculateNextAIMove(prev);

          const shifted = nextState.lastShift !== null && nextState.lastShift !== prev.lastShift;

          if (nextState.killCount > prev.killCount) {
            soundManager.play('kill');
          } else if ((nextState.trophiesKiller ?? 0) > (prev.trophiesKiller ?? 0)) {
            soundManager.play('steal');
          } else if (nextState.interrogationRadar !== prev.interrogationRadar || nextState.lastSpyInterrogation !== prev.lastSpyInterrogation) {
            soundManager.play('radar');
          } else if (nextState.blockedShift && nextState.blockedShift !== prev.blockedShift) {
            soundManager.play('patrol');
          } else if (nextState.killerSecretId !== prev.killerSecretId) {
            soundManager.play('disguise');
          } else if (shifted) {
            soundManager.play('slide');
          }

          if (nextState.log.length > prev.log.length) {
            const lastLog = nextState.log[nextState.log.length - 1];
            if (lastLog.includes("ошибочно") || lastLog.includes("Ложный") || lastLog.includes("мимо")) {
              setToastMessage(lastLog);
            }
          }

          if (shifted) return { ...nextState, showLastShiftTrail: true };
          return nextState;
        });
        setIsAIThinking(false);
        setSelectedId(null);
      }, AI_TURN_DELAY_MS);

      return () => {
        clearTimeout(timer);
        setIsAIThinking(false);
      };
    }
  }, [
    inRoom,
    isIntroPhase,
    isLobbyOpen,
    isPaused,
    gameState.isPrivacyScreenActive,
    gameState.disguisedNotification,
    gameState.justCaughtSpyId,
    gameState.currentTurn,
    gameState.winner,
    gameState.opponent,
    gameState.playerRole,
    gameState.mode,
    gameState.activeSpyIndex,
    gameState.spies,
    setGameState,
    setSelectedId,
    setToastMessage,
  ]);

  return { isAIThinking };
}
