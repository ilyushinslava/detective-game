import { useTranslation } from "../i18n/context";
import { useEffect, useMemo, useRef, useState } from "react";
import { TIMINGS, TURN_GRACE_PERIOD_SECONDS } from "../constants/gameRules";
import type { GameModeType, GameState, Role, ShiftPayload } from "../types/game";
import { initializeGateway, forgetRoomGateway } from "../config/gatewaySession";
import { partyService } from "../utils/partyPeer";
import { safeLocalStorage, safeSessionStorage } from "../utils/storage";
import {
  addDisconnectedPlayer,
  getPrimaryDisconnectedPlayer,
  removeReconnectedPlayer,
  syncDisconnectedPlayersFromRoomStatus,
  type TvDisconnectedPlayersMap,
} from "../utils/tvDisconnectState";
import { useIdleTimer } from "./useIdleTimer";

export type TvPartyState = "NONE" | "TV_HOME" | "TV_LOBBY" | "TV_BOARD" | "CONTROLLER";

const TV_SESSION_TTL_MS = 10 * 60 * 1000;
const TV_SESSION_SAVED_AT_KEY = "tv_session_saved_at";

export function clearStoredTvPartySession(): void {
  try {
    safeLocalStorage.removeItem("tv_session_party_state");
    safeLocalStorage.removeItem("tv_session_room_code");
    safeLocalStorage.removeItem(TV_SESSION_SAVED_AT_KEY);
  } catch {}
}

export function readStoredTvPartySession(): { state: TvPartyState; roomCode: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const savedState = safeLocalStorage.getItem("tv_session_party_state") as TvPartyState | null;
    const savedRoom = safeLocalStorage.getItem("tv_session_room_code");
    if (!savedState || !savedRoom) return null;
    const savedAtRaw = safeLocalStorage.getItem(TV_SESSION_SAVED_AT_KEY);
    const savedAt = savedAtRaw ? Number(savedAtRaw) : NaN;
    if (!Number.isFinite(savedAt) || Date.now() - savedAt > TV_SESSION_TTL_MS) {
      clearStoredTvPartySession();
      return null;
    }
    return { state: savedState, roomCode: savedRoom };
  } catch {
    return null;
  }
}

interface UseTvPartySessionParams {
  isAndroidTv: boolean;
  clientTypeParam: string | undefined;
  roomParam: string | null;
  targetRoomParam: string | null;
  onClearUrlParams?: () => void;
  profileNickname: string;
  gameWinner: GameState["winner"];
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  setIsIntroPhase: React.Dispatch<React.SetStateAction<boolean>>;
  setIsLobbyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  clearLatestUnlockedAchievement: () => void;
  onCleanupMultiplayerRef: React.MutableRefObject<() => void>;
}

