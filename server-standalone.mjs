import { closeResources, logFailure } from './server/standalone/lifecycle.mjs';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import jiti from 'jiti';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { loadEnvFiles } from './server-env.mjs';

import {
  createHttpHelpers, createLocalApiHandler, handlePartyRequest, attachUpgradeHandler, parseRequestUrl, sendJson,
} from './server/standalone/httpHelpers.mjs';
import { openStorage, createProfileHandler } from './server/standalone/profileRoutes.mjs';
import {
  createRooms, joinRoom, StandaloneRoomContext, handleMatchResult, handleMatchRecovery, startDelivery,
} from './server/standalone/matchRoutes.mjs';
import {
  getLocalLanAddresses, getPreferredLanHosts, formatStartupBanner, formatPortError, openDefaultBrowser,
  sendHealth, sendStorageStatus, serveStatic,
} from './server/standalone/staticRoutes.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Автоматическая загрузка .env.local и .env при старте (без перезаписи системных переменных и без вывода секретов)
loadEnvFiles(__dirname);

const _load = jiti(__dirname, { interopDefault: true, esmResolve: true });
const GameRoomServerModule = _load('./src/server/index.ts');
const GameRoomServer = GameRoomServerModule.default || GameRoomServerModule;

const LobbyServerModule = _load('./src/server/lobby.ts');
const LobbyServer = LobbyServerModule.default || LobbyServerModule;

const MatchmakerServerModule = _load('./src/server/matchmaker.ts');
const MatchmakerServer = MatchmakerServerModule.default || MatchmakerServerModule;

const CorsModule = _load('./src/server/cors.ts');
const { isOriginAllowed, resolveAllowedOrigins } = CorsModule;

const RateLimitModule = _load('./src/server/rateLimit.ts');
const { SlidingWindowRateLimiter } = RateLimitModule;

const { safeJsonParse } = _load('./src/server/safeJsonParse.ts');

const PORT = process.env.PORT || 1999;

const { supabaseConfig, profileStore, matchResults, isCloudSupabaseEnabled, verifyIdentity } = openStorage();

const EMPTY_ROOM_CLEANUP_DELAY_MS = GameRoomServerModule.EMPTY_ROOM_MS;
const stores = { matchResults, profileStore, isCloudSupabaseEnabled };
const { rooms, getOrCreateRoom, scheduleRoomCleanup, retryProfileWrites, resolveStakeSeat } = createRooms({
  ...stores, GameRoomServer, EMPTY_ROOM_CLEANUP_DELAY_MS, verifyIdentity,
});
export { scheduleRoomCleanup };

const lobbyContext = new StandaloneRoomContext('lobby');
const lobbyServer = new LobbyServer(lobbyContext);

const matchmakerContext = new StandaloneRoomContext('matchmaker');
const matchmakerServer = new MatchmakerServer(matchmakerContext);

const { buildApiCorsHeaders, readJsonBody } = createHttpHelpers({ isOriginAllowed, resolveAllowedOrigins, safeJsonParse });
const matchResultRateLimiter = new SlidingWindowRateLimiter(30, 60_000);
const handleLocalApiRequest = createLocalApiHandler({
  buildApiCorsHeaders,
  isCloudSupabaseEnabled,
  sendStorageStatus,
  handleProfile: createProfileHandler({ ...stores, readJsonBody, SlidingWindowRateLimiter, resolveStakeSeat }),
  handleMatchResult: (req, res, context) => handleMatchResult(req, res, {
    ...stores,
    readJsonBody,
    rateLimiter: matchResultRateLimiter,
    ...context,
  }),
});

const server = http.createServer(async (req, res) => {
  const recoveryUrl = parseRequestUrl(req, PORT, 'http://localhost');
  if (!recoveryUrl) {
    sendJson(res, 400, { ok: false, error: 'Bad Request' });
    return;
  }
  if (recoveryUrl.pathname === '/health' && ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    sendHealth(req, res, server, PORT, stores, buildApiCorsHeaders);
    return;
  }
  if (
    recoveryUrl.pathname.startsWith('/api/') ||
    recoveryUrl.pathname.startsWith('/detective-game/api/')
  ) {
    await handleLocalApiRequest(req, res, recoveryUrl);
    return;
  }
  if (['/parties/main/match-result', '/parties/main/match-result/claim'].includes(recoveryUrl.pathname)) {
    await handleMatchRecovery(req, res, recoveryUrl, getOrCreateRoom);
    return;
  }
  await handlePartyRequest(req, res, recoveryUrl, {
    PORT, matchmakerServer, lobbyServer, getOrCreateRoom, serveStatic,
  });
});

const WS_MAX_PAYLOAD_BYTES = 512 * 1024;
const MATCHMAKER_MAX_PAYLOAD_BYTES = 128 * 1024;
const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_PAYLOAD_BYTES });

attachUpgradeHandler(server, wss, { PORT, isOriginAllowed, resolveAllowedOrigins });

