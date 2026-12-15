import type {
  Character,
  GameModeType,
  GameState,
  OpponentType,
  Role,
  LastShift,
  SpyPlayer,
} from "../types/game";
import { SPY_COLORS } from "../types/game";
import { ALL_CHARACTERS } from "../constants/characters";
import { DUEL_CHARACTERS } from "../constants/duelCharacters";
import { getCanonicalGameModeName } from "../constants/gameMeta";

export const CHARACTERS_DATA = ALL_CHARACTERS;

/** Две сетевые роли не определяют победителя матча на три или четыре места. */
export function getWinningSpy(state: GameState): SpyPlayer | undefined {
  if (state.mode !== "SECRET_SERVICE" || !state.winner || state.winner === "DRAW") return;
  return state.spies?.find(spy => spy.trophies >= (state.spyTargetTrophies ?? 3))
    ?? state.spies?.find(spy => spy.id === state.winner)
    ?? state.spies?.[state.winner === "KILLER" ? 0 : 1];
}

export function getSpyFinalists(state: GameState) {
  const winningSpy = getWinningSpy(state);
  const opponentSpy = winningSpy && (
    state.spies?.find(spy => spy.id === state.justCaughtSpyId && spy !== winningSpy)
    ?? state.spies?.find(spy => spy !== winningSpy)
  );
  return { winningSpy, opponentSpy };
}

function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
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
 * Проверяет, доступна ли цель targetId для «Задержания» (ACCUSE / ARREST) стороны Закона.
 * В «Оцеплении» допускает клетки в радиусе 3×3 вокруг тайного шефа И вокруг каждого
 * открытого патрульного (кроме самих патрульных офицеров).
 */
