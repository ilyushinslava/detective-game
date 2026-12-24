import { ALL_CHARACTERS } from "../../constants/characters";
import type { Character, GameModeType, GameState, LastShift, Role } from "../../types/game";
import { SPY_COLORS } from "../../types/game";

export const EMPTY_INTERROGATION = {
  lastInterrogation: null,
  lastSpyInterrogation: null,
  interrogationRadar: null,
} as const;

export const CHARACTERS_DATA = ALL_CHARACTERS;

export function shuffle<T>(array: T[], random = Math.random): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Проверяет правило Anti-Undo: запрет обратного сдвига той же линии.
 * @param lastShift Предыдущий сдвиг в партии
 * @param type Тип текущей линии ('ROW' или 'COL')
 * @param index Индекс линии
 * @param direction Направление сдвига ('FORWARD' или 'BACKWARD')
 * @returns true, если сдвиг отменяет предыдущий ход соперника
 */
export function isOppositeShift(
  lastShift: LastShift | null,
  type: "ROW" | "COL",
  index: number,
  direction: "FORWARD" | "BACKWARD",
): boolean {
  if (!lastShift) return false;
  return (
    lastShift.type === type &&
    lastShift.index === index &&
    lastShift.direction !== direction
  );
}

/**
 * Возвращает координаты персонажа на двумерном игровом поле.
 * @param board Игровая сетка персонажей
 * @param characterId Идентификатор искомого персонажа
 * @returns Объект координат { r, c } или null, если персонаж не найден
 */
export function getCharacterCoords(
  board: Character[][],
  characterId: string,
): { r: number; c: number } | null {
  for (let r = 0; r < board.length; r++) {
    for (let c = 0; c < board[r].length; c++) {
      if (board[r][c].id === characterId) return { r, c };
    }
  }
  return null;
}

/**
 * Проверяет соседство двух клеток по метрике Чебышёва (dr <= 1 && dc <= 1).
 * Границы поля не замыкаются; персонаж не считается соседом самому себе.
 * @param board Игровая сетка
 * @param id1 ID первого персонажа
 * @param id2 ID второго персонажа
 * @returns true, если персонажи находятся в радиусе соседства 3x3
 */
export function areAdjacent(
  board: Character[][],
  id1: string,
  id2: string,
): boolean {
  const p1 = getCharacterCoords(board, id1);
  const p2 = getCharacterCoords(board, id2);
  if (!p1 || !p2) return false;
  const dr = Math.abs(p1.r - p2.r);
  const dc = Math.abs(p1.c - p2.c);
  return dr <= 1 && dc <= 1 && !(dr === 0 && dc === 0);
}

export function getAdjacentCharacters(
  board: Character[][],
  characterId: string,
): Character[] {
  const pos = getCharacterCoords(board, characterId);
  if (!pos) return [];
  const { r, c } = pos;
  const adjacent: Character[] = [];
  const numRows = board.length;
  const numCols = board[0].length;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < numRows && nc >= 0 && nc < numCols) {
        adjacent.push(board[nr][nc]);
      }
    }
  }
  return adjacent;
}

/**
 * Возвращает список ID персонажей в зоне досягаемости 3×3 стороны Закона.
 * В режиме «Оцепление» (THIEF_HUNT) объединяет соседей 3×3 тайного шефа
 * и всех открытых патрульных офицеров (исключая самого шефа и самих патрульных).
 */
export function getPoliceReachableNeighborIds(
  board: Character[][],
  mode: GameModeType,
  detectiveSecretId: string,
  uniformedOfficers?: string[],
): string[] {
  const combined = new Set<string>();
  if (detectiveSecretId) {
    for (const c of getAdjacentCharacters(board, detectiveSecretId)) {
      combined.add(c.id);
    }
  }
  if (mode === "THIEF_HUNT" && uniformedOfficers && uniformedOfficers.length > 0) {
    const officerSet = new Set(uniformedOfficers);
    for (const officerId of uniformedOfficers) {
      for (const c of getAdjacentCharacters(board, officerId)) {
        combined.add(c.id);
      }
    }
    combined.delete(detectiveSecretId);
    for (const officerId of officerSet) {
      combined.delete(officerId);
    }
  } else if (detectiveSecretId) {
    combined.delete(detectiveSecretId);
  }
  return Array.from(combined);
}

/**
 * Возвращает secretId активного агента SECRET_SERVICE для проверки радиуса 3×3.
 * Если тайная личность отсутствует на доске или выбыла — берётся первый живой персонаж.
 */
export function resolveSpyActorSecretId(
  state: Pick<GameState, "spies" | "activeSpyIndex" | "board">,
): string {
  const spies = state.spies || [];
  const activeSpyIndex = state.activeSpyIndex ?? 0;
  const activeSpy = spies[activeSpyIndex];
  let secretId: string | undefined = activeSpy?.secretId;
  const isOnBoard = secretId
    ? state.board.flat().some((c) => c.id === secretId && c.isAlive)
    : false;
  if (!isOnBoard) {
    const firstAlive = state.board.flat().find((c) => c.isAlive);
    if (firstAlive) secretId = firstAlive.id;
  }
  return secretId ?? "";
}

