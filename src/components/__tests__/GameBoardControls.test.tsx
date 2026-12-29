// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { GameBoard, getShiftIndicator } from "../GameBoard";
import type { Character } from "../../types/game";

describe("GameBoard Controls", () => {
  const createMockBoard = (): Character[][] => {
    const board: Character[][] = [];
    let idCounter = 1;
    for (let r = 0; r < 5; r++) {
      const row: Character[] = [];
      for (let c = 0; c < 5; c++) {
        row.push({
          id: `c${idCounter}`,
          name: `Char ${idCounter}`,
          isAlive: true,
          isExonerated: false
        });
        idCounter++;
      }
      board.push(row);
    }
    return board;
  };

  const createCustomBoard = (size: number): Character[][] => {
    const board: Character[][] = [];
    let idCounter = 1;
    for (let r = 0; r < size; r++) {
      const row: Character[] = [];
      for (let c = 0; c < size; c++) {
        row.push({
          id: `c${idCounter}`,
          name: `Char ${idCounter}`,
          isAlive: true,
          isExonerated: false,
        });
        idCounter++;
      }
      board.push(row);
    }
    return board;
  };

  const defaultProps = {
    mode: "SKHVATKA" as const,
    board: createMockBoard(),
    selectedCharacterId: null,
    killerAdjacentIds: [],
    detectiveAdjacentIds: [],
    showKillerHints: false,
    showDetectiveHints: false,
    lastShift: null,
    onShift: vi.fn(),
    onSelectCharacter: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("updates the click lock on unchanged cards when the AI yields the turn", () => {
    const { rerender } = render(<GameBoard {...defaultProps} isModalOpen />);
    const card = screen.getByText("Char 1");
    fireEvent.click(card);
    expect(defaultProps.onSelectCharacter).not.toHaveBeenCalled();
    rerender(<GameBoard {...defaultProps} isModalOpen={false} />);
    fireEvent.click(card);
    expect(defaultProps.onSelectCharacter).toHaveBeenCalledWith("c1");
    rerender(<GameBoard {...defaultProps} isModalOpen />);
    fireEvent.click(card);
    expect(defaultProps.onSelectCharacter).toHaveBeenCalledTimes(1);
  });

  it("вызывает onCardClick (onSelectCharacter) при клике на свободную карточку персонажа", () => {
    const mockOnSelect = vi.fn();
    render(<GameBoard {...defaultProps} onSelectCharacter={mockOnSelect} />);
    
    const card = screen.getByText("Char 1");
    expect(card).toBeDefined();
    fireEvent.click(card);
    
    expect(mockOnSelect).toHaveBeenCalledWith("c1");
  });

  it("вызывает onShift при клике на доступную кнопку маневра столбца", () => {
    const mockOnShift = vi.fn();
    const { container } = render(<GameBoard {...defaultProps} onShift={mockOnShift} />);
    
    const buttons = Array.from(container.querySelectorAll("button"));
    const shiftBtn = buttons[0];
    
    expect(shiftBtn).toBeDefined();
    fireEvent.click(shiftBtn);
    
    expect(mockOnShift).toHaveBeenCalledWith("COL", 0, expect.any(String));
  });

  it("блокирует кнопку маневра (disabled) при наличии blockedShift", () => {
    const mockOnShift = vi.fn();
    const { container } = render(
      <GameBoard 
        {...defaultProps} 
        onShift={mockOnShift} 
        blockedShift={{ type: "COL", index: 0 }} 
      />
    );
    
    const buttons = Array.from(container.querySelectorAll("button"));
    const shiftBtn = buttons[0];
    
    expect(shiftBtn).toBeDefined();
    expect(shiftBtn.disabled).toBe(true);
    
    fireEvent.click(shiftBtn);
    expect(mockOnShift).not.toHaveBeenCalled();
  });

  it("блокирует обратный маневр (isOppositeShift) для предотвращения мгновенной отмены хода", () => {
    const mockOnShift = vi.fn();
    const { container } = render(
      <GameBoard 
        {...defaultProps} 
        onShift={mockOnShift} 
        lastShift={{ type: "ROW", index: 1, direction: "FORWARD" }} 
      />
    );
    
    // Ищем все заблокированные кнопки. Должна быть ровно одна (обратный маневр).
    const disabledButtons = Array.from(container.querySelectorAll("button")).filter(b => b.disabled);
    
    expect(disabledButtons.length).toBe(1);
    
    fireEvent.click(disabledButtons[0]);
    expect(mockOnShift).not.toHaveBeenCalled();
  });

  it("renders expanded 6x6 grid with 36 cards and allows selecting corner card", () => {
    const mockOnSelect = vi.fn();
    const mockOnShift = vi.fn();
    const board6x6 = createCustomBoard(6);
    const { container } = render(
      <GameBoard
        {...defaultProps}
        mode="SECRET_SERVICE"
        board={board6x6}
        onSelectCharacter={mockOnSelect}
        onShift={mockOnShift}
      />
    );

    const lastCard = screen.getByText("Char 36");
    expect(lastCard).toBeDefined();
    fireEvent.click(lastCard);
    expect(mockOnSelect).toHaveBeenCalledWith("c36");

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons.length).toBe(24);

    fireEvent.click(buttons[5]);
    expect(mockOnShift).toHaveBeenCalledWith("COL", 5, expect.any(String));
  });

  it("renders expanded 7x7 grid with 49 cards and 28 shift buttons", () => {
    const mockOnSelect = vi.fn();
    const mockOnShift = vi.fn();
    const board7x7 = createCustomBoard(7);
    const { container } = render(
      <GameBoard
        {...defaultProps}
        mode="SECRET_SERVICE"
        board={board7x7}
        onSelectCharacter={mockOnSelect}
        onShift={mockOnShift}
      />
    );

    const lastCard = screen.getByText("Char 49");
    expect(lastCard).toBeDefined();
    fireEvent.click(lastCard);
    expect(mockOnSelect).toHaveBeenCalledWith("c49");

    const buttons = Array.from(container.querySelectorAll("button"));
    expect(buttons.length).toBe(28);

    const rowButtons = buttons.slice(7, 14);
    fireEvent.click(rowButtons[6]);
    expect(mockOnShift).toHaveBeenCalledWith("ROW", 6, expect.any(String));
  });

  it.each([6, 7])(
    "в SECRET_SERVICE %ix%i скрывает подписи имён в ячейках на <640px и показывает выбранную цель и статус в плоской строке",
    (size) => {
      const boardExpanded = createCustomBoard(size);
      boardExpanded[0][1] = { ...boardExpanded[0][1], isExonerated: true };
      boardExpanded[0][2] = { ...boardExpanded[0][2], isAlive: false, unmaskedSpyIndex: 0 };

      const { container, rerender } = render(
        <GameBoard
          {...defaultProps}
          mode="SECRET_SERVICE"
          board={boardExpanded}
          selectedCharacterId="c2"
        />
      );

      const namePlates = container.querySelectorAll(".character-name-plate");
      expect(namePlates.length).toBe(size * size);
      expect(namePlates[0].className).toContain("hidden");
      expect(namePlates[0].className).toContain("sm:flex");

      const readout = container.querySelector('[aria-live="polite"]');
      expect(readout).not.toBeNull();
      expect(readout?.className).toContain("sm:hidden");
      expect(readout?.textContent).toContain("#02");
      expect(readout?.textContent).toContain("Char 2");
      expect(readout?.textContent).toContain("АЛИБИ");

      rerender(
        <GameBoard
          {...defaultProps}
          mode="SECRET_SERVICE"
          board={boardExpanded}
          selectedCharacterId="c3"
        />
      );
      expect(readout?.textContent).toContain("#03");
      expect(readout?.textContent).toContain("Char 3");
      expect(readout?.textContent).toContain("РАСКРЫТ");
    }
  );

  describe("gridShift indication & regression", () => {
    it("при вызове маневра колонки colIndex: 2, direction: 'up' в стейт индикации попадает ровно { type: 'col', index: 2, direction: 'up' }, а не противоположное направление", () => {
      // BACKWARD для COL соответствует стрелке вверх (up)
      const indicator = getShiftIndicator("COL", 2, "BACKWARD");
      expect(indicator).toEqual({ type: "col", index: 2, direction: "up" });
      expect(indicator.direction).not.toBe("down");
      expect(indicator.type).toBe("col");
      expect(indicator.index).toBe(2);

      // FORWARD для COL соответствует стрелке вниз (down)
      const indicatorDown = getShiftIndicator("COL", 2, "FORWARD");
      expect(indicatorDown).toEqual({ type: "col", index: 2, direction: "down" });
      expect(indicatorDown.direction).not.toBe("up");

      // FORWARD для ROW соответствует стрелке вправо (right)
      const indicatorRight = getShiftIndicator("ROW", 1, "FORWARD");
      expect(indicatorRight).toEqual({ type: "row", index: 1, direction: "right" });
      expect(indicatorRight.direction).not.toBe("left");

      // BACKWARD для ROW соответствует стрелке влево (left)
      const indicatorLeft = getShiftIndicator("ROW", 1, "BACKWARD");
      expect(indicatorLeft).toEqual({ type: "row", index: 1, direction: "left" });
      expect(indicatorLeft.direction).not.toBe("right");
    });

    it("при клике на стрелку col-up-2 кратковременно подсвечивается ровно col-up-2 (250 мс), а затем сбрасывается в null", () => {
      vi.useFakeTimers();
      const mockOnShift = vi.fn();
      const { getByTestId } = render(<GameBoard {...defaultProps} onShift={mockOnShift} />);

      const colUp2 = getByTestId("col-up-2");
      const colDown2 = getByTestId("col-down-2");

      expect(colUp2.getAttribute("data-active-shift")).toBeNull();
      expect(colDown2.getAttribute("data-active-shift")).toBeNull();

      fireEvent.click(colUp2);

      expect(mockOnShift).toHaveBeenCalledWith("COL", 2, "BACKWARD");
      expect(colUp2.getAttribute("data-active-shift")).toBe("true");
      expect(colDown2.getAttribute("data-active-shift")).toBeNull();

      // Спустя 250 мс подсветка обязана сброситься в null
      act(() => {
        vi.advanceTimersByTime(250);
      });

      expect(colUp2.getAttribute("data-active-shift")).toBeNull();
      expect(colDown2.getAttribute("data-active-shift")).toBeNull();
      vi.useRealTimers();
    });

    it("отсутствует персистентная подсветка стрелки на основе lastShift, противоположная стрелка заблокирована", () => {
      const { getByTestId } = render(
        <GameBoard
          {...defaultProps}
          lastShift={{ type: "COL", index: 2, direction: "BACKWARD" }}
        />
      );

      const colUp2 = getByTestId("col-up-2");
      const colDown2 = getByTestId("col-down-2");

      // Никакой персистентной подсветки от lastShift быть не должно:
      expect(colUp2.getAttribute("data-active-shift")).toBeNull();
      expect(colDown2.getAttribute("data-active-shift")).toBeNull();
      // Противоположная стрелка заблокирована правилом запрета обратного хода (Anti-Undo):
      expect(colDown2.disabled).toBe(true);
    });

    it("при клике на стрелку 3-го ряда (row-left-2) подсвечивается строго row-left-2, а соседний 4-й ряд (row-left-3) не подсвечивается", () => {
      const mockOnShift = vi.fn();
      const { getByTestId } = render(<GameBoard {...defaultProps} onShift={mockOnShift} />);

      const rowLeft2 = getByTestId("row-left-2");
      const rowLeft3 = getByTestId("row-left-3");
      const rowRight2 = getByTestId("row-right-2");

      fireEvent.click(rowLeft2);

      expect(mockOnShift).toHaveBeenCalledWith("ROW", 2, "BACKWARD");
      expect(rowLeft2.getAttribute("data-active-shift")).toBe("true");
      expect(rowLeft3.getAttribute("data-active-shift")).toBeNull();
      expect(rowRight2.getAttribute("data-active-shift")).toBeNull();
    });

    it("горизонтальные и вертикальные стрелки сдвига используют единую SVG-геометрию и одинаковые состояния Anti-Undo", () => {
      const { getByTestId } = render(
        <GameBoard
          {...defaultProps}
          lastShift={{ type: "ROW", index: 1, direction: "FORWARD" }}
        />
      );

      const colUp0 = getByTestId("col-up-0");
      const colDown0 = getByTestId("col-down-0");
      const rowLeft0 = getByTestId("row-left-0");
      const rowRight0 = getByTestId("row-right-0");

      const svgs = [colUp0, colDown0, rowLeft0, rowRight0].map((btn) =>
        btn.querySelector('[data-testid="shift-arrow-svg"]')
      );
      svgs.forEach((svg) => {
        expect(svg).not.toBeNull();
        expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
        expect(svg?.getAttribute("stroke-width")).toBe("2.25");
        expect(svg?.getAttribute("class")).toContain("w-3 h-3");
      });

      // Заблокированная Anti-Undo стрелка ряда использует единую иконку запрета
      const antiUndoRowLeft1 = getByTestId("row-left-1") as HTMLButtonElement;
      expect(antiUndoRowLeft1.disabled).toBe(true);
      expect(antiUndoRowLeft1.querySelector('[data-testid="shift-icon-anti-undo"]')).not.toBeNull();
    });
  });

  describe("Шлейф ветра сдвига (ShiftTrailCell) при подсветке соседей и радара", () => {
    it("отображается на всех 5 карточках сдвинутого ряда поверх подсветки соседей (z-[15]) и не пропадает при showDetectiveHints / radarCellIds", () => {
      const { container } = render(
        <GameBoard
          {...defaultProps}
          mode="THIEF_HUNT"
          detectiveSecretId="c0"
          uniformedOfficerIds={["c14"]}
          showDetectiveHints={true}
          lastShift={{ type: "ROW", index: 1, direction: "FORWARD" }}
          showLastShiftTrail={true}
          radarCellIds={["c5", "c6"]}
        />
      );

      // Все 5 клеток 2-го ряда (index=1: c5..c9) должны иметь shift-trail-cell с z-[15]
      const trails = container.querySelectorAll('[data-testid="shift-trail-cell"]');
      expect(trails.length).toBe(5);
      trails.forEach((trail) => {
        expect(trail.className).toContain("z-[15]");
      });

      // При этом подсветка соседей вокруг шефа (c0 -> c5, c6) и патрульного (c14 -> c8, c9) тоже активна
      const neighborHighlights = container.querySelectorAll('[data-testid="neighbor-highlight"]');
      expect(neighborHighlights.length).toBeGreaterThanOrEqual(4);
    });
  });
});
