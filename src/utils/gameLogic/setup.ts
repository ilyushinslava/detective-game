import { ALL_CHARACTERS } from "../../constants/characters";
import { DUEL_CHARACTERS } from "../../constants/duelCharacters";
import { getCanonicalGameModeName } from "../../constants/gameMeta";
import {
  BOARD_GRID_SIZE, DEFAULT_MAX_TURNS, EXTENDED_BOARD_GRID_SIZE, GAME_RULES,
  MAX_AGENTS, spyGoal,
} from "../../constants/gameRules";
import type { Character, GameModeType, GameState, OpponentType, Role, SpyPlayer } from "../../types/game";
import { getAdjacentCharacters, shuffle } from "./boardCore";

/**
 * Генерация классической открытой сетки игрового поля.
 * Создает матрицу size x size с открытыми подозреваемыми.
 */
export function createGameBoard(size: number = BOARD_GRID_SIZE, mode?: GameModeType, random = Math.random): Character[][] {
  const sourcePool = mode === "LINE_UP" ? DUEL_CHARACTERS : ALL_CHARACTERS;
  const shuffledCharacters = shuffle(sourcePool, random);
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
  targetTrophies?: number,
  maxTurns: number = DEFAULT_MAX_TURNS,
  playerName?: string,
  random = Math.random,
): GameState {
  const count = Math.min(Math.max(playerCount || 2, 2), MAX_AGENTS);
  const boardSize = mode === "SECRET_SERVICE" && count >= 5
    ? EXTENDED_BOARD_GRID_SIZE : BOARD_GRID_SIZE;

  const board = createGameBoard(boardSize, mode, random);
  const boardCharacters = board.flat();

  let deck = shuffle(boardCharacters.map((c) => c.id), random);

  const candidatePool = boardCharacters;
  const killerIndex = Math.floor(random() * candidatePool.length);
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
    const safeCandidates = shuffle(validDetectiveCandidates, random);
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
    victimList = shuffle(potentialVictims, random).slice(0, GAME_RULES.MANIAC_VS_OPERATIVE.VICTIMS_REQUIRED);
  } else if (mode === "THIEF_HUNT") {
    const thiefCandidate =
      candidatePool[Math.floor(random() * candidatePool.length)];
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
            Math.floor(random() * validCopCandidates.length)
          ]
        : candidatePool.find((c) => c.id !== killerSecretId)!;

    detectiveSecretId = copCandidate.id;

    const excluded = new Set([killerSecretId, detectiveSecretId]);
    deck = shuffle(boardCharacters.map((c) => c.id).filter((id) => !excluded.has(id)), random);

    killerHand = deck.splice(0, 3);
    uniformedOfficers = deck.splice(0, 2);
  } else if (mode === "SECRET_SERVICE") {
    deck = shuffle(boardCharacters.map((c) => c.id), random);
    const DEFAULT_SPY_CALLSIGNS = ["Зенит", "Дамаск", "Филин", "Вектор", "Агат", "Норд"];
    const cleanPlayerName = typeof playerName === "string" ? playerName.trim() : "";
    const hostName = opponent !== "PVP" && cleanPlayerName && cleanPlayerName !== "Агент" ? cleanPlayerName : DEFAULT_SPY_CALLSIGNS[0];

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

    const defaultTrophies = spyGoal(count);
    spyTargetTrophies = targetTrophies && targetTrophies > 0 ? targetTrophies : defaultTrophies;
    activeSpyIndex = 0;
    detectiveSecretId = spies[0].secretId;
    killerSecretId = spies[1].secretId;
  } else if (mode === "LINE_UP") {
    [killerSecretId, detectiveSecretId] = deck;
  } else {
    const chosenDet =
      validDetectiveCandidates[
        Math.floor(random() * validDetectiveCandidates.length)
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
    ...(spies?.map((s) => s.secretId) || []),
  ]);
  deck = deck.filter((id) => !finalExcluded.has(id));

  const modeTitle = getCanonicalGameModeName(mode);

  let formatDesc = "";
  if (mode === "SECRET_SERVICE") {
    if (opponent === "PVP") formatDesc = "Дуэль разведок (Локально: Зенит против Дамаска, поле 5x5)";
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
    maxAccusations: mode === "LINE_UP" ? GAME_RULES.LINE_UP.MAX_ACCUSATIONS : undefined,
    isHotseatCoverOpen: opponent === "PVP",
    isPrivacyScreenActive: opponent === "PVP",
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
