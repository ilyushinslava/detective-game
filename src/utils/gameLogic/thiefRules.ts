import { isActiveCharacter } from "../../constants/gameMeta";
import { TROPHIES_REQUIRED } from "../../constants/gameRules";
import type { GameState, Role } from "../../types/game";
import { areAdjacent, EMPTY_INTERROGATION, isPoliceAccuseTargetInRange } from "./boardCore";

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
      `Грабитель похитил сокровище у ${targetChar.name}! Добыча: ${newTrophies}/${TROPHIES_REQUIRED}.${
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
    falseAccusations: (state.falseAccusations ?? 0) + 1,
    victimList: nextVictims,
    evidenceDeck: nextDeck,
    winner: nextWinner,
    currentTurn: "KILLER",
    blockedShift: null,
    lastShift: null,
    ...EMPTY_INTERROGATION,
    disguisedNotification: null,
    log: [...state.log, logMsg],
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

  return {
    ...state,
    uniformedOfficers: newOfficers,
    evidenceDeck: nextDeck,
    trophiesKiller: newTrophies,
    winner: isWin ? "KILLER" : null,
    currentTurn: "KILLER",
    blockedShift: null,
    ...EMPTY_INTERROGATION,
    log: [
      ...state.log,
      `Полиция призвала к присяге нового офицера. Пользуясь суматохой, Грабитель украл сокровище! Добыча: ${newTrophies}/${TROPHIES_REQUIRED}.`,
    ],
  };
}
