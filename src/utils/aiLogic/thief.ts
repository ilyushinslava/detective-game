import type { GameState, Character } from "../../types/game";
import { GAME_RULES } from "../../constants/gameRules";
import {
  getAdjacentCharacters,
  getCharacterCoords,
  accuseCharacter,
  getPoliceReachableNeighborIds,
  isPoliceAccuseTargetInRange,
  EMPTY_INTERROGATION,
  shiftBoard,
  robNeighbor,
  fastDisguise,
  swearInOfficer,
} from "../gameLogic";
import {
  type ValidShift,
  getAllValidShifts,
  getChebyshevDist,
  formatShiftTarget,
  getAntiOscillationPenalty,
} from "./shared";

/**
 * Дедукция полиции в THIEF_HUNT:
 * Вычисляет список подозреваемых в грабеже (живые, не офицеры, не детектив).
 */
export function getThiefCandidates(state: GameState): Set<string> {
  const candidates = new Set<string>();
  const flatBoard = state.board.flat();
  const officers = new Set(state.uniformedOfficers || []);
  const checked = new Set<string>();
  for (const entry of state.log) {
    if (entry.includes("применил быструю маскировку")) checked.clear();
    const miss = entry.match(/^Ложная проверка: (.+) не грабитель\.$/);
    if (miss) checked.add(miss[1]);
  }

  for (const c of flatBoard) {
    if (!c.isAlive) continue;
    if (c.id === state.detectiveSecretId) continue;
    if (c.isExonerated || checked.has(c.name) || officers.has(c.id)) continue;
    candidates.add(c.id);
  }

  return candidates;
}

export function getThiefAIMove(state: GameState): GameState {
  if (state.winner) return state;

  const neighbors = getAdjacentCharacters(state.board, state.killerSecretId);
  const unrobbedNeighbors = neighbors.filter((c) => c.isAlive && !c.isRobbed);

  // 1. ПРИОРИТЕТ ОГРАБЛЕНИЯ
  if (unrobbedNeighbors.length > 0) {
    const target = unrobbedNeighbors[0];
    return robNeighbor(state, target.id);
  }

  // Если все соседи ограблены, а сам вор ещё не ограблен — грабит самого себя
  const flatBoard = state.board.flat();
  const selfChar = flatBoard.find((c) => c.id === state.killerSecretId);
  if (selfChar && selfChar.isAlive && !selfChar.isRobbed) {
    return robNeighbor(state, selfChar.id);
  }

  // 2. МАСКИРОВКА ПРИ УГРОЗЕ АРЕСТА
  const inArrestRange = (board: Character[][], id: string) =>
    isPoliceAccuseTargetInRange(board, state.mode, state.detectiveSecretId, state.uniformedOfficers, id);

  if (inArrestRange(state.board, state.killerSecretId)) {
    const livingIds = new Set(flatBoard.filter((c) => c.isAlive).map((c) => c.id));
    const maskId = state.killerHand?.find((id) =>
      id !== state.killerSecretId && id !== state.detectiveSecretId &&
      !state.uniformedOfficers?.includes(id) &&
      livingIds.has(id) &&
      !inArrestRange(state.board, id),
    );
    if (maskId && state.evidenceDeck.length) return fastDisguise(state, maskId);
  }

  // 3. ТАКТИЧЕСКИЙ СДВИГ ВОРА
  const validShifts = getAllValidShifts(
    state.board,
    state.lastShift,
    state.blockedShift,
  );

  if (validShifts.length > 0) {
    let bestShift: ValidShift = validShifts[0];
    let bestScore = -Infinity;

    for (const shift of validShifts) {
      const simBoard = shiftBoard(
        state.board,
        shift.type,
        shift.index,
        shift.direction,
      );
      let score = 0;

      const simThiefCoords = getCharacterCoords(simBoard, state.killerSecretId);
      const simDetCoords = getCharacterCoords(simBoard, state.detectiveSecretId);
      const simNeighbors = getAdjacentCharacters(simBoard, state.killerSecretId);

      // А. Наличие неограбленных целей на следующий ход
      const simUnrobbedCount = simNeighbors.filter((c) => c.isAlive && !c.isRobbed).length;
      score += simUnrobbedCount * 30;

      // Б. Уклонение от зоны полиции
      if (inArrestRange(simBoard, state.killerSecretId)) {
        score -= 300; // Безопасный сдвиг важнее числа доступных монет.
      } else {
        const detDist = getChebyshevDist(simThiefCoords, simDetCoords);
        score += Math.min(detDist, 4) * 10;
      }

      score += getAntiOscillationPenalty(state.log, shift);
      score += Math.random() * 12;

      if (score > bestScore) {
        bestScore = score;
        bestShift = shift;
      }
    }

    const newBoard = shiftBoard(
      state.board,
      bestShift.type,
      bestShift.index,
      bestShift.direction,
    );

    return {
      ...state,
      board: newBoard,
      currentTurn: "DETECTIVE",
      lastShift: bestShift,
      blockedShift: null,
      ...EMPTY_INTERROGATION,
      log: [
        ...state.log,
        `Вор сдвинул ${formatShiftTarget(bestShift)}.`,
      ],
    };
  }

  return {
    ...state,
    currentTurn: "DETECTIVE",
    blockedShift: null,
    ...EMPTY_INTERROGATION,
    log: [...state.log, "Вор затаился и пропустил ход."],
  };
}

