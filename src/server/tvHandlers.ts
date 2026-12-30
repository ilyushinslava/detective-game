import { BOARD_GRID_SIZE, DEFAULT_BET, TURN_TIME_LIMIT_MS } from "../constants/gameRules";
import type { GameModeType } from "../types/game";
import { createInitialState } from "../utils/gameLogic";
import { releaseDisconnectedPhones } from "./matchLifecycle";
import { publicRoomsRegistry } from "./lobby";
import { getRoomConnections, type RoomContext } from "./roomBroadcast";
import type { PlayerInfo } from "./index";

export const TV_CONTROL_ACTIONS = new Set([
  "TV_TOGGLE_PAUSE",
  "TV_TOGGLE_MUTE",
  "TV_CONFIRM_RESTART",
  "TV_EXIT_TO_LOBBY",
  "TV_CLOSE_LOBBY",
]);

export function closeTvLobby(ctx: RoomContext): void {
  ctx.tvLobbyClosed = true;
  const playerConnectionIds = new Set(Object.values(ctx.state.players).map(({ connectionId }) => connectionId));
  const tvConnectionIds = new Set(Object.values(ctx.state.tvDisplays).map(({ connectionId }) => connectionId));
  ctx.close();
  ctx.tvSessionToken = undefined;
  ctx.state.players = {};
  ctx.state.tvDisplays = {};
  ctx.state.readyClients.clear();
  ctx.state.status = "EMPTY";
  ctx.state.gameState = null;
  const connections = getRoomConnections(ctx.room);
  for (const conn of connections) {
    try {
      if (playerConnectionIds.has(conn.id)) {
        conn.send(JSON.stringify({ type: "ERROR", message: "TV_LOBBY_CLOSED" }));
        conn.close();
      } else if (tvConnectionIds.has(conn.id)) {
        conn.close();
      }
    } catch (_) {}
  }
}

export function handleTvDisplayConnect(
  ctx: RoomContext,
  conn: any,
  params: {
    clientId: string;
    roomCode: string;
    incomingAuthToken: string | null;
    mode: GameModeType;
    nickname: string;
    incomingBet: number;
    generateAuthToken: () => string;
    defer: (fn: () => void) => void;
  }
): void {
  const { clientId, roomCode, incomingAuthToken, mode, nickname, incomingBet, generateAuthToken, defer } = params;
  const existingTvIds = Object.keys(ctx.state.tvDisplays);
  const isExistingTv = Object.prototype.hasOwnProperty.call(ctx.state.tvDisplays, clientId);
  const isTokenMatchedTvReplacement = Boolean(
    ctx.tvSessionToken &&
      incomingAuthToken &&
      incomingAuthToken === ctx.tvSessionToken &&
      existingTvIds.length >= 1 &&
      !isExistingTv
  );

  // К комнате может подключиться только 1 ТВ-дисплей (SEC-05)
  if (existingTvIds.length >= 1 && !isExistingTv && !isTokenMatchedTvReplacement) {
    try {
      conn.send(JSON.stringify({ type: "ERROR", message: "MAX_TV_REACHED" }));
      conn.close();
    } catch (_err) {}
    console.warn(`[GameRoomServer] TV connection rejected for room ${ctx.getRoomCode()}: only 1 TV allowed.`);
    return;
  }

  if (ctx.tvSessionToken && incomingAuthToken !== ctx.tvSessionToken) {
    try {
      conn.send(JSON.stringify({ type: "ERROR", message: "UNAUTHORIZED_SESSION" }));
      conn.close();
    } catch (_err) {}
    return;
  }

  if (isTokenMatchedTvReplacement) {
    const connections = getRoomConnections(ctx.room);
    for (const oldTvId of existingTvIds) {
      const oldConnId = ctx.state.tvDisplays[oldTvId]?.connectionId;
      if (oldConnId && oldConnId !== conn.id) {
        for (const previous of connections) {
          if (previous.id === oldConnId) {
            try { previous.close(4001, "SESSION_SUPERSEDED"); } catch (_) {}
            break;
          }
        }
      }
      delete ctx.state.tvDisplays[oldTvId];
    }
  }

  const morseCode = ctx.reserveMorseCode(conn);
  if (!morseCode) return;
  const existingRoom = publicRoomsRegistry.get(roomCode);
  if (!ctx.tvSessionToken) {
    ctx.tvSessionToken = generateAuthToken();
    ctx.isTvParty = Object.keys(ctx.state.players).length === 0;
    if (ctx.isTvParty) ctx.state.isPrivate = true;
  }
  clearTimeout(ctx.tvLobbyDisconnectTimer);
  ctx.tvLobbyDisconnectTimer = undefined;
  const previousTvConnectionId = Object.prototype.hasOwnProperty.call(ctx.state.tvDisplays, clientId)
    ? ctx.state.tvDisplays[clientId]?.connectionId
    : undefined;
  ctx.state.tvDisplays[clientId] = { clientId, connectionId: conn.id };
  if (ctx.isTvParty && previousTvConnectionId && previousTvConnectionId !== conn.id) {
    const connections = getRoomConnections(ctx.room);
    for (const previous of connections) {
      if (previous.id === previousTvConnectionId) {
        try { previous.close(4001, "SESSION_SUPERSEDED"); } catch (_) {}
        break;
      }
    }
  }
  try {
    conn.send(JSON.stringify({ type: "AUTH_TOKEN", authToken: ctx.tvSessionToken, clientId }));
  } catch (_err) {}
  if (!ctx.state.status || ctx.state.status === "EMPTY") {
    ctx.state.status = "WAITING";
    ctx.state.mode = mode;
  }
  const roomBet = existingRoom?.bet || incomingBet || DEFAULT_BET;
  ctx.state.bet = roomBet;

  if (!ctx.state.gameState) {
    ctx.state.gameState = createInitialState(
      ctx.state.mode,
      "ONLINE",
      "KILLER",
      2
    );
    ctx.state.gameState.matchBet = roomBet;
    ctx.state.gameState.matchPot = roomBet * 2;
  }

  if (ctx.isTvParty) publicRoomsRegistry.set(roomCode, {
    roomCode,
    morseCode,
    mode: ctx.state.mode,
    hostName: nickname || "TV_HOST",
    status: ctx.state.status,
    playersCount: Object.keys(ctx.state.players).length,
    maxPlayers: ctx.getMaxPlayersForMode(ctx.state.mode),
    bet: roomBet,
    isPrivate: true,
    isTvParty: true,
    updatedAt: Date.now(),
  });

  defer(() => {
    ctx.broadcastStatus();
    if (ctx.state.gameState) {
      try {
        const tvMasked = ctx.maskStateForTv(ctx.state.gameState);
        conn.send(
          JSON.stringify({
            type: "STATE_SNAPSHOT",
            role: "SPECTATOR",
            status: ctx.state.status,
            gameState: tvMasked,
            state: tvMasked,
          })
        );
      } catch (_) {}
      ctx.broadcastState();
    }
  });
}

