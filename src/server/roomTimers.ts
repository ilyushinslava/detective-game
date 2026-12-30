import { DUEL_MATCH_LIMIT_SECONDS, TURN_GRACE_PERIOD_SECONDS, TURN_TIME_LIMIT_MS } from "../constants/gameRules";
import type { GameState, Role } from "../types/game";
import { didAdvanceTurn } from "../utils/gameLogic";
import { gameReducer } from "../utils/gameReducer";
import { guestRegistry } from "../utils/guestManager";
import { handlePlayerLeftExplicit, releaseDisconnectedPhones, removeRoomPlayer } from "./matchLifecycle";
import { restoreWaitingListing, unregisterRoom } from "./lobby";
import type { RoomContext } from "./roomBroadcast";

export const EMPTY_ROOM_MS = 90_000;
export const DISCONNECT_GRACE_PERIOD_MS = TURN_GRACE_PERIOD_SECONDS * 1000;

export function touchHeartbeat(
  ctx: RoomContext,
  conn: { id: string; close(code: number, reason: string): void }
): void {
  if (!ctx.room.watchHeartbeat || !conn.id) return;
  clearTimeout(ctx.heartbeats.get(conn.id));
  ctx.heartbeats.set(
    conn.id,
    setTimeout(() => {
      ctx.heartbeats.delete(conn.id);
      conn.close(4000, "Heartbeat timeout");
    }, 45_000)
  );
}

export function duelRemainingMs(ctx: RoomContext): number {
  if (ctx.state.gameState?.mode !== "LINE_UP" || ctx.matchStartedAt == null) return Infinity;
  const { pausedAt, pausedMatchMs = 0 } = ctx.turnTimerState;
  return Math.max(0, DUEL_MATCH_LIMIT_SECONDS * 1000 - ((pausedAt ?? Date.now()) - ctx.matchStartedAt - pausedMatchMs));
}

export function startTurnTimer(
  ctx: RoomContext,
  role: Role,
  durationMs: number = TURN_TIME_LIMIT_MS
): void {
  if (ctx.turnTimerState.timer) {
    clearTimeout(ctx.turnTimerState.timer);
    ctx.turnTimerState.timer = null;
  }
  ctx.turnTimerState.role = role;
  ctx.turnTimerState.totalDurationMs = durationMs;
  ctx.turnTimerState.remainingMs = Math.min(durationMs, duelRemainingMs(ctx));
  ctx.turnTimerState.startedAt = Date.now();
  const wasPaused = ctx.turnTimerState.isPaused;
  const ownerOffline = Object.values(ctx.state.players).some(p => p.isDisconnected && ctx.ownsTurn(p.clientId));
  if (wasPaused && !ownerOffline && ctx.turnTimerState.remainingMs > 0) {
    ctx.resumeTurnTimer();
    return;
  }
  ctx.turnTimerState.isPaused = false;
  scheduleTurnTimeout(ctx, ctx.turnTimerState.remainingMs);
  if (ownerOffline) {
    ctx.pauseTurnTimer();
  }
}

export function scheduleTurnTimeout(ctx: RoomContext, durationMs: number): void {
  const timer = setTimeout(() => {
    if (ctx.turnTimerState.timer === timer) handleTurnTimeout(ctx);
  }, durationMs);
  ctx.turnTimerState.timer = timer;
}

export function pauseTurnTimer(ctx: RoomContext): void {
  if (ctx.turnTimerState.timer && !ctx.turnTimerState.isPaused) {
    ctx.turnTimerState.pausedAt = Date.now();
    const elapsed = ctx.turnTimerState.pausedAt - ctx.turnTimerState.startedAt;
    ctx.turnTimerState.remainingMs = Math.max(1000, ctx.turnTimerState.remainingMs - elapsed);
    clearTimeout(ctx.turnTimerState.timer);
    ctx.turnTimerState.timer = null;
    ctx.turnTimerState.isPaused = true;
    ctx.broadcastRaw(
      JSON.stringify({
        type: "TURN_TIMER_PAUSED",
        remainingMs: ctx.turnTimerState.remainingMs,
      })
    );
  }
}

export function resumeTurnTimer(ctx: RoomContext): void {
  if (ctx.turnTimerState.isPaused && ctx.turnTimerState.remainingMs > 0) {
    const clock = ctx.turnTimerState;
    clock.startedAt = Date.now();
    if (clock.pausedAt != null) {
      clock.pausedMatchMs = (clock.pausedMatchMs ?? 0) + clock.startedAt - clock.pausedAt;
      clock.pausedAt = undefined;
      clock.remainingMs = Math.min(clock.remainingMs, duelRemainingMs(ctx));
    }
    ctx.turnTimerState.isPaused = false;
    scheduleTurnTimeout(ctx, ctx.turnTimerState.remainingMs);
    ctx.broadcastRaw(
      JSON.stringify({
        type: "TURN_TIMER_RESUMED",
        remainingMs: ctx.turnTimerState.remainingMs,
      })
    );
  }
}

