import type { GameModeType, GameState, Role } from "../types/game";
import { areAdjacent, isOppositeShift, isPoliceAccuseTargetInRange } from "../utils/gameLogic";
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
 * P0-3: Карта режимных ограничений для игровых действий.
 * Действие, отсутствующее в карте, считается универсальным и разрешено в любом режиме.
 * CLEANUP дополнительно разрешён в SECRET_SERVICE, так как «Зачистка» является
 * штатным действием этого режима (см. getAvailableActionDescriptors).
 */
const MODE_RESTRICTED_ACTIONS: Record<string, GameModeType[]> = {
  DUEL_ASK_QUESTION: ["LINE_UP"],
  DUEL_ACCUSE: ["LINE_UP"],
  ASK_QUESTION: ["LINE_UP"],
  KILL_CHARACTER: ["MANIAC_VS_OPERATIVE"],
  CLEANUP: ["MANIAC_VS_OPERATIVE", "SECRET_SERVICE"],
  SWEAR_IN_OFFICER: ["THIEF_HUNT"],
  SET_INSPECTOR_ROLE: ["MANIAC_VS_OPERATIVE"],
  DISGUISE: ["MANIAC_VS_OPERATIVE"],
};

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
  const allowedModes = MODE_RESTRICTED_ACTIONS[actionType];
  if (!allowedModes) return true;
  return allowedModes.includes(mode);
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

/**
 * Возвращает secretId активного агента SECRET_SERVICE для проверки радиуса 3x3.
 * Точно повторяет fallback из spyCatch/spyInterrogate: если тайная личность
 * отсутствует на доске или мертва — берётся первый живой персонаж.
 */
function resolveSpyActorSecretId(gameState: GameState): string {
  const spies = gameState.spies || [];
  const activeSpyIndex = gameState.activeSpyIndex ?? 0;
  const activeSpy = spies[activeSpyIndex];
  let secretId: string | undefined = activeSpy?.secretId;
  const isOnBoard = secretId
    ? gameState.board.flat().some((c) => c.id === secretId && c.isAlive)
    : false;
  if (!isOnBoard) {
    const firstAlive = gameState.board.flat().find((c) => c.isAlive);
    if (firstAlive) secretId = firstAlive.id;
  }
  return secretId ?? "";
}