wss.on('connection', (ws, req) => {
  const reqUrl = parseRequestUrl(req, PORT);
  if (!reqUrl) {
    ws.close(1008, 'INVALID_URL');
    return;
  }

  const connId = `conn_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const connProxy = {
    id: connId,
    send(data) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(typeof data === 'string' ? data : JSON.stringify(data));
      }
    },
    close(code, reason) {
      ws.close(code, reason);
    },
  };

  const standardReq = new Request(reqUrl.toString(), {
    method: req.method,
    headers: req.headers,
  });

  // А: Маршрутизация WebSocket к Matchmaker Party
  if (reqUrl.pathname.startsWith('/parties/matchmaker')) {
    matchmakerContext._connectionsMap.set(connId, connProxy);
    try {
      matchmakerServer.onConnect(connProxy, { request: standardReq });
    } catch {
      logFailure('QUEUE_CONNECT_FAILED');
      ws.close(1011, 'CONNECT_FAILED');
    }

    ws.on('message', (data) => {
      try {
        const rawBytes = typeof data === 'string'
          ? Buffer.byteLength(data, 'utf-8')
          : Array.isArray(data)
            ? data.reduce((sum, buf) => sum + buf.length, 0)
            : data.byteLength;
        if (rawBytes > MATCHMAKER_MAX_PAYLOAD_BYTES) {
          ws.close(1009, 'PAYLOAD_TOO_LARGE');
          return;
        }
        const message = typeof data === 'string' ? data : data.toString('utf-8');
        matchmakerServer.onMessage(message, connProxy);
      } catch {
        logFailure('QUEUE_MESSAGE_FAILED');
      }
    });

    ws.once('close', () => {
      try {
        matchmakerContext._connectionsMap.delete(connId);
        matchmakerServer.onClose(connProxy);
      } catch {
        logFailure('QUEUE_CLOSE_FAILED');
      }
    });

    ws.on('error', () => {
      logFailure('QUEUE_SOCKET_FAILED');
    });

    return;
  }

  // Б: Маршрутизация WebSocket к Lobby Party
  if (reqUrl.pathname.startsWith('/parties/lobby')) {
    lobbyContext._connectionsMap.set(connId, connProxy);
    try {
      lobbyServer.onConnect(connProxy, { request: standardReq });
    } catch {
      logFailure('LOBBY_CONNECT_FAILED');
      ws.close(1011, 'CONNECT_FAILED');
    }

    ws.once('close', () => {
      lobbyContext._connectionsMap.delete(connId);
    });

    ws.on('error', () => {
      logFailure('LOBBY_SOCKET_FAILED');
    });

    return;
  }

  // В: Маршрутизация WebSocket к GameRoom Party
  const joined = joinRoom(reqUrl, connId, connProxy, getOrCreateRoom);
  if (!joined) {
    ws.close(1008, 'INVALID_ROOM_ID');
    return;
  }
  const { entry, roomId } = joined;
  const { roomCtx, server: roomServer } = entry;

  try {
    roomServer.onConnect(connProxy, { request: standardReq });
  } catch {
    logFailure('ROOM_CONNECT_FAILED');
    ws.close(1011, 'CONNECT_FAILED');
  }

  ws.on('message', (data) => {
    try {
      const message = typeof data === 'string' ? data : data.toString('utf-8');
      roomServer.onMessage(message, connProxy);
    } catch {
      logFailure('ROOM_MESSAGE_FAILED');
    }
  });

  ws.once('close', () => {
    try {
      roomCtx._connectionsMap.delete(connId);
      roomServer.onClose(connProxy);
    } catch {
      logFailure('ROOM_CLOSE_FAILED');
    } finally {
      scheduleRoomCleanup(roomId, entry);
    }
  });

  ws.on('error', () => {
    logFailure('ROOM_SOCKET_FAILED');
  });
});

if (process.env.NODE_ENV !== 'test') {
  let profileRetryTimer;
  if (!isCloudSupabaseEnabled) {
    retryProfileWrites();
    profileRetryTimer = setInterval(retryProfileWrites, 30_000);
    profileRetryTimer.unref();
  }
  let stopDelivery;
  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(profileRetryTimer);
    let failed = false;
    try {
      const stopped = Promise.resolve().then(() => stopDelivery?.());
      const closed = new Promise((resolve) => server.close(resolve));
      const socketsClosed = new Promise((resolve) => wss.close(resolve));
      for (const socket of wss.clients) socket.close(1001, 'Server shutting down');
      const deadline = setTimeout(() => {
        server.closeAllConnections();
        for (const socket of wss.clients) socket.terminate();
      }, 4_000);
      try {
        const results = await Promise.allSettled([closed, socketsClosed, stopped]);
        failed = results.some(result => result.status === 'rejected');
      } finally {
        clearTimeout(deadline);
      }
    } catch {
      failed = true;
    }
    if (failed) logFailure('SHUTDOWN_FAILED');
    const closedCleanly = closeResources(rooms, matchResults, profileStore);
    process.exit(closedCleanly && !failed ? 0 : 1);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.on('error', (err) => {
    console.error(formatPortError(err, Number(PORT)));
    closeResources(rooms, matchResults, profileStore);
    process.exit(1);
  });

  server.listen({ port: Number(PORT), host: process.env.STANDALONE_HOST || '0.0.0.0' }, () => {
    const boundPort = server.address().port;
    console.log(`[Standalone Server] Running on port ${boundPort}`);
    console.log(
      formatStartupBanner({
        port: boundPort,
        host: process.env.STANDALONE_HOST,
        cloudEnabled: isCloudSupabaseEnabled,
      })
    );

    if (process.argv.includes('--open') || process.env.STANDALONE_OPEN_BROWSER === '1') {
      const browserHost = getPreferredLanHosts(boundPort, process.env.STANDALONE_HOST)[0] || `localhost:${boundPort}`;
      openDefaultBrowser(`http://${browserHost}`);
    }

    if (shuttingDown) return;
    stopDelivery = startDelivery(supabaseConfig, matchResults, isCloudSupabaseEnabled);
  });
}

export {
  rooms,
  getOrCreateRoom,
  EMPTY_ROOM_CLEANUP_DELAY_MS,
  StandaloneRoomContext,
  server,
  wss,
  getLocalLanAddresses,
  formatStartupBanner,
  formatPortError,
  profileStore,
  matchResults,
  handleLocalApiRequest,
  isCloudSupabaseEnabled,
};
