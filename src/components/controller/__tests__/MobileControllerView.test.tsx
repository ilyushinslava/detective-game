// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook, render, screen, fireEvent, cleanup } from "@testing-library/react";
import { DuelScreen } from "../../duel/DuelScreen";
import { gameReducer } from "../../../utils/gameReducer";
import { TV_SUSPENSE_CLIMAX_MS } from "../../../utils/tvDramaturgy";
import { useState, useRef } from "react";
import { useAiTurn } from "../../../hooks/useAiTurn";
import { gameTimerService } from "../../../hooks/useGameTimer";
import type { GameState } from "../../../types/game";
import { useMatchEndHandler } from "../../../hooks/useMatchEndHandler";
import { DUEL_QUESTIONS } from "../../../constants/duelQuestions";
import { DUEL_CHARACTERS } from "../../../constants/duelCharacters";
import { TROPHIES_REQUIRED, TURN_TIME_LIMIT_MS } from "../../../constants/gameRules";
import { MobileControllerView } from "../MobileControllerView";
import { createInitialState, getAdjacentCharacters } from "../../../utils/gameLogic";
import { Capacitor } from "@capacitor/core";

const noop = () => {};

function OfflineDuel({ initial, record }: { initial: GameState; record: () => void }) {
  const [gameState, setGameState] = useState(initial);
  const matchResultRecordedRef = useRef(false);
  useAiTurn({ gameState, setGameState, isIntroPhase: false, isLobbyOpen: false,
    setSelectedId: noop, setToastMessage: noop });
  useMatchEndHandler({ gameState, matchResultRecordedRef, recordMatchResult: record });
  return <>
    <output data-testid="history">{gameState.duelHistory?.map(q => q.askerRole).join(",")}</output>
    <DuelScreen gameState={gameState} onBackToMenu={noop} onRematch={noop}
      onDispatchAction={action => setGameState(prev => gameReducer(prev, action))} />
  </>;
}

