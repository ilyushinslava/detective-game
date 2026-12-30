import { nextAgentIndex } from "../utils/gameLogic/boardCore";
import { GAME_MODES } from "../constants/gameMeta";
import { DEFAULT_BET, MAX_ONLINE_AGENTS, TURN_TIME_LIMIT_MS } from "../constants/gameRules";
import type { GameState } from "../types/game";
import { createInitialState, getWinningSpy } from "../utils/gameLogic";
import { guestRegistry } from "../utils/guestManager";
import { publicRoomsRegistry, restoreWaitingListing, unregisterRoom } from "./lobby";
import type { MatchIdentity, MatchResult, MatchResultStore } from "./matchResults";
import { getRoomConnections, type RoomContext } from "./roomBroadcast";
import type { PlayerInfo } from "./index";

export function logFailure(event: string, meta: {
  error?: unknown; roomId?: string; matchId?: string; actionType?: string;
}) {
  const error = meta.error instanceof Error ? meta.error : undefined;
  const code = error && "code" in error ? error.code : undefined;
  const safe = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value)
    && !/^local_tok_/i.test(value) ? value : undefined;
  console.error(JSON.stringify({
    event, ts: new Date().toISOString(), errName: safe(error?.name), errCode: safe(code),
    roomId: safe(meta.roomId)?.replace(/^.+(?=.{2}$)/, "***"), matchId: safe(meta.matchId), actionType: safe(meta.actionType),
  }));
}

// Общий таймер на процесс. После записи в журнал доставкой занимается хранилище.
const pendingResults = new Map<string, { store: MatchResultStore; result: MatchResult; attempt: number; due: number }>();
const retryDelays = [30_000, 60_000, 120_000, 240_000];
const maxPendingResults = 128;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let draining = false;

function scheduleResults(): void {
  if (draining || !pendingResults.size) return;
  clearTimeout(retryTimer);
  const due = Math.min(...Array.from(pendingResults.values(), job => job.due));
  retryTimer = setTimeout(drainResults, Math.max(0, due - Date.now()));
}

async function drainResults(): Promise<void> {
  draining = true;
  try {
    for (const [id, job] of pendingResults) {
      if (job.due > Date.now()) continue;
      try {
        await job.store.finalize(job.result);
      } catch (error) {
        if (!isJournaled(error)) {
          const delay = retryDelays[++job.attempt];
          if (delay !== undefined) {
            job.due = Date.now() + delay;
            continue;
          }
          logFailure("RESULT_RETRIES_EXHAUSTED", { error, matchId: id });
        }
      }
      pendingResults.delete(id);
    }
  } finally {
    draining = false;
    scheduleResults();
  }
}

function deferResult(store: MatchResultStore, result: MatchResult): void {
  if (pendingResults.has(result.matchId)) return;
  if (pendingResults.size >= maxPendingResults) {
    logFailure("RESULT_QUEUE_FULL", { matchId: result.matchId });
    return;
  }
  pendingResults.set(result.matchId, { store, result, attempt: 0, due: Date.now() + retryDelays[0] });
  scheduleResults();
}

function isJournaled(error: unknown): boolean {
  return error instanceof Error && "resultJournaled" in error && error.resultJournaled === true;
}

/** Случайный выбор новой личности шпиона из списка валидных id. */
export function pickRandomSpyIdentity(ids: string[], rng: () => number = Math.random): string | null {
  if (ids.length === 0) return null;
  return ids[Math.min(ids.length - 1, Math.floor(rng() * ids.length))];
}

