import { nextAgentIndex, resolveNextPlayerInfo } from "./gameLogic/boardCore";
import { DEFAULT_MAX_TURNS, GAME_RULES, matchesActionMode } from "../constants/gameRules";
import type { GameState, Role } from "../types/game";
import type { GameAction } from "../types/multiplayer";
import { DUEL_QUESTIONS } from "../constants/duelQuestions";
import { DUEL_CHARACTERS } from "../constants/duelCharacters";
import { filterCandidates } from "./duelLogic";
import {
  EMPTY_INTERROGATION,
  shiftBoard,
  accuseCharacter,
  spyCatch,
  spyInterrogate,
  isOppositeShift,
  killCharacter,
  robNeighbor,
  escapeManiac,
  fastDisguise,
  disguiseKiller,
  exonerateFromHand,
  cleanupDeadCharacters,
  swearInOfficer,
  setInspectorRole,
  createInitialState,
  isRoleChangeTrigger,
  didAdvanceTurn,
} from "./gameLogic";

/** Действия чужих режимов: в SECRET_SERVICE отклоняются всегда. */
export const SECRET_SERVICE_FORBIDDEN_ACTIONS: ReadonlySet<string> = new Set([
  "ACCUSE", "ARREST", "EXONERATE", "DISGUISE", "FAST_DISGUISE", "ROB", "ROB_NEIGHBOR",
  "STEAL", "SWEAR_IN", "SWEAR_IN_OFFICER", "ESCAPE", "ESCAPE_MANIAC", "CONSPIRACY",
  "KILL_CHARACTER", "TARGET_KILL",
]);

/** Служебные действия, не являющиеся игровыми ходами: lastShift не сбрасывают. */
const NON_GAMEPLAY_ACTIONS: ReadonlySet<string> = new Set([
  "START_GAME", "MATCH_STARTED", "RESTART_GAME", "REQUEST_RESTART", "CONFIRM_RESTART",
  "REJECT_RESTART", "SET_MATCH_POT", "PLAYER_READY", "CLEAR_DISGUISE_NOTIFICATION",
  "CONFIRM_TURN_READY", "SHIFT_BOARD",
]);

const DUEL_ONLY = new Set(["DUEL_TIMEOUT_PASS", "RESOLVE_DUEL_TIE_BREAK", "RESTART_DUEL"]);
const TARGET_REQUIRED = new Set(["KILL_CHARACTER", "ROB_NEIGHBOR", "ACCUSE", "ARREST", "DUEL_ACCUSE",
  "CAPTURE_SPY", "INTERROGATE", "FAST_DISGUISE", "EXONERATE", "SWEAR_IN_OFFICER"]);