export function isPoliceAccuseTargetInRange(
  board: Character[][],
  mode: GameModeType,
  detectiveSecretId: string,
  uniformedOfficers: string[] | undefined,
  targetId: string,
): boolean {
  if (!targetId) return false;
  if (mode === "THIEF_HUNT" && uniformedOfficers?.includes(targetId)) {
    return false;
  }
  if (
    detectiveSecretId &&
    (targetId === detectiveSecretId ||
      areAdjacent(board, detectiveSecretId, targetId))
  ) {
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
 * Генерация классической открытой сетки игрового поля.
 * Создает матрицу size x size с открытыми подозреваемыми.
 */
export function createGameBoard(size: number = 5, mode?: GameModeType): Character[][] {
  const sourcePool = mode === "LINE_UP" ? DUEL_CHARACTERS : ALL_CHARACTERS;
  const shuffledCharacters = shuffle(sourcePool);
  const totalCells = size * size;
  const boardCells: Character[] = [];

  for (let i = 0; i < totalCells; i++) {
    const char = shuffledCharacters[i % shuffledCharacters.length];
    boardCells.push({
      ...char,
      isAlive: true,
      isExonerated: false,
      isRobbed: false,
    });
  }

  const board: Character[][] = [];
  for (let r = 0; r < size; r++) {
    board.push(boardCells.slice(r * size, r * size + size));
  }
  return board;
}

/**
 * Инициализирует первичное состояние матча согласно регламенту выбранного режима.
 * Гарантирует инвариант колоды: все карты колоды присутствуют на сгенерированном поле.
 * @param mode Режим игры
 * @param opponent Тип оппонента (AI или локальный игрок)
 * @param playerRole Начальная роль активного игрока
 * @param playerCount Количество участников (для Секретной службы)
 * @param targetTrophies Целевое количество трофеев для победы
 * @param maxTurns Лимит ходов
 * @param playerName Имя локального игрока
 * @returns Полное начальное состояние GameState
 */
export function createInitialState(
  mode: GameModeType,
  opponent: OpponentType,
  playerRole: Role = "DETECTIVE",
  playerCount: number = 3,
  targetTrophies: number = 3,
  maxTurns: number = 16,
  playerName?: string,
): GameState {
  let boardSize = 5;
  if (mode === "SECRET_SERVICE") {
    const count = playerCount || 2;
    if (count >= 8) {
      boardSize = 7;
    } else if (count >= 5) {
      boardSize = 6;
    } else {
      boardSize = 5;
    }
  }

  const board = createGameBoard(boardSize, mode);
  const boardCharacters = board.flat();

  let deck = shuffle(boardCharacters.map((c) => c.id));

  const candidatePool = boardCharacters;
  const killerIndex = Math.floor(Math.random() * candidatePool.length);
  const chosenKiller = candidatePool[killerIndex];
  let killerSecretId = chosenKiller.id;
  const killerNeighbors = getAdjacentCharacters(board, killerSecretId).map(
    (c) => c.id,
  );
  const rawDet = candidatePool.filter(
    (c) => c.id !== killerSecretId && !killerNeighbors.includes(c.id),
  );
  const validDetectiveCandidates = rawDet.length >= 4
    ? rawDet
    : [...rawDet, ...candidatePool.filter((c) => c.id !== killerSecretId && killerNeighbors.includes(c.id))];

  let detectiveSecretId: string = "";
  let detectiveHand: string[] = [];
  let inspectorChoices: string[] = [];
  let victimList: string[] = [];
  let killerHand: string[] = [];
  let uniformedOfficers: string[] = [];

  let spies: SpyPlayer[] | undefined = undefined;
  let activeSpyIndex: number | undefined = undefined;
  let spyTargetTrophies: number | undefined = undefined;

  if (mode === "MANIAC_VS_OPERATIVE") {
    const safeCandidates = shuffle(validDetectiveCandidates);
    detectiveSecretId = safeCandidates[0].id;
    detectiveHand = [
      safeCandidates[1].id,
      safeCandidates[2].id,
      safeCandidates[3].id,
    ];
    inspectorChoices = [];
    const excludedVictims = new Set([killerSecretId, detectiveSecretId, ...detectiveHand]);
    const potentialVictims = boardCharacters
      .filter((c) => !excludedVictims.has(c.id))
      .map((c) => c.id);
    victimList = shuffle(potentialVictims).slice(0, 4);
  } else if (mode === "THIEF_HUNT") {
    const thiefCandidate =
      candidatePool[Math.floor(Math.random() * candidatePool.length)];
    killerSecretId = thiefCandidate.id;

    const thiefNeighbors = getAdjacentCharacters(board, killerSecretId).map(
      (c) => c.id,
    );
    const validCopCandidates = candidatePool.filter(
      (c) => c.id !== killerSecretId && !thiefNeighbors.includes(c.id),
    );
    const copCandidate =
      validCopCandidates.length > 0
        ? validCopCandidates[
            Math.floor(Math.random() * validCopCandidates.length)
          ]
        : candidatePool.find((c) => c.id !== killerSecretId)!;

    detectiveSecretId = copCandidate.id;

    const excluded = new Set([killerSecretId, detectiveSecretId]);
    deck = shuffle(boardCharacters.map(c => c.id).filter(id => !excluded.has(id)));

    killerHand = deck.splice(0, 3);
    uniformedOfficers = deck.splice(0, 2);
  } else if (mode === "SECRET_SERVICE") {
    deck = shuffle(boardCharacters.map((c) => c.id));
    const DEFAULT_SPY_CALLSIGNS = ["Зенит", "Дамаск", "Филин", "Вектор", "Агат", "Норд"];
    const count = Math.min(Math.max(playerCount || 2, 2), 6);
    const cleanPlayerName = typeof playerName === "string" ? playerName.trim() : "";
    const hostName = cleanPlayerName && cleanPlayerName !== "Агент" ? cleanPlayerName : DEFAULT_SPY_CALLSIGNS[0];

    spies = Array.from({ length: count }, (_, i) => {
      const name = i === 0 ? hostName : (DEFAULT_SPY_CALLSIGNS[i] || "Агент " + (i + 1));
      const isAI = opponent === "PVP" ? false : (opponent === "ONLINE" ? false : i > 0);
      const fallbackId = boardCharacters[i % boardCharacters.length].id;
      return {
        id: "p" + (i + 1),
        name,
        secretId: deck.shift() || fallbackId,
        trophies: 0,
        isAI,
      };
    });

    const defaultTrophies = count === 3 || count === 9 ? 4 : 3;
    spyTargetTrophies = (targetTrophies && targetTrophies !== 3) ? targetTrophies : defaultTrophies;
    activeSpyIndex = 0;
    detectiveSecretId = spies[0].secretId;
    killerSecretId = spies[1].secretId;
  } else if (mode === "LINE_UP") {
    killerSecretId = boardCharacters[0].id;
    detectiveSecretId = boardCharacters[1].id;
  } else {
    const chosenDet =
      validDetectiveCandidates[
        Math.floor(Math.random() * validDetectiveCandidates.length)
      ];
    detectiveSecretId = chosenDet.id;
  }

  const finalExcluded = new Set([
    killerSecretId,
    detectiveSecretId,
    ...detectiveHand,
    ...inspectorChoices,
    ...victimList,
    ...killerHand,
    ...uniformedOfficers,
    ...(spies?.map(s => s.secretId) || [])
  ]);
  deck = deck.filter(id => !finalExcluded.has(id));

  const modeTitle = getCanonicalGameModeName(mode);

  let formatDesc = "";
  if (mode === "SECRET_SERVICE") {
    if (opponent === "PVP") formatDesc = "Дуэль разведок (Локально: Фантом против Призрака, поле 5x5)";
    else if (opponent === "ONLINE") formatDesc = `Сетевая игра (${spies?.length ?? 2} игрока, поле ${boardSize}×${boardSize})`;
    else formatDesc = "Дуэльное шпионское противостояние (2 игрока, поле 5x5)";
  } else {
    formatDesc = opponent === "AI" ? "Против бота" : opponent === "ONLINE" ? "Сетевая игра" : "Вдвоем";
  }

  return {
    board,
    boardSize,
    evidenceDeck: deck,
    killerSecretId,
    detectiveSecretId,
    detectiveHand,
    inspectorChoices,
    victimList,
    killerHand,
    uniformedOfficers,
    currentTurn: mode === "LINE_UP" ? "DETECTIVE" : "KILLER",
    killCount: 0,
    trophiesKiller: 0,
    trophiesDetective: 0,
    blockedShift: null,
    lastShift: null,
    lastRobbedId: null,
    winner: null,
    mode,
    opponent,
    playerRole,
    spies,
    activeSpyIndex,
    spyTargetTrophies,
    maxTurns,
    lastInterrogation: null,
    lastSpyInterrogation: null,
    duelHistory: mode === "LINE_UP" ? [] : undefined,
    duelPenalties: mode === "LINE_UP" ? { DETECTIVE: 0, KILLER: 0 } : undefined,
    accusedTargets: mode === "LINE_UP" ? { DETECTIVE: [], KILLER: [] } : undefined,
    duelAccusations: mode === "LINE_UP" ? [] : undefined,
    maxAccusations: mode === "LINE_UP" ? 3 : undefined,
    isHotseatCoverOpen: false,
    isPrivacyScreenActive: false,
    log: mode === "LINE_UP"
      ? [`Операция началась: ${modeTitle}. Сформировано досье подозреваемых.`]
      : [
          `Операция началась: ${modeTitle}. Режим: ${formatDesc}.`,
          "Раунд 1: Первый ход.",
        ],
  };
}

export function setInspectorRole(
  state: GameState,
  chosenId: string,
): GameState {
  if (!state.inspectorChoices?.includes(chosenId)) return state;
  const remainingHand = state.inspectorChoices.filter((id) => id !== chosenId);
  return {
    ...state,
    detectiveSecretId: chosenId,
    detectiveHand: remainingHand,
    inspectorChoices: [],
    log: [...state.log, "Оперативник выбрал тайную личность. Карты сформировали досье алиби."],
  };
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

/**
 * Обрабатывает выстрел или ликвидацию цели преступником/маньяком.
 * Управляет проверкой попадания в инспектора, набором 4 карт прикрытия,
 * списком жертв и условиями досрочной победы сторон.
 * @param state Текущее состояние матча
 * @param targetId Идентификатор устраняемого персонажа
 * @returns Обновленное состояние GameState с учетом потерь и проверки финала
 */
/** Карта пригодна как личность Оперативника: жива и без алиби. */
function isValidIdentityCard(board: Character[][], id: string): boolean {
  const ch = board.flat().find((c) => c.id === id);
  return Boolean(ch && ch.isAlive && !ch.isExonerated);
}

export function killCharacter(state: GameState, targetId: string): GameState {
  if (state.winner) return state;

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || !targetChar.isAlive) return state;

  let currentVictimList = state.victimList;
  if (state.mode === "MANIAC_VS_OPERATIVE") {
    const cleaned = [...state.victimList];
    while (cleaned.length > 0) {
      const firstVictimChar = state.board.flat().find((c) => c.id === cleaned[0]);
      if (firstVictimChar && !firstVictimChar.isAlive) {
        cleaned.shift();
      } else {
        break;
      }
    }
    currentVictimList = cleaned;

  }

  const isAdjacent = areAdjacent(state.board, state.killerSecretId, targetId);
  if (!isAdjacent) return state;

  let killedName = "";
  const newBoard = state.board.map((row) =>
    row.map((c) => {
      if (c.id === targetId) {
        killedName = c.name;
        return { ...c, isAlive: false };
      }
      return c;
    }),
  );

  let newVictimList = [...currentVictimList];
  let newEvidenceDeck = state.evidenceDeck.filter((id) => id !== targetId);
  let newInspectorChoices = state.inspectorChoices ? [...state.inspectorChoices] : [];
  const isTargetVictim = state.mode === "MANIAC_VS_OPERATIVE" && currentVictimList.length > 0 && targetId === currentVictimList[0];
  const newKillCount = state.mode === "MANIAC_VS_OPERATIVE" ? (isTargetVictim ? state.killCount + 1 : state.killCount) : state.killCount + 1;

  if (newInspectorChoices.includes(targetId)) {
    newInspectorChoices = newInspectorChoices.filter((id) => id !== targetId);
    while (newInspectorChoices.length < 4 && newEvidenceDeck.length > 0) {
      const drawnId = newEvidenceDeck.shift()!;
      const drawnChar = newBoard.flat().find((c) => c.id === drawnId);
      if (
        drawnChar &&
        drawnChar.isAlive &&
        drawnId !== state.killerSecretId &&
        !newInspectorChoices.includes(drawnId)
      ) {
        newInspectorChoices.push(drawnId);
      }
    }
  }

  if (state.mode === "MANIAC_VS_OPERATIVE" && targetId === newVictimList[0]) {
    newVictimList.shift();

    while (newVictimList.length > 0) {
      const nextId = newVictimList[0];
      const nextChar = newBoard.flat().find((c) => c.id === nextId);
      if (nextChar && !nextChar.isAlive) {
        newVictimList.shift();
      } else {
        break;
      }
    }
  }

  let newDetectiveHand = [...state.detectiveHand];
  let newDetectiveSecretId = state.detectiveSecretId;
  let winner: Role | null = null;

  if (state.mode === "MANIAC_VS_OPERATIVE") {
    if (newDetectiveHand.includes(targetId)) {
      newDetectiveHand = newDetectiveHand.filter((id) => id !== targetId);
    }
    if (targetId === state.detectiveSecretId) {
      const validIndex = newDetectiveHand.findIndex((id) => isValidIdentityCard(newBoard, id));
      if (validIndex !== -1) {
        newDetectiveSecretId = newDetectiveHand.splice(validIndex, 1)[0];
      } else {
        winner = "KILLER";

      }
    }
  } else {
    if (targetId === state.detectiveSecretId) {
      winner = "KILLER";
    }
  }

  if (!winner) {
    if (state.mode === "MANIAC_VS_OPERATIVE") {
      if (newKillCount >= 4) {
        winner = "KILLER";
      }
    }
  }

  let lastInterrogation = null;
  let interrogationLog = "";

  if (state.mode === "MANIAC_VS_OPERATIVE" && !winner) {
    const isNear = areAdjacent(state.board, newDetectiveSecretId, targetId);
    lastInterrogation = {
      interrogator: "KILLER" as Role,
      targetName: killedName,
      isNear,
    };
    interrogationLog = ` Опрос свидетелей: Оперативник ${isNear ? "находился" : "НЕ находился"} рядом с убитым.`;
  }

  const interrogationRadar = (state.mode === "MANIAC_VS_OPERATIVE" && !winner) 
    ? { targetId, interrogatorIndex: 0 }
    : null;

  return {
    ...state,
    board: newBoard,
    victimList: newVictimList,
    evidenceDeck: newEvidenceDeck,
    detectiveHand: newDetectiveHand,
    inspectorChoices: newInspectorChoices,
    detectiveSecretId: newDetectiveSecretId,
    killCount: newKillCount,
    winner,
    currentTurn: "DETECTIVE",
    blockedShift: null,
    lastInterrogation,
    interrogationRadar,
    disguisedNotification: null,
    log: [
      ...state.log,
      `Ликвидация: персонаж ${killedName} устранен.${
        newDetectiveHand.length < state.detectiveHand.length
          ? " Улика уничтожена!"
          : ""
      }${winner ? " Победа преступного мира!" : ""}${interrogationLog}`,
    ],
  };
}

export function robNeighbor(state: GameState, targetId: string): GameState {
  if (state.winner || state.mode !== "THIEF_HUNT") return state;

  const isSelf = targetId === state.killerSecretId;
  const isAdjacent = areAdjacent(state.board, state.killerSecretId, targetId);
  if (!isSelf && !isAdjacent) return state;

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || targetChar.isRobbed) return state;

  const newTrophies = (state.trophiesKiller ?? 0) + 1;
  const isWin = newTrophies >= 8;

  const newBoard = state.board.map((row) =>
    row.map((c) => (c.id === targetId ? { ...c, isRobbed: true } : c)),
  );

  return {
    ...state,
    board: newBoard,
    trophiesKiller: newTrophies,
    lastRobbedId: targetId,
    winner: isWin ? "KILLER" : null,
    currentTurn: "DETECTIVE",
    blockedShift: null,
    interrogationRadar: null,
    disguisedNotification: null,
    log: [
      ...state.log,
      `Грабитель похитил сокровище у ${targetChar.name}! Добыча: ${newTrophies}/8.${
        isWin ? " Грабитель украл всё и победил!" : ""
      }`,
    ],
  };
}

/**
 * Выполняет обвинение/арест подозреваемого инспектором или оперативником.
 * Требует соседства 3x3. При успехе присуждает победу детективу;
 * при ошибке раскрывает позицию инспектора без выдачи статуса алиби.
 * @param state Текущее состояние матча
 * @param targetId Идентификатор обвиняемого персонажа
 * @returns Обновленное состояние GameState с результатом проверки алиби/победы
 */
export function accuseCharacter(state: GameState, targetId: string): GameState {
  if (state.winner) return state;
  if (targetId === state.detectiveSecretId) return state;
  if (
    !isPoliceAccuseTargetInRange(
      state.board,
      state.mode,
      state.detectiveSecretId,
      state.uniformedOfficers,
      targetId,
    )
  ) {
    return state;
  }

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || !targetChar.isAlive || targetChar.isExonerated) return state;

  const targetName = targetChar.name;

  if (targetId === state.killerSecretId) {
    const arrestBoard = state.board.map((row) =>
      row.map((c) => (c.id === targetId ? { ...c, isArrested: true } : c))
    );
    return {
      ...state,
      board: arrestBoard,
      winner: "DETECTIVE",
      blockedShift: null,
      lastInterrogation: null,
      disguisedNotification: null,
      log: [
        ...state.log,
        `Точное задержание! ${targetName} оказался преступником. Победа Закона!`,
      ],
    };
  }

  let newBoard = state.board;
  let nextVictims = [...state.victimList];
  let nextDeck = state.evidenceDeck.filter((id) => id !== targetId);
  let logMsg = `Ложная проверка: ${targetName} не преступник, подозрения сняты.`;
  let nextWinner: Role | null = null;

  if (state.mode === "THIEF_HUNT") {
    logMsg = `Ложная проверка: ${targetName} не грабитель.`;
  } else if (state.mode === "MANIAC_VS_OPERATIVE") {
    newBoard = state.board.map((row) =>
      row.map((c) => (c.id === targetId ? { ...c, isExonerated: true } : c)),
    );
    logMsg = `Ошибка следствия: ${targetName} не маньяк. Оперативник потратил ход впустую.`;
  } else {
    newBoard = state.board.map((row) =>
      row.map((c) => (c.id === targetId ? { ...c, isExonerated: true } : c)),
    );
  }

  return {
    ...state,
    board: newBoard,
    victimList: nextVictims,
    evidenceDeck: nextDeck,
    winner: nextWinner,
    currentTurn: "KILLER",
    blockedShift: null,
    lastShift: null,
    lastInterrogation: null,
    interrogationRadar: null,
    disguisedNotification: null,
    log: [...state.log, logMsg],
  };
}