export function beginMatch(ctx: RoomContext, online = false): void {
  if (ctx.state.gameState) ctx.state.gameState.turnCount = 0;
  ctx.matchStartedAt = Date.now();
  ctx.turnTimerState.pausedMatchMs = 0;
  ctx.turnTimerState.pausedAt = undefined;
  const players = Object.values(ctx.state.players);
  players.forEach((player, index) => { player.matchIndex = index; });
  const ordinaryOnline = online && !ctx.state.isPassAndPlay &&
    (players.length === 2 || (ctx.state.mode === "SECRET_SERVICE" && players.length >= 3 && players.length <= MAX_ONLINE_AGENTS)) &&
    players.every(({ clientType }) => clientType === "PLAYER") && Object.keys(ctx.state.tvDisplays).length === 0;
  ctx.matchFormat = ordinaryOnline
    ? (ctx.rematchReady ? "standalone_rematch" : "standalone_online")
    : undefined;
  ctx.rematchReady = false;
  const store = ctx.resultStore;
  if (!store) return;
  ctx.matchId = store.createMatchId();
  ctx.seats = new Map(players.map((player, seatNo) => {
    const prepared = ctx.identities.get(player);
    const identity = prepared?.identity;
    const profileId = !player.isDisconnected && !ctx.state.isPassAndPlay &&
      prepared?.round === ctx.identityRound && prepared.epoch === player.sessionEpoch &&
      identity?.status === "verified" && identity.expiresAt > Date.now() ? identity.profileId : undefined;
    const guest = prepared?.round === ctx.identityRound && prepared.epoch === player.sessionEpoch
      ? identity?.status === "guest"
      : undefined;
    prepared?.controller.abort();
    ctx.identities.delete(player);
    return [player, { seatNo, role: player.role, guest, ...store.createCredentials(), ...(profileId ? { profileId } : {}) }];
  }));
  ctx.identityRound += 1;
  for (const conn of getRoomConnections(ctx.room)) {
    const id = ctx.getClientIdByConnId(conn.id);
    if (id) ctx.sendRecovery(conn, ctx.state.players[id]);
  }
}

export function requestIdentity(ctx: RoomContext, conn: { send(message: string): void }): void {
  if (!ctx.verifyIdentity || ctx.state.status === "PLAYING" || ctx.state.isPassAndPlay) return;
  try {
    conn.send(JSON.stringify({ type: "MATCH_IDENTITY_REQUEST", round: ctx.identityRound }));
  } catch {
    // Reconnection will request a fresh identity for the same preparation.
  }
}

export async function prepareIdentity(
  ctx: RoomContext,
  conn: { id: string; send(message: string): void },
  round: unknown,
  token: unknown
): Promise<void> {
  const clientId = ctx.getClientIdByConnId(conn.id);
  const player = clientId ? ctx.state.players[clientId] : undefined;
  if (!ctx.verifyIdentity || !player || ctx.state.status === "PLAYING" ||
      player.isDisconnected || round !== ctx.identityRound) return;
  ctx.identities.get(player)?.controller.abort();
  ctx.identities.delete(player);
  if (token !== null && (typeof token !== "string" || token.length > 8192)) return;
  const pending = {
    round: ctx.identityRound,
    epoch: player.sessionEpoch,
    controller: new AbortController(),
    identity: undefined as MatchIdentity | undefined,
  };
  ctx.identities.set(player, pending);
  if (token === null) {
    pending.identity = { status: "guest" };
    return;
  }
  try {
    const identity = await ctx.verifyIdentity(token, pending.controller.signal);
    if (ctx.identities.get(player) === pending && ctx.identityRound === pending.round &&
        player.sessionEpoch === pending.epoch && player.connectionId === conn.id && !player.isDisconnected &&
        ctx.state.players[player.clientId] === player) {
      pending.identity = identity;
      conn.send(JSON.stringify({ type: "MATCH_IDENTITY_STATUS", round, status: identity.status }));
    }
  } catch {
    // An unavailable verifier leaves the seat eligible for guest recovery.
  }
}

export function sendRecovery(
  ctx: RoomContext,
  conn: { send(message: string): void },
  player: PlayerInfo
): void {
  const seat = ctx.seats.get(player);
  if (!seat) return;
  try {
    conn.send(JSON.stringify({
      type: "MATCH_RECOVERY", matchId: ctx.matchId, seatNo: seat.seatNo, key: seat.key, guest: seat.guest,
    }));
  } catch {
    // Delivery can be repeated on reconnect.
  }
}

