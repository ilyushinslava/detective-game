import type { GameState } from "../../types/game";
import {
  getAdjacentCharacters,
  getCharacterCoords,
  killCharacter,
  accuseCharacter,
  exonerateFromHand,
  EMPTY_INTERROGATION,
  shiftBoard,
  areAdjacent,
} from "../gameLogic";
import { getDuelAIMove } from "./duel";
import {
  type ValidShift,
  getAllValidShifts,
  getChebyshevDist,
  formatShiftTarget,
  getAntiOscillationPenalty,
} from "./shared";

/**
 * Дедукция оперативника в MANIAC_VS_OPERATIVE:
 * Вычисляет список всех живых персонажей, которые потенциально могут быть маньяком.
 */
export function getManiacCandidates(state: GameState): Set<string> {
  const candidates = new Set<string>();
  const flatBoard = state.board.flat();
  const detHand = new Set(state.detectiveHand || []);

  for (const c of flatBoard) {
    if (!c.isAlive) continue;
    if (c.isExonerated) continue;
    if (c.id === state.detectiveSecretId) continue;
    if (detHand.has(c.id)) continue;
    candidates.add(c.id);
  }

  return candidates;
}

export function getKillerAIMove(state: GameState, random = Math.random): GameState {
  if (state.mode === "LINE_UP") return getDuelAIMove(state);
  if (state.winner) return state;

  const killerNeighbors = getAdjacentCharacters(
    state.board,
    state.killerSecretId,
  );

  // 1. ПРИОРИТЕТ АТАКИ (Летальный удар)
  if (state.mode === "MANIAC_VS_OPERATIVE") {
    // Если детектив оказался в соседях — решающий удар (мгновенная победа)
    const detectiveTarget = killerNeighbors.find(
      (c) => c.isAlive && c.id === state.detectiveSecretId,
    );
    if (detectiveTarget) {
      return killCharacter(state, detectiveTarget.id);
    }

    // Если текущая жертва в соседях — ликвидируем по контракту
    const currentVictimId = state.victimList?.[0];
    const victimTarget = killerNeighbors.find(
      (c) => c.isAlive && c.id === currentVictimId,
    );
    if (victimTarget) {
      return killCharacter(state, victimTarget.id);
    }
  }

  // 2. ТАКТИЧЕСКИЙ СДВИГ МАНЬЯКА (Позиционная оценка на 1-2 хода вперёд)
  const validShifts = getAllValidShifts(
    state.board,
    state.lastShift,
    state.blockedShift,
  );

  if (validShifts.length > 0) {
    const targetVictimId = state.victimList?.[0];
    const currentKillerCoords = getCharacterCoords(state.board, state.killerSecretId);
    const currentVictimCoords = targetVictimId ? getCharacterCoords(state.board, targetVictimId) : null;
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

      const simKillerCoords = getCharacterCoords(simBoard, state.killerSecretId);
      const simDetCoords = getCharacterCoords(simBoard, state.detectiveSecretId);

      // А. Сближение с целью контракта
      if (targetVictimId && currentKillerCoords && currentVictimCoords) {
        const simVictimCoords = getCharacterCoords(simBoard, targetVictimId);
        if (areAdjacent(simBoard, state.killerSecretId, targetVictimId)) {
          // Сдвиг ставит жертву в упор: на следующем ходу гарантированное убийство!
          score += 200;
        } else {
          const distBefore = getChebyshevDist(currentKillerCoords, currentVictimCoords);
          const distAfter = getChebyshevDist(simKillerCoords, simVictimCoords);
          const delta = distBefore - distAfter;
          score += delta * 50;
          score += (5 - distAfter) * 15;
        }
      }

      // Б. Взаимодействие с детективом
      if (simDetCoords && simKillerCoords) {
        const detDist = getChebyshevDist(simKillerCoords, simDetCoords);
        if (state.mode === "MANIAC_VS_OPERATIVE") {
          // В дуэли маньяк знает детектива в лицо. Если маньяк может оказаться рядом,
          // он может нанести летальный удар.
          if (detDist <= 1) {
            // Если у маньяка мало ходов до победы или затяжная партия - агрессивная атака детектива
            score += 120;
          }
        } else {
          if (detDist <= 1) {
            score -= 20;
          } else {
            score += 5;
          }
        }
      }

      score += getAntiOscillationPenalty(state.log, shift);

      // Небольшой стохастический вес для непредсказуемости и разрыва детерминированных циклов
      score += random() * 12;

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
      ...EMPTY_INTERROGATION,
      log: [
        ...state.log,
        `Бот сдвинул ${formatShiftTarget(bestShift)}.`,
      ],
    };
  }

  // Фолбэк передачи хода
  return {
    ...state,
    currentTurn: "DETECTIVE",
    ...EMPTY_INTERROGATION,
    log: [...state.log, "Бот-преступник пропустил ход."],
  };
}

