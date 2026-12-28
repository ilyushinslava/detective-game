import { isActiveCharacter } from "../../constants/gameMeta";
import { TROPHIES_REQUIRED } from "../../constants/gameRules";
import type { Character, GameState, Role } from "../../types/game";
import {
  areAdjacent,
  EMPTY_INTERROGATION,
  getCharacterCoords,
  isPoliceAccuseTargetInRange,
} from "./boardCore";

function createBlockpostForCharacter(
  board: Character[][],
  characterId: string,
): { type: "ROW" | "COL"; index: number } | null {
  const coords = getCharacterCoords(board, characterId);
  if (!coords) return null;
  return { type: "ROW", index: coords.r };
}

export function robNeighbor(state: GameState, targetId: string): GameState {
  if (state.winner || state.mode !== "THIEF_HUNT") return state;

  const isSelf = targetId === state.killerSecretId;
  const isAdjacent = areAdjacent(state.board, state.killerSecretId, targetId);
  if (!isSelf && !isAdjacent) return state;

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || !isActiveCharacter(targetChar) || targetChar.isRobbed) return state;

  const newTrophies = (state.trophiesKiller ?? 0) + 1;
  const isWin = newTrophies >= TROPHIES_REQUIRED;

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
    ...EMPTY_INTERROGATION,
    disguisedNotification: null,
    log: [
      ...state.log,
      `Грабитель похитил монету у ${targetChar.name}! Монеты: ${newTrophies}/${TROPHIES_REQUIRED}.${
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
  if (!targetChar || !isActiveCharacter(targetChar) || targetChar.isExonerated) return state;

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
      ...EMPTY_INTERROGATION,
      disguisedNotification: null,
      log: [
        ...state.log,
        `Точное задержание! ${targetName} оказался преступником. Победа Закона!`,
      ],
    };
  }

  const newBoard =
    state.mode === "THIEF_HUNT"
      ? state.board
      : state.board.map((row) =>
          row.map((c) => (c.id === targetId ? { ...c, isExonerated: true } : c)),
        );
  const nextVictims = [...state.victimList];
  const nextDeck = state.evidenceDeck.filter((id) => id !== targetId);
  const logMsg =
    state.mode === "THIEF_HUNT"
      ? `Ложная проверка: ${targetName} не грабитель.`
      : state.mode === "MANIAC_VS_OPERATIVE"
        ? `Ошибка следствия: ${targetName} не маньяк. Оперативник потратил ход впустую.`
        : `Ложная проверка: ${targetName} не преступник, подозрения сняты.`;
  const nextWinner: Role | null = null;
  const blockedShift =
    state.mode === "THIEF_HUNT"
      ? createBlockpostForCharacter(newBoard, targetId)
      : null;
  const nextLog = blockedShift
    ? [
        ...state.log,
        logMsg,
        `Блокпост: сдвиг ряда ${blockedShift.index + 1} заблокирован на 1 ход.`,
      ]
    : [...state.log, logMsg];

  return {
    ...state,
    board: newBoard,
    falseAccusations: (state.falseAccusations ?? 0) + 1,
    victimList: nextVictims,
    evidenceDeck: nextDeck,
    winner: nextWinner,
    currentTurn: "KILLER",
    blockedShift,
    lastShift: null,
    ...EMPTY_INTERROGATION,
    disguisedNotification: null,
    log: nextLog,
  };
}

export function fastDisguise(state: GameState, handCardId: string): GameState {
  if (state.winner || state.mode !== "THIEF_HUNT") return state;
  if (!state.evidenceDeck.length || !state.killerHand?.includes(handCardId)) return state;

  const targetChar = state.board.flat().find((c) => c.id === handCardId);
  if (!targetChar || !isActiveCharacter(targetChar) || handCardId === state.detectiveSecretId) {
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
    evidenceDeck: state.evidenceDeck.slice(1),
    currentTurn: "DETECTIVE",
    blockedShift: null,
    ...EMPTY_INTERROGATION,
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
  const isWin = newTrophies >= TROPHIES_REQUIRED;
  const blockedShift = !isWin
    ? createBlockpostForCharacter(state.board, newOfficerId)
    : null;
  const nextLog = [
    ...state.log,
    `Смена патруля. Грабитель похитил монету! Монеты: ${newTrophies}/${TROPHIES_REQUIRED}.`,
    ...(blockedShift
      ? [`Блокпост: сдвиг ряда ${blockedShift.index + 1} заблокирован на 1 ход.`]
      : []),
  ];

  return {
    ...state,
    uniformedOfficers: newOfficers,
    evidenceDeck: nextDeck,
    trophiesKiller: newTrophies,
    winner: isWin ? "KILLER" : null,
    currentTurn: "KILLER",
    blockedShift,
    ...EMPTY_INTERROGATION,
    log: nextLog,
  };
}