// Ход подписывает действующий игрок, тайм-аут — принимающий ход.
function resolveTurnTransition(state: GameState, event: "move" | "timeout") {
  const nextTurn: Role = state.currentTurn === "KILLER" ? "DETECTIVE" : "KILLER";
  const { mode, spies, activeSpyIndex } = state;
  if (mode === "SECRET_SERVICE" && spies) {
    if (event === "timeout" && spies.length) {
      const nextSpyIndex = nextAgentIndex(state);
      const { nextPlayerName } = resolveNextPlayerInfo(state, nextTurn, nextSpyIndex);
      return { nextTurn: state.currentTurn, nextSpyIndex, roleName: nextPlayerName };
    }
    if (event === "move" && activeSpyIndex !== undefined) {
      return { nextTurn, nextSpyIndex: nextAgentIndex(state), roleName: spies[activeSpyIndex].name };
    }
  }

  const role = event === "move" ? state.currentTurn : nextTurn;
  if (mode === "MANIAC_VS_OPERATIVE" || mode === "THIEF_HUNT" || (mode === "LINE_UP" && event === "timeout")) {
    const { nextPlayerName } = resolveNextPlayerInfo(state, role);
    const roleName = event === "move" ? nextPlayerName.toUpperCase() : nextPlayerName;
    return { nextTurn, nextSpyIndex: activeSpyIndex, roleName };
  }

  // Сохраняем прежние подписи END_TURN в дуэли и ходов без данных агента.
  const roleName = event === "move"
    ? (role === "KILLER" ? "МАНЬЯК" : "ОПЕРАТИВНИК")
    : (role === "DETECTIVE" ? "Сыщик" : "Преступник");
  return { nextTurn, nextSpyIndex: activeSpyIndex, roleName };
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  if (!matchesActionMode(state.mode, action.type)) return state;
  if (state.mode === "LINE_UP" ? action.type === "SHIFT_BOARD" : DUEL_ONLY.has(action.type)) return state;
  if (TARGET_REQUIRED.has(action.type)) {
    const payload = "payload" in action ? action.payload : undefined;
    const target = payload?.targetId ?? (action.type === "CAPTURE_SPY" ? payload?.targetCardId : undefined);
    if (typeof target !== "string" || !target) return state;
  }
  if (action.expectedTurn !== undefined && action.expectedTurn !== (state.turnCount ?? 0)) return state;
  const RESTART_CONTROL_ACTIONS = [
    "RESTART_GAME",
    "MATCH_STARTED",
    "REQUEST_RESTART",
    "CONFIRM_RESTART",
    "REJECT_RESTART"
  ];

  const localDuelRestart = action.type === "RESTART_DUEL" &&
    state.mode === "LINE_UP" && state.opponent === "PVP";
  if (state.winner && !localDuelRestart && !RESTART_CONTROL_ACTIONS.includes(action.type)) {
    return state;
  }

  const isRemote = action.senderId === "remote";

  const computeNextState = (): GameState => {
    if (state.mode === "SECRET_SERVICE" && SECRET_SERVICE_FORBIDDEN_ACTIONS.has(action.type)) {
      return state;
    }
    switch (action.type) {
    case "START_GAME": {
      const mode = action.payload?.mode || state.mode || "MANIAC_VS_OPERATIVE";
      const fresh = createInitialState(
        mode, state.opponent, state.playerRole,
        state.spies?.length, state.spyTargetTrophies, state.maxTurns,
      );
      return {
        ...fresh,
        matchBet: state.matchBet,
        matchPot: state.matchPot,
        showLastShiftTrail: false,
      };
    }

    case "SHIFT_BOARD": {
      // В режиме "Почерк убийцы" первый ход Маньяка обязан быть ликвидацией (сдвиг запрещен для локального игрока)

      if (!action.payload) return state;
      const { shiftType, index, direction } = action.payload;

      // Блокируем анти-отмену и блокпост ТОЛЬКО для локальных ходов. Удаленные ходы применяются безусловно.
      if (
        !isRemote &&
        (isOppositeShift(state.lastShift, shiftType, index, direction) ||
          (state.blockedShift?.type === shiftType && state.blockedShift?.index === index))
      ) {
        return state;
      }

      const newBoard = shiftBoard(state.board, shiftType, index, direction);
      if (newBoard === state.board) {
        return state;
      }
      const { nextTurn, nextSpyIndex, roleName } = resolveTurnTransition(state, "move");

      const actionText = `${roleName} сдвинул ${
        shiftType === "ROW" ? `ряд ${index + 1}` : `колонку ${index + 1}`
      }.`;

      return {
        ...state,
        board: newBoard,
        currentTurn: nextTurn,
        activeSpyIndex: nextSpyIndex,
        lastShift: { type: shiftType, index, direction },
        blockedShift: null,
        showLastShiftTrail: true,
        ...EMPTY_INTERROGATION,
        isHotseatCoverOpen: false,
        disguisedNotification: null,
        log: [...state.log, actionText],
      };
    }

    case "KILL_CHARACTER":
      return killCharacter(state, action.payload.targetId);
    case "ROB_NEIGHBOR":
      return robNeighbor(state, action.payload.targetId);
    case "ACCUSE":
    case "ARREST":
      if (state.mode === "LINE_UP") {
        return gameReducer(state, { ...action, type: "DUEL_ACCUSE" as any });
      }
      return accuseCharacter(state, action.payload.targetId);

    case "CAPTURE_SPY":
      return spyCatch(state, action.payload.targetId ?? action.payload.targetCardId);

    case "INTERROGATE": {
      if (state.mode !== "SECRET_SERVICE") {
        return state;
      }
      const result = spyInterrogate(state, action.payload.targetId);
      if (result === state) return state;
      return {
        ...result,
        isHotseatCoverOpen: false,
      };
    }
    case "ESCAPE_MANIAC":
      return escapeManiac(state);
    case "FAST_DISGUISE":
      return fastDisguise(state, action.payload.targetId);
    case "DISGUISE":
      return disguiseKiller(state);
    case "EXONERATE":
      return exonerateFromHand(state, action.payload.targetId);
    case "CLEANUP":
      return cleanupDeadCharacters(state);
    case "SWEAR_IN_OFFICER":
      return swearInOfficer(state, action.payload.targetId);
    case "SET_INSPECTOR_ROLE":
      return setInspectorRole(state, action.payload.chosenId);
    case "CLEAR_DISGUISE_NOTIFICATION":
      return {
        ...state,
        disguisedNotification: null,
      };

    case "END_TURN": {
      const { nextTurn, nextSpyIndex, roleName } = resolveTurnTransition(state, "move");

      return {
        ...state,
        currentTurn: nextTurn,
        activeSpyIndex: nextSpyIndex,
        detectiveSecretId:
          state.mode === "SECRET_SERVICE" && state.spies && nextSpyIndex !== undefined
            ? state.spies[nextSpyIndex]?.secretId ?? state.detectiveSecretId
            : state.detectiveSecretId,
        ...EMPTY_INTERROGATION,
        blockedShift: null,
        disguisedNotification: null,
        isHotseatCoverOpen: false,
        log: [...state.log, `${roleName} завершил ход.`],
      };
    }

    case "ASK_QUESTION":
    case "DUEL_ASK_QUESTION": {
      const questionId = action.payload?.questionId;
      const q = DUEL_QUESTIONS.find((item) => item.id === questionId);
      if (!q) return state;

      const targetSecretId = state.currentTurn === "DETECTIVE" ? state.killerSecretId : state.detectiveSecretId;
      const targetChar = DUEL_CHARACTERS.find((c) => c.id === targetSecretId);
      if (!targetChar) return state;

      const answer = q.check(targetChar.attributes);
      const entry = {
        id: `hist_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        askerRole: state.currentTurn,
        questionId: q.id,
        questionText: q.text,
        answer,
        timestamp: Date.now(),
      };

      const nextTurn = state.currentTurn === "DETECTIVE" ? "KILLER" : "DETECTIVE";
      const roleName = state.currentTurn === "DETECTIVE" ? "Следователь" : "Подозреваемый";

      return {
        ...state,
        duelHistory: [...(state.duelHistory || []), entry],
        currentTurn: nextTurn,
        log: [
          ...state.log,
          `Опрос: ${roleName} спросил: "${q.text}". Ответ: ${answer ? "ДА" : "НЕТ"}.`,
        ],
      };
    }

    case "DUEL_ACCUSE": {
      if (state.winner) return state;
      const targetId = action.payload?.targetId;
      const currentRole = state.currentTurn;
      const currentAccused = state.accusedTargets || { DETECTIVE: [], KILLER: [] };
      const roleAccused = currentAccused[currentRole] || [];
      const maxAcc = state.maxAccusations ?? GAME_RULES.LINE_UP.MAX_ACCUSATIONS;

      if (roleAccused.includes(targetId) || roleAccused.length >= maxAcc) {
        return state;
      }

      const targetSecretId = currentRole === "DETECTIVE" ? state.killerSecretId : state.detectiveSecretId;
      const roleName = currentRole === "DETECTIVE" ? "Следователь" : "Подозреваемый";
      const targetChar = (state.board ? state.board.flat() : DUEL_CHARACTERS).find((c) => c.id === targetId);
      if (!targetChar) return state;
      const targetName = targetChar.name;
      const isHit = targetId === targetSecretId;

      const record = {
        id: `accuse_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        accuserRole: currentRole,
        targetId,
        targetName,
        isHit,
        timestamp: Date.now(),
      };

      const nextAccusedList = [...roleAccused, targetId];
      const nextAccusedTargets = {
        ...currentAccused,
        [currentRole]: nextAccusedList,
      };
      const nextAccusations = [...(state.duelAccusations || []), record];

      if (isHit) {
        return {
          ...state,
          accusedTargets: nextAccusedTargets,
          duelAccusations: nextAccusations,
          winner: currentRole,
          winReason: "ACCUSATION",
          log: [
            ...state.log,
            `Точное обвинение! ${roleName} вычислил личность оппонента (${targetName})! Победа!`,
          ],
        };
      }

      const opponentRole: Role = currentRole === "DETECTIVE" ? "KILLER" : "DETECTIVE";
      const opponentName = opponentRole === "DETECTIVE" ? "Следователь" : "Подозреваемый";
      const currentPenalties = state.duelPenalties || { DETECTIVE: 0, KILLER: 0 };
      const nextPenalties = {
        ...currentPenalties,
        [currentRole]: currentPenalties[currentRole] + 1,
      };

      // Проверка исчерпания лимита обвинений
      if (nextAccusedList.length >= maxAcc) {
        return {
          ...state,
          duelPenalties: nextPenalties,
          accusedTargets: nextAccusedTargets,
          duelAccusations: nextAccusations,
          winner: opponentRole,
          winReason: "ACCUSATIONS_EXHAUSTED",
          log: [
            ...state.log,
            `Ложное обвинение! ${roleName} ошибся с фигурантом ${targetName}. Лимит обвинений (${maxAcc}/${maxAcc}) исчерпан! Победа: ${opponentName}!`,
          ],
        };
      }

      return {
        ...state,
        duelPenalties: nextPenalties,
        accusedTargets: nextAccusedTargets,
        duelAccusations: nextAccusations,
        currentTurn: opponentRole,
        log: [
          ...state.log,
          `Ложное обвинение! ${roleName} ошибся с фигурантом ${targetName} (+1 штраф). Попытка ${nextAccusedList.length}/${maxAcc}. Ход переходит оппоненту.`,
        ],
      };
    }

    case "TURN_TIMEOUT":
    case "TIMEOUT_PASS":
    case "DUEL_TIMEOUT_PASS": {
      if (state.winner) return state;
      const { nextTurn, nextSpyIndex, roleName } = resolveTurnTransition(state, "timeout");
      if (state.mode === "SECRET_SERVICE" && state.spies?.length && nextSpyIndex !== undefined) {
        const nextSpy = state.spies[nextSpyIndex];
        return {
          ...state,
          activeSpyIndex: nextSpyIndex,
          detectiveSecretId: nextSpy?.secretId || state.detectiveSecretId,
          blockedShift: null,
          ...EMPTY_INTERROGATION,
          log: [
            ...state.log,
            `Время хода истекло. Ход переходит к агенту: ${roleName}.`,
          ],
        };
      }
      return {
        ...state,
        currentTurn: nextTurn,
        blockedShift: null,
        ...EMPTY_INTERROGATION,
        log: [
          ...state.log,
          `Время хода истекло. Ход переходит к роли: ${roleName}.`,
        ],
      };
    }

    case "RESTART_DUEL": {
      if (state.mode === "LINE_UP") {
        const nextStarter = action.payload?.nextStarter || "DETECTIVE";
        if (localDuelRestart) {
          return {
            ...createInitialState("LINE_UP", "PVP", state.playerRole),
            sessionId: state.sessionId,
            currentTurn: nextStarter,
            maxAccusations: state.maxAccusations,
          };
        }
        return {
          ...state,
          currentTurn: nextStarter,
          winner: null,
          winReason: undefined,
          duelHistory: [],
          duelPenalties: { DETECTIVE: 0, KILLER: 0 },
          accusedTargets: { DETECTIVE: [], KILLER: [] },
          duelAccusations: [],
          log: [...state.log, "Матч перезапущен."],
        };
      }
      return state;
    }

    case "RESOLVE_DUEL_TIE_BREAK": {
      if (state.winner) return state;
      const penalties = state.duelPenalties || { DETECTIVE: 0, KILLER: 0 };
      if (penalties.DETECTIVE < penalties.KILLER) {
        return { ...state, winner: "DETECTIVE", winReason: "TIE_BREAK_PENALTIES" };
      }
      if (penalties.KILLER < penalties.DETECTIVE) {
        return { ...state, winner: "KILLER", winReason: "TIE_BREAK_PENALTIES" };
      }
      const history = state.duelHistory || [];
      const detCandidates = filterCandidates(DUEL_CHARACTERS, history, "DETECTIVE", state.accusedTargets?.DETECTIVE).length;
      const kilCandidates = filterCandidates(DUEL_CHARACTERS, history, "KILLER", state.accusedTargets?.KILLER).length;
      if (detCandidates < kilCandidates) {
        return { ...state, winner: "DETECTIVE", winReason: "TIE_BREAK_CANDIDATES" };
      }
      if (kilCandidates < detCandidates) {
        return { ...state, winner: "KILLER", winReason: "TIE_BREAK_CANDIDATES" };
      }
      return { ...state, winner: "DRAW", winReason: "TIE_BREAK_DRAW" };
    }

    case "REQUEST_RESTART":
      return {
        ...state,
        restartRequestedBy: action.payload.requestedBy,
        pendingRematchMode: action.payload.rematchMode || "SWAP",
      };

    case "REJECT_RESTART":
      return { ...state, restartRequestedBy: undefined, pendingRematchMode: undefined };

    case "CONFIRM_RESTART":
      return { ...state, restartRequestedBy: undefined, pendingRematchMode: undefined };

    case "SET_MATCH_POT": {
      const pot = Number(action.payload?.pot);
      const bet = Number(action.payload?.bet);
      if (!Number.isFinite(pot) || !Number.isFinite(bet) || pot < 0 || bet < 0) {
        return state;
      }
      return {
        ...state,
        matchPot: pot,
        matchBet: bet,
      };
    }

    case "MATCH_STARTED":
    case "RESTART_GAME": {
      if (action.payload?.state) return action.payload.state;
      return state;
    }

    case "CONFIRM_TURN_READY":
      return {
        ...state,
        isPrivacyScreenActive: false,
        isHotseatCoverOpen: false,
      };

    default:
        return state;
    }
  };

  const computedState = computeNextState();
  if (computedState === state && !isRemote) return state;
  const advanced = didAdvanceTurn(state, computedState);
  let nextState = finalizeTurn(state, computedState, action.type, advanced);

  // Служебные события не закрывают ещё не подтверждённую раздачу.
  const coverOpen = nextState.opponent === "PVP" && !nextState.winner &&
    action.type !== "CONFIRM_TURN_READY" && (
      isRoleChangeTrigger(state, nextState, action) ||
      (!advanced && state.isPrivacyScreenActive === true)
    );
  if (nextState.isPrivacyScreenActive !== coverOpen || nextState.isHotseatCoverOpen !== coverOpen) {
    nextState = { ...nextState, isPrivacyScreenActive: coverOpen, isHotseatCoverOpen: coverOpen };
  }
  if (isRemote) {
    if (action.type === "MATCH_STARTED" || action.type === "RESTART_GAME") {
      return nextState;
    }
    const finalState = { ...nextState };
    if ((action as any).nextTurn) finalState.currentTurn = (action as any).nextTurn;
    if ((action as any).nextSpyIndex !== undefined) finalState.activeSpyIndex = (action as any).nextSpyIndex;
    return finalState;
  }
  return nextState;
}

