// Ported from stock-control-financeiro (common/rate-limit.ts), with a configurable window.
// shortcut: per-process in-memory counter; use a shared store (Redis) if the API is scaled out.
// Keys come from req.ip, which assumes exactly ONE reverse-proxy hop (main.ts: trust proxy 1).
const PRUNE_AT = 1000;

/** Returns `limited(key)`: true once `key` was seen more than `limit` times in the window. */
export function createRateLimiter(limit: number, windowMs = 60_000) {
  const hits = new Map<string, { windowStart: number; count: number }>();
  return (key: string, now = Date.now()): boolean => {
    // Bounded memory: once the map grows, drop every key whose window already ended.
    if (hits.size >= PRUNE_AT) {
      for (const [k, h] of hits)
        if (now - h.windowStart >= windowMs) hits.delete(k);
    }
    const h = hits.get(key);
    if (!h || now - h.windowStart >= windowMs) {
      hits.set(key, { windowStart: now, count: 1 });
      return false;
    }
    return ++h.count > limit;
  };
}
