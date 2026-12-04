import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import jiti from 'jiti';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { openMatchResultStore } from './server-match-results.mjs';
import { createSupabaseIdentityVerifier } from './server-supabase-identity.mjs';
import { createMatchResultSender, startMatchResultDelivery } from './server-match-delivery.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const _load = jiti(__dirname, { interopDefault: true, esmResolve: true });
const GameRoomServerModule = _load('./src/server/index.ts');
const GameRoomServer = GameRoomServerModule.default || GameRoomServerModule;

const LobbyServerModule = _load('./src/server/lobby.ts');
const LobbyServer = LobbyServerModule.default || LobbyServerModule;

const MatchmakerServerModule = _load('./src/server/matchmaker.ts');
const MatchmakerServer = MatchmakerServerModule.default || MatchmakerServerModule;

const PORT = process.env.PORT || 1999;
const matchDbPath = resolve(process.env.MATCH_RESULTS_DB_PATH || '.match-data/results.sqlite');
mkdirSync(dirname(matchDbPath), { recursive: true });
const matchResults = openMatchResultStore(matchDbPath);
let verifyIdentity;
try {
  verifyIdentity = createSupabaseIdentityVerifier({
    url: process.env.STANDALONE_SUPABASE_URL,
    publicKey: process.env.STANDALONE_SUPABASE_PUBLIC_KEY,
  });
} catch {
  console.warn('[Standalone Server] Supabase identity configuration is invalid. Matches can run as guests.');
}
const EMPTY_ROOM_CLEANUP_DELAY_MS = 90000;

const rooms = new Map();

class StandaloneRoomContext {
  constructor(id) {
    this.id = id;
    this._connectionsMap = new Map();
  }

  getConnections() {
    return this._connectionsMap.values();
  }
}

const lobbyContext = new StandaloneRoomContext('lobby');
const lobbyServer = new LobbyServer(lobbyContext);

const matchmakerContext = new StandaloneRoomContext('matchmaker');
const matchmakerServer = new MatchmakerServer(matchmakerContext);

