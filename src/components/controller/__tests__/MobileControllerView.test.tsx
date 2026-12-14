// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, renderHook, screen, fireEvent, cleanup } from "@testing-library/react";
import { DuelScreen } from "../../duel/DuelScreen";
import { gameReducer } from "../../../utils/gameReducer";
import { calculateNextAIMove } from "../../../utils/aiLogic";
import { useMatchEndHandler } from "../../../hooks/useMatchEndHandler";
import { DUEL_QUESTIONS } from "../../../constants/duelQuestions";
import { DUEL_CHARACTERS } from "../../../constants/duelCharacters";
import { TURN_TIME_LIMIT_MS } from "../../../constants/gameRules";
import { MobileControllerView } from "../MobileControllerView";
import { createInitialState } from "../../../utils/gameLogic";
import { Capacitor } from "@capacitor/core";

describe("LINE_UP — граница экрана и матча", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("каждый ID каталога даёт ответ по признакам секрета и передаёт ход", () => {
    const state = createInitialState("LINE_UP", "AI", "DETECTIVE");
    const secret = DUEL_CHARACTERS.find(c => c.id === state.killerSecretId)!;
    expect(new Set(DUEL_QUESTIONS.map(q => q.id)).size).toBe(DUEL_QUESTIONS.length);
    for (const q of DUEL_QUESTIONS) {
      const next = gameReducer(state, { type: "DUEL_ASK_QUESTION", payload: { questionId: q.id } });
      expect(next.duelHistory).toMatchObject([{ questionId: q.id, answer: q.check(secret.attributes) }]);
      expect(next.currentTurn).toBe("KILLER");
    }
  });

  // DEBT-01. После подключения экрана к корню заменить проверки расхождений на равенство.
  it("офлайн-вопрос меняет только экран, а ответ бота в корне экран пропускает", () => {
    const state = createInitialState("LINE_UP", "AI", "DETECTIVE");
    const dispatch = vi.fn();
    const props = { onBackToMenu: vi.fn(), onDispatchAction: dispatch };
    const view = render(<DuelScreen {...props} gameState={state} />);
    fireEvent.click(screen.getByText("Задать вопрос"));
    fireEvent.click(screen.getByText("Это мужчина?"));
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить вопрос/i }));
    expect(dispatch).not.toHaveBeenCalled();
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
    const asked = gameReducer(state, { type: "DUEL_ASK_QUESTION", payload: { questionId: "q_gender_male" } });
    const reply = calculateNextAIMove(asked);
    expect(reply.duelHistory).toHaveLength(2);
    expect(reply.currentTurn).toBe("DETECTIVE");
    view.rerender(<DuelScreen {...props} gameState={reply} />);
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
  });

  it("сетевой снимок меняет роль, но оставляет остаток предыдущего хода", () => {
    vi.useFakeTimers();
    const state = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
    const props = { isOnline: true, onBackToMenu: vi.fn(), onDispatchAction: vi.fn() };
    const view = render(<DuelScreen {...props} gameState={state} />);
    act(() => vi.advanceTimersByTime(3000));
    const next = gameReducer(state, { type: "TURN_TIMEOUT" });
    view.rerender(<DuelScreen {...props} gameState={next} />);
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
    expect(screen.getByText("22s")).toBeDefined();
    expect(screen.queryByText(`${TURN_TIME_LIMIT_MS / 1000}s`)).toBeNull();
    expect(screen.getByText("07:57")).toBeDefined();
    expect(props.onDispatchAction).not.toHaveBeenCalled();
  });

  it("корень принимает цели со всего поля, но дальняя цель отсутствует на пульте", () => {
    const state = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
    state.detectiveSecretId = state.board[0][0].id;
    const far = state.board[4][4];
    state.killerSecretId = far.id;
    expect(state.board.flat()).toHaveLength(25);
    for (const { id } of state.board.flat()) {
      const next = gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: id } });
      expect(next.duelAccusations).toMatchObject([{ targetId: id }]);
    }
    render(<MobileControllerView gameState={state} playerRole="DETECTIVE" onDispatchAction={vi.fn()} />);
    expect(screen.getByTestId("controller-locator").children).toHaveLength(9);
    expect(screen.getByRole("button", { name: state.board[0][1].name })).toBeDefined();
    expect(screen.queryByRole("button", { name: far.name })).toBeNull();
  });

  it("локальная победа не доходит до профиля, корневая записывается один раз", () => {
    const state = createInitialState("LINE_UP", "AI", "DETECTIVE");
    const target = DUEL_CHARACTERS[1];
    state.killerSecretId = target.id;
    state.detectiveSecretId = DUEL_CHARACTERS[0].id;
    const recordMatchResult = vi.fn();
    const matchResultRecordedRef = { current: false };
    const profile = renderHook(gameState => useMatchEndHandler({
      gameState, matchResultRecordedRef, recordMatchResult,
    }), { initialProps: state });
    // Оставляем порядок локальной раздачи неизменным, чтобы секреты совпали.
    const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
    const dispatch = vi.fn();
    render(<DuelScreen gameState={state} onBackToMenu={vi.fn()} onDispatchAction={dispatch} />);
    random.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: target.name }));
    fireEvent.click(screen.getByText("Выдвинуть обвинение"));
    expect(screen.getByText("Победа Следователя!")).toBeDefined();
    expect(dispatch).not.toHaveBeenCalled();
    expect(recordMatchResult).not.toHaveBeenCalled();
    const won = gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: target.id } });
    profile.rerender(won);
    profile.rerender({ ...won, log: [...won.log] });
    expect(recordMatchResult).toHaveBeenCalledTimes(1);
    expect(recordMatchResult).toHaveBeenCalledWith(true, expect.objectContaining({ mode: "LINE_UP", winnerRole: "DETECTIVE" }));
  });
});

