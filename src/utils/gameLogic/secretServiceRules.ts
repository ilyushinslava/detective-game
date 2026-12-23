import { isActiveCharacter } from "../../constants/gameMeta";
import { spyGoal } from "../../constants/gameRules";
import type { GameState, Role, SpyPlayer } from "../../types/game";
import { nextAgentIndex, areAdjacent, EMPTY_INTERROGATION, shuffle } from "./boardCore";

/** Две сетевые роли не определяют победителя матча на три или четыре места. */
export function getWinningSpy(state: GameState): SpyPlayer | undefined {
  if (state.mode !== "SECRET_SERVICE" || !state.winner || state.winner === "DRAW") return;
  if (state.winningSpyIndex !== undefined) return state.spies?.[state.winningSpyIndex];
  return state.spies?.find((spy) => spy.trophies >= (state.spyTargetTrophies ?? spyGoal(state.spies?.length)))
    ?? state.spies?.find((spy) => spy.id === state.winner)
    ?? state.spies?.[state.winner === "KILLER" ? 0 : 1];
}

export function getSpyFinalists(state: GameState) {
  const winningSpy = getWinningSpy(state);
  const opponentSpy = winningSpy && (
    state.spies?.find((spy) => spy.id === state.justCaughtSpyId && spy !== winningSpy)
    ?? state.spies?.find((spy) => spy !== winningSpy)
  );
  return { winningSpy, opponentSpy };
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
  if (!activeSpy) return state;
  let secretId = activeSpy.secretId;
  const isOnBoard = state.board.flat().some((c) => c.id === secretId && c.isAlive);
  if (!isOnBoard) {
    const firstAlive = state.board.flat().find((c) => c.isAlive);
    if (firstAlive) secretId = firstAlive.id;
  }

  const isAdjacent = areAdjacent(state.board, secretId, targetId);
  const nextIndex = nextAgentIndex(state);

  if (!isAdjacent || secretId === targetId) {
    return state;
  }

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || !isActiveCharacter(targetChar)) return state;
  const targetName = targetChar.name;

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

    const targetTrophies = state.spyTargetTrophies ?? spyGoal(state.spies?.length);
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

    const fallbackId = availableLivingIds.length > 0
      ? availableLivingIds[0]
      : (newBoard.flat().find((c) => c.isAlive && !otherSpiesSecretIds.includes(c.id))?.id ?? caughtSpy.secretId);
    const nextSecretId = newDeck.shift() ?? fallbackId;
    newSpies[caughtSpyIndex] = { ...caughtSpy, secretId: nextSecretId };
    justCaughtSpyId = caughtSpy.id;

    logMsg = `Разоблачение! ${activeSpy.name} разоблачил резидента соперника (${targetName})! Трофей получен (${newTrophies}/${targetTrophies}).`;

    if (newTrophies >= targetTrophies) {
      winner = state.activeSpyIndex === 0 ? "KILLER" : "DETECTIVE";
      logMsg += ` ${activeSpy.name} собрал все трофеи и победил!`;
    } else {
      justCaughtSpyId = caughtSpy.id;
      logMsg += ` Разоблаченный агент принял новую тайную личность из резерва.`;
    }
  } else {
    logMsg = `Промах: ${activeSpy.name} объявил подозрение на ${targetName}. Никто из агентов не признал эту личность.`;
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
    ...EMPTY_INTERROGATION,
    justCaughtSpyId,
    lastSpyCapture: { logLength: state.log.length + 1, hit: caughtSpyIndex !== -1 },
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
  if (!activeSpy) return state;
  let secretId = activeSpy.secretId;
  const isOnBoard = state.board.flat().some((c) => c.id === secretId && c.isAlive);
  if (!isOnBoard) {
    const firstAlive = state.board.flat().find((c) => c.isAlive);
    if (firstAlive) secretId = firstAlive.id;
  }

  const isAdjacent = areAdjacent(state.board, secretId, targetId);
  const isSelf = secretId === targetId;
  const nextIndex = nextAgentIndex(state);

  if (!isAdjacent && !isSelf) {
    return state;
  }

  const targetChar = state.board.flat().find((c) => c.id === targetId);
  if (!targetChar || !isActiveCharacter(targetChar)) return state;
  const targetName = targetChar.name;

  const raisedHands: string[] = [];
  for (const spy of state.spies) {
    if (spy.departed) continue;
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
      `Опрос свидетелей: ${activeSpy.name} опросил окружение ${targetName}. ${logDetail}`,
    ],
  };
}
