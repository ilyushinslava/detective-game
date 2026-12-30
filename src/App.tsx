import { displayGameState, localizeCharacterNames } from "./i18n/characterNames";
import { useTranslation } from "./i18n/context";
import { TutorialRewardContext } from "./components/tutorial/tutorialProgress";
import { useState, useRef, useEffect, useMemo, useCallback, lazy, Suspense } from "react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { isAndroidTvDevice } from "./utils/isAndroidTvDevice";
import { AppUpdateModal } from "./components/AppUpdateModal";
import { SplashScreen } from './components/SplashScreen';
import { type GameModeType } from "./types/game";
// MainMenu загружается лениво, чтобы TV_DISPLAY и CONTROLLER не тянули код обычного меню.
const MainMenu = lazy(() => import("./components/MainMenu").then((m) => ({ default: m.MainMenu })));
import { useProfile } from "./hooks/useProfile";
import { partyService, readRoomSession } from "./utils/partyPeer";
import { useMultiplayer } from "./utils/useMultiplayer";
import { useGameLog } from "./hooks/useGameLog";
import { useGameTimerController } from "./hooks/useGameTimer";
import { useMatchEndHandler } from "./hooks/useMatchEndHandler";
import { useAiTurn } from "./hooks/useAiTurn";
import { useGameActions } from "./hooks/useGameActions";
import { useBoardVisuals } from "./hooks/useBoardVisuals";
import { readStoredTvPartySession, useTvPartySession } from "./hooks/useTvPartySession";
import { useMatchTransitions } from "./hooks/useMatchTransitions";
import { createInitialState } from "./utils/gameLogic";
import { soundManager } from "./utils/audio";
import { musicManager } from "./utils/musicManager";
import { useMusicScene } from "./hooks/useMusicScene";
import { LiquidBackground } from "./components/ui/LiquidBackground";
import { AppGlobalOverlays } from "./components/app/AppGlobalOverlays";
import { BannerViewerProvider } from "./contexts/BannerViewerContext";
import { useRulesModal } from "./hooks/useRulesModal";
import { useHardwareBackButton } from "./hooks/useHardwareBackButton";
import { closeTopModal } from "./components/ui/Modal";
import {
  bindTelegramBackButton,
  initTelegramWebApp,
  isTelegramWebApp,
  setTelegramClosingConfirmation,
} from "./utils/telegram";
import { characterImages } from "./constants/characterImages";
import { safeLocalStorage, safeSessionStorage } from "./utils/storage";
import { ScreenFallback } from "./components/ui/ScreenFallback";

// Асинхронные динамические чанки второстепенных экранов (TASK-ARCH-001)
const DuelScreen = lazy(() => import("./components/duel/DuelScreen").then((m) => ({ default: m.DuelScreen })));
const GameScreen = lazy(() => import("./components/GameScreen").then((m) => ({ default: m.GameScreen })));
const GameLifecycleModals = lazy(() => import("./components/GameLifecycleModals").then((m) => ({ default: m.GameLifecycleModals })));
const TvHomeView = lazy(() => import("./components/tv/TvHomeView").then((m) => ({ default: m.TvHomeView })));
const TvBoardView = lazy(() => import("./components/tv/TvBoardView").then((m) => ({ default: m.TvBoardView })));
const TvLobbyView = lazy(() => import("./components/tv/TvLobbyView").then((m) => ({ default: m.TvLobbyView })));
const MobileControllerView = lazy(() => import("./components/controller/MobileControllerView").then((m) => ({ default: m.MobileControllerView })));
const ControllerConnectView = lazy(() => import("./components/controller/ControllerConnectView").then((m) => ({ default: m.ControllerConnectView })));
const ControllerLobbyView = lazy(() => import("./components/controller/ControllerLobbyView").then((m) => ({ default: m.ControllerLobbyView })));
const DebugOverlay = lazy(() => import("./components/ui/DebugOverlay").then((m) => ({ default: m.DebugOverlay })));

function hasDebugOverlayQueryFlag(): boolean {
  if (typeof window === "undefined" || !window.location) return false;
  try {
    return new URLSearchParams(window.location.search).get("debug") === "1";
  } catch {
    return false;
  }
}

const SCREEN_TRANSITION_EASE = [0.22, 1, 0.36, 1] as const;
const IS_TEST_ENV = import.meta.env.MODE === "test";
const SCREEN_TRANSITION = {
  duration: IS_TEST_ENV ? 0 : 0.2,
  ease: SCREEN_TRANSITION_EASE,
};
const TV_SCREEN_TRANSITION = {
  duration: IS_TEST_ENV ? 0 : 0.32,
  ease: SCREEN_TRANSITION_EASE,
};
const TV_LITE_TRANSITION = { duration: 0 } as const;