export function finishMatch(
  ctx: RoomContext,
  nextState: GameState | null,
  reason: string,
  publish: () => void,
  abandoned?: PlayerInfo
): void {
  if (ctx.finalizing) return;
  ctx.clearTurnTimer();
  const winnerRole = nextState?.winner ?? null;
  const winningSpy = nextState && (!abandoned || nextState.winningSpyIndex !== undefined)
    ? getWinningSpy(nextState) : undefined;
  const finishedAt = new Date();
  const result: MatchResult | undefined = ctx.matchId && ctx.resultStore ? {
    matchId: ctx.matchId,
    mode: nextState?.mode ?? ctx.state.mode,
    finishedAt: finishedAt.toISOString(),
    durationSeconds: Math.max(0, Math.floor((finishedAt.getTime() - (ctx.matchStartedAt ?? finishedAt.getTime())) / 1000)),
    reason,
    ...(reason === "PLAYER_LEFT_EXPLICIT" && { turnCount: nextState?.turnCount ?? 0 }),
    winnerRole,
    // Только адаптер с подтверждёнными списаниями может указать ненулевой банк в квитанции.
    matchPot: 0,
    ...(ctx.matchFormat && ctx.matchStartedAt !== null
      ? { startedAt: new Date(ctx.matchStartedAt).toISOString(), format: ctx.matchFormat }
      : {}),
    seats: Array.from(ctx.seats, ([player, { seatNo, role, keyHash, profileId }]) => {
      const won = winningSpy
        ? nextState?.spies?.[seatNo] === winningSpy
        : abandoned ? player !== abandoned && !player.isDisconnected : role === winnerRole;
      return {
        seatNo, role, keyHash, ...(profileId ? { profileId } : {}),
        outcome: !winnerRole ? "annulled" : winnerRole === "DRAW" ? "draw" : won ? "win" : "loss",
        shiftsCount: nextState?.shiftsCount ?? 0,
        isFlawless: won && !nextState?.falseAccusations && !nextState?.lostClues && (role !== "DETECTIVE" || (nextState?.killCount ?? 0) === 0),
      };
    }),
  } : undefined;
  ctx.finalizing = true;
  const complete = () => {
    if (ctx.disposed) return;
    ctx.state.gameState = nextState;
    ctx.state.status = "FINISHED";
    ctx.commitTimer = undefined;
    ctx.finalizing = false;
    for (const conn of getRoomConnections(ctx.room)) {
      if (ctx.getClientIdByConnId(conn.id)) ctx.requestIdentity(conn);
    }
    publish();
  };
  let failures = 0;
  const retry = (error: unknown) => {
    if (ctx.disposed) return;
    logFailure("RESULT_WRITE_FAILED", { error, roomId: ctx.getRoomCode(), matchId: ctx.matchId, actionType: reason });
    const delay = ctx.resultRetryDelays[failures++];
    if (delay !== undefined) {
      ctx.commitTimer = setTimeout(commit, delay);
      return;
    }
    if (result && ctx.resultStore && !isJournaled(error)) deferResult(ctx.resultStore, result);
    complete();
  };
  const commit = () => {
    let pending: void | Promise<void>;
    try {
      pending = result ? ctx.resultStore?.finalize(result) : undefined;
    } catch (error) {
      retry(error);
      return;
    }
    if (pending) void pending.then(complete, retry);
    else complete();
  };
  commit();
}

export async function claimMatch(
  ctx: RoomContext,
  req: Request,
  url: URL,
  cors: Record<string, string>
): Promise<Response> {
  const respond = (status: number, body: string) => Response.json({ status: body }, {
    status, headers: { ...cors, "Cache-Control": "no-store" },
  });
  if (req.method !== "POST") return respond(405, "method_not_allowed");
  const matchId = url.searchParams.get("matchId") ?? "";
  const seatNo = url.searchParams.get("seatNo") ?? "";
  const key = req.headers.get("x-match-recovery-key") ?? "";
  const token = req.headers.get("authorization")?.match(/^Bearer (\S{1,8192})$/i)?.[1];
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(matchId) ||
      !/^\d{1,2}$/.test(seatNo) || !/^[A-Za-z0-9_-]{43}$/.test(key)) return respond(404, "not_found");
  if (!token) return respond(401, "invalid");
  if (!ctx.verifyIdentity || !ctx.resultStore) return respond(503, "unavailable");
  try {
    const receipt = await ctx.resultStore.recover(matchId, Number(seatNo), key);
    if (receipt?.matchId !== matchId || receipt.seat?.seatNo !== Number(seatNo)) return respond(404, "not_found");
    const identity = await ctx.verifyIdentity(token, req.signal);
    if (identity.status === "unavailable") return respond(503, "unavailable");
    if (identity.status !== "verified") return respond(401, identity.status);
    if (receipt.seat.profileId && receipt.seat.profileId !== identity.profileId) return respond(409, "conflict");
    const status = await ctx.resultStore.claim(matchId, Number(seatNo), key, identity.profileId);
    return respond(status === "not_found" ? 404 : status === "conflict" ? 409 : 200, status);
  } catch (error) {
    return respond(503, error instanceof Error && "code" in error && error.code === "PROFILE_SYNC_PENDING"
      ? "profile_sync_pending" : "unavailable");
  }
}

