import { useTranslation } from "../i18n/context";
import { useEffect, useState, useRef } from "react";
import type { GameState, GameModeType, Role } from "../types/game";
import type { UserProfile } from "../types/profile";
import { gameTimerService } from "../hooks/useGameTimer";
import { partyService } from "./partyPeer";

function isValidSyncedGameState(candidate: unknown): candidate is GameState {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return false;
  }
  const s = candidate as Record<string, unknown>;
  if (!Array.isArray(s.board) || !s.board.every((row) => Array.isArray(row))) {
    return false;
  }
  if (s.mode !== undefined && typeof s.mode !== "string") {
    return false;
  }
  if (s.currentTurn !== undefined && typeof s.currentTurn !== "string") {
    return false;
  }
  return true;
}
import { createInitialState } from "./gameLogic";
import { triggerHaptic } from "./haptics";
import { soundManager } from "./audio";
import {
  getMatchAnnulledMessage,
  getServerRejectReasonText,
  getSyncErrorMessage,
  isActionRejectReason,
} from "./serverEvents";
import { safeLocalStorage, safeSessionStorage } from "./storage";

/** Сколько миллисекунд показывается неблокирующая плашка об отказе действия. */
const ACTION_REJECT_NOTICE_MS = 5000;

interface UseMultiplayerParams {
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  profile: UserProfile;
  setActiveMode: React.Dispatch<React.SetStateAction<GameModeType>>;
  setIsLobbyOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setHasStartedEver: React.Dispatch<React.SetStateAction<boolean>>;
  setIsIntroPhase: React.Dispatch<React.SetStateAction<boolean>>;
  setToastMessage: React.Dispatch<React.SetStateAction<string | null>>;
  dispatchAction: (action: any) => void;
  matchResultRecordedRef: React.MutableRefObject<boolean>;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedInspectorChoiceId: React.Dispatch<React.SetStateAction<string | null>>;
  setErrorCardId?: React.Dispatch<React.SetStateAction<string | null>>;
  setIsPauseOpen: React.Dispatch<React.SetStateAction<boolean>>;
  /**
   * Основной экран (десктоп-онлайн): именно он проигрывает звук отказа.
   * Мобильный контроллер и ТВ реагируют на отказ инлайн, поэтому им звук не дублируем.
   */
  isPrimaryDisplay?: boolean;
}

function createTurnClock() {
  let remaining: number | null = null;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => remaining,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setRemaining(ms: number | null) {
      if (remaining === ms) return;
      remaining = ms;
      listeners.forEach(listener => listener());
    },
  };
}

export type TurnClock = Pick<ReturnType<typeof createTurnClock>, "subscribe" | "getSnapshot">;

