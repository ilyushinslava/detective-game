import { describe, it, expect, vi } from "vitest";
import {
  robNeighbor, killCharacter, spyCatch,
  isOppositeShift,
  getAdjacentCharacters,
  createInitialState,
  cleanupDeadCharacters,
  canCleanupBoard,
  shiftBoard,
} from "../gameLogic";
import type { Character, GameState } from "../../types/game";
import { gameReducer } from "../gameReducer";
import { createInitialDuelState, duelReducer } from "../duelLogic";
import { TROPHIES_REQUIRED } from "../../constants/gameRules";
import { DUEL_QUESTIONS } from "../../constants/duelQuestions";

const createMockChar = (id: string, name: string, isAlive = true): Character => ({
  id, name, isAlive, isExonerated: false
});

describe("Ядро правил игры (gameLogic)", () => {
  it.each(["LINE_UP", "SECRET_SERVICE", "THIEF_HUNT", "MANIAC_VS_OPERATIVE"] as const)(
    "%s — таймер и двойной тап с одного экрана передают ход только раз", mode => {
      const state = createInitialState(mode, "PVP");
      const move = mode === "LINE_UP"
        ? { type: "DUEL_ASK_QUESTION", payload: { questionId: DUEL_QUESTIONS[0].id }, expectedTurn: 0 } as const
        : { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" }, expectedTurn: 0 } as const;
      const timeout = { type: "TURN_TIMEOUT", expectedTurn: 0 } as const;
      for (const first of [move, timeout]) {
        const next = gameReducer(state, first);
        expect(next.turnCount).toBe(1);
        expect(gameReducer(next, move)).toBe(next);
        expect(gameReducer(next, timeout)).toBe(next);
        expect(gameReducer(next, { ...timeout, expectedTurn: 1 }).turnCount).toBe(2);
      }
    });

  it("не расходует попытку на неизвестную карту и изолирует команды дуэли", () => {
    const duel = createInitialDuelState();
    expect(duelReducer(duel, { type: "ACCUSE", payload: { targetId: "absent" } })).toBe(duel);
    const board = createInitialState("THIEF_HUNT", "PVP");
    expect(gameReducer(board, { type: "RESOLVE_DUEL_TIE_BREAK" })).toBe(board);
    const line = createInitialState("LINE_UP", "PVP");
    expect(gameReducer(line, { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } })).toBe(line);
    const broken = [board.board[0], []];
    expect(shiftBoard(broken, "COL", 0, "FORWARD")).toBe(broken);
  });

  it.each(["INTERROGATE", "CAPTURE_SPY"] as const)("%s не отнимает ход при неверной цели или месте", type => {
    const state = createInitialState("SECRET_SERVICE", "PVP");
    for (const prev of [state, { ...state, activeSpyIndex: 99 }]) {
      expect(gameReducer(prev, { type, payload: { targetId: "absent" } })).toBe(prev);
      expect(gameReducer(prev, { type, payload: null })).toBe(prev);
    }
  });

  it("должно блокировать отмену хода противника (anti-undo)", () => {
    const lastRowShift = { type: "ROW" as const, index: 2, direction: "FORWARD" as const };
    expect(isOppositeShift(lastRowShift, "ROW", 2, "BACKWARD")).toBe(true);
    expect(isOppositeShift(lastRowShift, "ROW", 2, "FORWARD")).toBe(false);
    expect(isOppositeShift(lastRowShift, "ROW", 1, "BACKWARD")).toBe(false);
    expect(isOppositeShift(lastRowShift, "COL", 2, "BACKWARD")).toBe(false);

    const lastColShift = { type: "COL" as const, index: 1, direction: "BACKWARD" as const };
    expect(isOppositeShift(lastColShift, "COL", 1, "FORWARD")).toBe(true);
    expect(isOppositeShift(lastColShift, "COL", 1, "BACKWARD")).toBe(false);
    expect(isOppositeShift(lastColShift, "COL", 0, "FORWARD")).toBe(false);
    expect(isOppositeShift(lastColShift, "ROW", 1, "FORWARD")).toBe(false);

    expect(isOppositeShift(null, "ROW", 0, "FORWARD")).toBe(false);
    expect(isOppositeShift(null, "COL", 1, "BACKWARD")).toBe(false);
  });

  it("gameReducer: anti-undo блокирует локальный обратный сдвиг (!isRemote), но пропускает удалённый (isRemote)", () => {
    const initial = createInitialState("THIEF_HUNT", "ONLINE", "KILLER");
    const afterFirst = gameReducer(initial, {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 0, direction: "FORWARD" },
    });
    expect(afterFirst.lastShift).toEqual({ type: "ROW", index: 0, direction: "FORWARD" });

    // Локальный обратный сдвиг отклоняется без изменений
    const blockedLocal = gameReducer(afterFirst, {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 0, direction: "BACKWARD" },
    });
    expect(blockedLocal).toBe(afterFirst);

    // Удалённый обратный сдвиг (senderId: "remote") применяется безусловно
    const appliedRemote = gameReducer(afterFirst, {
      type: "SHIFT_BOARD",
      senderId: "remote",
      payload: { shiftType: "ROW", index: 0, direction: "BACKWARD" },
    });
    expect(appliedRemote).not.toBe(afterFirst);
    expect(appliedRemote.board[0].map((c) => c.id)).toEqual(initial.board[0].map((c) => c.id));
  });

  it("должно корректно находить соседей клетки (включая диагонали)", () => {
    const board: Character[][] = [
      [createMockChar("1", "A"), createMockChar("2", "B"), createMockChar("3", "C")],
      [createMockChar("4", "D"), createMockChar("5", "E"), createMockChar("6", "F")],
      [createMockChar("7", "G"), createMockChar("8", "H"), createMockChar("9", "I")],
    ];
    const centerNeighbors = getAdjacentCharacters(board, "5");
    expect(centerNeighbors.length).toBe(8);
  });

  it("Гарантия колоды: все карты в evidenceDeck, руках и ролях присутствуют на поле 5x5", () => {
    const modes = ["MANIAC_VS_OPERATIVE", "THIEF_HUNT", "SECRET_SERVICE"] as const;
    
    modes.forEach(mode => {
      const state = createInitialState(mode, "PVP", "DETECTIVE");
      const boardIds = new Set(state.board.flat().map(c => c.id));
      expect(boardIds.size).toBe(25);
      
      // Проверяем колоду
      state.evidenceDeck.forEach(id => {
        expect(boardIds.has(id), `В режиме ${mode} карта ${id} из колоды отсутствует на поле`).toBe(true);
      });

      // Проверяем руки и роли
      expect(boardIds.has(state.killerSecretId)).toBe(true);
      expect(boardIds.has(state.detectiveSecretId)).toBe(true);
      state.detectiveHand.forEach(id => expect(boardIds.has(id)).toBe(true));
      state.killerHand?.forEach(id => expect(boardIds.has(id)).toBe(true));
      state.uniformedOfficers?.forEach(id => expect(boardIds.has(id)).toBe(true));
      state.spies?.forEach(spy => expect(boardIds.has(spy.secretId)).toBe(true));
    });
  });

  it("не применяет действия другого режима даже при наличии цели", () => {
    const thief = createInitialState("THIEF_HUNT", "ONLINE");
    const maniac = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE");
    const neighbor = getAdjacentCharacters(thief.board, thief.killerSecretId)[0];
    expect(gameReducer(thief, { type: "KILL_CHARACTER", payload: { targetId: neighbor.id } })).toBe(thief);
    expect(gameReducer(thief, { type: "DISGUISE" })).toBe(thief);
    expect(gameReducer(maniac, { type: "FAST_DISGUISE", payload: { targetId: neighbor.id } })).toBe(maniac);
  });

  it("цель сценария имеет приоритет, агент не разоблачает себя, раскрытая карта уплотняется один раз", () => {
    const state = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", 3, 3);
    expect(state.spyTargetTrophies).toBe(3);
    expect(spyCatch(state, state.spies![0].secretId)).toBe(state);
    const card = state.board[0][0];
    card.unmaskedSpyIndex = 0;
    const next = cleanupDeadCharacters(state);
    expect(next.board.flat().at(-1)).toBe(card);
    expect(next.activeSpyIndex).toBe(1);
    expect(cleanupDeadCharacters(next)).toBe(next);
  });

  it("cleanupDeadCharacters смещает убитых в конец поля без добора карт", () => {
    const board: Character[][] = Array(5).fill(null).map((_, r) =>
      Array(5).fill(null).map((__, c) => createMockChar(`c_${r}_${c}`, `Персонаж ${r}_${c}`))
    );
    board[0][0].isAlive = false;

    const state: GameState = {
      mode: "MANIAC_VS_OPERATIVE", opponent: "AI", playerRole: "DETECTIVE", board,
      boardSize: 5, victimList: [],
      currentTurn: "DETECTIVE", killerSecretId: "c_1_1", detectiveSecretId: "c_2_2",
      detectiveHand: [], evidenceDeck: ["c25"], killCount: 1, winner: null,
      log: [], lastShift: null, lastInterrogation: null,
    };

    expect(cleanupDeadCharacters(state)).toBe(state);
    const nextState = cleanupDeadCharacters({ ...state, currentTurn: "KILLER" });

    expect(nextState.evidenceDeck).toEqual(["c25"]);
    expect(nextState.board.flat().length).toBe(25);
    expect(nextState.board.flat()[24].id).toBe("c_0_0");
    expect(nextState.board.flat()[24].isAlive).toBe(false);
  });

  it("canCleanupBoard: неактивна (false) при всех живых персонажах, активна (true) при наличии убитых", () => {
    const aliveBoard: Character[][] = Array(5).fill(null).map((_, r) =>
      Array(5).fill(null).map((__, c) => createMockChar(`c_${r}_${c}`, `Персонаж ${r}_${c}`, true))
    );

    // При полном здоровье всех персонажей зачистка строго недоступна
    expect(canCleanupBoard(aliveBoard)).toBe(false);

    // Убиваем персонажа в начале поля
    aliveBoard[0][1].isAlive = false;
    expect(canCleanupBoard(aliveBoard)).toBe(true);
  });

  describe("shiftBoard: строгая валидация и защита от выхода за границы", () => {
    const createBoard3x3 = (): Character[][] => [
      [createMockChar("c1", "A"), createMockChar("c2", "B"), createMockChar("c3", "C")],
      [createMockChar("c4", "D"), createMockChar("c5", "E"), createMockChar("c6", "F")],
      [createMockChar("c7", "G"), createMockChar("c8", "H"), createMockChar("c9", "I")],
    ];

    it("безопасно возвращает исходное поле при выходе индекса за границы (index < 0 или index >= size)", () => {
      const board = createBoard3x3();

      // Отрицательный индекс строки
      const resNegRow = shiftBoard(board, "ROW", -1, "FORWARD");
      expect(resNegRow).toBe(board);

      // Индекс строки равен длине (3)
      const resOverflowRow = shiftBoard(board, "ROW", 3, "FORWARD");
      expect(resOverflowRow).toBe(board);

      // Отрицательный индекс колонки
      const resNegCol = shiftBoard(board, "COL", -5, "BACKWARD");
      expect(resNegCol).toBe(board);

      // Индекс колонки за пределами
      const resOverflowCol = shiftBoard(board, "COL", 99, "BACKWARD");
      expect(resOverflowCol).toBe(board);
    });

    it("безопасно отклоняет невалидные типы индексов (NaN, нецелые числа)", () => {
      const board = createBoard3x3();

      expect(shiftBoard(board, "ROW", NaN as any, "FORWARD")).toBe(board);
      expect(shiftBoard(board, "ROW", 1.5 as any, "FORWARD")).toBe(board);
      expect(shiftBoard(board, "ROW", "0" as any, "FORWARD")).toBe(board);
      expect(shiftBoard(board, "ROW", undefined as any, "FORWARD")).toBe(board);
    });

    it("безопасно обрабатывает невалидную структуру поля или невалидные направления", () => {
      expect(shiftBoard([] as any, "ROW", 0, "FORWARD")).toEqual([]);
      expect(shiftBoard(null as any, "ROW", 0, "FORWARD")).toBeNull();

      const board = createBoard3x3();
      expect(shiftBoard(board, "INVALID" as any, 0, "FORWARD")).toBe(board);
      expect(shiftBoard(board, "ROW", 0, "SIDEWAYS" as any)).toBe(board);
    });

    it("корректно сдвигает валидные строки и колонки (тороидальный сдвиг)", () => {
      const board = createBoard3x3();

      // Сдвиг строки 0 FORWARD (вправо): c3 становится на место c1
      const shiftedRow = shiftBoard(board, "ROW", 0, "FORWARD");
      expect(shiftedRow[0].map(c => c.id)).toEqual(["c3", "c1", "c2"]);
      expect(shiftedRow[1].map(c => c.id)).toEqual(["c4", "c5", "c6"]);

      // Сдвиг колонки 1 FORWARD (вниз): c8 становится на место c2
      const shiftedCol = shiftBoard(board, "COL", 1, "FORWARD");
      expect(shiftedCol[0][1].id).toBe("c8");
      expect(shiftedCol[1][1].id).toBe("c2");
      expect(shiftedCol[2][1].id).toBe("c5");

      // Сдвиг строки 0 BACKWARD (влево): c1 уходит в конец строки
      const shiftedRowBack = shiftBoard(board, "ROW", 0, "BACKWARD");
      expect(shiftedRowBack[0].map(c => c.id)).toEqual(["c2", "c3", "c1"]);
      expect(shiftedRowBack[1].map(c => c.id)).toEqual(["c4", "c5", "c6"]);

      // Сдвиг колонки 1 BACKWARD (вверх): c2 уходит в низ колонки
      const shiftedColBack = shiftBoard(board, "COL", 1, "BACKWARD");
      expect(shiftedColBack[0][1].id).toBe("c5");
      expect(shiftedColBack[1][1].id).toBe("c8");
      expect(shiftedColBack[2][1].id).toBe("c2");
      expect(shiftedColBack[0][0].id).toBe("c1");
    });
  });
});

