import { ru } from "../i18n/ru";
import type { ServerEvent, ServerEventType } from "../types/multiplayer";

/**
 * Список серверных событий, которые клиент обязан разбирать отдельно
 * от обычной синхронизации состояния.
 */
export const SERVER_EVENT_TYPES: readonly ServerEventType[] = [
  "TURN_TIMER_PAUSED",
  "TURN_TIMER_RESUMED",
  "DUAL_DISCONNECT_PAUSE",
  "MATCH_ANNULLED",
  "SYNC_ERROR",
  "ACTION_REJECTED",
  "SESSION_SUPERSEDED",
] as const;

const SERVER_EVENT_TYPE_SET = new Set<string>(SERVER_EVENT_TYPES);

/** Проверяет, относится ли тип пакета к известным серверным событиям. */
export function isServerEventType(type: unknown): type is ServerEventType {
  return typeof type === "string" && SERVER_EVENT_TYPE_SET.has(type);
}

function toFiniteNonNegativeNumber(value: unknown): number | null {
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

function normalizeReason(reason: unknown): string {
  return typeof reason === "string" && reason.trim().length > 0 ? reason.trim() : "UNKNOWN_REASON";
}

function isEventRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Безопасно разбирает входящий пакет и возвращает типизированное серверное событие.
 * Возвращает `null`, если пакет не относится к серверным событиям или содержит
 * некорректные поля (защита от битых/поддельных данных).
 */
export function parseServerEvent(raw: unknown): ServerEvent | null {
  let data = raw;

  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw);
    } catch {
      return null;
    }
  }

  if (!isEventRecord(data)) return null;
  if (!isServerEventType(data.type)) return null;

  switch (data.type) {
    case "TURN_TIMER_PAUSED":
    case "TURN_TIMER_RESUMED": {
      const remainingMs = toFiniteNonNegativeNumber(data.remainingMs);
      if (remainingMs === null) return null;
      return { type: data.type, remainingMs };
    }
    case "DUAL_DISCONNECT_PAUSE": {
      const gracePeriodMs = toFiniteNonNegativeNumber(data.gracePeriodMs);
      if (gracePeriodMs === null) return null;
      return { type: data.type, gracePeriodMs };
    }
    case "MATCH_ANNULLED": {
      const message =
        typeof data.message === "string" && data.message.trim().length > 0
          ? data.message.trim()
          : undefined;
      return { type: data.type, reason: normalizeReason(data.reason), message };
    }
    case "SYNC_ERROR": {
      const actionType =
        typeof data.actionType === "string" && data.actionType.trim().length > 0
          ? data.actionType.trim()
          : undefined;
      return { type: data.type, reason: normalizeReason(data.reason), actionType };
    }
    case "ACTION_REJECTED":
    case "SESSION_SUPERSEDED": {
      return { type: data.type, reason: normalizeReason(data.reason) };
    }
    default:
      return null;
  }
}

const REJECT_REASON_TEXT = ru.gameplay.rejection;

/**
 * Проверяет, является ли код причиной ОБЫЧНОГО отказа действия.
 *
 * Такие отказы сервер присылает отправителю парой `SYNC_ERROR` + `ACTION_REJECTED`,
 * но настоящей рассинхронизацией они не являются — показывать тяжёлую модалку
 * переподключения для них нельзя.
 *
 * Неизвестный код считается НЕ обычным отказом (потенциальный реальный десинк).
 */
export function isActionRejectReason(reason: unknown): boolean {
  if (typeof reason !== "string") return false;
  return Object.prototype.hasOwnProperty.call(REJECT_REASON_TEXT, reason);
}

/** Превращает машиночитаемый код отказа сервера в понятный текст для игрока. */
export function getServerRejectReasonText(reason?: string, g = ru.gameplay): string {
  if (!reason) return g.rejectionFallback;
  const known = isActionRejectReason(reason) ? g.rejection[reason as keyof typeof g.rejection] : undefined;
  if (known) return known;
  console.warn("[serverEvents] Unknown server reject reason:", reason);
  return g.rejectionFallback;
}

/** Текст уведомления о рассинхронизации состояния с рекомендацией переподключиться. */
export function getSyncErrorMessage(reason?: string, g = ru.gameplay): string {
  const base = g.syncError;
  if (!reason || reason === "UNKNOWN_REASON") return base;
  const known = isActionRejectReason(reason) ? g.rejection[reason as keyof typeof g.rejection] : undefined;
  if (known) return g.withReason(base, known);
  console.warn("[serverEvents] Unknown sync error reason:", reason);
  return base;
}

/** Текст финального экрана для аннулированного матча. */
export function getMatchAnnulledMessage(reason?: string, message?: string, g = ru.gameplay): string {
  if (g === ru.gameplay && message && message.trim().length > 0) return message.trim();
  if (reason === "DRAW_DISCONNECT") {
    return g.drawDisconnect;
  }
  return g.annulmentFallback;
}

/** Форматирует миллисекунды в таймкод MM:SS (для баннера паузы таймера). */
export function formatRemainingMs(remainingMs: number | null | undefined): string {
  if (typeof remainingMs !== "number" || !Number.isFinite(remainingMs)) return "--:--";
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}