export function useTvPartySession({
  isAndroidTv,
  clientTypeParam,
  roomParam,
  targetRoomParam,
  onClearUrlParams,
  profileNickname,
  gameWinner,
  setGameState,
  setIsIntroPhase,
  setIsLobbyOpen,
  clearLatestUnlockedAchievement,
  onCleanupMultiplayerRef,
}: UseTvPartySessionParams) {
  const { t: { gameplay: g } } = useTranslation();
  const [activeClientType, setActiveClientType] = useState<string | undefined>(clientTypeParam);
  const [activeRoomParam, setActiveRoomParam] = useState<string | null>(roomParam);
  const [activeTargetRoomParam, setActiveTargetRoomParam] = useState<string | null>(targetRoomParam);

  useEffect(() => {
    setActiveClientType(clientTypeParam);
  }, [clientTypeParam]);

  useEffect(() => {
    setActiveRoomParam(roomParam);
  }, [roomParam]);

  useEffect(() => {
    setActiveTargetRoomParam(targetRoomParam);
  }, [targetRoomParam]);
  const [tvRoomCode, setTvRoomCode] = useState<string>(() => {
    if (targetRoomParam) return targetRoomParam;
    if (roomParam && (clientTypeParam === "CONTROLLER" || clientTypeParam === "TV_DISPLAY")) {
      return roomParam;
    }
    const stored = readStoredTvPartySession();
    if (stored && (isAndroidTv || stored.state === "CONTROLLER" || clientTypeParam === "TV_DISPLAY")) {
      return stored.roomCode;
    }
    return "";
  });

  const [tvMorseCode, setTvMorseCode] = useState<string>("");
  const [tvPartyState, setTvPartyState] = useState<TvPartyState>(() => {
    if (clientTypeParam === "CONTROLLER" || targetRoomParam) return "CONTROLLER";
    if (clientTypeParam === "TV_DISPLAY") return "TV_LOBBY";
    const stored = readStoredTvPartySession();
    if (stored) {
      if (stored.state === "CONTROLLER") return "CONTROLLER";
      if ((stored.state === "TV_LOBBY" || stored.state === "TV_BOARD") && (isAndroidTv || clientTypeParam === "TV_DISPLAY")) {
        return "TV_LOBBY";
      }
    }
    if (isAndroidTv) return "TV_HOME";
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
  const [controllerConnectNotice, setControllerConnectNotice] = useState<string | null>(null);
  const [isTvHostReconnecting, setIsTvHostReconnecting] = useState(false);
  const [isControllerReconnecting, setIsControllerReconnecting] = useState(false);
  const [tvDisconnectedPlayers, setTvDisconnectedPlayers] = useState<TvDisconnectedPlayersMap>({});
  const tvDisconnectedPlayer = useMemo(
    () => getPrimaryDisconnectedPlayer(tvDisconnectedPlayers),
    [tvDisconnectedPlayers]
  );

  // Отслеживание разрыва сетевого соединения (PartyKit)
  const [isTvDisconnected, setIsTvDisconnected] = useState(false);
  const [isTvOffline, setIsTvOffline] = useState(false);
  const [tvDiagnostic, setTvDiagnostic] = useState<string | null>(null);
  const [tvRetrying, setTvRetrying] = useState(false);
  const retryRef = useRef<(() => Promise<void>) | null>(null);
  const [tvReconnectAttempt, setTvReconnectAttempt] = useState(1);
  const [tvConnectionFailure, setTvConnectionFailure] = useState<string | null>(null);

  const isControllerMode = useMemo(() => {
    if (tvPartyState === "CONTROLLER") return true;
    if (tvPartyState === "TV_HOME" || tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD") return false;
    if (activeClientType === "CONTROLLER" || Boolean(activeTargetRoomParam)) return true;
    return false;
  }, [tvPartyState, activeClientType, activeTargetRoomParam]);

  const clearClientUrlState = () => {
    setActiveClientType(undefined);
    setActiveRoomParam(null);
    setActiveTargetRoomParam(null);
    onClearUrlParams?.();
  };

  const confirmedRoomRef = useRef<string | null>(null);

  const persistConfirmedLastRoom = (code: string) => {
    if (!code || typeof window === "undefined") return;
    confirmedRoomRef.current = code;
    try {
      safeSessionStorage.setItem(
        "crime_city_last_room",
        JSON.stringify({
          roomCode: code,
          playerName: profileNickname || g.agent,
          savedAt: Date.now(),
        })
      );
    } catch {}
  };

  const handleLeaveControllerLobby = (notice?: string, options?: { invalidateRoom?: boolean }) => {
    const shouldKeepLastRoom =
      Boolean(tvRoomCode) &&
      !options?.invalidateRoom &&
      confirmedRoomRef.current === tvRoomCode;
    confirmedRoomRef.current = null;
    try {
      if (shouldKeepLastRoom) {
        safeSessionStorage.setItem(
          "crime_city_last_room",
          JSON.stringify({
            roomCode: tvRoomCode,
            playerName: profileNickname || g.agent,
            savedAt: Date.now(),
          })
        );
      } else {
        safeSessionStorage.removeItem("crime_city_last_room");
      }
    } catch {}
    try {
      clearStoredTvPartySession();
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
    clearClientUrlState();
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
        clearStoredTvPartySession();
      } else {
        safeLocalStorage.setItem("tv_session_party_state", tvPartyState);
        safeLocalStorage.setItem("tv_session_room_code", tvRoomCode);
        safeLocalStorage.setItem(TV_SESSION_SAVED_AT_KEY, String(Date.now()));
      }
    } catch {}
  }, [tvPartyState, tvRoomCode]);

  // Защита OLED-экранов от выгорания (таймер простоя 5 минут)
  const { isIdle: isOledIdle, resetTimer: resetOledTimer } = useIdleTimer({
    timeoutMs: TIMINGS.OLED_IDLE_TIMEOUT_MS,
    enabled: isAndroidTv || tvPartyState !== "NONE",
  });

  useEffect(() => {
    if ((activeClientType === "CONTROLLER" || tvPartyState === "CONTROLLER") && tvRoomCode) {
      let controllerClientId = typeof window !== "undefined" ? safeLocalStorage.getItem("tv_controller_client_id") : null;
      if (!controllerClientId && typeof window !== "undefined") {
        controllerClientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        safeLocalStorage.setItem("tv_controller_client_id", controllerClientId);
      }
      if (typeof window !== "undefined") {
        safeSessionStorage.setItem("tv_controller_room", tvRoomCode);
      }
      const unsubRoomStatus = partyService.subscribe("roomStatus", (data: any) => {
        if (data?.hasTvDisplay !== false) {
          persistConfirmedLastRoom(tvRoomCode);
        }
        if (data?.status) {
          const prevStatus = controllerRoomStatusRef.current;
          controllerRoomStatusRef.current = data.status;
          setControllerRoomStatus(data.status);
          if (data.status === "PLAYING" && prevStatus !== "PLAYING") {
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
          handleLeaveControllerLobby(g.tvHostDisconnected, { invalidateRoom: true });
        }
      });

      const unsubAction = partyService.subscribe("action", (action: any) => {
        if (action?.type === "TV_DISCONNECTED") {
          if (controllerRoomStatusRef.current !== "PLAYING") {
            console.warn("[Controller] TV host disconnected event received");
            handleLeaveControllerLobby(g.tvHostDisconnected, { invalidateRoom: true });
          }
        } else if (action?.type === "ERROR") {
          const notices: Record<string, string> = {
            ROOM_NOT_FOUND: g.roomNotFoundCheckTheInvitationCode,
            ROOM_FULL: g.roomFullTryAgainWhenASpot,
            ROOM_IN_PROGRESS: g.matchAlreadyStartedWaitForTheLobby,
            TV_LOBBY_UNAVAILABLE: g.tvReconnectingTryAgainOnceItS,
            TV_LOBBY_CLOSED: g.tvHostDisconnectedJoinWithANew,
            UNAUTHORIZED_SESSION: g.sessionExpiredRejoinUsingTheTvInvitation,
            SESSION_CONFLICT: g.rejoinUsingTheTvInvitation,
          };
          const errorCode = action.message ?? action.error;
          if (errorCode === "ROOM_NOT_FOUND") {
            clearStoredTvPartySession();
          }
          const notice = notices[errorCode];
          if (typeof notice === "string") handleLeaveControllerLobby(notice, { invalidateRoom: true });
        }
      });

      const unsubConn = partyService.subscribe("connectionStateChange", (state: { isConnected: boolean; isReconnecting: boolean; attempt: number; maxAttempts: number }) => {
        if (controllerRoomStatusRef.current === "PLAYING" || controllerRoomStatusRef.current === "FINISHED") return;
        if (state.isReconnecting) {
          setIsControllerReconnecting(true);
          setTvReconnectAttempt(state.attempt);
        } else if (!state.isConnected && state.attempt >= state.maxAttempts) {
          handleLeaveControllerLobby(g.serverUnavailableCheckYourConnectionAndTry);
        }
      });

      const unsubSyncState = partyService.subscribe("syncState", (state: any, role?: Role, status?: string) => {
        persistConfirmedLastRoom(tvRoomCode);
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
          const prevStatus = controllerRoomStatusRef.current;
          controllerRoomStatusRef.current = status;
          setControllerRoomStatus(status);
          if (status === "PLAYING" && prevStatus !== "PLAYING") {
            setIsIntroPhase(true);
          }
        }
      });

      partyService.connect(tvRoomCode, profileNickname || g.agent, false, "MANIAC_VS_OPERATIVE", controllerClientId || undefined, "CONTROLLER");

      return () => {
        unsubRoomStatus();
        unsubAction();
        unsubSyncState();
        unsubConn();
      };
    }
  }, [activeClientType, tvPartyState, tvRoomCode]);

  const isTvPartyActive = tvPartyState === "TV_LOBBY" || tvPartyState === "TV_BOARD";
  const [tvTurnDeadline, setTvTurnDeadline] = useState<number | null>(null);
  const isLiveTvMatch = tvPartyState === "TV_BOARD" && !gameWinner;

  useEffect(() => {
    if (isLiveTvMatch) clearLatestUnlockedAchievement();
  }, [isLiveTvMatch, clearLatestUnlockedAchievement]);

  useEffect(() => {
    if (!isTvPartyActive || !tvRoomCode) return;

    setTvMorseCode("");
    setTvConnectionFailure(null);
    setIsTvDisconnected(false);
    setIsTvOffline(false);
    setTvDiagnostic(null);
    setTvRetrying(false);
    let retrying = false;
    const finishRetry = () => {
      retrying = false;
      setTvRetrying(false);
    };
    let failed = false;
    let awaitingCode = true;
    const stopWaiting = () => {
      awaitingCode = false;
      clearTimeout(codeTimer);
    };
    const fail = (message: string, preserveCredentials = false) => {
      if (failed) return;
      failed = true;
      finishRetry();
      stopWaiting();
      if (!preserveCredentials) {
        partyService.disconnect();
      }
      setIsTvDisconnected(true);
      setTvConnectionFailure(message);
    };
    const gatewayFailure = (preserveCredentials = false) => fail(
      g.gatewayUnavailableReconnectChooseAnotherGatewayGateway,
      preserveCredentials
    );
    const missingCode = () => {
      setTvDiagnostic(previous => previous ?? "Morse timeout");
      fail(g.noMorseCodeReceivedReturnToThe);
    };
    const unsubDiagnostic = partyService.subscribe("tvNetworkFailure", (reason: string) => {
      setTvDiagnostic(reason);
      finishRetry();
    });
    // Открытый сокет с PONG ещё не подтверждает выдачу кода комнаты.
    let codeTimer = setTimeout(missingCode, 15_000);
    const unsubWaking = partyService.subscribe("gatewayWaking", (waking: boolean) => {
      if (waking && awaitingCode) {
        clearTimeout(codeTimer);
        codeTimer = setTimeout(missingCode, 65_000);
      }
    });
    const unsubError = partyService.subscribe("error", (error: { message: string }) => {
      if (error.message === "GATEWAY_UNAVAILABLE") gatewayFailure(!awaitingCode);
    });

    const unsubConn = partyService.subscribe("connectionStateChange", (st: any) => {
      if (st.isConnected) {
        finishRetry();
        setTvDiagnostic(null);
        failed = false;
        setIsTvOffline(false);
        setIsTvDisconnected(false);
        setTvConnectionFailure(null);
        return;
      }
      if (st.isOffline) {
        // При коротком обрыве Wi-Fi на ТВ сохраняем креденшалы и предлагаем переподключиться.
        clearTimeout(codeTimer);
        finishRetry();
        setTvDiagnostic(previous => previous ?? "Offline");
        setIsTvOffline(true);
        setIsTvDisconnected(true);
        setTvConnectionFailure(g.noWiFiConnectionCheckYourNetwork);
        return;
      }
      setIsTvOffline(false);
      if (st.isReconnecting) {
        failed = false;
        setTvConnectionFailure(null);
        setIsTvDisconnected(true);
        setTvReconnectAttempt(st.attempt || 1);
      } else if (!st.isConnected && st.attempt >= st.maxAttempts) {
        gatewayFailure(true);
      }
    });

    const unsubRoomStatus = partyService.subscribe("roomStatus", (data: any) => {
      failed = false;
      finishRetry();
      setTvDiagnostic(null);
      setIsTvDisconnected(false);
      setIsTvOffline(false);
      setTvConnectionFailure(null);
      if (data?.players) {
        setTvPlayers(data.players);
        setTvDisconnectedPlayers((prev) => syncDisconnectedPlayersFromRoomStatus(prev, data.players));
      }
      if (typeof data?.morseCode === "string" && /^[.-]{7}$/.test(data.morseCode.trim())) {
        stopWaiting();
        setTvMorseCode(data.morseCode.trim());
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
      failed = false;
      finishRetry();
      setTvDiagnostic(null);
      setIsTvDisconnected(false);
      setIsTvOffline(false);
      setTvConnectionFailure(null);
      if (state) {
        setTvLinePreview(null);
        const clock = state.tvClock;
        setTvTurnDeadline(clock && !clock.paused ? Date.now() + clock.remainingMs : null);
        setGameState(state);
        if (status === "PLAYING" || status === "FINISHED") {
          stopWaiting();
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
        if ((action.message ?? action.error) === "ROOM_NOT_FOUND") {
          clearStoredTvPartySession();
        }
        fail(g.couldnTOpenTvSessionReturnTo);
      } else if (action?.type === "TURN_TIMER_PAUSED" || action?.type === "TURN_TIMER_RESUMED") {
        setTvTurnDeadline(action.type === "TURN_TIMER_PAUSED" ? null : Date.now() + action.remainingMs);
      } else if (action?.type === "LINE_PREVIEW") {
        setTvLinePreview(action.payload?.line ?? null);
      } else if (action?.type === "PREVIEW_SHIFT") {
        setTvLinePreview(action.payload ?? null);
      } else if (action?.type === "ACTION_REJECTED") {
        setTvLinePreview(null);
      } else if (action?.type === "PLAYER_DISCONNECTED") {
        setTvLinePreview(null);
        setTvDisconnectedPlayers((prev) =>
          addDisconnectedPlayer(prev, {
            nickname: action.nickname,
            clientId: action.clientId,
            graceTimeoutSec: action.graceTimeoutSec || TURN_GRACE_PERIOD_SECONDS,
          })
        );
      } else if (action?.type === "PLAYER_RECONNECTED") {
        setTvDisconnectedPlayers((prev) => removeReconnectedPlayer(prev, action));
      } else if (action?.type === "TV_EXIT_TO_LOBBY") {
        setTvLobbyRound((round) => round + 1);
        setTvLinePreview(null);
        setTvDisconnectedPlayers({});
        setTvPartyState((prev) => (prev === "TV_BOARD" ? "TV_LOBBY" : prev));
        setControllerRoomStatus("WAITING");
      }
    });

    const connectHost = () => partyService.connect(
      tvRoomCode, "TV_HOST", true, tvSelectedMode, "tv_" + tvRoomCode, "TV_DISPLAY"
    );
    const retry = async () => {
      if (retrying) return;
      if (partyService.sessionSuperseded) {
        setTvDiagnostic("SESSION_SUPERSEDED");
        setTvConnectionFailure(g.sessionOpenedInAnotherTab);
        return;
      }
      retrying = true;
      failed = false;
      stopWaiting();
      setTvRetrying(true);
      setTvDiagnostic(null);
      setTvConnectionFailure(null);
      setIsTvOffline(false);
      setTvReconnectAttempt(1);
      partyService.pauseForTvRetry();
      try {
        await initializeGateway();
      } catch {
        if (retryRef.current !== retry) return;
        setTvDiagnostic("DNS/fetch error");
        gatewayFailure(true);
        return;
      }
      if (retryRef.current !== retry) return;
      awaitingCode = true;
      codeTimer = setTimeout(missingCode, 15_000);
      if (partyService.roomCode === tvRoomCode) partyService.retryConnection();
      else connectHost();
    };
    retryRef.current = retry;
    connectHost();
    return () => {
      clearTimeout(codeTimer);
      retryRef.current = null;
      unsubDiagnostic();
      unsubError();
      unsubWaking();
      unsubConn();
      unsubRoomStatus();
      unsubSyncState();
      unsubAction();
    };
  }, [isTvPartyActive, tvRoomCode]);

  const handleTvReconnect = () => retryRef.current?.();

  const handleEmergencyDisconnectCancel = () => {
    retryRef.current = null;
    setTvRetrying(false);
    setTvDiagnostic(null);
    setTvReconnectAttempt(1);
    setTvReadyClients(new Set());
    setTvDisconnectedPlayers({});
    setTvLinePreview(null);
    setTvTurnDeadline(null);
    setControllerRoomStatus("WAITING");
    setIsTvPassAndPlay(false);
    onCleanupMultiplayerRef.current();
    setIsTvDisconnected(false);
    setIsTvOffline(false);
    setTvConnectionFailure(null);
    partyService.disconnect();
    const isTvLocked = isAndroidTv || clientTypeParam === "TV_DISPLAY" || activeClientType === "TV_DISPLAY";
    if (isTvLocked) {
      forgetRoomGateway();
      if (tvRoomCode) safeSessionStorage.removeItem("crime_city_auth_" + tvRoomCode);
    }
    try {
      if (!isTvLocked && tvRoomCode && confirmedRoomRef.current === tvRoomCode) {
        safeSessionStorage.setItem(
          "crime_city_last_room",
          JSON.stringify({
            roomCode: tvRoomCode,
            playerName: profileNickname || g.agent,
            savedAt: Date.now(),
          })
        );
      } else {
        safeSessionStorage.removeItem("crime_city_last_room");
      }
      confirmedRoomRef.current = null;
      safeSessionStorage.removeItem("mp_session");
      safeSessionStorage.removeItem("tv_party_room");
      safeSessionStorage.removeItem("tv_controller_room");
      safeSessionStorage.removeItem("tv_controller_role");
      safeSessionStorage.removeItem("tv_controller_client_id");
      clearStoredTvPartySession();
      safeLocalStorage.removeItem("tv_controller_client_id");
    } catch {}
    setTvRoomCode("");
    setTvMorseCode("");
    setTvPlayers({});
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        if (isTvLocked) {
          url.searchParams.delete("room");
          url.searchParams.delete("targetRoom");
          url.searchParams.delete("role");
          url.searchParams.delete("session");
          url.searchParams.delete("gateway");
          if (clientTypeParam === "TV_DISPLAY" || activeClientType === "TV_DISPLAY") {
            url.searchParams.set("clientType", "TV_DISPLAY");
          }
          window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        } else {
          url.search = "";
          window.history.replaceState({}, "", url.pathname || "/");
        }
      } catch {}
    }
    if (isTvLocked) {
      setActiveRoomParam(null);
      setActiveTargetRoomParam(null);
      setTvPartyState("TV_HOME");
      setIsLobbyOpen(false);
      return;
    }
    clearClientUrlState();
    setTvPartyState("NONE");
    setIsLobbyOpen(true);
  };

  return {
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
  };
}
