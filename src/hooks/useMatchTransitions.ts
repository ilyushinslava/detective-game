import { createDailyCase } from "../utils/dailyCase";
import { DEFAULT_BET } from "../constants/gameRules";
import type React from "react";
import { useCallback } from "react";
import type { GameModeType, GameState, OpponentType, Role } from "../types/game";
import type { GameAction } from "../types/multiplayer";
import { soundManager } from "../utils/audio";
import { createInitialState } from "../utils/gameLogic";
import { gameReducer } from "../utils/gameReducer";
import { partyService } from "../utils/partyPeer";
import { safeLocalStorage, safeSessionStorage } from "../utils/storage";
import type { TvPartyState } from "./useTvPartySession";

interface UseMatchTransitionsParams {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  gameStateRef: React.MutableRefObject<GameState>;
  tvPartyState: TvPartyState;
  setTvPartyState: React.Dispatch<React.SetStateAction<TvPartyState>>;
  clientTypeParam: string | undefined;
  isAndroidTv: boolean;
  profileNickname: string;
  matchResultRecordedRef: React.MutableRefObject<boolean>;
  setMatchRatingInfo: React.Dispatch<React.SetStateAction<{ rating: number; ratingDelta: number } | null>>;
  setActiveMode: React.Dispatch<React.SetStateAction<GameModeType>>;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedInspectorChoiceId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsRevealConfirmed: React.Dispatch<React.SetStateAction<boolean>>;
  setIsInspectorPassConfirmed: React.Dispatch<React.SetStateAction<boolean>>;
  setShowKillerRole: React.Dispatch<React.SetStateAction<boolean>>;
  setShowDetectiveRole: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSpyP1Role: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSpyP2Role: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPauseOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setHasStartedEver: React.Dispatch<React.SetStateAction<boolean>>;
  setIsIntroPhase: React.Dispatch<React.SetStateAction<boolean>>;
  setIsLobbyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSecondsElapsed: (seconds: number) => void;
  setTvRoomCode: React.Dispatch<React.SetStateAction<string>>;
  setTvMorseCode: React.Dispatch<React.SetStateAction<string>>;
  setTvPlayers: React.Dispatch<React.SetStateAction<Record<string, { nickname: string; role?: string; isHost?: boolean; isDisconnected?: boolean }>>>;
  setOpponentDisconnectedNotice: React.Dispatch<React.SetStateAction<string | boolean>>;
  exitToMenuMultiplayer: () => void;
}

