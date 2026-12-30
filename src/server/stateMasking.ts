import { MANIAC_ESCAPE_MIN_CARDS } from "../constants/gameRules";
import type { GameState, Role } from "../types/game";

export function maskStateForTv(
  state: GameState,
  isFinished: boolean,
  elapsedSec?: number,
): GameState {
  if (state.winner || isFinished) {
    const unmasked: any = { ...state };
    if (unmasked.killerSecretId) {
      unmasked.killerId = unmasked.killerSecretId;
      unmasked.criminalId = unmasked.killerSecretId;
    }
    if (unmasked.detectiveSecretId) {
      unmasked.detectiveId = unmasked.detectiveSecretId;
    }
    if (elapsedSec !== undefined) {
      const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
      const secs = String(elapsedSec % 60).padStart(2, '0');
      unmasked.elapsedTime = `${mins}:${secs}`;
      unmasked.matchDuration = unmasked.elapsedTime;
    }
    if (unmasked.turnCount == null) {
      unmasked.turnCount =
        unmasked.turnNumber ||
        unmasked.history?.length ||
        (unmasked.log ? Math.max(1, Math.floor(unmasked.log.length / 2)) : 1);
    }
    return unmasked;
  }

  const copy: any = { ...state };
  copy.killerSecretId = null;
  copy.detectiveSecretId = null;
  copy.duelSecretKillerId = null;
  copy.duelSecretDetectiveId = null;
  copy.killerRoleCard = null;
  copy.detectiveRoleCard = null;
  copy.killerHand = [];
  copy.detectiveHand = [];
  copy.robberHand = [];
  copy.inspectorChoices = [];
  copy.inspectorTargetId = null;
  copy.disguisedNotification = null;
  copy.canCallPatrol = (state.evidenceDeck?.length ?? 0) > 0;
  copy.canEscapeManiac = (state.evidenceDeck?.length ?? 0) >= MANIAC_ESCAPE_MIN_CARDS;
  copy.evidenceDeck = [];
  if (copy.victimList && copy.victimList.length > 0) {
    copy.victimList = [copy.victimList[0], ...copy.victimList.slice(1).map(() => "UNKNOWN")];
  }

  if (copy.spies && Array.isArray(copy.spies)) {
    copy.spies = copy.spies.map((spy: any) => ({
      ...spy,
      secretId: null,
    }));
  }

  return copy;
}

export function maskStateForPlayer(
  state: GameState,
  role?: Role | "SPECTATOR",
  isHost?: boolean,
  isPassAndPlay?: boolean,
  playerIndex?: number
): GameState {
  if (state.winner) {
    if (state.mode === "SECRET_SERVICE" && !isPassAndPlay &&
        playerIndex !== undefined && state.spies?.[playerIndex]) {
      return { ...state, mySpyIndex: playerIndex };
    }
    return state;
  }

  const copy: any = { ...state };
  if (role && role !== "SPECTATOR") {
    copy.playerRole = role;
  }
  copy.canCallPatrol = (state.evidenceDeck?.length ?? 0) > 0;
  copy.canEscapeManiac = (state.evidenceDeck?.length ?? 0) >= MANIAC_ESCAPE_MIN_CARDS;
  copy.evidenceDeck = [];
  if (copy.victimList && copy.victimList.length > 0) {
    copy.victimList = [copy.victimList[0], ...copy.victimList.slice(1).map(() => "UNKNOWN")];
  }

  if (isPassAndPlay && Boolean(role && role !== "SPECTATOR")) {
    if (state.mode === "SECRET_SERVICE" && copy.spies && Array.isArray(copy.spies)) {
      const activeIdx = state.activeSpyIndex ?? 0;
      copy.spies = copy.spies.map((spy: any, idx: number) => {
        if (idx === activeIdx) {
          return spy;
        }
        return { ...spy, secretId: null };
      });
      copy.detectiveSecretId = null;
      copy.killerSecretId = null;
      copy.duelSecretKillerId = null;
      copy.duelSecretDetectiveId = null;
      copy.killerRoleCard = null;
      copy.detectiveRoleCard = null;
      copy.robberHand = [];
      return copy;
    }

    if (state.currentTurn === "KILLER") {
      copy.detectiveSecretId = null;
      copy.duelSecretDetectiveId = null;
      copy.detectiveRoleCard = null;
      copy.detectiveHand = [];
      copy.inspectorChoices = [];
      copy.inspectorTargetId = null;
      if ((state.disguisedNotification?.targetRole ?? "KILLER") !== "KILLER") {
        copy.disguisedNotification = null;
      }
    } else {
      copy.killerSecretId = null;
      copy.duelSecretKillerId = null;
      copy.killerRoleCard = null;
      copy.killerHand = [];
      copy.robberHand = [];
      if ((state.disguisedNotification?.targetRole ?? "KILLER") !== "DETECTIVE") {
        copy.disguisedNotification = null;
      }
    }
    return copy;
  }

  if (state.mode === "SECRET_SERVICE" && copy.spies && Array.isArray(copy.spies)) {
    const targetMyIndex =
      playerIndex !== undefined && playerIndex !== -1
        ? playerIndex
        : isHost === true
        ? 0
        : -1;
    if (targetMyIndex >= 0) copy.mySpyIndex = targetMyIndex;
    copy.spies = copy.spies.map((spy: any, idx: number) => {
      if (idx === targetMyIndex) {
        return spy;
      }
      return { ...spy, secretId: null };
    });
    copy.detectiveSecretId = null;
    copy.killerSecretId = null;
    copy.duelSecretKillerId = null;
    copy.duelSecretDetectiveId = null;
    copy.killerRoleCard = null;
    copy.detectiveRoleCard = null;
    copy.robberHand = [];
    return copy;
  }

  if (role === "KILLER") {
    copy.detectiveSecretId = null;
    copy.duelSecretDetectiveId = null;
    copy.detectiveRoleCard = null;
    copy.detectiveHand = [];
    copy.inspectorChoices = [];
    copy.inspectorTargetId = null;
    if ((state.disguisedNotification?.targetRole ?? "KILLER") !== "KILLER") {
      copy.disguisedNotification = null;
    }
  } else if (role === "DETECTIVE") {
    copy.killerSecretId = null;
    copy.duelSecretKillerId = null;
    copy.killerRoleCard = null;
    copy.killerHand = [];
    copy.robberHand = [];
    if ((state.disguisedNotification?.targetRole ?? "KILLER") !== "DETECTIVE") {
      copy.disguisedNotification = null;
    }
  } else {
    // Сторонний наблюдатель / зритель
    copy.detectiveSecretId = null;
    copy.killerSecretId = null;
    copy.duelSecretKillerId = null;
    copy.duelSecretDetectiveId = null;
    copy.killerRoleCard = null;
    copy.detectiveRoleCard = null;
    copy.killerHand = [];
    copy.detectiveHand = [];
    copy.robberHand = [];
    copy.inspectorChoices = [];
    copy.inspectorTargetId = null;
    copy.disguisedNotification = null;
  }
  return copy;
}
