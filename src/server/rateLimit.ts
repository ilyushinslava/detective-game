/**
 * Лёгкий sliding-window rate-limiter для защиты WebSocket и HTTP-эндпоинтов
 * от флуда сообщениями и брутфорса кодов комнат.
 */
export class SlidingWindowRateLimiter {
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxBuckets: number;
  private buckets = new Map<string, number[]>();

  constructor(maxRequests: number, windowMs: number, maxBuckets: number = 1000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.maxBuckets = Math.max(1, maxBuckets);
  }

  get size(): number {
    return this.buckets.size;
  }

  /** Возвращает `true`, если запрос укладывается в лимит, иначе `false`. */
  allow(key: string, now: number = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(key);
    if (!timestamps) {
      if (this.buckets.size >= this.maxBuckets) {
        this.prune(cutoff);
        this.evictOldest(this.maxBuckets - 1);
      }
      this.buckets.set(key, [now]);
      return true;
    }

    // Обновляем порядок ключа для LRU-вытеснения
    this.buckets.delete(key);
    this.buckets.set(key, timestamps);

    let firstValid = 0;
    while (firstValid < timestamps.length && timestamps[firstValid] <= cutoff) {
      firstValid++;
    }
    if (firstValid > 0) {
      timestamps.splice(0, firstValid);
    }

    if (timestamps.length >= this.maxRequests) {
      if (this.buckets.size > this.maxBuckets) {
        this.prune(cutoff);
        this.evictOldest(this.maxBuckets);
      }
      return false;
    }

    timestamps.push(now);
    if (this.buckets.size > this.maxBuckets) {
      this.prune(cutoff);
      this.evictOldest(this.maxBuckets);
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

  private evictOldest(limit: number): void {
    while (this.buckets.size > limit) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }
}

/** Извлекает идентификатор клиента (IP) из HTTP-запроса для rate-limit. */
export function getClientIpFromRequest(req: Request, nodeClientIp?: string): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  const trustCloudflare = typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers" ||
    typeof process !== "undefined" && process.env?.TRUST_CLOUDFLARE === "1";
  if (trustCloudflare && cfIp) return cfIp;
  if (nodeClientIp) return nodeClientIp;

  const trustProxy =
    typeof process !== "undefined" && process.env?.TRUST_PROXY === "1";
  if (trustProxy) {
    const forwarded = req.headers.get("x-forwarded-for");
    if (forwarded) {
      const parts = forwarded.split(",").map((s) => s.trim()).filter(Boolean);
      const rightMost = parts[parts.length - 1];
      if (rightMost) return rightMost;
    }
    const realIp = req.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
  }

  return "anonymous";
}
