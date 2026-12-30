// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { gameTimerService } from "../../hooks/useGameTimer";
import { renderHook, act } from "@testing-library/react";
import { useMultiplayer } from "../useMultiplayer";
import { partyService } from "../partyPeer";
import { triggerHaptic } from "../haptics";
vi.mock("../haptics", () => ({ triggerHaptic: vi.fn() }));
import { soundManager } from "../audio";
import { createInitialState } from "../gameLogic";

vi.mock("../audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../partyPeer", async () => {
  const { PartyEvents } = await import("../partyPeer/events");
  return {
    partyService: Object.assign(new PartyEvents(), {
      roomCode: "TEST_ROOM",
      isHost: true,
      ensureConnection: vi.fn(),
      disconnect: vi.fn(),
      sendAction: vi.fn(),
    }),
  };
});

describe("useMultiplayer Hook", () => {
  let mockParams: any;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    sessionStorage.clear();

    const baseState = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");

    mockParams = {
      gameState: baseState,
      setGameState: vi.fn((updater) => {
        if (typeof updater === "function") {
          mockParams.gameState = updater(mockParams.gameState);
        } else {
          mockParams.gameState = updater;
        }
      }),
      profile: { nickname: "Agent 007", rating: 1200 },
      setActiveMode: vi.fn(),
      setIsLobbyOpen: vi.fn(),
      setHasStartedEver: vi.fn(),
      setIsIntroPhase: vi.fn(),
      setToastMessage: vi.fn(),
      dispatchAction: vi.fn(),
      matchResultRecordedRef: { current: false },
      setSelectedId: vi.fn(),
      setSelectedInspectorChoiceId: vi.fn(),
      setErrorCardId: vi.fn(),
      setSecondsElapsed: vi.fn(),
      setIsPauseOpen: vi.fn(),
    };
  });

  afterEach(() => {
    partyService.clearAllListeners();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  describe("Фоновая активность и переподключение (visibility & focus)", () => {
    it("PWA-02: разделяет локальный offline-статус и отключение соперника, а reconnectToRoom запускает retryConnection", () => {
      const retrySpy = vi.fn();
      const prevRetry = (partyService as any).retryConnection;
      (partyService as any).retryConnection = retrySpy;
      try {
        const { result } = renderHook(() => useMultiplayer(mockParams));

        act(() => {
          partyService.onConnectionStateChange?.({
            isConnected: false,
            isReconnecting: false,
            isOffline: true,
            attempt: 0,
            maxAttempts: 10,
          });
        });

        expect(result.current.isLocalOffline).toBe(true);
        expect(result.current.isOpponentConnected).toBe(true);

        act(() => {
          result.current.reconnectToRoom();
        });

        expect(retrySpy).toHaveBeenCalledTimes(1);

        act(() => {
          partyService.onConnectionStateChange?.({
            isConnected: true,
            isReconnecting: false,
            isOffline: false,
            attempt: 0,
            maxAttempts: 10,
          });
        });

        expect(result.current.isLocalOffline).toBe(false);
      } finally {
        (partyService as any).retryConnection = prevRetry;
      }
    });

    it("вызывает partyService.ensureConnection при возвращении вкладки в фокус", () => {
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        window.dispatchEvent(new Event("focus"));
      });

      expect(partyService.ensureConnection).toHaveBeenCalled();
    });
  });

  describe("Обработка сетевых событий partyService", () => {
    it("обнуляет время при реванше и сохраняет его при повторной синхронизации", () => {
      renderHook(() => useMultiplayer(mockParams));
      act(() => {
        partyService.onRoomStatus?.({ status: "FINISHED" });
        gameTimerService.setSeconds(175);
        partyService.onSyncState?.(mockParams.gameState, "KILLER", "READY_TO_START");
        expect(gameTimerService.getElapsedSeconds()).toBe(0);
        partyService.onRoomStatus?.({ status: "PLAYING" });
        gameTimerService.setSeconds(9);
        partyService.onSyncState?.(mockParams.gameState, "KILLER", "PLAYING");
        expect(gameTimerService.getElapsedSeconds()).toBe(9);
        gameTimerService.setSeconds(0);
      });
    });

    it.each([true, false])("озвучивает подтверждённое разоблачение один раз (попадание %s)", hit => {
      renderHook(() => useMultiplayer(mockParams));
      const log = [...(mockParams.gameState.log ?? []), "Ход"];
      const state = { ...mockParams.gameState, mode: "SECRET_SERVICE" as const, log,
        lastSpyCapture: { hit, logLength: log.length } };
      act(() => {
        partyService.onSyncState?.(state, "KILLER", "PLAYING");
        partyService.onSyncState?.(state, "KILLER", "PLAYING");
      });
      expect(soundManager.play).toHaveBeenCalledWith(hit ? "arrest" : "deny");
      expect(soundManager.play).toHaveBeenCalledTimes(1);
    });

    it("onSyncState обновляет стейт и играет звук kill при увеличении числа жертв", () => {
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onSyncState?.(
          {
            ...mockParams.gameState,
            killCount: 1,
            mode: "MANIAC_VS_OPERATIVE",
          },
          "KILLER",
          "PLAYING"
        );
      });

      expect(soundManager.play).toHaveBeenCalledWith("kill");
      expect(mockParams.setIsIntroPhase).toHaveBeenCalledWith(false);
      expect(mockParams.setHasStartedEver).toHaveBeenCalledWith(true);
    });

    it("onSyncState играет звук slide при изменении положения рядов/колонок", () => {
      mockParams.gameState.lastShift = { type: "ROW", index: 0, direction: "LEFT" };
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onSyncState?.(
          {
            ...mockParams.gameState,
            lastShift: { type: "ROW", index: 1, direction: "RIGHT" },
          },
          "KILLER",
          "PLAYING"
        );
      });

      expect(soundManager.play).toHaveBeenCalledWith("slide");
    });

    it("onRoomStatus EMPTY сбрасывает сессию и открывает лобби", () => {
      sessionStorage.setItem("mp_session", "room_123");
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onRoomStatus?.({ status: "EMPTY" });
      });

      expect(sessionStorage.getItem("mp_session")).toBeNull();
      expect(mockParams.setIsLobbyOpen).toHaveBeenCalledWith(true);
      expect(mockParams.setHasStartedEver).toHaveBeenCalledWith(false);
    });

    it("onPresenceChanged меняет флаги подключения соперника", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onPresenceChanged?.(false);
      });

      expect(result.current.isOpponentConnected).toBe(false);
      expect(result.current.opponentDisconnectedNotice).toBe(true);

      act(() => {
        partyService.onPresenceChanged?.(true);
      });

      expect(result.current.isOpponentConnected).toBe(true);
      expect(result.current.opponentDisconnectedNotice).toBe(false);
    });

    it("сохраняет баннер при частичном возвращении агентов", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));
      act(() => {
        partyService.onAction?.({ type: "PLAYER_DISCONNECTED", clientId: "a" });
        partyService.onAction?.({ type: "PLAYER_RECONNECTED", clientId: "b", connected: false });
        partyService.onRoomStatus?.({ status: "PLAYING", players: { a: { isDisconnected: true }, b: {} } } as any);
      });
      expect(result.current.opponentDisconnectedNotice).toBe(true);
      act(() => { partyService.onAction?.({ type: "PLAYER_RECONNECTED", clientId: "a" }); });
      expect(result.current.opponentDisconnectedNotice).toBe(false);
    });

    it("повторные TURN_TIMEOUT не отправляют ход и не меняют состояние до серверного снимка", () => {
      renderHook(() => useMultiplayer(mockParams));
      vi.mocked(mockParams.setGameState).mockClear();

      act(() => {
        partyService.onAction?.({ type: "TURN_TIMEOUT" });
        partyService.onAction?.({ type: "TURN_TIMEOUT" });
      });
      expect(triggerHaptic).toHaveBeenCalledWith("error");
      expect(soundManager.play).toHaveBeenCalledWith("deny");

      expect(mockParams.setGameState).not.toHaveBeenCalled();
      expect(mockParams.dispatchAction).not.toHaveBeenCalled();
      expect(mockParams.setToastMessage).toHaveBeenCalled();
    });

    it("onAction REQUEST_RESTART и REJECT_RESTART перенаправляются в dispatchAction", () => {
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "REQUEST_RESTART", payload: {} });
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith(
        expect.objectContaining({ type: "REQUEST_RESTART", senderId: "remote" })
      );

      act(() => {
        partyService.onAction?.({ type: "REJECT_RESTART" });
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith(
        expect.objectContaining({ type: "REJECT_RESTART", senderId: "remote" })
      );
      expect(mockParams.setToastMessage).toHaveBeenCalledWith("Соперник отклонил предложение о реванше");
    });
  });

  describe("Логика запроса и подтверждения реванша", () => {
    it("requestRematch отправляет REQUEST_RESTART с senderId local", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        result.current.requestRematch("SWAP");
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "REQUEST_RESTART",
          senderId: "local",
          payload: { rematchMode: "SWAP", requestedBy: "HOST" },
        })
      );
    });

    it("acceptRestart отправляет CONFIRM_RESTART и сбрасывает restartRequestedBy", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        result.current.acceptRestart();
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith({
        type: "CONFIRM_RESTART",
        senderId: "local",
      });
    });

    it("rejectRestart отправляет REJECT_RESTART", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        result.current.rejectRestart();
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith({
        type: "REJECT_RESTART",
        senderId: "local",
      });
    });

    it("таймер реванша автоматически отклоняет запрос через 15 секунд", () => {
      mockParams.gameState.restartRequestedBy = "GUEST";
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        vi.advanceTimersByTime(16000);
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith({
        type: "REJECT_RESTART",
        senderId: "local",
      });
      expect(mockParams.dispatchAction).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("принятие на последней секунде отменяет отказ до следующего рендера", () => {
      mockParams.gameState.restartRequestedBy = "GUEST";
      const { result } = renderHook(() => useMultiplayer(mockParams));
      act(() => {
        vi.advanceTimersByTime(14000);
        result.current.acceptRestart();
        vi.advanceTimersByTime(1000);
      });
      expect(mockParams.dispatchAction.mock.calls).toEqual([[{ type: "CONFIRM_RESTART", senderId: "local" }]]);
    });

    it("раздача реванша заменяет роль, опрос и старые часы", () => {
      mockParams.gameState.lastInterrogation = { targetId: "old" };
      mockParams.gameState.restartRequestedBy = "HOST";
      const { result } = renderHook(() => useMultiplayer(mockParams));
      act(() => partyService.onAction?.({ type: "TURN_TIMER_RESUMED", remainingMs: 20000 }));
      act(() => partyService.onSyncState?.(
        createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER"), "DETECTIVE", "READY_TO_START"
      ));
      expect(mockParams.gameState.playerRole).toBe("DETECTIVE");
      expect(mockParams.gameState.lastInterrogation).toBeNull();
      expect(result.current.turnTimerRemainingMs).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("handleExitToMenu", () => {
    it.each(["exit", "EMPTY"])("%s очищает партию, подписки и таймеры", (reason) => {
      Object.assign(mockParams.gameState, {
        restartRequestedBy: "HOST", pendingRematchMode: "SWAP",
        lastInterrogation: {}, lastSpyInterrogation: {}, interrogationRadar: {},
      });
      const { result } = renderHook(() => useMultiplayer(mockParams));
      expect(partyService.getListenerCount("action")).toBe(1);
      act(() => {
        partyService.onAction?.({ type: "TURN_TIMER_RESUMED", remainingMs: 30000 });
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "NOT_HOST" });
      });
      expect(triggerHaptic).toHaveBeenCalledWith("error");
      act(() => {
        if (reason === "exit") result.current.handleExitToMenu();
        else partyService.onRoomStatus?.({ status: "EMPTY" });
        vi.advanceTimersByTime(15000);
      });
      expect(mockParams.gameState).toMatchObject({
        opponent: "AI", playerRole: "DETECTIVE", lastInterrogation: null, lastSpyInterrogation: null,
      });
      expect(mockParams.gameState.interrogationRadar).toBeFalsy();
      expect(mockParams.gameState.pendingRematchMode).toBeUndefined();
      expect(partyService.getListenerCount()).toBe(0);
      expect(mockParams.dispatchAction).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it("корректно отключает сокет, очищает сессию и возвращает в режим AI", () => {
      sessionStorage.setItem("mp_session", "session_test");
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        result.current.handleExitToMenu();
      });

      expect(partyService.disconnect).toHaveBeenCalled();
      expect(sessionStorage.getItem("mp_session")).toBeNull();
      expect(mockParams.setIsLobbyOpen).toHaveBeenCalledWith(true);
      expect(mockParams.setHasStartedEver).toHaveBeenCalledWith(false);
      expect(mockParams.gameState.opponent).toBe("AI");
    });
  });

  describe("Серверные события: пауза таймера, дисконнект и аннулирование", () => {
    it("LINE_UP синхронизирует неполную секунду, паузу и смену хода", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));
      const state = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
      act(() => partyService.onSyncState?.({
        ...state, duelClock: { remainingMs: 12700, paused: true },
      }, "DETECTIVE", "PLAYING"));
      act(() => vi.advanceTimersByTime(3000));
      expect(result.current.turnTimerRemainingMs).toBe(12700);
      act(() => partyService.onAction?.({ type: "TURN_TIMER_RESUMED", remainingMs: 12700 }));
      act(() => vi.advanceTimersByTime(700));
      expect(result.current.turnTimerRemainingMs).toBe(12000);
      act(() => partyService.onSyncState?.({
        ...state, currentTurn: "KILLER", duelClock: { remainingMs: 30000, paused: false },
      }, "DETECTIVE", "PLAYING"));
      expect(result.current.turnTimerRemainingMs).toBe(30000);
      act(() => vi.advanceTimersByTime(1000));
      expect(result.current.turnTimerRemainingMs).toBe(29000);
    });

    it("TURN_TIMER_PAUSED выставляет паузу и не уменьшает остаток времени", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 });
      });

      expect(result.current.isTurnTimerPaused).toBe(true);
      expect(result.current.turnTimerRemainingMs).toBe(5000);

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(result.current.turnTimerRemainingMs).toBe(5000);
    });

    it("TURN_TIMER_RESUMED снимает паузу и продолжает отсчёт с остатка", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 });
      });
      act(() => {
        partyService.onAction?.({ type: "TURN_TIMER_RESUMED", remainingMs: 5000 });
      });

      expect(result.current.isTurnTimerPaused).toBe(false);
      expect(result.current.turnTimerRemainingMs).toBe(5000);

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(result.current.turnTimerRemainingMs).toBe(4000);
    });

    it("DUAL_DISCONNECT_PAUSE выставляет флаги и скрывает уведомление о дисконнекте", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "DUAL_DISCONNECT_PAUSE", gracePeriodMs: 20000 });
      });

      expect(result.current.isDualDisconnectPaused).toBe(true);
      expect(result.current.dualDisconnectGraceMs).toBe(20000);
      expect(result.current.opponentDisconnectedNotice).toBe(false);
    });

    it("пауза двойного дисконнекта снимается при восстановлении присутствия", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "DUAL_DISCONNECT_PAUSE", gracePeriodMs: 20000 });
      });
      act(() => {
        partyService.onPresenceChanged?.(true);
      });

      expect(result.current.isDualDisconnectPaused).toBe(false);
      expect(result.current.dualDisconnectGraceMs).toBeNull();
    });

    it("пауза двойного дисконнекта снимается при статусе PLAYING", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "DUAL_DISCONNECT_PAUSE", gracePeriodMs: 20000 });
      });
      act(() => {
        partyService.onRoomStatus?.({ status: "PLAYING" });
      });

      expect(result.current.isDualDisconnectPaused).toBe(false);
      expect(result.current.dualDisconnectGraceMs).toBeNull();
    });

    it("MATCH_ANNULLED фиксирует аннулирование, победителя нет и результат записан как обработанный", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({
          type: "MATCH_ANNULLED",
          reason: "DRAW_DISCONNECT",
          message: "Оба игрока не вернулись. Матч аннулирован.",
        });
      });

      expect(result.current.isMatchAnnulled).toBe(true);
      expect(result.current.matchAnnulledMessage).toBe("Оба игрока не вернулись. Матч аннулирован.");
      expect(mockParams.gameState.winner).toBeNull();
      expect(mockParams.gameState.gameEndReason).toBe("MATCH_ANNULLED");
      expect(mockParams.gameState.gameResult.reason).toBe("DRAW_DISCONNECT");
      expect(mockParams.matchResultRecordedRef.current).toBe(true);
    });

    it("повторный MATCH_ANNULLED идемпотентен и не перезаписывает сообщение", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({
          type: "MATCH_ANNULLED",
          reason: "DRAW_DISCONNECT",
          message: "Первое сообщение.",
        });
      });
      act(() => {
        partyService.onAction?.({
          type: "MATCH_ANNULLED",
          reason: "DRAW_DISCONNECT",
          message: "Второе сообщение.",
        });
      });

      expect(result.current.matchAnnulledMessage).toBe("Первое сообщение.");
      expect(mockParams.matchResultRecordedRef.current).toBe(true);
    });

    it("SYNC_ERROR с настоящей причиной десинка выставляет сообщение, clearSyncError очищает", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "SYNC_ERROR", reason: "STATE_HASH_MISMATCH" });
      });

      expect(result.current.syncErrorMessage).toContain("Переподключитесь");
      expect(result.current.syncErrorMessage).not.toContain("STATE_HASH_MISMATCH");

      act(() => {
        result.current.clearSyncError();
      });

      expect(result.current.syncErrorMessage).toBeNull();
    });

    it("SYNC_ERROR с обычной причиной отказа действия не показывает модалку десинка", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "SYNC_ERROR", reason: "TARGET_NOT_IN_RADIUS" });
      });

      expect(result.current.syncErrorMessage).toBeNull();
    });

    it("ACTION_REJECTED показывает русский текст по коду, clearActionRejected очищает", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "NOT_HOST" });
      });

      expect(result.current.actionRejectedMessage).toContain("только хосту");

      act(() => {
        result.current.clearActionRejected();
      });

      expect(result.current.actionRejectedMessage).toBeNull();
    });

    it("ACTION_REJECTED TARGET_NOT_IN_RADIUS показывает понятную причину про радиус 3×3", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "TARGET_NOT_IN_RADIUS" });
      });

      expect(result.current.actionRejectedMessage).toContain("3×3");
      expect(result.current.actionRejectedReason).toBe("TARGET_NOT_IN_RADIUS");
    });

    it("ACTION_REJECTED ACTION_NOT_APPLIED показывает текст о неприменённом действии", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "ACTION_NOT_APPLIED" });
      });

      expect(result.current.actionRejectedMessage).toContain("не было применено");
    });

    it("ACTION_REJECTED с неизвестным кодом показывает дружелюбный текст без технического кода", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "SOME_UNKNOWN_CODE" });
      });

      expect(result.current.actionRejectedMessage).toBeTruthy();
      expect(result.current.actionRejectedMessage).not.toContain("SOME_UNKNOWN_CODE");
    });

    it("сообщение об отказе автоматически скрывается через 5 секунд", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "TARGET_NOT_IN_RADIUS" });
      });
      expect(result.current.actionRejectedMessage).not.toBeNull();

      act(() => {
        vi.advanceTimersByTime(5000);
      });

      expect(result.current.actionRejectedMessage).toBeNull();
      expect(result.current.actionRejectedReason).toBeNull();
    });

    it("звук deny проигрывается только на основном экране (isPrimaryDisplay)", () => {
      renderHook(() => useMultiplayer(mockParams));
      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "TARGET_NOT_IN_RADIUS" });
      });
      expect(soundManager.play).toHaveBeenCalledWith("deny");
    });

    it("на мобильном контроллере (isPrimaryDisplay=false) хук не дублирует звук deny", () => {
      renderHook(() => useMultiplayer({ ...mockParams, isPrimaryDisplay: false }));
      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "TARGET_NOT_IN_RADIUS" });
      });
      expect(soundManager.play).not.toHaveBeenCalledWith("deny");
    });

    it("новый syncState НЕ перетирает сообщение об отклонённом действии", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "TARGET_NOT_IN_RADIUS" });
      });
      expect(result.current.actionRejectedMessage).toContain("3×3");

      act(() => {
        partyService.onSyncState?.(
          { ...mockParams.gameState, killCount: 0 },
          "KILLER",
          "PLAYING"
        );
      });

      expect(result.current.actionRejectedMessage).toContain("3×3");
    });

    it("reconnectToRoom вызывает partyService.ensureConnection", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));
      vi.clearAllMocks();

      act(() => {
        result.current.reconnectToRoom();
      });

      expect(partyService.ensureConnection).toHaveBeenCalledTimes(1);
    });

    it("SESSION_SUPERSEDED показывает сообщение о замещённой сессии и не дублирует его", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        (partyService as any).onSessionSuperseded?.({ reason: "NEW_SESSION" });
      });

      expect(result.current.sessionSupersededMessage).toContain("Сессия открыта в другой вкладке");
      expect(result.current.sessionSupersededMessage).toContain("Это окно больше не управляет игрой");

      // Повторное событие не должно пересоздавать/менять сообщение.
      act(() => {
        (partyService as any).onSessionSuperseded?.({ reason: "NEW_SESSION" });
      });
      expect(result.current.sessionSupersededMessage).toContain("Это окно больше не управляет игрой");

      // Выход в главное меню сбрасывает сообщение.
      act(() => {
        result.current.handleExitToMenu();
      });
      expect(result.current.sessionSupersededMessage).toBeNull();
    });

    it("handleExitToMenu сбрасывает серверные состояния, gameEndReason и gameResult", () => {
      const { result } = renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({ type: "TURN_TIMER_PAUSED", remainingMs: 5000 });
        partyService.onAction?.({ type: "DUAL_DISCONNECT_PAUSE", gracePeriodMs: 20000 });
        partyService.onAction?.({ type: "SYNC_ERROR", reason: "NOT_YOUR_TURN" });
        partyService.onAction?.({ type: "ACTION_REJECTED", reason: "NOT_HOST" });
        partyService.onAction?.({ type: "MATCH_ANNULLED", reason: "DRAW_DISCONNECT" });
      });

      expect(result.current.isMatchAnnulled).toBe(true);

      act(() => {
        result.current.handleExitToMenu();
      });

      expect(result.current.isMatchAnnulled).toBe(false);
      expect(result.current.matchAnnulledMessage).toBeNull();
      expect(result.current.isTurnTimerPaused).toBe(false);
      expect(result.current.turnTimerRemainingMs).toBeNull();
      expect(result.current.isDualDisconnectPaused).toBe(false);
      expect(result.current.dualDisconnectGraceMs).toBeNull();
      expect(result.current.syncErrorMessage).toBeNull();
      expect(result.current.actionRejectedMessage).toBeNull();
      expect(mockParams.gameState.gameEndReason).toBeUndefined();
      expect(mockParams.gameState.gameResult).toBeUndefined();
    });

    it("ACTION_REJECTED сбрасывает selectedId/selectedInspectorChoiceId и подсвечивает errorCardId на 500 мс", () => {
      renderHook(() => useMultiplayer(mockParams));

      act(() => {
        partyService.onAction?.({
          type: "ACTION_REJECTED",
          reason: "TARGET_NOT_IN_RADIUS",
          payload: { errorCardId: "char_5" },
        });
      });

      expect(mockParams.setSelectedId).toHaveBeenCalledWith(null);
      expect(mockParams.setSelectedInspectorChoiceId).toHaveBeenCalledWith(null);
      expect(mockParams.setErrorCardId).toHaveBeenCalledWith("char_5");

      act(() => {
        vi.advanceTimersByTime(500);
      });

      expect(mockParams.setErrorCardId).toHaveBeenCalledWith(null);
    });
  });
});
