// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { getAvailableActionDescriptors, useGameActions, type UseGameActionsParams } from "../useGameActions";
import { partyService } from "../../utils/partyPeer";
import { soundManager } from "../../utils/audio";
import { canCleanup, createInitialState, getAdjacentCharacters } from "../../utils/gameLogic";

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock("../../utils/partyPeer", () => ({
  partyService: {
    sendAction: vi.fn(),
    isOnline: false,
  },
}));

describe("useGameActions Hook", () => {
  it.each(["MANIAC_VS_OPERATIVE", "SECRET_SERVICE"] as const)("пульт предлагает зачистку только для перестановки в %s", mode => {
    const state = createInitialState(mode, "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    // Дескриптор зачистки присутствует в списке действий режима
    expect(getAvailableActionDescriptors(state, "KILLER").some(a => a.id === "CLEANUP")).toBe(true);

    const { result, rerender } = renderHook(
      ({ isCleanupAvailable }: { isCleanupAvailable: boolean }) =>
        useGameActions({
          ...mockParams,
          gameState: state,
          isHumanTurn: true,
          isKillerView: true,
          isKillerTurn: true,
          isCleanupAvailable,
        }),
      { initialProps: { isCleanupAvailable: canCleanup(state) } }
    );

    // Пока нет выбывших персонажей, кнопка «Зачистка» присутствует в пульте, но помечена как disabled
    expect(result.current.cleanupAction?.label).toBe("Зачистка");
    expect(result.current.cleanupAction?.disabled).toBe(true);

    // Алиби (isExonerated) не делает зачистку доступной
    state.board[0][0].isExonerated = true;
    rerender({ isCleanupAvailable: canCleanup(state) });
    expect(result.current.cleanupAction?.disabled).toBe(true);

    // Выбывший персонаж (!isAlive) разблокирует зачистку
    state.board[0][0].isAlive = false;
    rerender({ isCleanupAvailable: canCleanup(state) });
    expect(result.current.cleanupAction?.disabled).toBe(false);

    // После завершения матча зачистка снова недоступна (disabled)
    state.winner = "KILLER";
    rerender({ isCleanupAvailable: canCleanup(state) });
    expect(result.current.cleanupAction?.disabled).toBe(true);
  });

  let mockParams: UseGameActionsParams;

  beforeEach(() => {
    vi.clearAllMocks();
    const state = createInitialState("SKHVATKA", "AI", "KILLER");

    mockParams = {
      gameState: state,
      setGameState: vi.fn(),
      dispatchAction: vi.fn(),
      isHumanTurn: true,
      selectedId: null,
      setSelectedId: vi.fn(),
      selectedCharacter: null,
      killerAdjacentIds: ["c2", "c3"],
      detectiveAdjacentIds: [],
      activeAgentAdjacentIds: [],
      isFirstTurnKiller: false,
      isCleanupAvailable: false,
      isKillerView: true,
      isKillerTurn: true,
      setErrorCardId: vi.fn(),
      setIsHandSheetOpen: vi.fn(),
      setIsQuestionCatalogOpen: vi.fn(),
      setIsCandidatesSheetOpen: vi.fn(),
      setIsAccuseModalOpen: vi.fn(),
      handleStartNewGame: vi.fn(),
    };
  });

  it("сохраняет список действий при повторном рендере и обновляет цель", () => {
    const { result, rerender } = renderHook((params) => useGameActions(params), { initialProps: mockParams });
    const actions = result.current.availableActions;
    rerender({ ...mockParams });
    expect(result.current.availableActions).toBe(actions);
    rerender({ ...mockParams, selectedId: "c2" });
    act(() => result.current.handleConfirmDuelAccusation());
    expect(mockParams.dispatchAction).toHaveBeenCalledWith(expect.objectContaining({ payload: { targetId: "c2" } }));
  });

  describe("Защита от невалидных действий", () => {
    it("handleKill не отправляет экшен, если сейчас не ход игрока (isHumanTurn = false)", () => {
      mockParams.isHumanTurn = false;
      mockParams.selectedId = "c2";
      const { result } = renderHook(() => useGameActions(mockParams));

      act(() => {
        result.current.handleKill();
      });

      expect(mockParams.dispatchAction).not.toHaveBeenCalled();
    });

    it("handleKill не отправляет экшен, если цель не выбрана или не передана", () => {
      mockParams.selectedId = null;
      const { result } = renderHook(() => useGameActions(mockParams));

      act(() => {
        result.current.handleKill(null as any);
      });

      expect(mockParams.dispatchAction).not.toHaveBeenCalled();
    });
  });

  describe("Отправка игровых действий через dispatchAction", () => {
    it("выбывший сосед и сам Маньяк не вызывают звук или отправку", () => {
      const state = mockParams.gameState;
      const neighbor = getAdjacentCharacters(state.board, state.killerSecretId)[0];
      neighbor.isAlive = false;
      mockParams.killerAdjacentIds = [neighbor.id, state.killerSecretId];
      for (const id of mockParams.killerAdjacentIds) {
        mockParams.selectedId = id;
        const { result } = renderHook(() => useGameActions(mockParams));
        act(() => result.current.handleKill());
      }
      expect(soundManager.play).not.toHaveBeenCalledWith("kill");
      expect(mockParams.dispatchAction).not.toHaveBeenCalled();
    });

    it("ONLINE ждёт подтверждения убийства и разоблачения", () => {
      const state = mockParams.gameState;
      state.opponent = "ONLINE";
      const id = getAdjacentCharacters(state.board, state.killerSecretId)[0].id;
      mockParams.selectedId = id;
      mockParams.killerAdjacentIds = [id];
      const { result } = renderHook(() => useGameActions(mockParams));
      act(() => result.current.handleKill());
      expect(mockParams.dispatchAction).toHaveBeenCalledOnce();
      state.mode = "SECRET_SERVICE";
      act(() => result.current.handleCaptureSpy());
      expect(mockParams.dispatchAction).toHaveBeenCalledOnce();
      const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 300);
      try {
        act(() => result.current.handleCaptureSpy());
      } finally {
        clock.mockRestore();
      }
      expect(mockParams.dispatchAction).toHaveBeenLastCalledWith(expect.objectContaining({
        type: "CAPTURE_SPY", payload: { targetId: id },
      }));
      expect(soundManager.play).not.toHaveBeenCalled();
    });

    it("handleKill отправляет экшен KILL_CHARACTER при корректных параметрах", () => {
      const state = mockParams.gameState;
      const id = getAdjacentCharacters(state.board, state.killerSecretId)[0].id;
      mockParams.killerAdjacentIds = [id];
      mockParams.selectedId = id;
      const { result } = renderHook(() => useGameActions(mockParams));

      act(() => {
        result.current.handleKill();
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "KILL_CHARACTER",
          payload: { targetId: id },
        })
      );
      expect(mockParams.setSelectedId).toHaveBeenCalledWith(null);
    });

    it("handleShift отправляет экшен SHIFT_BOARD с типом сдвига", () => {
      const { result } = renderHook(() => useGameActions(mockParams));

      act(() => {
        result.current.handleShift("ROW", 1, "LEFT");
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "SHIFT_BOARD",
          payload: { shiftType: "ROW", index: 1, direction: "LEFT" },
        })
      );
    });

    it("handleReset вызывает перезапуск игры через handleStartNewGame с параметрами матча", () => {
      const { result } = renderHook(() => useGameActions(mockParams));

      act(() => {
        result.current.handleReset();
      });

      expect(mockParams.handleStartNewGame).toHaveBeenCalledWith(
        "SKHVATKA",
        "AI",
        "KILLER",
        expect.anything(),
        expect.anything(),
        expect.anything()
      );
    });
  });

  describe("Фильтрация списков доступных действий (availableActions / targetActions / cleanupAction)", () => {
    it("cleanupAction возвращает действие зачистки, если оно доступно", () => {
      mockParams.isCleanupAvailable = true;
      const { result } = renderHook(() => useGameActions(mockParams));

      expect(result.current.availableActions).toBeInstanceOf(Array);
    });

    it("targetActions не содержит действий зачистки (cleanup_ss / cleanup_basic)", () => {
      const { result } = renderHook(() => useGameActions(mockParams));

      const hasCleanup = result.current.targetActions.some(
        (a) => a.id === "cleanup_ss" || a.id === "cleanup_basic"
      );
      expect(hasCleanup).toBe(false);
    });
  });

  describe("THIEF_HUNT: Действие 'Смена патруля' (SWEAR_IN_OFFICER)", () => {
    it("Кнопка 'Смена патруля' заблокирована (disabled: true), если игрок не выделил офицера", () => {
      const state = createInitialState("THIEF_HUNT", "AI", "DETECTIVE");
      state.currentTurn = "DETECTIVE";
      expect(state.uniformedOfficers?.length).toBeGreaterThan(0);
      expect(state.evidenceDeck.length).toBeGreaterThan(0);

      mockParams.gameState = state;
      mockParams.isHumanTurn = true;
      mockParams.isKillerTurn = false;
      mockParams.isKillerView = false;
      mockParams.selectedId = null;

      const { result } = renderHook(() => useGameActions(mockParams));

      const patrolAction = result.current.availableActions.find((a) => a.id === "patrol_call");
      expect(patrolAction).toBeDefined();
      expect(patrolAction?.disabled).toBe(true);
    });

    it("Кнопка 'Смена патруля' заблокирована (disabled: true), если выбран персонаж не из uniformedOfficers", () => {
      const state = createInitialState("THIEF_HUNT", "AI", "DETECTIVE");
      state.currentTurn = "DETECTIVE";
      const nonOfficerId = "c99_unknown";

      mockParams.gameState = state;
      mockParams.isHumanTurn = true;
      mockParams.isKillerTurn = false;
      mockParams.isKillerView = false;
      mockParams.selectedId = nonOfficerId;

      const { result } = renderHook(() => useGameActions(mockParams));

      const patrolAction = result.current.availableActions.find((a) => a.id === "patrol_call");
      expect(patrolAction).toBeDefined();
      expect(patrolAction?.disabled).toBe(true);

      act(() => {
        result.current.handleSwearInOfficer();
      });
      expect(mockParams.dispatchAction).not.toHaveBeenCalled();
    });

    it("Кнопка 'Смена патруля' активна ТОЛЬКО при выделении карточки офицера из uniformedOfficers", () => {
      const state = createInitialState("THIEF_HUNT", "AI", "DETECTIVE");
      state.currentTurn = "DETECTIVE";
      const chosenOfficerId = state.uniformedOfficers![0];

      mockParams.gameState = state;
      mockParams.isHumanTurn = true;
      mockParams.isKillerTurn = false;
      mockParams.isKillerView = false;
      mockParams.selectedId = chosenOfficerId;

      const { result } = renderHook(() => useGameActions(mockParams));

      const patrolAction = result.current.availableActions.find((a) => a.id === "patrol_call");
      expect(patrolAction).toBeDefined();
      expect(patrolAction?.disabled).toBe(false);

      act(() => {
        result.current.handleSwearInOfficer();
      });

      expect(mockParams.dispatchAction).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "SWEAR_IN_OFFICER",
          payload: { targetId: chosenOfficerId },
        })
      );
    });
  });

  describe("MEM-RES-03: таймер подсветки ошибки", () => {
    const setupMissAccuse = () => {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "AI", "KILLER");
      state.currentTurn = "DETECTIVE";
      const board = state.board.flat();
      const missTarget = board.find((c) => c.id !== state.killerSecretId)!.id;
      const secondMissTarget = board.find(
        (c) => c.id !== state.killerSecretId && c.id !== missTarget
      )!.id;
      mockParams.gameState = state;
      mockParams.isHumanTurn = true;
      mockParams.selectedId = missTarget;
      return { missTarget, secondMissTarget };
    };

    const nullCalls = () =>
      (mockParams.setErrorCardId as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
        (call: any[]) => call[0] === null
      );

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("очищает таймер подсветки при размонтировании (нет setState после unmount)", () => {
      setupMissAccuse();
      const { result, unmount } = renderHook(() => useGameActions(mockParams));

      act(() => {
        result.current.handleAccuse();
      });

      expect(mockParams.setErrorCardId).toHaveBeenCalledTimes(1);
      expect(nullCalls()).toHaveLength(0);

      unmount();

      act(() => {
        vi.advanceTimersByTime(600);
      });

      // Таймер должен быть снят в cleanup-эффекте: сброса в null после unmount нет.
      expect(nullCalls()).toHaveLength(0);
    });

    it("при повторном отказе старый таймер не сбрасывает новую подсветку раньше времени", () => {
      const { missTarget, secondMissTarget } = setupMissAccuse();
      const { result, rerender } = renderHook(
        (params: UseGameActionsParams) => useGameActions(params),
        { initialProps: mockParams }
      );

      act(() => {
        result.current.handleAccuse();
      });
      act(() => {
        vi.advanceTimersByTime(250);
      });

      mockParams = { ...mockParams, selectedId: secondMissTarget };
      rerender(mockParams);

      act(() => {
        result.current.handleAccuse();
      });

      // t = 500 мс от первого отказа: старый таймер уже очищен новым вызовом.
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(nullCalls()).toHaveLength(0);

      // Новый таймер отрабатывает ровно один раз через 500 мс после второго отказа.
      act(() => {
        vi.advanceTimersByTime(300);
      });
      expect(nullCalls()).toHaveLength(1);

      expect(mockParams.setErrorCardId).toHaveBeenNthCalledWith(1, missTarget);
      expect(mockParams.setErrorCardId).toHaveBeenNthCalledWith(2, secondMissTarget);
    });
  });

  describe("Сетевые флаги скрытой колоды (canCallPatrol / canEscapeManiac)", () => {
    it("использует canCallPatrol и canEscapeManiac при пустой замаскированной evidenceDeck", () => {
      const thiefState = createInitialState("THIEF_HUNT", "ONLINE", "DETECTIVE");
      thiefState.currentTurn = "DETECTIVE";
      thiefState.evidenceDeck = [];
      thiefState.canCallPatrol = true;
      const officerId = thiefState.uniformedOfficers![0];
      const officerChar = thiefState.board.flat().find((c) => c.id === officerId)!;

      const { result: patrolResult } = renderHook(() =>
        useGameActions({
          gameState: thiefState,
          setGameState: vi.fn(),
          dispatchAction: vi.fn(),
          isHumanTurn: true,
          selectedId: officerId,
          setSelectedId: vi.fn(),
          selectedCharacter: officerChar,
          killerAdjacentIds: [],
          detectiveAdjacentIds: [],
          activeAgentAdjacentIds: [],
          isFirstTurnKiller: false,
          isCleanupAvailable: false,
          isKillerView: false,
          isKillerTurn: false,
          setErrorCardId: vi.fn(),
          setIsHandSheetOpen: vi.fn(),
          setIsQuestionCatalogOpen: vi.fn(),
          setIsCandidatesSheetOpen: vi.fn(),
          setIsAccuseModalOpen: vi.fn(),
          handleStartNewGame: vi.fn(),
        })
      );
      const patrolBtn = patrolResult.current.availableActions.find((a) => a.id === "patrol_call");
      expect(patrolBtn?.disabled).toBe(false);

      const maniacState = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
      maniacState.currentTurn = "KILLER";
      maniacState.evidenceDeck = [];
      maniacState.canEscapeManiac = true;

      const { result: escapeResult } = renderHook(() =>
        useGameActions({
          gameState: maniacState,
          setGameState: vi.fn(),
          dispatchAction: vi.fn(),
          isHumanTurn: true,
          selectedId: null,
          setSelectedId: vi.fn(),
          selectedCharacter: null,
          killerAdjacentIds: [],
          detectiveAdjacentIds: [],
          activeAgentAdjacentIds: [],
          isFirstTurnKiller: false,
          isCleanupAvailable: false,
          isKillerView: true,
          isKillerTurn: true,
          setErrorCardId: vi.fn(),
          setIsHandSheetOpen: vi.fn(),
          setIsQuestionCatalogOpen: vi.fn(),
          setIsCandidatesSheetOpen: vi.fn(),
          setIsAccuseModalOpen: vi.fn(),
          handleStartNewGame: vi.fn(),
        })
      );
      const escapeBtn = escapeResult.current.availableActions.find((a) => a.id === "escape_maniac");
      expect(escapeBtn?.disabled).toBe(false);
    });
  });

  describe("ONLINE debounce против двойного клика (~300 мс)", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each(["ONLINE", "CONTROLLER"] as const)("locks different actions together for %s", device => {
      const gameState = createInitialState("MANIAC_VS_OPERATIVE", device === "ONLINE" ? "ONLINE" : "PVP", "KILLER");
      gameState.currentTurn = "KILLER";
      const previous = partyService.socket;
      if (device === "CONTROLLER") partyService.socket = { url: "ws://localhost/?clientType=CONTROLLER" } as WebSocket;
      try {
        const { result } = renderHook(() => useGameActions({ ...mockParams, gameState, selectedId: "c2" }));
        act(() => {
          result.current.handleRob();
          result.current.handleEscapeManiac();
          vi.advanceTimersByTime(299);
          result.current.handleRob();
        });
        expect(mockParams.dispatchAction).toHaveBeenCalledTimes(1);
        act(() => {
          vi.advanceTimersByTime(1);
          result.current.handleEscapeManiac();
        });
        expect(mockParams.dispatchAction).toHaveBeenCalledTimes(2);
      } finally {
        partyService.socket = previous;
      }
    });

    it("блокирует повторные вызовы handleShift, handleSelectDuelQuestion и handleConfirmDuelAccusation в течение 300 мс в ONLINE", () => {
      const onlineState = createInitialState("LINE_UP", "ONLINE", "KILLER");
      const dispatchAction = vi.fn();
      const { result } = renderHook(() =>
        useGameActions({
          ...mockParams,
          gameState: onlineState,
          dispatchAction,
          selectedId: "c2",
        })
      );

      act(() => {
        result.current.handleShift("ROW", 1, "FORWARD");
        result.current.handleShift("ROW", 1, "FORWARD");
      });
      expect(dispatchAction).toHaveBeenCalledTimes(1);

      act(() => {
        vi.advanceTimersByTime(300);
        result.current.handleSelectDuelQuestion("q1");
        result.current.handleSelectDuelQuestion("q1");
      });
      expect(dispatchAction).toHaveBeenCalledTimes(2);

      act(() => {
        vi.advanceTimersByTime(300);
        result.current.handleConfirmDuelAccusation();
        result.current.handleConfirmDuelAccusation();
      });
      expect(dispatchAction).toHaveBeenCalledTimes(3);
    });
  });
});