/**
 * Проверяет, доступна ли цель targetId для «Задержания» (ACCUSE / ARREST) стороны Закона.
 * Само-арест (targetId === detectiveSecretId) запрещён.
 * В «Оцеплении» допускает клетки в радиусе 3×3 вокруг тайного шефа И вокруг каждого
 * открытого патрульного (кроме самого шефа и патрульных офицеров).
 */
export function isPoliceAccuseTargetInRange(
  board: Character[][],
  mode: GameModeType,
  detectiveSecretId: string,
  uniformedOfficers: string[] | undefined,
  targetId: string,
): boolean {
  if (!targetId || targetId === detectiveSecretId) return false;
  if (mode === "THIEF_HUNT" && uniformedOfficers?.includes(targetId)) {
    return false;
  }
  if (detectiveSecretId && areAdjacent(board, detectiveSecretId, targetId)) {
    return true;
  }
  if (mode === "THIEF_HUNT" && uniformedOfficers && uniformedOfficers.length > 0) {
    return uniformedOfficers.some((offId) =>
      areAdjacent(board, offId, targetId),
    );
  }
  return false;
}

/**
 * Выполняет циклический сдвиг выбранного ряда или колонки игрового поля.
 * Крайний персонаж перемещается на противоположный конец линии.
 * @param board Текущая двумерная сетка персонажей
 * @param type Тип линии ('ROW' или 'COL')
 * @param index Индекс сдвигаемой линии (0-based)
 * @param direction Направление ('FORWARD' — вправо/вниз, 'BACKWARD' — влево/вверх)
 * @returns Новая неизменяемая сетка персонажей Character[][]
 */
export function shiftBoard(
  board: Character[][],
  type: "ROW" | "COL",
  index: number,
  direction: "FORWARD" | "BACKWARD",
): Character[][] {
  if (
    !Array.isArray(board) ||
    board.length === 0 ||
    !Array.isArray(board[0]) ||
    board[0].length === 0
  ) {
    console.warn("[shiftBoard] Некорректная структура игрового поля: ожидается непустой двумерный массив.");
    return board;
  }

  const numRows = board.length;
  const numCols = board[0].length;

  if (board.some((row) => !Array.isArray(row) || row.length !== numCols)) return board;

  if (typeof index !== "number" || !Number.isInteger(index) || Number.isNaN(index)) {
    console.warn(`[shiftBoard] Некорректный индекс "${index}". Индекс обязан быть целым числом.`);
    return board;
  }

  if (type !== "ROW" && type !== "COL") {
    console.warn(`[shiftBoard] Некорректный тип линии "${type}". Допустимы только 'ROW' или 'COL'.`);
    return board;
  }

  if (direction !== "FORWARD" && direction !== "BACKWARD") {
    console.warn(`[shiftBoard] Некорректное направление "${direction}". Допустимы только 'FORWARD' или 'BACKWARD'.`);
    return board;
  }

  if (type === "ROW") {
    if (index < 0 || index >= numRows) {
      console.warn(`[shiftBoard] Выход за границы: индекс строки ${index} вне диапазона [0, ${numRows - 1}].`);
      return board;
    }
  } else {
    if (index < 0 || index >= numCols) {
      console.warn(`[shiftBoard] Выход за границы: индекс колонки ${index} вне диапазона [0, ${numCols - 1}].`);
      return board;
    }
  }

  const newBoard = board.map((row) => [...row]);

  if (type === "ROW") {
    const row = [...newBoard[index]];
    if (direction === "FORWARD") {
      const last = row.pop()!;
      row.unshift(last);
    } else {
      const first = row.shift()!;
      row.push(first);
    }
    newBoard[index] = row;
  } else {
    const col: Character[] = [];
    for (let r = 0; r < numRows; r++) col.push(newBoard[r][index]);
    if (direction === "FORWARD") {
      const last = col.pop()!;
      col.unshift(last);
    } else {
      const first = col.shift()!;
      col.push(first);
    }
    for (let r = 0; r < numRows; r++) newBoard[r][index] = col[r];
  }

  return newBoard;
}

function isEliminated(char: Character): boolean {
  return char.isAlive === false || char.unmaskedSpyIndex !== undefined;
}

export function canCleanupBoard(board: Character[][] | Character[]): boolean {
  if (!board || board.length === 0) return false;

  const flat: Character[] = Array.isArray(board[0])
    ? (board as Character[][]).flat()
    : (board as Character[]);

  let foundDead = false;
  for (const char of flat) {
    if (isEliminated(char)) {
      foundDead = true;
    } else if (foundDead) {
      return true;
    }
  }

  return false;
}

export function canCleanup(state: GameState): boolean {
  return !state.winner &&
    (state.mode === "SECRET_SERVICE" ||
      (state.mode === "MANIAC_VS_OPERATIVE" && state.currentTurn === "KILLER")) &&
    canCleanupBoard(state.board);
}

