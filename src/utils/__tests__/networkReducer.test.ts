import { createInitialDuelState, resolveDuelTieBreak } from "../duelLogic";
import { describe, it, expect } from "vitest";
import { createInitialState } from "../gameLogic";
import { gameReducer } from "../gameReducer";
import type { GameAction } from "../../types/multiplayer";

describe("Сетевой редьюсер и синхронизация (gameReducer)", () => {
  it.each(["MANIAC_VS_OPERATIVE", "SECRET_SERVICE"] as const)("тайм-аут сбрасывает опрос и радар в %s", mode => {
    const state = createInitialState(mode, "ONLINE", "DETECTIVE");
    state.interrogationRadar = { targetId: state.board[0][0].id, interrogatorIndex: 0 };
    state.lastInterrogation = { targetName: "А", interrogator: "KILLER", isNear: true };
    state.lastSpyInterrogation = { targetName: "А", interrogatorName: "Б", raisedHandsPlayerNames: [] };
    const next = gameReducer(state, { type: "TURN_TIMEOUT" });
    expect(next.interrogationRadar).toBeNull();
    expect(next.lastInterrogation).toBeNull();
    expect(next.lastSpyInterrogation).toBeNull();
  });

  it("Жесткая синхронизация currentTurn: удаленный экшен с nextTurn переопределяет стейт", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "DETECTIVE");
    state.currentTurn = "KILLER";

    const remoteAction: GameAction = {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 0, direction: "FORWARD" },
      senderId: "remote",
      nextTurn: "DETECTIVE", // Хост прислал, что следующий ход Детектива
    };

    const nextState = gameReducer(state, remoteAction);
    expect(nextState.currentTurn).toBe("DETECTIVE");
  });

  it("Анти-отмена сдвига: блокирует локальный обратный сдвиг, но применяет удаленный", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "DETECTIVE");
    state.lastShift = { type: "ROW", index: 2, direction: "FORWARD" };

    // Локальная попытка отмены (должна быть проигнорирована)
    const localAction: GameAction = {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 2, direction: "BACKWARD" },
      senderId: "local",
    };
    const localState = gameReducer(state, localAction);
    expect(localState.lastShift).toEqual(state.lastShift);

    // Удаленная попытка отмены (должна быть применена безусловно)
    const remoteAction: GameAction = {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 2, direction: "BACKWARD" },
      senderId: "remote",
    };
    const remoteState = gameReducer(state, remoteAction);
    expect(remoteState.lastShift).toEqual({ type: "ROW", index: 2, direction: "BACKWARD" });
  });

  it("Игнорирование игровых действий после победы (winner !== null)", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "PVP", "DETECTIVE");
    state.winner = "KILLER";

    const action: GameAction = {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 0, direction: "FORWARD" },
      senderId: "local",
    };

    const nextState = gameReducer(state, action);
    expect(nextState).toBe(state); // Стейт не изменился
  });

  it("TURN_TIMEOUT: корректно передает ход оппоненту и сбрасывает блокировки", () => {
    const state = createInitialState("MANIAC_VS_OPERATIVE", "ONLINE", "KILLER");
    state.currentTurn = "KILLER";
    state.blockedShift = { type: "ROW", index: 1 };

    const nextState = gameReducer(state, { type: "TURN_TIMEOUT" });
    expect(nextState.currentTurn).toBe("DETECTIVE");
    expect(nextState.blockedShift).toBeNull();
    expect(nextState.log[nextState.log.length - 1]).toContain("Время хода истекло");

    // Обратный таймаут: от DETECTIVE к KILLER
    const backState = gameReducer(nextState, { type: "TURN_TIMEOUT" });
    expect(backState.currentTurn).toBe("KILLER");
  });

  it("TURN_TIMEOUT в SECRET_SERVICE: переключает activeSpyIndex и detectiveSecretId на следующего шпиона", () => {
    const state = createInitialState("SECRET_SERVICE", "ONLINE", "DETECTIVE", 3);
    state.activeSpyIndex = 0;
    const nextSpySecretId = state.spies![1].secretId;

    const nextState = gameReducer(state, { type: "TURN_TIMEOUT" });
    expect(nextState.activeSpyIndex).toBe(1);
    expect(nextState.detectiveSecretId).toBe(nextSpySecretId);
    expect(nextState.log[nextState.log.length - 1]).toContain("Время хода истекло");
  });

  it("CAPTURE_SPY игнорируется вне режима SECRET_SERVICE (никаких изменений стейта)", () => {
    const initialState = createInitialState("MANIAC_VS_OPERATIVE", "AI", "KILLER");
    const fakeExploitAction = {
      type: "CAPTURE_SPY",
      payload: {
        targetId: initialState.board[0][0].id,
        targetCardId: initialState.board[0][0].id,
        isHit: true,
        winner: "KILLER",
      },
    };

    const nextState = gameReducer(initialState, fakeExploitAction as any);
    expect(nextState).toBe(initialState);
    expect(nextState.winner).toBeNull();
  });

  it("INTERROGATE игнорируется вне режима SECRET_SERVICE", () => {
    const initialState = createInitialState("MANIAC_VS_OPERATIVE", "AI", "KILLER");
    const fakeAction = {
      type: "INTERROGATE",
      payload: { targetId: initialState.board[0][0].id },
    };

    const nextState = gameReducer(initialState, fakeAction as any);
    expect(nextState).toBe(initialState);
    expect(nextState.interrogationRadar).toBeUndefined();
  });

  it("в режиме SECRET_SERVICE payload.winner игнорируется, победа строго по трофеям", () => {
    const initialState = createInitialState("SECRET_SERVICE", "AI", "KILLER", 2, 2, 16);
    expect(initialState.mode).toBe("SECRET_SERVICE");

    // Допустим, шпион пойман, но трофеев недостаточно для победы
    const [first, target, reserve, spare] = initialState.board.flat();
    initialState.spies![0].secretId = first.id;
    initialState.spies![1].secretId = target.id;
    initialState.evidenceDeck = [first.id, target.id, reserve.id, spare.id];
    const targetCharId = target.id;
    expect(targetCharId).toBeDefined();

    const action = {
      type: "CAPTURE_SPY",
      payload: {
        targetId: targetCharId,
        targetCardId: targetCharId,
        isHit: true,
        nextSecretId: first.id,
        caughtSpyId: initialState.spies?.[1]?.id,
        attackerSpyIndex: 0,
        winner: "KILLER", // Попытка подделать мгновенную победу
      },
    };

    const nextState = gameReducer(initialState, action as any);
    // У атакующего стало 1 трофей из targetTrophies (4). Победителя быть не должно!
    expect(nextState.spies?.[0]?.trophies).toBe(1);
    expect(nextState.winner).toBeNull();
  });
});

it("обе реализации тай-брейка исключают ошибочно обвинённого только для обвинителя", () => {
  const duel = createInitialDuelState();
  duel.accusedTargets.DETECTIVE.push(duel.board[0].id);
  expect(resolveDuelTieBreak(duel).winner).toBe("DETECTIVE");
  const state = createInitialState("LINE_UP", "AI", "DETECTIVE");
  state.accusedTargets = duel.accusedTargets;
  expect(gameReducer(state, { type: "RESOLVE_DUEL_TIE_BREAK" }).winner).toBe("DETECTIVE");
});
