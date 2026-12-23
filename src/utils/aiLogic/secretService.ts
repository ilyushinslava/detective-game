import type { GameState } from "../../types/game";
import {
  getAdjacentCharacters,
  getCharacterCoords,
  EMPTY_INTERROGATION,
  shiftBoard,
  spyCatch,
  spyInterrogate,
} from "../gameLogic";
import {
  type ValidShift,
  getAllValidShifts,
  getChebyshevDist,
  formatShiftTarget,
  getAntiOscillationPenalty,
} from "./shared";

/**
 * Дедукция шпионов в SECRET_SERVICE:
 * Вычисляет кандидатов во вражеские шпионы для активного агента.
 */
export function getSecretServiceEnemyCandidates(
  state: GameState,
  activeSpyId: string,
  activeSpySecretId: string,
): Set<string> {
  const candidates = new Set<string>();
  const flatBoard = state.board.flat();

  for (const c of flatBoard) {
    if (!c.isAlive) continue;
    if (c.id === activeSpySecretId) continue;
    candidates.add(c.id);
  }

  // Анализируем исторический протокол допросов и ложных арестов
  // После смены личности прежние исключения и показания устарели.
  for (let i = state.log.length - 1; i >= 0; i--) {
    const entry = state.log[i];
    if (entry.startsWith("Разоблачение!")) break;
    if (entry.includes("Ни один агент не находится рядом")) {
      const match = entry.match(/опросил окружение ([^.]+)\./);
      if (match && match[1]) {
        const targetName = match[1].trim();
        const targetChar = flatBoard.find((c) => c.name === targetName);
        if (targetChar) {
          const neighbors = getAdjacentCharacters(state.board, targetChar.id);
          candidates.delete(targetChar.id);
          for (const n of neighbors) {
            candidates.delete(n.id);
          }
        }
      }
    } else if (entry.includes("объявил подозрение на")) {
      const match = entry.match(/объявил подозрение на ([^.]+)\./);
      if (match && match[1]) {
        const targetName = match[1].trim();
        const targetChar = flatBoard.find((c) => c.name === targetName);
        if (targetChar) {
          candidates.delete(targetChar.id);
        }
      }
    }
  }

  // Если был опрос свидетелей с подтверждением контакта
  if (state.lastSpyInterrogation && state.interrogationRadar) {
    const targetId = state.interrogationRadar.targetId;
    const targetNeighbors = getAdjacentCharacters(state.board, targetId);
    const radarZoneIds = new Set([targetId, ...targetNeighbors.map((n) => n.id)]);

    const raised = state.lastSpyInterrogation.raisedHandsPlayerNames || [];
    const otherSpies = (state.spies || []).filter((s) => s.id !== activeSpyId);
    const hasEnemyInRadar = otherSpies.some((s) => raised.includes(s.name));

    // Если враг точно поднял руку в зоне радара, отдаём высший приоритет кандидатам из этой зоны
    if (hasEnemyInRadar) {
      const refined = new Set<string>();
      for (const id of candidates) {
        if (radarZoneIds.has(id)) {
          refined.add(id);
        }
      }
      if (refined.size > 0) return refined;
    } else if (raised.length === 0) {
      // Ни один шпион не поднял руку: в зоне радара 3х3 вражеских резидентов нет!
      for (const id of radarZoneIds) {
        candidates.delete(id);
      }
    }
  }

  return candidates;
}

export function getSecretServiceAIMove(state: GameState): GameState {
  if (state.winner || !state.spies || state.activeSpyIndex === undefined) {
    return state;
  }

  const activeSpy = state.spies[state.activeSpyIndex];
  if (!activeSpy || !activeSpy.isAI) return state;

  const candidates = getSecretServiceEnemyCandidates(
    state,
    activeSpy.id,
    activeSpy.secretId,
  );

  const neighbors = getAdjacentCharacters(state.board, activeSpy.secretId).filter(
    (c) => c.isAlive,
  );
  const selfChar = state.board
    .flat()
    .find((c) => c.id === activeSpy.secretId && c.isAlive);

  const validTargets = [...neighbors, ...(selfChar ? [selfChar] : [])];
  const reachableCandidates = validTargets.filter((c) => candidates.has(c.id));

  // 1. ЗАДЕРЖАНИЕ ШПИОНА (spyCatch)
  if (reachableCandidates.length > 0 && (candidates.size <= 8 || Math.random() < 0.5)) {
    const target = reachableCandidates[Math.floor(Math.random() * reachableCandidates.length)];
    const resultState = spyCatch(state, target.id);
    if (resultState !== state) return resultState;
  }

  // 2. ОПРОС СВИДЕТЕЛЕЙ (spyInterrogate)
  // Опрашиваем свидетелей с умеренной вероятностью, отдавая приоритет ещё неопрошенным целям
  if (validTargets.length > 0 && Math.random() < 0.35) {
    const unqueried = validTargets.filter(
      (t) => !state.log.some((l) => l.includes(`опросил окружение ${t.name}`)),
    );
    const target = unqueried.length > 0 ? unqueried[0] : validTargets[0];
    const resultState = spyInterrogate(state, target.id);
    if (resultState !== state) return resultState;
  }

  // 3. ТАКТИЧЕСКИЙ СДВИГ ШПИОНА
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

      const simSpyCoords = getCharacterCoords(simBoard, activeSpy.secretId);
      const simNeighbors = getAdjacentCharacters(simBoard, activeSpy.secretId);

      // Контакт с кандидатами во вражеские шпионы
      const simCandidatesCount = simNeighbors.filter((c) => candidates.has(c.id)).length;
      score += simCandidatesCount * 25;

      // Сближение с ближайшим кандидатом
      let minDist = 99;
      for (const candId of candidates) {
        const candCoords = getCharacterCoords(simBoard, candId);
        const d = getChebyshevDist(simSpyCoords, candCoords);
        if (d < minDist) minDist = d;
      }
      score += (5 - minDist) * 10;

      score += getAntiOscillationPenalty(state.log, shift, state.spies?.length || 4);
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
    const nextIndex = (state.activeSpyIndex + 1) % state.spies.length;

    return {
      ...state,
      board: newBoard,
      activeSpyIndex: nextIndex,
      detectiveSecretId: state.spies[nextIndex].secretId,
      lastShift: bestShift,
      ...EMPTY_INTERROGATION,
      log: [
        ...state.log,
        `${activeSpy.name} сдвинул ${formatShiftTarget(bestShift)}.`,
      ],
    };
  }

  // 4. Гарантированный фолбэк передачи хода
  const nextIndex = (state.activeSpyIndex + 1) % state.spies.length;
  return {
    ...state,
    activeSpyIndex: nextIndex,
    detectiveSecretId: state.spies[nextIndex].secretId,
    lastShift: null,
    blockedShift: null,
    ...EMPTY_INTERROGATION,
    log: [...state.log, `${activeSpy.name} пропустил ход.`],
  };
}
