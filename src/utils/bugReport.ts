import { GAME_CONFIG } from "../config/gameConfig";
import { activeGateway, gatewayPings, resolveGatewayEndpoints } from "../config/gatewaySession";

declare const __APP_COMMIT_SHA__: string;

export const MAX_ERROR_BUFFER_SIZE = 10;
export const MAX_WS_CLOSE_BUFFER_SIZE = 5;

export interface BugReportErrorEntry {
  timestamp: string;
  source: "protocol" | "console.error" | "onerror" | "unhandledrejection";
  message: string;
  frames?: string[];
}

export interface BugReportWsCloseEntry {
  timestamp: string;
  code: number | null;
  reason: string;
}

export interface BugReportExtra {
  screen?: string;
  phase?: string;
  roomId?: string;
}

const SENSITIVE_QUERY_KEYS: Record<string, true> = {
  token: true,
  authtoken: true,
  auth_token: true,
  access_token: true,
  refresh_token: true,
  id_token: true,
  auth: true,
  authorization: true,
  password: true,
  passwd: true,
  pass: true,
  secret: true,
  key: true,
  apikey: true,
  api_key: true,
  recoverykey: true,
  recovery_key: true,
  session: true,
  sessionid: true,
  session_id: true,
  jwt: true,
  sig: true,
  signature: true,
  code: true,
};

const MAX_MESSAGE_LENGTH = 240;

let errorBuffer: BugReportErrorEntry[] = [];
let wsCloseBuffer: BugReportWsCloseEntry[] = [];
let isInitialized = false;
let originalConsoleError: ((...args: unknown[]) => void) | null = null;
let originalOnError: OnErrorEventHandler | null = null;
let originalOnUnhandledRejection: ((this: WindowEventHandlers, ev: PromiseRejectionEvent) => unknown) | null = null;

export function sanitizeSecretText(input: string): string {
  if (!input) return "";
  let out = String(input);

  // JWT tokens (header.payload.signature)
  out = out.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "[REDACTED_JWT]");

  // Bearer tokens
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");

  // Recovery keys (e.g. INQR-XXXX-XXXX-XXXX)
  out = out.replace(/\bINQR-[A-Z0-9-]{4,}\b/gi, "[REDACTED_KEY]");

  // Bare local session tokens (e.g. local_tok_...)
  out = out.replace(/local_tok_[A-Za-z0-9_-]+/g, "[REDACTED_TOKEN]");

  // Key=value or "key":"value" secret pairs
  out = out.replace(
    /(\b(?:authToken|auth_token|hostToken|host_token|sessionToken|x-match-recovery-key|recovery-key|access_token|refresh_token|id_token|recoveryKey|recovery_key|password|passwd|secret|apiKey|api_key|token)\b\s*["']?\s*[:=]\s*["']?)([^\s"',;}\])&]+)/gi,
    "$1[REDACTED]"
  );

  // Collapse whitespace/newlines for compact single-line entries
  out = out.replace(/[\r\n\t]+/g, " ").trim();

  if (out.length > MAX_MESSAGE_LENGTH) {
    out = out.slice(0, MAX_MESSAGE_LENGTH - 3) + "...";
  }

  return out;
}

export function sanitizeUrlForReport(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    const safeParams = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
      const normalized = key.toLowerCase();
      if (SENSITIVE_QUERY_KEYS[normalized]) return;
      if (normalized.indexOf("token") !== -1 || normalized.indexOf("secret") !== -1 || normalized.indexOf("pass") !== -1 || normalized.indexOf("auth") !== -1 || normalized.indexOf("key") !== -1) {
        return;
      }
      safeParams.append(key, sanitizeSecretText(value));
    });
    const queryStr = safeParams.toString();
    return parsed.origin + parsed.pathname + (queryStr ? "?" + queryStr : "");
  } catch {
    const hashIdx = rawUrl.indexOf("#");
    const withoutHash = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
    const queryIdx = withoutHash.indexOf("?");
    const base = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
    return sanitizeSecretText(base);
  }
}

function formatArg(arg: unknown): string {
  if (typeof arg === "string") return arg;
  if (arg instanceof Error) {
    return arg.name ? `${arg.name}: ${arg.message}` : arg.message;
  }
  if (arg === null || arg === undefined) return String(arg);
  if (typeof arg === "object") {
    try {
      return JSON.stringify(arg);
    } catch {
      return Object.prototype.toString.call(arg);
    }
  }
  return String(arg);
}

