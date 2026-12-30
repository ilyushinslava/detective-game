import { logFailure } from './lifecycle.mjs';
import { createMatchResultSender, startMatchResultDelivery } from '../../server-match-delivery.mjs';
import { extractValidRoomId, sendHandlerResponse, sendJson } from './httpHelpers.mjs';
import { getNodeClientIp } from './profileRoutes.mjs';

export function createRooms({
  GameRoomServer,
  EMPTY_ROOM_CLEANUP_DELAY_MS,
  verifyIdentity,
  matchResults,
  profileStore,
  isCloudSupabaseEnabled,
}) {
  // Запись задания и результата атомарна. После сбоя читаем именно первый сохранённый итог.
  function syncProfiles(matchId) {
    const result = matchResults.pendingProfileResult(matchId);
    if (!result) return;
    try {
      profileStore.recordFinalizedServerMatch(result, { isTvParty: !result.format });
      matchResults.completeProfiles(matchId, profileStore.paidPot(matchId));
    } catch (cause) {
      throw Object.assign(new Error('Результат сохранён, запись профиля ожидает повтора', { cause }), {
        code: 'PROFILE_SYNC_PENDING',
        resultJournaled: true,
      });
    }
  }

  const roomResultStore = {
    createMatchId: () => matchResults.createMatchId(),
    createCredentials: () => matchResults.createCredentials(),
    recover: (matchId, seatNo, key) => matchResults.recover(matchId, seatNo, key),
    finalize(result) {
      matchResults.finalize({ ...result, matchPot: 0 }, !isCloudSupabaseEnabled);
      if (!isCloudSupabaseEnabled) syncProfiles(result.matchId);
    },
    claim(matchId, seatNo, key, profileId) {
      const status = matchResults.claim(matchId, seatNo, key, profileId, !isCloudSupabaseEnabled);
      if (!isCloudSupabaseEnabled && (status === 'bound' || status === 'already_bound')) {
        syncProfiles(matchId);
      }
      return status;
    },
  };

  function retryProfileWrites() {
    let pending;
    try {
      pending = matchResults.pendingProfileIds();
    } catch (error) {
      logFailure('PROFILE_QUEUE_UNAVAILABLE', { error });
      return;
    }
    for (const id of pending) {
      try {
        syncProfiles(id);
      } catch (error) {
        logFailure('PROFILE_SYNC_PENDING', { error, matchId: id });
      }
    }
  }

  const rooms = new Map();

  function getOrCreateRoom(roomId) {
    let entry = rooms.get(roomId);
    if (!entry) {
      const roomCtx = new StandaloneRoomContext(roomId);
      roomCtx.watchHeartbeat = true;
      const server = new GameRoomServer(roomCtx, roomResultStore, verifyIdentity);
      entry = {
        roomCtx,
        server,
        generation: 1,
        cleanupTimer: null,
        cleanupScheduledAt: null,
      };
      rooms.set(roomId, entry);
    }
    return entry;
  }

  function scheduleRoomCleanup(roomId, entry) {
    if (entry.cleanupTimer || entry.roomCtx._connectionsMap.size) return;
    const generation = ++entry.generation;
    entry.cleanupScheduledAt = Date.now() + EMPTY_ROOM_CLEANUP_DELAY_MS;
    entry.cleanupTimer = setTimeout(() => {
      if (rooms.get(roomId) !== entry || entry.generation !== generation) return;
      entry.cleanupTimer = null;
      entry.cleanupScheduledAt = null;
      if (entry.roomCtx._connectionsMap.size) return;
      // Фоновая доставка после исчерпания попыток уже не удерживает комнату.
      if (entry.server.hasPendingResult) return scheduleRoomCleanup(roomId, entry);
      try {
        entry.server.dispose();
        rooms.delete(roomId);
      } catch (error) {
        logFailure('ROOM_CLEANUP_FAILED', { error, roomId });
        scheduleRoomCleanup(roomId, entry);
      }
    }, EMPTY_ROOM_CLEANUP_DELAY_MS);
  }

  function resolveStakeSeat(matchId, seatNo, key) {
    if (isCloudSupabaseEnabled || !matchId || !key || !Number.isInteger(seatNo)) return null;
    for (const { server } of rooms.values()) {
      if (server.matchId !== matchId || server.state.status !== 'PLAYING' || server.hasPendingResult) continue;
      const seats = [...server.seats.values()];
      const amount = server.state.gameState?.matchBet;
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > Math.floor(10_000 / server.getMaxPlayersForMode(server.state.mode)) ||
          amount * seats.length > 10_000 ||
          seats.length < 2 || seats.some(s => !s.profileId) ||
          new Set(seats.map(s => s.profileId)).size !== seats.length) return null;
      const seat = seats.find(s => s.seatNo === seatNo && s.key === key);
      return seat ? { matchId, seatNo, profileId: seat.profileId, amount } : null;
    }
    return null;
  }

  return { rooms, getOrCreateRoom, scheduleRoomCleanup, retryProfileWrites, resolveStakeSeat };
}

export class StandaloneRoomContext {
  constructor(id) {
    this.id = id;
    this._connectionsMap = new Map();
  }

  getConnections() {
    return this._connectionsMap.values();
  }
}