function getOrCreateRoom(roomId) {
  let entry = rooms.get(roomId);
  if (!entry) {
    const roomCtx = new StandaloneRoomContext(roomId);
    const server = new GameRoomServer(roomCtx, matchResults, verifyIdentity);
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

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

const server = http.createServer(async (req, res) => {
  const recoveryUrl = new URL(req.url, 'http://localhost');
  if (['/parties/main/match-result', '/parties/main/match-result/claim'].includes(recoveryUrl.pathname)) {
    const response = await getOrCreateRoom('main').server.onRequest(new Request(recoveryUrl, {
      method: req.method,
      headers: req.headers,
    }));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
    return;
  }
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const hostHeader = req.headers.host || `localhost:${PORT}`;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const reqUrl = new URL(req.url, `${protocol}://${hostHeader}`);

  const standardReq = new Request(reqUrl.toString(), {
    method: req.method,
    headers: req.headers,
  });

  // 1. Маршрутизация к Matchmaker Party
  if (reqUrl.pathname.startsWith('/parties/matchmaker')) {
    try {
      const response = await matchmakerServer.onRequest(standardReq);
      const body = await response.text();
      res.writeHead(response.status || 200, {
        'Content-Type': response.headers.get('Content-Type') || 'application/json',
      });
      res.end(body);
      return;
    } catch (err) {
      console.error('[Standalone Server] Matchmaker HTTP Handler Error:', err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Matchmaker Error' }));
      return;
    }
  }

  // 2. Маршрутизация к Lobby Party
  if (
    reqUrl.pathname === '/rooms' ||
    reqUrl.pathname.endsWith('/rooms') ||
    reqUrl.pathname.startsWith('/parties/lobby') ||
    reqUrl.pathname.startsWith('/parties/main/lobby') ||
    reqUrl.searchParams.get('action') === 'list'
  ) {
    try {
      const response = await lobbyServer.onRequest(standardReq);
      const body = await response.text();
      res.writeHead(response.status || 200, {
        'Content-Type': response.headers.get('Content-Type') || 'application/json',
      });
      res.end(body);
      return;
    } catch (err) {
      console.error('[Standalone Server] Lobby HTTP Handler Error:', err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Lobby Error' }));
      return;
    }
  }

  // 3. Маршрутизация к GameRoom
  if (reqUrl.pathname.startsWith('/party/') || reqUrl.pathname.startsWith('/parties/main/')) {
    try {
      const defaultRoom = getOrCreateRoom('main').server;
      const response = await defaultRoom.onRequest(standardReq);
      const body = await response.text();
      res.writeHead(response.status || 200, {
        'Content-Type': response.headers.get('Content-Type') || 'application/json',
      });
      res.end(body);
      return;
    } catch (err) {
      console.error('[Standalone Server] HTTP Handler Error:', err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Server Error' }));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const hostHeader = req.headers.host || `localhost:${PORT}`;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const reqUrl = new URL(req.url, `${protocol}://${hostHeader}`);

  const isPartyPath =
    reqUrl.pathname.startsWith('/party/') ||
    reqUrl.pathname.startsWith('/parties/');

  if (!isPartyPath) {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit('connection', ws, req);
  });
});

wss.on('connection', (ws, req) => {
  const hostHeader = req.headers.host || `localhost:${PORT}`;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const reqUrl = new URL(req.url, `${protocol}://${hostHeader}`);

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
    } catch (err) {
      console.error('[Standalone Server] Matchmaker onConnect error:', err);
    }

    ws.on('message', (data) => {
      try {
        const message = typeof data === 'string' ? data : data.toString('utf-8');
        matchmakerServer.onMessage(message, connProxy);
      } catch (err) {
        console.error('[Standalone Server] Matchmaker onMessage error:', err);
      }
    });

    ws.on('close', () => {
      try {
        matchmakerContext._connectionsMap.delete(connId);
        matchmakerServer.onClose(connProxy);
      } catch (err) {
        console.error('[Standalone Server] Matchmaker onClose error:', err);
      }
    });

    ws.on('error', (err) => {
      console.warn('[Standalone Server] Matchmaker socket error:', err);
    });

    return;
  }

  // Б: Маршрутизация WebSocket к Lobby Party
  if (reqUrl.pathname.startsWith('/parties/lobby')) {
    lobbyContext._connectionsMap.set(connId, connProxy);
    try {
      lobbyServer.onConnect(connProxy, { request: standardReq });
    } catch (err) {
      console.error('[Standalone Server] Lobby onConnect error:', err);
    }

    ws.on('close', () => {
      lobbyContext._connectionsMap.delete(connId);
    });

    return;
  }

  // В: Маршрутизация WebSocket к GameRoom Party
  let roomId = 'default';
  const partyMatch = reqUrl.pathname.match(/^\/party\/([^\/]+)/);
  const partiesMainMatch = reqUrl.pathname.match(/^\/parties\/main\/([^\/]+)/);
  if (partyMatch) {
    roomId = decodeURIComponent(partyMatch[1]);
  } else if (partiesMainMatch) {
    roomId = decodeURIComponent(partiesMainMatch[1]);
  }

  const entry = getOrCreateRoom(roomId);
  const { roomCtx, server: roomServer } = entry;
  if (entry.cleanupTimer) {
    clearTimeout(entry.cleanupTimer);
    entry.cleanupTimer = null;
    entry.cleanupScheduledAt = null;
    entry.generation++;
  }

  roomCtx._connectionsMap.set(connId, connProxy);

  try {
    roomServer.onConnect(connProxy, { request: standardReq });
  } catch (err) {
    console.error(`[Standalone Server] onConnect error in room ${roomId}:`, err);
  }

  ws.on('message', (data) => {
    try {
      const message = typeof data === 'string' ? data : data.toString('utf-8');
      roomServer.onMessage(message, connProxy);
    } catch (err) {
      console.error(`[Standalone Server] onMessage error in room ${roomId}:`, err);
    }
  });

  ws.on('close', () => {
    try {
      roomCtx._connectionsMap.delete(connId);
      roomServer.onClose(connProxy);
      if (roomCtx._connectionsMap.size === 0) {
        if (!entry.cleanupTimer) {
          const scheduledGen = ++entry.generation;
          entry.cleanupScheduledAt = Date.now() + EMPTY_ROOM_CLEANUP_DELAY_MS;
          entry.cleanupTimer = setTimeout(() => {
            try {
              const currentEntry = rooms.get(roomId);
              if (
                currentEntry &&
                currentEntry === entry &&
                currentEntry.generation === scheduledGen &&
                currentEntry.roomCtx._connectionsMap.size === 0
              ) {
                if (typeof currentEntry.server?.dispose === 'function') {
                  currentEntry.server.dispose();
                }
                rooms.delete(roomId);
                console.log(`[Standalone Server] Room ${roomId} safely cleaned up after grace period.`);
              }
            } catch (err) {
              console.error(`[Standalone Server] Cleanup error for room ${roomId}:`, err);
            } finally {
              if (entry.cleanupTimer) {
                entry.cleanupTimer = null;
                entry.cleanupScheduledAt = null;
              }
            }
          }, EMPTY_ROOM_CLEANUP_DELAY_MS);
        }
      }
    } catch (err) {
      console.error(`[Standalone Server] onClose error in room ${roomId}:`, err);
    }
  });

  ws.on('error', (err) => {
    console.warn(`[Standalone Server] Socket error in room ${roomId}:`, err);
  });
});

if (process.env.NODE_ENV !== 'test') {
  let stopDelivery;
  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    const stopped = stopDelivery?.();
    const closed = new Promise((resolve) => server.close(resolve));
    for (const socket of wss.clients) socket.terminate();
    server.closeAllConnections();
    await Promise.all([stopped, closed]);
    matchResults.close();
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.listen({ port: Number(PORT), host: process.env.STANDALONE_HOST }, () => {
    console.log(`[Standalone Server] Running on port ${server.address().port}`);
    if (shuttingDown) return;
    try {
      const send = createMatchResultSender({
        url: process.env.STANDALONE_SUPABASE_URL,
        serviceRoleKey: process.env.STANDALONE_SUPABASE_SERVICE_ROLE_KEY,
      });
      if (!send) {
        console.log('[Standalone Server] Cloud match delivery is disabled: service_role key is missing.');
        return;
      }
      stopDelivery = startMatchResultDelivery(matchResults, send, {
        onStoreError: () => console.warn('[Standalone Server] Could not process SQLite match delivery queue.'),
      });
    } catch {
      console.warn('[Standalone Server] Cloud match delivery is disabled: invalid Supabase URL or service_role key.');
    }
  });
}

export { rooms, getOrCreateRoom, EMPTY_ROOM_CLEANUP_DELAY_MS, StandaloneRoomContext, server, wss };