export function validateAction(
  state: ServerRoomState,
  action: { type: string; payload?: { [key: string]: unknown } },
  player: PlayerInfo | null,
  playerIndex: number,
): { valid: boolean; reason?: string; warning?: string } {
  if (!state.gameState) {
    return { valid: false, reason: "GAME_NOT_FOUND" };
  }
  if (state.gameState.winner) {
    return { valid: false, reason: "GAME_ALREADY_FINISHED" };
  }
  if (PROHIBITED_ACTIONS.has(action?.type)) {
    return { valid: false, reason: "PROHIBITED_ACTION" };
  }

  const isSoloTvPassAndPlay =
    state.isPassAndPlay === true ||
    (Object.keys(state.players).length === 1 && Object.keys(state.tvDisplays).length > 0);

  // 1. Проверка очередности хода
  if (!isSoloTvPassAndPlay && player) {
    if (state.mode === "SECRET_SERVICE") {
      const activeSpyIndex = state.gameState.activeSpyIndex ?? 0;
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
      const currentTurn = state.gameState.currentTurn;
      if (player.role !== currentTurn) {
        return {
          valid: false,
          reason: "NOT_YOUR_TURN",
          warning: `Move rejected: wrong turn. Player role: ${player.role}, currentTurn: ${currentTurn}`,
        };
      }
    }
  }

  if (!isActionAllowedForMode(state.mode, action.type)) {
    return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
  }

  // 2. Валидация маневра SHIFT_BOARD
  if (action.type === "SHIFT_BOARD") {
    const payload = action.payload || {};
    const { shiftType, index, direction } = payload;
    if (shiftType !== "ROW" && shiftType !== "COL") {
      return { valid: false, reason: "INVALID_SHIFT_TYPE" };
    }
    const boardSize = state.gameState.board?.length || 5;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index >= boardSize) {
      return { valid: false, reason: "INDEX_OUT_OF_BOUNDS" };
    }
    if (direction !== "FORWARD" && direction !== "BACKWARD") {
      return { valid: false, reason: "INVALID_DIRECTION" };
    }
    if (state.gameState.lastShift && isOppositeShift(state.gameState.lastShift, shiftType, index, direction)) {
      return { valid: false, reason: "OPPOSITE_SHIFT_BLOCKED" };
    }
    return { valid: true };
  }

  // 2.1 Валидация действий по режимам игры и защита от читов (P0 Security)
  // В SECRET_SERVICE очередь уже проверена по номеру места активного агента.
  // Зачистка доступна обоим агентам, когда им принадлежит ход.
  if (!isSoloTvPassAndPlay && player && state.mode !== "LINE_UP" &&
      !(state.mode === "SECRET_SERVICE" && action.type === "CLEANUP")) {
    const requiredRole = ROLE_RESTRICTED_ACTIONS.get(action.type);
    if (requiredRole && player.role !== requiredRole) {
      return { valid: false, reason: "INVALID_ACTION_FOR_ROLE" };
    }
  }

  if (action.type === "CAPTURE_SPY" || action.type === "INTERROGATE") {
    if (state.mode !== "SECRET_SERVICE") {
      return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
    }
  }
  if (action.type === "TARGET_KILL") {
    if (state.mode !== "MANIAC_VS_OPERATIVE") {
      return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
    }
  }
  if (action.type === "STEAL" || action.type === "ROB_NEIGHBOR" || action.type === "ROB") {
    if (state.mode !== "THIEF_HUNT") {
      return { valid: false, reason: "INVALID_ACTION_FOR_MODE" };
    }
  }

  // 3. Валидация целевых действий
  const targetId = action.payload?.targetId || action.payload?.targetCardId;
  if (targetId && typeof targetId === "string") {
    const allChars = state.gameState.board?.flat() || [];
    const targetChar = allChars.find((c) => c.id === targetId);
    if (!targetChar) {
      return { valid: false, reason: "TARGET_NOT_FOUND" };
    }

    if (
      action.type === "KILL_CHARACTER" ||
      action.type === "TARGET_KILL" ||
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
  }

  // 4. Серверная проверка радиуса 3x3 для пространственных действий.
  // Зеркалирует правила gameLogic: соседство по Чебышёву, без замыкания тором.
  const spatialTargetId = action.payload?.targetId || action.payload?.targetCardId;
  if (spatialTargetId && typeof spatialTargetId === "string") {
    const board = state.gameState.board;
    let allowed = true;

    if (action.type === "KILL_CHARACTER" || action.type === "TARGET_KILL") {
      allowed = areAdjacent(board, state.gameState.killerSecretId, spatialTargetId);
    } else if (
      action.type === "ROB_NEIGHBOR" ||
      action.type === "ROB" ||
      action.type === "STEAL"
    ) {
      allowed =
        areAdjacent(board, state.gameState.killerSecretId, spatialTargetId) ||
        spatialTargetId === state.gameState.killerSecretId;
    } else if (action.type === "ACCUSE" || action.type === "ARREST") {
      const activeMode = state.gameState.mode || state.mode;
      allowed = isPoliceAccuseTargetInRange(
        board,
        activeMode,
        state.gameState.detectiveSecretId,
        state.gameState.uniformedOfficers,
        spatialTargetId,
      );
    } else if (action.type === "CAPTURE_SPY") {
      const actorSecretId = resolveSpyActorSecretId(state.gameState);
      allowed =
        spatialTargetId !== actorSecretId &&
        areAdjacent(board, actorSecretId, spatialTargetId);
    } else if (action.type === "INTERROGATE") {
      const actorSecretId = resolveSpyActorSecretId(state.gameState);
      allowed =
        areAdjacent(board, actorSecretId, spatialTargetId) ||
        spatialTargetId === actorSecretId;
    }
    // EXONERATE (цель из detectiveHand), LINE_UP (DUEL_*) и прочие
    // не пространственные действия радиус не проверяют.

    if (!allowed) {
      return { valid: false, reason: "TARGET_NOT_IN_RADIUS" };
    }
  }

  return { valid: true };
}
