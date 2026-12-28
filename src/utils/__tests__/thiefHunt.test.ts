import { TROPHIES_REQUIRED } from "../../constants/gameRules";
import { gameReducer } from "../gameReducer";
import { applyTurnAction } from "../../server/roomTimers";
import { describe, it, expect } from "vitest";
import {
  createInitialState,
  robNeighbor,
  fastDisguise,
  accuseCharacter,
  isPoliceAccuseTargetInRange,
  swearInOfficer,
  getAdjacentCharacters,
  getCharacterCoords,
} from "../gameLogic";
import { getThiefAIMove } from "../aiLogic";

describe("Режим: ОЦЕПЛЕНИЕ (THIEF_HUNT)", () => {
  it.each(["THIEF_HUNT", "MANIAC_VS_OPERATIVE"] as const)("counts pairs and shifts separately in %s", mode => {
    const state = { ...createInitialState(mode, "PVP", "KILLER"), maxTurns: 1 };
    const moved = gameReducer(state, { type: "SHIFT_BOARD", payload: { shiftType: "ROW", index: 0, direction: "FORWARD" } });
    expect(moved).toMatchObject({ winner: null, shiftsCount: 1, turnCount: 1 });
    expect(gameReducer(moved, { type: "TURN_TIMEOUT" })).toMatchObject({ winner: "DRAW", turnCount: 2, shiftsCount: 1 });
    const online = { ...state, opponent: "ONLINE" as const, turnCount: 31, maxTurns: 0 };
    expect(applyTurnAction(online, { type: "TURN_TIMEOUT" })).toMatchObject({ winner: "DRAW", turnCount: 32 });
  });

  it("сохраняет победу на последнем ходу", () => {
    const state = { ...createInitialState("THIEF_HUNT", "PVP", "KILLER"), currentTurn: "KILLER" as const,
      maxTurns: 1, turnCount: 1, trophiesKiller: TROPHIES_REQUIRED - 1 };
    expect(gameReducer(state, { type: "ROB_NEIGHBOR", payload: { targetId: state.killerSecretId } }).winner).toBe("KILLER");
  });

  it("Кража у соседа (robNeighbor): увеличение трофеев, личность НЕ меняется", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const startKiller = state.killerSecretId;
    const target = getAdjacentCharacters(state.board, startKiller)[0];
    
    const nextState = robNeighbor(state, target.id);

    expect(nextState.trophiesKiller).toBe(1);
    expect(nextState.board.flat().find((c) => c.id === target.id)?.isRobbed).toBe(true);
    expect(nextState.killerSecretId).toBe(startKiller); // Личность осталась прежней
    expect(nextState.currentTurn).toBe("DETECTIVE");
  });

  it("Победа Вора при достижении цели", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    state.trophiesKiller = TROPHIES_REQUIRED - 1;
    const target = getAdjacentCharacters(state.board, state.killerSecretId)[0];
    
    const nextState = robNeighbor(state, target.id);

    expect(nextState.trophiesKiller).toBe(TROPHIES_REQUIRED);
    expect(nextState.winner).toBe("KILLER");
  });

  it("Быстрая конспирация из руки (fastDisguise): замена killerSecretId картой из killerHand", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const initialKillerId = state.killerSecretId;
    const maskToUse = state.killerHand![0];

    const nextState = fastDisguise(state, maskToUse);

    expect(nextState.evidenceDeck).toEqual(state.evidenceDeck.slice(1));
    const empty = { ...nextState, evidenceDeck: [] };
    expect(fastDisguise(empty, initialKillerId)).toBe(empty);
    expect(nextState.killerSecretId).toBe(maskToUse);
    expect(nextState.killerHand).not.toContain(maskToUse);
    expect(nextState.killerHand).toContain(initialKillerId);
    expect(nextState.disguisedNotification).toEqual({ roleName: "Грабитель", newSecretId: maskToUse });
  });

  it("Задержание вора через патрульного (accuseCharacter): победа Полиции", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    state.detectiveSecretId = state.board[4][4].id;
    state.uniformedOfficers = [state.board[0][0].id, state.board[0][4].id];
    state.killerSecretId = state.board[0][1].id;

    const wrong = accuseCharacter(state, state.board[1][1].id);
    expect(wrong.falseAccusations).toBe(1);
    const nextState = accuseCharacter(state, state.killerSecretId);

    expect(nextState.winner).toBe("DETECTIVE");
  });

  it("Присяга нового офицера (swearInOfficer): замена патрульного и штраф (Вор крадет 1 сокровище)", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    const oldOfficer = state.uniformedOfficers![0];
    const initialTrophies = state.trophiesKiller ?? 0;

    const nextState = swearInOfficer(state, oldOfficer);

    expect(nextState.uniformedOfficers).not.toContain(oldOfficer);
    expect(nextState.trophiesKiller).toBe(initialTrophies + 1);
    expect(nextState.currentTurn).toBe("KILLER");
  });

  it("accuseCharacter: запрещает само-арест, арест уже оправданного и цель вне радиуса 3×3", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    state.detectiveSecretId = state.board[0][0].id;
    state.uniformedOfficers = [state.board[0][4].id];
    state.killerSecretId = state.board[4][4].id;

    // 1. Само-арест запрещён (и в accuseCharacter, и в общем isPoliceAccuseTargetInRange)
    expect(
      isPoliceAccuseTargetInRange(
        state.board,
        state.mode,
        state.detectiveSecretId,
        state.uniformedOfficers,
        state.detectiveSecretId,
      ),
    ).toBe(false);
    expect(accuseCharacter(state, state.detectiveSecretId)).toBe(state);

    // 2. Арест уже оправданного (isExonerated) в радиусе 3×3 запрещён
    const exoneratedId = state.board[0][1].id;
    const stateWithExonerated = {
      ...state,
      board: state.board.map((row) =>
        row.map((c) => (c.id === exoneratedId ? { ...c, isExonerated: true } : c)),
      ),
    };
    expect(accuseCharacter(stateWithExonerated, exoneratedId)).toBe(stateWithExonerated);

    // 3. Цель вне радиуса 3×3 от шефа и патрульных запрещена
    const farTargetId = state.board[4][0].id;
    expect(accuseCharacter(state, farTargetId)).toBe(state);
  });

  it("Блокпост: смена патруля и промах задержания блокируют сдвиг ряда на 1 ход", () => {
    const state = createInitialState("THIEF_HUNT", "PVP", "DETECTIVE");
    state.currentTurn = "DETECTIVE";
    state.detectiveSecretId = state.board[4][4].id;
    state.uniformedOfficers = [state.board[0][0].id, state.board[0][4].id];
    state.killerSecretId = state.board[0][1].id;

    // 1. Промах задержания ставит блокпост на ряд проверенного персонажа
    const missedTargetId = state.board[1][1].id;
    const afterMiss = accuseCharacter(state, missedTargetId);
    expect(afterMiss.blockedShift).toEqual({ type: "ROW", index: 1 });
    expect(afterMiss.log[afterMiss.log.length - 1]).toContain("Блокпост: сдвиг ряда 2 заблокирован на 1 ход.");

    // Локальный сдвиг заблокированной линии отклоняется редьюсером
    const blockedAttempt = gameReducer(afterMiss, {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 1, direction: "FORWARD" },
    });
    expect(blockedAttempt).toBe(afterMiss);

    // Сдвиг другой линии проходит и снимает блокпост
    const allowedShift = gameReducer(afterMiss, {
      type: "SHIFT_BOARD",
      payload: { shiftType: "ROW", index: 2, direction: "FORWARD" },
    });
    expect(allowedShift).not.toBe(afterMiss);
    expect(allowedShift.blockedShift).toBeNull();

    // 2. Смена патруля ставит блокпост на ряд нового патрульного
    const newOfficerId = state.evidenceDeck[0];
    const newOfficerCoords = getCharacterCoords(state.board, newOfficerId)!;
    const afterRotation = swearInOfficer(state, state.uniformedOfficers[0]);
    expect(afterRotation.blockedShift).toEqual({ type: "ROW", index: newOfficerCoords.r });
    expect(afterRotation.log[afterRotation.log.length - 1]).toContain(
      `Блокпост: сдвиг ряда ${newOfficerCoords.r + 1} заблокирован на 1 ход.`,
    );

    // 3. ИИ Грабителя не выбирает заблокированный ряд и снимает блокпост после своего хода
    const aiReadyState = {
      ...afterMiss,
      killerSecretId: state.board[1][2].id,
      board: afterMiss.board.map((row) => row.map((c) => ({ ...c, isRobbed: true }))),
      killerHand: [],
    };
    const afterAi = getThiefAIMove(aiReadyState);
    expect(afterAi.blockedShift).toBeNull();
    if (afterAi.lastShift) {
      expect(
        afterAi.lastShift.type === "ROW" && afterAi.lastShift.index === 1,
      ).toBe(false);
    }
  });
});