export function joinRoom(reqUrl, connId, connProxy, getOrCreateRoom) {
  const roomId = extractValidRoomId(reqUrl.pathname);
  if (!roomId) {
    return null;
  }

  const entry = getOrCreateRoom(roomId);
  const { roomCtx } = entry;
  if (entry.cleanupTimer) {
    clearTimeout(entry.cleanupTimer);
    entry.cleanupTimer = null;
    entry.cleanupScheduledAt = null;
    entry.generation++;
  }

  roomCtx._connectionsMap.set(connId, connProxy);
  return { entry, roomId };
}

export async function handleMatchResult(req, res, {
  readJsonBody, matchResults, profileStore, sessionToken, corsHeaders, storageMode, rateLimiter,
}) {
  if (rateLimiter && !rateLimiter.allow(getNodeClientIp(req))) {
    sendJson(
      res,
      429,
      { ok: false, error: 'Слишком много запросов сохранения результата матча. Повторите позже.', storageMode },
      corsHeaders
    );
    return;
  }
  const body = await readJsonBody(req);
  const headerRecoveryKey = req.headers['x-match-recovery-key'];
  const recoveryKey = typeof headerRecoveryKey === 'string' ? headerRecoveryKey.trim() : undefined;

  // Если клиент передаёт криптографический ключ места в заголовке X-Match-Recovery-Key,
  // сверяем итог матча напрямую с серверным журналом match_results в SQLite.
  if (recoveryKey !== undefined) {
    if (
      !/^[A-Za-z0-9_-]{43}$/.test(recoveryKey) ||
      !Number.isInteger(body.seatNo) ||
      typeof body.matchId !== 'string'
    ) {
      sendJson(res, 403, { ok: false, error: 'Некорректная серверная квитанция матча', storageMode }, corsHeaders);
      return;
    }
    const recovered = matchResults.recover(body.matchId, body.seatNo, recoveryKey, { includeFormat: true });
    if (!recovered || recovered.matchId !== body.matchId || recovered.seat?.seatNo !== body.seatNo) {
      sendJson(res, 404, { ok: false, error: 'Результат серверного матча не найден', storageMode }, corsHeaders);
      return;
    }
    if (recovered.profileSync === 'pending') {
      sendJson(res, 503, { ok: false, code: 'PROFILE_SYNC_PENDING', retryable: true, storageMode }, corsHeaders);
      return;
    }
    if (!recovered.winnerRole || recovered.seat.outcome === 'annulled') {
      sendJson(res, 200, { ok: true, annulled: true, storageMode }, corsHeaders);
      return;
    }
    const result = profileStore.recordMatchResult({
      sessionToken,
      playerId: body.playerId,
      agentName: body.agentName,
      matchId: recovered.matchId,
      seatNo: recovered.seat.seatNo,
      seatProfileId: recovered.seat.profileId ?? null,
      requireSeatProfileMatch: true,
      mode: recovered.mode,
      role: recovered.seat.role,
      winnerRole: recovered.winnerRole,
      outcome: recovered.seat.outcome,
      isWinner: recovered.seat.outcome === 'win',
      durationSeconds: recovered.durationSeconds,
      finishedAt: recovered.finishedAt,
      finishReason: recovered.reason,
      matchPot: recovered.matchPot || 0,
      isFlawless: Boolean(recovered.seat.isFlawless),
      shiftsCount: recovered.seat.shiftsCount,
      isOnline: Boolean(recovered.format),
      isTvParty: !recovered.format,
      turnCount: recovered.turnCount,
      resultSource: 'server',
      competitive: true,
    });
    sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
    return;
  }

  if (body.isOnline || body.isTvParty || body.resultSource === 'server' || body.seatNo != null) {
    sendJson(
      res,
      403,
      { ok: false, error: 'Для сетевого матча требуется валидная серверная квитанция recoveryKey', storageMode },
      corsHeaders
    );
    return;
  }

  // Офлайн-матч с ИИ: сохраняем в историю, но не начисляем сетевую валюту и MMR.
  const result = profileStore.recordMatchResult({
    sessionToken,
    playerId: body.playerId,
    agentName: body.agentName,
    matchId: body.matchId,
    mode: body.mode,
    role: body.role,
    winnerRole: body.winnerRole,
    isWinner: body.isWinner,
    durationSeconds: body.durationSeconds,
    isOnline: false,
    isTvParty: false,
    isFlawless: Boolean(body.isFlawless),
    shiftsCount: body.shiftsCount,
    resultSource: 'local_offline',
    competitive: false,
  });
  sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
}

export async function handleMatchRecovery(req, res, recoveryUrl, getOrCreateRoom) {
  const response = await getOrCreateRoom('main').server.onRequest(new Request(recoveryUrl, {
    method: req.method,
    headers: req.headers,
  }), getNodeClientIp(req));
  await sendHandlerResponse(res, response);
}

export function startDelivery(supabaseConfig, matchResults, isCloudSupabaseEnabled) {
  try {
    const send = createMatchResultSender({
      url: supabaseConfig.url,
      serviceRoleKey: supabaseConfig.serviceRoleKey,
    });
    if (!send) {
      if (isCloudSupabaseEnabled) {
        console.log('[Standalone Server] Cloud match delivery is disabled: service_role key is missing.');
      } else {
        console.log('[Standalone Server] Autonomous mode active (Cloud match delivery is disabled): profiles and match history stored in local SQLite.');
      }
      return;
    }
    return startMatchResultDelivery(matchResults, send, {
      onStoreError: () => console.warn('[Standalone Server] Could not process SQLite match delivery queue.'),
    });
  } catch {
    console.warn('[Standalone Server] Cloud match delivery is disabled: invalid Supabase URL or service_role key.');
  }
}
