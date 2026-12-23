// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { GameOverModal } from "../GameOverModal";

describe("GameOverModal", () => {
  const mockOnRestart = vi.fn();
  const mockOnExitToMenu = vi.fn();
  const mockOnRematchSwap = vi.fn();
  const mockOnRematchRandom = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it.each([[true, "АРЕСТОВАН"], [false, "ПОРАЖЕНИЕ"]] as const)("итог при isArrested=%s", (isArrested, label) => {
    render(<GameOverModal winner="DETECTIVE" mode="THIEF_HUNT" elapsedTime="01:00"
      killer={{ id: "c1", name: "Иван", isAlive: true, isExonerated: false, isArrested }} />);
    expect(screen.getByTestId("gameover-stamp-band").textContent).toBe(label);
  });

  it("отображает победу игрока и время операции", () => {
    render(
      <GameOverModal
        winner="DETECTIVE"
        playerRole="DETECTIVE"
        mode="SKHVATKA"
        elapsedTime="04:15"
        onRestart={mockOnRestart}
      />
    );

    expect(screen.getByText(/04:15/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Новое расследование/i }));
    expect(mockOnRestart).toHaveBeenCalled();
  });

  it("отображает поражение игрока при победе оппонента", () => {
    render(
      <GameOverModal
        winner="KILLER"
        playerRole="DETECTIVE"
        mode="SKHVATKA"
        elapsedTime="02:30"
        onRestart={mockOnRestart}
        onExitToMenu={mockOnExitToMenu}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /В главное меню/i }));
    expect(mockOnExitToMenu).toHaveBeenCalled();
  });

  it("корректно отображает названия ролей для различных режимов", () => {
    const { unmount } = render(
      <GameOverModal
        winner="KILLER"
        mode="MANIAC_VS_OPERATIVE"
        elapsedTime="00:00"
        onRestart={mockOnRestart}
      />
    );
    
    expect(screen.getAllByText(/Маньяк/i)[0]).toBeDefined();
    expect(screen.getAllByText(/Оперативник/i)[0]).toBeDefined();
    unmount();

    render(
      <GameOverModal
        winner="KILLER"
        mode="THIEF_HUNT"
        elapsedTime="00:00"
        onRestart={mockOnRestart}
      />
    );
    expect(screen.getAllByText(/Грабитель/i)[0]).toBeDefined();
    expect(screen.getAllByText(/Полиция/i)[0]).toBeDefined();
  });

  it("отображает кнопки реванша в мультиплеерном режиме", () => {
    render(
      <GameOverModal
        winner="KILLER"
        mode="SKHVATKA"
        elapsedTime="00:00"
        isMultiplayer={true}
        onRematchSwap={mockOnRematchSwap}
        onRematchRandom={mockOnRematchRandom}
        onRestart={mockOnRestart}
      />
    );

    const swapBtn = screen.getByRole("button", { name: /реванш.*смена ролей/i });
    const randomBtn = screen.getByRole("button", { name: /реванш.*случайные роли/i });

    expect(swapBtn.classList.contains("neo-button-primary")).toBe(true);
    expect(randomBtn.classList.contains("neo-button-secondary")).toBe(true);

    fireEvent.click(swapBtn);
    expect(mockOnRematchSwap).toHaveBeenCalled();

    fireEvent.click(randomBtn);
    expect(mockOnRematchRandom).toHaveBeenCalled();
  });

  it("корректно отображает изменение рейтинга (+25) при победе", () => {
    render(
      <GameOverModal
        winner="DETECTIVE"
        playerRole="DETECTIVE"
        mode="MANIAC_VS_OPERATIVE"
        elapsedTime="01:45"
        rating={1025}
        ratingDelta={25}
        onRestart={mockOnRestart}
      />
    );

    expect(screen.getByText("Рейтинг:")).toBeDefined();
    expect(screen.getByText("1025")).toBeDefined();
    expect(screen.getByText("(+25)")).toBeDefined();
    expect(screen.getByText("(+25)").className).toContain("text-blue-400");
  });

  it("корректно отображает изменение рейтинга (-20) при поражении", () => {
    render(
      <GameOverModal
        winner="KILLER"
        playerRole="DETECTIVE"
        mode="MANIAC_VS_OPERATIVE"
        elapsedTime="02:10"
        rating={980}
        ratingDelta={-20}
        onRestart={mockOnRestart}
      />
    );

    expect(screen.getByText("Рейтинг:")).toBeDefined();
    expect(screen.getByText("980")).toBeDefined();
    expect(screen.getByText("(-20)")).toBeDefined();
    expect(screen.getByText("(-20)").className).toContain("text-rose-400");
  });

  it("использует нейтральные позывные Зенит / Дамаск вместо Восток/Запад в SECRET_SERVICE", () => {
    render(
      <GameOverModal
        winner="KILLER"
        mode="SECRET_SERVICE"
        elapsedTime="00:00"
        onRestart={mockOnRestart}
      />
    );

    expect(screen.getByText("Зенит")).toBeDefined();
    expect(screen.getByText("Дамаск")).toBeDefined();
  });

  it("отображает нуарный титул матча и количество ходов", () => {
    render(
      <GameOverModal
        winner="DETECTIVE"
        playerRole="DETECTIVE"
        mode="MANIAC_VS_OPERATIVE"
        elapsedTime="03:12"
        turnCount={8}
        falseAccusations={0}
        onRestart={mockOnRestart}
      />
    );

    const badge = screen.getByTestId("game-over-match-title");
    expect(badge.textContent).toContain("Хирург");
    expect(screen.getByText(/Ходов:/)).toBeDefined();
    expect(screen.getByText("8")).toBeDefined();
  });

  it("копирует карточку дела без спойлеров при клике на «Поделиться делом»", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <GameOverModal
        winner="KILLER"
        playerRole="KILLER"
        mode="THIEF_HUNT"
        killer={{ id: "c1", name: "Секретный Вор", isAlive: true, isExonerated: false }}
        detective={{ id: "c2", name: "Секретный Коп", isAlive: true, isExonerated: false }}
        elapsedTime="05:00"
        turnCount={14}
        onRestart={mockOnRestart}
      />
    );

    const shareBtn = screen.getByTestId("share-case-button");
    fireEvent.click(shareBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1);
    });

    const sharedText = writeText.mock.calls[0][0] as string;
    expect(sharedText).toContain("Под подозрением — ОЦЕПЛЕНИЕ");
    expect(sharedText).toContain("Титул: Призрак");
    expect(sharedText).toContain("Время: 05:00 • Ходов: 14");
    expect(sharedText).not.toContain("Секретный Вор");
    expect(sharedText).not.toContain("Секретный Коп");

    await waitFor(() => {
      expect(shareBtn.textContent).toContain("Дело скопировано");
    });
  });
});
