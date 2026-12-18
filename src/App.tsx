import { TutorialRewardContext } from "./components/tutorial/tutorialProgress";
import { useState, useRef, useEffect, useMemo, lazy, Suspense } from "react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { isAndroidTvDevice } from "./utils/isAndroidTvDevice";
import { SplashScreen } from './components/SplashScreen';
import { type GameModeType, type OpponentType, type Role, type GameState } from "./types/game";
import { MainMenu } from "./components/MainMenu";
import { useProfile } from "./hooks/useProfile";
import { partyService, readRoomSession } from "./utils/partyPeer";
import { useMultiplayer } from "./utils/useMultiplayer";
import { useGameLog } from "./hooks/useGameLog";
import { useGameTimerController } from "./hooks/useGameTimer";
import { useMatchEndHandler } from "./hooks/useMatchEndHandler";
import { useAiTurn } from "./hooks/useAiTurn";
import { useGameActions } from "./hooks/useGameActions";
import { useBoardVisuals } from "./hooks/useBoardVisuals";
import { useIdleTimer } from "./hooks/useIdleTimer";
import { createInitialState } from "./utils/gameLogic";
import { soundManager } from "./utils/audio";
import { triggerHaptic } from "./utils/haptics";
import type { GameAction } from "./types/multiplayer";
import { LiquidBackground } from "./components/ui/LiquidBackground";
import { MatchStatusBanner } from "./components/MatchStatusBanner";
import { ServerMessageModal } from "./components/ServerMessageModal";
import { AchievementToast } from "./components/ui/AchievementToast";
import { PwaUpdateToast } from "./components/pwa/PwaUpdateToast";
import type { ShiftPayload } from "./types/game";
import { gameReducer } from "./utils/gameReducer";
import {
  addDisconnectedPlayer,
  getPrimaryDisconnectedPlayer,
  removeReconnectedPlayer,
  syncDisconnectedPlayersFromRoomStatus,
  type TvDisconnectedPlayersMap,
} from "./utils/tvDisconnectState";
import { BannerViewerProvider } from "./contexts/BannerViewerContext";
import { useRulesModal } from "./hooks/useRulesModal";
import { characterImages } from "./constants/characterImages";
import { GAME_CONFIG } from "./config/gameConfig";
import { DEFAULT_BET, TIMINGS } from "./constants/gameRules";
import { safeLocalStorage, safeSessionStorage } from "./utils/storage";
import { ScreenFallback } from "./components/ui/ScreenFallback";
// Асинхронные динамические чанки второстепенных экранов (TASK-ARCH-001)
const DuelScreen = lazy(() => import("./components/duel/DuelScreen").then((m) => ({ default: m.DuelScreen })));
const GameScreen = lazy(() => import("./components/GameScreen").then((m) => ({ default: m.GameScreen })));
const GameLifecycleModals = lazy(() => import("./components/GameLifecycleModals").then((m) => ({ default: m.GameLifecycleModals })));
const GameModalsContainer = lazy(() => import("./components/GameModalsContainer").then((m) => ({ default: m.GameModalsContainer })));
const TvHomeView = lazy(() => import("./components/tv/TvHomeView").then((m) => ({ default: m.TvHomeView })));
const TvBoardView = lazy(() => import("./components/tv/TvBoardView").then((m) => ({ default: m.TvBoardView })));
const TvLobbyView = lazy(() => import("./components/tv/TvLobbyView").then((m) => ({ default: m.TvLobbyView })));
const TvScreensaver = lazy(() => import("./components/tv/TvScreensaver").then((m) => ({ default: m.TvScreensaver })));
const TvNetworkDisconnectModal = lazy(() => import("./components/tv/TvNetworkDisconnectModal").then((m) => ({ default: m.TvNetworkDisconnectModal })));
const MobileControllerView = lazy(() => import("./components/controller/MobileControllerView").then((m) => ({ default: m.MobileControllerView })));
const ControllerConnectView = lazy(() => import("./components/controller/ControllerConnectView").then((m) => ({ default: m.ControllerConnectView })));
const ControllerLobbyView = lazy(() => import("./components/controller/ControllerLobbyView").then((m) => ({ default: m.ControllerLobbyView })));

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