describe("Цели и тайные личности", () => {
  it("каждая из 25 позиций доступна обеим ролям LINE_UP без совпадений", () => {
    let seed = 22;
    const random = vi.spyOn(Math, "random").mockImplementation(() =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    try {
      const first = new Set<number>(), second = new Set<number>();
      for (let i = 0; i < 400; i++) {
        const state = createInitialState("LINE_UP", "PVP");
        const ids = state.board.flat().map(c => c.id);
        expect(state.killerSecretId).not.toBe(state.detectiveSecretId);
        first.add(ids.indexOf(state.killerSecretId));
        second.add(ids.indexOf(state.detectiveSecretId));
      }
      const cells = new Set(Array.from({ length: 25 }, (_, i) => i));
      expect(first).toEqual(cells);
      expect(second).toEqual(cells);
    } finally { random.mockRestore(); }
  });

  it.each([[2, 3], [3, 4], [4, 3]])("цель для %i агентов равна %i", (count, goal) => {
    expect(createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", count).spyTargetTrophies).toBe(goal);
  });

  it("восьмое сокровище завершает охоту", () => {
    expect(TROPHIES_REQUIRED).toBe(8);
    const state = createInitialState("THIEF_HUNT", "PVP");
    const id = getAdjacentCharacters(state.board, state.killerSecretId)[0].id;
    expect(robNeighbor({ ...state, trophiesKiller: TROPHIES_REQUIRED - 2 }, id).winner).toBeNull();
    expect(robNeighbor({ ...state, trophiesKiller: TROPHIES_REQUIRED - 1 }, id).winner).toBe("KILLER");
  });

  it("нельзя ликвидировать себя или повторно убить соседа", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP");
    expect(killCharacter(state, state.killerSecretId)).toBe(state);
    const id = getAdjacentCharacters(state.board, state.killerSecretId).find(c => c.id !== state.detectiveSecretId)!.id;
    const next = killCharacter(state, id);
    expect(next).not.toBe(state);
    expect(killCharacter(next, id)).toBe(next);
  });
});
