import { BOARD_GRID_SIZE, matchesActionMode } from "../constants/gameRules";
import type { GameModeType, GameState, Role } from "../types/game";
import {
  canCleanup,
  areAdjacent,
  isOppositeShift,
  isPoliceAccuseTargetInRange,
  resolveSpyActorSecretId,
} from "../utils/gameLogic";
import { SECRET_SERVICE_FORBIDDEN_ACTIONS } from "../utils/gameReducer";
import type { PlayerInfo, ServerRoomState } from "./index";

/**
 * Системные и читерские экшены, которые клиент никогда не имеет права
 * отправлять напрямую через WebSocket (таймеры, рестарт, генерация доски, банк).
 */
export const PROHIBITED_ACTIONS = new Set<string>([
  "MATCH_STARTED",
  "RESTART_GAME",
  "SET_MATCH_POT",
  "RESTART_DUEL",
  "RESOLVE_DUEL_TIE_BREAK",
  "START_GAME",
  "TURN_TIMEOUT",
  "TIMEOUT_PASS",
  "DUEL_TIMEOUT_PASS",
  "END_TURN",
]);

/**
 * Проверяет, допустимо ли действие в текущем режиме комнаты.
 * Используется серверным guard-ом, чтобы клиент не мог применить
 * действие чужого режима и смутировать состояние комнаты.
 */
export function isActionAllowedForMode(mode: GameModeType, actionType: string): boolean {
  if (mode === "LINE_UP") {
    return ["DUEL_ASK_QUESTION", "ASK_QUESTION", "DUEL_ACCUSE", "ACCUSE", "ARREST"].includes(actionType);
  }
  if (mode === "SECRET_SERVICE" && SECRET_SERVICE_FORBIDDEN_ACTIONS.has(actionType)) return false;
  return matchesActionMode(mode, actionType);
}

const ROLE_RESTRICTED_ACTIONS = new Map<string, Role>([
  ["KILL_CHARACTER", "KILLER"],
  ["TARGET_KILL", "KILLER"],
  ["ROB_NEIGHBOR", "KILLER"],
  ["ROB", "KILLER"],
  ["STEAL", "KILLER"],
  ["DISGUISE", "KILLER"],
  ["FAST_DISGUISE", "KILLER"],
  ["ESCAPE_MANIAC", "KILLER"],
  ["CLEANUP", "KILLER"],
  ["EXONERATE", "DETECTIVE"],
  ["ACCUSE", "DETECTIVE"],
  ["ARREST", "DETECTIVE"],
  ["SWEAR_IN_OFFICER", "DETECTIVE"],
  ["SET_INSPECTOR_ROLE", "DETECTIVE"],
]);

type IncomingAction = { type: string; payload?: Record<string, unknown> };
type ValidationResult = { valid: boolean; reason?: string; warning?: string };

function validateTurnOwnership(
  game: GameState,
  mode: GameModeType,
  player: PlayerInfo,
  playerIndex: number,
): ValidationResult {
  if (mode === "SECRET_SERVICE") {
    const activeSpyIndex = game.activeSpyIndex ?? 0;
    const isTurnValid = playerIndex !== -1
      ? activeSpyIndex === playerIndex
      : (player.isHost ? activeSpyIndex === 0 : activeSpyIndex === 1);
    if (!isTurnValid) {
      return {
        valid: false,
        reason: "NOT_YOUR_TURN",
        warning: `Move rejected: wrong turn in SECRET_SERVICE. Player isHost: ${player.isHost}, activeSpyIndex: ${activeSpyIndex}`,
      };
    }
  } else {
    const currentTurn = game.currentTurn;
    if (player.role !== currentTurn) {
      return {
        valid: false,
        reason: "NOT_YOUR_TURN",
        warning: `Move rejected: wrong turn. Player role: ${player.role}, currentTurn: ${currentTurn}`,
      };
    }
  }
  return { valid: true };
}

function validateShiftAction(game: GameState, action: IncomingAction): ValidationResult {
  const payload = action.payload || {};
  const { shiftType, index, direction } = payload;
  if (shiftType !== "ROW" && shiftType !== "COL") {
    return { valid: false, reason: "INVALID_SHIFT_TYPE" };
  }
  const boardSize = game.board?.length || BOARD_GRID_SIZE;
  if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= boardSize) {
    return { valid: false, reason: "INDEX_OUT_OF_BOUNDS" };
  }
  if (direction !== "FORWARD" && direction !== "BACKWARD") {
    return { valid: false, reason: "INVALID_DIRECTION" };
  }
  if (game.lastShift && isOppositeShift(game.lastShift, shiftType, index, direction)) {
    return { valid: false, reason: "OPPOSITE_SHIFT_BLOCKED" };
  }
  return { valid: true };
}

