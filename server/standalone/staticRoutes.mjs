import { logFailure } from './lifecycle.mjs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';
import { sendJson } from './httpHelpers.mjs';

const DIST_DIR = fileURLToPath(new URL('../../dist', import.meta.url));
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
      : '  Архив досье:     Локальный серверный архив SQLite',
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

  return `\n[ОШИБКА] Не удалось запустить локальный игровой сервер.\n`;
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

export function sendHealth(req, res, server, PORT, { isCloudSupabaseEnabled, matchResults, profileStore }, buildApiCorsHeaders) {
  const headers = buildApiCorsHeaders(req, 'GET, HEAD, OPTIONS');
  if (req.method === 'OPTIONS') {
    const denied = req.headers.origin && !headers['Access-Control-Allow-Origin'];
    res.writeHead(denied ? 403 : 204, headers);
    res.end();
    return;
  }
  try {
    matchResults.checkStorage();
    profileStore.checkStorage();
  } catch {
    res.writeHead(503, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ ok: false, status: 'unavailable' }));
    return;
  }
  if (process.env.NODE_ENV === 'production') {
    res.writeHead(200, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ ok: true, status: 'ok' }));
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
}

export function sendStorageStatus(res, corsHeaders, storageMode, isCloudSupabaseEnabled) {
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
}

export function serveStatic(req, res, reqUrl) {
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
    } catch {
      logFailure('STATIC_FILE_FAILED');
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal Server Error' }));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
}

export { getLocalLanAddresses, getPreferredLanHosts, formatStartupBanner, formatPortError, openDefaultBrowser };
