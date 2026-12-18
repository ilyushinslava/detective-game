import type { GameState } from "../../types/game";
import { DUEL_QUESTIONS } from "../../constants/duelQuestions";
import { DUEL_CHARACTERS } from "../../constants/duelCharacters";
import { GAME_RULES } from "../../constants/gameRules";
import { filterCandidates } from "../duelLogic";
import { gameReducer } from "../gameReducer";

export function getDuelAIMove(state: GameState): GameState {
  if (state.winner || state.mode !== "LINE_UP") return state;

  const botRole = state.currentTurn;
  const history = state.duelHistory ?? [];
  const ownSecretId = botRole === "DETECTIVE" ? state.detectiveSecretId : state.killerSecretId;
  const alreadyAccused = state.accusedTargets?.[botRole] ?? [];
  const boardIds = new Set(state.board.flat().map((c) => c.id));
  const candidates = filterCandidates(DUEL_CHARACTERS, history, botRole)
    .filter((c) => c.id !== ownSecretId && boardIds.has(c.id) && !alreadyAccused.includes(c.id));
  const askedQuestionIds = new Set(
    history.filter((entry) => entry.askerRole === botRole).map((entry) => entry.questionId),
  );
  const questions = DUEL_QUESTIONS.filter((q) => !askedQuestionIds.has(q.id));
  const canAccuse = alreadyAccused.length < (state.maxAccusations ?? GAME_RULES.LINE_UP.MAX_ACCUSATIONS);
  if (canAccuse && candidates.length > 0 &&
      (questions.length === 0 || (candidates.length === 1 && Math.random() < 0.85))) {
    const target = candidates[Math.floor(Math.random() * candidates.length)];
    return gameReducer(state, { type: "DUEL_ACCUSE", payload: { targetId: target.id } });
  }

  if (questions.length > 0) {
    const question = questions[Math.floor(Math.random() * questions.length)];
    const next = gameReducer(state, { type: "DUEL_ASK_QUESTION", payload: { questionId: question.id } });
    if (next !== state) return next;
  }

  return {
    ...state,
    currentTurn: botRole === "DETECTIVE" ? "KILLER" : "DETECTIVE",
    log: [...state.log, "Бот пропустил ход."],
  };
}
