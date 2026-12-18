import type { GameModeType, GameState, Role } from "../types/game";
import type { RoomStatusPayload, RoomStatusPlayer } from "../types/multiplayer";
import type { MatchIdentity, MatchResult, MatchResultStore, VerifyMatchIdentity } from "./matchResults";
import { publicRoomsRegistry, roomToMorseRegistry } from "./lobby";
import { maskStateForPlayer as maskPlayerState, maskStateForTv as maskTvState } from "./stateMasking";
import type { PlayerInfo, ServerRoomState } from "./index";

export interface TurnTimerState {
  role: Role | null;
  remainingMs: number;
  timer: ReturnType<typeof setTimeout> | null;
  startedAt: number;
  totalDurationMs: number;
  isPaused: boolean;
}

export interface RoomContext {
  room: any;
  state: ServerRoomState;
  isTvParty: boolean;
  tvSessionToken?: string;
  tvLobbyDisconnectTimer?: ReturnType<typeof setTimeout>;
  tvLobbyClosed: boolean;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  dualDisconnectTimer: ReturnType<typeof setTimeout> | null;
  dualDisconnectStartedAt: number | null;
  matchStartedAt: number | null;
  matchFormat?: MatchResult["format"];
  rematchReady: boolean;
  matchId?: string;
  seats: Map<PlayerInfo, { seatNo: number; key: string; keyHash: string; role: Role; profileId?: string; guest?: boolean }>;
  identityRound: number;
  identities: WeakMap<PlayerInfo, {
    round: number;
    epoch: number | undefined;
    controller: AbortController;
    identity?: MatchIdentity;
  }>;
  finalizing: boolean;
  disposed: boolean;
  commitTimer?: ReturnType<typeof setTimeout>;
  turnTimerState: TurnTimerState;
  pausedByTv: boolean;
  heartbeats: Map<string, ReturnType<typeof setTimeout>>;
  resultStore?: MatchResultStore;
  verifyIdentity?: VerifyMatchIdentity;
  getRoomCode(): string;
  getMorseCode(): string;
  reserveMorseCode(conn: any): string;
  getMaxPlayersForMode(mode: GameModeType): number;
  getClientIdByConnId(connId: string): string | undefined;
  playerIndex(clientId: string): number;
  ownsTurn(clientId: string): boolean;
  broadcastRaw(msg: string): void;
  broadcastStatus(): void;
  broadcastState(): void;
  maskStateForTv(state: GameState): GameState;
  maskStateForPlayer(
    state: GameState,
    role?: Role,
    isHost?: boolean,
    isPassAndPlay?: boolean,
    playerIndex?: number
  ): GameState;
  startTurnTimer(role: Role, durationMs?: number): void;
  pauseTurnTimer(): void;
  resumeTurnTimer(): void;
  clearTurnTimer(): void;
  beginMatch(online?: boolean): void;
  finishMatch(nextState: GameState | null, reason: string, publish: () => void, abandoned?: PlayerInfo): void;
  requestIdentity(conn: { send(message: string): void }): void;
  sendRecovery(conn: { send(message: string): void }, player: PlayerInfo): void;
  closeTvLobby(): void;
  close(): void;
}

export function getRoomConnections(room: any): any[] {
  if (room?._connectionsMap) {
    return Array.from(room._connectionsMap.values());
  }
  if (typeof room?.getConnections === "function") {
    return Array.from(room.getConnections());
  }
  return [];
}

export function remainingTurnMs(turnTimerState: TurnTimerState): number {
  const { remainingMs, timer, isPaused, startedAt } = turnTimerState;
  return timer && !isPaused ? Math.max(0, remainingMs - (Date.now() - startedAt)) : remainingMs;
}

export function withDuelClock(ctx: RoomContext, state: GameState): GameState {
  if (state.mode !== "LINE_UP" || ctx.state.status !== "PLAYING") return state;
  return {
    ...state,
    duelClock: { remainingMs: remainingTurnMs(ctx.turnTimerState), paused: ctx.turnTimerState.isPaused },
  };
}

export function maskRoomStateForTv(ctx: RoomContext, state: GameState): GameState {
  const isFinished = ctx.state.status === "FINISHED";
  const elapsedSec = (state.winner || isFinished) && ctx.matchStartedAt
    ? Math.max(0, Math.floor((Date.now() - ctx.matchStartedAt) / 1000))
    : undefined;
  const masked = withDuelClock(ctx, maskTvState(state, isFinished, elapsedSec));
  if (state.winner && state.mode !== "SECRET_SERVICE" && !ctx.state.isPassAndPlay) {
    const tvFinalNames = Object.fromEntries(Object.values(ctx.state.players).map((p) => [p.role, p.nickname]));
    return { ...masked, tvFinalNames };
  }
  if (ctx.state.status !== "PLAYING" || state.winner) return masked;
  return { ...masked, tvClock: { remainingMs: remainingTurnMs(ctx.turnTimerState), paused: ctx.turnTimerState.isPaused } };
}

export function maskRoomStateForPlayer(
  ctx: RoomContext,
  state: GameState,
  role?: Role,
  isHost?: boolean,
  isPassAndPlay?: boolean,
  playerIndex?: number
): GameState {
  return withDuelClock(ctx, maskPlayerState(state, role, isHost, isPassAndPlay, playerIndex));
}

