// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useAiTurn } from "../useAiTurn";
import { createInitialState } from "../../utils/gameLogic";
import type { GameState } from "../../types/game";

vi.mock("../../utils/partyPeer", () => ({
  partyService: {
    roomCode: null,
  },
}));

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../../utils/aiLogic", () => ({
  calculateNextAIMove: vi.fn((prev: GameState) => ({
    ...prev,
    currentTurn: prev.playerRole,
    turnNumber: prev.turnNumber + 1,
  })),
}));

describe("useAiTurn: пауза хода ИИ при смене личности игрока", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("ставит ход ИИ на паузу при активном disguisedNotification для роли игрока и запускает ход после закрытия уведомления", () => {
    vi.useFakeTimers();
    const base = createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE");
    const stateWithNotification: GameState = {
      ...base,
      playerRole: "DETECTIVE",
      currentTurn: "KILLER",
      disguisedNotification: {
        roleName: "Оперативник",
        newSecretId: base.detectiveHand[0],
        targetRole: "DETECTIVE",
      },
    };

    const setGameState = vi.fn();
    const setSelectedId = vi.fn();
    const setToastMessage = vi.fn();

    const { result, rerender } = renderHook(
      ({ gameState }) =>
        useAiTurn({
          gameState,
          setGameState,
          isIntroPhase: false,
          isLobbyOpen: false,
          setSelectedId,
          setToastMessage,
        }),
      { initialProps: { gameState: stateWithNotification } }
    );

    expect(result.current.isAIThinking).toBe(false);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(setGameState).not.toHaveBeenCalled();

    // После принятия новой личности уведомление очищается — ход ИИ выполняется
    rerender({
      gameState: {
        ...stateWithNotification,
        disguisedNotification: null,
      },
    });

    expect(result.current.isAIThinking).toBe(true);
    act(() => {
      vi.advanceTimersByTime(2300);
    });
    expect(setGameState).toHaveBeenCalledTimes(1);
    expect(result.current.isAIThinking).toBe(false);
  });

  it("не блокирует ход ИИ, если disguisedNotification адресован другой роли", () => {
    vi.useFakeTimers();
    const base = createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE");
    const stateForKiller: GameState = {
      ...base,
      playerRole: "DETECTIVE",
      currentTurn: "KILLER",
      disguisedNotification: {
        roleName: "Маньяк",
        newSecretId: base.board[0][0].id,
        targetRole: "KILLER",
      },
    };

    const setGameState = vi.fn();
    const { result } = renderHook(() =>
      useAiTurn({
        gameState: stateForKiller,
        setGameState,
        isIntroPhase: false,
        isLobbyOpen: false,
        setSelectedId: vi.fn(),
        setToastMessage: vi.fn(),
      })
    );

    expect(result.current.isAIThinking).toBe(true);
    act(() => {
      vi.advanceTimersByTime(2300);
    });
    expect(setGameState).toHaveBeenCalledTimes(1);
  });
});