export function getPoliceAIMove(state: GameState): GameState {
  if (state.winner) return state;

  const candidates = getThiefCandidates(state);
  const getSuspectsInRange = (board: Character[][]) =>
    getPoliceReachableNeighborIds(board, state.mode, state.detectiveSecretId, state.uniformedOfficers)
      .filter((id) => candidates.has(id));
  const suspectsInZone = getSuspectsInRange(state.board);

  // 1. АРЕСТ ВОРА
  // Арестуем при высокой дедуктивной уверенности или критическом запасе монет вора
  const thiefCoins = state.trophiesKiller ?? 0;
  const isEmergency = thiefCoins >= 4; // Вор на грани победы

  if ((suspectsInZone.length === 1 && candidates.size <= 4) || (isEmergency && suspectsInZone.length > 0)) {
    const resultState = accuseCharacter(state, suspectsInZone[0]);
    if (resultState !== state) {
      return {
        ...resultState,
        currentTurn: "KILLER",
      };
    }
  }

  // 2. ПРИСЯГА НОВОГО ПАТРУЛЬНОГО ОФИЦЕРА
  if (
    state.uniformedOfficers &&
    state.uniformedOfficers.length > 0 &&
    thiefCoins + 1 < GAME_RULES.THIEF_HUNT.TROPHIES_REQUIRED &&
    state.evidenceDeck.length > 0 &&
    (state.uniformedOfficers.length < 2 || Math.random() < 0.4)
  ) {
    const officerId = state.uniformedOfficers[0];
    const resultState = swearInOfficer(state, officerId);
    if (resultState !== state) {
      return {
        ...resultState,
        currentTurn: "KILLER",
      };
    }
  }

  // 3. ТАКТИЧЕСКИЙ СДВИГ ПОЛИЦИИ (Стягивание кольца оцепления)
  const validShifts = getAllValidShifts(
    state.board,
    state.lastShift,
    state.blockedShift,
  );

  if (validShifts.length > 0) {
    let bestShift: ValidShift = validShifts[0];
    let bestScore = -Infinity;

    for (const shift of validShifts) {
      const simBoard = shiftBoard(
        state.board,
        shift.type,
        shift.index,
        shift.direction,
      );
      let score = 0;

      const simDetCoords = getCharacterCoords(simBoard, state.detectiveSecretId);
      score += getSuspectsInRange(simBoard).length * 25;

      // Стягивание к центру подозреваемых
      let avgDist = 0;
      let count = 0;
      for (const candId of candidates) {
        const cCoords = getCharacterCoords(simBoard, candId);
        if (cCoords && simDetCoords) {
          avgDist += getChebyshevDist(simDetCoords, cCoords);
          count++;
        }
      }
      if (count > 0) {
        score += (5 - avgDist / count) * 6;
      }

      score += getAntiOscillationPenalty(state.log, shift);
      score += Math.random() * 12;

      if (score > bestScore) {
        bestScore = score;
        bestShift = shift;
      }
    }

    const newBoard = shiftBoard(
      state.board,
      bestShift.type,
      bestShift.index,
      bestShift.direction,
    );

    return {
      ...state,
      board: newBoard,
      currentTurn: "KILLER",
      lastShift: bestShift,
      blockedShift: null,
      ...EMPTY_INTERROGATION,
      log: [
        ...state.log,
        `Полиция сдвинула ${formatShiftTarget(bestShift)}.`,
      ],
    };
  }

  return {
    ...state,
    currentTurn: "KILLER",
    blockedShift: null,
    ...EMPTY_INTERROGATION,
    log: [...state.log, "Полиция пропустила ход."],
  };
}
