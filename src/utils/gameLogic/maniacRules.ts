import { GAME_RULES, MANIAC_ESCAPE_MIN_CARDS } from "../../constants/gameRules";
import { isActiveCharacter } from "../../constants/gameMeta";
import type { Character, GameState, Role } from "../../types/game";
import { areAdjacent, EMPTY_INTERROGATION, getCharacterCoords } from "./boardCore";

/** Карта пригодна как личность Оперативника: жива и без алиби. */
function isValidIdentityCard(board: Character[][], id: string): boolean {
  const ch = board.flat().find((c) => c.id === id);
  return Boolean(ch && ch.isAlive && !ch.isExonerated);
}

/** Удаляет выбывших персонажей из начала цепочки целей. */
function pruneDeadVictims(board: Character[][], victimList: string[]): string[] {
  const flatBoard = board.flat();
  const cleaned = [...victimList];
  while (cleaned.length > 0) {
    const firstVictimChar = flatBoard.find((c) => c.id === cleaned[0]);
    if (firstVictimChar && !firstVictimChar.isAlive) {
      cleaned.shift();
    } else {
      break;
    }
  }
  return cleaned;
}

/**
 * Обрабатывает выстрел или ликвидацию цели преступником/маньяком.
 * Управляет проверкой попадания в инспектора, набором 4 карт прикрытия,
 * списком жертв и условиями досрочной победы сторон.
 * @param state Текущее состояние матча
 * @param targetId Идентификатор устраняемого персонажа
 * @returns Обновленное состояние GameState с учетом потерь и проверки финала
 */
export function killCharacter(state: GameState, targetId: string): GameState {
  if (state.winner) return state;

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || !isActiveCharacter(targetChar)) return state;

  const currentVictimList =
    state.mode === "MANIAC_VS_OPERATIVE"
      ? pruneDeadVictims(state.board, state.victimList)
      : state.victimList;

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
    newVictimList = pruneDeadVictims(newBoard, newVictimList.slice(1));
  }

  let newDetectiveHand = [...state.detectiveHand];
  let newDetectiveSecretId = state.detectiveSecretId;
  let detectiveIdentityChanged = false;
  let winner: Role | null = null;

  if (state.mode === "MANIAC_VS_OPERATIVE") {
    if (newDetectiveHand.includes(targetId)) {
      newDetectiveHand = newDetectiveHand.filter((id) => id !== targetId);
    }
    if (targetId === state.detectiveSecretId) {
      const validIndex = newDetectiveHand.findIndex((id) => isValidIdentityCard(newBoard, id));
      if (validIndex !== -1) {
        newDetectiveSecretId = newDetectiveHand.splice(validIndex, 1)[0];
        detectiveIdentityChanged = true;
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
      if (newKillCount >= GAME_RULES.MANIAC_VS_OPERATIVE.VICTIMS_REQUIRED) {
        winner = "KILLER";
      }
    }
  }

  let lastInterrogation = null;
  let interrogationLog = "";
  let interceptLog = "";

  if (state.mode === "MANIAC_VS_OPERATIVE" && !winner) {
    const isNear = areAdjacent(state.board, newDetectiveSecretId, targetId);
    lastInterrogation = {
      interrogator: "KILLER" as Role,
      targetName: killedName,
      isNear,
    };
    interrogationLog = ` Опрос свидетелей: Оперативник ${isNear ? "находился" : "НЕ находился"} рядом с убитым.`;

    if (!isTargetVictim && newVictimList.length > 0) {
      const targetCoords = getCharacterCoords(newBoard, newVictimList[0]);
      if (targetCoords) {
        const revealRow = (state.turnCount ?? state.log.length) % 2 === 0;
        interceptLog = revealRow
          ? ` Радиоперехват заказа: следующая цель находится в ряду ${targetCoords.r + 1}.`
          : ` Радиоперехват заказа: следующая цель находится в колонке ${targetCoords.c + 1}.`;
      }
    }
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
    lostClues: state.lostClues || newDetectiveHand.length < state.detectiveHand.length,
    inspectorChoices: newInspectorChoices,
    detectiveSecretId: newDetectiveSecretId,
    killCount: newKillCount,
    winner,
    currentTurn: "DETECTIVE",
    blockedShift: null,
    lastInterrogation,
    interrogationRadar,
    disguisedNotification:
      detectiveIdentityChanged && !winner
        ? { roleName: "Оперативник", newSecretId: newDetectiveSecretId, targetRole: "DETECTIVE" }
        : null,
    log: [
      ...state.log,
      `Ликвидация: персонаж ${killedName} устранен.${
        newDetectiveHand.length < state.detectiveHand.length
          ? " Улика уничтожена!"
          : ""
      }${winner ? " Победа преступного мира!" : ""}${interrogationLog}${interceptLog}`,
    ],
  };
}

export function exonerateFromHand(state: GameState, id: string): GameState {
  if (!state.detectiveHand.includes(id)) return state;
  const exTarget = state.board.flat().find((c) => c.id === id);
  if (!exTarget || !isActiveCharacter(exTarget) || exTarget.isExonerated) return state;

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
 * Выполняет смену персоны преступника (конспирацию).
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
      ...EMPTY_INTERROGATION,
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
    ...EMPTY_INTERROGATION,
    log: [
      ...state.log,
      "Провал конспирации: персонаж выбыл или недоступен для маскировки.",
    ],
  };
}

export function escapeManiac(state: GameState): GameState {
  if (
    state.winner ||
    state.mode !== "MANIAC_VS_OPERATIVE" ||
    state.evidenceDeck.length < MANIAC_ESCAPE_MIN_CARDS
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
      ...EMPTY_INTERROGATION,
      disguisedNotification: { roleName: "Маньяк", newSecretId: drawnId },
      log: [
        ...state.log,
        "Маньяк успешно сбежал, сменил персону и добавил новую цель в цепочку целей!",
      ],
    };
  } else {
    return {
      ...state,
      evidenceDeck: nextDeck,
      currentTurn: "DETECTIVE",
      blockedShift: null,
      ...EMPTY_INTERROGATION,
      log: [
        ...state.log,
        "Провал побега: в резерве колоды не найдено доступных живых персон.",
      ],
    };
  }
}
