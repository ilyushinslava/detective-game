// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup, within } from "@testing-library/react";
import { GameBoard } from "../GameBoard";
import { GameScreen } from "../GameScreen";
import { GameLifecycleModals } from "../GameLifecycleModals";
import { useAiTurn } from "../../hooks/useAiTurn";
import { createInitialState, getAdjacentCharacters, killCharacter } from "../../utils/gameLogic";
import { gameReducer } from "../../utils/gameReducer";
import { KILL_SUSPENSE_BUILDUP_MS, KILL_SUSPENSE_CLIMAX_MS } from "../../utils/tvDramaturgy";
import type { GameState } from "../../types/game";

const { mockCalculateNextAIMove } = vi.hoisted(() => ({
  mockCalculateNextAIMove: vi.fn<(state: GameState) => GameState>(),
}));

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  return {
    ...actual,
    AnimatePresence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock("../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../../utils/aiLogic", () => ({
  calculateNextAIMove: (state: GameState) => mockCalculateNextAIMove(state),
}));

vi.mock("../../utils/partyPeer", () => ({
  partyService: {
    roomCode: null,
    sendAction: vi.fn(),
  },
}));

describe("GameBoard: анимация патруля (THIEF_HUNT), handPreviewId и E2E-цикл Оперативника", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    mockCalculateNextAIMove.mockReset();
    cleanup();
  });

  it("показывает patrol-depart-fade строго на старой клетке, patrol-enter-pulse строго на новой, а остальные патрульные остаются статичными", () => {
    vi.useFakeTimers();
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const oldOfficer = state.board[0][0].id;
    const stayedOfficer1 = state.board[0][1].id;
    const stayedOfficer2 = state.board[1][2].id;
    const newOfficer = state.board[0][2].id;

    const { container, rerender, unmount } = render(
      <GameBoard
        board={state.board}
        mode="THIEF_HUNT"
        lastShift={null}
        selectedCharacterId={null}
        onSelectCharacter={vi.fn()}
        onShift={vi.fn()}
        isHumanTurn={true}
        uniformedOfficerIds={[oldOfficer, stayedOfficer1, stayedOfficer2]}
      />
    );

    expect(screen.queryByTestId("patrol-enter-pulse")).toBeNull();
    expect(screen.queryByTestId("patrol-depart-fade")).toBeNull();

    act(() => {
      rerender(
        <GameBoard
          board={state.board}
          mode="THIEF_HUNT"
          lastShift={null}
          selectedCharacterId={null}
          onSelectCharacter={vi.fn()}
          onShift={vi.fn()}
          isHumanTurn={true}
          uniformedOfficerIds={[stayedOfficer1, stayedOfficer2, newOfficer]}
        />
      );
    });

    const oldCell = container.querySelector<HTMLElement>('[data-board-cell="0,0"]')!;
    const stayedCell1 = container.querySelector<HTMLElement>('[data-board-cell="0,1"]')!;
    const stayedCell2 = container.querySelector<HTMLElement>('[data-board-cell="1,2"]')!;
    const newCell = container.querySelector<HTMLElement>('[data-board-cell="0,2"]')!;

    // Старая клетка: только patrol-depart-fade
    expect(within(oldCell).getByTestId("patrol-depart-fade")).toBeDefined();
    expect(within(oldCell).queryByTestId("patrol-enter-pulse")).toBeNull();

    // Новая клетка: только patrol-enter-pulse
    expect(within(newCell).getByTestId("patrol-enter-pulse")).toBeDefined();
    expect(within(newCell).queryByTestId("patrol-depart-fade")).toBeNull();

    // Неподвижные патрульные и все остальные клетки не получают анимации переезда
    expect(within(stayedCell1).queryByTestId("patrol-depart-fade")).toBeNull();
    expect(within(stayedCell1).queryByTestId("patrol-enter-pulse")).toBeNull();
    expect(within(stayedCell2).queryByTestId("patrol-depart-fade")).toBeNull();
    expect(within(stayedCell2).queryByTestId("patrol-enter-pulse")).toBeNull();

    expect(screen.getAllByTestId("patrol-depart-fade")).toHaveLength(1);
    expect(screen.getAllByTestId("patrol-enter-pulse")).toHaveLength(1);

    // Через 850 мс таймер сбрасывает patrolTransition и оверлеи исчезают
    act(() => {
      vi.advanceTimersByTime(900);
    });

    expect(screen.queryByTestId("patrol-enter-pulse")).toBeNull();
    expect(screen.queryByTestId("patrol-depart-fade")).toBeNull();

    unmount();
  });

  it("при активном handPreviewId блокирует стрелки сдвига, подсвечивает целевую карту и передаёт 2-й тап в onSelectCharacter", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const targetChar = state.board[1][2];
    const onSelectCharacter = vi.fn();
    const onShift = vi.fn();

    const { container } = render(
      <GameBoard
        board={state.board}
        mode="MANIAC_VS_OPERATIVE"
        lastShift={null}
        selectedCharacterId={null}
        handPreviewId={targetChar.id}
        onSelectCharacter={onSelectCharacter}
        onShift={onShift}
        isHumanTurn={true}
      />
    );

    // Все 20 стрелок сдвига (5x4) должны быть disabled во время предпросмотра карты
    const shiftButtons = Array.from(container.querySelectorAll<HTMLButtonElement>("button"));
    expect(shiftButtons.length).toBe(20);
    for (const btn of shiftButtons) {
      expect(btn.disabled).toBe(true);
    }

    fireEvent.click(shiftButtons[0]);
    expect(onShift).not.toHaveBeenCalled();

    // 2-й тап по подсвеченной карте на поле вызывает onSelectCharacter с её id (подтверждение в GameScreen)
    fireEvent.click(screen.getByText(targetChar.name));
    expect(onSelectCharacter).toHaveBeenCalledWith(targetChar.id);
  });

  it("E2E Оперативника: убийство ИИ → кинематографика killed → окно новой личности → закрытие → ИИ продолжает партию", () => {
    vi.useFakeTimers();

    const base = createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE");
    const targetDetectiveId = base.detectiveSecretId;
    const backupCard = base.board
      .flat()
      .find(
        (c) =>
          c.isAlive &&
          !c.isExonerated &&
          c.id !== targetDetectiveId &&
          c.id !== base.killerSecretId
      )!;
    const adjacentKiller = getAdjacentCharacters(base.board, targetDetectiveId).find(
      (c) => c.id !== backupCard.id
    )!;

    const initialState: GameState = {
      ...base,
      currentTurn: "KILLER",
      playerRole: "DETECTIVE",
      detectiveHand: [backupCard.id],
      killerSecretId: adjacentKiller.id,
    };

    // 1-й ход ИИ: убивает Оперативника (после чего ход переходит к DETECTIVE, но с disguisedNotification)
    // 2-й ход ИИ: после закрытия модалки и хода Оперативника ИИ делает обычный сдвиг и возвращает ход DETECTIVE
    mockCalculateNextAIMove
      .mockImplementationOnce((prev) => killCharacter(prev, prev.detectiveSecretId))
      .mockImplementationOnce((prev) =>
        gameReducer(prev, {
          type: "SHIFT_BOARD",
          payload: { shiftType: "ROW", index: 0, direction: "FORWARD" },
          senderId: "ai",
        })
      );

    function OperativeE2EHarness() {
      const [gameState, setGameState] = React.useState<GameState>(initialState);
      const [selectedId, setSelectedId] = React.useState<string | null>(null);
      const [isRevealConfirmed, setIsRevealConfirmed] = React.useState(false);
      const logRef = React.useRef<HTMLDivElement>(null);
      const allChars = React.useMemo(() => gameState.board.flat(), [gameState.board]);

      useAiTurn({
        gameState,
        setGameState,
        isIntroPhase: false,
        isLobbyOpen: false,
        setSelectedId,
        setToastMessage: vi.fn(),
      });

      const handleShift = (
        type: "ROW" | "COL",
        index: number,
        direction: "FORWARD" | "BACKWARD"
      ) => {
        setGameState((prev) =>
          gameReducer(prev, {
            type: "SHIFT_BOARD",
            payload: { shiftType: type, index, direction },
            senderId: "local",
          })
        );
      };

      const isHumanTurn = gameState.currentTurn === "DETECTIVE";

      return (
        <>
          <div data-testid="e2e-turn">{gameState.currentTurn}</div>
          <div data-testid="e2e-secret">{gameState.detectiveSecretId}</div>
          <GameScreen
            gameState={gameState}
            isHumanTurn={isHumanTurn}
            currentRoleName={isHumanTurn ? "Оперативник" : "Маньяк"}
            actionPanelRoleName="Оперативник"
            pillClasses=""
            dotClasses=""
            secondsElapsed={10}
            formatTimer={() => "00:10"}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            killerAdjacentIds={[]}
            detectiveAdjacentIds={[]}
            activeAgentAdjacentIds={[]}
            showKillerRole={false}
            setShowKillerRole={vi.fn()}
            showDetectiveRole={false}
            setShowDetectiveRole={vi.fn()}
            showSpyP1Role={false}
            setShowSpyP1Role={vi.fn()}
            showSpyP2Role={false}
            setShowSpyP2Role={vi.fn()}
            role1Name="Маньяк"
            role2Name="Оперативник"
            killerNameText="••••••••"
            detectiveNameText="••••••••"
            canPeekKiller={false}
            canPeekDetective={true}
            isPVP={false}
            myRoleColor="blue"
            myCharacterId={gameState.detectiveSecretId}
            effectiveRadarTargetId={null}
            effectiveRadarCellIds={[]}
            effectiveRadarColorClass={null}
            errorCardId={null}
            targetActions={[]}
            isCleanupAvailable={false}
            isDetectiveView={true}
            isDetectiveTurn={isHumanTurn}
            isKillerTurn={!isHumanTurn}
            isHandSheetOpen={false}
            setIsHandSheetOpen={vi.fn()}
            isLogOpen={false}
            setIsLogOpen={vi.fn()}
            unreadLogCount={0}
            setUnreadLogCount={vi.fn()}
            logContainerRef={logRef}
            allChars={allChars}
            handleReset={vi.fn()}
            handleShift={handleShift}
            setIsMenuOpen={vi.fn()}
          />
          <GameLifecycleModals
            gameState={gameState}
            setGameState={setGameState}
            isIntroPhase={false}
            setIsIntroPhase={vi.fn()}
            isLobbyOpen={false}
            hasStartedEver={true}
            isOpponentConnected={false}
            isDetectiveView={true}
            isDetectiveTurn={isHumanTurn}
            allChars={allChars}
            inspectorChoices={[]}
            selectedInspectorChoiceId={null}
            setSelectedInspectorChoiceId={vi.fn()}
            isRevealConfirmed={isRevealConfirmed}
            setIsRevealConfirmed={setIsRevealConfirmed}
            characterImages={{}}
            secondsElapsed={10}
            formatTimer={String}
            handleExitToMenu={vi.fn()}
            handleReset={vi.fn()}
            handleSelectInspectorRole={vi.fn()}
            requestRematch={vi.fn()}
            setFullscreenImage={vi.fn()}
          />
        </>
      );
    }

    const { container } = render(<OperativeE2EHarness />);

    // 1. ИИ Маньяка делает ход (AI_TURN_DELAY_MS = 2200 мс) и убивает Оперативника
    act(() => {
      vi.advanceTimersByTime(2250);
    });

    expect(mockCalculateNextAIMove).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("e2e-secret").textContent).toBe(backupCard.id);

    // 2. Запускается кинематографика killed, а модалка новой личности ещё скрыта
    const overlay = screen.getByTestId("game-suspense-overlay");
    expect(overlay.getAttribute("data-suspense-outcome")).toBe("killed");
    expect(overlay.getAttribute("data-suspense-phase")).toBe("buildup");
    expect(screen.queryByRole("button", { name: /Принять личность/i })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(KILL_SUSPENSE_BUILDUP_MS + 20);
    });
    expect(screen.getByTestId("game-suspense-overlay").getAttribute("data-suspense-phase")).toBe("reveal");
    expect(screen.getByTestId("game-suspense-overlay-stamp").textContent).toBe("УБИТ");

    // 3. После завершения кинематографики открывается окно новой личности Оперативника
    act(() => {
      vi.advanceTimersByTime(KILL_SUSPENSE_CLIMAX_MS);
    });
    expect(screen.queryByTestId("game-suspense-overlay")).toBeNull();
    const acceptBtn = screen.getByRole("button", { name: /Принять личность/i });
    expect(acceptBtn).toBeDefined();
    expect(screen.getAllByText(backupCard.name).length).toBeGreaterThan(0);

    // 4. Закрываем окно новой личности
    fireEvent.click(acceptBtn);
    expect(screen.queryByRole("button", { name: /Принять личность/i })).toBeNull();

    // 5. Оперативник совершает свой ход (сдвиг), ход переходит к ИИ, и ИИ продолжает партию
    const shiftBtn = container.querySelector<HTMLButtonElement>("main button")!;
    expect(shiftBtn.disabled).toBe(false);
    fireEvent.click(shiftBtn);
    expect(screen.getByTestId("e2e-turn").textContent).toBe("KILLER");

    act(() => {
      vi.advanceTimersByTime(2250);
    });
    expect(mockCalculateNextAIMove).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("e2e-turn").textContent).toBe("DETECTIVE");
  });
});
