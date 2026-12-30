import { describe, it, expect } from "vitest";
import {
  createInitialState,
  cleanupDeadCharacters,
  spyCatch,
  spyInterrogate,
  getAdjacentCharacters,
} from "../gameLogic";

describe("Режим: ДИРЕКТИВА «НОЛЬ» (SECRET_SERVICE)", () => {
  it.each([
    [2, 5, 3], [3, 5, 4], [4, 5, 4], [5, 6, 4],
    [6, 6, 5], [7, 7, 5], [8, 7, 5], [9, 7, 5],
  ])("раздаёт %i агентам уникальные персоны на поле со стороной %i и целью %i", (count, size, goal) => {
    const state = createInitialState("SECRET_SERVICE", "AI", "KILLER", count);
    expect(state.boardSize).toBe(size);
    expect(state.spyTargetTrophies).toBe(goal);
    expect(new Set(state.spies!.map(s => s.name)).size).toBe(count);
    const ids = [...state.spies!.map(s => s.secretId), ...state.evidenceDeck];
    expect(ids).toHaveLength(size ** 2);
    expect(new Set(ids).size).toBe(size ** 2);
    expect(new Set(ids)).toEqual(new Set(state.board.flat().map(c => c.id)));
  });

  it("на 7×7 выдаёт только живой свободный секрет после разоблачений, зачисток и выхода агента", () => {
    let state = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", 9);
    // Удлиняем только тестовую партию. После зачистки агенты занимают первые 9 клеток.
    state.spyTargetTrophies = 50;
    state.activeSpyIndex = 0;
    const ids = state.board.flat().map(card => card.id);
    state.spies!.forEach((spy, i) => { spy.secretId = ids[i]; });
    state.evidenceDeck = ids.slice(9);

    for (let turn = 0; turn <= 40; turn++) {
      const spies = state.spies!;
      const actor = spies[state.activeSpyIndex!];
      if (turn === 40) {
        expect(state.evidenceDeck).toHaveLength(0);
        const leaving = spies.find(spy => spy !== actor && spy.secretId === state.board[1][1].id)
          ?? spies.find(spy => spy.secretId === state.board[1][0].id)!;
        leaving.departed = true;
        leaving.secretId = "";
      }
      const occupied = new Set(spies.map(spy => spy.secretId));
      const target = getAdjacentCharacters(state.board, actor.secretId).find(card => occupied.has(card.id))!;
      const victim = spies.findIndex(spy => spy.secretId === target.id);
      const reserve = state.board.flat().filter(card => card.isAlive && !occupied.has(card.id));
      // Имитируем устаревшие записи колоды, включая уже погибшую персону.
      state.evidenceDeck.unshift(actor.secretId, target.id, ids[1]);
      const caught = spyCatch(state, target.id);
      expect(caught.justCaughtSpyId).toBe(spies[victim].id);
      expect(reserve.map(card => card.id)).toContain(caught.spies![victim].secretId);
      state = cleanupDeadCharacters(caught);
      expect(state).not.toBe(caught);
      const active = state.spies!.filter(spy => !spy.departed).map(spy => spy.secretId);
      expect(new Set(active).size).toBe(active.length);
      const board = state.board.flat();
      expect(board.filter(card => !card.isAlive)).toHaveLength(turn + 1);
      expect(board.slice(0, active.length).map(card => card.id)).toEqual(expect.arrayContaining(active));
      expect(board.slice(0, active.length).every(card => card.isAlive)).toBe(true);
    }
  });

  it("сохраняет индекс девятого агента при победе и переходе очереди к первому", () => {
    const state = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", 9);
    state.activeSpyIndex = 8;
    state.spies![8].trophies = state.spyTargetTrophies! - 1;
    const target = getAdjacentCharacters(state.board, state.spies![8].secretId)[0];
    state.spies![0].secretId = target.id;
    expect(spyCatch(state, target.id)).toMatchObject({
      winner: "DETECTIVE", winningSpyIndex: 8, activeSpyIndex: 0,
    });
  });

  it.each([[5, 6], [7, 7]])("для %i агентов поле со стороной %i не соединяет противоположные края", (count, size) => {
    const { board } = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", count);
    expect(board).toHaveLength(size);
    for (const row of board) expect(row).toHaveLength(size);
    board.forEach((row, r) => row.forEach((card, c) => {
      const expected = board.flatMap((line, y) => line.filter((_, x) =>
        Math.max(Math.abs(y - r), Math.abs(x - c)) === 1,
      ));
      const actual = getAdjacentCharacters(board, card.id);
      expect(actual.map(cell => cell.id).sort()).toEqual(expected.map(cell => cell.id).sort());
    }));
  });

  it("промах по соседнему мирному жителю передаёт ход без трофея и смены прикрытия", () => {
    const state = createInitialState("SECRET_SERVICE", "ONLINE", "KILLER", 2);
    const [actor, rival] = state.spies!;
    const civilian = getAdjacentCharacters(state.board, actor.secretId).find(c => c.id !== rival.secretId)!;
    const secrets = state.spies!.map(spy => spy.secretId);
    const next = spyCatch(state, civilian.id);
    expect(next.activeSpyIndex).toBe(1);
    expect(next.spies![0].trophies).toBe(0);
    expect(next.spies!.map(spy => spy.secretId)).toEqual(secrets);
  });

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