export default function App() {
  const isAndroidTv = useMemo(
    () => isAndroidTvDevice(Capacitor.getPlatform(), navigator.userAgent),
    [],
  );
  const urlParams = useMemo(() => new URLSearchParams(typeof window !== "undefined" ? window.location.search : ""), []);
  const clientTypeParam = (urlParams.get("clientType") || urlParams.get("role"))?.toUpperCase();
  const targetRoomParam = urlParams.get("targetRoom");
  const roomParam = urlParams.get("room");

  if (clientTypeParam === "TV_DISPLAY" && !roomParam && typeof window !== "undefined" && typeof window.location?.replace === "function") {
    const code = Math.floor(10000 + Math.random() * 90000).toString();
    safeSessionStorage.setItem("tv_party_room", code);
    const newUrl = new URL(window.location.href);
    newUrl.searchParams.set("room", code);
    newUrl.searchParams.set("clientType", "TV_DISPLAY");
    window.location.replace(newUrl.toString());
    return null;
  }

  const isControllerMode = useMemo(() => {
    if (clientTypeParam === "CONTROLLER" || Boolean(targetRoomParam)) return true;
    if (Boolean(roomParam) && clientTypeParam !== "TV_DISPLAY") return true;
    try {
      const saved = safeLocalStorage.getItem("tv_session_party_state");
      if (saved === "CONTROLLER") return true;
    } catch {}
    return false;
  }, [clientTypeParam, targetRoomParam, roomParam]);

  const [showSplash, setShowSplash] = useState(() =>
    !isControllerMode && (isAndroidTv || clientTypeParam === "TV_DISPLAY" || !readRoomSession()));
  const [, setActiveMode] = useState<GameModeType>("MANIAC_VS_OPERATIVE");
  const [isLobbyOpen, setIsLobbyOpen] = useState(() => !isAndroidTv);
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
  const [tvRoomCode, setTvRoomCode] = useState<string>(() => {
    if (roomParam || targetRoomParam) return roomParam || targetRoomParam || "";
    if (typeof window !== "undefined") {
      try {
        const savedRoom = safeLocalStorage.getItem("tv_session_room_code");
        const savedState = safeLocalStorage.getItem("tv_session_party_state");
        if (savedRoom && (isAndroidTv || savedState === "CONTROLLER" || clientTypeParam === "TV_DISPLAY")) {
          return savedRoom;
        }
      } catch {}
    }
    return "";
  });
  const [tvMorseCode, setTvMorseCode] = useState<string>("");
  const [tvPartyState, setTvPartyState] = useState<"NONE" | "TV_HOME" | "TV_LOBBY" | "TV_BOARD" | "CONTROLLER">(() => {
    if (clientTypeParam === "CONTROLLER" || targetRoomParam) return "CONTROLLER";
    if (clientTypeParam === "TV_DISPLAY") return "TV_LOBBY";
    if (typeof window !== "undefined") {
      try {
        const savedState = safeLocalStorage.getItem("tv_session_party_state") as any;
        const savedRoom = safeLocalStorage.getItem("tv_session_room_code") || roomParam || targetRoomParam;
        if (savedState && savedRoom) {
          if (savedState === "CONTROLLER") return "CONTROLLER";
          if (["TV_LOBBY", "TV_BOARD"].includes(savedState) && (isAndroidTv || clientTypeParam === "TV_DISPLAY")) {
            return "TV_LOBBY";
          }
        }
      } catch {}
    }
    if (isAndroidTv) return "TV_LOBBY";
    return "NONE";
  });
  const [tvLinePreview, setTvLinePreview] = useState<ShiftPayload | null>(null);
  const [tvLobbyRound, setTvLobbyRound] = useState(0);
  const [tvPlayers, setTvPlayers] = useState<Record<string, { nickname: string; role?: string; isHost?: boolean; isDisconnected?: boolean }>>({});
  const [tvReadyClients, setTvReadyClients] = useState<Set<string>>(new Set());
  const [tvSelectedMode, setTvSelectedMode] = useState<GameModeType>("MANIAC_VS_OPERATIVE");
  const [tvRoleDistribution, setTvRoleDistribution] = useState<"RANDOM" | "HOST_KILLER" | "HOST_DETECTIVE">("RANDOM");
  const [controllerRoomStatus, setControllerRoomStatus] = useState<string>("WAITING");
  const controllerRoomStatusRef = useRef(controllerRoomStatus);
  useEffect(() => {
    controllerRoomStatusRef.current = controllerRoomStatus;
  }, [controllerRoomStatus]);
  const [controllerRole, setControllerRole] = useState<Role>(() => {
    if (typeof window !== "undefined") {
      const saved = safeSessionStorage.getItem("tv_controller_role") as Role;
      if (saved === "KILLER" || saved === "DETECTIVE") return saved;
    }
    return "KILLER";
  });
  const [isTvPassAndPlay, setIsTvPassAndPlay] = useState<boolean>(false);
  const [errorCardId, setErrorCardId] = useState<string | null>(null);
  const [controllerConnectNotice, setControllerConnectNotice] = useState<string | null>(null);
  const [isTvHostReconnecting, setIsTvHostReconnecting] = useState(false);
  const [isControllerReconnecting, setIsControllerReconnecting] = useState(false);
  const [tvDisconnectedPlayers, setTvDisconnectedPlayers] = useState<TvDisconnectedPlayersMap>({});
  const tvDisconnectedPlayer = useMemo(
    () => getPrimaryDisconnectedPlayer(tvDisconnectedPlayers),
    [tvDisconnectedPlayers]
  );

  const handleLeaveControllerLobby = (notice?: string) => {
    try {
      if (tvRoomCode) {
        safeSessionStorage.setItem(
          "crime_city_last_room",
          JSON.stringify({
            roomCode: tvRoomCode,
            playerName: profile.nickname || "Агент",
            savedAt: Date.now(),
          })
        );
      }
    } catch {}
    try {
      safeLocalStorage.removeItem("tv_session_party_state");
      safeLocalStorage.removeItem("tv_session_room_code");
      safeLocalStorage.removeItem("tv_controller_client_id");
    } catch {}
    try {
      safeSessionStorage.removeItem("tv_controller_client_id");
      safeSessionStorage.removeItem("tv_controller_role");
      safeSessionStorage.removeItem("tv_controller_room");
      if (tvRoomCode) {
        safeSessionStorage.removeItem(`crime_city_auth_${tvRoomCode}`);
      }
    } catch {}
    try {
      partyService.disconnect();
    } catch {}
    try {
      if (typeof window !== "undefined") {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("room");
        cleanUrl.searchParams.delete("targetRoom");
        cleanUrl.searchParams.delete("clientType");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.hash);
      }
    } catch {}
    setTvRoomCode("");
    setTvPartyState("CONTROLLER");
    setControllerRoomStatus("WAITING");
    setIsTvHostReconnecting(false);
    setIsControllerReconnecting(false);
    if (notice) {
      setControllerConnectNotice(notice);
    }
  };

  // Авто-восстановление сессии (Auto-Recovery): синхронизация tvRoomCode и tvPartyState с localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (tvPartyState === "NONE" || !tvRoomCode) {
        safeLocalStorage.removeItem("tv_session_party_state");
        safeLocalStorage.removeItem("tv_session_room_code");
      } else {
        safeLocalStorage.setItem("tv_session_party_state", tvPartyState);
        safeLocalStorage.setItem("tv_session_room_code", tvRoomCode);
      }
    } catch {}
  }, [tvPartyState, tvRoomCode]);

  // Защита OLED-экранов от выгорания (таймер простоя 5 минут)
  const { isIdle: isOledIdle, resetTimer: resetOledTimer } = useIdleTimer({
    timeoutMs: TIMINGS.OLED_IDLE_TIMEOUT_MS,
    enabled: isAndroidTv || tvPartyState !== "NONE",
  });

  // Отслеживание разрыва сетевого соединения (PartyKit)
  const [isTvDisconnected, setIsTvDisconnected] = useState(false);
  const [tvReconnectAttempt, setTvReconnectAttempt] = useState(1);
  const [tvConnectionFailure, setTvConnectionFailure] = useState<string | null>(null);

  useEffect(() => {
    if ((clientTypeParam === "CONTROLLER" || tvPartyState === "CONTROLLER") && tvRoomCode) {
      let controllerClientId = typeof window !== "undefined" ? safeLocalStorage.getItem("tv_controller_client_id") : null;
      if (!controllerClientId && typeof window !== "undefined") {
        controllerClientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        safeLocalStorage.setItem("tv_controller_client_id", controllerClientId);
      }
      if (typeof window !== "undefined") {
        safeSessionStorage.setItem("tv_controller_room", tvRoomCode);
        safeSessionStorage.setItem(
          "crime_city_last_room",
          JSON.stringify({
            roomCode: tvRoomCode,
            playerName: profile.nickname || "Агент",
            savedAt: Date.now(),
          })
        );
      }
      partyService.connect(tvRoomCode, profile.nickname || 'Агент', false, 'MANIAC_VS_OPERATIVE', controllerClientId || undefined, 'CONTROLLER');

      const unsubRoomStatus = partyService.subscribe("roomStatus", (data: any) => {
        if (data?.status) {
          setControllerRoomStatus(data.status);
          if (data.status === "PLAYING") {
            setIsIntroPhase(true);
          }
        }
        if (data?.players) {
          setTvPlayers(data.players);
        }
        if (data?.readyClients) {
          setTvReadyClients(new Set(data.readyClients));
        }
        if (data?.mode) {
          setTvSelectedMode(data.mode);
        }
        if (data?.roleDistribution) {
          setTvRoleDistribution(data.roleDistribution);
        }
        setIsControllerReconnecting(false);
        setIsTvHostReconnecting(data?.tvReconnecting === true);
        if (data?.hasTvDisplay === false && !data.tvReconnecting &&
            (data.status ?? controllerRoomStatusRef.current) !== "PLAYING") {
          handleLeaveControllerLobby("ТВ-хост отключился");
        }
      });

      const unsubAction = partyService.subscribe("action", (action: any) => {
        if (action?.type === "TV_DISCONNECTED") {
          if (controllerRoomStatusRef.current !== "PLAYING") {
            console.warn("[Controller] TV host disconnected event received");
            handleLeaveControllerLobby("ТВ-хост отключился");
          }
        } else if (action?.type === "ERROR") {
          const notices: Record<string, string> = {
            ROOM_NOT_FOUND: "Комната не найдена. Проверьте код приглашения на ТВ.",
            ROOM_FULL: "Комната заполнена. Повторите вход, когда освободится место.",
            ROOM_IN_PROGRESS: "Матч уже начался. Дождитесь возврата в лобби.",
            TV_LOBBY_UNAVAILABLE: "ТВ восстанавливает связь. Повторите вход, когда он подключится.",
            TV_LOBBY_CLOSED: "ТВ-хост отключился. Подключитесь по новому приглашению.",
            UNAUTHORIZED_SESSION: "Сессия истекла. Подключитесь заново по приглашению с ТВ.",
            SESSION_CONFLICT: "Подключитесь заново по приглашению с ТВ.",
          };
          const notice = notices[action.message ?? action.error];
          if (typeof notice === "string") handleLeaveControllerLobby(notice);
        }
      });

      const unsubConn = partyService.subscribe("connectionStateChange", (state: { isConnected: boolean; isReconnecting: boolean; attempt: number; maxAttempts: number }) => {
        if (controllerRoomStatusRef.current === "PLAYING" || controllerRoomStatusRef.current === "FINISHED") return;
        if (state.isReconnecting) {
          setIsControllerReconnecting(true);
          setTvReconnectAttempt(state.attempt);
        } else if (!state.isConnected && state.attempt >= state.maxAttempts) {
          handleLeaveControllerLobby("Сервер недоступен. Проверьте связь и попробуйте подключиться снова.");
        }
      });

      const unsubSyncState = partyService.subscribe("syncState", (state: any, role?: Role, status?: string) => {
        if (role && (role as any) !== "SPECTATOR") {
          (partyService as any).role = role;
          setControllerRole(role);
          if (typeof window !== "undefined") {
            safeSessionStorage.setItem("tv_controller_role", role);
          }
        }
        if (state) {
          setGameState(state);
          if (!role || role === "KILLER") {
            if (state.detectiveSecretId && !state.killerSecretId) {
              setControllerRole("DETECTIVE");
              if (typeof window !== "undefined") {
                safeSessionStorage.setItem("tv_controller_role", "DETECTIVE");
              }
            } else if (state.killerSecretId && !state.detectiveSecretId) {
              setControllerRole("KILLER");
              if (typeof window !== "undefined") {
                safeSessionStorage.setItem("tv_controller_role", "KILLER");
              }
            }
          }
        }
        if (status) {
          setControllerRoomStatus(status);
          if (status === "PLAYING") {
            setIsIntroPhase(true);
          }
        }
      });

      return () => {
        unsubRoomStatus();
        unsubAction();
        unsubSyncState();
        unsubConn();
      };
    }
  }, [clientTypeParam, tvRoomCode]);

  const isTvPartyActive = tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD";
  const [tvTurnDeadline, setTvTurnDeadline] = useState<number | null>(null);
  const isLiveTvMatch = tvPartyState === "TV_BOARD" && !gameState.winner;

  useEffect(() => {
    if (isLiveTvMatch) clearLatestUnlockedAchievement();
  }, [isLiveTvMatch, clearLatestUnlockedAchievement]);

  useEffect(() => {
    if (!isTvPartyActive || !tvRoomCode) return;

    partyService.connect(tvRoomCode, 'TV_HOST', true, 'MANIAC_VS_OPERATIVE', `tv_${tvRoomCode}`, 'TV_DISPLAY');

    const unsubConn = partyService.subscribe("connectionStateChange", (st: any) => {
      if (st.isReconnecting) {
        setIsTvDisconnected(true);
        setTvReconnectAttempt(st.attempt || 1);
      } else if (!st.isConnected && st.attempt >= st.maxAttempts) {
        partyService.disconnect();
        setIsTvDisconnected(true);
        setTvConnectionFailure("Сервер недоступен. Проверьте связь и создайте комнату заново.");
      }
    });

    const unsubRoomStatus = partyService.subscribe("roomStatus", (data: any) => {
      setIsTvDisconnected(false);
      if (data?.players) {
        setTvPlayers(data.players);
        setTvDisconnectedPlayers((prev) => syncDisconnectedPlayersFromRoomStatus(prev, data.players));
      }
      if (data?.morseCode) {
        setTvMorseCode(data.morseCode);
      }
      if (data?.readyClients) {
        setTvReadyClients(new Set(data.readyClients));
      }
      if (data?.mode) {
        setTvSelectedMode(data.mode);
      }
      if (data?.roleDistribution) {
        setTvRoleDistribution(data.roleDistribution);
      }
      if (data?.status === "PLAYING" || data?.status === "FINISHED") {
        setControllerRoomStatus(data.status);
      } else if (data?.status === "WAITING" || data?.status === "READY_TO_START") {
        setTvPartyState((prev) => (prev === "TV_BOARD" ? "TV_LOBBY" : prev));
        setControllerRoomStatus(data.status);
      }
    });

    const unsubSyncState = partyService.subscribe("syncState", (state: any, role?: Role, status?: string) => {
      // При получении синхронизации соединение гарантированно активно
      setIsTvDisconnected(false);
      if (state) {
        const clock = state.tvClock;
        setTvTurnDeadline(clock && !clock.paused ? Date.now() + clock.remainingMs : null);
        setGameState(state);
        if (status === "PLAYING" || status === "FINISHED") {
          setTvPartyState((prev) => (prev === "TV_LOBBY" ? "TV_BOARD" : prev));
          setControllerRoomStatus(status);
        }
      }
      if (role && (role as any) !== "SPECTATOR") {
        setControllerRole(role);
      }
    });

    const unsubAction = partyService.subscribe("action", (action: any) => {
      if (action?.type === "ERROR") {
        partyService.disconnect();
        setIsTvDisconnected(true);
        setTvConnectionFailure("Не удалось открыть ТВ-сессию. Вернитесь в меню и создайте комнату заново.");
      } else if (action?.type === "TURN_TIMER_PAUSED" || action?.type === "TURN_TIMER_RESUMED") {
        setTvTurnDeadline(action.type === "TURN_TIMER_PAUSED" ? null : Date.now() + action.remainingMs);
      } else if (action?.type === "LINE_PREVIEW") {
        setTvLinePreview(action.payload?.line ?? null);
      } else if (action?.type === "PREVIEW_SHIFT") {
        setTvLinePreview(action.payload ?? null);
      } else if (action?.type === "PLAYER_DISCONNECTED") {
        setTvDisconnectedPlayers((prev) =>
          addDisconnectedPlayer(prev, {
            nickname: action.nickname,
            clientId: action.clientId,
            graceTimeoutSec: action.graceTimeoutSec || 60,
          })
        );
      } else if (action?.type === "PLAYER_RECONNECTED") {
        setTvDisconnectedPlayers((prev) => removeReconnectedPlayer(prev, action));
      } else if (action?.type === "TV_EXIT_TO_LOBBY") {
        setTvLobbyRound(round => round + 1);
        setTvLinePreview(null);
        setTvDisconnectedPlayers({});
        setTvPartyState((prev) => (prev === "TV_BOARD" ? "TV_LOBBY" : prev));
        setControllerRoomStatus("WAITING");
      }
    });

    return () => {
      unsubConn();
      unsubRoomStatus();
      unsubSyncState();
      unsubAction();
    };
  }, [isTvPartyActive, tvRoomCode]);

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
  const [isChoiceSheetMinimized, setIsChoiceSheetMinimized] = useState(false);
  const [isInspectorPassConfirmed, setIsInspectorPassConfirmed] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<{ url: string; name: string; id: string } | null>(null);

  const [isQuestionCatalogOpen, setIsQuestionCatalogOpen] = useState(false);
  const [isCandidatesSheetOpen, setIsCandidatesSheetOpen] = useState(false);
  const [isAccuseModalOpen, setIsAccuseModalOpen] = useState(false);

  const [isSfxEnabled, setIsSfxEnabled] = useState(soundManager.getSfxEnabled());
  const [isAmbientEnabled, setIsAmbientEnabled] = useState(soundManager.getAmbientEnabled());
  const [isHapticsEnabled, setIsHapticsEnabled] = useState(() => safeLocalStorage.getItem("crime_city_haptics") !== "false");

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

  const dispatchAction = (action: GameAction) => {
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
  };

  const {
    isOpponentConnected,
    opponentDisconnectedNotice,
    setOpponentDisconnectedNotice,
    isOpponentPermanentlyLeft,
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

  // Игровой таймер замирает на время серверных пауз (пауза хода / двойной дисконнект),
  // сохраняя накопленное время.
  const { getElapsedSeconds, setSecondsElapsed } = useGameTimerController({
    hasStartedEver,
    isIntroPhase,
    winner: gameState.winner,
    isPaused: isTurnTimerPaused || isDualDisconnectPaused,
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
    gameState,
    selectedInspectorChoiceId,
    showKillerRole,
    showDetectiveRole,
    showSpyP1Role,
    showSpyP2Role,
    isAIThinking,
  });

  const handleSelectInspectorRole = (chosenId: string) => {
    dispatchAction({
      type: "SET_INSPECTOR_ROLE",
      payload: { chosenId },
      senderId: "local",
      timestamp: Date.now(),
    } as any);
  };

  const handleStartNewGame = (
    modeId: GameModeType,
    opponent: OpponentType,
    playerRole: Role,
    playerCount: number = 3,
    targetTrophies: number = 3,
    maxTurns: number = 0,
    betAmount: number = 250
  ) => {
    matchResultRecordedRef.current = false;
    setMatchRatingInfo(null);
    soundManager.stopAmbient?.();
    soundManager.stopJingles?.();
    soundManager.play("confirm");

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
        opponent === "PVP" ? undefined : profile.nickname
      );
    }

    if (opponent === "ONLINE") {
      newState.matchPot = partyService.lastSyncedState?.matchPot ?? betAmount * 2;
      newState.matchBet = partyService.lastSyncedState?.matchBet ?? betAmount;
    }

    setActiveMode(modeId);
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
    setIsIntroPhase(opponent !== "ONLINE" || partyService.lastSyncedStatus !== "PLAYING");
    setIsLobbyOpen(false);
    setSecondsElapsed(0);
  };

  const handleResumeGame = () => {
    setIsPauseOpen(false);
    setIsLobbyOpen(false);
  };

  const handleExitToMenu = () => {
    soundManager.stopJingles?.();
    setIsPauseOpen(false);
    partyService.disconnect();
    safeSessionStorage.removeItem("mp_session");
    setOpponentDisconnectedNotice(false);
    if (isAndroidTv) {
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
        cleanUrl.searchParams.delete("clientType");
        cleanUrl.searchParams.delete("role");
        window.history.replaceState({}, "", cleanUrl.pathname || "/");
      } catch {}
    }
    if (isAndroidTv) {
      setTvPartyState("TV_HOME");
      setIsLobbyOpen(false);
      return;
    }
    setTvPartyState("NONE");
    setIsLobbyOpen(true);
  };

  const handleEmergencyDisconnectCancel = () => {
    soundManager.stopJingles?.();
    soundManager.stopTvAmbient?.();
    setIsTvDisconnected(false);
    setTvConnectionFailure(null);
    partyService.disconnect();
    try {
      if (tvRoomCode) {
        safeSessionStorage.setItem(
          "crime_city_last_room",
          JSON.stringify({
            roomCode: tvRoomCode,
            playerName: profile.nickname || "Агент",
            savedAt: Date.now(),
          })
        );
      }
      safeSessionStorage.removeItem("mp_session");
      safeSessionStorage.removeItem("tv_party_room");
      safeSessionStorage.removeItem("tv_controller_room");
      safeSessionStorage.removeItem("tv_controller_role");
      safeSessionStorage.removeItem("tv_controller_client_id");
      safeLocalStorage.removeItem("tv_session_party_state");
      safeLocalStorage.removeItem("tv_session_room_code");
      safeLocalStorage.removeItem("tv_controller_client_id");
    } catch {}
    setOpponentDisconnectedNotice(false);
    setTvRoomCode("");
    setTvMorseCode("");
    setTvPlayers({});
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.search = "";
        window.history.replaceState({}, "", url.pathname || "/");
      } catch {}
    }
    if (isAndroidTv) {
      setTvPartyState("TV_HOME");
      setIsLobbyOpen(false);
      return;
    }
    setTvPartyState("NONE");
    setIsLobbyOpen(true);
    exitToMenuMultiplayer();
  };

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
    handleStartNewGame,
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

  return (
    <MotionConfig reducedMotion="user">
    <BannerViewerProvider>
      <div className="fixed inset-0 w-full h-[100dvh] min-h-[100dvh] flex flex-col bg-background-main bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-background-panel via-background-main to-background-main overflow-hidden select-none">
        {/* Фоновые сферы скрыты на мобильных экранах (< 640px) для лёгкого рендеринга iOS WebKit. */}
        <div aria-hidden="true" className="hidden sm:block absolute inset-0 overflow-clip pointer-events-none">
          <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-blue-600/15 blur-3xl" />
          <div className="absolute top-1/3 -right-32 w-96 h-96 rounded-full bg-rose-600/[0.07] blur-3xl" />
          <div className="absolute -bottom-32 left-1/4 w-96 h-96 rounded-full bg-blue-600/10 blur-3xl" />
        </div>

        {showSplash && !isControllerMode && (
          <SplashScreen
            isTv={isAndroidTv || clientTypeParam === "TV_DISPLAY" || tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD"}
            autoDismissDelayMs={isAndroidTv || clientTypeParam === "TV_DISPLAY" || tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD" ? 2500 : undefined}
            onComplete={() => setShowSplash(false)}
          />
        )}

      <Suspense fallback={null}>
        <GameModalsContainer
          isQuestionCatalogOpen={isQuestionCatalogOpen}
        onCloseQuestionCatalog={() => setIsQuestionCatalogOpen(false)}
        onSelectDuelQuestion={handleSelectDuelQuestion}
        isCandidatesSheetOpen={isCandidatesSheetOpen}
        onCloseCandidatesSheet={() => setIsCandidatesSheetOpen(false)}
        duelHistory={gameState.duelHistory || []}
        playerRole={gameState.playerRole}
        onSelectCandidate={(id) => {
          setSelectedId(id);
          setIsAccuseModalOpen(true);
        }}
        isAccuseModalOpen={isAccuseModalOpen}
        selectedId={selectedId}
        accusedTargets={gameState.accusedTargets}
        currentTurn={gameState.currentTurn}
        onCloseAccuseModal={() => setIsAccuseModalOpen(false)}
        onConfirmDuelAccusation={handleConfirmDuelAccusation}
        isNotebookOpen={isNotebookOpen}
        onCloseNotebook={() => setIsNotebookOpen(false)}
        allCharacters={allChars}
        characterImages={characterImages}
        notebookSessionKey={
          gameState.opponent === "PVP"
            ? (gameState.sessionId || `pvp_${gameState.mode}_${gameState.board?.[0]?.[0]?.id || "match"}`)
            : (gameState.sessionId || gameState.roomId || "single_match")
        }
        notebookRole={
          gameState.opponent === "PVP"
            ? (gameState.mode === "SECRET_SERVICE" ? `spy_${gameState.activeSpyIndex ?? 0}` : gameState.currentTurn)
            : (gameState.playerRole || gameState.currentTurn)
        }
        toastMessage={toastMessage}
        onCloseToast={() => setToastMessage(null)}
        restartRequestedBy={gameState.restartRequestedBy || undefined}
        pendingRematchMode={gameState.pendingRematchMode}
        matchBet={gameState.matchBet || DEFAULT_BET}
        rematchTimer={rematchTimer}
        onAcceptRestart={acceptRestart}
        onRejectRestart={rejectRestart}
        onCancelWaitingRestart={() => {
          dispatchAction({ type: "REJECT_RESTART", senderId: "local" });
          setGameState((prev) => ({ ...prev, restartRequestedBy: undefined }));
        }}
        isOpponentDisconnectedNotice={Boolean(
          isOpponentPermanentlyLeft &&
          gameState.opponent === "ONLINE" &&
          (!gameState.winner || gameState.gameEndReason === "OPPONENT_ABANDONED")
        )}
        onExitToMenu={handleExitToMenu}
        isPauseOpen={isPauseOpen}
        onClosePause={() => setIsPauseOpen(false)}
        onResumeGame={() => setIsPauseOpen(false)}
        onOpenRules={() => openRules(gameState.mode)}
        onOpenDevPanel={import.meta.env.DEV ? () => setIsDevPanelOpen(true) : undefined}
        isRulesOpen={isRulesOpen}
        activeRulesTab={activeRulesTab}
        onCloseRules={closeRules}
        isSfxEnabled={isSfxEnabled}
        isAmbientEnabled={isAmbientEnabled}
        isHapticsEnabled={isHapticsEnabled}
        onToggleSfx={() => setIsSfxEnabled(soundManager.toggleSfx())}
        onToggleAmbient={() => setIsAmbientEnabled(soundManager.toggleAmbient())}
        onToggleHaptics={() => {
          const newVal = !isHapticsEnabled;
          setIsHapticsEnabled(newVal);
          safeLocalStorage.setItem("crime_city_haptics", newVal ? "true" : "false");
          if (newVal) triggerHaptic("medium");
        }}
        fullscreenCard={fullscreenImage}
        onCloseFullscreenCard={() => setFullscreenImage(null)}
        isDevPanelOpen={isDevPanelOpen}
        onCloseDevPanel={() => setIsDevPanelOpen(false)}
        onTogglePlayerRole={() => {
          setGameState((prev) => ({
            ...prev,
            playerRole: prev.playerRole === "KILLER" ? "DETECTIVE" : "KILLER",
            log: [...prev.log, `[DEV] Смена роли игрока на: ${prev.playerRole === "KILLER" ? "DETECTIVE" : "KILLER"}`],
          }));
        }}
        cash={profile.cash}
        onTriggerCluesWin={() => {
          setIsIntroPhase(false);
          setIsPauseOpen(false);
          setIsChoiceSheetMinimized(false);
          setGameState((prev) => ({
            ...prev,
            trophiesDetective: 4,
            winner: "DETECTIVE",
            log: [
              ...prev.log,
              "🔍 Найдена 4-я ключевая улика!",
              "🏆 Сыщик собрал все ключевые улики (4/4) и раскрыл дело! Победа Закона!",
            ],
          }));
        }}
        onForceWin={(winner, forcedMode) => {
          setIsIntroPhase(false);
          setIsPauseOpen(false);
          setIsChoiceSheetMinimized(false);
          setGameState((prev) => {
            const allCards = prev.board?.flat() || [];
            const killerId = prev.killerSecretId || allCards.find(c => c.isAlive)?.id || allCards[0]?.id || "c1";
            return {
              ...prev,
              mode: forcedMode || prev.mode,
              winner,
              killerSecretId: killerId,
              killerId,
              criminalId: killerId,
              log: [...prev.log, `[DEV] Принудительная победа: ${winner} (${forcedMode || prev.mode})`],
            };
          });
        }}
        onTriggerInspectorChoice={() => {
          setGameState((prev) => {
            const all = prev.board.flat();
            const choices = all.slice(0, 4).map((c) => c.id);
            return {
              ...prev,
              mode: "MANIAC_VS_OPERATIVE",
              currentTurn: "DETECTIVE",
              playerRole: "DETECTIVE",
              killCount: Math.max(prev.killCount, 1),
              inspectorChoices: choices,
              log: [...prev.log, "[DEV] Принудительный выбор личности Оперативника"],
            };
          });
          setIsChoiceSheetMinimized(false);
          setIsIntroPhase(false);
        }}
        onResetToMenu={handleExitToMenu}
        onAddCash={(amount) => {
          awardPrize(amount);
        }}
        onResetCash={() => {
          updateProfile({ cash: 0 });
        }}
        onToggleTurn={() => {
          setGameState((prev) => ({
            ...prev,
            currentTurn: prev.currentTurn === "KILLER" ? "DETECTIVE" : "KILLER",
            log: [...prev.log, "[DEV] Переключение очередности хода"],
          }));
        }}
        onAddKill={() => {
          setGameState((prev) => ({
            ...prev,
            killCount: prev.killCount + 1,
            log: [...prev.log, `[DEV] +1 Убийство (всего: ${prev.killCount + 1})`],
          }));
        }}
        onTriggerIntro={() => {
          setIsIntroPhase(true);
        }}
        onTriggerRestartRequest={() => {
          setGameState((prev) => ({
            ...prev,
            restartRequestedBy: prev.playerRole === "KILLER" ? "GUEST" : "HOST",
          }));
        }}
        onTriggerOpponentLeft={() => {
          setOpponentDisconnectedNotice(true);
        }}
        onTriggerDisguiseModal={() => {
          setGameState((prev) => ({ ...prev, disguisedNotification: { roleName: "Маньяк", newSecretId: prev.board[0][0].id } }));
        }}
        onTriggerCaughtSpyModal={() => {
          setGameState((prev) => ({ ...prev, justCaughtSpyId: prev.spies?.[0]?.id || "p1" }));
        }}
        onTriggerGameOver={() => {
          setGameState((prev) => ({ ...prev, winner: prev.winner || "KILLER" }));
        }}
        onClearSession={() => {
          safeSessionStorage.clear();
          safeLocalStorage.clear();
          window.location.reload();
        }}
      />
      </Suspense>

      {/* Неблокирующий баннер: пауза таймера/двойной дисконнект или краткий отказ действия */}
      <MatchStatusBanner
        isTurnTimerPaused={isTurnTimerPaused}
        turnTimerRemainingMs={turnTimerRemainingMs}
        isDualDisconnectPaused={isDualDisconnectPaused}
        dualDisconnectGraceMs={dualDisconnectGraceMs}
        rejectMessage={isControllerMode ? null : actionRejectedMessage}
        onDismissReject={clearActionRejected}
      />

      {/* Финальный экран аннулированного матча: нейтральный, без победы/поражения */}
      <ServerMessageModal
        isOpen={isMatchAnnulled}
        variant="final"
        title="Матч аннулирован"
        message={matchAnnulledMessage || "Матч аннулирован. Результат не засчитан."}
        hint="Рейтинг и награды за этот матч не начислены."
        primaryLabel="В главное меню"
        onPrimary={handleExitToMenu}
      />

      {/* Рассинхронизация состояния с сервером */}
      <ServerMessageModal
        isOpen={Boolean(syncErrorMessage)}
        variant="warning"
        title="Рассинхронизация"
        message={syncErrorMessage || ""}
        hint="Переподключение восстановит актуальное состояние доски и таймеров."
        primaryLabel="Переподключиться"
        onPrimary={() => {
          reconnectToRoom();
          clearSyncError();
        }}
        secondaryLabel="Продолжить"
        onSecondary={clearSyncError}
      />

      {/* Сессия замещена новой вкладкой: автопереподключение остановлено, доска недоступна */}
      <ServerMessageModal
        isOpen={Boolean(sessionSupersededMessage)}
        variant="warning"
        title="Сессия открыта в другой вкладке"
        message={sessionSupersededMessage || ""}
        hint="Управление игрой перешло в другое окно. Вернитесь в главное меню, чтобы начать заново."
        primaryLabel="В главное меню"
        onPrimary={handleExitToMenu}
      />

      {/* Анимированный Liquid-фон для всех игровых экранов и режимов (вне Главного меню) */}
      {!isLobbyOpen && <LiquidBackground />}

      <div 
        className="w-full max-w-full mx-auto h-full relative flex flex-col overflow-hidden"
      >
        <AnimatePresence initial={false}>
        {isLobbyOpen && !isAndroidTv ? (
          <motion.div
            key="main-menu"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={SCREEN_TRANSITION}
            className="absolute inset-0 w-full h-full flex flex-col min-h-0 overflow-hidden neo-screen-stage"
          >
            <TutorialRewardContext.Provider value={{ profileId: profile.id, claim: claimTutorialReward }}>
            <MainMenu
              allowRoomResume={tvPartyState === "NONE" && !isControllerMode}
              onStartTvParty={(role = "TV_DISPLAY") => {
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
              }}
              profile={profile}
              onUpdateProfile={updateProfile}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onStartGame={handleStartNewGame}
              hasActiveGame={Boolean(!gameState.winner && hasStartedEver && gameState.board?.length >= 5 && gameState.log?.length > 2)}
              onResumeGame={handleResumeGame}
              onOpenRules={() => openRules()}
              onOpenDevPanel={import.meta.env.DEV ? () => setIsDevPanelOpen(true) : undefined}
            />
            </TutorialRewardContext.Provider>
          </motion.div>
        ) : !isIntroPhase && hasStartedEver && gameState.opponent !== undefined ? (
          <motion.div
            key={`game-${gameState.mode}`}
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={SCREEN_TRANSITION}
            className="absolute inset-0 w-full h-full flex flex-col min-h-0 overflow-hidden neo-screen-stage"
          >
            <div className="w-full max-w-7xl mx-auto h-full flex flex-col min-h-0 overflow-hidden">
              {gameState.mode === "LINE_UP" ? (
                <Suspense fallback={<ScreenFallback />}>
                  <DuelScreen
                    onBackToMenu={handleExitToMenu}
                    gameState={gameState}
                    readOnly={tvPartyState === "TV_BOARD"}
                    turnClock={turnClock}
                    isTurnTimerPaused={isTurnTimerPaused || isDualDisconnectPaused}
                    onRematch={() => gameState.opponent === "ONLINE"
                      ? requestRematch("SAME")
                      : handleStartNewGame("LINE_UP", gameState.opponent, gameState.playerRole)}
                    onDispatchAction={dispatchAction}
                  />
                </Suspense>
              ) : (
                <Suspense fallback={<ScreenFallback />}>
                  <GameScreen
                  gameState={gameState}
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
                  onOpenRules={() => openRules(gameState.mode)}
                  isOpponentConnected={isOpponentConnected}
                  opponentDisconnectedNotice={isOpponentConnected === false ? (opponentDisconnectedNotice || "Соперник переподключается... (ожидание)") : false}
                  isInspectorPending={isInspectorPending}
                  onConfirmTurnReady={() => dispatchAction({ type: "CONFIRM_TURN_READY" })}
                  />
                </Suspense>
              )}
            </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        {tvPartyState === "NONE" && (
          <Suspense fallback={null}>
            <GameLifecycleModals
            gameState={gameState}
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
                  targetHostName={targetRoomParam ? "ТВ-Экран" : undefined}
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
                  myNickname={profile.nickname || "Агент"}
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
                  gameState={gameState}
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
            transition={TV_SCREEN_TRANSITION}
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
            transition={TV_SCREEN_TRANSITION}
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
                hideExit={isAndroidTv}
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
            transition={TV_SCREEN_TRANSITION}
            className="fixed inset-0 z-50 h-[100dvh] min-h-[100dvh] bg-background-main overflow-hidden neo-screen-stage"
          >
            <Suspense fallback={<ScreenFallback />}>
              <TvBoardView
                gameState={gameState}
                turnDeadline={isTvDisconnected ? null : tvTurnDeadline}
                selectedLine={tvLinePreview}
                hideExit={false}
                isAIThinking={isAIThinking}
                roomCode={tvRoomCode}
                morseCode={tvMorseCode}
                players={tvPlayers}
                disconnectedPlayer={tvDisconnectedPlayer}
                onExit={handleExitTvParty}
                onExitToLobby={() => {
                  soundManager.stopJingles?.();
                  partyService.sendAction({ type: "TV_EXIT_TO_LOBBY" });
                }}
                onRestart={(roleAction = "SWAP") => {
                  soundManager.stopJingles?.();
                  setTvLinePreview(null);
                  partyService.sendAction({
                    type: "TV_CONFIRM_RESTART",
                    payload: { roleAction },
                  });
                }}
              />
            </Suspense>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Защита OLED-экранов от выгорания */}
      <Suspense fallback={null}>
        <TvScreensaver isIdle={isOledIdle} onDismiss={resetOledTimer} />
      </Suspense>

      {/* Оверлей разрыва сетевого соединения (PartyKit) */}
      <Suspense fallback={null}>
        <TvNetworkDisconnectModal
          isOpen={isTvDisconnected || isControllerReconnecting}
          attempt={tvReconnectAttempt}
          maxAttempts={GAME_CONFIG.NETWORK.RECONNECT.MAX_ATTEMPTS}
          failureMessage={tvConnectionFailure}
          isController={isControllerReconnecting}
          onCancel={isControllerReconnecting ? () => handleLeaveControllerLobby() : handleEmergencyDisconnectCancel}
        />
      </Suspense>

      {/* Всплывающее уведомление о получении достижения */}
      <AchievementToast
        achievement={latestUnlockedAchievement}
        onClose={clearLatestUnlockedAchievement}
        obscured={isLiveTvMatch || isTvDisconnected || (isTvPartyActive && Boolean(tvDisconnectedPlayer))}
      />

      {/* Уведомление об обновлении Service Worker (PWA) */}
      <PwaUpdateToast
        autoUpdateWhenIdle={isLobbyOpen && tvPartyState === "NONE" && !hasStartedEver}
      />
    </div>
  </BannerViewerProvider>
  </MotionConfig>
  );
}