export async function recoverMatch(
  ctx: RoomContext,
  req: Request,
  url: URL,
  cors: Record<string, string>
): Promise<Response> {
  const headers = { ...cors, "Cache-Control": "no-store", "Content-Type": "application/json" };
  if (req.method !== "GET") return new Response(null, { status: 405, headers });
  const matchId = url.searchParams.get("matchId") ?? "";
  const seatNo = url.searchParams.get("seatNo") ?? "";
  const key = req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1];
  try {
    const result = key && /^[0-9a-f-]{36}$/i.test(matchId) && /^\d{1,2}$/.test(seatNo)
      ? await ctx.resultStore?.recover(matchId, Number(seatNo), key)
      : null;
    if (result && (result.matchId !== matchId || result.seat?.seatNo !== Number(seatNo))) return new Response(null, { status: 404, headers });
    if (result && "profileSync" in result && result.profileSync === "pending") {
      return Response.json({ code: "PROFILE_SYNC_PENDING", retryable: true }, { status: 503, headers });
    }
    if (result) return new Response(JSON.stringify(result), { headers });
    // Фоновая проверка не различает отсутствующий и ещё не готовый результат.
    // Прямое получение по ключу сохраняет прежний контракт 404.
    return new Response(null, { status: url.searchParams.get("poll") === "1" ? 204 : 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

export function handleInitRoom(
  ctx: RoomContext,
  action: any,
  sender: any,
  senderClientId: string | undefined,
  player: PlayerInfo | null,
  isTvSender: boolean
): void {
  if (!player?.isHost || !["WAITING", "READY_TO_START"].includes(ctx.state.status)) return;
  const mode = action.payload?.mode || ctx.state.mode || "MANIAC_VS_OPERATIVE";
  ctx.state.mode = mode;
  if (!ctx.state.gameState || ctx.state.gameState.mode !== mode) {
    ctx.state.gameState = dealLobbyMatch(ctx);
  }
  ctx.broadcastStatus();
  ctx.broadcastState();
  try {
    const playerIndex = senderClientId ? ctx.playerIndex(senderClientId) : -1;
    const masked = isTvSender
      ? ctx.maskStateForTv(ctx.state.gameState)
      : ctx.maskStateForPlayer(
          ctx.state.gameState,
          player?.role,
          player?.isHost,
          ctx.state.isPassAndPlay,
          playerIndex
        );
    sender?.send(
      JSON.stringify({
        type: "STATE_SNAPSHOT",
        state: masked,
        gameState: masked,
        role: isTvSender ? "SPECTATOR" : player?.role,
        status: ctx.state.status,
      })
    );
  } catch (_) {}
}

export function removeRoomPlayer(ctx: RoomContext, id: string): void {
  const player = ctx.state.players[id];
  clearTimeout(ctx.disconnectTimers.get(id));
  ctx.disconnectTimers.delete(id);
  if (player?.nickname) guestRegistry.releaseByCallsign(player.nickname);
  ctx.identities.get(player)?.controller.abort();
  ctx.identities.delete(player);
  delete ctx.state.players[id];
  ctx.state.readyClients.delete(id);
  if (!player?.isHost || ctx.isTvParty) return;

  // Окно совместимости допустимо только при восстановлении того же владельца.
  ctx.state.hostToken = null;
  ctx.state.previousHostToken = null;
  ctx.state.previousHostTokenExpiresAt = 0;
  const remaining = Object.values(ctx.state.players);
  const successor = remaining.find(p => !p.isDisconnected) ?? remaining[0];
  if (successor) successor.isHost = true;
}

export function releaseDisconnectedPhones(ctx: RoomContext): void {
  if (!ctx.isTvParty) return;
  if (ctx.dualDisconnectTimer) clearTimeout(ctx.dualDisconnectTimer);
  ctx.dualDisconnectTimer = null;
  ctx.dualDisconnectStartedAt = null;
  for (const [id, player] of Object.entries(ctx.state.players)) {
    if (player.isDisconnected) removeRoomPlayer(ctx, id);
  }
  ctx.seats.clear();
}

export function handlePlayerLeftExplicit(
  ctx: RoomContext,
  senderClientId: string | undefined
): void {
  if (!senderClientId || !ctx.state.players[senderClientId]) return;
  const leaving = ctx.state.players[senderClientId];
  const index = ctx.playerIndex(senderClientId);
  const game = ctx.state.gameState;
  removeRoomPlayer(ctx, senderClientId);
  if (ctx.state.status === "READY_TO_START" && ctx.state.readyClients.size < 2) {
    ctx.state.status = "WAITING";
  }
  ctx.state.restartRequestedBy = null;

  const roomCode = ctx.getRoomCode();
  const remainingPlayers = Object.values(ctx.state.players);
  const remainingPlayersCount = remainingPlayers.length;

  if (remainingPlayersCount === 0) {
    ctx.clearTurnTimer();
    const hasTv = Object.keys(ctx.state.tvDisplays).length > 0 || Boolean(ctx.tvLobbyDisconnectTimer);
    ctx.state.status = hasTv ? "WAITING" : "EMPTY";
    ctx.state.gameState = null;
    if (!hasTv) unregisterRoom(roomCode);
    ctx.state.readyClients.clear();
    if (hasTv) ctx.broadcastStatus();
    return;
  }

  if (ctx.state.status === "PLAYING") {
    if (game?.mode === "SECRET_SERVICE" && game.spies && game.spies.length > 2 && game.spies[index]) {
      // Не сдвигаем места: квитанции, маскирование и отметки на поле используют исходные индексы.
      leaving.isDisconnected = true;
      const spies = game.spies.map((spy, i) => i === index ? { ...spy, departed: true, secretId: "" } : spy);
      // У остальных отключённых игроков ещё есть время вернуться.
      const allOffline = remainingPlayers.every(player => player.isDisconnected);
      if (remainingPlayers.length === 1 && allOffline) {
        ctx.state.gameState = { ...game, spies };
        ctx.startDualDisconnect();
        return;
      }
      if (remainingPlayers.length === 1) {
        const survivor = ctx.playerIndex(remainingPlayers[0].clientId);
        const winner = survivor === 0 ? "KILLER" : "DETECTIVE";
        ctx.finishMatch({ ...game, spies, winner, winningSpyIndex: survivor, gameEndReason: "OPPONENT_ABANDONED" },
          "OPPONENT_ABANDONED", () => { ctx.broadcastStatus(); ctx.broadcastState(); }, leaving);
        return;
      }
      const passed = index === (game.activeSpyIndex ?? 0);
      const activeSpyIndex = passed ? nextAgentIndex({ ...game, spies }) : game.activeSpyIndex ?? 0;
      ctx.state.gameState = { ...game, spies, activeSpyIndex, detectiveSecretId: spies[activeSpyIndex].secretId,
        ...(passed && { lastShift: null, blockedShift: null, turnCount: (game.turnCount ?? 0) + 1 }) };
      if (passed) {
        ctx.startTurnTimer(game.currentTurn, ctx.turnTimerState.totalDurationMs || TURN_TIME_LIMIT_MS);
        if (ctx.pausedByTv) ctx.pauseTurnTimer();
      }
      if (allOffline) ctx.startDualDisconnect();
      else ctx.broadcastStatus();
      ctx.broadcastState();
      return;
    }
    const survivor = remainingPlayers.find(p => !p.isDisconnected) ?? remainingPlayers[0];
    const winnerRole = ctx.state.mode === "SECRET_SERVICE"
      ? survivor?.role ?? null
      : leaving.role === "KILLER" ? "DETECTIVE" : "KILLER";
    const nextState: GameState | null = ctx.state.gameState && {
      ...ctx.state.gameState,
      winner: winnerRole,
      gameEndReason: "PLAYER_LEFT_EXPLICIT",
    };
    ctx.finishMatch(nextState, "PLAYER_LEFT_EXPLICIT", () => {
      ctx.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
      ctx.broadcastStatus();
      ctx.broadcastState();
    }, leaving);
    return;
  }

  ctx.broadcastRaw(JSON.stringify({ type: "OPPONENT_LEFT" }));
  if (ctx.state.status !== "FINISHED") {
    ctx.state.status = "WAITING";
    restoreWaitingListing(ctx);
  }
  ctx.broadcastStatus();
}

function dealLobbyMatch(ctx: RoomContext): GameState {
  const count = Math.max(2, Object.keys(ctx.state.players).length);
  for (const player of Object.values(ctx.state.players)) delete player.matchIndex;
  // До следующего beginMatch маскировка использует порядок нового состава.
  ctx.seats.clear();
  ctx.state.readyClients.clear();
  const game = createInitialState(ctx.state.mode, "ONLINE", "KILLER", count);
  game.matchBet = ctx.state.bet ?? DEFAULT_BET;
  game.matchPot = game.matchBet * count;
  return game;
}

export function handleRestartFlow(
  ctx: RoomContext,
  action: any,
  sender: any,
  senderClientId: string | undefined,
  player: PlayerInfo | null
): boolean {
  if (action.type === "REQUEST_RESTART") {
    if (ctx.state.status !== "FINISHED" || !player || ctx.state.restartRequestedBy) return true;
    ctx.state.pendingRematchMode = action.payload?.rematchMode || "SWAP";
    ctx.state.restartRequestedBy = senderClientId;
    ctx.broadcastRaw(
      JSON.stringify({
        type: "REQUEST_RESTART",
        payload: { requestedBy: player.isHost ? "HOST" : "GUEST", rematchMode: ctx.state.pendingRematchMode },
      })
    );
    return true;
  }

  if (action.type === "REJECT_RESTART") {
    if (ctx.state.status !== "FINISHED" || !ctx.state.restartRequestedBy) return true;
    ctx.state.restartRequestedBy = null;
    ctx.state.pendingRematchMode = undefined;
    ctx.broadcastRaw(JSON.stringify({ type: "REJECT_RESTART" }));
    return true;
  }

  if (action.type === "CONFIRM_RESTART") {
    if (ctx.state.status !== "FINISHED") {
      try {
        sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "MATCH_NOT_FINISHED" }));
      } catch (_err) {}
      console.warn("[GameRoomServer] Action rejected: CONFIRM_RESTART only allowed when match is FINISHED.");
      return true;
    }

    const restartRequestedBy = ctx.state.restartRequestedBy;
    const hostPlayer = Object.values(ctx.state.players).find((p) => p.isHost);
    const isHostConsentGiven = Boolean(restartRequestedBy && hostPlayer && restartRequestedBy === hostPlayer.clientId);

    if (!player?.isHost && !isHostConsentGiven) {
      try {
        sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
      } catch (_err) {}
      console.warn("[GameRoomServer] Action rejected: CONFIRM_RESTART can only be initiated by host or with host consent.");
      return true;
    }

    const isParticipant = Boolean(
      player &&
      (player.clientType as string) !== "TV_DISPLAY" &&
      (player.role as string) !== "SPECTATOR"
    );

    if (!restartRequestedBy || !isParticipant || senderClientId === restartRequestedBy) {
      try {
        sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_AUTHORIZED_RESTART" }));
      } catch (_err) {}
      console.warn("[GameRoomServer] Action rejected: CONFIRM_RESTART not authorized.");
      return true;
    }
    ctx.state.restartRequestedBy = null;
    const playerIds = Object.keys(ctx.state.players || {});
    const mode = ctx.state.pendingRematchMode;
    ctx.state.pendingRematchMode = undefined;
    if (ctx.state.mode === "SECRET_SERVICE" && playerIds.length > 2) {
      // Как в spyCatch, роль кодирует первое место и остальные, ход задаёт activeSpyIndex.
      playerIds.forEach((id, index) => {
        ctx.state.players[id].role = index === 0 ? "KILLER" : "DETECTIVE";
      });
    } else if (playerIds.length === 2) {
      if (mode === "RANDOM") {
        const firstIsKiller = Math.random() < 0.5;
        ctx.state.players[playerIds[0]].role = firstIsKiller ? "KILLER" : "DETECTIVE";
        ctx.state.players[playerIds[1]].role = firstIsKiller ? "DETECTIVE" : "KILLER";
      } else if (mode === "SWAP" || !mode) {
        const prevRole0 = ctx.state.players[playerIds[0]].role;
        ctx.state.players[playerIds[0]].role = prevRole0 === "KILLER" ? "DETECTIVE" : "KILLER";
        ctx.state.players[playerIds[1]].role = prevRole0 === "KILLER" ? "KILLER" : "DETECTIVE";
      }
    }
    ctx.state.status = "READY_TO_START";
    ctx.rematchReady = Boolean(ctx.matchFormat);
    ctx.state.gameState = dealLobbyMatch(ctx);
    ctx.broadcastStatus();
    ctx.broadcastState();
    return true;
  }

  return false;
}

