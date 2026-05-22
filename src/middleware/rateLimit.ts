import type { Context, MiddlewareHandler } from "hono";

/**
 * In-memory sliding-window rate limiter.
 *
 * Each bucket holds the timestamps of recent requests. On every call we prune
 * entries older than (now - windowMs), then check the remaining count against
 * `limit`. O(N) per request, N = requests in window. Fine for low rates over
 * 60s windows.
 *
 * NOT cluster-safe — single process only. A real deployment behind multiple
 * nodes would back this with Redis or a similar shared store; for this build
 * scope this is sufficient and matches "minimal viable" for a single-box demo.
 */
export interface WindowSpec {
  /** Maximum requests per window before 429. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
  /**
   * Returns the bucket key for this request, or null to bypass the limiter
   * entirely. Bypassing is useful for limiters that only apply to a subset of
   * traffic (e.g. only to requests carrying a Bearer token).
   */
  getKey: (c: Context) => string | null;
}

/**
 * Every sliding-window bucket created via createRateLimiter, tracked so the
 * test-only reset helper can clear them all. Holds references only — never
 * read in production.
 */
const allWindowBuckets: Map<string, number[]>[] = [];

export function createRateLimiter(spec: WindowSpec): MiddlewareHandler {
  const buckets = new Map<string, number[]>();
  allWindowBuckets.push(buckets);

  return async (c, next) => {
    const key = spec.getKey(c);
    if (!key) return next();

    const now = Date.now();
    const cutoff = now - spec.windowMs;
    // Prune. We mutate a fresh array because filter() doesn't reuse storage.
    const prev = buckets.get(key) ?? [];
    const arr: number[] = [];
    for (const t of prev) {
      if (t > cutoff) arr.push(t);
    }

    if (arr.length >= spec.limit) {
      const oldest = arr[0]!;
      const resetMs = oldest + spec.windowMs;
      const retryAfterSec = Math.max(1, Math.ceil((resetMs - now) / 1000));
      c.header("X-RateLimit-Limit", String(spec.limit));
      c.header("X-RateLimit-Remaining", "0");
      c.header("X-RateLimit-Reset", new Date(resetMs).toISOString());
      c.header("Retry-After", String(retryAfterSec));
      // Write the pruned bucket back even on rejection so future calls see
      // the same windowed state.
      buckets.set(key, arr);
      return c.json(
        {
          success: false,
          error: {
            message: "Rate limit exceeded",
            code: "RATE_LIMITED",
            type: "rate_limit_error",
          },
        },
        429,
      );
    }

    arr.push(now);
    buckets.set(key, arr);
    c.header("X-RateLimit-Limit", String(spec.limit));
    c.header("X-RateLimit-Remaining", String(spec.limit - arr.length));
    c.header("X-RateLimit-Reset", new Date(now + spec.windowMs).toISOString());
    await next();
  };
}

/**
 * Best-effort client IP. Behind a reverse proxy we read X-Forwarded-For;
 * otherwise everyone shares the bucket "unknown" — which is fine for the
 * single-node scope but means without a proxy the per-IP limit acts as a global
 * limit. Falls back to a literal so the limiter still applies.
 */
function clientIp(c: Context): string {
  const xff = c.req.header("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return "unknown";
}

/** 100 req / 60s per source IP across /v1/validate/*. */
export const ipRateLimit: MiddlewareHandler = createRateLimiter({
  limit: 100,
  windowMs: 60_000,
  getKey: clientIp,
});

/**
 * 1000 req / 60s per API key. We key on the raw Bearer token — this means a
 * leaked key only burns its own bucket, not the legitimate caller's.
 */
export const keyRateLimit: MiddlewareHandler = createRateLimiter({
  limit: 1000,
  windowMs: 60_000,
  getKey: (c) => {
    const auth = c.req.header("Authorization") ?? "";
    return auth.startsWith("Bearer ") ? auth.slice(7) : null;
  },
});

/**
 * 50 failed-auth attempts / 60s per source IP. Wraps a child middleware and
 * only counts on 401 responses. Sits BEFORE apiKeyMiddleware so we can short-
 * circuit further attempts from the same source once the budget is spent.
 *
 * Implementation: separate per-IP bucket from `ipRateLimit` so successful
 * traffic doesn't deplete the failed-auth budget (and vice versa).
 */
const failedAuthBuckets = new Map<string, number[]>();
const FAILED_AUTH_LIMIT = 50;
const FAILED_AUTH_WINDOW_MS = 60_000;

export const failedAuthRateLimit: MiddlewareHandler = async (c, next) => {
  const ip = clientIp(c);
  const now = Date.now();
  const cutoff = now - FAILED_AUTH_WINDOW_MS;
  const prev = failedAuthBuckets.get(ip) ?? [];
  const arr: number[] = [];
  for (const t of prev) {
    if (t > cutoff) arr.push(t);
  }

  if (arr.length >= FAILED_AUTH_LIMIT) {
    const oldest = arr[0]!;
    const resetMs = oldest + FAILED_AUTH_WINDOW_MS;
    const retryAfterSec = Math.max(1, Math.ceil((resetMs - now) / 1000));
    c.header("X-RateLimit-Limit", String(FAILED_AUTH_LIMIT));
    c.header("X-RateLimit-Remaining", "0");
    c.header("X-RateLimit-Reset", new Date(resetMs).toISOString());
    c.header("Retry-After", String(retryAfterSec));
    failedAuthBuckets.set(ip, arr);
    return c.json(
      {
        success: false,
        error: {
          message: "Too many failed authentication attempts",
          code: "RATE_LIMITED",
          type: "rate_limit_error",
        },
      },
      429,
    );
  }

  await next();

  // If the downstream returned 401, charge this IP for a failed attempt.
  if (c.res.status === 401) {
    arr.push(now);
    failedAuthBuckets.set(ip, arr);
  } else {
    // Still persist the pruned bucket so old entries fall off over time.
    failedAuthBuckets.set(ip, arr);
  }
};

/**
 * Test-only helper: reset all in-memory buckets between test cases — the
 * per-IP/per-key sliding windows AND the failed-auth windows. Without this the
 * module-global buckets accumulate across every file in a `bun test` run and
 * eventually 429 unrelated tests. Not exported through any public surface.
 */
export function __resetRateLimitBucketsForTests(): void {
  failedAuthBuckets.clear();
  for (const b of allWindowBuckets) b.clear();
}