export default function App() {
  const [isTelegramSdkReady, setIsTelegramSdkReady] = useState(() => isTelegramWebApp());

  useEffect(() => {
    window.dispatchEvent(new Event("game-mounted"));
    if (initTelegramWebApp()) {
      setIsTelegramSdkReady(true);
      return;
    }
    const sdkScript = document.getElementById("telegram-web-app-sdk");
    if (!sdkScript) return;
    const handleSdkLoad = () => {
      if (initTelegramWebApp()) {
        setIsTelegramSdkReady(true);
      }
    };
    sdkScript.addEventListener("load", handleSdkLoad, { once: true });
    return () => {
      sdkScript.removeEventListener("load", handleSdkLoad);
    };
  }, []);

  const { t: { gameplay: g }, lang } = useTranslation();
  const isAndroidTv = useMemo(
    () => isAndroidTvDevice(Capacitor.getPlatform(), navigator.userAgent),
    [],
  );
  const isDebugOverlayActive = useMemo(() => hasDebugOverlayQueryFlag(), []);
  const [clientTypeParam, setClientTypeParam] = useState<string | undefined>(() => {
    if (typeof window === "undefined") return undefined;
    const params = new URLSearchParams(window.location.search);
    return (params.get("clientType") || params.get("role"))?.toUpperCase();
  });
  const [targetRoomParam, setTargetRoomParam] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("targetRoom");
  });
  const [roomParam, setRoomParam] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("room");
  });

  const didMountRef = useRef(false);
  if (!didMountRef.current && clientTypeParam === "TV_DISPLAY" && !roomParam && typeof window !== "undefined" && typeof window.location?.replace === "function") {
    const code = Math.floor(10000 + Math.random() * 90000).toString();
    safeSessionStorage.setItem("tv_party_room", code);
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.set("room", code);
    newUrl.searchParams.set("clientType", "TV_DISPLAY");
    window.location.replace(newUrl.toString());
    return null;
  }

  useEffect(() => {
    didMountRef.current = true;
  }, []);

  const initialIsTvDisplayParam = useMemo(() => {
    if (typeof window === "undefined") return false;
    const params = new URLSearchParams(window.location.search);
    return (params.get("clientType") || params.get("role"))?.toUpperCase() === "TV_DISPLAY";
  }, []);
  const isTvLocked = isAndroidTv || initialIsTvDisplayParam;

  const clearUrlParams = useCallback(() => {
    setClientTypeParam(undefined);
    setTargetRoomParam(null);
    setRoomParam(null);
  }, []);

  const inviteRoomCode =
    roomParam &&
    clientTypeParam !== "TV_DISPLAY" &&
    clientTypeParam !== "CONTROLLER" &&
    !targetRoomParam
      ? roomParam.trim() || null
      : null;

  const handleInviteRoomConsumed = useCallback(() => {
    setRoomParam(null);
    if (typeof window !== "undefined") {
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("room");
        const nextSearch = cleanUrl.searchParams.toString();
        const nextUrl = `${cleanUrl.pathname}${nextSearch ? `?${nextSearch}` : ""}${cleanUrl.hash}`;
        window.history.replaceState({}, "", nextUrl);
      } catch {}
    }
  }, []);

  const [showSplash, setShowSplash] = useState(() => {
    const initialController =
      clientTypeParam === "CONTROLLER" ||
      Boolean(targetRoomParam) ||
      readStoredTvPartySession()?.state === "CONTROLLER";
    return !initialController && !inviteRoomCode && (isAndroidTv || clientTypeParam === "TV_DISPLAY" || !readRoomSession());
  });
  const [, setActiveMode] = useState<GameModeType>("MANIAC_VS_OPERATIVE");
  const [isLobbyOpen, setIsLobbyOpen] = useState(() => !isAndroidTv && clientTypeParam !== "TV_DISPLAY");
  const [isMenuBusy, setIsMenuBusy] = useState(false);
  const [hasMenuBackTarget, setHasMenuBackTarget] = useState(false);
  const [hasStartedEver, setHasStartedEver] = useState(false);
  const {
    profile,
    updateProfile,
    claimTutorialReward,
    awardPrize,
    recordMatchResult,
    latestUnlockedAchievement,
    clearLatestUnlockedAchievement,
  } = useProfile();
  const matchResultRecordedRef = useRef(false);
  const [matchRatingInfo, setMatchRatingInfo] = useState<{ rating: number; ratingDelta: number } | null>(null);
  const [activeTab, setActiveTab] = useState<
    "LOBBY" | "TABLES" | "TOP"
  >("LOBBY");

  const [gameState, setGameState] = useState(() =>
    createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE", 3, 3, 16, profile.nickname)
  );
  const displayState = useMemo(() => displayGameState(gameState, lang), [gameState, lang]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedInspectorChoiceId, setSelectedInspectorChoiceId] = useState<string | null>(null);
  const [isRevealConfirmed, setIsRevealConfirmed] = useState(false);
  const [isIntroPhase, setIsIntroPhase] = useState(false);
  const [showKillerRole, setShowKillerRole] = useState(false);
  const [showDetectiveRole, setShowDetectiveRole] = useState(false);
  const [showSpyP1Role, setShowSpyP1Role] = useState(false);
  const [showSpyP2Role, setShowSpyP2Role] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [isNotebookOpen, setIsNotebookOpen] = useState(false);
  const [errorCardId, setErrorCardId] = useState<string | null>(null);
  const onCleanupMultiplayerRef = useRef<() => void>(() => {});

  const {
    tvRoomCode,
    setTvRoomCode,
    tvMorseCode,
    setTvMorseCode,
    tvPartyState,
    setTvPartyState,
    tvLinePreview,
    setTvLinePreview,
    tvLobbyRound,
    tvPlayers,
    setTvPlayers,
    tvReadyClients,
    tvSelectedMode,
    setTvSelectedMode,
    tvRoleDistribution,
    controllerRoomStatus,
    controllerRole,
    isTvPassAndPlay,
    setIsTvPassAndPlay,
    controllerConnectNotice,
    setControllerConnectNotice,
    isTvHostReconnecting,
    isControllerReconnecting,
    tvDisconnectedPlayer,
    isControllerMode,
    isTvDisconnected,
    isTvOffline,
    tvReconnectAttempt,
    tvConnectionFailure,
    tvRetrying,
    tvDiagnostic,
    isTvPartyActive,
    tvTurnDeadline,
    isLiveTvMatch,
    isOledIdle,
    resetOledTimer,
    handleTvReconnect,
    handleLeaveControllerLobby,
    handleEmergencyDisconnectCancel,
  } = useTvPartySession({
    isAndroidTv,
    clientTypeParam,
    roomParam,
    targetRoomParam,
    onClearUrlParams: clearUrlParams,
    profileNickname: profile.nickname,
    gameWinner: gameState.winner,
    setGameState,
    setIsIntroPhase,
    setIsLobbyOpen,
    clearLatestUnlockedAchievement,
    onCleanupMultiplayerRef,
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.code === "Backquote" || e.key === "`") && import.meta.env.DEV) {
        setIsDevPanelOpen((prev) => !prev);
      }
    };
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("contextmenu", handleContextMenu);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("contextmenu", handleContextMenu);
    };
  }, []);

  const [isPauseOpen, setIsPauseOpen] = useState(false);
  const [isDevPanelOpen, setIsDevPanelOpen] = useState(false);
  const { isRulesOpen, activeRulesTab, openRules, closeRules } = useRulesModal();
  const [isHandSheetOpen, setIsHandSheetOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [, setIsChoiceSheetMinimized] = useState(false);
  const [, setIsInspectorPassConfirmed] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<{ url: string; name: string; id: string } | null>(null);

  const [isQuestionCatalogOpen, setIsQuestionCatalogOpen] = useState(false);
  const [isCandidatesSheetOpen, setIsCandidatesSheetOpen] = useState(false);
  const [isAccuseModalOpen, setIsAccuseModalOpen] = useState(false);

  const [isSfxEnabled, setIsSfxEnabled] = useState(soundManager.getSfxEnabled());
  const [isMusicEnabled, setIsMusicEnabled] = useState(musicManager.getEnabled());
  const [isAmbientEnabled, setIsAmbientEnabled] = useState(soundManager.getAmbientEnabled());
  const [isHapticsEnabled, setIsHapticsEnabled] = useState(() => safeLocalStorage.getItem("crime_city_haptics") !== "false");

  useEffect(() => {
    return musicManager.subscribe(() => {
      setIsMusicEnabled(musicManager.getEnabled());
    });
  }, []);

  useMusicScene({
    showSplash,
    isLobbyOpen,
    tvPartyState,
    hasWinner: Boolean(gameState.winner),
    isControllerMode: isControllerMode || clientTypeParam === "CONTROLLER",
  });

  const gameStateRef = useRef(gameState);
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Сброс подглядывания ролей и подсветки 3x3 при смене хода или шторке передачи телефона (Pass & Play)
  useEffect(() => {
    setShowKillerRole(false);
    setShowDetectiveRole(false);
    setShowSpyP1Role(false);
    setShowSpyP2Role(false);
  }, [gameState.currentTurn, gameState.activeSpyIndex, gameState.isPrivacyScreenActive]);

  const {
    dispatchAction,
    handleSelectInspectorRole,
    handleStartNewGame,
    handleStartDailyCase,
    handleResumeGame,
    handleExitToMenu,
    handleExitTvParty,
  } = useMatchTransitions({
    gameState,
    setGameState,
    gameStateRef,
    tvPartyState,
    setTvPartyState,
    clientTypeParam,
    isAndroidTv,
    profileNickname: profile.nickname,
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
    setSecondsElapsed: (seconds) => setSecondsElapsed(seconds),
    setTvRoomCode,
    setTvMorseCode,
    setTvPlayers,
    setOpponentDisconnectedNotice: (notice) => setOpponentDisconnectedNotice(notice),
    exitToMenuMultiplayer: () => exitToMenuMultiplayer(),
  });

  const {
    isOpponentConnected,
    opponentDisconnectedNotice,
    setOpponentDisconnectedNotice,
    isOpponentPermanentlyLeft,
    isLocalOffline,
    isLocalReconnecting,
    localReconnectExhausted,
    rematchTimer,
    acceptRestart,
    rejectRestart,
    requestRematch,
    handleExitToMenu: exitToMenuMultiplayer,
    isTurnTimerPaused,
    turnTimerRemainingMs,
    turnClock,
    isDualDisconnectPaused,
    dualDisconnectGraceMs,
    isMatchAnnulled,
    matchAnnulledMessage,
    syncErrorMessage,
    actionRejectedMessage,
    sessionSupersededMessage,
    reconnectToRoom,
    clearSyncError,
    clearActionRejected,
  } = useMultiplayer({
    gameState,
    setGameState,
    profile,
    setActiveMode,
    setIsLobbyOpen,
    setHasStartedEver,
    setIsIntroPhase,
    setToastMessage,
    dispatchAction,
    matchResultRecordedRef,
    setSelectedId,
    setSelectedInspectorChoiceId,
    setErrorCardId,
    setIsPauseOpen,
    // Звук отказа действия проигрывает только основной экран.
    // Мобильный контроллер реагирует инлайн (deny + haptics), ТВ не подписан на события.
    isPrimaryDisplay: !isControllerMode,
  });

  onCleanupMultiplayerRef.current = () => {
    soundManager.stopJingles?.();
    soundManager.stopTvAmbient?.();
    setOpponentDisconnectedNotice(false);
    exitToMenuMultiplayer();
  };

  const [isDuelPaused, setIsDuelPaused] = useState(false);
  const [isDocumentHidden, setIsDocumentHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleVisibilityChange = () => setIsDocumentHidden(document.hidden);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  const isGamePaused = isTurnTimerPaused || isDualDisconnectPaused ||
    (gameState.opponent !== "ONLINE" && (isPauseOpen || isDuelPaused || isDocumentHidden || Boolean(gameState.isPrivacyScreenActive)));

  // Игровой таймер замирает на время серверных пауз (пауза хода / двойной дисконнект),
  // сохраняя накопленное время.
  const { getElapsedSeconds, setSecondsElapsed } = useGameTimerController({
    hasStartedEver,
    isIntroPhase,
    winner: gameState.winner,
    isPaused: isGamePaused,
  });

  const {
    unreadLogCount,
    setUnreadLogCount,
    logContainerRef,
  } = useGameLog({
    log: gameState.log,
    isLogOpen,
  });

  useMatchEndHandler({
    profileId: profile.id,
    gameState,
    matchResultRecordedRef,
    awardPrize,
    recordMatchResult,
    secondsElapsed: getElapsedSeconds(),
    onRatingCalculated: (info) => {
      setMatchRatingInfo({
        rating: info.newMmr ?? ((profile.mmr ?? 1000) + info.mmrDelta),
        ratingDelta: info.mmrDelta,
      });
    },
  });

  const { isAIThinking } = useAiTurn({
    isPaused: isGamePaused,
    gameState,
    setGameState,
    isIntroPhase,
    isLobbyOpen,
    setSelectedId,
    setToastMessage,
  });

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const {
    allChars,
    killerChar,
    detectiveChar,
    inspectorChoices,
    isCleanupAvailable,
    isFirstTurnKiller,
    killerAdjacentIds,
    detectiveAdjacentIds,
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
  } = useBoardVisuals({
    gameState: displayState,
    selectedInspectorChoiceId,
    showKillerRole,
    showDetectiveRole,
    showSpyP1Role,
    showSpyP2Role,
    isAIThinking,
  });

  const selectedCharacter = useMemo(() => {
    if (!selectedId) return null;
    return gameState.board.flat().find((c) => c.id === selectedId) ?? null;
  }, [gameState.board, selectedId]);

  const {
    handleSelectDuelQuestion,
    handleConfirmDuelAccusation,
    handleShift,
    handleFastDisguise,
    handleExonerateFromHand,
    handleReset,
    targetActions,
    cleanupAction,
  } = useGameActions({
    gameState,
    setGameState,
    dispatchAction,
    isHumanTurn,
    selectedId,
    setSelectedId,
    selectedCharacter,
    killerAdjacentIds,
    detectiveAdjacentIds,
    activeAgentAdjacentIds,
    isFirstTurnKiller,
    isCleanupAvailable,
    isKillerView,
    isKillerTurn,
    setErrorCardId,
    setIsHandSheetOpen,
    setIsQuestionCatalogOpen,
    setIsCandidatesSheetOpen,
    setIsAccuseModalOpen,
    handleStartNewGame: gameState.dailyCaseDate && gameState.opponent === "AI" ? handleStartDailyCase : handleStartNewGame,
  });

  const myRoleColor: "red" | "blue" =
    gameState.opponent === "PVP"
      ? (gameState.mode === "SECRET_SERVICE"
          ? (gameState.activeSpyIndex === 0 ? "red" : "blue")
          : (gameState.currentTurn === "KILLER" ? "red" : "blue"))
      : gameState.mode === "SECRET_SERVICE"
        ? (gameState.opponent === "ONLINE"
            ? (partyService.isHost ? "red" : "blue")
            : "red")
        : gameState.playerRole === "KILLER"
          ? "red"
          : "blue";

  const activeSeat = partyService.activeMatchSeat;
  const onlineResult = gameState.opponent === "ONLINE" && activeSeat
    ? profile.recentMatches?.find(match => match.matchId === activeSeat.matchId && match.seatNo === activeSeat.seatNo)
    : undefined;

  const isTvDisplay = isAndroidTv || clientTypeParam === "TV_DISPLAY" || tvPartyState.startsWith("TV_");

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (isTvDisplay) {
      root.classList.add("tv-lite", "tv-root-active");
      root.setAttribute("data-tv-perf", "lite");
    } else {
      root.classList.remove("tv-lite", "tv-root-active");
      root.removeAttribute("data-tv-perf");
    }
    return () => {
      root.classList.remove("tv-lite", "tv-root-active");
      root.removeAttribute("data-tv-perf");
    };
  }, [isTvDisplay]);

  const menuBackHandlerRef = useRef<(() => boolean) | null>(null);
  const registerMenuBackHandler = useCallback((handler: (() => boolean) | null) => {
    menuBackHandlerRef.current = handler;
  }, []);

  const closeOverlayForBack = () => {
    if (isTvDisconnected) {
      if (!showSplash) handleEmergencyDisconnectCancel();
      return true;
    }
    if (fullscreenImage) {
      setFullscreenImage(null);
      return true;
    }
    if (isRulesOpen) {
      closeRules();
      return true;
    }
    if (isPauseOpen) {
      setIsPauseOpen(false);
      return true;
    }
    if (isDevPanelOpen) {
      setIsDevPanelOpen(false);
      return true;
    }
    if (isAccuseModalOpen) {
      setIsAccuseModalOpen(false);
      return true;
    }
    if (isCandidatesSheetOpen) {
      setIsCandidatesSheetOpen(false);
      return true;
    }
    if (isQuestionCatalogOpen) {
      setIsQuestionCatalogOpen(false);
      return true;
    }
    if (isNotebookOpen) {
      setIsNotebookOpen(false);
      return true;
    }
    if (isLogOpen) {
      setIsLogOpen(false);
      return true;
    }
    if (isHandSheetOpen) {
      setIsHandSheetOpen(false);
      return true;
    }
    return false;
  };

  const handleActiveMatchBack = () => {
    if (tvPartyState === "TV_BOARD") {
      if (gameState.winner !== null) {
        soundManager.stopJingles?.();
        partyService.sendAction({ type: "TV_EXIT_TO_LOBBY" });
        return true;
      }
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          code: "Escape",
          keyCode: 27,
          bubbles: true,
          cancelable: true,
        })
      );
      return true;
    }

    if (tvPartyState === "NONE" && !isLobbyOpen && !isIntroPhase && hasStartedEver) {
      if (gameState.winner !== null) {
        handleExitToMenu();
        return true;
      }
      soundManager.play("tapMenu");
      setIsPauseOpen(true);
      return true;
    }

    if (
      tvPartyState === "CONTROLLER" &&
      Boolean(tvRoomCode) &&
      (controllerRoomStatus === "PLAYING" || controllerRoomStatus === "FINISHED")
    ) {
      if (controllerRoomStatus === "FINISHED") {
        handleLeaveControllerLobby();
        return true;
      }
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          code: "Escape",
          keyCode: 27,
          bubbles: true,
          cancelable: true,
        })
      );
      return true;
    }

    return false;
  };

  const handleSubscreenBack = () => {
    if (tvPartyState === "TV_LOBBY") {
      handleExitTvParty();
      return true;
    }
    if (tvPartyState === "CONTROLLER") {
      if (!tvRoomCode) {
        handleLeaveControllerLobby();
        setTvPartyState("NONE");
        setIsLobbyOpen(true);
        return true;
      }
      handleLeaveControllerLobby();
      return true;
    }
    if (isLobbyOpen && !isTvLocked) {
      if (menuBackHandlerRef.current?.()) {
        return true;
      }
      if (activeTab !== "LOBBY") {
        setActiveTab("LOBBY");
        return true;
      }
    }
    return false;
  };

  useHardwareBackButton({
    closeOverlay: closeOverlayForBack,
    handleActiveMatchBack,
    handleSubscreenBack,
    onExitHint: setToastMessage,
    exitHintMessage: g.pressBackAgainToExit,
  });

  const isActiveMatchForTelegram =
    (tvPartyState === "NONE" && !isLobbyOpen && !isIntroPhase && hasStartedEver && gameState.winner === null) ||
    (tvPartyState === "CONTROLLER" && Boolean(tvRoomCode) && controllerRoomStatus === "PLAYING") ||
    (tvPartyState === "TV_BOARD" && gameState.winner === null);

  useEffect(() => {
    setTelegramClosingConfirmation(isActiveMatchForTelegram);
    return () => {
      setTelegramClosingConfirmation(false);
    };
  }, [isActiveMatchForTelegram, isTelegramSdkReady]);

  const telegramBackHandlerRef = useRef<() => void>(() => {});
  telegramBackHandlerRef.current = () => {
    if (closeTopModal()) return;
    if (closeOverlayForBack()) return;
    if (handleActiveMatchBack()) return;
    handleSubscreenBack();
  };

  const shouldShowTelegramBackButton = Boolean(
    isTvDisconnected ||
    fullscreenImage ||
    isRulesOpen ||
    isPauseOpen ||
    isDevPanelOpen ||
    isAccuseModalOpen ||
    isCandidatesSheetOpen ||
    isQuestionCatalogOpen ||
    isNotebookOpen ||
    isLogOpen ||
    isHandSheetOpen ||
    hasMenuBackTarget ||
    tvPartyState !== "NONE" ||
    !isLobbyOpen ||
    activeTab !== "LOBBY",
  );

  useEffect(() => {
    return bindTelegramBackButton(shouldShowTelegramBackButton, () => {
      telegramBackHandlerRef.current();
    });
  }, [shouldShowTelegramBackButton, isTelegramSdkReady]);

  const tvScreenTransition = isTvDisplay ? TV_LITE_TRANSITION : TV_SCREEN_TRANSITION;

  const tutorialRewardValue = useMemo(
    () => ({ profileId: profile.id, claim: claimTutorialReward }),
    [profile.id, claimTutorialReward],
  );

  const handleOpenDefaultRules = useCallback(() => {
    openRules();
  }, [openRules]);

  const handleOpenGameRules = useCallback(() => {
    openRules(gameState.mode);
  }, [openRules, gameState.mode]);

  const handleConfirmTurnReady = useCallback(() => {
    dispatchAction({ type: "CONFIRM_TURN_READY" });
  }, [dispatchAction]);

  const handleTvExitToLobby = useCallback(() => {
    soundManager.stopJingles?.();
    partyService.sendAction({ type: "TV_EXIT_TO_LOBBY" });
  }, []);

  const handleTvRestart = useCallback((roleAction: "SWAP" | "RANDOM" | "SAME" = "SWAP") => {
    soundManager.stopJingles?.();
    setTvLinePreview(null);
    partyService.sendAction({
      type: "TV_CONFIRM_RESTART",
      payload: { roleAction },
    });
  }, [setTvLinePreview]);

  const handleOpenDevPanel = useCallback(() => {
    setIsDevPanelOpen(true);
  }, []);

  const handleStartTvPartyFromMenu = useCallback((role: "TV_DISPLAY" | "CONTROLLER" = "TV_DISPLAY") => {
    if (role === "CONTROLLER") {
      setTvPartyState("CONTROLLER");
      setIsLobbyOpen(false);
      return;
    }
    const code = Math.floor(10000 + Math.random() * 90000).toString();
    try {
      safeSessionStorage.setItem("tv_party_room", code);
      safeLocalStorage.setItem("tv_session_room_code", code);
      safeLocalStorage.setItem("tv_session_party_state", "TV_LOBBY");
    } catch {}
    partyService.disconnect();
    setClientTypeParam("TV_DISPLAY");
    setRoomParam(code);
    setTvRoomCode(code);
    setTvMorseCode("");
    setTvPlayers({});
    setTvPartyState("TV_LOBBY");
    setIsLobbyOpen(false);
    if (typeof window !== "undefined") {
      try {
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.set("room", code);
        newUrl.searchParams.set("clientType", "TV_DISPLAY");
        window.history.replaceState({}, "", newUrl.toString());
      } catch {}
    }
  }, [setTvPartyState, setTvRoomCode, setTvMorseCode, setTvPlayers]);

  return (
    <MotionConfig reducedMotion={isTvDisplay ? "always" : "user"}>
    <BannerViewerProvider>
      <div
        data-tv-perf={isTvDisplay ? "lite" : undefined}
        className={`fixed inset-0 w-full h-[100dvh] min-h-[100dvh] flex flex-col bg-background-main ${
          isTvDisplay ? "tv-lite" : "bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-background-panel via-background-main to-background-main"
        } overflow-hidden select-none`}
      >
        {/* Фоновые сферы скрыты на мобильных экранах (< 640px) и в ТВ-режиме для лёгкого рендеринга. */}
        {!isTvDisplay && (
          <div aria-hidden="true" className="hidden sm:block absolute inset-0 overflow-clip pointer-events-none">
            <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-blue-600/15 blur-3xl" />
            <div className="absolute top-1/3 -right-32 w-96 h-96 rounded-full bg-rose-600/[0.07] blur-3xl" />
            <div className="absolute -bottom-32 left-1/4 w-96 h-96 rounded-full bg-blue-600/10 blur-3xl" />
          </div>
        )}

        <AppUpdateModal visible={!showSplash && (tvPartyState === "TV_HOME" ||
          (isLobbyOpen && !isMenuBusy && tvPartyState === "NONE"))} />

        {showSplash && !isControllerMode && (
          <SplashScreen
            isTv={isAndroidTv || clientTypeParam === "TV_DISPLAY" || tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD"}
            autoDismissDelayMs={isAndroidTv || clientTypeParam === "TV_DISPLAY" || tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD" ? 2500 : undefined}
            onComplete={() => setShowSplash(false)}
          />
        )}

      {/* Анимированный Liquid-фон для всех игровых экранов и режимов (вне Главного меню) */}
      {!isLobbyOpen && !isTvDisplay && <LiquidBackground />}

      <div
        className="w-full max-w-full mx-auto h-full relative flex flex-col overflow-hidden"
        {...(tvPartyState !== "NONE" ? { inert: "", "aria-hidden": true } : {})}
      >
      {isLobbyOpen && !isTvLocked ? (
        <div
          key="main-menu"
          className="absolute inset-0 w-full h-full flex flex-col min-h-0 overflow-hidden neo-screen-stage"
        >
            <TutorialRewardContext.Provider value={tutorialRewardValue}>
            <Suspense fallback={<ScreenFallback />}>
            <MainMenu
              allowRoomResume={tvPartyState === "NONE" && !isControllerMode}
              onActivityChange={setIsMenuBusy}
              onBackTargetChange={setHasMenuBackTarget}
              inviteRoomCode={inviteRoomCode}
              onInviteRoomConsumed={handleInviteRoomConsumed}
              onStartTvParty={handleStartTvPartyFromMenu}
              profile={profile}
              onUpdateProfile={updateProfile}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onStartGame={handleStartNewGame}
              onDailyCase={handleStartDailyCase}
              hasActiveGame={Boolean(!gameState.winner && hasStartedEver && gameState.board?.length >= 5 && gameState.log?.length > 2)}
              onResumeGame={handleResumeGame}
              onOpenRules={handleOpenDefaultRules}
              onOpenDevPanel={import.meta.env.DEV ? handleOpenDevPanel : undefined}
              onRegisterBackHandler={registerMenuBackHandler}
            />
            </Suspense>
            </TutorialRewardContext.Provider>
        </div>
      ) : (
        <AnimatePresence initial={false}>
        {!isIntroPhase && hasStartedEver && gameState.opponent !== undefined ? (
          <motion.div
            key={`game-${gameState.mode}`}
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={SCREEN_TRANSITION}
            className="absolute inset-0 w-full h-full flex flex-col min-h-0 overflow-hidden neo-screen-stage"
          >
            <div className="w-full max-w-[1600px] 2xl:max-w-[1800px] mx-auto h-full flex flex-col min-h-0 overflow-hidden">
              {gameState.mode === "LINE_UP" ? (
                <Suspense fallback={<ScreenFallback />}>
                  <DuelScreen
                    onPauseChange={setIsDuelPaused}
                    onBackToMenu={handleExitToMenu}
                    gameState={displayState}
                    readOnly={tvPartyState === "TV_BOARD"}
                    turnClock={turnClock}
                    isTurnTimerPaused={isTurnTimerPaused || isDualDisconnectPaused}
                    isOpponentConnected={isOpponentConnected}
                    opponentDisconnectedNotice={isOpponentConnected === false ? (opponentDisconnectedNotice || g.waitingForOpponentToReconnect) : false}
                    isLocalOffline={isLocalOffline}
                    isLocalReconnecting={isLocalReconnecting}
                    localReconnectExhausted={localReconnectExhausted}
                    onReconnect={reconnectToRoom}
                    onRematch={() => gameState.opponent === "ONLINE"
                      ? requestRematch("SAME")
                      : handleStartNewGame("LINE_UP", gameState.opponent, gameState.playerRole)}
                    onDispatchAction={dispatchAction}
                  />
                </Suspense>
              ) : (
                <Suspense fallback={<ScreenFallback />}>
                  <GameScreen
                    gameState={displayState}
                    isHumanTurn={isHumanTurn}
                    currentRoleName={currentRoleName}
                    actionPanelRoleName={actionPanelRoleName}
                    pillClasses={pillClasses}
                    dotClasses={dotClasses}
                    formatTimer={formatTimer}
                    selectedId={selectedId}
                    setSelectedId={setSelectedId}
                    killerAdjacentIds={killerAdjacentIds}
                    detectiveAdjacentIds={detectiveAdjacentIds}
                    activeAgentAdjacentIds={activeAgentAdjacentIds}
                    showKillerRole={showKillerRole}
                    setShowKillerRole={setShowKillerRole}
                    showDetectiveRole={showDetectiveRole}
                    setShowDetectiveRole={setShowDetectiveRole}
                    showSpyP1Role={showSpyP1Role}
                    setShowSpyP1Role={setShowSpyP1Role}
                    showSpyP2Role={showSpyP2Role}
                    setShowSpyP2Role={setShowSpyP2Role}
                    role1Name={role1Name}
                    role2Name={role2Name}
                    killerNameText={killerNameText}
                    detectiveNameText={detectiveNameText}
                    canPeekKiller={canPeekKiller}
                    canPeekDetective={canPeekDetective}
                    isPVP={isPVP}
                    myRoleColor={myRoleColor}
                    myCharacterId={myCharacterId}
                    effectiveRadarTargetId={effectiveRadarTargetId}
                    effectiveRadarCellIds={effectiveRadarCellIds}
                    effectiveRadarColorClass={effectiveRadarColorClass}
                    errorCardId={errorCardId}
                    setErrorCardId={setErrorCardId}
                    targetActions={targetActions}
                    cleanupAction={cleanupAction}
                    isCleanupAvailable={isCleanupAvailable}
                    isDetectiveView={isDetectiveView}
                    isDetectiveTurn={isDetectiveTurn}
                    isKillerTurn={isKillerTurn}
                    isHandSheetOpen={isHandSheetOpen}
                    setIsHandSheetOpen={setIsHandSheetOpen}
                    isLogOpen={isLogOpen}
                    setIsLogOpen={setIsLogOpen}
                    unreadLogCount={unreadLogCount}
                    setUnreadLogCount={setUnreadLogCount}
                    logContainerRef={logContainerRef}
                    allChars={allChars}
                    characterImages={characterImages}
                    handleReset={handleReset}
                    handleShift={handleShift}
                    handleExonerateFromHand={handleExonerateFromHand}
                    handleFastDisguise={handleFastDisguise}
                    isMenuOpen={isPauseOpen}
                    setIsMenuOpen={setIsPauseOpen}
                    isNotebookOpen={isNotebookOpen}
                    setIsNotebookOpen={setIsNotebookOpen}
                    onOpenRules={handleOpenGameRules}
                    isOpponentConnected={isOpponentConnected}
                    opponentDisconnectedNotice={isOpponentConnected === false ? (opponentDisconnectedNotice || g.waitingForOpponentToReconnect) : false}
                    isLocalOffline={isLocalOffline}
                    isLocalReconnecting={isLocalReconnecting}
                    localReconnectExhausted={localReconnectExhausted}
                    onReconnect={reconnectToRoom}
                    isInspectorPending={isInspectorPending}
                    onConfirmTurnReady={handleConfirmTurnReady}
                  />
                </Suspense>
              )}
            </div>
          </motion.div>
        ) : null}
        </AnimatePresence>
      )}

        {tvPartyState === "NONE" && (
          <Suspense fallback={null}>
            <GameLifecycleModals
              gameState={displayState}
              setGameState={setGameState}
              isIntroPhase={isIntroPhase}
              setIsIntroPhase={setIsIntroPhase}
              isLobbyOpen={isLobbyOpen}
              hasStartedEver={hasStartedEver}
              isOpponentConnected={isOpponentConnected}
              isDetectiveView={isDetectiveView}
              isDetectiveTurn={isDetectiveTurn}
              profileNickname={profile.nickname}
              killerChar={killerChar}
              detectiveChar={detectiveChar}
              allChars={allChars}
              inspectorChoices={inspectorChoices}
              selectedInspectorChoiceId={selectedInspectorChoiceId}
              setSelectedInspectorChoiceId={setSelectedInspectorChoiceId}
              isRevealConfirmed={isRevealConfirmed}
              setIsRevealConfirmed={setIsRevealConfirmed}
              characterImages={characterImages}
              secondsElapsed={getElapsedSeconds()}
              formatTimer={formatTimer}
              handleExitToMenu={handleExitToMenu}
              handleReset={() => {
                setMatchRatingInfo(null);
                handleReset();
              }}
              handleSelectInspectorRole={handleSelectInspectorRole}
              requestRematch={requestRematch}
              setFullscreenImage={setFullscreenImage}
              rating={onlineResult ? profile.mmr : matchRatingInfo?.rating}
              ratingDelta={onlineResult?.mmrDelta ?? matchRatingInfo?.ratingDelta}
            />
          </Suspense>
        )}
      </div>

      {/* РЕЖИМ TV PARTY: Мобильный пульт управления */}
      <AnimatePresence initial={false}>
      {tvPartyState === "CONTROLLER" && (() => {
        const isControllerInGame = controllerRoomStatus === "PLAYING" || controllerRoomStatus === "FINISHED";
        const myClientId = partyService.myClientId;
        const controllerStageKey = !tvRoomCode ? "connect" : !isControllerInGame ? "lobby" : "in-game";
        return (
          <motion.div
            key="controller-overlay"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={SCREEN_TRANSITION}
            className="fixed inset-0 z-50 h-[100dvh] min-h-[100dvh] bg-background-main overflow-hidden neo-screen-stage"
          >
            <Suspense fallback={<ScreenFallback />}>
              <div className="relative w-full h-full overflow-hidden">
              <AnimatePresence initial={false}>
                <motion.div
                  key={controllerStageKey}
                  initial={{ opacity: 0, scale: 0.99 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={SCREEN_TRANSITION}
                  className="absolute inset-0 w-full h-full flex flex-col min-h-0 overflow-hidden neo-screen-stage"
                >
              {!tvRoomCode ? (
                <ControllerConnectView
                  initialNickname={profile.nickname}
                  onUpdateNickname={(name) => updateProfile({ nickname: name })}
                  targetRoomCode={targetRoomParam || undefined}
                  targetHostName={targetRoomParam ? g.tvDisplay : undefined}
                  noticeMessage={controllerConnectNotice}
                  onClearNotice={() => setControllerConnectNotice(null)}
                  onConnect={(code) => {
                    setControllerConnectNotice(null);
                    setTvRoomCode(code);
                    setTvPartyState("CONTROLLER");
                    try {
                      const newUrl = new URL(window.location.href);
                      newUrl.searchParams.delete("targetRoom");
                      newUrl.searchParams.set("room", code);
                      newUrl.searchParams.set("clientType", "CONTROLLER");
                      window.history.replaceState({}, "", newUrl.toString());
                    } catch (_) {}
                  }}
                  onBackToMenu={() => {
                    handleLeaveControllerLobby();
                    setTvPartyState("NONE");
                    setIsLobbyOpen(true);
                  }}
                />
              ) : !isControllerInGame ? (
                <ControllerLobbyView
                  roomCode={tvRoomCode}
                  isHost={false}
                  myClientId={myClientId ?? undefined}
                  isTvReconnecting={isTvHostReconnecting}
                  myNickname={profile.nickname || g.agent}
                  isReady={Boolean(myClientId && tvReadyClients.has(myClientId))}
                  onToggleReady={() => {
                    const isReady = myClientId ? tvReadyClients.has(myClientId) : false;
                    partyService.sendAction({
                      type: isReady ? "PLAYER_UNREADY" : "PLAYER_READY",
                    });
                  }}
                  players={tvPlayers}
                  readyClients={tvReadyClients}
                  selectedMode={tvSelectedMode}
                  roleDistribution={tvRoleDistribution}
                  onLeaveRoom={() => {
                    handleLeaveControllerLobby();
                  }}
                />
              ) : (
                <MobileControllerView
                  gameState={displayState}
                  playerRole={
                    isTvPassAndPlay
                      ? (gameState.mode === "SECRET_SERVICE"
                          ? ((gameState.activeSpyIndex ?? 0) === 1 ? "DETECTIVE" : "KILLER")
                          : (gameState.currentTurn || "KILLER"))
                      : controllerRole
                  }
                  isPassAndPlay={isTvPassAndPlay}
                  isTvParty={Boolean(controllerRoomStatus)}
                  roomStatus={controllerRoomStatus}
                  isAIThinking={isAIThinking}
                  onLeaveLobby={() => handleLeaveControllerLobby()}
                  onDispatchAction={dispatchAction}
                  onSelectLinePreview={setTvLinePreview}
                  onExit={() => {
                    handleLeaveControllerLobby();
                    setTvPartyState("NONE");
                    setIsLobbyOpen(true);
                  }}
                />
              )}
                </motion.div>
              </AnimatePresence>
              </div>
            </Suspense>
          </motion.div>
        );
      })()}
      </AnimatePresence>

      {/* РЕЖИМ TV PARTY: Кинематографичный роутинг с мягким кроссфейдом */}
      {/* Новый раунд не должен ждать анимаций уже завершённой партии. */}
      <AnimatePresence key={tvLobbyRound} initial={false}>
        {tvPartyState === "TV_HOME" && (
          <motion.div
            key="tv-home"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={tvScreenTransition}
            className="fixed inset-0 z-50 h-[100dvh] min-h-[100dvh] bg-background-main overflow-hidden neo-screen-stage"
          >
            <Suspense fallback={<ScreenFallback />}>
              <TvHomeView
                onCreateRoom={() => {
                  const code = Math.floor(10000 + Math.random() * 90000).toString();
                  partyService.disconnect();
                  setTvRoomCode(code);
                  setTvMorseCode("");
                  setTvPlayers({});
                  if (typeof window !== "undefined") {
                    try {
                      safeSessionStorage.setItem("tv_party_room", code);
                      safeLocalStorage.setItem("tv_session_room_code", code);
                      safeLocalStorage.setItem("tv_session_party_state", "TV_LOBBY");
                    } catch {}
                  }
                  setTvPartyState("TV_LOBBY");
                }}
              />
            </Suspense>
          </motion.div>
        )}

        {tvPartyState === "TV_LOBBY" && (
          <motion.div
            key="tv-lobby"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={tvScreenTransition}
            className="fixed inset-0 z-50 h-[100dvh] min-h-[100dvh] bg-background-main overflow-hidden neo-screen-stage"
          >
            <Suspense fallback={<ScreenFallback />}>
              <TvLobbyView
                roomCode={tvRoomCode}
                morseCode={tvMorseCode}
                players={tvPlayers}
                readyClients={tvReadyClients}
                selectedMode={tvSelectedMode}
                onSelectMode={(mode) => {
                  setTvSelectedMode(mode);
                  partyService.sendAction({
                    type: "CHANGE_SETTINGS",
                    payload: { mode },
                  });
                }}
                roleDistribution={tvRoleDistribution}
                roomStatus={controllerRoomStatus}
                hideExit={isTvLocked}
                onStartGame={(mode, passAndPlay) => {
                  setIsTvPassAndPlay(passAndPlay);
                  partyService.sendAction({
                    type: "START_MATCH",
                    payload: { mode, isPassAndPlay: passAndPlay },
                  });
                }}
                onExit={handleExitTvParty}
              />
            </Suspense>
          </motion.div>
        )}

        {tvPartyState === "TV_BOARD" && (
          <motion.div
            key="tv-board"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={tvScreenTransition}
            className="fixed inset-0 z-50 h-[100dvh] min-h-[100dvh] bg-background-main overflow-hidden neo-screen-stage"
          >
            <Suspense fallback={<ScreenFallback />}>
              <TvBoardView
                gameState={displayState}
                turnDeadline={isTvDisconnected ? null : tvTurnDeadline}
                selectedLine={tvLinePreview}
                hideExit={isTvLocked}
                isAIThinking={isAIThinking}
                roomCode={tvRoomCode}
                morseCode={tvMorseCode}
                players={tvPlayers}
                disconnectedPlayer={tvDisconnectedPlayer}
                onExit={handleExitTvParty}
                onExitToLobby={handleTvExitToLobby}
                onRestart={handleTvRestart}
              />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>

      <AppGlobalOverlays
        gameState={displayState}
        setGameState={setGameState}
        allChars={allChars}
        selectedId={selectedId}
        setSelectedId={setSelectedId}
        isQuestionCatalogOpen={isQuestionCatalogOpen}
        setIsQuestionCatalogOpen={setIsQuestionCatalogOpen}
        handleSelectDuelQuestion={handleSelectDuelQuestion}
        isCandidatesSheetOpen={isCandidatesSheetOpen}
        setIsCandidatesSheetOpen={setIsCandidatesSheetOpen}
        isAccuseModalOpen={isAccuseModalOpen}
        setIsAccuseModalOpen={setIsAccuseModalOpen}
        handleConfirmDuelAccusation={handleConfirmDuelAccusation}
        isNotebookOpen={isNotebookOpen}
        setIsNotebookOpen={setIsNotebookOpen}
        toastMessage={toastMessage && localizeCharacterNames(toastMessage, lang)}
        setToastMessage={setToastMessage}
        rematchTimer={rematchTimer}
        acceptRestart={acceptRestart}
        rejectRestart={rejectRestart}
        dispatchAction={dispatchAction}
        isOpponentPermanentlyLeft={isOpponentPermanentlyLeft}
        handleExitToMenu={handleExitToMenu}
        isPauseOpen={isPauseOpen}
        setIsPauseOpen={setIsPauseOpen}
        openRules={openRules}
        isRulesOpen={isRulesOpen}
        activeRulesTab={activeRulesTab}
        closeRules={closeRules}
        isSfxEnabled={isSfxEnabled}
        setIsSfxEnabled={setIsSfxEnabled}
        isMusicEnabled={isMusicEnabled}
        setIsMusicEnabled={setIsMusicEnabled}
        isAmbientEnabled={isAmbientEnabled}
        setIsAmbientEnabled={setIsAmbientEnabled}
        isHapticsEnabled={isHapticsEnabled}
        setIsHapticsEnabled={setIsHapticsEnabled}
        fullscreenImage={fullscreenImage}
        setFullscreenImage={setFullscreenImage}
        isDevPanelOpen={isDevPanelOpen}
        setIsDevPanelOpen={setIsDevPanelOpen}
        profileCash={profile.cash}
        awardPrize={awardPrize}
        updateProfile={updateProfile}
        setIsIntroPhase={setIsIntroPhase}
        setIsChoiceSheetMinimized={setIsChoiceSheetMinimized}
        setOpponentDisconnectedNotice={setOpponentDisconnectedNotice}
        isTurnTimerPaused={isTurnTimerPaused}
        turnTimerRemainingMs={turnTimerRemainingMs}
        isDualDisconnectPaused={isDualDisconnectPaused}
        dualDisconnectGraceMs={dualDisconnectGraceMs}
        isControllerMode={isControllerMode}
        actionRejectedMessage={actionRejectedMessage}
        clearActionRejected={clearActionRejected}
        isMatchAnnulled={isMatchAnnulled}
        matchAnnulledMessage={matchAnnulledMessage}
        syncErrorMessage={syncErrorMessage}
        reconnectToRoom={reconnectToRoom}
        clearSyncError={clearSyncError}
        sessionSupersededMessage={sessionSupersededMessage}
        isOledIdle={isOledIdle}
        resetOledTimer={resetOledTimer}
        isTvDisconnected={isTvDisconnected && !showSplash}
        isTvOffline={isTvOffline}
        isControllerReconnecting={isControllerReconnecting}
        tvReconnectAttempt={tvReconnectAttempt}
        tvConnectionFailure={tvConnectionFailure}
        tvRetrying={tvRetrying}
        tvDiagnostic={tvDiagnostic}
        handleTvReconnect={handleTvReconnect}
        handleLeaveControllerLobby={handleLeaveControllerLobby}
        handleEmergencyDisconnectCancel={handleEmergencyDisconnectCancel}
        latestUnlockedAchievement={latestUnlockedAchievement}
        clearLatestUnlockedAchievement={clearLatestUnlockedAchievement}
        isLiveTvMatch={isLiveTvMatch}
        isTvPartyActive={isTvPartyActive}
        isTvLocked={isTvLocked}
        tvDisconnectedPlayer={tvDisconnectedPlayer}
        isLobbyOpen={isLobbyOpen}
        tvPartyState={tvPartyState}
        hasStartedEver={hasStartedEver}
        isMenuBusy={isMenuBusy}
      />
      {isDebugOverlayActive && (
        <Suspense fallback={null}>
          <DebugOverlay
            screen={
              showSplash
                ? "SPLASH"
                : tvPartyState !== "NONE"
                  ? tvPartyState
                  : isLobbyOpen
                    ? activeTab
                    : isIntroPhase
                      ? "INTRO"
                      : gameState.mode
            }
            phase={
              gameState.winner
                ? "FINISHED"
                : isIntroPhase
                  ? "INTRO"
                  : !isLobbyOpen && hasStartedEver
                    ? String(gameState.currentTurn || "PLAYING")
                    : tvPartyState === "CONTROLLER"
                      ? controllerRoomStatus || "LOBBY"
                      : undefined
            }
            roomId={tvRoomCode || roomParam || targetRoomParam || undefined}
          />
        </Suspense>
      )}
    </div>
  </BannerViewerProvider>
  </MotionConfig>
  );
}
