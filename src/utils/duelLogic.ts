import { DUEL_CHARACTERS } from "../constants/duelCharacters";
import { DUEL_QUESTIONS } from "../constants/duelQuestions";
import { DUEL_MATCH_LIMIT_SECONDS, GAME_RULES, TURN_TIME_LIMIT_SECONDS } from "../constants/gameRules";
import type { DuelCharacter, DuelHistoryEntry, DuelAccusationRecord, DuelAction } from "../types/duel";
import type { Role } from "../types/game";

export interface DuelState {
  board: DuelCharacter[];
  killerSecretId: string;
  detectiveSecretId: string;
  currentTurn: Role;
  turnTimeRemaining: number;
  matchTimeRemaining: number; // 480 сек (8 минут)
  penalties: Record<Role, number>;
  accusedTargets: Record<Role, string[]>;
  accusationHistory: DuelAccusationRecord[];
  maxAccusations: number;
  history: DuelHistoryEntry[];
  winner: Role | "DRAW" | null;
  winReason?: "ACCUSATION" | "ACCUSATIONS_EXHAUSTED" | "TIE_BREAK_PENALTIES" | "TIE_BREAK_CANDIDATES" | "TIE_BREAK_DRAW";
}

function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createInitialDuelState(): DuelState {
  const clonedCharacters = DUEL_CHARACTERS.map((c) => ({
    ...c,
    attributes: { ...c.attributes },
  }));
  const shuffled = shuffleArray(clonedCharacters);
  const detectiveSecretId = shuffled[0].id;
  const killerSecretId = shuffled[1].id;

  return {
    board: clonedCharacters,
    killerSecretId,
    detectiveSecretId,
    currentTurn: "DETECTIVE",
    turnTimeRemaining: TURN_TIME_LIMIT_SECONDS,
    matchTimeRemaining: DUEL_MATCH_LIMIT_SECONDS,
    penalties: { DETECTIVE: 0, KILLER: 0 },
    accusedTargets: { DETECTIVE: [], KILLER: [] },
    accusationHistory: [],
    maxAccusations: GAME_RULES.LINE_UP.MAX_ACCUSATIONS,
    history: [],
    winner: null,
  };
}

export function filterCandidates(
  allCharacters: DuelCharacter[],
  history: DuelHistoryEntry[],
  forRole: Role,
  accused: readonly string[] = []
): DuelCharacter[] {
  // Фильтруем персонажей по ответам соперника на вопросы, заданные игроком forRole
  const roleQuestions = history.filter((h) => h.askerRole === forRole);

  return allCharacters.filter((char) => {
    return !accused.includes(char.id) && roleQuestions.every((entry) => {
      const q = DUEL_QUESTIONS.find((item) => item.id === entry.questionId);
      if (!q) return true;
      return q.check(char.attributes) === entry.answer;
    });
  });
}

export function askDuelQuestion(state: DuelState, questionId: string): DuelState {
  if (state.winner) return state;
  if (state.history.some(entry => entry.askerRole === state.currentTurn && entry.questionId === questionId)) return state;
  const question = DUEL_QUESTIONS.find((q) => q.id === questionId);
  if (!question) return state;

  // Вопрос задается оппоненту: проверяется секретная личность противника
  const targetSecretId = state.currentTurn === "DETECTIVE" ? state.killerSecretId : state.detectiveSecretId;
  const targetChar = state.board.find((c) => c.id === targetSecretId);
  if (!targetChar) return state;

  const answer = question.check(targetChar.attributes);
  const entry: DuelHistoryEntry = {
    id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    askerRole: state.currentTurn,
    questionId: question.id,
    questionText: question.text,
    answer,
    timestamp: Date.now(),
  };

  const nextTurn: Role = state.currentTurn === "DETECTIVE" ? "KILLER" : "DETECTIVE";

  return {
    ...state,
    history: [...state.history, entry],
    currentTurn: nextTurn,
    turnTimeRemaining: TURN_TIME_LIMIT_SECONDS,
  };
}