describe("LINE_UP — граница экрана и матча", () => {
  afterEach(() => {
    cleanup();
    gameTimerService.reset();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("после смены хода ошибочно обвинённый жив и исключён", () => {
    const state = createInitialState("LINE_UP", "PVP", "DETECTIVE");
    const id = state.board.flat().find(c => c.id !== state.killerSecretId && c.id !== state.detectiveSecretId)!.id;
    const next = gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: id } });
    expect(next.currentTurn).toBe("KILLER");
    expect(next.board.flat().find(c => c.id === id)?.isAlive).toBe(true);
    render(<DuelScreen gameState={gameReducer(next, { type: "CONFIRM_TURN_READY" })} onBackToMenu={noop} onRematch={noop} onDispatchAction={noop} />);
    expect(screen.getByText("ИСКЛЮЧЁН")).toBeDefined();
    expect(screen.queryByText("УБИТ")).toBeNull();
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

  it("вопрос экрана передаёт ход боту, ответ возвращается через корень", () => {
    vi.useFakeTimers();
    render(<OfflineDuel initial={createInitialState("LINE_UP", "AI", "DETECTIVE")} record={vi.fn()} />);
    fireEvent.click(screen.getByText("Задать вопрос"));
    fireEvent.click(screen.getByText("Это мужчина?"));
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить вопрос/i }));
    expect(screen.getByTestId("history").textContent).toBe("DETECTIVE");
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
    act(() => vi.advanceTimersByTime(2200));
    expect(screen.getByTestId("history").textContent).toBe("DETECTIVE,KILLER");
    expect(screen.getByText("Ход: Следователь")).toBeDefined();
  });

  it("скрывает роль при раздаче и передаёт ход после вопроса через повторную шторку", () => {
    render(<OfflineDuel initial={createInitialState("LINE_UP", "PVP", "DETECTIVE")} record={vi.fn()} />);
    expect(screen.queryByTestId("my-character-highlight")).toBeNull();
    expect(screen.queryByText("Задать вопрос")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Я взял телефон" }));
    fireEvent.click(screen.getByText("Задать вопрос"));
    fireEvent.click(screen.getByText("Это мужчина?"));
    fireEvent.click(screen.getByRole("button", { name: /Подтвердить вопрос/i }));
    expect(screen.queryByTestId("my-character-highlight")).toBeNull();
    expect(screen.queryByText("Задать вопрос")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Я взял телефон" }));
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
    expect(screen.getByText("Задать вопрос").closest("button")?.disabled).toBe(false);
  });

  it("отменяет ход ИИ на паузе, при выходе и размонтировании", () => {
    vi.useFakeTimers();
    const gameState = createInitialState("LINE_UP", "AI", "DETECTIVE");
    gameState.currentTurn = "KILLER";
    const setGameState = vi.fn();
    const { result, rerender, unmount } = renderHook(
      (flags: { isPaused: boolean; isIntroPhase: boolean }) => useAiTurn({
        gameState, setGameState, ...flags, isLobbyOpen: false, setSelectedId: noop, setToastMessage: noop,
      }), { initialProps: { isPaused: false, isIntroPhase: false } });
    expect(result.current.isAIThinking).toBe(true);
    rerender({ isPaused: true, isIntroPhase: false });
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.isAIThinking).toBe(false);
    rerender({ isPaused: false, isIntroPhase: false });
    expect(result.current.isAIThinking).toBe(true);
    rerender({ isPaused: false, isIntroPhase: true });
    expect(result.current.isAIThinking).toBe(false);
    rerender({ isPaused: false, isIntroPhase: false });
    unmount();
    act(() => vi.advanceTimersByTime(3000));
    expect(setGameState).not.toHaveBeenCalled();
  });

  it("офлайн-таймаут передаёт ход ровно один раз", () => {
    render(<OfflineDuel initial={createInitialState("LINE_UP", "AI", "DETECTIVE")} record={vi.fn()} />);
    act(() => gameTimerService.setSeconds(30));
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
    expect(screen.getByText("30s")).toBeDefined();
  });

  it("сетевой экран отображает серверную паузу, возобновление и новый ход без клиентского таймаута", () => {
    vi.useFakeTimers();
    const state = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
    const props = { onRematch: noop, onBackToMenu: noop, onDispatchAction: vi.fn() };
    const view = render(<DuelScreen {...props} gameState={state} turnTimerRemainingMs={12700} isTurnTimerPaused />);
    act(() => vi.advanceTimersByTime(31000));
    expect(screen.getByText("13s")).toBeDefined();
    expect(screen.getByText("Задать вопрос").closest("button")?.disabled).toBe(true);
    view.rerender(<DuelScreen {...props} gameState={state} turnTimerRemainingMs={11700} />);
    expect(screen.getByText("12s")).toBeDefined();
    expect(screen.getByText("Задать вопрос").closest("button")?.disabled).toBe(false);
    const next = gameReducer(state, { type: "TURN_TIMEOUT" });
    view.rerender(<DuelScreen {...props} gameState={next} turnTimerRemainingMs={TURN_TIME_LIMIT_MS} />);
    expect(screen.getByText("Ход: Подозреваемый")).toBeDefined();
    expect(screen.getByText("30s")).toBeDefined();
    expect(props.onDispatchAction).not.toHaveBeenCalled();
  });

  it("пульт отправляет явно выбранную дальнюю цель, корень принимает все 25 карт", () => {
    const state = createInitialState("LINE_UP", "ONLINE", "DETECTIVE");
    state.detectiveSecretId = state.board[0][0].id;
    const far = state.board[4][4];
    state.killerSecretId = far.id;
    expect(state.board.flat()).toHaveLength(25);
    for (const { id } of state.board.flat()) {
      const next = gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: id } });
      expect(next.duelAccusations).toMatchObject([{ targetId: id }]);
    }
    expect(gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: "absent" } })).toBe(state);
    const dispatch = vi.fn();
    render(<MobileControllerView gameState={state} playerRole="DETECTIVE" onDispatchAction={dispatch} />);
    expect(screen.getByTestId("controller-locator").children).toHaveLength(25);
    fireEvent.click(screen.getByRole("button", { name: /Обвинение/i }));
    expect(screen.queryByText("Подтвердить")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: far.name }));
    fireEvent.click(screen.getByRole("button", { name: /Обвинение/i }));
    expect(screen.queryByRole("button", { name: "Подтвердить" })).toBeNull();
    expect(dispatch).toHaveBeenCalledWith({ type: "DUEL_ACCUSE", payload: { targetId: far.id } });
  });

  it("победа с экрана записывается в профиль один раз при ререндерах", () => {
    vi.useFakeTimers();
    const state = createInitialState("LINE_UP", "AI", "DETECTIVE");
    const target = state.board.flat().find(c => c.id === state.killerSecretId)!;
    const recordMatchResult = vi.fn();
    const view = render(<OfflineDuel initial={state} record={recordMatchResult} />);
    expect(recordMatchResult).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: target.name }));
    fireEvent.click(screen.getByText("Выдвинуть обвинение"));
    act(() => vi.advanceTimersByTime(TV_SUSPENSE_CLIMAX_MS));
    expect(screen.getByText("Победа Следователя!")).toBeDefined();
    view.rerender(<OfflineDuel initial={state} record={() => recordMatchResult()} />);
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
    expect(dispatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("hand-preview-confirm"));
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

    expect(screen.getByRole("heading", { name: /Сейчас ход другого игрока/i })).toBeDefined();
    expect(screen.getByTestId("controller-waiting-phase-badge").textContent).toContain("Сейчас ход другого игрока");
    expect(screen.getByText(/ВАША РОЛЬ/i)).toBeDefined();
    expect(screen.getByText(/Следите за происходящим на телевизоре/i)).toBeDefined();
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
    expect(screen.getByText(/Ликвидация/i).closest("button")?.disabled).toBe(true);
  });

  it("пульт показывает цель Грабителя и блокирует пустую руку", () => {
    const state = createInitialState("THIEF_HUNT", "ONLINE", "KILLER");
    state.killerHand = [];
    const robbed = getAdjacentCharacters(state.board, state.killerSecretId)[0];
    robbed.isRobbed = true;
    render(<MobileControllerView gameState={state} playerRole="KILLER" onDispatchAction={vi.fn()} />);
    expect(screen.getByText("Украдено: 0/" + TROPHIES_REQUIRED)).toBeDefined();
    expect(screen.getByText(/Конспирация/i).closest("button")?.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: robbed.name }));
    const steal = screen.getByText("Кража").closest("button");
    expect(steal?.disabled).toBe(true);
    expect(steal?.title).toBe("Уже ограблен");
  });

  it("dispatches canonical SHIFT_BOARD with BACKWARD direction when shifting left", () => {
    window.localStorage.clear();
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

    // Открываем панель манёвра (ось «РЯД»)
    const shiftButton = screen.getByRole("button", { name: /Маневр/i });
    fireEvent.click(shiftButton);

    const row0Track = screen.getByTestId("shift-track-0");
    fireEvent.pointerDown(row0Track, { pointerId: 1, clientX: 140, clientY: 24, button: 0 });
    fireEvent.pointerMove(row0Track, { pointerId: 1, clientX: 80, clientY: 24 });
    fireEvent.pointerUp(row0Track, { pointerId: 1, clientX: 80, clientY: 24 });

    expect(dispatchSpy).toHaveBeenLastCalledWith({
      type: "SHIFT_BOARD",
      payload: {
        shiftType: "ROW",
        index: 0,
        direction: "BACKWARD",
      },
    });
  });

  it("dispatches LINE_PREVIEW on pointerdown and PREVIEW_SHIFT when dragging rail track", () => {
    window.localStorage.clear();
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

    // Открываем панель и переключаем ось на СТОЛБЕЦ
    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    fireEvent.click(screen.getByTestId("shift-axis-col"));

    const col2Track = screen.getByTestId("shift-track-2");
    fireEvent.pointerDown(col2Track, { pointerId: 1, clientX: 24, clientY: 120, button: 0 });

    expect(dispatchSpy).toHaveBeenCalledWith({
      type: "LINE_PREVIEW",
      payload: { line: { type: "COL", index: 2 } },
    });
    expect(previewSpy).toHaveBeenCalledWith({
      type: "COL",
      index: 2,
    });

    // Потягивание вниз включает PREVIEW_SHIFT
    fireEvent.pointerMove(col2Track, { pointerId: 1, clientX: 24, clientY: 145 });
    expect(dispatchSpy).toHaveBeenCalledWith({
      type: "PREVIEW_SHIFT",
      payload: {
        type: "COL",
        index: 2,
        direction: "FORWARD",
      },
    });
  });

  it("closes shift panel and cancels preview on cancel button click", () => {
    window.localStorage.clear();
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    expect(screen.getByTestId("controller-shift-panel")).toBeDefined();
    expect(screen.getByText("МАНЁВР")).toBeDefined();
    expect(screen.getByTestId("shift-axis-row")).toBeDefined();
    expect(screen.getByTestId("shift-axis-col")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Отмена/i }));
    expect(screen.queryByTestId("controller-shift-panel")).toBeNull();
    expect(screen.getByText(/ДОСТУПНЫЕ ДЕЙСТВИЯ/i)).toBeDefined();
  });

  it("blocks Anti-Undo rail gesture and displays Anti-Undo seal", () => {
    window.localStorage.clear();
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";
    // Opponent last shifted ROW 0 FORWARD -> LEFT is blocked
    state.lastShift = {
      type: "ROW",
      index: 0,
      direction: "FORWARD",
    };
    const dispatchSpy = vi.fn();

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={dispatchSpy}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    expect(screen.getByTestId("shift-anti-undo-0-LEFT")).toBeDefined();

    const row0Track = screen.getByTestId("shift-track-0");
    fireEvent.pointerDown(row0Track, { pointerId: 1, clientX: 140, clientY: 24, button: 0 });
    fireEvent.pointerMove(row0Track, { pointerId: 1, clientX: 80, clientY: 24 });
    expect(row0Track.getAttribute("data-blocked")).toBe("true");
    fireEvent.pointerUp(row0Track, { pointerId: 1, clientX: 80, clientY: 24 });

    expect(dispatchSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: "SHIFT_BOARD" }));
  });

  it("locks controller into waiting screen immediately after shift execution (Step 6)", () => {
    window.localStorage.clear();
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";

    render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );

    // Выполняем сдвиг ряда #2 вправо свайпом по дорожке
    fireEvent.click(screen.getByRole("button", { name: /Маневр/i }));
    const row1Track = screen.getByTestId("shift-track-1");
    fireEvent.pointerDown(row1Track, { pointerId: 1, clientX: 100, clientY: 24, button: 0 });
    fireEvent.pointerMove(row1Track, { pointerId: 1, clientX: 160, clientY: 24 });
    fireEvent.pointerUp(row1Track, { pointerId: 1, clientX: 160, clientY: 24 });

    // Controller should instantly show waiting screen with live TV sync status
    expect(screen.getByRole("heading", { name: /Отправка на ТВ/i })).toBeDefined();
    expect(screen.getByTestId("controller-waiting-phase-badge").textContent).toContain("Отправка на ТВ");
    expect(screen.queryByText(/ДОСТУПНЫЕ ДЕЙСТВИЯ/i)).toBeNull();
  });

  it("своя карта видна, но не выбирается для ликвидации", () => {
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

    fireEvent.click(centerCardContainer!);
    expect(centerCardContainer?.getAttribute("data-selected")).toBeNull();
    expect(screen.getByText(/Ликвидация/i).closest("button")?.disabled).toBe(true);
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

    // В центре — сам патрульный с бейджем ПАТРУЛЬ; при его выборе Задержание заблокировано, а Смена патруля активен
    const officerCenterBtn = screen.getByRole("button", { name: officer1.name });
    fireEvent.click(officerCenterBtn);
    const accuseBtn = screen.getByRole("button", { name: /Задержание/i }) as HTMLButtonElement;
    const patrolBtn = screen.getByRole("button", { name: /Смена патруля/i }) as HTMLButtonElement;
    expect(accuseBtn.disabled).toBe(true);
    expect(patrolBtn.disabled).toBe(false);

    // Выбираем соседа 1-го патрульного и выполняем Задержание
    const neighborCard = screen.getByRole("button", { name: officer1Neighbor.name });
    fireEvent.click(neighborCard);
    expect((screen.getByRole("button", { name: /Задержание/i }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Задержание/i }));
    expect(screen.queryByRole("button", { name: /Подтвердить/i })).toBeNull();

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

  it("учитывает canCallPatrol и canEscapeManiac при пустой замаскированной evidenceDeck", () => {
    const thiefState = createInitialState("THIEF_HUNT", "ONLINE", "DETECTIVE");
    thiefState.currentTurn = "DETECTIVE";
    thiefState.evidenceDeck = [];
    thiefState.canCallPatrol = true;
    const officer = getAdjacentCharacters(thiefState.board, thiefState.detectiveSecretId)[0];
    thiefState.uniformedOfficers = [officer.id];

    const { unmount } = render(
      <MobileControllerView
        gameState={thiefState}
        playerRole="DETECTIVE"
        onDispatchAction={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: officer.name }));
    expect((screen.getByRole("button", { name: /Смена патруля/i }) as HTMLButtonElement).disabled).toBe(false);
    unmount();

    const maniacState = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    maniacState.currentTurn = "KILLER";
    maniacState.evidenceDeck = [];
    maniacState.canEscapeManiac = true;

    render(
      <MobileControllerView
        gameState={maniacState}
        playerRole="KILLER"
        onDispatchAction={vi.fn()}
      />
    );
    expect((screen.getByRole("button", { name: /Конспирация/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("разрешает выбор собственной клетки для кражи в THIEF_HUNT и опроса в SECRET_SERVICE (но не CAPTURE_SPY)", () => {
    const thiefState = createInitialState("THIEF_HUNT", "ONLINE", "KILLER");
    thiefState.currentTurn = "KILLER";
    const selfThief = thiefState.board.flat().find((c) => c.id === thiefState.killerSecretId)!;
    const onDispatchThief = vi.fn();

    const { unmount } = render(
      <MobileControllerView
        gameState={thiefState}
        playerRole="KILLER"
        onDispatchAction={onDispatchThief}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: selfThief.name }));
    const stealBtn = screen.getByRole("button", { name: /Кража/i }) as HTMLButtonElement;
    expect(stealBtn.disabled).toBe(false);
    fireEvent.click(stealBtn);
    expect(screen.queryByRole("button", { name: /Подтвердить/i })).toBeNull();
    expect(onDispatchThief).toHaveBeenCalledWith({
      type: "ROB_NEIGHBOR",
      payload: { targetId: selfThief.id },
    });
    unmount();

    const spyState = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", 2);
    spyState.activeSpyIndex = 0;
    const selfSpy = spyState.board.flat().find((c) => c.id === spyState.spies![0].secretId)!;
    const onDispatchSpy = vi.fn();

    render(
      <MobileControllerView
        gameState={spyState}
        playerRole="KILLER"
        mySpyIndex={0}
        onDispatchAction={onDispatchSpy}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: selfSpy.name }));
    expect((screen.getByRole("button", { name: /Разоблачение/i }) as HTMLButtonElement).disabled).toBe(true);
    const interrogateBtn = screen.getByRole("button", { name: /Опрос свидетелей/i }) as HTMLButtonElement;
    expect(interrogateBtn.disabled).toBe(false);
    fireEvent.click(interrogateBtn);
    expect(screen.queryByRole("button", { name: /Подтвердить/i })).toBeNull();
    expect(onDispatchSpy).toHaveBeenCalledWith({
      type: "INTERROGATE",
      payload: { targetId: selfSpy.id },
    });
  });

  it("показывает кнопку «Зачистка» в disabled-состоянии, когда нет выбывших, и не отправляет действие при клике", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";
    const dispatchSpy = vi.fn();

    const { rerender } = render(
      <MobileControllerView
        gameState={state}
        playerRole="KILLER"
        onDispatchAction={dispatchSpy}
      />
    );

    const cleanupBtn = screen.getByText("Зачистка").closest("button") as HTMLButtonElement;
    expect(cleanupBtn).toBeDefined();
    expect(cleanupBtn.disabled).toBe(true);
    expect(cleanupBtn.title).toBe("Нет выбывших");

    fireEvent.click(cleanupBtn);
    expect(dispatchSpy).not.toHaveBeenCalled();

    // После выбытия персонажа до живого карта зачистки становится активной
    const stateWithDead: GameState = {
      ...state,
      board: state.board.map((row, rIdx) =>
        row.map((c, cIdx) => (rIdx === 0 && cIdx === 0 ? { ...c, isAlive: false } : c))
      ),
    };
    rerender(
      <MobileControllerView
        gameState={stateWithDead}
        playerRole="KILLER"
        onDispatchAction={dispatchSpy}
      />
    );

    const enabledCleanupBtn = screen.getByText("Зачистка").closest("button") as HTMLButtonElement;
    expect(enabledCleanupBtn.disabled).toBe(false);
    fireEvent.click(enabledCleanupBtn);
    expect(dispatchSpy).toHaveBeenCalledWith({ type: "CLEANUP" });
  });
});