export function handleChangeSettings(
  ctx: RoomContext,
  action: any,
  sender: any,
  player: PlayerInfo | null,
  isTvSender: boolean
): void {
  if (!player?.isHost && !(ctx.isTvParty && isTvSender)) {
    try {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "NOT_HOST" }));
    } catch (_err) {}
    console.warn("[GameRoomServer] Action rejected: CHANGE_SETTINGS can only be initiated by host or TV display.");
    return;
  }
  if (ctx.state.status !== "WAITING" && ctx.state.status !== "READY_TO_START") {
    try {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_PHASE" }));
    } catch (_err) {}
    return;
  }
  const distribution = action.payload?.roleDistribution;
  if (distribution !== undefined && !["HOST_KILLER", "HOST_DETECTIVE", "RANDOM"].includes(distribution)) {
    sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "INVALID_ROLE_DISTRIBUTION" }));
    return;
  }
  const distributionChanged = distribution !== undefined && distribution !== ctx.state.roleDistribution;
  const modeChanged = action.payload?.mode && action.payload.mode !== ctx.state.mode;
  if (modeChanged) {
    if (Object.keys(ctx.state.players).length > ctx.getMaxPlayersForMode(action.payload.mode)) {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: "TOO_MANY_PLAYERS" }));
      return;
    }
    ctx.state.mode = action.payload.mode;
    const listing = publicRoomsRegistry.get(ctx.getRoomCode());
    if (listing) {
      listing.mode = ctx.state.mode;
      listing.maxPlayers = ctx.getMaxPlayersForMode(ctx.state.mode);
    }
  }
  if (distributionChanged) {
    ctx.state.roleDistribution = distribution;
    const playerIds = Object.keys(ctx.state.players);
    const hostId = playerIds.find((id) => ctx.state.players[id].isHost) ?? playerIds[0];
    const guestId = playerIds.find((id) => id !== hostId);
    if (hostId && guestId) {
      if (ctx.state.roleDistribution === "HOST_KILLER") {
        ctx.state.players[hostId].role = "KILLER";
        ctx.state.players[guestId].role = "DETECTIVE";
      } else if (ctx.state.roleDistribution === "HOST_DETECTIVE") {
        ctx.state.players[hostId].role = "DETECTIVE";
        ctx.state.players[guestId].role = "KILLER";
      } else if (ctx.state.roleDistribution === "RANDOM") {
        const hostIsKiller = Math.random() < 0.5;
        ctx.state.players[hostId].role = hostIsKiller ? "KILLER" : "DETECTIVE";
        ctx.state.players[guestId].role = hostIsKiller ? "DETECTIVE" : "KILLER";
      }
    }
  }
  const changed = modeChanged || distributionChanged;
  if (changed) {
    if (ctx.isTvParty) {
      ctx.state.readyClients.clear();
      ctx.state.status = "WAITING";
    } else {
      ctx.state.gameState = dealLobbyMatch(ctx);
    }
  }
  ctx.broadcastStatus();
  if (changed && !ctx.isTvParty) ctx.broadcastState();
}

