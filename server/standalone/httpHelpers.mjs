const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function parseRequestUrl(req, port, fallbackOrigin = null) {
  try {
    if (fallbackOrigin) {
      return new URL(req.url || '/', fallbackOrigin);
    }
    const hostHeader = req.headers?.host || `localhost:${port}`;
    const protocol = req.headers?.['x-forwarded-proto'] || 'http';
    return new URL(req.url || '/', `${protocol}://${hostHeader}`);
  } catch {
    return null;
  }
}

export function extractValidRoomId(pathname) {
  const partyMatch = pathname.match(/^\/party\/([^\/]+)/);
  const partiesMainMatch = pathname.match(/^\/parties\/main\/([^\/]+)/);
  const rawSegment = partyMatch?.[1] ?? partiesMainMatch?.[1];
  if (rawSegment === undefined) return 'default';
  try {
    const decoded = decodeURIComponent(rawSegment);
    return ROOM_ID_PATTERN.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

function isSameOrigin(origin, hostHeader) {
  if (!origin || !hostHeader) return false;
  try {
    return new URL(origin).host.toLowerCase() === String(hostHeader).trim().toLowerCase();
  } catch {
    return false;
  }
}

export function sendJson(res, status, payload, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf-8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    ...extraHeaders,
  });
  res.end(body);
}

function extractBearerToken(req) {
  const auth = req.headers.authorization;
  if (typeof auth !== 'string') return undefined;
  const match = auth.match(/^Bearer\s+(\S{1,4096})$/i);
  return match ? match[1] : undefined;
}

export async function sendHandlerResponse(res, response) {
  const body = response.body === null ? undefined : Buffer.from(await response.arrayBuffer());
  const headers = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) headers['set-cookie'] = cookies;
  res.writeHead(response.status, headers);
  res.end(body);
}

export function createHttpHelpers({ isOriginAllowed, resolveAllowedOrigins, safeJsonParse }) {
  const MAX_API_BODY_BYTES = 64 * 1024;

  function buildApiCorsHeaders(req, methods = 'GET, POST, PATCH, DELETE, OPTIONS') {
    const headers = {
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    const origin = req.headers.origin;
    if (origin) {
      const allowedOrigins = resolveAllowedOrigins();
      if (isSameOrigin(origin, req.headers.host) || isOriginAllowed(origin, allowedOrigins)) {
        headers['Access-Control-Allow-Origin'] = origin;
        headers['Access-Control-Allow-Methods'] = methods;
        headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Match-Recovery-Key';
      }
    }
    return headers;
  }

  function readJsonBody(req, maxBytes = MAX_API_BODY_BYTES) {
    return new Promise((resolveBody, rejectBody) => {
      const chunks = [];
      let total = 0;
      let settled = false;

      req.on('data', (chunk) => {
        if (settled) return;
        total += chunk.length;
        if (total > maxBytes) {
          settled = true;
          const err = new Error('PAYLOAD_TOO_LARGE');
          err.statusCode = 413;
          rejectBody(err);
          return;
        }
        chunks.push(chunk);
      });

      req.on('end', () => {
        if (settled) return;
        settled = true;
        if (chunks.length === 0) {
          resolveBody({});
          return;
        }
        try {
          const raw = Buffer.concat(chunks).toString('utf-8');
          resolveBody(raw.trim() ? safeJsonParse(raw) : {});
        } catch {
          const err = new Error('INVALID_JSON');
          err.statusCode = 400;
          rejectBody(err);
        }
      });

      req.on('error', (err) => {
        if (settled) return;
        settled = true;
        rejectBody(err);
      });
    });
  }

  return { buildApiCorsHeaders, readJsonBody };
}

export function createLocalApiHandler({
  buildApiCorsHeaders, isCloudSupabaseEnabled, sendStorageStatus, handleMatchResult, handleProfile,
}) {
  return async function handleLocalApiRequest(req, res, reqUrl) {
    const corsHeaders = buildApiCorsHeaders(req);
    if (req.headers.origin && !corsHeaders['Access-Control-Allow-Origin']) {
      sendJson(res, 403, { ok: false, error: 'Forbidden Origin' }, corsHeaders);
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    const apiPath = reqUrl.pathname.replace(/^\/detective-game(?=\/api(?:\/|$))/, '');
    const sessionToken = extractBearerToken(req);
    const storageMode = isCloudSupabaseEnabled ? 'supabase' : 'local_sqlite';

    try {
      if (req.method === 'GET' && apiPath === '/api/storage-status') {
        sendStorageStatus(res, corsHeaders, storageMode, isCloudSupabaseEnabled);
        return;
      }

      if (req.method === 'POST' && apiPath === '/api/match-result') {
        await handleMatchResult(req, res, { sessionToken, corsHeaders, storageMode });
        return;
      }

      await handleProfile(req, res, { apiPath, reqUrl, sessionToken, corsHeaders, storageMode });
    } catch (err) {
      if (err?.statusCode === 413) {
        sendJson(res, 413, { ok: false, error: 'Payload Too Large' }, corsHeaders);
        return;
      }
      if (err?.statusCode === 400) {
        sendJson(res, 400, { ok: false, error: 'Некорректный JSON-запрос' }, corsHeaders);
        return;
      }
      console.error('[Standalone Server] Local API Error:', err);
      sendJson(res, 500, { ok: false, error: 'Internal Server Error' }, corsHeaders);
    }
  };
}

export async function handlePartyRequest(req, res, recoveryUrl, {
  PORT, matchmakerServer, lobbyServer, getOrCreateRoom, serveStatic,
}) {
  // 1. Маршрутизация к Matchmaker Party
  if (recoveryUrl.pathname.startsWith('/parties/matchmaker')) {
    try {
      const response = await matchmakerServer.onRequest(new Request(recoveryUrl, {
        method: req.method,
        headers: req.headers,
      }));
      await sendHandlerResponse(res, response);
      return;
    } catch (err) {
      console.error('[Standalone Server] Matchmaker HTTP Handler Error:', err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Matchmaker Error' }));
      return;
    }
  }

  const reqUrl = parseRequestUrl(req, PORT);
  if (!reqUrl) {
    sendJson(res, 400, { ok: false, error: 'Bad Request' });
    return;
  }

  const standardReq = new Request(reqUrl.toString(), {
    method: req.method,
    headers: req.headers,
  });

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
      await sendHandlerResponse(res, response);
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
      await sendHandlerResponse(res, response);
      return;
    } catch (err) {
      console.error('[Standalone Server] HTTP Handler Error:', err);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Server Error' }));
      return;
    }
  }

  serveStatic(req, res, reqUrl);
}

export function attachUpgradeHandler(server, wss, {
  PORT,
  isOriginAllowed,
  resolveAllowedOrigins,
}) {
  server.on('upgrade', (req, socket, head) => {
    const origin = req.headers.origin;
    if (origin) {
      const allowedOrigins = resolveAllowedOrigins();
      if (!isSameOrigin(origin, req.headers.host) && !isOriginAllowed(origin, allowedOrigins)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    const reqUrl = parseRequestUrl(req, PORT);
    if (!reqUrl) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const isPartyPath =
      reqUrl.pathname.startsWith('/party/') ||
      reqUrl.pathname.startsWith('/parties/');

    if (!isPartyPath) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    const isGameRoomPath =
      reqUrl.pathname.startsWith('/party/') ||
      reqUrl.pathname.startsWith('/parties/main/');
    if (isGameRoomPath && extractValidRoomId(reqUrl.pathname) === null) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });
}
