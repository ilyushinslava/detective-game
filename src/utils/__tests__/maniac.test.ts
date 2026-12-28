import { describe, it, expect } from "vitest";
import {
  createInitialState,
  killCharacter,
  escapeManiac,
  accuseCharacter,
  getAdjacentCharacters,
  getCharacterCoords,
} from "../gameLogic";

describe("Режим: ПОЧЕРК УБИЙЦЫ (MANIAC_VS_OPERATIVE)", () => {
  it("Ликвидация цели строго из victimList: открытие следующей жертвы", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const targetId = state.victimList[0];
    state.killerSecretId = getAdjacentCharacters(state.board, targetId)[0].id;

    const nextState = killCharacter(state, targetId);

    expect(nextState.killCount).toBe(1);
    expect(nextState.board.flat().find((c) => c.id === targetId)?.isAlive).toBe(false);
    expect(nextState.victimList[0]).not.toBe(targetId);
  });

  it("Запрет атаки персонажей вне victimList: цель не погибает", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const invalidTarget = state.board.flat().find(
      (c) => !state.victimList.includes(c.id) && c.id !== state.detectiveSecretId && c.id !== state.killerSecretId
    )!;
    state.killerSecretId = getAdjacentCharacters(state.board, invalidTarget.id)[0].id;

    const nextState = killCharacter(state, invalidTarget.id);

    expect(nextState.killCount).toBe(0);
    expect(nextState.board.flat().find((c) => c.id === invalidTarget.id)?.isAlive).toBe(false);
    expect(nextState.currentTurn).toBe("DETECTIVE");
  });

  it("Убийство Оперативника: потеря карты из руки (жизни) и смена личности Оперативника", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const initialHandSize = state.detectiveHand.length;
    const expectedNewSecretId = state.detectiveHand[0];
    state.killerSecretId = getAdjacentCharacters(state.board, state.detectiveSecretId)[0].id;

    const nextState = killCharacter(state, state.detectiveSecretId);

    expect(nextState.detectiveHand.length).toBe(initialHandSize - 1);
    expect(nextState.detectiveSecretId).toBe(expectedNewSecretId);
    expect(nextState.winner).toBeNull();
  });

  it("Убийство Оперативника без карт в руке: победа Маньяка", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.detectiveHand = [];
    state.killerSecretId = getAdjacentCharacters(state.board, state.detectiveSecretId)[0].id;

    const nextState = killCharacter(state, state.detectiveSecretId);

    expect(nextState.winner).toBe("KILLER");
  });

  it("Побег маньяка (escapeManiac): смена личности и добавление +1 конкретной цели", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const initialVictimCount = state.victimList.length;
    const [aliveChar, newVictimChar] = state.board.flat().filter(
      (c) =>
        c.isAlive &&
        !c.isExonerated &&
        c.id !== state.killerSecretId &&
        c.id !== state.detectiveSecretId &&
        !state.victimList.includes(c.id)
    );
    state.evidenceDeck = [
      aliveChar.id,
      newVictimChar.id,
      ...state.evidenceDeck.filter((id) => id !== aliveChar.id && id !== newVictimChar.id),
    ];

    const nextState = escapeManiac(state);

    expect(nextState.killerSecretId).toBe(aliveChar.id);
    expect(nextState.victimList.length).toBe(initialVictimCount + 1);
    expect(nextState.victimList[nextState.victimList.length - 1]).toBe(newVictimChar.id);
    expect(nextState.disguisedNotification).toEqual({ roleName: "Маньяк", newSecretId: aliveChar.id });
  });

  it("Поражение Маньяка при точном Задержании Оперативником", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    state.detectiveSecretId = getAdjacentCharacters(state.board, state.killerSecretId)[0].id;

    const nextState = accuseCharacter(state, state.killerSecretId);

    expect(nextState.winner).toBe("DETECTIVE");
  });

  it("Запрет обвинения мертвых персонажей", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    const targetId = getAdjacentCharacters(state.board, state.detectiveSecretId)[0].id;
    state.board = state.board.map(row => row.map(c => c.id === targetId ? { ...c, isAlive: false } : c));

    const nextState = accuseCharacter(state, targetId);

    expect(nextState).toBe(state);
  });

  it("Стабильное прохождение цепочки из 4 убийств с добором целей и победой Маньяка", () => {
    let state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.evidenceDeck = state.board.flat().filter(c => c.isAlive && c.id !== state.detectiveSecretId && c.id !== state.killerSecretId).map(c => c.id);
    state.victimList = state.evidenceDeck.splice(0, 4);

    for (let i = 1; i <= 4; i++) {
      const targetId = state.victimList[0];
      state.killerSecretId = getAdjacentCharacters(state.board, targetId)[0].id;
      state = killCharacter(state, targetId);

      if (i < 4) {
        expect(state.winner).toBeNull();
        expect(state.victimList.length).toBeGreaterThan(0);
      } else {
        expect(state.winner).toBe("KILLER");
      }
    }
  });

  it("После убийства последней цели victimList не добирается автоматически из колоды", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.victimList = [state.victimList[0]]; // Оставляем 1 цель
    const aliveOthers = state.board.flat().filter(c => c.isAlive && c.id !== state.killerSecretId && c.id !== state.detectiveSecretId && c.id !== state.victimList[0]);
    state.evidenceDeck = aliveOthers.map(c => c.id).slice(0, 5);
    state.killerSecretId = getAdjacentCharacters(state.board, state.victimList[0])[0].id;

    const nextState = killCharacter(state, state.victimList[0]);

    expect(nextState.victimList.length).toBe(0);
  });

  it("Исчерпание списка жертв без 4 реальных убийств не даёт победы Маньяку", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const targetId = state.victimList[0];
    state.victimList = [targetId];
    state.evidenceDeck = []; // Пустая колода
    state.killCount = 2; // Меньше 4
    state.killerSecretId = getAdjacentCharacters(state.board, targetId)[0].id;

    const nextState = killCharacter(state, targetId);

    expect(nextState.victimList.length).toBe(0);
    expect(nextState.killCount).toBe(3);
    expect(nextState.winner).toBeNull();
  });

  it("Ложное задержание: список жертв не сокращается при ошибке оперативника", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";

    const singleVictim = state.victimList[0];
    state.victimList = [singleVictim];

    const validTargets = state.board.flat().filter(c => c.isAlive && c.id !== state.detectiveSecretId && c.id !== state.killerSecretId && c.id !== singleVictim);
    state.evidenceDeck = validTargets.map(c => c.id).slice(0, 4);

    const wrongTarget = getAdjacentCharacters(state.board, state.detectiveSecretId).find(c => c.id !== state.killerSecretId)!;

    const nextState = accuseCharacter(state, wrongTarget.id);

    // singleVictim не удаляется из victimList при ошибке следствия, ход переходит маньяку
    expect(nextState.victimList.length).toBe(1);
    expect(nextState.victimList).toContain(singleVictim);
    expect(nextState.currentTurn).toBe("KILLER");
    expect(nextState.log[nextState.log.length - 1]).toContain("Ошибка следствия");
  });

  it("Ликвидация Оперативника при наличии карты прикрытия выставляет disguisedNotification для DETECTIVE", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "AI", "DETECTIVE");
    const targetDetectiveId = state.detectiveSecretId;
    const backupCardId = state.board
      .flat()
      .find((c) => c.isAlive && !c.isExonerated && c.id !== targetDetectiveId && c.id !== state.killerSecretId)!.id;
    state.detectiveHand = [backupCardId];
    state.killerSecretId = getAdjacentCharacters(state.board, targetDetectiveId).find(
      (c) => c.id !== backupCardId
    )!.id;

    const nextState = killCharacter(state, targetDetectiveId);

    expect(nextState.winner).toBeNull();
    expect(nextState.detectiveSecretId).toBe(backupCardId);
    expect(nextState.disguisedNotification).toEqual({
      roleName: "Оперативник",
      newSecretId: backupCardId,
      targetRole: "DETECTIVE",
    });
  });

  it("Радиоперехват заказа: при убийстве нецелевого жителя раскрывает ряд или колонку актуальной цели", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const nonTarget = state.board.flat().find(
      (c) =>
        c.isAlive &&
        !state.victimList.includes(c.id) &&
        c.id !== state.detectiveSecretId &&
        c.id !== state.killerSecretId,
    )!;
    state.killerSecretId = getAdjacentCharacters(state.board, nonTarget.id)[0].id;
    const primaryTargetCoords = getCharacterCoords(state.board, state.victimList[0])!;

    const rowState = killCharacter({ ...state, turnCount: 2 }, nonTarget.id);
    expect(rowState.log[rowState.log.length - 1]).toContain(
      `Радиоперехват заказа: следующая цель находится в ряду ${primaryTargetCoords.r + 1}.`,
    );

    const colState = killCharacter({ ...state, turnCount: 3 }, nonTarget.id);
    expect(colState.log[colState.log.length - 1]).toContain(
      `Радиоперехват заказа: следующая цель находится в колонке ${primaryTargetCoords.c + 1}.`,
    );
  });

  it("Радиоперехват заказа не срабатывает при ликвидации основной цели victimList[0]", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    const targetId = state.victimList[0];
    state.killerSecretId = getAdjacentCharacters(state.board, targetId)[0].id;

    const nextState = killCharacter({ ...state, turnCount: 2 }, targetId);
    expect(nextState.log[nextState.log.length - 1]).not.toContain("Радиоперехват заказа:");
  });
});