export function clearTurnTimer(ctx: RoomContext): void {
  if (ctx.turnTimerState.timer) {
    clearTimeout(ctx.turnTimerState.timer);
    ctx.turnTimerState.timer = null;
  }
  ctx.turnTimerState.isPaused = false;
  ctx.turnTimerState.remainingMs = 0;
}

export function applyTurnAction(state: GameState, action: Parameters<typeof gameReducer>[1]): GameState {
  const next = gameReducer(state, action);
  if (next === state) return state;
  if (!didAdvanceTurn(state, next)) return next;
  return { ...next, turnCount: (state.turnCount ?? 0) + 1 };
}

export function handleTurnTimeout(ctx: RoomContext): void {
  ctx.turnTimerState.timer = null;
  ctx.turnTimerState.isPaused = false;

  if (!ctx.state.gameState || ctx.state.status !== "PLAYING" || ctx.state.gameState.winner) {
    ctx.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
    return;
  }

  const nextState = applyTurnAction(ctx.state.gameState, {
    type: duelRemainingMs(ctx) === 0 ? "RESOLVE_DUEL_TIE_BREAK" : "TURN_TIMEOUT",
  });
  if (nextState.winner) {
    ctx.finishMatch(nextState, nextState.winReason ?? "TURN_TIMEOUT", () => {
      ctx.broadcastStatus();
      ctx.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
      ctx.broadcastState();
    });
    return;
  }
  if (nextState !== ctx.state.gameState) {
    ctx.state.gameState = nextState;
    const nextRole = nextState.currentTurn || "DETECTIVE";
    ctx.startTurnTimer(nextRole, ctx.turnTimerState.totalDurationMs || TURN_TIME_LIMIT_MS);
    ctx.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
    ctx.broadcastState();
  } else {
    ctx.broadcastRaw(JSON.stringify({ type: "TURN_TIMEOUT" }));
  }
}

export function handleDualDisconnectTimeout(ctx: RoomContext): void {
  ctx.dualDisconnectTimer = null;
  ctx.dualDisconnectStartedAt = null;

  // SEC-NET-06: устаревший таймер не должен аннулировать матч,
  // если хотя бы один игрок успел вернуться в игру.
  const players = Object.values(ctx.state.players);
  if (players.some((p) => p.isDisconnected !== true)) {
    return;
  }

  if (ctx.state.status === "PLAYING") {
    const nextState: GameState | null = ctx.state.gameState && {
      ...ctx.state.gameState,
      winner: null,
      gameResult: { winner: null, reason: "DRAW_DISCONNECT" },
    };
    ctx.finishMatch(nextState, "DRAW_DISCONNECT", () => {
      releaseDisconnectedPhones(ctx);
      ctx.broadcastRaw(JSON.stringify({
        type: "MATCH_ANNULLED",
        reason: "DRAW_DISCONNECT",
        message: "Матч аннулирован: никто из игроков не вернулся в игру.",
      }));
      ctx.broadcastStatus();
      ctx.broadcastState();
    });
  }
}

