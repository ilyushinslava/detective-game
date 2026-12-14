/**
 * Лёгкий sliding-window rate-limiter для защиты WebSocket и HTTP-эндпоинтов
 * от флуда сообщениями и брутфорса кодов комнат.
 */
export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private buckets = new Map<string, number[]>();

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  /** Возвращает `true`, если запрос укладывается в лимит, иначе `false`. */
  allow(key: string, now: number = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(key);
    if (!timestamps) {
      this.buckets.set(key, [now]);
      return true;
    }

    let firstValid = 0;
    while (firstValid < timestamps.length && timestamps[firstValid] <= cutoff) {
      firstValid++;
    }
    if (firstValid > 0) {
      timestamps.splice(0, firstValid);
    }

    if (timestamps.length >= this.maxRequests) {
      return false;
    }

    timestamps.push(now);
    if (this.buckets.size > 1000) {
      this.prune(cutoff);
    }
    return true;
  }

  /** Удаляет счётчик при закрытии соединения. */
  delete(key: string): void {
    this.buckets.delete(key);
  }

  private prune(cutoff: number): void {
    for (const [key, timestamps] of this.buckets.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] <= cutoff) {
        this.buckets.delete(key);
      }
    }
  }
}

/** Извлекает идентификатор клиента (IP) из HTTP-запроса для rate-limit. */
export function getClientIpFromRequest(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "anonymous";
}