export function exonerateFromHand(state: GameState, id: string): GameState {
  if (!state.detectiveHand.includes(id)) return state;
  const exTarget = state.board.flat().find((c) => c.id === id);
  if (!exTarget || !exTarget.isAlive || exTarget.isExonerated) return state;

  let name = "";
  const newBoard = state.board.map((row) =>
    row.map((c) => {
      if (c.id === id) {
        name = c.name;
        return { ...c, isExonerated: true };
      }
      return c;
    }),
  );

  const nextHand = state.detectiveHand.filter(
    (cardId) => cardId !== id && isValidIdentityCard(newBoard, cardId),
  );
  const nextDeck = state.evidenceDeck.filter((cardId) => cardId !== id);
  const drawIndex = nextDeck.findIndex(
    (cardId) => cardId !== state.killerSecretId && isValidIdentityCard(newBoard, cardId),
  );
  if (drawIndex !== -1) nextHand.push(nextDeck.splice(drawIndex, 1)[0]);
  const noCardsLeft =
    state.mode === "MANIAC_VS_OPERATIVE" &&
    nextHand.length === 0 &&
    !isValidIdentityCard(newBoard, state.detectiveSecretId);

  const isNear = areAdjacent(state.board, state.killerSecretId, id);

  return {
    ...state,
    board: newBoard,
    detectiveHand: nextHand,
    evidenceDeck: nextDeck,
    winner: noCardsLeft ? "KILLER" : state.winner,
    currentTurn: "KILLER",
    blockedShift: null,
    lastShift: null,
    interrogationRadar: {
      targetId: id,
      interrogatorIndex: 0,
    },
    lastInterrogation: {
      interrogator: "DETECTIVE",
      targetName: name,
      isNear,
    },
    log: [
      ...state.log,
      `Проверка алиби: с подозреваемого ${name} сняты обвинения.`,
      `Опрос свидетелей: Маньяк ${isNear ? "находится" : "НЕ находится"} рядом.`,
    ],
  };
}

