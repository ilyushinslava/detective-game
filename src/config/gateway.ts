export const DEFAULT_GATEWAY = "detective-game-server.ilyushinslava.workers.dev";
export const RENDER_WAKE_DELAY_MS = 5_000;
export const RENDER_CONNECT_TIMEOUT_MS = 55_000;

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