export function useMultiplayer({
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
  isPrimaryDisplay = true,
}: UseMultiplayerParams) {
  const { t: { gameplay: g }, lang } = useTranslation();
  const [isOpponentConnected, setIsOpponentConnected] = useState(true);
  const [opponentDisconnectedNotice, setOpponentDisconnectedNotice] = useState<boolean | string>(false);
  const [isOpponentPermanentlyLeft, setIsOpponentPermanentlyLeft] = useState(false);
  const [isLocalOffline, setIsLocalOffline] = useState(
    () => typeof navigator !== "undefined" && navigator.onLine === false
  );
  const [isLocalReconnecting, setIsLocalReconnecting] = useState(false);
  const [localReconnectAttempt, setLocalReconnectAttempt] = useState(0);
  const [localReconnectExhausted, setLocalReconnectExhausted] = useState(false);
  const [rematchTimer, setRematchTimer] = useState(15);
  const rematchIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // --- Серверные события (пауза таймера, двойной дисконнект, аннулирование, ошибки) ---
  const [isTurnTimerPaused, setIsTurnTimerPaused] = useState(false);
  const [turnClock] = useState(createTurnClock);
  const [isDualDisconnectPaused, setIsDualDisconnectPaused] = useState(false);
  const [dualDisconnectGraceMs, setDualDisconnectGraceMs] = useState<number | null>(null);
  const [isMatchAnnulled, setIsMatchAnnulled] = useState(false);
  const [matchAnnulledMessage, setMatchAnnulledMessage] = useState<string | null>(null);
  const [syncErrorMessage, setSyncErrorMessage] = useState<string | null>(null);
  const [actionRejectedMessage, setActionRejectedMessage] = useState<string | null>(null);
  const [actionRejectedReason, setActionRejectedReason] = useState<string | null>(null);
  /** Сессия замещена новой вкладкой: показываем блокирующее сообщение без реконнекта. */
  const [sessionSupersededMessage, setSessionSupersededMessage] = useState<string | null>(null);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorCardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const matchAnnulledRef = useRef(false);
  const sessionSupersededRef = useRef(false);
  const [turnDeadline, setTurnDeadline] = useState<number | null>(null);
  const syncTurnClock = (remainingMs: number, paused: boolean) => {
    const ms = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : null;
    setIsTurnTimerPaused(paused);
    turnClock.setRemaining(ms);
    setTurnDeadline(paused || ms === null ? null : Date.now() + ms);
  };
  const lastPhase = useRef<string>();
  const prevRoomReadyNotifiedRef = useRef(false);
  const prevSyncedAudioStateRef = useRef<{
    lastShiftJson: string | null;
    killCount: number;
    trophiesKiller: number;
    logLength: number;
  } | null>(null);

  const stopRematchTimer = () => {
    if (rematchIntervalRef.current !== null) {
      clearInterval(rematchIntervalRef.current);
      rematchIntervalRef.current = null;
    }
  };

  const resetMatchFeedback = () => {
    stopRematchTimer();
    setRematchTimer(15);
    prevSyncedAudioStateRef.current = null;
    setIsOpponentConnected(true);
    setOpponentDisconnectedNotice(false);
    setIsOpponentPermanentlyLeft(false);
    setIsLocalOffline(typeof navigator !== "undefined" && navigator.onLine === false);
    setIsLocalReconnecting(false);
    setLocalReconnectAttempt(0);
    setLocalReconnectExhausted(false);
    setIsTurnTimerPaused(false);
    turnClock.setRemaining(null);
    setTurnDeadline(null);
    setIsDualDisconnectPaused(false);
    setDualDisconnectGraceMs(null);
    setSyncErrorMessage(null);
    clearActionRejected();
    setErrorCardId?.(null);
    setSelectedId(null);
    setSelectedInspectorChoiceId(null);
    setToastMessage(null);
  };

  useEffect(() => {
    if (gameState.opponent !== "ONLINE") return;
    const handleFocus = () => {
      if (document.visibilityState === "visible" && gameState.opponent === "ONLINE" && partyService.roomCode) {
        partyService.ensureConnection();
      }
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [gameState.opponent]);

  useEffect(() => {
    const isTvMode =
      typeof window !== "undefined" &&
      (window.location.search.includes("clientType") ||
        Boolean(safeLocalStorage.getItem("tv_session_party_state")));
    if (isTvMode || gameState.opponent !== "ONLINE") {
      return;
    }

    const subscribeOrAssign = (event: string, legacyProp: string, handler: any): (() => void) => {
      if (typeof partyService.subscribe === "function") {
        return partyService.subscribe(event, handler);
      }
      (partyService as any)[legacyProp] = handler;
      return () => {
        (partyService as any)[legacyProp] = null;
      };
    };

    // Одна смена фазы может прийти и через ROOM_STATUS, и через SYNC_STATE.
    const trackPhase = (status?: string) => {
      if (!status || status === lastPhase.current) return;
      if (status === "READY_TO_START" || (status === "PLAYING" && lastPhase.current === "FINISHED")) {
        gameTimerService.setSeconds(0);
      }
      lastPhase.current = status;
    };

    const unsubSyncState = subscribeOrAssign("syncState", "onSyncState", (state: any, role?: Role, status?: string) => {
      trackPhase(status);
      if (status === "READY_TO_START") resetMatchFeedback();
      if (state?.mode === "LINE_UP" && state.duelClock) {
        syncTurnClock(state.duelClock.remainingMs, state.duelClock.paused);
      }
      // ВАЖНО: снапшот НЕ должен перетирать уведомление об отказе действия —
      // оно снимается только таймером, новым отказом или выходом в меню.
      if (isValidSyncedGameState(state)) {
        if (state.mode) {
          setActiveMode(state.mode);
        }
        const baseline = prevSyncedAudioStateRef.current ?? {
          lastShiftJson: gameState.lastShift ? JSON.stringify(gameState.lastShift) : null,
          killCount: gameState.killCount ?? 0,
          logLength: gameState.log?.length ?? 0,
          trophiesKiller: gameState.trophiesKiller ?? 0,
        };
        const nextShiftJson = state.lastShift ? JSON.stringify(state.lastShift) : null;
        const nextKillCount = state.killCount ?? 0;
        const nextTrophiesKiller = state.trophiesKiller ?? 0;

        // Вычисляем и проигрываем SFX вне setState-апдейтера (защита от двойного вызова в StrictMode и повторных STATE_SYNC)
        if (nextShiftJson && nextShiftJson !== baseline.lastShiftJson) {
          soundManager.play("slide");
        } else if (nextKillCount > baseline.killCount) {
          soundManager.play("kill");
        } else if (nextTrophiesKiller > baseline.trophiesKiller) {
          soundManager.play("steal");
        }

        const capture = state.lastSpyCapture;
        if (state.mode === "SECRET_SERVICE" && capture &&
            capture.logLength === state.log.length && capture.logLength > baseline.logLength) {
          soundManager.play(capture.hit ? "arrest" : "deny");
        }

        prevSyncedAudioStateRef.current = {
          lastShiftJson: nextShiftJson,
          killCount: nextKillCount,
          logLength: state.log?.length ?? 0,
          trophiesKiller: nextTrophiesKiller,
        };

        setGameState((prev) => ({
          ...state,
          opponent: "ONLINE",
          playerRole: role || state.playerRole || partyService.myRole || prev.playerRole,
        }));
      }
      if (status === "READY_TO_START") {
        if (!prevRoomReadyNotifiedRef.current) {
          prevRoomReadyNotifiedRef.current = true;
          soundManager.play("confirm");
        }
        setIsLobbyOpen(false);
        setHasStartedEver(true);
        setIsIntroPhase(true);
      } else if (status === "PLAYING") {
        prevRoomReadyNotifiedRef.current = false;
        setIsLobbyOpen(false);
        setHasStartedEver(true);
        setIsIntroPhase(false);
      }
      if (status === "FINISHED" && state?.winner) {
        setToastMessage(g.matchWinner(state.winner));
      }
    });

    const unsubRoomStatus = subscribeOrAssign("roomStatus", "onRoomStatus", (data: any) => {
      const status = typeof data === "string" ? data : data?.status;
      trackPhase(status);
      if (status === "PLAYING" || status === "READY_TO_START") {
        // Матч идёт: сервер снял паузу двойного дисконнекта после возврата игрока.
        setIsDualDisconnectPaused(false);
        setDualDisconnectGraceMs(null);
      }
      if (status === "WAITING") {
        prevRoomReadyNotifiedRef.current = false;
        setIsOpponentConnected(true);
        setOpponentDisconnectedNotice(false);
        if (partyService.isHost === false) {
          // Гость подключен и ждет старта
        }
      } else if (status === "EMPTY") {
        resetToMenu();
      } else if (status === "READY_TO_START") {
        if (!prevRoomReadyNotifiedRef.current) {
          prevRoomReadyNotifiedRef.current = true;
          soundManager.play("confirm");
        }
        setIsOpponentConnected(true);
        setOpponentDisconnectedNotice(false);
        setIsLobbyOpen(false);
        setHasStartedEver(true);
        setIsIntroPhase(true);
        setGameState((prev) => ({ ...prev, opponent: "ONLINE" }));
      } else if (status === "PLAYING") {
        prevRoomReadyNotifiedRef.current = false;
        if (data.players) {
          const missing = Object.values(data.players).some((p: any) => p.isDisconnected);
          setIsOpponentConnected(!missing);
          setOpponentDisconnectedNotice(missing);
        }
        setIsLobbyOpen(false);
        setHasStartedEver(true);
        setIsIntroPhase(false);
        setGameState((prev) => ({ ...prev, opponent: "ONLINE" }));
      }
    });

    const unsubAllPlayersReady = subscribeOrAssign("allPlayersReady", "onAllPlayersReady", () => {
      setIsLobbyOpen(false);
      setHasStartedEver(true);
      setIsIntroPhase(false);
    });

    const unsubConnectionState = subscribeOrAssign(
      "connectionStateChange",
      "onConnectionStateChange",
      (state: { isConnected: boolean; isReconnecting: boolean; attempt: number; maxAttempts: number; isOffline?: boolean }) => {
        if (state.isConnected) {
          setIsLocalOffline(false);
          setIsLocalReconnecting(false);
          setLocalReconnectAttempt(0);
          setLocalReconnectExhausted(false);
          return;
        }
        const offline = Boolean(state.isOffline) || (typeof navigator !== "undefined" && navigator.onLine === false);
        setIsLocalOffline(offline);
        setIsLocalReconnecting(state.isReconnecting);
        setLocalReconnectAttempt(state.attempt || 0);
        setLocalReconnectExhausted(!state.isReconnecting && !offline && state.attempt >= state.maxAttempts);
      }
    );

    const unsubPresenceChanged = subscribeOrAssign("presenceChanged", "onPresenceChanged", (connected: boolean) => {
      setIsOpponentConnected(connected);
      setOpponentDisconnectedNotice(!connected);
      if (connected) {
        // Соединение восстановлено — снимаем баннер паузы двойного дисконнекта.
        setIsDualDisconnectPaused(false);
        setDualDisconnectGraceMs(null);
        soundManager.play("confirm");
      }
    });

    const unsubAction = subscribeOrAssign("action", "onAction", (action: any) => {
      if (!action) return;

      // --- Серверные события пауз и финала ---
      if (action.type === "TURN_TIMER_PAUSED" || action.type === "TURN_TIMER_RESUMED") {
        syncTurnClock(action.remainingMs, action.type === "TURN_TIMER_PAUSED");
        return;
      }
      if (action.type === "DUAL_DISCONNECT_PAUSE") {
        // Оба игрока оффлайн: показываем паузу матча, не объявляя ложный финал.
        setIsDualDisconnectPaused(true);
        setDualDisconnectGraceMs(
          typeof action.gracePeriodMs === "number" && Number.isFinite(action.gracePeriodMs)
            ? Math.max(0, action.gracePeriodMs)
            : null
        );
        setOpponentDisconnectedNotice(false);
        setIsOpponentPermanentlyLeft(false);
        return;
      }
      if (action.type === "MATCH_ANNULLED") {
        // Идемпотентность: повторное событие не должно дублировать финал или запись результата.
        if (!matchAnnulledRef.current) {
          matchAnnulledRef.current = true;
          matchResultRecordedRef.current = true; // результат не пишем в Supabase
          setMatchAnnulledMessage(getMatchAnnulledMessage(action.reason, action.message, g));
        }
        setIsMatchAnnulled(true);
        setIsTurnTimerPaused(false);
        turnClock.setRemaining(null);
        setTurnDeadline(null);
        setIsDualDisconnectPaused(false);
        setDualDisconnectGraceMs(null);
        setOpponentDisconnectedNotice(false);
        setIsOpponentPermanentlyLeft(false);
        setIsPauseOpen(false);
        setIsIntroPhase(false);
        setIsLobbyOpen(false);
        setGameState((prev) => ({
          ...prev,
          winner: null,
          gameResult: { winner: null, reason: action.reason || "DRAW_DISCONNECT" },
          gameEndReason: "MATCH_ANNULLED",
        }));
        return;
      }
      if (action.type === "SYNC_ERROR") {
        // Сервер шлёт SYNC_ERROR вместе с ACTION_REJECTED на один и тот же обычный
        // отказ действия. Для таких причин тяжёлую модалку десинка не показываем.
        if (!isActionRejectReason(action.reason)) {
          setSyncErrorMessage(getSyncErrorMessage(action.reason, g));
        }
        return;
      }
      if (action.type === "ACTION_REJECTED") {
        triggerHaptic("error");
        const reason = typeof action.reason === "string" ? action.reason : undefined;
        if (rejectTimerRef.current !== null) {
          clearTimeout(rejectTimerRef.current);
          rejectTimerRef.current = null;
        }
        setSelectedId(null);
        setSelectedInspectorChoiceId(null);
        const rejectedCardId =
          typeof action?.payload?.errorCardId === "string"
            ? action.payload.errorCardId
            : typeof action?.errorCardId === "string"
              ? action.errorCardId
              : typeof action?.payload?.targetId === "string"
                ? action.payload.targetId
                : null;
        if (rejectedCardId && setErrorCardId) {
          if (errorCardTimerRef.current !== null) {
            clearTimeout(errorCardTimerRef.current);
            errorCardTimerRef.current = null;
          }
          setErrorCardId(rejectedCardId);
          errorCardTimerRef.current = setTimeout(() => {
            setErrorCardId(null);
            errorCardTimerRef.current = null;
          }, 500);
        }
        setActionRejectedReason(reason ?? null);
        setActionRejectedMessage(getServerRejectReasonText(reason, g));
        rejectTimerRef.current = setTimeout(() => {
          setActionRejectedMessage(null);
          setActionRejectedReason(null);
          rejectTimerRef.current = null;
        }, ACTION_REJECT_NOTICE_MS);
        // Звук отказа — только на основном экране, чтобы не дублировать
        // инлайн-реакции мобильного контроллера и ТВ.
        if (isPrimaryDisplay) {
          soundManager.play("deny");
        }
        return;
      }

      if (action.type === "ALL_PLAYERS_READY") {
        setIsLobbyOpen(false);
        setHasStartedEver(true);
        setIsIntroPhase(false);
        return;
      }
      if (action.type === "TURN_TIMEOUT") {
        triggerHaptic("error");
        soundManager.play("deny");
        setToastMessage(g.timeSUpTurnPassedToOpponent);
        // Состояние после пропуска приходит отдельным серверным снимком.
        return;
      }
      if (action.type === "REQUEST_RESTART") {
        dispatchAction({ ...action, senderId: "remote" });
      } else if (action.type === "REJECT_RESTART") {
        stopRematchTimer();
        dispatchAction({ ...action, senderId: "remote" });
        setToastMessage(g.opponentDeclinedTheRematch);
      } else if (action.type === "PLAYER_DISCONNECTED") {
        setIsOpponentConnected(false);
        setOpponentDisconnectedNotice(true);
      } else if (action.type === "PLAYER_RECONNECTED") {
        setIsOpponentConnected(action.connected !== false);
        setOpponentDisconnectedNotice(action.connected === false);
      } else if (action.type === "MATCH_OVER") {
        if (action.reason === "OPPONENT_ABANDONED") {
          setIsOpponentConnected(false);
          setIsOpponentPermanentlyLeft(true);
          setOpponentDisconnectedNotice(false);
          setToastMessage((lang === "ru" && action.message) || g.opponentDisconnectedYouWinByDefault);
          setGameState((prev) => ({
            ...prev,
            winner: action.winner,
            gameEndReason: "OPPONENT_ABANDONED",
          }));
        }
      } else if (action.type === "OPPONENT_LEFT") {
        setIsOpponentConnected(false);
        setIsOpponentPermanentlyLeft(true);
        setOpponentDisconnectedNotice(false);
      }
    });

    // Сессия замещена новой вкладкой: автопереподключение уже остановлено в partyPeer,
    // здесь только показываем игроку понятное сообщение (без дублей).
    const unsubSessionSuperseded = subscribeOrAssign(
      "sessionSuperseded",
      "onSessionSuperseded",
      (_info: { reason?: string }) => {
        if (sessionSupersededRef.current) return;
        sessionSupersededRef.current = true;
        setSessionSupersededMessage(
          g.sessionOpenedInAnotherTabThisWindow
        );
      }
    );

    return () => {
      unsubSyncState();
      unsubRoomStatus();
      unsubAllPlayersReady();
      unsubConnectionState();
      unsubPresenceChanged();
      unsubAction();
      unsubSessionSuperseded();
    };
  }, [g, lang, gameState.opponent, setGameState, setToastMessage, setIsLobbyOpen, setHasStartedEver, setIsIntroPhase, isPrimaryDisplay]);

  // Таймер авто-скрытия отказа обязательно снимаем при размонтировании.
  useEffect(() => {
    return () => {
      if (rejectTimerRef.current !== null) {
        clearTimeout(rejectTimerRef.current);
        rejectTimerRef.current = null;
      }
      if (errorCardTimerRef.current !== null) {
        clearTimeout(errorCardTimerRef.current);
        errorCardTimerRef.current = null;
      }
    };
  }, []);

  // При новом снимке отсчёт начинается с серверного остатка, включая неполную секунду.
  useEffect(() => {
    if (turnDeadline === null || isDualDisconnectPaused) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const remaining = Math.max(0, turnDeadline - Date.now());
      turnClock.setRemaining(remaining);
      if (remaining > 0) timer = setTimeout(tick, remaining % 1000 || 1000);
    };
    timer = setTimeout(tick, Math.max(0, turnDeadline - Date.now()) % 1000 || 1000);
    return () => clearTimeout(timer);
  }, [turnDeadline, isDualDisconnectPaused]);

  useEffect(() => {
    if (!gameState.restartRequestedBy) return;
    let remaining = 15;
    setRematchTimer(remaining);
    rematchIntervalRef.current = setInterval(() => {
      remaining -= 1;
      setRematchTimer(remaining);
      if (remaining === 0) rejectRestart();
    }, 1000);
    return stopRematchTimer;
  }, [gameState.restartRequestedBy]);

  const acceptRestart = () => {
    stopRematchTimer();
    dispatchAction({ type: "CONFIRM_RESTART", senderId: "local" });
    setGameState((prev) => ({ ...prev, restartRequestedBy: undefined, pendingRematchMode: undefined }));
  };

  const rejectRestart = () => {
    stopRematchTimer();
    dispatchAction({ type: "REJECT_RESTART", senderId: "local" });
    setGameState((prev) => ({ ...prev, restartRequestedBy: undefined, pendingRematchMode: undefined }));
  };

    const requestRematch = (mode: "SWAP" | "SAME" | "RANDOM" = "SWAP") => {
      const requestedBy = partyService.isHost ? "HOST" : "GUEST";
      dispatchAction({
        type: "REQUEST_RESTART",
        senderId: "local",
        payload: { rematchMode: mode, requestedBy },
      });
      setGameState((prev) => ({
        ...prev,
        restartRequestedBy: requestedBy,
      }));
    };

  const handleExitToMenu = () => {
    partyService.disconnect();
    resetToMenu();
  };

  const resetToMenu = () => {
    resetMatchFeedback();
    prevRoomReadyNotifiedRef.current = false;
    safeSessionStorage.removeItem("mp_session");
    setIsLobbyOpen(true);
    setHasStartedEver(false);
    setIsIntroPhase(false);
    matchResultRecordedRef.current = false;

    // Полный сброс серверных состояний, чтобы новый матч стартовал «с чистого листа».
    matchAnnulledRef.current = false;
    sessionSupersededRef.current = false;
    setSessionSupersededMessage(null);
    setIsMatchAnnulled(false);
    setMatchAnnulledMessage(null);
    setGameState(createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE", undefined, undefined, undefined, profile.nickname));
  };

  const reconnectToRoom = () => {
    setLocalReconnectExhausted(false);
    if (typeof partyService.retryConnection === "function") {
      partyService.retryConnection();
    } else {
      partyService.ensureConnection();
    }
  };

  const clearSyncError = () => setSyncErrorMessage(null);
  const clearActionRejected = () => {
    if (rejectTimerRef.current !== null) {
      clearTimeout(rejectTimerRef.current);
      rejectTimerRef.current = null;
    }
    if (errorCardTimerRef.current !== null) {
      clearTimeout(errorCardTimerRef.current);
      errorCardTimerRef.current = null;
    }
    setActionRejectedMessage(null);
    setActionRejectedReason(null);
  };

  return {
    isOpponentConnected,
    opponentDisconnectedNotice,
    setOpponentDisconnectedNotice,
    isOpponentPermanentlyLeft,
    isLocalOffline,
    isLocalReconnecting,
    localReconnectAttempt,
    localReconnectExhausted,
    rematchTimer,
    acceptRestart,
    rejectRestart,
    requestRematch,
    handleExitToMenu,
    // Серверные события
    isTurnTimerPaused,
    turnClock,
    get turnTimerRemainingMs() { return turnClock.getSnapshot(); },
    isDualDisconnectPaused,
    dualDisconnectGraceMs,
    isMatchAnnulled,
    matchAnnulledMessage,
    syncErrorMessage,
    actionRejectedMessage,
    actionRejectedReason,
    sessionSupersededMessage,
    reconnectToRoom,
    clearSyncError,
    clearActionRejected,
  };
}