/**
 * Выполняет смену тайной личности преступника (конспирацию).
 * Извлекает верхнюю карту из колоды улик в качестве новой маскировки;
 * при пустой колоде или в режиме маньяка действие блокируется.
 * @param state Текущее состояние матча
 * @returns Обновленное состояние GameState с новой личностью и пересчитанной колодой
 */
export function disguiseKiller(state: GameState): GameState {
  if (
    state.winner ||
    state.mode === "MANIAC_VS_OPERATIVE" ||
    state.evidenceDeck.length === 0
  ) {
    return state;
  }

  const nextDeck = [...state.evidenceDeck];
  const drawnId = nextDeck.shift();

  if (!drawnId) return state;

  const drawnChar = state.board.flat().find((c) => c.id === drawnId);
  const isAvailable =
    Boolean(drawnChar && drawnChar.isAlive && !drawnChar.isExonerated && drawnId !== state.detectiveSecretId);

  if (isAvailable) {
    nextDeck.push(state.killerSecretId);
    return {
      ...state,
      killerSecretId: drawnId,
      evidenceDeck: nextDeck,
      currentTurn: "DETECTIVE",
      blockedShift: null,
      lastInterrogation: null,
      interrogationRadar: null,
      disguisedNotification: { roleName: "Маньяк", newSecretId: drawnId },
      log: [...state.log, "Преступник успешно сменил облик и ушел в тень."],
    };
  }

  nextDeck.push(drawnId);
  return {
    ...state,
    evidenceDeck: nextDeck,
    currentTurn: "DETECTIVE",
    blockedShift: null,
    lastInterrogation: null,
    log: [
      ...state.log,
      "Провал конспирации: персонаж выбыл или недоступен для маскировки.",
    ],
  };
}

