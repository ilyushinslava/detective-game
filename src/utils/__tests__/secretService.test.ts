import { describe, it, expect } from "vitest";
import {
  createInitialState,
  spyCatch,
  spyInterrogate,
  getAdjacentCharacters,
} from "../gameLogic";

describe("Режим: ДИРЕКТИВА «НОЛЬ» (SECRET_SERVICE)", () => {
  it("Успешный арест шпиона (spyCatch): начисление трофея, смена прикрытия жертвы", () => {
    const state = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2, 4);
    const activeSpyIndex = state.activeSpyIndex!;
    const activeSpy = state.spies![activeSpyIndex];
    const targetCell = getAdjacentCharacters(state.board, activeSpy.secretId)[0];
    state.spies![1].secretId = targetCell.id;

    const nextState = spyCatch(state, targetCell.id);

    expect(nextState.spies![activeSpyIndex].trophies).toBe(1);
    expect(nextState.board.flat().find(c => c.id === targetCell.id)?.isAlive).toBe(false);
    expect(nextState.spies![1].secretId).not.toBe(targetCell.id);
    expect(nextState.activeSpyIndex).toBe((activeSpyIndex + 1) % nextState.spies!.length);
  });

  it("Условие победы: точная роль победителя (KILLER / DETECTIVE) и отсутствие победы на границе targetTrophies - 1", () => {
    // Граница targetTrophies - 1: победы ещё нет
    const boundaryState = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2, 4);
    boundaryState.activeSpyIndex = 0;
    boundaryState.spies![0].trophies = 2; // станет 3 из 4 (targetTrophies - 1)
    const boundaryTarget = getAdjacentCharacters(boundaryState.board, boundaryState.spies![0].secretId)[0];
    boundaryState.spies![1].secretId = boundaryTarget.id;

    const afterBoundary = spyCatch(boundaryState, boundaryTarget.id);
    expect(afterBoundary.spies![0].trophies).toBe(3);
    expect(afterBoundary.winner).toBeNull();

    // Победа агента 0 -> роль "KILLER"
    const killerWinState = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2, 4);
    killerWinState.activeSpyIndex = 0;
    killerWinState.spies![0].trophies = 3; // 3 из 4
    const killerTarget = getAdjacentCharacters(killerWinState.board, killerWinState.spies![0].secretId)[0];
    killerWinState.spies![1].secretId = killerTarget.id;

    const afterKillerWin = spyCatch(killerWinState, killerTarget.id);
    expect(afterKillerWin.spies![0].trophies).toBe(4);
    expect(afterKillerWin.winner).toBe("KILLER");

    // Победа агента 1 -> роль "DETECTIVE"
    const detectiveWinState = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2, 4);
    detectiveWinState.activeSpyIndex = 1;
    detectiveWinState.spies![1].trophies = 3; // 3 из 4
    const detectiveTarget = getAdjacentCharacters(detectiveWinState.board, detectiveWinState.spies![1].secretId)[0];
    detectiveWinState.spies![0].secretId = detectiveTarget.id;

    const afterDetectiveWin = spyCatch(detectiveWinState, detectiveTarget.id);
    expect(afterDetectiveWin.spies![1].trophies).toBe(4);
    expect(afterDetectiveWin.winner).toBe("DETECTIVE");
  });

  it("Опрос свидетелей (spyInterrogate): определение соседства, радар", () => {
    const state = createInitialState("SECRET_SERVICE", "PVP", "DETECTIVE", 2, 4);
    const activeSpyIndex = state.activeSpyIndex!;
    const activeSpy = state.spies![activeSpyIndex];
    const targetCell = getAdjacentCharacters(state.board, activeSpy.secretId)[0];
    state.spies![1].secretId = targetCell.id;

    const nextState = spyInterrogate(state, targetCell.id);

    expect(nextState.interrogationRadar).toEqual({
      targetId: targetCell.id,
      interrogatorIndex: activeSpyIndex,
    });
    expect(nextState.lastSpyInterrogation?.raisedHandsPlayerNames).toContain(activeSpy.name);
    expect(nextState.lastSpyInterrogation?.raisedHandsPlayerNames).toContain(state.spies![1].name);
  });
});