export function accuseDuelTarget(state: DuelState, targetId: string): DuelState {
  if (state.winner) return state;
  const currentRole = state.currentTurn;
  const maxAcc = state.maxAccusations ?? GAME_RULES.LINE_UP.MAX_ACCUSATIONS;
  const currentAccused = state.accusedTargets[currentRole] || [];

  if (currentAccused.includes(targetId)) return state; // Повторное обвинение запрещено
  if (currentAccused.length >= maxAcc) return state; // Лимит попыток исчерпан

  const targetChar = state.board.find((c) => c.id === targetId);
  if (!targetChar) return state;
  const targetName = targetChar.name;
  const targetSecretId = currentRole === "DETECTIVE" ? state.killerSecretId : state.detectiveSecretId;
  const isHit = targetId === targetSecretId;

  const record: DuelAccusationRecord = {
    id: `accuse_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    accuserRole: currentRole,
    targetId,
    targetName,
    isHit,
    timestamp: Date.now(),
  };

  const nextAccused = [...currentAccused, targetId];
  const nextAccusationHistory = [...(state.accusationHistory || []), record];

  if (isHit) {
    // Точное обвинение немедленно завершает партию победой
    return {
      ...state,
      accusedTargets: {
        ...state.accusedTargets,
        [currentRole]: nextAccused,
      },
      accusationHistory: nextAccusationHistory,
      winner: currentRole,
      winReason: "ACCUSATION",
    };
  }

  // Ошибочное обвинение: +1 штраф, фиксация цели
  const nextPenalties = {
    ...state.penalties,
    [currentRole]: state.penalties[currentRole] + 1,
  };
  const opponentRole: Role = currentRole === "DETECTIVE" ? "KILLER" : "DETECTIVE";

  // Если лимит исчерпан и цель не найдена -> немедленная победа оппонента (подозреваемого)
  if (nextAccused.length >= maxAcc) {
    return {
      ...state,
      penalties: nextPenalties,
      accusedTargets: {
        ...state.accusedTargets,
        [currentRole]: nextAccused,
      },
      accusationHistory: nextAccusationHistory,
      winner: opponentRole,
      winReason: "ACCUSATIONS_EXHAUSTED",
    };
  }

  // Переход хода
  return {
    ...state,
    penalties: nextPenalties,
    accusedTargets: {
      ...state.accusedTargets,
      [currentRole]: nextAccused,
    },
    accusationHistory: nextAccusationHistory,
    currentTurn: opponentRole,
    turnTimeRemaining: TURN_TIME_LIMIT_SECONDS,
  };
}

export function resolveDuelTieBreak(state: DuelState): DuelState {
  if (state.winner) return state;

  // 1. Сравнение штрафных очков (меньше = победа)
  if (state.penalties.DETECTIVE < state.penalties.KILLER) {
    return { ...state, winner: "DETECTIVE", winReason: "TIE_BREAK_PENALTIES" };
  }
  if (state.penalties.KILLER < state.penalties.DETECTIVE) {
    return { ...state, winner: "KILLER", winReason: "TIE_BREAK_PENALTIES" };
  }

  // 2. Сравнение оставшихся кандидатов (меньше кандидатов = больше исключено = победа)
  const detCandidates = filterCandidates(state.board, state.history, "DETECTIVE", state.accusedTargets.DETECTIVE).length;
  const kilCandidates = filterCandidates(state.board, state.history, "KILLER", state.accusedTargets.KILLER).length;

  if (detCandidates < kilCandidates) {
    return { ...state, winner: "DETECTIVE", winReason: "TIE_BREAK_CANDIDATES" };
  }
  if (kilCandidates < detCandidates) {
    return { ...state, winner: "KILLER", winReason: "TIE_BREAK_CANDIDATES" };
  }

  // 3. Полное равенство
  return { ...state, winner: "DRAW", winReason: "TIE_BREAK_DRAW" };
}

export function duelReducer(state: DuelState, action: DuelAction): DuelState {
  switch (action.type) {
    case "ASK_QUESTION":
      return askDuelQuestion(state, action.payload.questionId);

    case "ACCUSE":
      return accuseDuelTarget(state, action.payload.targetId);

    case "TICK_TIMER": {
      if (state.winner) return state;

      const nextMatchTime = Math.max(0, state.matchTimeRemaining - 1);
      const nextTurnTime = state.turnTimeRemaining - 1;

      if (nextMatchTime <= 0) {
        return resolveDuelTieBreak({
          ...state,
          matchTimeRemaining: 0,
          turnTimeRemaining: Math.max(0, nextTurnTime),
        });
      }

      if (nextTurnTime <= 0) {
        const nextTurn: Role = state.currentTurn === "DETECTIVE" ? "KILLER" : "DETECTIVE";
        return {
          ...state,
          matchTimeRemaining: nextMatchTime,
          currentTurn: nextTurn,
          turnTimeRemaining: TURN_TIME_LIMIT_SECONDS,
        };
      }

      return {
        ...state,
        matchTimeRemaining: nextMatchTime,
        turnTimeRemaining: nextTurnTime,
      };
    }

    case "TIMEOUT_PASS": {
      if (state.winner) return state;
      const nextTurn: Role = state.currentTurn === "DETECTIVE" ? "KILLER" : "DETECTIVE";
      return {
        ...state,
        currentTurn: nextTurn,
        turnTimeRemaining: TURN_TIME_LIMIT_SECONDS,
      };
    }

    case "RESTART_DUEL": {
      const initial = createInitialDuelState();
      if (action.payload?.nextStarter) {
        return {
          ...initial,
          currentTurn: action.payload.nextStarter,
        };
      }
      return initial;
    }

    default:
      return state;
  }
}
