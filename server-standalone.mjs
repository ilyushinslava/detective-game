import http from 'node:http';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { WebSocketServer, WebSocket } from 'ws';
import jiti from 'jiti';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, resolve, sep } from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { openMatchResultStore } from './server-match-results.mjs';
import { createSupabaseIdentityVerifier } from './server-supabase-identity.mjs';
import { createMatchResultSender, startMatchResultDelivery } from './server-match-delivery.mjs';
import { loadEnvFiles, resolveServerSupabaseConfig } from './server-env.mjs';
import { openProfileStore } from './server-profile-store.mjs';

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

const authLoginRateLimiter = new SlidingWindowRateLimiter(10, 60_000);
const authRecoverRateLimiter = new SlidingWindowRateLimiter(5, 60_000);

function getNodeClientIp(req) {
  const forwarded = req.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const cfIp = req.headers?.['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const realIp = req.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || 'anonymous';
}

const PORT = process.env.PORT || 1999;
const DIST_DIR = resolve(__dirname, 'dist');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function isSameOrigin(origin, hostHeader) {
  if (!origin || !hostHeader) return false;
  try {
    return new URL(origin).host.toLowerCase() === String(hostHeader).trim().toLowerCase();
  } catch {
    return false;
  }
}

const VIRTUAL_ADAPTER_PATTERN =
  /vethernet|wsl|hyper-v|virtualbox|vbox|vmware|vmnet|docker|tailscale|zerotier|hamachi|radmin|loopback|teredo|isatap|bluetooth|wireguard|vpn|^tun\d/i;

function getPrivateLanPriority(ip) {
  if (/^192\.168\./.test(ip)) return 1;
  if (/^10\./.test(ip)) return 2;
  const match172 = ip.match(/^172\.(\d+)\./);
  if (match172) {
    const secondOctet = Number(match172[1]);
    if (secondOctet >= 16 && secondOctet <= 31) return 3;
  }
  return 4;
}

function getLocalLanAddresses(interfaces = os.networkInterfaces()) {
  const items = [];
  const seenIps = new Set();

  for (const [name, entries] of Object.entries(interfaces || {})) {
    if (!Array.isArray(entries)) continue;
    const isVirtual = VIRTUAL_ADAPTER_PATTERN.test(name);
    for (const entry of entries) {
      if (!entry || entry.internal) continue;
      const isIpv4 = entry.family === 'IPv4' || entry.family === 4;
      if (!isIpv4 || !entry.address) continue;
      if (entry.address.startsWith('169.254.')) continue;
      if (seenIps.has(entry.address)) continue;
      seenIps.add(entry.address);
      const priority = getPrivateLanPriority(entry.address);
      const wifi = /wi-?fi|wlan|wireless|беспровод/i.test(name);
      items.push({
        name,
        address: entry.address,
        isVirtual,
        priority: (isVirtual ? 10 : 0) + (wifi && priority < 4 ? 0 : priority),
      });
    }
  }

  items.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  return items;
}

function isLoopbackOnlyHost(host) {
  const normalized = String(host || '').trim().toLowerCase();
  return normalized === '127.0.0.1' || normalized === 'localhost' || normalized === '::1';
}

function visibleLanAddresses(boundHost, addresses) {
  if (isLoopbackOnlyHost(boundHost)) return [];
  if (boundHost && boundHost !== '0.0.0.0' && boundHost !== '::') {
    return addresses.filter(item => item.address === boundHost);
  }
  return addresses.filter(item => !item.isVirtual);
}

function getPreferredLanHosts(port, boundHost) {
  return visibleLanAddresses(boundHost, getLocalLanAddresses()).map(item => `${item.address}:${port}`);
}

function formatStartupBanner({
  port,
  host,
  lanAddresses = getLocalLanAddresses(),
  hasDist = existsSync(resolve(DIST_DIR, 'index.html')),
  cloudEnabled = false,
}) {
  lanAddresses = visibleLanAddresses(host, lanAddresses);
  const divider = '='.repeat(62);
  const lines = [
    '',
    divider,
    '  «ПОД ПОДОЗРЕНИЕМ» — ЛОКАЛЬНЫЙ ИГРОВОЙ СЕРВЕР ЗАПУЩЕН',
    divider,
    hasDist
      ? '  Клиент игры:     готов (раздаётся из папки dist/)'
      : '  Клиент игры:     ВНИМАНИЕ — папка dist/ не найдена! Выполните: npm run build',
    cloudEnabled
      ? '  Архив досье:     Облако Supabase + локальная очередь SQLite'
      : '  Архив досье:     Локальный серверный архив SQLite (.match-data/)',
    '',
    '  На этом ПК:',
    `    -> http://${host && !['0.0.0.0', '::', '::1'].includes(host) ? host : 'localhost'}:${port}/`,
    '',
    '  ТВ и смартфоны-контроллеры в той же сети Wi-Fi / LAN:',
  ];

  if (isLoopbackOnlyHost(host)) {
    lines.push(`    (отключено: сервер привязан только к локальному адресу ${host})`);
  } else if (lanAddresses.length === 0) {
    lines.push('    (активное подключение к Wi-Fi / локальной сети не обнаружено)');
  } else {
    for (const item of lanAddresses) {
      const suffix = item.isVirtual ? `${item.name} — виртуальный` : item.name;
      lines.push(`    -> http://${item.address}:${port}   [${suffix}]`);
    }
  }

  lines.push('', '  Для остановки сервера нажмите Ctrl+C', divider, '');
  return lines.join('\n');
}

function formatPortError(err, port) {
  const divider = '='.repeat(62);
  if (err && err.code === 'EADDRINUSE') {
    return [
      '',
      divider,
      `  [ОШИБКА] Не удалось запустить сервер: порт ${port} уже занят!`,
      divider,
      '  Скорее всего, сервер «Под подозрением» уже запущен в другом окне',
      `  или порт ${port} использует другая программа.`,
      '',
      '  Что делать:',
      `    1. Откройте http://localhost:${port} в браузере — возможно, игра уже работает.`,
      '    2. Закройте предыдущее окно сервера.',
      '       Проверить процесс в PowerShell:',
      `         Get-NetTCPConnection -LocalPort ${port} | Select-Object LocalPort,OwningProcess`,
      '    3. Или запустите сервер на другом свободном порту:',
      '         $env:PORT=2000; node server-standalone.mjs',
      divider,
      '',
    ].join('\n');
  }

  if (err && err.code === 'EACCES') {
    return [
      '',
      divider,
      `  [ОШИБКА] Доступ к порту ${port} запрещён системой (EACCES).`,
      divider,
      '  Выберите свободный порт выше 1024, например:',
      '    $env:PORT=2000; node server-standalone.mjs',
      divider,
      '',
    ].join('\n');
  }

  return `\n[ОШИБКА] Не удалось запустить локальный игровой сервер: ${err?.message || err}\n`;
}

function openDefaultBrowser(url) {
  try {
    if (process.platform === 'win32') {
      execFile('cmd.exe', ['/c', 'start', '', url], { windowsHide: true }, () => {});
    } else if (process.platform === 'darwin') {
      execFile('open', [url], () => {});
    } else {
      execFile('xdg-open', [url], () => {});
    }
  } catch {
    // Ошибка открытия браузера не должна прерывать работу игрового сервера
  }
}

const COMPRESSIBLE_EXTS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.txt',
  '.xml',
  '.map',
]);
const staticCompressionCache = new Map();
const MAX_STATIC_CACHE_ENTRIES = 256;