export function handleTvControlAction(
  ctx: RoomContext,
  action: any,
  sender: any,
  player: PlayerInfo | null,
  isTvSender: boolean
): boolean {
  if (action.type === "TV_TOGGLE_PAUSE") {
    if (!player?.isHost && !isTvSender) {
      try {
        sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
      } catch (_) {}
      return true;
    }
    if (ctx.state.status !== "PLAYING") {
      try {
        sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PHASE" }));
      } catch (_) {}
      return true;
    }
    if (ctx.pausedByTv) {
      ctx.pausedByTv = false;
      if (!Object.values(ctx.state.players).some((p) => p.isDisconnected && ctx.ownsTurn(p.clientId))) {
        ctx.resumeTurnTimer();
      }
    } else {
      ctx.pausedByTv = true;
      ctx.pauseTurnTimer();
    }
    ctx.broadcastRaw(
      JSON.stringify({
        type: "TV_PAUSE_CHANGED",
        isPaused: ctx.pausedByTv,
      })
    );
    return true;
  }

  if (action.type === "TV_TOGGLE_MUTE") {
    if (!player?.isHost && !isTvSender) {
      try {
        sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
      } catch (_) {}
      return true;
    }
    ctx.broadcastRaw(
      JSON.stringify({
        type: "TV_TOGGLE_MUTE",
      })
    );
    return true;
  }

  if (action.type === "TV_CONFIRM_RESTART") {
    const playerIds = Object.keys(ctx.state.players);
    if (ctx.isTvParty && (
      ctx.state.status !== "FINISHED" ||
      playerIds.some((id) => ctx.state.players[id].isDisconnected) ||
      (ctx.state.isPassAndPlay ? playerIds.length !== 1 : playerIds.length < 2)
    )) {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PHASE" }));
      return true;
    }
    if (!player?.isHost && !isTvSender) {
      try {
        sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
      } catch (_) {}
      return true;
    }
    const roleAction = action.payload?.roleAction || "SAME";
    if (playerIds.length === 2 && roleAction === "RANDOM") {
      const firstIsKiller = Math.random() < 0.5;
      ctx.state.players[playerIds[0]].role = firstIsKiller ? "KILLER" : "DETECTIVE";
      ctx.state.players[playerIds[1]].role = firstIsKiller ? "DETECTIVE" : "KILLER";
    } else if (playerIds.length === 2 && roleAction === "SWAP") {
      const prevRole0 = ctx.state.players[playerIds[0]].role;
      ctx.state.players[playerIds[0]].role = prevRole0 === "KILLER" ? "DETECTIVE" : "KILLER";
      ctx.state.players[playerIds[1]].role = prevRole0 === "KILLER" ? "KILLER" : "DETECTIVE";
    }
    const mode = ctx.state.mode || "MANIAC_VS_OPERATIVE";
    const playersCount = Math.max(2, playerIds.length);
    ctx.state.gameState = createInitialState(
      mode,
      "ONLINE",
      "KILLER",
      playersCount,
      undefined,
      undefined,
      ctx.state.players[playerIds[1]]?.nickname
    );
    const currentBet = ctx.state.bet || DEFAULT_BET;
    ctx.state.gameState.matchBet = currentBet;
    ctx.state.gameState.matchPot = currentBet * playersCount;
    const wasPausedByTv = ctx.pausedByTv;
    ctx.pausedByTv = false;
    ctx.state.status = "PLAYING";
    ctx.beginMatch();
    ctx.startTurnTimer(ctx.state.gameState.currentTurn || "KILLER", TURN_TIME_LIMIT_MS);
    if (wasPausedByTv) {
      ctx.broadcastRaw(JSON.stringify({ type: "TV_PAUSE_CHANGED", isPaused: false }));
    }
    ctx.broadcastStatus();
    ctx.broadcastState();
    return true;
  }

  if (action.type === "TV_CLOSE_LOBBY") {
    if (ctx.isTvParty && isTvSender &&
        (ctx.state.status === "WAITING" || ctx.state.status === "READY_TO_START")) {
      ctx.closeTvLobby();
    }
    return true;
  }

  if (action.type === "TV_EXIT_TO_LOBBY") {
    if (!player?.isHost && !isTvSender) {
      try {
        sender?.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
      } catch (_) {}
      return true;
    }
    ctx.clearTurnTimer();
    ctx.pausedByTv = false;
    ctx.matchStartedAt = null;
    ctx.rematchReady = false;
    ctx.matchId = undefined;
    releaseDisconnectedPhones(ctx);
    ctx.state.status = "WAITING";
    ctx.state.isPassAndPlay = false;
    ctx.state.readyClients.clear();
    ctx.state.gameState = null;
    ctx.broadcastStatus();
    ctx.broadcastRaw(JSON.stringify({ type: "TV_EXIT_TO_LOBBY" }));
    return true;
  }

  return false;
}