export function getDetectiveAIMove(state: GameState): GameState {
  if (state.mode === "LINE_UP") return getDuelAIMove(state);
  if (state.winner) return state;

  const candidates = getManiacCandidates(state);
  const detectiveNeighbors = getAdjacentCharacters(
    state.board,
    state.detectiveSecretId,
  );

  // Кандидаты в маньяки в зоне досягаемости ареста
  const reachableCandidates = detectiveNeighbors.filter((c) => candidates.has(c.id));

  // 1. ВЫВЕРЕННЫЙ ТАЙМИНГ АРЕСТА
  // Арестуем строго тогда, когда:
  // - Среди соседей ровно 1 кандидат, и общий круг подозреваемых сузился до <= 3, ИЛИ
  // - Жертв осталось всего 1 (маньяк на грани победы, риск необходим), ИЛИ
  // - Круг кандидатов сократился (<= 6) или партия затянулась (> 15 записей в протоколе)
  const isEndgameThreat = (state.victimList?.length ?? 3) <= 1;
  const isHighConfidence = reachableCandidates.length === 1 && candidates.size <= 3;
  const isSoleSurvivor = candidates.size === 1 && reachableCandidates.length === 1;
  const isStalemateOrTight = candidates.size <= 6 || state.log.length > 10;
  const isOvertimeForced = state.log.length > 25 && reachableCandidates.length > 0;

  if (
    isSoleSurvivor ||
    isHighConfidence ||
    isOvertimeForced ||
    (isEndgameThreat && reachableCandidates.length > 0) ||
    (isStalemateOrTight && reachableCandidates.length > 0 && Math.random() < 0.75)
  ) {
    const target = reachableCandidates[0];
    return accuseCharacter(state, target.id);
  }

  // 2. ОПРАВДАНИЕ ИЗ РУКИ (Сужение круга алиби)
  if (state.detectiveHand && state.detectiveHand.length > 0) {
    const flatBoard = state.board.flat();
    const cardToExonerate = state.detectiveHand.find((id) => {
      const c = flatBoard.find((ch) => ch.id === id);
      return c && c.isAlive && !c.isExonerated;
    });
    if (cardToExonerate) {
      return exonerateFromHand(state, cardToExonerate);
    }
  }

  // 3. ТАКТИЧЕСКИЙ СДВИГ ОПЕРАТИВНИКА
  const validShifts = getAllValidShifts(
    state.board,
    state.lastShift,
    state.blockedShift,
  );

  if (validShifts.length > 0) {
    const targetVictimId = state.victimList?.[0];
    const currentDetCoords = getCharacterCoords(state.board, state.detectiveSecretId);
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
      const simNeighbors = getAdjacentCharacters(simBoard, state.detectiveSecretId);

      // А. Сближение с оставшимися кандидатами в маньяки
      const simReachableCandidates = simNeighbors.filter((c) => candidates.has(c.id));
      if (simReachableCandidates.length > 0) {
        // Если сдвиг выводит на дистанцию ареста к кандидату
        score += 150;
        if (candidates.size <= 4) {
          score += 50; // Чем меньше подозреваемых, тем важнее контакт
        }
      } else if (currentDetCoords) {
        // Оцениваем, насколько сдвиг реально сокращает дистанцию к кандидатам
        let bestDelta = -99;
        let minAfter = 99;
        for (const candId of candidates) {
          const curCand = getCharacterCoords(state.board, candId);
          const simCand = getCharacterCoords(simBoard, candId);
          if (curCand && simCand) {
            const before = getChebyshevDist(currentDetCoords, curCand);
            const after = getChebyshevDist(simDetCoords, simCand);
            const delta = before - after;
            if (delta > bestDelta) bestDelta = delta;
            if (after < minAfter) minAfter = after;
          }
        }
        score += bestDelta * 40;
        score += (5 - minAfter) * 15;
      }

      // Б. Защита текущей жертвы контракта
      if (targetVictimId && candidates.size > 8) {
        const simVictimCoords = getCharacterCoords(simBoard, targetVictimId);
        const distToVictim = getChebyshevDist(simDetCoords, simVictimCoords);
        if (distToVictim <= 1) {
          score += 15;
        }
      }

      score += getAntiOscillationPenalty(state.log, shift);

      // Небольшой стохастический вес для непредсказуемости и разрыва детерминированных циклов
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
      ...EMPTY_INTERROGATION,
      log: [
        ...state.log,
        `Бот сдвинул ${formatShiftTarget(bestShift)}.`,
      ],
    };
  }

  return {
    ...state,
    currentTurn: "KILLER",
    ...EMPTY_INTERROGATION,
    log: [...state.log, "Бот-оперативник пропустил ход."],
  };
}
