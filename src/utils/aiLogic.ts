import { dailySeed, mulberry32 } from "./dailyCase";
import { finalizeTurn } from "./gameReducer";
import type { GameState } from "../types/game";
import { getDuelAIMove } from "./aiLogic/duel";
import { getDetectiveAIMove, getKillerAIMove } from "./aiLogic/maniac";
import { getSecretServiceAIMove } from "./aiLogic/secretService";
import { getPoliceAIMove, getThiefAIMove } from "./aiLogic/thief";

export { type ValidShift, getAllValidShifts } from "./aiLogic/shared";
export {
  getManiacCandidates,
  getKillerAIMove,
  getDetectiveAIMove,
} from "./aiLogic/maniac";
export {
  getThiefCandidates,
  getThiefAIMove,
  getPoliceAIMove,
} from "./aiLogic/thief";
export {
  getSecretServiceEnemyCandidates,
  getSecretServiceAIMove,
} from "./aiLogic/secretService";
export { getDuelAIMove } from "./aiLogic/duel";

export function calculateNextAIMove(state: GameState): GameState {
  const next = chooseMove(state);
  const shifted = next.lastShift && next.lastShift !== state.lastShift;
  return finalizeTurn(state, next, shifted ? "SHIFT_BOARD" : "AI_MOVE");
}

function chooseMove(state: GameState): GameState {
  if (state.winner) return state;

  if (state.mode === "LINE_UP") {
    return getDuelAIMove(state);
  }
  if (state.mode === "SECRET_SERVICE") {
    return getSecretServiceAIMove(state);
  }
  if (state.mode === "THIEF_HUNT") {
    return state.currentTurn === "KILLER"
      ? getThiefAIMove(state)
      : getPoliceAIMove(state);
  }
  if (state.currentTurn === "KILLER") {
    const random = state.dailyCaseDate && state.opponent === "AI"
      ? mulberry32(dailySeed(state.dailyCaseDate) + (state.turnCount ?? 0) + 1)
      : Math.random;
    return getKillerAIMove(state, random);
  }
  return getDetectiveAIMove(state);
}
