export const DEFAULT_GATEWAY = "detective-game-server.ilyushinslava.workers.dev";
export const RENDER_WAKE_DELAY_MS = 5_000;
export const RENDER_CONNECT_TIMEOUT_MS = 55_000;

export function isRenderHost(hostOrUrl: string): boolean {
  try {
    const host = hostOrUrl.includes("://") ? new URL(hostOrUrl).hostname : hostOrUrl.replace(/:\d+$/, "");
    return /\.onrender\.com$/i.test(host);
  } catch {
    return /\.onrender\.com(?::\d+)?(?:\/|$)/i.test(hostOrUrl);
  }
}

export function isLocalOrLanHostname(hostname: string): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\]|(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3})$/i.test(hostname)
    || /\.(local|lan)$/i.test(hostname);
}

// Общая нормализация для CSP сборки и сетевого клиента.
export function parseGateway(value: string) {
  const explicit = value.includes("://");
  const url = new URL(explicit ? value : "https://" + value);
  const local = isLocalOrLanHostname(url.hostname);
  if (!explicit && local) url.protocol = "http:";
  const secure = url.protocol === "https:" || url.protocol === "wss:";
  return {
    local,
    host: url.host,
    httpProtocol: secure ? "https:" : "http:",
    wsProtocol: secure ? "wss:" : "ws:",
  };
}

export function cloudGateways(primary: string, backups: string): string[] {
  const origins = new Set<string>();
  for (const raw of [primary || DEFAULT_GATEWAY, ...backups.split(",")]) {
    const value = raw.trim();
    if (!value) continue;
    try {
      const url = new URL(value.includes("://") ? value : "https://" + value);
      if (!["https:", "wss:"].includes(url.protocol) || url.username || url.password ||
          url.pathname !== "/" || url.search || url.hash || isLocalOrLanHostname(url.hostname)) continue;
      origins.add("https://" + url.host);
    } catch { /* Пропускаем некорректный адрес. */ }
  }
  return [...origins];
}

export async function pingGateway(origin: string, reportFailure?: (reason: string) => void): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  const start = performance.now();
  try {
    const response = await fetch(origin + "/health", {
      signal: controller.signal, cache: "no-store", credentials: "omit", redirect: "error",
    });
    // Провайдер может вернуть HTML-заглушку с кодом 200.
    if (!response.ok) {
      reportFailure?.("HTTP " + response.status);
      return null;
    }
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("ok" in body) || body.ok !== true) {
      reportFailure?.("Invalid /health");
      return null;
    }
    return Math.max(1, Math.round(performance.now() - start));
  } catch (error) {
    reportFailure?.(controller.signal.aborted ? "HTTP timeout" : error instanceof SyntaxError ? "Invalid /health" : "DNS/fetch error");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Все запросы стартуют сразу. Медленный резерв не задерживает доступный основной сервер.
export async function firstLiveGateway(origins: string[], report: (origin: string, ms: number | null) => void) {
  const checks = origins.map(async origin => {
    const ms = await pingGateway(origin);
    report(origin, ms);
    return ms === null ? null : origin;
  });
  for (const check of checks) {
    const live = await check;
    if (live) return live;
  }
  return null;
}