export function finalizeTurn(state: GameState, computedState: GameState, type: GameAction["type"] | "AI_MOVE",
  advanced = didAdvanceTurn(state, computedState),
): GameState {
  // Anti-Undo: запрет обратного сдвига действует ровно один следующий ход.
  if (
    computedState !== state &&
    computedState.lastShift &&
    !NON_GAMEPLAY_ACTIONS.has(type)
  ) {
    computedState = { ...computedState, lastShift: null };
  }
  const isAutomaticPass = type === "TURN_TIMEOUT" ||
    type === "TIMEOUT_PASS" || type === "DUEL_TIMEOUT_PASS";
  if (advanced && type !== "RESTART_DUEL" &&
      (type === "SHIFT_BOARD" || !NON_GAMEPLAY_ACTIONS.has(type))) {
    const turns = (state.turnCount ?? 0) + 1;
    const limited = state.mode === "THIEF_HUNT" || state.mode === "MANIAC_VS_OPERATIVE";
    const limit = (state.maxTurns ?? 0) > 0 ? state.maxTurns! : DEFAULT_MAX_TURNS;
    if (state.opponent !== "ONLINE") computedState = { ...computedState, turnCount: turns };
    if (type === "SHIFT_BOARD") computedState = { ...computedState, shiftsCount: (state.shiftsCount ?? 0) + 1 };
    if (limited && !computedState.winner && turns >= 2 * limit) {
      computedState = { ...computedState, winner: "DRAW", gameResult: { winner: "DRAW", reason: "TURN_LIMIT" } };
    }
  }
  return state.showLastShiftTrail && type !== "SHIFT_BOARD" &&
    !isAutomaticPass && advanced
    ? { ...computedState, showLastShiftTrail: false }
    : computedState;
}
