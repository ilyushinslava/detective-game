import { describe, it, expect } from "vitest";
import {
  createInitialState,
  killCharacter,
  accuseCharacter,
  getAdjacentCharacters,
  escapeManiac,
  robNeighbor,
  fastDisguise,
} from "../gameLogic";

describe("Режим: ПОЧЕРК УБИЙЦЫ (MANIAC_VS_OPERATIVE)", () => {
  it("Атака строго по victimList[0] или Оперативнику, игнор остальных", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    
    // Игнор
    const invalidTarget = state.board.flat().find(c => !state.victimList.includes(c.id) && c.id !== state.detectiveSecretId && c.id !== state.killerSecretId)!;
    state.killerSecretId = getAdjacentCharacters(state.board, invalidTarget.id)[0].id;
    const failState = killCharacter(state, invalidTarget.id);
    expect(failState.killCount).toBe(0);

    // Успех по жертве
    const targetId = state.victimList[0];
    state.killerSecretId = getAdjacentCharacters(state.board, targetId)[0].id;
    const successState = killCharacter(state, targetId);
    expect(successState.killCount).toBe(1);
    expect(successState.victimList[0]).not.toBe(targetId);
  });

  it("Система жизней Оперативника: смена роли из руки, поражение при пустой руке", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const initialHandSize = state.detectiveHand.length;
    const expectedNewSecretId = state.detectiveHand[0];
    state.killerSecretId = getAdjacentCharacters(state.board, state.detectiveSecretId)[0].id;

    // Смена жизни
    const nextState = killCharacter(state, state.detectiveSecretId);
    expect(nextState.detectiveHand.length).toBe(initialHandSize - 1);
    expect(nextState.detectiveSecretId).toBe(expectedNewSecretId);
    expect(nextState.winner).toBeNull();

    // Поражение
    nextState.detectiveHand = [];
    nextState.killerSecretId = getAdjacentCharacters(nextState.board, nextState.detectiveSecretId)[0].id;
    const finalState = killCharacter(nextState, nextState.detectiveSecretId);
    expect(finalState.winner).toBe("KILLER");
  });

  it("Побег маньяка: смена личности и +1 жертва", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const initialVictimCount = state.victimList.length;
    const aliveChar = state.board.flat().find(c => c.isAlive && c.id !== state.killerSecretId && c.id !== state.detectiveSecretId)!;
    state.evidenceDeck = [aliveChar.id, ...state.evidenceDeck.filter(id => id !== aliveChar.id)];

    const nextState = escapeManiac(state);
    expect(nextState.killerSecretId).toBe(aliveChar.id);
    expect(nextState.victimList.length).toBe(initialVictimCount + 1);
  });
});

describe("Режим: ОЦЕПЛЕНИЕ (THIEF_HUNT)", () => {
  it("Кража НЕ меняет личность и НЕ списывает карты из колоды", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const startKiller = state.killerSecretId;
    const initialDeckLength = state.evidenceDeck.length;
    const target = getAdjacentCharacters(state.board, startKiller)[0];
    
    const nextState = robNeighbor(state, target.id);

    expect(nextState.trophiesKiller).toBe(1);
    expect(nextState.board.flat().find(c => c.id === target.id)?.isRobbed).toBe(true);
    expect(nextState.killerSecretId).toBe(startKiller);
    expect(nextState.evidenceDeck.length).toBe(initialDeckLength);
  });

  it("Смена личности СТРОГО через fastDisguise", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const initialKillerId = state.killerSecretId;
    const maskToUse = state.killerHand![0];

    const nextState = fastDisguise(state, maskToUse);

    expect(nextState.killerSecretId).toBe(maskToUse);
    expect(nextState.killerHand).not.toContain(maskToUse);
    expect(nextState.killerHand).toContain(initialKillerId);
  });

  it("Задержание Вора работает от тайного детектива И от патрульного", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    state.detectiveSecretId = state.board[4][4].id;
    state.uniformedOfficers = [state.board[0][0].id, state.board[0][4].id];

    const neighborOfPatrol = state.board[0][1].id;
    const neighborOfChief = state.board[4][3].id;
    for (const killerSecretId of [neighborOfPatrol, neighborOfChief]) {
      const nextState = accuseCharacter({ ...state, killerSecretId }, killerSecretId);
      expect(nextState.winner).toBe("DETECTIVE");
    }
  });
});

describe("Режим: ДИРЕКТИВА «НОЛЬ» (SECRET_SERVICE)", () => {
  it("в дуэли принимает явно заданную цель 4 вместо стандартных 3", () => {
    const state = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2, 4);
    expect(createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2).spyTargetTrophies).toBe(3);
    expect(state.spyTargetTrophies).toBe(4);
  });
});
