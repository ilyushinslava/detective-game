// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useMatchEndHandler } from "../useMatchEndHandler";
import { soundManager } from "../../utils/audio";
import type { GameState } from "../../types/game";

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
}));

describe("useMatchEndHandler", () => {
  const createMockGameState = (overrides?: Partial<GameState>): GameState => ({
    mode: "MANIAC_VS_OPERATIVE",
    opponent: "AI",
    playerRole: "DETECTIVE",
    winner: undefined,
    gridSize: 3,
    characters: [],
    clues: [],
    log: [],
    turn: 1,
    currentTurn: "DETECTIVE",
    history: [],
    future: [],
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([0, 2])("определяет победу по постоянному месту %i после смены хода", mySpyIndex => {
    const record = vi.fn();
    const gameState = createMockGameState({
      mode: "SECRET_SERVICE", winner: "DETECTIVE", activeSpyIndex: 0, mySpyIndex,
      spies: [0, 0, 4].map((trophies, i) => ({ id: String(i), trophies })),
    });
    renderHook(() => useMatchEndHandler({ gameState, matchResultRecordedRef: { current: false }, recordMatchResult: record }));
    expect(record).toHaveBeenCalledWith(mySpyIndex === 2, expect.anything());
  });

  it("передаёт ничью без штрафа и звука поражения", () => {
    const record = vi.fn();
    const gameState = createMockGameState({ mode: "LINE_UP", winner: "DRAW" });
    renderHook(() => useMatchEndHandler({ gameState, matchResultRecordedRef: { current: false }, recordMatchResult: record }));
    expect(record).toHaveBeenCalledWith("draw", expect.objectContaining({ outcome: "draw", mmrDelta: 0 }));
    expect(soundManager.play).not.toHaveBeenCalled();
  });

  it("не вызывает recordMatchResult, если победитель еще не определен", () => {
    const mockRecord = vi.fn();
    const matchRecordedRef = { current: false };

    renderHook(() =>
      useMatchEndHandler({
        gameState: createMockGameState({ winner: undefined }),
        matchResultRecordedRef: matchRecordedRef,
        recordMatchResult: mockRecord,
      })
    );

    expect(mockRecord).not.toHaveBeenCalled();
    expect(matchRecordedRef.current).toBe(false);
  });

  it("вызывает recordMatchResult с +25 MMR при победе сыщика в офлайн-игре с ИИ", async () => {
    const mockRecord = vi.fn().mockResolvedValue({ newMmr: 1025, mmrDelta: 25 });
    const mockOnRating = vi.fn();
    const matchRecordedRef = { current: false };

    renderHook(() =>
      useMatchEndHandler({
        gameState: createMockGameState({
          winner: "DETECTIVE",
          playerRole: "DETECTIVE",
          opponent: "AI",
          mode: "MANIAC_VS_OPERATIVE",
        }),
        matchResultRecordedRef: matchRecordedRef,
        recordMatchResult: mockRecord,
        secondsElapsed: 85,
        onRatingCalculated: mockOnRating,
      })
    );

    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockRecord).toHaveBeenCalledWith(
      true,
      expect.objectContaining({
        mode: "MANIAC_VS_OPERATIVE",
        winnerRole: "DETECTIVE",
        role: "DETECTIVE",
        durationSeconds: 85,
        mmrDelta: 25,
      })
    );
    expect(matchRecordedRef.current).toBe(true);

    // Дожидаемся разрешения промиса для onRatingCalculated
    await vi.waitFor(() => {
      expect(mockOnRating).toHaveBeenCalledWith({
        newMmr: 1025,
        mmrDelta: 25,
        isWin: true,
      });
    });
  });

  it("вызывает recordMatchResult с -20 MMR при поражении сыщика", async () => {
    const mockRecord = vi.fn().mockResolvedValue({ newMmr: 980, mmrDelta: -20 });
    const mockOnRating = vi.fn();
    const matchRecordedRef = { current: false };

    renderHook(() =>
      useMatchEndHandler({
        gameState: createMockGameState({
          winner: "KILLER",
          playerRole: "DETECTIVE",
          opponent: "AI",
          mode: "THIEF_HUNT",
        }),
        matchResultRecordedRef: matchRecordedRef,
        recordMatchResult: mockRecord,
        secondsElapsed: 110,
        onRatingCalculated: mockOnRating,
      })
    );

    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockRecord).toHaveBeenCalledWith(
      false,
      expect.objectContaining({
        mode: "THIEF_HUNT",
        winnerRole: "KILLER",
        role: "DETECTIVE",
        durationSeconds: 110,
        mmrDelta: -20,
      })
    );
    expect(matchRecordedRef.current).toBe(true);
  });

  it("гарантирует однократную запись: повторный ререндер не дублирует вызов", () => {
    const mockRecord = vi.fn();
    const matchRecordedRef = { current: false };

    const { rerender } = renderHook(
      ({ state }) =>
        useMatchEndHandler({
          gameState: state,
          matchResultRecordedRef: matchRecordedRef,
          recordMatchResult: mockRecord,
        }),
      {
        initialProps: {
          state: createMockGameState({ winner: "DETECTIVE", playerRole: "DETECTIVE" }),
        },
      }
    );

    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(matchRecordedRef.current).toBe(true);

    // Повторный рендер со стейтом победителя
    rerender({
      state: createMockGameState({ winner: "DETECTIVE", playerRole: "DETECTIVE" }),
    });

    // Количество вызовов по-прежнему ровно 1
    expect(mockRecord).toHaveBeenCalledTimes(1);
  });

  it("фиксирует результат реванша один раз с отдельным идентификатором", () => {
    const record = vi.fn();
    const matchResultRecordedRef = { current: false };
    const finished = createMockGameState({ winner: "DETECTIVE", opponent: "AI" });
    const { rerender } = renderHook(({ gameState }) => useMatchEndHandler({
      gameState, matchResultRecordedRef, recordMatchResult: record,
    }), { initialProps: { gameState: finished } });

    rerender({ gameState: { ...finished } });
    rerender({ gameState: { ...finished, winner: null } });
    rerender({ gameState: { ...finished, winner: "KILLER" } });
    rerender({ gameState: { ...finished, winner: "KILLER" } });

    expect(record).toHaveBeenCalledTimes(2);
    const ids = record.mock.calls.map(([, details]) => details.matchId);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
  });

  it("передаёт запись и начисление онлайн-результата серверному восстановлению", () => {
    const mockAwardPrize = vi.fn();
    const mockRecord = vi.fn();
    const matchRecordedRef = { current: false };

    renderHook(() =>
      useMatchEndHandler({
        gameState: createMockGameState({
          winner: "DETECTIVE",
          playerRole: "DETECTIVE",
          opponent: "ONLINE",
          matchPot: 500,
        }),
        matchResultRecordedRef: matchRecordedRef,
        awardPrize: mockAwardPrize,
        recordMatchResult: mockRecord,
      })
    );

    expect(mockAwardPrize).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it("не записывает результат и не начисляет приз при gameEndReason MATCH_ANNULLED", () => {
    const mockAwardPrize = vi.fn();
    const mockRecord = vi.fn();
    const matchRecordedRef = { current: false };

    renderHook(() =>
      useMatchEndHandler({
        gameState: createMockGameState({
          winner: "DETECTIVE",
          playerRole: "DETECTIVE",
          opponent: "ONLINE",
          matchPot: 500,
          gameEndReason: "MATCH_ANNULLED",
          gameResult: { winner: null, reason: "DRAW_DISCONNECT" },
        }),
        matchResultRecordedRef: matchRecordedRef,
        awardPrize: mockAwardPrize,
        recordMatchResult: mockRecord,
      })
    );

    expect(mockRecord).not.toHaveBeenCalled();
    expect(mockAwardPrize).not.toHaveBeenCalled();
  });

  it("не записывает результат при gameResult.reason DRAW_DISCONNECT даже с победителем", () => {
    const mockAwardPrize = vi.fn();
    const mockRecord = vi.fn();
    const matchRecordedRef = { current: false };

    renderHook(() =>
      useMatchEndHandler({
        gameState: createMockGameState({
          winner: "DETECTIVE",
          playerRole: "DETECTIVE",
          opponent: "ONLINE",
          matchPot: 500,
          gameResult: { winner: "DETECTIVE", reason: "DRAW_DISCONNECT" },
        }),
        matchResultRecordedRef: matchRecordedRef,
        awardPrize: mockAwardPrize,
        recordMatchResult: mockRecord,
      })
    );

    expect(mockRecord).not.toHaveBeenCalled();
    expect(mockAwardPrize).not.toHaveBeenCalled();
  });
});