function negotiateEncoding(req) {
  const accept = String(req.headers['accept-encoding'] || '').toLowerCase();
  if (accept.includes('br')) return 'br';
  if (accept.includes('gzip')) return 'gzip';
  return null;
}

function getCompressedPayload(filePath, rawData, encoding, mtimeMs) {
  if (!encoding) return rawData;
  const cacheKey = `${filePath}:${encoding}:${mtimeMs}`;
  const cached = staticCompressionCache.get(cacheKey);
  if (cached) return cached;

  const compressed =
    encoding === 'br'
      ? brotliCompressSync(rawData, {
          params: {
            [zlibConstants.BROTLI_PARAM_QUALITY]: 5,
            [zlibConstants.BROTLI_PARAM_SIZE_HINT]: rawData.length,
          },
        })
      : gzipSync(rawData, { level: 6 });

  if (staticCompressionCache.size >= MAX_STATIC_CACHE_ENTRIES) {
    const oldestKey = staticCompressionCache.keys().next().value;
    if (oldestKey) staticCompressionCache.delete(oldestKey);
  }
  staticCompressionCache.set(cacheKey, compressed);
  return compressed;
}

function sendStaticFile(req, res, filePath, mtimeMs = 0) {
  const ext = extname(filePath).toLowerCase();
  const fileName = filePath.slice(filePath.lastIndexOf(sep) + 1).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const isImmutableAsset =
    filePath.startsWith(resolve(DIST_DIR, 'assets') + sep) &&
    ext !== '.html';
  const isNoCacheShellOrSw =
    ext === '.html' ||
    ext === '.webmanifest' ||
    fileName === 'sw.js' ||
    fileName === 'registersw.js' ||
    fileName === 'manifest.json';
  const cacheControl = isNoCacheShellOrSw
    ? 'no-cache, no-store, must-revalidate'
    : isImmutableAsset
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600';

  const rawData = readFileSync(filePath);
  const canCompress = COMPRESSIBLE_EXTS.has(ext) && rawData.length > 512;
  const encoding = canCompress ? negotiateEncoding(req) : null;
  const payload = encoding ? getCompressedPayload(filePath, rawData, encoding, mtimeMs) : rawData;

  const headers = {
    'Content-Type': contentType,
    'Content-Length': payload.length,
    'Cache-Control': cacheControl,
  };
  if (canCompress) {
    headers['Vary'] = 'Accept-Encoding';
  }
  if (encoding) {
    headers['Content-Encoding'] = encoding;
  }

  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : payload);
}
const supabaseConfig = resolveServerSupabaseConfig(process.env);
const matchDbPath = resolve(process.env.MATCH_RESULTS_DB_PATH || '.match-data/results.sqlite');
const profileDbPath = resolve(process.env.PROFILE_DB_PATH || resolve(dirname(matchDbPath), 'dossier.sqlite'));
mkdirSync(dirname(matchDbPath), { recursive: true });
mkdirSync(dirname(profileDbPath), { recursive: true });
const matchResults = openMatchResultStore(matchDbPath);
const profileStore = openProfileStore(profileDbPath);