export function useMatchTransitions({
  gameState,
  setGameState,
  gameStateRef,
  tvPartyState,
  setTvPartyState,
  clientTypeParam,
  isAndroidTv,
  profileNickname,
  matchResultRecordedRef,
  setMatchRatingInfo,
  setActiveMode,
  setSelectedId,
  setSelectedInspectorChoiceId,
  setIsRevealConfirmed,
  setIsInspectorPassConfirmed,
  setShowKillerRole,
  setShowDetectiveRole,
  setShowSpyP1Role,
  setShowSpyP2Role,
  setIsPauseOpen,
  setHasStartedEver,
  setIsIntroPhase,
  setIsLobbyOpen,
  setSecondsElapsed,
  setTvRoomCode,
  setTvMorseCode,
  setTvPlayers,
  setOpponentDisconnectedNotice,
  exitToMenuMultiplayer,
}: UseMatchTransitionsParams) {
  const dispatchAction = useCallback((action: GameAction) => {
    if (action.senderId === "remote") {
      setGameState((prev) => gameReducer(prev, action));
      return;
    }

    if ((tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD") && action.type !== "START_MATCH") {
      return;
    }
    if (gameStateRef.current.opponent === "ONLINE" || tvPartyState === "CONTROLLER" || clientTypeParam === "CONTROLLER") {
      partyService.sendAction(action);
      return;
    }

    // Тап и таймер одного кадра относятся к одной и той же очереди хода.
    const expectedTurn = action.expectedTurn ?? gameState.turnCount ?? 0;
    setGameState((prev) => gameReducer(prev, { ...action, expectedTurn }));
  }, [setGameState, gameStateRef, gameState.turnCount, tvPartyState, clientTypeParam]);

  const handleSelectInspectorRole = useCallback((chosenId: string) => {
    dispatchAction({
      type: "SET_INSPECTOR_ROLE",
      payload: { chosenId },
      senderId: "local",
      timestamp: Date.now(),
    });
  }, [dispatchAction]);

  const handleStartNewGame = (
    modeId: GameModeType,
    opponent: OpponentType,
    playerRole: Role,
    playerCount: number = 3,
    targetTrophies?: number,
    maxTurns: number = 0,
    betAmount: number = DEFAULT_BET,
  ) => {
    const actualPlayerRole =
      opponent === "ONLINE"
        ? partyService.role || playerRole || (partyService.isHost ? "KILLER" : "DETECTIVE")
        : playerRole;

    let newState: GameState;
    if (opponent === "ONLINE" && partyService.lastSyncedState) {
      newState = {
        ...partyService.lastSyncedState,
        opponent: "ONLINE",
        playerRole: actualPlayerRole,
      };
    } else {
      newState = createInitialState(
        modeId,
        opponent,
        actualPlayerRole,
        playerCount,
        targetTrophies,
        maxTurns,
        opponent === "PVP" ? undefined : profileNickname
      );
    }

    if (opponent === "ONLINE") {
      newState.matchPot = partyService.lastSyncedState?.matchPot ?? betAmount * 2;
      newState.matchBet = partyService.lastSyncedState?.matchBet ?? betAmount;
    }

    beginMatch(newState);
  };

  const beginMatch = (newState: GameState) => {
    matchResultRecordedRef.current = false;
    setMatchRatingInfo(null);
    soundManager.stopAmbient?.();
    soundManager.stopJingles?.();
    soundManager.play("confirm");
    setActiveMode(newState.mode);
    setGameState(newState);
    setSelectedId(null);
    setSelectedInspectorChoiceId(null);
    setIsRevealConfirmed(false);
    setIsInspectorPassConfirmed(false);
    setShowKillerRole(false);
    setShowDetectiveRole(false);
    setShowSpyP1Role(false);
    setShowSpyP2Role(false);
    setIsPauseOpen(false);
    setHasStartedEver(true);
    setIsIntroPhase(newState.opponent !== "ONLINE" || partyService.lastSyncedStatus !== "PLAYING");
    setIsLobbyOpen(false);
    setSecondsElapsed(0);
  };

  const handleResumeGame = () => {
    setIsPauseOpen(false);
    setIsLobbyOpen(false);
  };

  const isTvLocked = isAndroidTv || clientTypeParam === "TV_DISPLAY";

  const handleExitToMenu = () => {
    soundManager.stopJingles?.();
    setIsPauseOpen(false);
    partyService.disconnect();
    safeSessionStorage.removeItem("mp_session");
    setOpponentDisconnectedNotice(false);
    if (isTvLocked) {
      setTvPartyState("TV_LOBBY");
      setIsLobbyOpen(false);
      return;
    }
    soundManager.stopAmbient?.();
    setTvPartyState("NONE");
    setIsLobbyOpen(true);
    if (gameState.winner) {
      setHasStartedEver(false);
    }
    exitToMenuMultiplayer();
  };

  const handleExitTvParty = () => {
    soundManager.stopJingles?.();
    soundManager.stopTvAmbient?.();
    if (tvPartyState === "TV_LOBBY") partyService.sendAction({ type: "TV_CLOSE_LOBBY" });
    partyService.disconnect();
    try {
      safeSessionStorage.removeItem("tv_party_room");
      safeLocalStorage.removeItem("tv_session_party_state");
      safeLocalStorage.removeItem("tv_session_room_code");
    } catch {}
    setTvRoomCode("");
    setTvMorseCode("");
    setTvPlayers({});
    if (typeof window !== "undefined") {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("room");
        cleanUrl.searchParams.delete("targetRoom");
        cleanUrl.searchParams.delete("role");
        if (isTvLocked) {
          if (clientTypeParam === "TV_DISPLAY") {
            cleanUrl.searchParams.set("clientType", "TV_DISPLAY");
          }
          window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
        } else {
          cleanUrl.searchParams.delete("clientType");
          window.history.replaceState({}, "", cleanUrl.pathname || "/");
        }
      } catch {}
    }
    if (isTvLocked) {
      setTvPartyState("TV_HOME");
      setIsLobbyOpen(false);
      return;
    }
    setTvPartyState("NONE");
    setIsLobbyOpen(true);
  };

  return {
    dispatchAction,
    handleSelectInspectorRole,
    handleStartNewGame,
    handleStartDailyCase: () => beginMatch(createDailyCase()),
    handleResumeGame,
    handleExitToMenu,
    handleExitTvParty,
  };
}