function pushErrorEntry(source: BugReportErrorEntry["source"], rawMessage: string, error?: unknown): void {
  const message = sanitizeSecretText(rawMessage);
  if (!message) return;

  const entry: BugReportErrorEntry = {
    timestamp: new Date().toISOString(),
    source,
    message,
  };

  if (error instanceof Error && typeof error.stack === "string") {
    entry.frames = error.stack.split(/\r?\n/)
      .filter(line => /^\s*at\s+|@(?:https?|file):/.test(line))
      .slice(0, 3)
      .map(line => sanitizeSecretText(line
        .replace(/(https?:\/\/)[^/\s]+@/gi, "$1")
        .replace(/[?#][^\s)]*?(?=:\d+:\d+\)?$|[\s)]|$)/g, "")));
  }
  if (errorBuffer.length >= MAX_ERROR_BUFFER_SIZE) {
    errorBuffer.shift();
  }
  errorBuffer.push(entry);
}

export function initBugReportBuffer(): void {
  if (isInitialized) return;
  isInitialized = true;

  if (typeof console !== "undefined" && typeof console.error === "function") {
    originalConsoleError = console.error;
    console.error = function (...args: unknown[]) {
      try {
        const joined = args.map(formatArg).join(" ");
        pushErrorEntry("console.error", joined, args.find(arg => arg instanceof Error));
      } catch {
        // Never break console.error
      }
      if (originalConsoleError) {
        originalConsoleError.apply(console, args);
      }
    };
  }

  if (typeof window !== "undefined") {
    originalOnError = window.onerror;
    window.onerror = function (message, source, lineno, colno, error) {
      try {
        const baseMsg = error instanceof Error
          ? `${error.name}: ${error.message}`
          : String(message || "Unknown error");
        const locationSuffix = source
          ? ` (${sanitizeUrlForReport(String(source))}${lineno ? `:${lineno}` : ""}${colno ? `:${colno}` : ""})`
          : "";
        pushErrorEntry("onerror", baseMsg + locationSuffix, error);
      } catch {
        // Never throw from error handler
      }
      if (typeof originalOnError === "function") {
        return originalOnError.call(window, message, source, lineno, colno, error);
      }
      return false;
    };

    originalOnUnhandledRejection = window.onunhandledrejection;
    window.onunhandledrejection = function (event: PromiseRejectionEvent) {
      try {
        const reason = event && "reason" in event ? event.reason : "Unhandled promise rejection";
        pushErrorEntry("unhandledrejection", formatArg(reason), reason);
      } catch {
        // Never throw from rejection handler
      }
      if (typeof originalOnUnhandledRejection === "function") {
        return originalOnUnhandledRejection.call(window, event);
      }
      return undefined;
    };
  }
}

export function recordProtocolError(type: "ACTION_REJECTED" | "SYNC_ERROR", reason?: string): void {
  pushErrorEntry("protocol", reason ? type + ": " + reason : type);
}

export function recordWsCloseEvent(code?: number | null, reason?: string): void {
  const normalizedCode = typeof code === "number" && Number.isFinite(code) ? code : null;
  const sanitizedReason = reason ? sanitizeSecretText(reason) : "";
  if (wsCloseBuffer.length >= MAX_WS_CLOSE_BUFFER_SIZE) {
    wsCloseBuffer.shift();
  }
  wsCloseBuffer.push({
    timestamp: new Date().toISOString(),
    code: normalizedCode,
    reason: sanitizedReason,
  });
}

export function getRecentWsCloseEvents(): BugReportWsCloseEntry[] {
  return wsCloseBuffer.slice();
}

export function getRecentBugReportErrors(): BugReportErrorEntry[] {
  return errorBuffer.slice();
}

export function resetBugReportBufferForTests(): void {
  errorBuffer = [];
  wsCloseBuffer = [];
  if (!isInitialized) return;
  isInitialized = false;

  if (originalConsoleError && typeof console !== "undefined") {
    console.error = originalConsoleError;
  }
  originalConsoleError = null;

  if (typeof window !== "undefined") {
    window.onerror = originalOnError;
    window.onunhandledrejection = originalOnUnhandledRejection;
  }
  originalOnError = null;
  originalOnUnhandledRejection = null;
}

function isTvLiteActive(): boolean {
  if (typeof document === "undefined") return false;
  if (document.documentElement && document.documentElement.classList.contains("tv-lite")) {
    return true;
  }
  if (document.body && document.body.classList.contains("tv-lite")) {
    return true;
  }
  return Boolean(document.querySelector(".tv-lite"));
}

function getGatewayLabel(): string {
  try {
    const active = activeGateway();
    if (active) return sanitizeUrlForReport(active);
    const endpoints = resolveGatewayEndpoints();
    return endpoints && endpoints.host ? endpoints.host : "unknown";
  } catch {
    return "unknown";
  }
}

function getGatewayPingsSummary(): string {
  try {
    const pings = gatewayPings();
    if (!pings || typeof pings !== "object") return "none";
    const entries = Object.keys(pings).map((origin) => {
      const ms = pings[origin];
      const label = sanitizeUrlForReport(origin);
      return `${label}=${typeof ms === "number" ? `${ms}ms` : "fail"}`;
    });
    return entries.length > 0 ? entries.join(", ") : "none";
  } catch {
    return "unknown";
  }
}

function formatRecentWsCloses(): string {
  if (wsCloseBuffer.length === 0) return "none";
  return wsCloseBuffer
    .map((item) => {
      const timePart = item.timestamp.length >= 19 ? item.timestamp.slice(11, 19) : item.timestamp;
      const codePart = item.code !== null ? String(item.code) : "unknown";
      return `[${timePart}] ${codePart}${item.reason ? ` (${item.reason})` : ""}`;
    })
    .join("; ");
}

export function buildBugReportText(extra?: BugReportExtra): string {
  const mode = (import.meta.env && import.meta.env.MODE) || "production";
  const url = typeof window !== "undefined" && window.location ? sanitizeUrlForReport(window.location.href) : "n/a";
  const ua = typeof navigator !== "undefined" && navigator.userAgent ? navigator.userAgent : "n/a";
  const online = typeof navigator !== "undefined" && typeof navigator.onLine === "boolean"
    ? (navigator.onLine ? "online" : "offline")
    : "unknown";
  const viewport = typeof window !== "undefined"
    ? `${window.innerWidth}x${window.innerHeight} (dpr=${window.devicePixelRatio || 1})`
    : "n/a";
  const tvLite = isTvLiteActive() ? "on" : "off";
  const gateway = getGatewayLabel();
  const pingsSummary = getGatewayPingsSummary();
  const wsClosesSummary = formatRecentWsCloses();

  const lines: string[] = [
    "=== Under Inquiry Bug Report ===",
    `Version: ${GAME_CONFIG.VERSION} (${mode})`,
    `Commit: ${typeof __APP_COMMIT_SHA__ === "string" ? __APP_COMMIT_SHA__ : "unknown"}`,
    `Time: ${new Date().toISOString()}`,
    `URL: ${url}`,
    `Gateway: ${gateway}`,
    `GatewayPings: ${pingsSummary}`,
    `WS Closes: ${wsClosesSummary}`,
    `TV-Lite: ${tvLite}`,
    `Online: ${online}`,
    `Viewport: ${viewport}`,
    `UA: ${ua}`,
  ];

  if (extra && extra.screen) {
    lines.push(`Screen: ${sanitizeSecretText(extra.screen)}`);
  }
  if (extra && extra.phase) {
    lines.push(`Phase: ${sanitizeSecretText(extra.phase)}`);
  }
  if (extra && extra.roomId) {
    lines.push(`RoomId: ${sanitizeSecretText(extra.roomId)}`);
  }

  lines.push(`Recent Errors (${errorBuffer.length}/${MAX_ERROR_BUFFER_SIZE}):`);
  if (errorBuffer.length === 0) {
    lines.push("  (none)");
  } else {
    for (let i = 0; i < errorBuffer.length; i++) {
      const item = errorBuffer[i];
      const timePart = item.timestamp.length >= 19 ? item.timestamp.slice(11, 19) : item.timestamp;
      lines.push(`  [${timePart}] [${item.source}] ${item.message}`);
      item.frames?.forEach(frame => lines.push(`    ${frame}`));
    }
  }

  return lines.join("\n");
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below
    }
  }

  if (typeof document === "undefined" || typeof document.execCommand !== "function") {
    return false;
  }

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    if (typeof textarea.setSelectionRange === "function") {
      textarea.setSelectionRange(0, text.length);
    }
    return Boolean(document.execCommand("copy"));
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