export function canCleanupBoard(board: Character[][] | Character[]): boolean {
  if (!board || board.length === 0) return false;

  const flat: Character[] = Array.isArray(board[0])
    ? (board as Character[][]).flat()
    : (board as Character[]);

  // Действие «Зачистить» доступно ТОЛЬКО если на поле есть минимум один выбывший персонаж
  const hasDead = flat.some((char) => !char.isAlive);
  if (!hasDead) return false;

  let foundDead = false;
  for (const char of flat) {
    if (!char.isAlive) {
      foundDead = true;
    } else if (foundDead) {
      return true;
    }
  }

  return false;
}

export function cleanupDeadCharacters(state: GameState): GameState {
  if (state.winner || !canCleanupBoard(state.board)) return state;

  const numRows = state.board.length;
  const numCols = state.board[0].length;
  const flatBoard = state.board.flat();

  const living = flatBoard.filter((c) => c.isAlive);
  const dead = flatBoard.filter((c) => !c.isAlive);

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
    nextSpyIndex = (state.activeSpyIndex! + 1) % state.spies.length;
  }

  return {
    ...state,
    board: updatedBoard,
    currentTurn: nextTurn,
    activeSpyIndex: nextSpyIndex,
    blockedShift: null,
    lastShift: null,
    lastInterrogation: null,
    lastSpyInterrogation: null,
    interrogationRadar: null,
    log: [
      ...state.log,
      `Зачистка поля: ликвидированные (${dead.length}) перемещены в конец сетки.`,
    ],
  };
}