let isCloudSupabaseEnabled = false;
let verifyIdentity;
if (supabaseConfig.url && supabaseConfig.publicKey) {
  try {
    const cloudVerifier = createSupabaseIdentityVerifier({
      url: supabaseConfig.url,
      publicKey: supabaseConfig.publicKey,
    });
    if (cloudVerifier) {
      verifyIdentity = cloudVerifier;
      isCloudSupabaseEnabled = true;
    }
  } catch {
    console.warn('[Standalone Server] Supabase identity configuration is invalid. Falling back to local SQLite archive.');
  }
}

if (!verifyIdentity) {
  verifyIdentity = profileStore.createIdentityVerifier();
}

const roomResultStore = {
  createMatchId: () => matchResults.createMatchId(),
  createCredentials: () => matchResults.createCredentials(),
  recover: (matchId, seatNo, key) => matchResults.recover(matchId, seatNo, key),
  finalize(result) {
    matchResults.finalize(result);
    if (!isCloudSupabaseEnabled) {
      try {
        profileStore.recordFinalizedServerMatch(result, {
          isTvParty: !result.format,
        });
      } catch (err) {
        console.warn('[Standalone Server] Local SQLite profile finalize warning:', err?.message || err);
      }
    }
  },
  claim(matchId, seatNo, key, profileId) {
    const status = matchResults.claim(matchId, seatNo, key, profileId);
    if (!isCloudSupabaseEnabled && (status === 'bound' || status === 'already_bound')) {
      try {
        const recovered = matchResults.recover(matchId, seatNo, key);
        if (recovered && recovered.winnerRole && recovered.seat.outcome !== 'annulled') {
          profileStore.recordMatchResult({
            internalServerCall: true,
            resultSource: 'server',
            playerId: profileId,
            matchId,
            seatNo,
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
            isOnline: true,
          });
        }
      } catch (err) {
        console.warn('[Standalone Server] Local SQLite claim sync warning:', err?.message || err);
      }
    }
    return status;
  },
};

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

