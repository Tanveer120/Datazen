export interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitMaps = new Set<Map<string, RateLimitEntry>>();

function startCleanup(): void {
  setInterval(() => {
    const now = Date.now();
    for (const map of rateLimitMaps) {
      for (const [key, entry] of map) {
        if (now > entry.resetAt) map.delete(key);
      }
    }
  }, 60_000).unref();
}

startCleanup();

/**
 * Shared per-key sliding-window rate limiter with periodic cleanup to prevent
 * unbounded in-memory Map growth.
 */
export function createRateLimiter(maxPerWindow: number, windowMs: number) {
  const map = new Map<string, RateLimitEntry>();
  rateLimitMaps.add(map);

  return {
    check(key: string): { allowed: boolean; retryAfterMs?: number } {
      const now = Date.now();
      const entry = map.get(key);

      if (!entry || now > entry.resetAt) {
        map.set(key, { count: 1, resetAt: now + windowMs });
        return { allowed: true };
      }

      if (entry.count >= maxPerWindow) {
        return { allowed: false, retryAfterMs: entry.resetAt - now };
      }

      entry.count++;
      return { allowed: true };
    },
  };
}