export function spyCatch(state: GameState, targetId: string): GameState {
  if (
    state.winner ||
    state.mode !== "SECRET_SERVICE" ||
    !state.spies ||
    state.activeSpyIndex === undefined
  ) {
    return state;
  }

  const activeSpy = state.spies[state.activeSpyIndex];
  let secretId = activeSpy.secretId;
  const isOnBoard = state.board.flat().some((c) => c.id === secretId && c.isAlive);
  if (!isOnBoard) {
    const firstAlive = state.board.flat().find((c) => c.isAlive);
    if (firstAlive) secretId = firstAlive.id;
  }

  const isAdjacent = areAdjacent(state.board, secretId, targetId);
  const isSelf = secretId === targetId;
  const nextIndex = (state.activeSpyIndex + 1) % state.spies.length;

  if (!isAdjacent && !isSelf) {
    return state;
  }

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  const targetName = targetChar?.name ?? targetId;

  const caughtSpyIndex = state.spies.findIndex(
    (s) => s.id !== activeSpy.id && s.secretId === targetId,
  );

  let newBoard = state.board;
  let newSpies = [...state.spies];
  let newDeck = [...state.evidenceDeck];
  let logMsg = "";
  let winner: Role | null = null;
  let justCaughtSpyId: string | undefined = undefined;

  if (caughtSpyIndex !== -1) {
    const caughtSpy = newSpies[caughtSpyIndex];

    newBoard = state.board.map((row) =>
      row.map((c) =>
        c.id === targetId
          ? { ...c, isAlive: false, unmaskedSpyIndex: caughtSpyIndex }
          : c,
      ),
    );

    const targetTrophies = state.spyTargetTrophies ?? 4;
    const newTrophies = Math.min(targetTrophies, activeSpy.trophies + 1);

    newSpies[state.activeSpyIndex] = {
      ...activeSpy,
      trophies: newTrophies,
    };

    const otherSpiesSecretIds = newSpies
      .filter((_, idx) => idx !== caughtSpyIndex)
      .map((s) => s.secretId);

    const availableLivingIds = newBoard
      .flat()
      .filter(
        (c) =>
          c.isAlive &&
          c.unmaskedSpyIndex === undefined &&
          c.id !== targetId &&
          c.id !== caughtSpy.secretId &&
          !otherSpiesSecretIds.includes(c.id),
      )
      .map((c) => c.id);

    newDeck = newDeck.filter((id) => availableLivingIds.includes(id));
    if (newDeck.length === 0 && availableLivingIds.length > 0) {
      newDeck = shuffle([...availableLivingIds]);
    }

          const fallbackId = availableLivingIds.length > 0 ? availableLivingIds[0] : (newBoard.flat().find((c) => c.isAlive && !otherSpiesSecretIds.includes(c.id))?.id ?? caughtSpy.secretId);
      const nextSecretId = newDeck.shift() ?? fallbackId;
      newSpies[caughtSpyIndex] = { ...caughtSpy, secretId: nextSecretId };
    justCaughtSpyId = caughtSpy.id;

    logMsg = `🎯 Разоблачение! ${activeSpy.name} разоблачил резидента соперника (${targetName})! Трофей получен (${newTrophies}/${targetTrophies}).`;

    if (newTrophies >= targetTrophies) {
      winner = state.activeSpyIndex === 0 ? "KILLER" : "DETECTIVE";
      logMsg += ` 🏆 ${activeSpy.name} собрал все трофеи и победил!`;
    } else {
      justCaughtSpyId = caughtSpy.id;
      logMsg += ` Разоблаченный агент принял новую тайную личность из резерва.`;
    }
  } else {
    logMsg = `🔍 Промах: ${activeSpy.name} объявил подозрение на ${targetName}. Никто из агентов не признал эту личность.`;
  }

  return {
    ...state,
    board: newBoard,
    spies: newSpies,
    evidenceDeck: newDeck,
    winner,
    activeSpyIndex: nextIndex,
    detectiveSecretId: newSpies[nextIndex].secretId,
    blockedShift: null,
    lastSpyInterrogation: null,
    interrogationRadar: null,
    justCaughtSpyId,
    log: [...state.log, logMsg],
  };
}