function readyRoster(ctx: RoomContext, sharedPhone = false): boolean {
  const players = Object.entries(ctx.state.players);
  if (!Object.values(GAME_MODES).includes(ctx.state.mode) ||
      players.length > ctx.getMaxPlayersForMode(ctx.state.mode)) return false;
  if (sharedPhone) return players.length === 1 && !players[0][1].isDisconnected;
  return players.length >= 2 && players.every(([id, p]) =>
    !p.isDisconnected && ctx.state.readyClients.has(id));
}

export function handleStartMatch(
  ctx: RoomContext,
  action: any,
  sender: any,
  player: PlayerInfo | null,
  isTvSender: boolean
): void {
  if (ctx.isTvParty ? !isTvSender : !player?.isHost) {
    try {
      sender.send(JSON.stringify({
        type: "ACTION_REJECTED",
        reason: ctx.isTvParty ? "TV_START_REQUIRED" : "NOT_HOST",
      }));
    } catch (_err) {}
    return;
  }
  if (ctx.state.status !== "WAITING" && ctx.state.status !== "READY_TO_START") return;
  const requestedPassAndPlay = Boolean(action.payload?.isPassAndPlay);
  if (requestedPassAndPlay && !(ctx.isTvParty && isTvSender)) {
    try {
      sender.send(JSON.stringify({
        type: "ACTION_REJECTED",
        reason: "PASS_AND_PLAY_FORBIDDEN",
      }));
    } catch (_err) {}
    return;
  }
  const isPassAndPlay = requestedPassAndPlay && ctx.isTvParty && isTvSender;
  const mode = action.payload?.mode ?? ctx.state.mode;
  if (mode !== ctx.state.mode || !readyRoster(ctx, isPassAndPlay) ||
      (isTvSender && !isPassAndPlay && ctx.state.status !== "READY_TO_START")) {
    try {
      sender.send(JSON.stringify({ type: "ACTION_REJECTED", reason: mode !== ctx.state.mode ? "INVALID_MODE" : "INVALID_PHASE" }));
    } catch (_err) {}
    return;
  }
  ctx.pausedByTv = false;
  ctx.state.status = "PLAYING";
  ctx.state.isPassAndPlay = isPassAndPlay;
  const playerKeys = Object.keys(ctx.state.players);
  const p2Name = playerKeys[1] ? ctx.state.players[playerKeys[1]].nickname : "Player 2";
  ctx.state.gameState = createInitialState(
    mode,
    "ONLINE",
    "KILLER",
    Math.max(2, playerKeys.length),
    undefined,
    undefined,
    p2Name
  );
  const currentBet = ctx.state.bet || DEFAULT_BET;
  const playersCount = Math.max(2, playerKeys.length);
  ctx.state.gameState.matchBet = currentBet;
  ctx.state.gameState.matchPot = currentBet * playersCount;
  if (!ctx.isTvParty) unregisterRoom(ctx.getRoomCode());
  ctx.beginMatch(!isTvSender);
  // Запускаем серверный таймер хода при старте матча (START_MATCH),
  // а не только при рестарте ТВ.
  ctx.startTurnTimer(ctx.state.gameState.currentTurn || "KILLER", TURN_TIME_LIMIT_MS);
  ctx.broadcastStatus();
  ctx.broadcastState();
}

