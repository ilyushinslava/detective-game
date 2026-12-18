// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent, act } from "@testing-library/react";
import { TROPHIES_REQUIRED } from "../../../constants/gameRules";
import { TvBoardView } from "../TvBoardView";
import { Modal } from "../../ui/Modal";
import { createInitialState } from "../../../utils/gameLogic";
import { partyService } from "../../../utils/partyPeer";

describe("TvBoardView Component", () => {
  afterEach(cleanup);

  it("показывает цель краж, ограбленного и не выдумывает число патрулей", () => {
    const state = createInitialState("THIEF_HUNT", "ONLINE", "KILLER");
    state.board[0][0].isRobbed = true;
    render(<TvBoardView gameState={state} />);
    expect(screen.getByText("/ " + TROPHIES_REQUIRED + " УКРАДЕНО")).toBeDefined();
    expect(screen.getByText("ОГРАБЛЕН")).toBeDefined();
    expect(screen.queryByText(/ПАТРУЛЕЙ/)).toBeNull();
  });

  it("отрисовывает 25 персонажей доски и статус текущего хода", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(<TvBoardView gameState={state} />);

    const killerElements = screen.getAllByText("Маньяк");
    expect(killerElements.length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/МЕНЮ ПАУЗЫ/i).length).toBeGreaterThanOrEqual(1);
  });

  it("отображает блок выбранной линии, если она передана", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");

    render(
      <TvBoardView
        gameState={state}
        selectedLine={{ type: "ROW", index: 2, direction: "FORWARD" }}
      />
    );

    expect(screen.getByText(/ВЫБРАННАЯ ЛИНИЯ/i)).toBeDefined();
    expect(screen.getByText(/РЯД #3/i)).toBeDefined();
    expect(screen.getByText(/ВПРАВО/i)).toBeDefined();
  });

  it("TV-01: изолирует вызов паузы по Escape/Back/Backspace/BrowserBack и поддерживает D-Pad навигацию", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    const onExit = vi.fn();
    const onRestart = vi.fn();

    render(
      <TvBoardView
        gameState={state}
        onExit={onExit}
        onRestart={onRestart}
      />
    );

    const restartBtn = screen.getByTestId("tv-restart-btn");
    const exitBtn = screen.getByTestId("tv-exit-btn");

    // 1. При закрытой паузе стрелки не должны открывать меню или вызывать действия
    fireEvent.keyDown(window, { key: "ArrowLeft", keyCode: 37 });
    expect(restartBtn.className).not.toContain("ring-white");
    expect(onRestart).not.toHaveBeenCalled();

    // 2. Escape открывает меню паузы
    fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ПРОДОЛЖИТЬ" }));

    // D-Pad Left -> переключение фокуса на Сброс (НАЧАТЬ ЗАНОВО)
    fireEvent.keyDown(window, { key: "ArrowLeft", keyCode: 37 });
    expect(document.activeElement).toBe(restartBtn);
    expect(restartBtn.className).toContain("ring-white");

    // Enter вызывает onRestart
    fireEvent.keyDown(window, { key: "Enter", keyCode: 13 });
    expect(onRestart).toHaveBeenCalledTimes(1);

    // 3. Backspace открывает меню паузы
    fireEvent.keyDown(window, { key: "Backspace", keyCode: 8 });
    // Повторный Backspace закрывает меню паузы
    fireEvent.keyDown(window, { key: "Backspace", keyCode: 8 });

    // 4. BrowserBack открывает меню паузы
    fireEvent.keyDown(window, { key: "BrowserBack" });

    // D-Pad Right -> переключение фокуса на Выход
    fireEvent.keyDown(window, { key: "ArrowRight", keyCode: 39 });
    expect(exitBtn.className).toContain("ring-rose-500");

    // DPAD_CENTER (keyCode 23) вызывает onExit
    fireEvent.keyDown(window, { key: "Enter", keyCode: 23 });
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("отображает элегантный индикатор монет в режиме THIEF_HUNT без толстой окантовки", () => {
    const state = createInitialState("THIEF_HUNT", "ONLINE", "KILLER");
    const { container } = render(<TvBoardView gameState={state} />);

    // В режиме THIEF_HUNT живые неограбленные персонажи имеют индикаторы монет
    const coinIndicators = container.querySelectorAll('[data-testid="tv-coin-indicator"]');
    expect(coinIndicators.length).toBeGreaterThan(0);
    // Не должно быть толстой окантовки border-yellow-400
    const borderYellow = container.querySelectorAll(".border-yellow-400");
    expect(borderYellow.length).toBe(0);
  });

  it("удерживает оверлей отключения при обрыве двух игроков до возвращения обоих", () => {
    const listeners = new Map<string, Set<(payload?: any) => void>>();
    const subSpy = vi.spyOn(partyService, "subscribe").mockImplementation((event: string, cb: any) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return () => listeners.get(event)?.delete(cb);
    });
    const emit = (event: string, payload?: any) => {
      listeners.get(event)?.forEach((cb) => cb(payload));
    };

    try {
      const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
      render(<TvBoardView gameState={state} />);

      expect(screen.queryByTestId("tv-player-disconnected-banner")).toBeNull();

      act(() => {
        emit("playerDisconnected", { clientId: "p1", nickname: "Агент 1", graceTimeoutSec: 60 });
        emit("playerDisconnected", { clientId: "p2", nickname: "Агент 2", graceTimeoutSec: 60 });
      });

      expect(screen.getByTestId("tv-player-disconnected-banner")).toBeDefined();
      expect(screen.getByText(/Агент 1/)).toBeDefined();

      // Возвращается первый игрок — оверлей должен остаться для второго
      act(() => {
        emit("playerReconnected", { clientId: "p1" });
      });

      expect(screen.getByTestId("tv-player-disconnected-banner")).toBeDefined();
      expect(screen.getByText(/Агент 2/)).toBeDefined();

      // Возвращается второй игрок — оверлей скрывается
      act(() => {
        emit("playerReconnected", { clientId: "p2" });
      });

      expect(screen.queryByTestId("tv-player-disconnected-banner")).toBeNull();
    } finally {
      subSpy.mockRestore();
    }
  });

  it("поддерживает последовательную навигацию ArrowDown/ArrowUp, возврат фокуса и D-Pad в баннере отключения", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    const onExit = vi.fn();
    const onRestart = vi.fn();

    const { container, rerender } = render(
      <TvBoardView
        gameState={state}
        onExit={onExit}
        onRestart={onRestart}
      />
    );

    const restartBtn = screen.getByTestId("tv-restart-btn");
    const exitBtn = screen.getByTestId("tv-exit-btn");
    const pauseBtn = container.querySelector('[data-tv-pause-btn="true"]') as HTMLElement;

    // Открываем паузу
    fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    const continueBtn = screen.getByRole("button", { name: "ПРОДОЛЖИТЬ" });
    expect(document.activeElement).toBe(continueBtn);

    // ArrowDown: CONTINUE -> RESTART -> EXIT -> CONTINUE
    fireEvent.keyDown(window, { key: "ArrowDown", keyCode: 40 });
    expect(document.activeElement).toBe(restartBtn);
    fireEvent.keyDown(window, { key: "ArrowDown", keyCode: 40 });
    expect(document.activeElement).toBe(exitBtn);
    fireEvent.keyDown(window, { key: "ArrowDown", keyCode: 40 });
    expect(document.activeElement).toBe(continueBtn);

    // ArrowUp: CONTINUE -> EXIT -> RESTART -> CONTINUE
    fireEvent.keyDown(window, { key: "ArrowUp", keyCode: 38 });
    expect(document.activeElement).toBe(exitBtn);
    fireEvent.keyDown(window, { key: "ArrowUp", keyCode: 38 });
    expect(document.activeElement).toBe(restartBtn);

    // Закрытие паузы возвращает фокус на кнопку паузы
    fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    expect(document.activeElement).toBe(pauseBtn);

    // При активном баннере отключения игрока работает D-Pad навигация
    rerender(
      <TvBoardView
        gameState={state}
        onExit={onExit}
        onRestart={onRestart}
        disconnectedPlayer={{ playerId: "p1", name: "Игрок 1" }}
      />
    );

    expect(screen.getByTestId("tv-player-disconnected-banner")).toBeDefined();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "ПРОДОЛЖИТЬ ИГРУ" }));

    fireEvent.keyDown(window, { key: "ArrowDown", keyCode: 40 });
    expect(document.activeElement).toBe(screen.getByTestId("tv-restart-btn"));
  });

  it("Modal устанавливает role='dialog', aria-modal='true', закрывается по Escape и возвращает фокус", () => {
    const onClose = vi.fn();
    const trigger = document.createElement("button");
    trigger.textContent = "Trigger";
    document.body.appendChild(trigger);
    trigger.focus();

    const { rerender } = render(
      <Modal isOpen={true} onClose={onClose} title="Тестовое окно">
        <button type="button">Внутри</button>
      </Modal>
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <Modal isOpen={false} onClose={onClose} title="Тестовое окно">
        <button type="button">Внутри</button>
      </Modal>
    );
    expect(document.activeElement).toBe(trigger);
    trigger.remove();
  });
});