export function handleLinePreview(ctx: RoomContext, action: any, sender: any): boolean {
  if (action.type !== "LINE_PREVIEW" && action.type !== "PREVIEW_SHIFT") {
    return false;
  }
  if (!ctx.state.gameState) return true;

  if (action.payload === null || action.payload === undefined) {
    ctx.broadcastRaw(JSON.stringify({ type: action.type, payload: null }));
    return true;
  }
  if (typeof action.payload !== "object" || Array.isArray(action.payload)) {
    try {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PREVIEW_PAYLOAD" }));
    } catch (_err) {}
    return true;
  }
  const rawPayload = action.payload as Record<string, unknown>;
  const hasLineWrapper = "line" in rawPayload;
  if (hasLineWrapper && rawPayload.line === null) {
    ctx.broadcastRaw(JSON.stringify({ type: action.type, payload: { line: null } }));
    return true;
  }
  const rawPreview = (hasLineWrapper ? rawPayload.line : rawPayload) as Record<string, unknown> | null;
  if (!rawPreview || typeof rawPreview !== "object" || Array.isArray(rawPreview)) {
    try {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PREVIEW_PAYLOAD" }));
    } catch (_err) {}
    return true;
  }
  const axis = rawPreview.type ?? rawPreview.shiftType;
  const index = rawPreview.index;
  const direction = rawPreview.direction;
  const boardSize = ctx.state.gameState.board?.length || BOARD_GRID_SIZE;
  const axisValid = axis === "ROW" || axis === "COL";
  const indexValid =
    typeof index === "number" && Number.isInteger(index) && index >= 0 && index < boardSize;
  const directionValid =
    direction === undefined || direction === "FORWARD" || direction === "BACKWARD";
  if (!axisValid || !indexValid || !directionValid) {
    try {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PREVIEW_PAYLOAD" }));
    } catch (_err) {}
    return true;
  }
  const sanitizedLine: Record<string, unknown> = {
    type: axis,
    index,
    ...(rawPreview.shiftType !== undefined ? { shiftType: axis } : {}),
    ...(direction !== undefined ? { direction } : {}),
  };
  const sanitizedPayload = hasLineWrapper ? { line: sanitizedLine } : sanitizedLine;
  ctx.broadcastRaw(JSON.stringify({ type: action.type, payload: sanitizedPayload }));
  return true;
}