export function startReadyOnlineMatch(ctx: RoomContext): boolean {
  if (ctx.isTvParty || Object.keys(ctx.state.tvDisplays).length ||
      (ctx.state.status !== "WAITING" && ctx.state.status !== "READY_TO_START") ||
      !readyRoster(ctx)) return false;
  ctx.pausedByTv = false;
  ctx.state.status = "PLAYING";
  unregisterRoom(ctx.getRoomCode());
  const players = Object.values(ctx.state.players);
  const redeal = ctx.state.mode === "SECRET_SERVICE" && ctx.state.gameState?.spies?.length !== players.length;
  if (redeal) {
    ctx.state.gameState = dealLobbyMatch(ctx);
    if (players.length > 2 || players[0].role === players[1].role) {
      players.forEach((p, index) => { p.role = index === 0 ? "KILLER" : "DETECTIVE"; });
    }
  }
  ctx.beginMatch(ctx.state.gameState?.opponent === "ONLINE");
  // Запускаем серверный таймер хода при переходе в PLAYING по готовности
  // обоих игроков (PLAYER_READY), без ТВ-экрана.
  if (ctx.state.gameState) {
    ctx.startTurnTimer(ctx.state.gameState.currentTurn || "KILLER", TURN_TIME_LIMIT_MS);
  }
  ctx.broadcastRaw(JSON.stringify({ type: "ALL_PLAYERS_READY" }));
  return true;
}

export function handlePlayerReady(
  ctx: RoomContext,
  action: any,
  senderClientId: string | undefined,
  player: PlayerInfo | null
): boolean {
  if (action.type === "PLAYER_READY") {
    if (ctx.state.status !== "WAITING" && ctx.state.status !== "READY_TO_START") return true;
    if (!player || player.isDisconnected) return true;
    if (senderClientId) {
      ctx.state.readyClients.add(senderClientId);
    }
    if (ctx.isTvParty || Object.keys(ctx.state.tvDisplays).length > 0) {
      if (readyRoster(ctx)) ctx.state.status = "READY_TO_START";
    } else if (startReadyOnlineMatch(ctx)) {
      ctx.broadcastState();
    }
    ctx.broadcastStatus();
    return true;
  }

  if (action.type === "PLAYER_UNREADY") {
    if (ctx.state.status !== "WAITING" && ctx.state.status !== "READY_TO_START") return true;
    if (senderClientId) {
      ctx.state.readyClients.delete(senderClientId);
    }
    if (ctx.state.status === "READY_TO_START") {
      ctx.state.status = "WAITING";
    }
    ctx.broadcastStatus();
    return true;
  }

  return false;
}