describe("MobileControllerView Component", () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    { mode: "MANIAC_VS_OPERATIVE", role: "DETECTIVE", button: "Досье (2)", card: "dossier-card", action: "EXONERATE" },
    { mode: "THIEF_HUNT", role: "KILLER", button: "Маски (2)", card: "thief-mask-card", action: "FAST_DISGUISE" },
  ] as const)("dispatches the selected card from the shared hand sheet in $mode", ({ mode, role, button, card, action }) => {
    const state = createInitialState(mode, "ONLINE", role);
    state.currentTurn = role;
    const hand = state.board[0].slice(0, 2).map(character => character.id);
    if (role === "DETECTIVE") state.detectiveHand = hand;
    else state.killerHand = hand;
    const dispatch = vi.fn();

    render(<MobileControllerView gameState={state} playerRole={role} onDispatchAction={dispatch} />);
    expect(screen.queryByTestId("hand-sheet-content")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: button }));
    expect(screen.getByTestId("hand-sheet-content")).toBeDefined();
    expect(dispatch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId(`${card}-${hand[1]}`));
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: action, payload: { targetId: hand[1] } });
  });

  it("sends the question selected in the catalogue", () => {
    const state = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    const dispatch = vi.fn();
    render(<MobileControllerView gameState={state} playerRole="DETECTIVE" onDispatchAction={dispatch} />);

    fireEvent.click(screen.getByRole("button", { name: /Вопрос/i }));
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Это мужчина?"));
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить вопрос/i }));
    expect(dispatch).toHaveBeenCalledWith({ type: "DUEL_ASK_QUESTION", payload: { questionId: "q_gender_male" } });
  });

  it("renders waiting screen when it is not player's turn", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "DETECTIVE";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    expect(screen.getByText(/ОЖИДАНИЕ/i)).toBeDefined();
    expect(screen.getByText(/ВАШЕ ДОСЬЕ/i)).toBeDefined();
    expect(screen.getByText(/Сейчас ход другого игрока/i)).toBeDefined();
    expect(screen.getByText(/Дождитесь своего хода/i)).toBeDefined();
    // Action buttons must NOT be present on waiting screen
    expect(screen.queryByText(/ДОСТУПНЫЕ ДЕЙСТВИЯ/i)).toBeNull();
  });

  it("renders neighbors and actions when it is player's turn", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    expect(screen.getByText(/ДОСТУПНЫЕ ДЕЙСТВИЯ/i)).toBeDefined();
    expect(screen.getByRole("button", { name: /Маневр/i })).toBeDefined();
    expect(screen.getByText(/Ликвидация/i)).toBeDefined();
  });

  it("dispatches canonical SHIFT_BOARD with BACKWARD direction when shifting left", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";
    const dispatchSpy = vi.fn();

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={dispatchSpy}
      />
    );

    // Click on Shift action button
    const shiftButton = screen.getByRole("button", { name: /Маневр/i });
    fireEvent.click(shiftButton);

    // Этап 1: Select ROW & Row 1 (Ряд #1)
    fireEvent.click(screen.getByText(/Горизонталь/i));
    fireEvent.click(screen.getByText(/РЯД #1/i));

    // Этап 2: Select Direction Left (Влево) -> маневр немедленно выполняется в 1 клик
    fireEvent.click(screen.getByText(/ВЛЕВО/i));

    expect(dispatchSpy).toHaveBeenCalledWith({
      type: "SHIFT_BOARD",
      payload: {
        shiftType: "ROW",
        index: 0,
        direction: "BACKWARD",
      },
    });
  });

  it("dispatches PREVIEW_SHIFT when line is selected in step 2", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";
    const dispatchSpy = vi.fn();
    const previewSpy = vi.fn();

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={dispatchSpy}
        onSelectLinePreview={previewSpy}
      />
    );

    // Этап 1: open wizard and select COL (Вертикаль)
    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    fireEvent.click(screen.getByText(/Вертикаль/i));

    // Select Column 3 (Столбец #3)
    fireEvent.click(screen.getByText(/СТОЛБЕЦ #3/i));

    expect(dispatchSpy).toHaveBeenCalledWith({
      type: "PREVIEW_SHIFT",
      payload: {
        type: "COL",
        index: 2,
        direction: undefined,
      },
    });
    expect(previewSpy).toHaveBeenCalledWith({
      type: "COL",
      index: 2,
    });
  });

  it("supports back button navigation across wizard steps", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // Open shift panel -> Этап 1
    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    expect(screen.getByText(/ЭТАП 1 • ВЫБЕРИТЕ ЛИНИЮ ДЛЯ МАНЕВРА/i)).toBeDefined();

    // Select Row 1 -> Этап 2
    fireEvent.click(screen.getByText(/РЯД #1/i));
    expect(screen.getByText(/ЭТАП 2 • НАПРАВЛЕНИЕ ДЛЯ РЯДА #1/i)).toBeDefined();

    // Go back to Этап 1
    fireEvent.click(screen.getByRole("button", { name: /К выбору линии/i }));
    expect(screen.getByText(/ЭТАП 1 • ВЫБЕРИТЕ ЛИНИЮ ДЛЯ МАНЕВРА/i)).toBeDefined();

    // Cancel -> returns to main screen
    fireEvent.click(screen.getByRole("button", { name: /Назад к пульту/i }));
    expect(screen.getByText(/ДОСТУПНЫЕ ДЕЙСТВИЯ/i)).toBeDefined();
  });

  it("disables confirmation button and displays warning on Anti-Undo move", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";
    // Opponent last shifted ROW 0 FORWARD
    state.lastShift = {
      type: "ROW",
      index: 0,
      direction: "FORWARD",
    };

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // Этап 1: ROW & Row 1 (index 0)
    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    fireEvent.click(screen.getByText(/РЯД #1/i));

    // Этап 2: Direction screen displays Anti-Undo warning and disables LEFT button
    expect(screen.getByText(/Anti-Undo: ход отменяет предыдущий маневр соперника/i)).toBeDefined();
    const leftButton = screen.getByRole("button", { name: /ВЛЕВО/i });
    expect(leftButton).toHaveProperty("disabled", true);
  });

  it("locks controller into waiting screen immediately after shift execution (Step 6)", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // Execute valid shift (Этап 1: линия -> Этап 2: стрелка с мгновенным выполнением)
    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    fireEvent.click(screen.getByText(/РЯД #2/i));
    fireEvent.click(screen.getByText(/ВПРАВО/i));

    // Controller should instantly show waiting screen
    expect(screen.getByText(/ОЖИДАНИЕ/i)).toBeDefined();
    expect(screen.getByText(/Сейчас ход другого игрока/i)).toBeDefined();
    expect(screen.queryByText(/ДОСТУПНЫЕ ДЕЙСТВИЯ/i)).toBeNull();
  });

  it("allows selecting player's own card in 3x3 radar grid", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // Find the center card with "ВЫ" badge
    const youBadge = screen.getByText("ВЫ");
    expect(youBadge).toBeDefined();

    const centerCardContainer = youBadge.closest(".cursor-pointer");
    expect(centerCardContainer).toBeDefined();

    // Clicking center card is enabled and marks it as target
    fireEvent.click(centerCardContainer!);
    expect(centerCardContainer?.getAttribute("data-selected")).toBe("true");
  });

  it("opens DetectiveNotebookModal when clicking БЛОКНОТ button both on turn and waiting screen", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    const { rerender } = render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // 1. On turn screen
    const notebookBtn = screen.getByRole("button", { name: /БЛОКНОТ/i });
    expect(notebookBtn).toBeDefined();
    fireEvent.click(notebookBtn);
    expect(screen.getByText(/БЛОКНОТ РАССЛЕДОВАНИЯ/i)).toBeDefined();

    // Close notebook
    fireEvent.click(screen.getByRole("button", { name: /Закрыть блокнот/i }));
    expect(screen.queryByText(/БЛОКНОТ РАССЛЕДОВАНИЯ/i)).toBeNull();

    // 2. On waiting screen
    state.currentTurn = "DETECTIVE";
    rerender(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    const waitingNotebookBtn = screen.getByRole("button", { name: /БЛОКНОТ/i });
    expect(waitingNotebookBtn).toBeDefined();
    fireEvent.click(waitingNotebookBtn);
    expect(screen.getByText(/БЛОКНОТ РАССЛЕДОВАНИЯ/i)).toBeDefined();
  });

  it("triggers haptic vibration pattern when turn transitions to the player", () => {
    vi.spyOn(Capacitor, "isPluginAvailable").mockReturnValue(false);
    const vibrateSpy = vi.fn();
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateSpy,
      configurable: true,
      writable: true,
    });

    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "DETECTIVE";

    const { rerender } = render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    expect(vibrateSpy).not.toHaveBeenCalled();

    // Turn changes to KILLER
    const nextState = { ...state, currentTurn: "KILLER" as const };
    rerender(
      <MobileControllerView
        gameState={nextState}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // Should vibrate with 'turn' pattern [100, 50, 100]
    expect(vibrateSpy).toHaveBeenCalledWith([100, 50, 100]);
  });

  it("renders lobby waiting screen with 'ПОКИНУТЬ ЛОББИ' emergency exit button when room is in LOBBY or WAITING status", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    (state as any).status = "LOBBY";
    const onLeaveLobbySpy = vi.fn();

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
        onLeaveLobby={onLeaveLobbySpy}
      />
    );

    expect(screen.getByText("ВЫ В ЛОББИ")).toBeDefined();
    expect(screen.getByText(/Ожидайте запуска игры на телевизоре/i)).toBeDefined();

    const exitBtn = screen.getByRole("button", { name: /ПОКИНУТЬ ЛОББИ/i });
    expect(exitBtn).toBeDefined();

    fireEvent.click(exitBtn);
    expect(onLeaveLobbySpy).toHaveBeenCalledTimes(1);
  });

  it("THIEF_HUNT Police: switches 3x3 locator to patrol officers, allows arresting officer neighbor and blocks arresting officer self", () => {
    const state = createInitialState("THIEF_HUNT", "ONLINE", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    state.detectiveSecretId = state.board[0][0].id;
    const officer1 = state.board[4][3];
    const officer2 = state.board[0][4];
    const officer1Neighbor = state.board[4][4];
    state.uniformedOfficers = [officer1.id, officer2.id];
    state.killerSecretId = officer1Neighbor.id;

    const onDispatch = vi.fn();
    render(
      <MobileControllerView
        gameState={state}
        playerRole="DETECTIVE"
        onDispatchAction={onDispatch}
      />
    );

    // Переключатель секторов (Шеф + 2 патрульных) отображается
    expect(screen.getByTestId("patrol-sector-switcher")).toBeDefined();
    expect(screen.getByTestId("locator-anchor-officer-0")).toBeDefined();
    expect(screen.getByTestId("locator-anchor-officer-1")).toBeDefined();

    // Переключаемся на сектор 1-го патрульного
    fireEvent.click(screen.getByTestId("locator-anchor-officer-0"));

    // В центре — сам патрульный с бейджем ПАТРУЛЬ; при его выборе Задержание заблокировано, а Вызов патруля активен
    const officerCenterBtn = screen.getByRole("button", { name: officer1.name });
    fireEvent.click(officerCenterBtn);
    const accuseBtn = screen.getByRole("button", { name: /Задержание/i }) as HTMLButtonElement;
    const patrolBtn = screen.getByRole("button", { name: /Вызов патруля/i }) as HTMLButtonElement;
    expect(accuseBtn.disabled).toBe(true);
    expect(patrolBtn.disabled).toBe(false);

    // Выбираем соседа 1-го патрульного и выполняем Задержание
    const neighborCard = screen.getByRole("button", { name: officer1Neighbor.name });
    fireEvent.click(neighborCard);
    expect((screen.getByRole("button", { name: /Задержание/i }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить/i }));

    expect(onDispatch).toHaveBeenCalledWith({
      type: "ACCUSE",
      payload: { targetId: officer1Neighbor.id },
    });
  });

  it("рендерит тактическую рамку-видоискатель с L-скобками и наклеенную бирку ВЫ на центральной клетке локатора 3×3", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "DETECTIVE");
    state.currentTurn = "DETECTIVE";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="DETECTIVE"
        onDispatchAction={vi.fn()}
      />
    );

    const brackets = screen.getByTestId("locator-viewfinder-brackets");
    expect(brackets.querySelectorAll(".neo-vf-corner").length).toBe(4);
    const sticker = screen.getByTestId("locator-self-sticker");
    expect(sticker.className).toContain("neo-agent-sticker");
    expect(sticker.textContent?.trim()).toBe("ВЫ");
  });
});