export function spyInterrogate(state: GameState, targetId: string): GameState {
  if (
    state.winner ||
    state.mode !== "SECRET_SERVICE" ||
    !state.spies ||
    state.activeSpyIndex === undefined
  ) {
    return state;
  }

  const activeSpy = state.spies[state.activeSpyIndex];
  let secretId = activeSpy.secretId;
  const isOnBoard = state.board.flat().some((c) => c.id === secretId && c.isAlive);
  if (!isOnBoard) {
    const firstAlive = state.board.flat().find((c) => c.isAlive);
    if (firstAlive) secretId = firstAlive.id;
  }

  const isAdjacent = areAdjacent(state.board, secretId, targetId);
  const isSelf = secretId === targetId;
  const nextIndex = (state.activeSpyIndex + 1) % state.spies.length;

  if (!isAdjacent && !isSelf) {
    return state;
  }

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  const targetName = targetChar?.name ?? targetId;

  const raisedHands: string[] = [];
  for (const spy of state.spies) {
    const isNear = areAdjacent(state.board, spy.secretId, targetId);
    const isTarget = spy.secretId === targetId;
    if (isNear || isTarget) {
      raisedHands.push(spy.name);
    }
  }

  const logDetail =
    raisedHands.length > 0
      ? `Контакт подтвердили: ${raisedHands.join(", ")}.`
      : "Ни один агент не находится рядом.";

  return {
    ...state,
    activeSpyIndex: nextIndex,
    blockedShift: null,
    lastShift: null,
    interrogationRadar: {
      targetId,
      interrogatorIndex: state.activeSpyIndex,
    },
    lastSpyInterrogation: {
      interrogatorName: activeSpy.name,
      targetName,
      raisedHandsPlayerNames: raisedHands,
    },
    log: [
      ...state.log,
      `📡 Опрос свидетелей: ${activeSpy.name} опросил окружение ${targetName}. ${logDetail}`,
    ],
  };
}

export function escapeManiac(state: GameState): GameState {
  if (
    state.winner ||
    state.mode !== "MANIAC_VS_OPERATIVE" ||
    state.evidenceDeck.length < 2
  ) {
    return state;
  }

  const nextDeck = [...state.evidenceDeck];
  const validIndex = nextDeck.findIndex((id) => {
    const ch = state.board.flat().find((c) => c.id === id);
    return Boolean(
      ch &&
        ch.isAlive &&
        !ch.isExonerated &&
        id !== state.killerSecretId &&
        id !== state.detectiveSecretId,
    );
  });

  const drawnCandidateId = validIndex !== -1 ? nextDeck[validIndex] : null;
  const victimCandidateId =
    drawnCandidateId === null
      ? undefined
      : nextDeck.find((id) => {
          const ch = state.board.flat().find((c) => c.id === id);
          return Boolean(
            ch &&
              ch.isAlive &&
              !ch.isExonerated &&
              id !== drawnCandidateId &&
              id !== state.killerSecretId &&
              id !== state.detectiveSecretId &&
              !state.victimList.includes(id),
          );
        });

  if (drawnCandidateId !== null && victimCandidateId !== undefined) {
    const drawnId = drawnCandidateId;
    const newVictimId = victimCandidateId;
    nextDeck.splice(nextDeck.indexOf(drawnId), 1);
    nextDeck.splice(nextDeck.indexOf(newVictimId), 1);
    nextDeck.push(state.killerSecretId);

    return {
      ...state,
      killerSecretId: drawnId,
      evidenceDeck: nextDeck,
      victimList: [...state.victimList, newVictimId],
      currentTurn: "DETECTIVE",
      blockedShift: null,
      lastInterrogation: null,
      interrogationRadar: null,
      disguisedNotification: { roleName: "Маньяк", newSecretId: drawnId },
      log: [
        ...state.log,
        "Маньяк успешно сбежал, сменил личность и добавил новую цель в список смертников!",
      ],
    };
  } else {
    return {
      ...state,
      evidenceDeck: nextDeck,
      currentTurn: "DETECTIVE",
      blockedShift: null,
      lastInterrogation: null,
      interrogationRadar: null,
      log: [
        ...state.log,
        "Провал побега: в резерве колоды не найдено доступных живых прикрытий.",
      ],
    };
  }
}