export function handleIndividualGraceTimeout(ctx: RoomContext, clientId: string): void {
  if (ctx.disposed) return;
  if (ctx.finalizing) {
    // Не теряем истёкший таймер места, пока SQLite повторяет запись.
    ctx.disconnectTimers.set(clientId, setTimeout(() => handleIndividualGraceTimeout(ctx, clientId), 5000));
    return;
  }
  // SEC-NET-06: устаревший таймер не должен удалять вернувшегося игрока
  // или сессию, перенесённую на новый clientId.
  if (ctx.state.players[clientId]?.isDisconnected !== true) {
    ctx.disconnectTimers.delete(clientId);
    return;
  }
  const game = ctx.state.gameState;
  if (ctx.state.status === "PLAYING" && game?.mode === "SECRET_SERVICE" && (game.spies?.length ?? 0) > 2) {
    handlePlayerLeftExplicit(ctx, clientId);
    return;
  }
  const playerWhoLeft = ctx.state.players[clientId];
  removeRoomPlayer(ctx, clientId);
  if (ctx.state.status === "READY_TO_START" && ctx.state.readyClients.size < 2) {
    ctx.state.status = "WAITING";
  }
  ctx.state.restartRequestedBy = null;

  const roomCode = ctx.getRoomCode();
  const remainingPlayers = Object.values(ctx.state.players);
  const remainingPlayersCount = remainingPlayers.length;

  if (remainingPlayersCount === 0) {
    const hasTv = Object.keys(ctx.state.tvDisplays).length > 0;
    if (hasTv || ctx.tvLobbyDisconnectTimer) {
      // ТВ-экран в сети или возвращается в лобби. Не уничтожаем комнату, переводим в статус ожидания подключения
      ctx.state.status = "WAITING";
      ctx.broadcastStatus();
      return;
    }
    ctx.state.status = "EMPTY";
    ctx.state.gameState = null;
    unregisterRoom(roomCode);
    ctx.state.readyClients.clear();
  } else {
    if (ctx.state.status === "PLAYING") {
      const survivor = remainingPlayers.find(p => !p.isDisconnected);
      const winnerRole = ctx.state.mode === "SECRET_SERVICE"
        ? survivor?.role ?? null
        : playerWhoLeft.role === "KILLER" ? "DETECTIVE" : "KILLER";
      const nextState: GameState | null = ctx.state.gameState && {
        ...ctx.state.gameState,
        winner: winnerRole,
        gameEndReason: "OPPONENT_ABANDONED",
      };
      ctx.finishMatch(nextState, "OPPONENT_ABANDONED", () => {
        ctx.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
        ctx.broadcastRaw(JSON.stringify({
          type: "MATCH_OVER",
          winner: winnerRole,
          reason: "OPPONENT_ABANDONED",
          message: "Соперник не вернулся в игру по истечении 60 секунд. Зафиксировано техническое поражение.",
        }));
        ctx.broadcastStatus();
        ctx.broadcastState();
      }, playerWhoLeft);
      return;
    } else {
      ctx.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
      if (ctx.state.status !== "FINISHED") {
        ctx.state.status = "WAITING";
        restoreWaitingListing(ctx);
      }
    }
    ctx.broadcastStatus();
  }
}

export function scheduleDisconnectGrace(ctx: RoomContext, clientId: string): void {
  if (ctx.disposed || ctx.dualDisconnectTimer || ctx.disconnectTimers.has(clientId)) return;
  const timer = setTimeout(() => {
    if (ctx.disconnectTimers.get(clientId) === timer) handleIndividualGraceTimeout(ctx, clientId);
  }, DISCONNECT_GRACE_PERIOD_MS);

  ctx.disconnectTimers.set(clientId, timer);

  const players = Object.values(ctx.state.players);
  if (ctx.state.status === "PLAYING" && players.length >= 2 && players.every(p => p.isDisconnected)) {
    startDualDisconnect(ctx);
  }
}

export function startDualDisconnect(ctx: RoomContext): void {
  if (ctx.disposed || ctx.dualDisconnectTimer) return;
  for (const timer of ctx.disconnectTimers.values()) clearTimeout(timer);
  ctx.disconnectTimers.clear();
  if (Object.keys(ctx.state.players).length === 1) {
    handleDualDisconnectTimeout(ctx);
    return;
  }
  ctx.dualDisconnectStartedAt = Date.now();
  ctx.dualDisconnectTimer = setTimeout(() => handleDualDisconnectTimeout(ctx), DISCONNECT_GRACE_PERIOD_MS);
  ctx.broadcastRaw(JSON.stringify({
    type: "DUAL_DISCONNECT_PAUSE",
    gracePeriodMs: DISCONNECT_GRACE_PERIOD_MS,
  }));
  ctx.broadcastStatus();
}

export function closeRoomResources(ctx: RoomContext): void {
  if (ctx.disposed) return;
  ctx.disposed = true;
  clearTimeout(ctx.commitTimer);
  ctx.commitTimer = undefined;
  ctx.dualDisconnectStartedAt = null;
  for (const timer of ctx.heartbeats.values()) clearTimeout(timer);
  ctx.heartbeats.clear();
  clearTimeout(ctx.tvLobbyDisconnectTimer);
  ctx.tvLobbyDisconnectTimer = undefined;
  if (ctx.dualDisconnectTimer) {
    clearTimeout(ctx.dualDisconnectTimer);
    ctx.dualDisconnectTimer = null;
  }
  if (ctx.turnTimerState.timer) {
    clearTimeout(ctx.turnTimerState.timer);
    ctx.turnTimerState.timer = null;
  }
  for (const timer of ctx.disconnectTimers.values()) {
    clearTimeout(timer);
  }
  ctx.disconnectTimers.clear();
  // SEC-NET-07: при остановке сервера номера всех оставшихся гостей
  // должны быть возвращены в реестр, иначе они утекают навсегда.
  for (const player of Object.values(ctx.state.players)) {
    ctx.identities.get(player)?.controller.abort();
    ctx.identities.delete(player);
    if (player?.nickname) {
      guestRegistry.releaseByCallsign(player.nickname);
    }
  }
  ctx.state.restartRequestedBy = null;
  unregisterRoom(ctx.getRoomCode());
}
