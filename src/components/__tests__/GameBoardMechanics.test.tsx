// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { GameBoard } from "../GameBoard";
import { createInitialState } from "../../utils/gameLogic";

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

describe("GameBoard: анимация патруля (THIEF_HUNT) и предпросмотр карты на реальном поле (handPreviewId)", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    cleanup();
  });

  it("показывает patrol-depart-fade на старой клетке и patrol-enter-pulse на новой при переезде патруля и очищает их по таймеру", () => {
    vi.useFakeTimers();
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const flat = state.board.flat();
    const oldOfficer = flat[0].id;
    const stayedOfficer = flat[1].id;
    const newOfficer = flat[2].id;

    const { rerender, unmount } = render(
      <GameBoard
        board={state.board}
        mode="THIEF_HUNT"
        selectedCharacterId={null}
        onSelectCharacter={vi.fn()}
        onShift={vi.fn()}
        isHumanTurn={true}
        uniformedOfficerIds={[oldOfficer, stayedOfficer]}
      />
    );

    expect(screen.queryByTestId("patrol-enter-pulse")).toBeNull();
    expect(screen.queryByTestId("patrol-depart-fade")).toBeNull();

    act(() => {
      rerender(
        <GameBoard
          board={state.board}
          mode="THIEF_HUNT"
          selectedCharacterId={null}
          onSelectCharacter={vi.fn()}
          onShift={vi.fn()}
          isHumanTurn={true}
          uniformedOfficerIds={[stayedOfficer, newOfficer]}
        />
      );
    });

    expect(screen.getByTestId("patrol-enter-pulse")).toBeDefined();
    expect(screen.getByTestId("patrol-depart-fade")).toBeDefined();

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
});