function validateTargetExists(game: GameState, action: IncomingAction, targetId: string): ValidationResult {
  const allChars = game.board?.flat() || [];
  const targetChar = allChars.find((c) => c.id === targetId);
  if (!targetChar) {
    return { valid: false, reason: "TARGET_NOT_FOUND" };
  }

  if (
    action.type === "KILL_CHARACTER" ||
    action.type === "TARGET_KILL" ||
    action.type === "INTERROGATE" ||
    action.type === "EXONERATE" ||
    action.type === "ACCUSE" ||
    action.type === "ARREST" ||
    action.type === "STEAL" ||
    action.type === "ROB_NEIGHBOR" ||
    action.type === "ROB" ||
    action.type === "CAPTURE_SPY"
  ) {
    if (!targetChar.isAlive) {
      return { valid: false, reason: "TARGET_ALREADY_DEAD" };
    }
  }

  if (
    action.type === "STEAL" ||
    action.type === "ROB_NEIGHBOR" ||
    action.type === "ROB" ||
    action.type === "CAPTURE_SPY"
  ) {
    if (targetChar.isRobbed) {
      return { valid: false, reason: "TARGET_ALREADY_ROBBED" };
    }
  }
  return { valid: true };
}

function validateSpatialRange(
  game: GameState,
  mode: GameModeType,
  action: IncomingAction,
  targetId: string,
): ValidationResult {
  // Серверная проверка радиуса 3x3 для пространственных действий.
  // Зеркалирует правила gameLogic: соседство по Чебышёву, без замыкания тором.
  const board = game.board;
  let allowed = true;

  if (action.type === "KILL_CHARACTER" || action.type === "TARGET_KILL") {
    allowed = areAdjacent(board, game.killerSecretId, targetId);
  } else if (
    action.type === "ROB_NEIGHBOR" ||
    action.type === "ROB" ||
    action.type === "STEAL"
  ) {
    allowed =
      areAdjacent(board, game.killerSecretId, targetId) ||
      targetId === game.killerSecretId;
  } else if (action.type === "ACCUSE" || action.type === "ARREST") {
    const activeMode = game.mode || mode;
    allowed = activeMode === "LINE_UP"
      ? true
      : isPoliceAccuseTargetInRange(
          board,
          activeMode,
          game.detectiveSecretId,
          game.uniformedOfficers,
          targetId,
        );
  } else if (action.type === "CAPTURE_SPY") {
    const actorSecretId = resolveSpyActorSecretId(game);
    allowed =
      targetId !== actorSecretId &&
      areAdjacent(board, actorSecretId, targetId);
  } else if (action.type === "INTERROGATE") {
    const actorSecretId = resolveSpyActorSecretId(game);
    allowed =
      areAdjacent(board, actorSecretId, targetId) ||
      targetId === actorSecretId;
  }
  // EXONERATE (цель из detectiveHand), LINE_UP (DUEL_*) и прочие
  // не пространственные действия радиус не проверяют.

  if (!allowed) {
    return { valid: false, reason: "TARGET_NOT_IN_RADIUS" };
  }
  return { valid: true };
}

export function validateAction(
  state: ServerRoomState,
  action: IncomingAction,
  player: PlayerInfo | null,
  playerIndex: number,
): ValidationResult {
  if (!state.gameState) {
    return { valid: false, reason: "GAME_NOT_FOUND" };
  }
  if (state.gameState.winner) {
    return { valid: false, reason: "GAME_ALREADY_FINISHED" };
  }
  if (PROHIBITED_ACTIONS.has(action?.type)) {
    return { valid: false, reason: "PROHIBITED_ACTION" };
  }

  const game = state.gameState;
  const isSoloTvPassAndPlay = state.isPassAndPlay === true;
  if (!isSoloTvPassAndPlay && player) {
    const turn = validateTurnOwnership(game, state.mode, player, playerIndex);
    if (!turn.valid) return turn;
  }

  if (!isActionAllowedForMode(state.mode, action.type)) {
    return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
  }
  if (action.type === "SHIFT_BOARD") return validateShiftAction(game, action);

  // В SECRET_SERVICE очередь уже проверена по номеру места активного агента.
  // Зачистка доступна обоим агентам, когда им принадлежит ход.
  if (!isSoloTvPassAndPlay && player && state.mode !== "LINE_UP" &&
      !(state.mode === "SECRET_SERVICE" && action.type === "CLEANUP")) {
    const requiredRole = ROLE_RESTRICTED_ACTIONS.get(action.type);
    if (requiredRole && player.role !== requiredRole) {
      return { valid: false, reason: "INVALID_ACTION_FOR_ROLE" };
    }
  }

  if (action.type === "CLEANUP" && !canCleanup(game)) {
    return { valid: false, reason: "CLEANUP_UNAVAILABLE" };
  }

  if (action.type === "INTERROGATE" && (typeof action.payload?.targetId !== "string" || !action.payload.targetId)) {
    return { valid: false, reason: "TARGET_NOT_FOUND" };
  }
  if (action.type === "SET_INSPECTOR_ROLE") {
    const chosenId = action.payload?.chosenId;
    return typeof chosenId === "string" && game.inspectorChoices?.includes(chosenId)
      ? { valid: true }
      : { valid: false, reason: "INVALID_INSPECTOR_CHOICE" };
  }
  if (action.type === "EXONERATE") {
    const id = action.payload?.targetId;
    if (typeof id !== "string" || !game.detectiveHand?.includes(id)) {
      return { valid: false, reason: "TARGET_NOT_IN_HAND" };
    }
  }

  const targetId = action.payload?.targetId || action.payload?.targetCardId;
  if (!targetId || typeof targetId !== "string") return { valid: true };

  const target = validateTargetExists(game, action, targetId);
  if (!target.valid) return target;
  return validateSpatialRange(game, state.mode, action, targetId);
}