function sendJson(res, status, payload, extraHeaders = {}) {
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

async function handleLocalApiRequest(req, res, reqUrl) {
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
      sendJson(
        res,
        200,
        {
          ok: true,
          storageMode,
          supabaseConfigured: isCloudSupabaseEnabled,
        },
        corsHeaders
      );
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/init') {
      const body = await readJsonBody(req);
      const result = profileStore.initOrLoadProfile({
        playerId: body.playerId,
        agentName: body.agentName ?? body.nickname,
        avatarId: body.avatarId ?? body.avatar,
        sessionToken,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'GET' && (apiPath === '/api/profile' || apiPath.startsWith('/api/profile/'))) {
      const subPath = apiPath === '/api/profile' ? '' : decodeURIComponent(apiPath.slice('/api/profile/'.length));
      if (subPath && subPath.includes('/')) {
        sendJson(res, 404, { ok: false, error: 'Not Found' }, corsHeaders);
        return;
      }
      const playerId = subPath || reqUrl.searchParams.get('playerId') || undefined;
      const result = profileStore.getProfile({ playerId, sessionToken });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (
      (req.method === 'PATCH' && apiPath === '/api/profile') ||
      (req.method === 'POST' && apiPath === '/api/profile/update')
    ) {
      const body = await readJsonBody(req);
      const { playerId, updates, ...rest } = body || {};
      const result = profileStore.updateProfile({
        playerId,
        sessionToken,
        updates: updates && typeof updates === 'object' ? updates : rest,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/register') {
      const body = await readJsonBody(req);
      const result = profileStore.registerAccount({
        playerId: body.playerId,
        sessionToken,
        login: body.login,
        password: body.password,
        agentName: body.agentName ?? body.nickname,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/login') {
      const clientIp = getNodeClientIp(req);
      if (!authLoginRateLimiter.allow(clientIp)) {
        sendJson(res, 429, { ok: false, error: 'Слишком много попыток входа. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const result = profileStore.loginAccount({
        login: body.login,
        password: body.password,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/recover') {
      const clientIp = getNodeClientIp(req);
      if (!authRecoverRateLimiter.allow(clientIp)) {
        sendJson(res, 429, { ok: false, error: 'Слишком много попыток восстановления. Повторите позже.', storageMode }, corsHeaders);
        return;
      }
      const body = await readJsonBody(req);
      const result = profileStore.recoverAccount({
        identifier: body.identifier ?? body.login ?? body.agentName ?? body.playerId,
        recoveryKey: body.recoveryKey,
        newPassword: body.newPassword,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/logout') {
      const result = profileStore.logoutAccount({ sessionToken });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/profile/economy') {
      const body = await readJsonBody(req);
      let verifiedServerReceipt = false;
      let resolvedAmount = body.amount;
      let resolvedTxId = body.txId;

      if (body.action === 'AWARD_POT') {
        sendJson(
          res,
          403,
          { ok: false, error: 'Выплата банка выполняется только атомарно при фиксации результата матча', storageMode },
          corsHeaders
        );
        return;
      }

      if (body.action === 'REFUND_BET') {
        const headerKey = req.headers['x-match-recovery-key'];
        const recoveryKey = typeof headerKey === 'string' ? headerKey.trim() : '';
        if (
          !/^[A-Za-z0-9_-]{43}$/.test(recoveryKey) ||
          !Number.isInteger(body.seatNo) ||
          typeof body.matchId !== 'string'
        ) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Требуется подтверждённая серверная квитанция recoveryKey в заголовке для возврата ставки', storageMode },
            corsHeaders
          );
          return;
        }
        const authCheck = profileStore.getProfile({ sessionToken, playerId: body.playerId });
        if (!authCheck.ok || !authCheck.profile) {
          sendJson(res, authCheck.status || 401, { ok: false, error: authCheck.error || 'Требуется авторизация', storageMode }, corsHeaders);
          return;
        }
        const recovered = matchResults.recover(body.matchId, body.seatNo, recoveryKey);
        if (!recovered) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Серверная квитанция матча не найдена или недействительна', storageMode },
            corsHeaders
          );
          return;
        }
        if (recovered.seat?.profileId && recovered.seat.profileId !== authCheck.profile.id) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Чужое место матча не может быть использовано для возврата ставки', storageMode },
            corsHeaders
          );
          return;
        }
        const isRefundable = recovered.seat?.outcome === 'annulled' || recovered.seat?.outcome === 'draw';
        const seatsCount = Array.isArray(recovered.seats) && recovered.seats.length > 0 ? recovered.seats.length : 1;
        const maxRefund = Math.floor((Number(recovered.matchPot) || 0) / seatsCount);
        if (!isRefundable || maxRefund <= 0) {
          sendJson(
            res,
            403,
            { ok: false, error: 'Возврат ставки разрешён только для отменённого или ничейного серверного матча', storageMode },
            corsHeaders
          );
          return;
        }
        resolvedAmount = maxRefund;
        resolvedTxId = `refund_${recovered.matchId}_${recovered.seat.seatNo}`;
        verifiedServerReceipt = true;
      }

      const result = profileStore.applyEconomyAction({
        sessionToken,
        playerId: body.playerId,
        action: body.action,
        amount: resolvedAmount,
        txId: resolvedTxId,
        verifiedServerReceipt,
      });
      sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
      return;
    }

    if (req.method === 'DELETE' && apiPath === '/api/profile') {
      const body = await readJsonBody(req);
      const playerId = body?.playerId || reqUrl.searchParams.get('playerId') || undefined;
      const result = profileStore.deleteAccount({
        sessionToken,
        playerId,
      });
      sendJson(res, result.status || 200, result, corsHeaders);
      return;
    }

    if (req.method === 'POST' && apiPath === '/api/match-result') {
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
        const recovered = matchResults.recover(body.matchId, body.seatNo, recoveryKey);
        if (!recovered) {
          sendJson(res, 404, { ok: false, error: 'Результат серверного матча не найден', storageMode }, corsHeaders);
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
          isOnline: !body.isTvParty,
          isTvParty: Boolean(body.isTvParty),
          resultSource: 'server',
          competitive: true,
        });
        sendJson(res, result.status || 200, { ...result, storageMode }, corsHeaders);
        return;
      }

      if (body.isOnline || body.isTvParty) {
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
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Unknown API endpoint' }, corsHeaders);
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
}
const EMPTY_ROOM_CLEANUP_DELAY_MS = GameRoomServerModule.EMPTY_ROOM_MS;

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

export function scheduleRoomCleanup(roomId, entry) {
  if (entry.cleanupTimer || entry.roomCtx._connectionsMap.size) return;
  const generation = ++entry.generation;
  entry.cleanupScheduledAt = Date.now() + EMPTY_ROOM_CLEANUP_DELAY_MS;
  entry.cleanupTimer = setTimeout(() => {
    if (rooms.get(roomId) !== entry || entry.generation !== generation) return;
    entry.cleanupTimer = null;
    entry.cleanupScheduledAt = null;
    if (entry.roomCtx._connectionsMap.size) return;
    // После двойного отключения до очистки остаётся лишь 30 секунд на запись.
    if (entry.server.hasPendingResult) return scheduleRoomCleanup(roomId, entry);
    try {
      entry.server.dispose();
      rooms.delete(roomId);
    } catch (err) {
      console.error('[Standalone Server] Cleanup error:', roomId, err);
      scheduleRoomCleanup(roomId, entry);
    }
  }, EMPTY_ROOM_CLEANUP_DELAY_MS);
}

async function sendHandlerResponse(res, response) {
  const body = response.body === null ? undefined : Buffer.from(await response.arrayBuffer());
  const headers = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) headers['set-cookie'] = cookies;
  res.writeHead(response.status, headers);
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const recoveryUrl = new URL(req.url, 'http://localhost');
  if (recoveryUrl.pathname === '/health' && ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const headers = buildApiCorsHeaders(req, 'GET, HEAD, OPTIONS');
    if (req.method === 'OPTIONS') {
      const denied = req.headers.origin && !headers['Access-Control-Allow-Origin'];
      res.writeHead(denied ? 403 : 204, headers);
      res.end();
      return;
    }
    const activePort = Number(server.address()?.port || PORT);
    const lanHosts = getPreferredLanHosts(activePort, process.env.STANDALONE_HOST);
    const storageMode = isCloudSupabaseEnabled ? 'supabase' : 'local_sqlite';
    res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      req.method === 'HEAD'
        ? undefined
        : JSON.stringify({
            ok: true,
            status: 'ok',
            service: 'detective-game-standalone',
            port: activePort,
            lanHosts,
            storageMode,
            supabaseConfigured: isCloudSupabaseEnabled,
          })
    );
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
    const response = await getOrCreateRoom('main').server.onRequest(new Request(recoveryUrl, {
      method: req.method,
      headers: req.headers,
    }));
    await sendHandlerResponse(res, response);
    return;
  }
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

  const hostHeader = req.headers.host || `localhost:${PORT}`;
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  const reqUrl = new URL(req.url, `${protocol}://${hostHeader}`);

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

  // 4. Раздача собранного фронтенда из dist/ (если папка существует)
  if ((req.method === 'GET' || req.method === 'HEAD') && existsSync(DIST_DIR)) {
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Bad Request' }));
      return;
    }

    const normalizedPath = decodedPath.replace(/^\/detective-game(?=\/|$)/, '') || '/';
    const relativePath = normalizedPath === '/' ? 'index.html' : normalizedPath.replace(/^\/+/, '');
    const targetPath = resolve(DIST_DIR, relativePath);
    if (targetPath !== DIST_DIR && !targetPath.startsWith(DIST_DIR + sep)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }

    try {
      if (existsSync(targetPath)) {
        const targetStat = statSync(targetPath);
        if (targetStat.isFile()) {
          sendStaticFile(req, res, targetPath, targetStat.mtimeMs);
          return;
        }
      }

      if (!extname(relativePath)) {
        const indexHtmlPath = resolve(DIST_DIR, 'index.html');
        if (existsSync(indexHtmlPath)) {
          const indexStat = statSync(indexHtmlPath);
          if (indexStat.isFile()) {
            sendStaticFile(req, res, indexHtmlPath, indexStat.mtimeMs);
            return;
          }
        }
      }
    } catch (err) {
      console.error('[Standalone Server] Static file error:', err);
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
  const origin = req.headers.origin;
  if (origin) {
    const allowedOrigins = resolveAllowedOrigins();
    if (!isSameOrigin(origin, req.headers.host) && !isOriginAllowed(origin, allowedOrigins)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
  }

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

    ws.on('error', (err) => {
      console.warn('[Standalone Server] Lobby socket error:', err);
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
    } catch (err) {
      console.error(`[Standalone Server] onClose error in room ${roomId}:`, err);
    } finally {
      scheduleRoomCleanup(roomId, entry);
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
    profileStore.close();
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.on('error', (err) => {
    console.error(formatPortError(err, Number(PORT)));
    try {
      matchResults.close();
      profileStore.close();
    } catch {
      // Игнорируем вторичную ошибку закрытия БД при аварийном выходе
    }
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
      stopDelivery = startMatchResultDelivery(matchResults, send, {
        onStoreError: () => console.warn('[Standalone Server] Could not process SQLite match delivery queue.'),
      });
    } catch {
      console.warn('[Standalone Server] Cloud match delivery is disabled: invalid Supabase URL or service_role key.');
    }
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
