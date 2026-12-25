// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import { GameLifecycleModals } from "../GameLifecycleModals";
import { GameScreen } from "../GameScreen";
import { createInitialState } from "../../utils/gameLogic";
import { KILL_SUSPENSE_CLIMAX_MS } from "../../utils/tvDramaturgy";
import type { GameState } from "../../types/game";

vi.mock("../../utils/audio", () => ({
  soundManager: {
    play: vi.fn(),
  },
}));

vi.mock("../../utils/haptics", () => ({
  triggerHaptic: vi.fn(),
}));

describe("GameLifecycleModals & BlindfoldCurtain: синхронизация с кинематографикой и сменой личности", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it("откладывает показ IdentityRevealModal для Оперативника до окончания кинематографики убийства (KILL_SUSPENSE_CLIMAX_MS)", () => {
    vi.useFakeTimers();
    const base = createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE");
    const allChars = base.board.flat();
    const newSecretId = base.detectiveHand[0];
    const newSecretName = allChars.find((c) => c.id === newSecretId)!.name;

    const state: GameState = {
      ...base,
      playerRole: "DETECTIVE",
      disguisedNotification: {
        roleName: "Оперативник",
        newSecretId,
        targetRole: "DETECTIVE",
      },
    };

    render(
      <GameLifecycleModals
        gameState={state}
        setGameState={vi.fn()}
        isIntroPhase={false}
        setIsIntroPhase={vi.fn()}
        isLobbyOpen={false}
        hasStartedEver={true}
        isOpponentConnected={false}
        isDetectiveView={true}
        isDetectiveTurn={true}
        allChars={allChars}
        inspectorChoices={[]}
        selectedInspectorChoiceId={null}
        setSelectedInspectorChoiceId={vi.fn()}
        isRevealConfirmed={true}
        setIsRevealConfirmed={vi.fn()}
        characterImages={{}}
        secondsElapsed={10}
        formatTimer={String}
        handleExitToMenu={vi.fn()}
        handleReset={vi.fn()}
        handleSelectInspectorRole={vi.fn()}
        requestRematch={vi.fn()}
        setFullscreenImage={vi.fn()}
      />
    );

    // Пока идёт кинематографика убийства, модалка новой личности не открыта
    expect(screen.queryByText(newSecretName)).toBeNull();

    act(() => {
      vi.advanceTimersByTime(KILL_SUSPENSE_CLIMAX_MS + 20);
    });

    expect(screen.getByText(newSecretName)).toBeDefined();
  });

  it("показывает IdentityRevealModal сразу для Маньяка (targetRole=KILLER), не ожидая kill-саспенса", () => {
    vi.useFakeTimers();
    const base = createInitialState("MANIAC_VS_OPERATIVE", "AI", "KILLER");
    const allChars = base.board.flat();
    const newSecretId = allChars[0].id;

    const state: GameState = {
      ...base,
      playerRole: "KILLER",
      disguisedNotification: {
        roleName: "Маньяк",
        newSecretId,
        targetRole: "KILLER",
      },
    };

    render(
      <GameLifecycleModals
        gameState={state}
        setGameState={vi.fn()}
        isIntroPhase={false}
        setIsIntroPhase={vi.fn()}
        isLobbyOpen={false}
        hasStartedEver={true}
        isOpponentConnected={false}
        isDetectiveView={false}
        isDetectiveTurn={false}
        allChars={allChars}
        inspectorChoices={[]}
        selectedInspectorChoiceId={null}
        setSelectedInspectorChoiceId={vi.fn()}
        isRevealConfirmed={true}
        setIsRevealConfirmed={vi.fn()}
        characterImages={{}}
        secondsElapsed={10}
        formatTimer={String}
        handleExitToMenu={vi.fn()}
        handleReset={vi.fn()}
        handleSelectInspectorRole={vi.fn()}
        requestRematch={vi.fn()}
        setFullscreenImage={vi.fn()}
      />
    );

    expect(screen.getByText(allChars[0].name)).toBeDefined();
  });

  it("в PVP не перекрывает BlindfoldCurtain поверх активного disguisedNotification и поверх кинематографики убийства", () => {
    vi.useFakeTimers();
    const base = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "KILLER");
    const allChars = base.board.flat();
    const targetCard = allChars.find((c) => c.id !== base.killerSecretId)!;

    const commonProps = {
      isHumanTurn: true,
      isDetectiveView: true,
      isDetectiveTurn: true,
      isKillerTurn: false,
      isKillerView: false,
      isAIThinking: false,
      isIntroPhase: false,
      isLobbyOpen: false,
      isOpponentConnected: false,
      isMenuOpen: false,
      setIsMenuOpen: vi.fn(),
      isLogOpen: false,
      setIsLogOpen: vi.fn(),
      isHandSheetOpen: false,
      setIsHandSheetOpen: vi.fn(),
      selectedId: null,
      setSelectedId: vi.fn(),
      selectedCharacter: null,
      allChars,
      characterImages: {},
      targetActions: [],
      isCleanupAvailable: false,
      currentRoleName: "Оперативник",
      turnTimeLeft: 60,
      secondsElapsed: 20,
      formatTimer: () => "00:20",
      handleShift: vi.fn(),
      setFullscreenImage: vi.fn(),
      onConfirmTurnReady: vi.fn(),
    };

    const { rerender } = render(<GameScreen {...commonProps} gameState={base} />);

    // 1) При убийстве + isPrivacyScreenActive=true шторка не должна появляться поверх SuspenseOverlay
    const afterKillWithCurtain: GameState = {
      ...base,
      currentTurn: "DETECTIVE",
      killCount: base.killCount + 1,
      isPrivacyScreenActive: true,
      board: base.board.map((row) =>
        row.map((c) => (c.id === targetCard.id ? { ...c, isAlive: false } : c))
      ),
    };

    act(() => {
      rerender(<GameScreen {...commonProps} gameState={afterKillWithCurtain} />);
    });

    expect(screen.getByTestId("game-suspense-overlay")).toBeDefined();
    expect(screen.queryByTestId("blindfold-curtain")).toBeNull();

    // 2) При активном disguisedNotification шторка также скрыта, даже после завершения саспенса
    const withDisguise: GameState = {
      ...afterKillWithCurtain,
      disguisedNotification: {
        roleName: "Оперативник",
        newSecretId: base.detectiveHand[0],
        targetRole: "DETECTIVE",
      },
    };

    act(() => {
      rerender(<GameScreen {...commonProps} gameState={withDisguise} />);
      vi.advanceTimersByTime(KILL_SUSPENSE_CLIMAX_MS + 100);
    });

    expect(screen.queryByTestId("game-suspense-overlay")).toBeNull();
    expect(screen.queryByTestId("blindfold-curtain")).toBeNull();

    // 3) Как только disguisedNotification закрыт, шторка становится видимой
    act(() => {
      rerender(
        <GameScreen
          {...commonProps}
          gameState={{ ...withDisguise, disguisedNotification: null }}
        />
      );
    });

    expect(screen.getByTestId("blindfold-curtain")).toBeDefined();
  });
});
