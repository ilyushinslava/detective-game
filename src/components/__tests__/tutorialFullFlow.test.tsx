// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { TutorialRewardContext, isTutorialRewardClaimed, markTutorialRewardClaimed } from "../tutorial/tutorialProgress";
import { TutorialScreen } from "../TutorialScreen";
import { OUT_OF_RANGE_3X3_HINT } from "../tutorial/tutorialTypes";
import { safeLocalStorage, safeSessionStorage } from "../../utils/storage";
import { soundManager } from "../../utils/audio";

describe("Интерактивное обучение Академии — 4 канонических модуля, 16 шагов (tutorialFullFlow)", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    safeLocalStorage.clear();
    safeSessionStorage.clear();
    window.HTMLMediaElement.prototype.play = vi.fn().mockImplementation(() => Promise.resolve());
    window.HTMLMediaElement.prototype.pause = vi.fn();
    window.HTMLMediaElement.prototype.load = vi.fn();
  });

  it("1. Меню Академии отображает ровно 4 модуля (ДЕЛО №01–ДЕЛО №04), счетчик 0/4 и блокировку награды", () => {
    render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);

    expect(screen.getByText(/Академия детективов/i)).toBeDefined();
    expect(screen.getByText(/Пройдено:/i)).toBeDefined();
    expect(screen.getByText("0")).toBeDefined();
    expect(screen.getByText(/\/4/i)).toBeDefined();

    expect(screen.getByText("ДЕЛО №01")).toBeDefined();
    expect(screen.getByText("ДЕЛО №02")).toBeDefined();
    expect(screen.getByText("ДЕЛО №03")).toBeDefined();
    expect(screen.getByText("ДЕЛО №04")).toBeDefined();

    // 4 канонических модуля
    expect(screen.getByText(/Поле 5×5 и Манёвр/i)).toBeDefined();
    expect(screen.getByText(/Улики и штамп АЛИБИ/i)).toBeDefined();
    expect(screen.getByText(/Почерк убийцы/i)).toBeDefined();
    expect(screen.getByText(/Оцепление и Директива «Ноль»/i)).toBeDefined();

    // Замороженная «Очная ставка» не отображается
    expect(screen.queryByText(/Очная ставка/i)).toBeNull();

    // Кнопка выхода в меню вместо награды при 0/4
    const mainBtn = screen.getByTestId("tutorial-main-action-btn");
    expect(mainBtn.textContent).toContain("В главное меню");
  });

  it("2. ДЕЛО №01 «Поле 5×5 и Манёвр» (3 шага): циклический сдвиг, ⊘ Anti-Undo и блокировка клика вне радиуса 3×3", () => {
    render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);

    fireEvent.click(screen.getByTestId("tutorial-module-card-BASICS"));
    expect(screen.getByText(/Шаг 1\/3/i)).toBeDefined();

    expect(screen.getAllByText(/шаг\s+\d+\s*(?:из|\/)\s*\d+/i)).toHaveLength(1);
    expect(screen.getByText("Шаг 1/3").closest("header")).toBeTruthy();
    expect(screen.getAllByText(/столбец|колонки/i)).toHaveLength(1);
    expect(screen.getByTestId("tutorial-guide-panel").querySelectorAll("p")).toHaveLength(1);
    // Нецелевое действие на шаге сдвига не продвигает урок
    fireEvent.click(screen.getByAltText("Ксения Белова"));
    expect(screen.getByText(/Шаг 1\/3/i)).toBeDefined();

    expect(screen.getAllByText(/столбец|колонки/i)).toHaveLength(1);
    expect(screen.getByRole("alert").closest("[data-testid=tutorial-guide-panel]")).toBeTruthy();
    // Шаг 1: Сдвиг 5-й колонки вниз (Елена Соколова c3 переносится с [4][4] на [0][4])
    fireEvent.click(screen.getByTestId("col-down-4"));
    expect(screen.getByText(/Шаг 2\/3/i)).toBeDefined();

    // Проверка правила ⊘ Anti-Undo: обратный сдвиг 5-й колонки вверх заблокирован (disabled)
    const antiUndoBtn = screen.getByTestId("col-up-4") as HTMLButtonElement;
    expect(antiUndoBtn.disabled).toBe(true);
    fireEvent.click(antiUndoBtn);
    expect(screen.getByText(/Шаг 2\/3/i)).toBeDefined();

    // Шаг 2: Сдвиг 1-го ряда вправо (Елена Соколова c3 переносится с [0][4] на [0][0] — в радиус 3×3 от c1 [1][1])
    fireEvent.click(screen.getByTestId("row-right-0"));
    expect(screen.getByText(/Шаг 3\/3/i)).toBeDefined();

    // Проверка блокировки клика вне радиуса 3×3: Ксения Белова (c25 на [3][3]) вне сектора 3×3 вокруг c1 [1][1]
    fireEvent.click(screen.getByAltText("Ксения Белова"));
    expect(screen.getByTestId("tutorial-error-hint").textContent).toBe(OUT_OF_RANGE_3X3_HINT);
    expect(screen.queryByRole("button", { name: /Задержание/i })).toBeNull();
    expect(screen.getByText(/Шаг 3\/3/i)).toBeDefined();

    // Шаг 3: Выбор Елены Соколовой в радиусе 3×3 и задержание
    fireEvent.click(screen.getByAltText("Елена Соколова"));
    fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));

    // Финал урока
    fireEvent.click(screen.getByRole("button", { name: /Завершить урок/i }));

    expect(screen.getByText(/Академия детективов/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-module-status-BASICS").textContent).toBe("ПРОЙДЕНО");

    const saved = JSON.parse(
      safeLocalStorage.getItem("prime_suspect_completed_tutorial_modules") || "[]"
    );
    expect(saved).toContain("BASICS");
  });

  it("3. ДЕЛО №02 «Улики и штамп АЛИБИ» (3 шага): блокировка вне 3×3 на руке/поле, розыгрыш улик и задержание", () => {
    render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);

    fireEvent.click(screen.getByTestId("tutorial-module-card-DEDUCTION"));
    expect(screen.getByText(/Шаг 1\/3/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-hand-strip")).toBeDefined();

    // Денис Попов (c14 на [4][4]) находится вне радиуса 3×3 от Оперативника (c1 на [2][2]) —
    // клик как в руке улик, так и на поле блокируется с подсказкой 3×3
    fireEvent.click(screen.getByTestId("tutorial-hand-card-c14"));
    expect(screen.getByTestId("tutorial-error-hint").textContent).toBe(OUT_OF_RANGE_3X3_HINT);
    expect(screen.queryByRole("button", { name: /Проверка алиби/i })).toBeNull();

    fireEvent.click(screen.getByAltText("Денис Попов"));
    expect(screen.getByTestId("tutorial-error-hint").textContent).toBe(OUT_OF_RANGE_3X3_HINT);
    expect(screen.queryByRole("button", { name: /Проверка алиби/i })).toBeNull();

    // Шаг 1: Выбор Марии Климовой (c13 в 3×3) из руки улик и розыгрыш
    fireEvent.click(screen.getByTestId("tutorial-hand-card-c13"));
    fireEvent.click(screen.getByRole("button", { name: /Проверка алиби/i }));

    expect(screen.getAllByTestId("stamp-band").filter(band => band.textContent?.includes("АЛИБИ"))).toHaveLength(10);
    // Шаг 2: Выбор Максима Лебедева (c8 в 3×3) и проверка улики
    expect(screen.getByText(/Шаг 2\/3/i)).toBeDefined();
    fireEvent.click(screen.getByTestId("tutorial-hand-card-c8"));
    fireEvent.click(screen.getByRole("button", { name: /Проверка алиби/i }));

    // Шаг 3: Задержание Софии Романовой (c7 в 3×3); клик по далекому Денису Попову заблокирован
    expect(screen.getByText(/Шаг 3\/3/i)).toBeDefined();
    fireEvent.click(screen.getByAltText("Денис Попов"));
    expect(screen.getByTestId("tutorial-error-hint").textContent).toBe(OUT_OF_RANGE_3X3_HINT);
    expect(screen.queryByRole("button", { name: /Задержание/i })).toBeNull();

    fireEvent.click(screen.getByAltText("София Романова"));
    fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));

    fireEvent.click(screen.getByRole("button", { name: /Завершить урок/i }));

    expect(screen.getByText(/Академия детективов/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-module-status-DEDUCTION").textContent).toBe("ПРОЙДЕНО");
    const saved = JSON.parse(
      safeLocalStorage.getItem("prime_suspect_completed_tutorial_modules") || "[]"
    );
    expect(saved).toContain("DEDUCTION");
  });

  it("4. ДЕЛО №03 «Почерк убийцы» (4 шага): Сдвиг -> проверка 3×3 и Ликвидация -> Зачистка -> Конспирация", () => {
    render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);

    fireEvent.click(screen.getByTestId("tutorial-module-card-MANIAC"));
    expect(screen.getByText(/Шаг 1\/4/i)).toBeDefined();

    // Шаг 1: Сдвиг 3-й колонки вниз (Елена Соколова c3 входит в 3×3 от Артура Блэка c4)
    fireEvent.click(screen.getByTestId("col-down-2"));

    // Шаг 2: Проверка блокировки вне радиуса 3×3 (Руслан Громов c1 на [4][3] далеко от c4 [2][1])
    expect(screen.getByText(/Шаг 2\/4/i)).toBeDefined();
    fireEvent.click(screen.getByAltText("Руслан Громов"));
    expect(screen.getByTestId("tutorial-error-hint").textContent).toBe(OUT_OF_RANGE_3X3_HINT);
    expect(screen.queryByRole("button", { name: /Ликвидация/i })).toBeNull();

    // Ликвидация Елены Соколовой в радиусе 3×3
    fireEvent.click(screen.getByAltText("Елена Соколова"));
    fireEvent.click(screen.getByRole("button", { name: /Ликвидация/i }));

    expect(screen.getByTestId("stamp-band").textContent).toBe("УБИТ");
    // Шаг 3: Зачистка поля
    expect(screen.getByText(/Шаг 3\/4/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Зачистка/i }));

    // Шаг 4: Конспирация со сменой личности
    expect(screen.getByText(/Шаг 4\/4/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Конспирация/i }));

    fireEvent.click(screen.getByRole("button", { name: /Завершить урок/i }));

    expect(screen.getByText(/Академия детективов/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-module-status-MANIAC").textContent).toBe("ПРОЙДЕНО");
    const saved = JSON.parse(
      safeLocalStorage.getItem("prime_suspect_completed_tutorial_modules") || "[]"
    );
    expect(saved).toContain("MANIAC");
  });

  it("5. ДЕЛО №04 «Оцепление и Директива «Ноль»» (6 шагов): Кража -> Смена маски -> Патруль -> Арест -> Опрос -> Разоблачение", () => {
    render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);

    fireEvent.click(screen.getByTestId("tutorial-module-card-SPECIAL_MODES"));
    expect(screen.getByText(/Шаг 1\/6/i)).toBeDefined();

    // Шаг 1: Проверка блокировки вне 3×3 (Шеф c1 на [4][0] вне 3×3 от Грабителя c4 на [2][2])
    fireEvent.click(screen.getByAltText("Руслан Громов"));
    expect(screen.getByTestId("tutorial-error-hint").textContent).toBe(OUT_OF_RANGE_3X3_HINT);
    expect(screen.queryByRole("button", { name: /Кража/i })).toBeNull();

    // Кража у соседки Анны Мороз (c5)
    fireEvent.click(screen.getByAltText("Анна Мороз"));
    fireEvent.click(screen.getByRole("button", { name: /Кража/i }));

    expect(screen.getByTitle("Ограблен")).toBeDefined();
    // Шаг 2: Быстрая смена маски на Софию Романову (c7) из руки Грабителя
    expect(screen.getByText(/Шаг 2\/6/i)).toBeDefined();
    fireEvent.click(screen.getByTestId("tutorial-hand-card-c7"));
    fireEvent.click(screen.getByRole("button", { name: /Конспирация/i }));

    // Шаг 3: Вызов патруля (Борис Песцов c16)
    expect(screen.getByText(/Шаг 3\/6/i)).toBeDefined();
    fireEvent.click(screen.getByTestId("tutorial-hand-card-c16"));
    fireEvent.click(screen.getByRole("button", { name: /Вызов патруля/i }));

    // Шаг 4: Задержание Софии Романовой (c7) в радиусе 3×3 нового патрульного
    expect(screen.getByText(/Шаг 4\/6/i)).toBeDefined();
    fireEvent.click(screen.getByAltText("София Романова"));
    fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));

    // Шаг 5: Сцена «Директива «Ноль»» — Опрос свидетеля Алисы Смирновой (c9)
    expect(screen.getByText(/Шаг 5\/6/i)).toBeDefined();
    fireEvent.click(screen.getByAltText("Алиса Смирнова"));
    fireEvent.click(screen.getByRole("button", { name: /Опрос свидетелей/i }));

    // Шаг 6: Разоблачение вражеского резидента Марка Воронова (c2)
    expect(screen.getByText(/Шаг 6\/6/i)).toBeDefined();
    fireEvent.click(screen.getByAltText("Марк Воронов"));
    fireEvent.click(screen.getByRole("button", { name: /Разоблачение/i }));

    fireEvent.click(screen.getByRole("button", { name: /Завершить урок/i }));

    expect(screen.getByText(/Академия детективов/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-module-status-SPECIAL_MODES").textContent).toBe("ПРОЙДЕНО");
    const saved = JSON.parse(
      safeLocalStorage.getItem("prime_suspect_completed_tutorial_modules") || "[]"
    );
    expect(saved).toContain("SPECIAL_MODES");
  });

  it("6. Прогресс 4/4, кнопка «Завершить курс (+500 монет)» и начисление награды", async () => {
    safeLocalStorage.setItem(
      "prime_suspect_completed_tutorial_modules",
      JSON.stringify(["BASICS", "DEDUCTION", "MANIAC", "SPECIAL_MODES"])
    );

    const onFinish = vi.fn();
    const onExit = vi.fn();
    const claim = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<TutorialRewardContext.Provider value={{ profileId: "a", claim }}>
      <TutorialScreen onExit={onExit} onFinish={onFinish} />
    </TutorialRewardContext.Provider>);

    expect(screen.getByText(/Пройдено:/i)).toBeDefined();
    expect(screen.getByText("4")).toBeDefined();
    expect(screen.getByText(/\/4/i)).toBeDefined();

    const actionBtn = screen.getByTestId("tutorial-main-action-btn");
    expect(actionBtn.textContent).toContain("Завершить курс (+500 монет)");

    fireEvent.click(actionBtn);
    await screen.findByText(/Начисление не подтверждено/);
    expect(isTutorialRewardClaimed("a")).toBe(false);
    fireEvent.click(actionBtn);
    await waitFor(() => expect(onExit).toHaveBeenCalledTimes(1));
    expect(isTutorialRewardClaimed("a")).toBe(true);
    expect(isTutorialRewardClaimed("b")).toBe(false);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("7. Миграция старого хранилища (7 модулей -> 4 модуля и 3 модуля -> 4 модуля)", () => {
    // 7-модульная legacy-схема -> 4/4
    safeLocalStorage.setItem(
      "crime_city_completed_modules",
      JSON.stringify([
        "BASICS",
        "MANIAC_KILLER",
        "MANIAC_DETECTIVE",
        "THIEF_ROBBER",
        "THIEF_POLICE",
        "SECRET_SERVICE",
        "LINE_UP",
      ])
    );

    const onFinish = vi.fn();
    const { unmount } = render(<TutorialScreen onExit={vi.fn()} onFinish={onFinish} />);

    expect(screen.getByText(/Пройдено:/i)).toBeDefined();
    expect(screen.getByText("4")).toBeDefined();
    expect(screen.getByText(/\/4/i)).toBeDefined();
    const actionBtn = screen.getByTestId("tutorial-main-action-btn");
    expect(actionBtn.textContent).toContain("Завершить курс (+500 монет)");

    const newSaved = JSON.parse(
      safeLocalStorage.getItem("prime_suspect_completed_tutorial_modules") || "[]"
    );
    expect(newSaved).toEqual(
      expect.arrayContaining(["BASICS", "DEDUCTION", "MANIAC", "SPECIAL_MODES"])
    );
    unmount();

    // 3-модульная схема (MANIAC + THIEF + SECRET_SERVICE) -> MANIAC + SPECIAL_MODES (2/4)
    safeLocalStorage.clear();
    safeLocalStorage.setItem(
      "prime_suspect_completed_tutorial_modules",
      JSON.stringify(["MANIAC", "THIEF", "SECRET_SERVICE"])
    );

    render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);
    expect(screen.getByText("2")).toBeDefined();
    expect(screen.getByText(/\/4/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-module-status-MANIAC").textContent).toBe("ПРОЙДЕНО");
    expect(screen.getByTestId("tutorial-module-status-SPECIAL_MODES").textContent).toBe("ПРОЙДЕНО");
    expect(screen.getByTestId("tutorial-module-status-BASICS").textContent).toBe("ДОСТУПНО");
  });

  it("8. Если награда уже забрана ранее, все 4 модуля «ПРОЙДЕНО» и отображается кнопка «Курс пройден (В меню)»", () => {
    markTutorialRewardClaimed("a");

    const onFinish = vi.fn();
    const onExit = vi.fn();
    const claim = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<TutorialRewardContext.Provider value={{ profileId: "a", claim }}>
      <TutorialScreen onExit={onExit} onFinish={onFinish} />
    </TutorialRewardContext.Provider>);

    expect(screen.getByText("4")).toBeDefined();
    expect(screen.getByText(/\/4/i)).toBeDefined();
    expect(screen.getByTestId("tutorial-module-status-BASICS").textContent).toBe("ПРОЙДЕНО");
    expect(screen.getByTestId("tutorial-module-status-DEDUCTION").textContent).toBe("ПРОЙДЕНО");
    expect(screen.getByTestId("tutorial-module-status-MANIAC").textContent).toBe("ПРОЙДЕНО");
    expect(screen.getByTestId("tutorial-module-status-SPECIAL_MODES").textContent).toBe("ПРОЙДЕНО");

    const claimBtn = screen.getByTestId("tutorial-main-action-btn");
    expect(claimBtn.textContent).toContain("Курс пройден (В меню)");
    fireEvent.click(claimBtn);

    expect(onExit).toHaveBeenCalledTimes(1);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("9. Кнопка-иконка «В главное меню» (aria-label) закрывает меню", () => {
    const onExit = vi.fn();
    render(<TutorialScreen onExit={onExit} onFinish={vi.fn()} />);

    const exitBtn = screen.getByLabelText("В главное меню");
    expect(exitBtn).toBeDefined();
    fireEvent.click(exitBtn);
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("10. Повторный запуск обучения не дублирует победный трек и гарантированно глушит джинглы при выходе", () => {
    const playSpy = vi.spyOn(soundManager, "play");
    const stopJinglesSpy = vi.spyOn(soundManager, "stopJingles");

    try {
      // Запуск №1: проходим ДЕЛО №01 (3 шага), завершаем урок и выходим
      const firstRun = render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);
      fireEvent.click(screen.getByTestId("tutorial-module-card-BASICS"));
      fireEvent.click(screen.getByTestId("col-down-4"));
      fireEvent.click(screen.getByTestId("row-right-0"));
      fireEvent.click(screen.getByAltText("Елена Соколова"));
      fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));

      // Трек победы срабатывает строго 1 раз за прохождение урока
      const winCallsFirstRun = playSpy.mock.calls.filter(([type]) => type === "win");
      expect(winCallsFirstRun).toHaveLength(1);

      fireEvent.click(screen.getByRole("button", { name: /Завершить урок/i }));
      expect(playSpy.mock.calls.filter(([type]) => type === "win")).toHaveLength(1);
      expect(stopJinglesSpy).toHaveBeenCalled();

      // Размонтирование при закрытии обучения снова гарантированно гасит джинглы
      stopJinglesSpy.mockClear();
      firstRun.unmount();
      expect(stopJinglesSpy).toHaveBeenCalledTimes(1);

      // Запуск №2: повторно открываем обучение и проходим тот же модуль — снова строго 1 запуск win
      playSpy.mockClear();
      const secondRun = render(<TutorialScreen onExit={vi.fn()} onFinish={vi.fn()} />);
      fireEvent.click(screen.getByTestId("tutorial-module-card-BASICS"));
      fireEvent.click(screen.getByTestId("col-down-4"));
      fireEvent.click(screen.getByTestId("row-right-0"));
      fireEvent.click(screen.getByAltText("Елена Соколова"));
      fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));
      fireEvent.click(screen.getByRole("button", { name: /Завершить урок/i }));

      expect(playSpy.mock.calls.filter(([type]) => type === "win")).toHaveLength(1);
      secondRun.unmount();
    } finally {
      playSpy.mockRestore();
      stopJinglesSpy.mockRestore();
    }
  });
});