export function sendToTvDisplays(ctx: RoomContext, payload: string): void {
  const tvDisplays = Object.values(ctx.state.tvDisplays || {});
  if (tvDisplays.length === 0) return;

  const tvConnectionIds = new Set(
    tvDisplays
      .map((tv) => tv?.connectionId)
      .filter((id): id is string => typeof id === "string")
  );
  if (tvConnectionIds.size === 0) return;

  const connections = getRoomConnections(ctx.room);
  if (connections.length === 0) return;

  for (const conn of connections) {
    if (!conn || typeof conn.id !== "string") continue;
    if (!tvConnectionIds.has(conn.id)) continue;
    try {
      conn.send(payload);
    } catch (_err) {
      // Один сломанный ТВ-коннект не должен мешать остальным.
    }
  }
}

export function notifyTvDisplaysOfRejection(ctx: RoomContext): void {
  sendToTvDisplays(ctx, JSON.stringify({ type: "ACTION_REJECTED" }));
}

export function broadcastRaw(ctx: RoomContext, msg: string): void {
  try {
    const connections = getRoomConnections(ctx.room);
    for (const conn of connections) {
      if (!conn) continue;
      if (typeof conn.readyState === "number" && conn.readyState !== 1) continue;
      try {
        conn.send(msg);
      } catch (_err) {}
    }
  } catch (_err) {}
}

export function broadcastStatus(ctx: RoomContext): void {
  const roomCode = ctx.getRoomCode();
  const roomMeta = publicRoomsRegistry.get(roomCode);
  if (ctx.isTvParty && roomMeta) {
    roomMeta.status = ctx.state.status;
    roomMeta.mode = ctx.state.mode;
    roomMeta.playersCount = Object.values(ctx.state.players).filter((player) => !player.isDisconnected).length;
  }

  const players = Object.fromEntries(
    Object.entries(ctx.state.players).map(([id, player]) => {
      const { clientId, nickname, isHost, clientType, isDisconnected, isBackground } = player;
      const card: RoomStatusPlayer = { clientId, nickname, isHost, clientType, isDisconnected, isBackground };
      return [id, card];
    })
  );
  const payload: RoomStatusPayload = {
    type: "ROOM_STATUS",
    status: ctx.state.status,
    roomCode,
    morseCode: ctx.isTvParty ? (roomToMorseRegistry.get(roomCode) ?? "") : ctx.getMorseCode(),
    mode: ctx.state.mode,
    roleDistribution: ctx.state.roleDistribution || "RANDOM",
    players,
    isReady: ctx.state.status === "READY_TO_START" || ctx.state.status === "PLAYING",
    ready: ctx.state.status === "READY_TO_START" || ctx.state.status === "PLAYING",
    readyClients: Array.from(ctx.state.readyClients),
    hasTvDisplay: Object.keys(ctx.state.tvDisplays).length > 0,
    ...(ctx.tvLobbyDisconnectTimer ? { tvReconnecting: true } : {}),
    isPassAndPlay: Boolean(ctx.state.isPassAndPlay),
  };
  const publicStatus = JSON.stringify(payload);
  const tvConnectionIds = new Set(Object.values(ctx.state.tvDisplays).map((tv) => tv.connectionId));
  const connections = getRoomConnections(ctx.room);
  for (const conn of connections) {
    if (!conn || (typeof conn.readyState === "number" && conn.readyState !== 1)) continue;
    const clientId = tvConnectionIds.has(conn.id) ? undefined : ctx.getClientIdByConnId(conn.id);
    const player = clientId ? ctx.state.players[clientId] : undefined;
    try {
      conn.send(clientId && player && !player.isDisconnected
        ? JSON.stringify({
            ...payload,
            players: { ...players, [clientId]: { ...players[clientId], role: player.role } },
          })
        : publicStatus);
    } catch {
      // Остальные соединения продолжают получать статус.
    }
  }
}

export function broadcastState(ctx: RoomContext): void {
  if (!ctx.state.gameState) return;

  const connections = getRoomConnections(ctx.room);

  for (const conn of connections) {
    // Проверяем, ТВ ли это
    const isTv = Object.values(ctx.state.tvDisplays).some(
      (tv) => tv.connectionId === conn.id
    );

    if (isTv) {
      const tvMaskedState = ctx.maskStateForTv(ctx.state.gameState);
      try {
        conn.send(
          JSON.stringify({
            type: "STATE_UPDATE",
            state: tvMaskedState,
            gameState: tvMaskedState,
            role: "SPECTATOR",
            status: ctx.state.status,
            isPassAndPlay: Boolean(ctx.state.isPassAndPlay),
          })
        );
        conn.send(
          JSON.stringify({
            type: "SYNC_STATE",
            state: tvMaskedState,
            gameState: tvMaskedState,
            role: "SPECTATOR",
            status: ctx.state.status,
            isPassAndPlay: Boolean(ctx.state.isPassAndPlay),
          })
        );
      } catch (_err) {}
      continue;
    }

    const clientId = ctx.getClientIdByConnId(conn.id);
    const player = clientId ? ctx.state.players[clientId] : null;
    const playerIndex = clientId ? ctx.playerIndex(clientId) : -1;
    const maskedState = ctx.maskStateForPlayer(
      ctx.state.gameState,
      player?.role,
      player?.isHost,
      ctx.state.isPassAndPlay,
      playerIndex
    );

    try {
      conn.send(
        JSON.stringify({
          type: "STATE_UPDATE",
          state: maskedState,
          gameState: maskedState,
          role: player?.role,
          status: ctx.state.status,
          isPassAndPlay: Boolean(ctx.state.isPassAndPlay),
        })
      );
      conn.send(
        JSON.stringify({
          type: "SYNC_STATE",
          state: maskedState,
          gameState: maskedState,
          role: player?.role,
          status: ctx.state.status,
          isPassAndPlay: Boolean(ctx.state.isPassAndPlay),
        })
      );
    } catch (_err) {}
  }
}