export function cleanupDeadCharacters(state: GameState): GameState {
  if (!canCleanup(state)) return state;

  const numRows = state.board.length;
  const numCols = state.board[0].length;
  const flatBoard = state.board.flat();

  const living = flatBoard.filter((c) => !isEliminated(c));
  const dead = flatBoard.filter(isEliminated);

  if (dead.length === 0) return state;

  const reordered = [...living, ...dead];

  const updatedBoard: Character[][] = [];
  for (let r = 0; r < numRows; r++) {
    updatedBoard.push(reordered.slice(r * numCols, r * numCols + numCols));
  }

  const nextTurn: Role =
    state.currentTurn === "KILLER" ? "DETECTIVE" : "KILLER";

  let nextSpyIndex = state.activeSpyIndex;
  if (state.mode === "SECRET_SERVICE" && state.spies) {
    nextSpyIndex = nextAgentIndex(state);
  }

  return {
    ...state,
    board: updatedBoard,
    currentTurn: nextTurn,
    activeSpyIndex: nextSpyIndex,
    blockedShift: null,
    lastShift: null,
    ...EMPTY_INTERROGATION,
    log: [
      ...state.log,
      `Зачистка поля: ликвидированные (${dead.length}) перемещены в конец сетки.`,
    ],
  };
}

export function nextAgentIndex(state: GameState): number {
  const count = state.spies?.length ?? 0;
  const current = state.activeSpyIndex ?? 0;
  for (let step = 1; step <= count; step++) {
    const index = (current + step) % count;
    if (!state.spies?.[index].departed) return index;
  }
  return current;
}

export function didAdvanceTurn(previous: GameState, next: GameState): boolean {
  return previous.currentTurn !== next.currentTurn ||
    previous.activeSpyIndex !== next.activeSpyIndex ||
    previous.winner !== next.winner;
}

export function isRoleChangeTrigger(
  prev: GameState,
  next: GameState,
  action: { type: string; payload?: unknown },
): boolean {
  if (next.opponent !== "PVP" || next.winner) return false;

  if (next.mode === "LINE_UP" && prev.currentTurn !== next.currentTurn) return true;

  // При новой раздаче та же карта может выпасть повторно.
  const deal = action.type === "START_GAME" ||
    (action.type === "RESTART_DUEL" && next.mode === "LINE_UP") ||
    ((action.type === "MATCH_STARTED" || action.type === "RESTART_GAME") && next !== prev);

  if (next.mode === "SECRET_SERVICE") {
    // detectiveSecretId здесь отражает активного агента и меняется даже при пропуске.
    return next.spies?.some((spy) => spy.secretId &&
      (deal || prev.spies?.find((player) => player.id === spy.id)?.secretId !== spy.secretId)
    ) ?? false;
  }
  return Boolean(
    (next.killerSecretId && (deal || next.killerSecretId !== prev.killerSecretId)) ||
    (next.detectiveSecretId && (deal || next.detectiveSecretId !== prev.detectiveSecretId))
  );
}

export interface NextPlayerInfo {
  nextRole: Role;
  nextPlayerName: string;
  nextPlayerColor: string;
}

export function resolveNextPlayerInfo(
  state: GameState,
  targetTurn?: Role,
  targetSpyIndex?: number
): NextPlayerInfo {
  const currentRole = targetTurn ?? state.currentTurn;

  if (state.mode === "SECRET_SERVICE" && state.spies && state.spies.length > 0) {
    const spyIdx = targetSpyIndex ?? state.activeSpyIndex ?? 0;
    const safeIdx = ((spyIdx % state.spies.length) + state.spies.length) % state.spies.length;
    const spy = state.spies[safeIdx];
    const color = SPY_COLORS[safeIdx % SPY_COLORS.length]?.text || "text-blue-400";

    return {
      nextRole: safeIdx === 0 ? "KILLER" : "DETECTIVE",
      nextPlayerName: spy?.name || `Агент ${safeIdx + 1}`,
      nextPlayerColor: color,
    };
  }

  if (state.mode === "MANIAC_VS_OPERATIVE") {
    return {
      nextRole: currentRole,
      nextPlayerName: currentRole === "KILLER" ? "Маньяк" : "Оперативник",
      nextPlayerColor: currentRole === "KILLER" ? "text-red-400" : "text-blue-400",
    };
  }

  if (state.mode === "THIEF_HUNT") {
    return {
      nextRole: currentRole,
      nextPlayerName: currentRole === "KILLER" ? "Грабитель" : "Полиция",
      nextPlayerColor: currentRole === "KILLER" ? "text-red-400" : "text-blue-400",
    };
  }

  if (state.mode === "LINE_UP") {
    return {
      nextRole: currentRole,
      nextPlayerName: currentRole === "KILLER" ? "Подозреваемый" : "Следователь",
      nextPlayerColor: currentRole === "KILLER" ? "text-red-400" : "text-blue-400",
    };
  }

  return {
    nextRole: currentRole,
    nextPlayerName: currentRole === "KILLER" ? "Маньяк" : "Оперативник",
    nextPlayerColor: currentRole === "KILLER" ? "text-red-400" : "text-blue-400",
  };
}