export function fastDisguise(state: GameState, handCardId: string): GameState {
  if (state.winner || state.mode !== "THIEF_HUNT") return state;
  if (!state.killerHand?.includes(handCardId)) return state;

  const targetChar = state.board.flat().find((c) => c.id === handCardId);
  if (!targetChar || !targetChar.isAlive || handCardId === state.detectiveSecretId) {
    return {
      ...state,
      currentTurn: "DETECTIVE",
      blockedShift: null,
      log: [...state.log, "Провал конспирации: выбранная маска недоступна или устранена."],
    };
  }

  const newHand = state.killerHand.filter((id) => id !== handCardId);
  newHand.push(state.killerSecretId);

  return {
    ...state,
    killerSecretId: handCardId,
    killerHand: newHand,
    currentTurn: "DETECTIVE",
    blockedShift: null,
    interrogationRadar: null,
    disguisedNotification: { roleName: "Грабитель", newSecretId: handCardId },
    log: [...state.log, "Грабитель-виртуоз применил быструю маскировку."],
  };
}

export function swearInOfficer(
  state: GameState,
  oldOfficerId: string,
): GameState {
  if (state.winner || state.mode !== "THIEF_HUNT") return state;
  if (!state.uniformedOfficers?.includes(oldOfficerId)) return state;
  if (state.evidenceDeck.length === 0) return state;

  const nextDeck = [...state.evidenceDeck];
  const newOfficerId = nextDeck.shift()!;

  const newOfficers = state.uniformedOfficers.map((id) =>
    id === oldOfficerId ? newOfficerId : id,
  );

  const newTrophies = (state.trophiesKiller ?? 0) + 1;
  const isWin = newTrophies >= 8;

  return {
    ...state,
    uniformedOfficers: newOfficers,
    evidenceDeck: nextDeck,
    trophiesKiller: newTrophies,
    winner: isWin ? "KILLER" : null,
    currentTurn: "KILLER",
    blockedShift: null,
    interrogationRadar: null,
    log: [
      ...state.log,
      `Полиция призвала к присяге нового офицера. Пользуясь суматохой, Грабитель украл сокровище! Добыча: ${newTrophies}/8.`,
    ],
  };
}

/**
 * Предикат для проверки триггеров смены роли в оффлайн-режиме Pass & Play.
 * Модалка подтверждения передачи устройства активируется ИСКЛЮЧИТЕЛЬНО
 * при убийстве, аресте или конспирации (смене личности).
 * Базовые маневры (сдвиг) и промахи НЕ должны вызывать лишний клик.
 */
export function didAdvanceTurn(previous: GameState, next: GameState): boolean {
  return previous.currentTurn !== next.currentTurn ||
    previous.activeSpyIndex !== next.activeSpyIndex ||
    previous.winner !== next.winner;
}

export function isRoleChangeTrigger(
  prev: GameState,
  next: GameState,
  action: { type: string; payload?: any }
): boolean {
  // 1. Убийство / ликвидация
  if (
    action.type === "KILL_CHARACTER" ||
    action.type === "TARGET_KILL"
  ) {
    return true;
  }
  if ((next.killCount ?? 0) > (prev.killCount ?? 0)) {
    return true;
  }
  if ((next.victimList?.length ?? 0) > (prev.victimList?.length ?? 0)) {
    return true;
  }

  // 2. Арест / задержание / обвинение
  if (action.type === "ARREST" || action.type === "ACCUSE" || action.type === "DUEL_ACCUSE") {
    return true;
  }
  if (action.type === "CAPTURE_SPY") {
    return true;
  }

  // 3. Кража и патрулирование (Оцепление)
  if (action.type === "ROB_NEIGHBOR" || action.type === "SWEAR_IN_OFFICER") {
    return true;
  }

  // 4. Опрос свидетелей и алиби (Детектив / Директива «Ноль»)
  if (action.type === "EXONERATE" || action.type === "INTERROGATE" || action.type === "CLEANUP") {
    return true;
  }

  // 5. Конспирация / смена личности
  if (
    action.type === "ESCAPE_MANIAC" ||
    action.type === "FAST_DISGUISE" ||
    action.type === "DISGUISE" ||
    action.type === "CHANGE_IDENTITY"
  ) {
    return true;
  }
  if (next.disguisedNotification != null) {
    return true;
  }
  if (
    prev.killerSecretId &&
    next.killerSecretId &&
    prev.killerSecretId !== next.killerSecretId
  ) {
    return true;
  }
  if (
    prev.detectiveSecretId &&
    next.detectiveSecretId &&
    prev.detectiveSecretId !== next.detectiveSecretId
  ) {
    return true;
  }

  return false;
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
