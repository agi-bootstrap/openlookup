import { createHash, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";
import { getDb } from "../lib/db";
import { getOrgForKeyHash } from "../lib/credits";

const KEY_FORMAT = /^lk_[0-9a-f]{48}$/;

// Compile the lookup SQL once at module load. Re-using the same prepared
// statement across requests avoids the per-call parse/plan overhead of
// `db.query(...)` and is the largest single contributor to throughput on the
// hot validation path.
//
// The singleton `getDb()` resolves DB_PATH at first call — for tests this is
// already `:memory:` if the test file set the env before importing this
// module. Hoisting here is therefore safe.
const stmt = getDb().query(
  "SELECT key FROM api_keys WHERE key = ? AND revoked = 0",
);

// 60-second positive cache. We only cache successful (key found + not revoked)
// validations — never negatives.
//
// Why positives only:
//   - Caching negatives would let an attacker hammer a known-bad key and
//     pollute the cache (or, if we cached by hash, deny-of-service entries we
//     can't easily evict).
//   - Negatives are cheap: format check rejects garbage before the DB lookup,
//     and the prepared statement makes the DB lookup itself ~microseconds.
//
// Trade-off — revocation latency:
//   With this cache, a key marked `revoked = 1` in the DB stays accepted for
//   up to KEY_CACHE_TTL_MS after the most recent successful lookup. Operators
//   who need immediate revocation must call `flushKeyCache()` (exposed via
//   POST /internal/flush-key-cache). We accept ≤60s of stale validity as the
//   cost of avoiding a SQLite roundtrip on every authed request.
const KEY_CACHE_TTL_MS = 60_000;
const keyCache = new Map<string, number>(); // hash → expiresAt (ms epoch)

export function hashApiKey(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

export function isValidApiKey(plaintext: string): boolean {
  if (!plaintext) return false;
  // Validate format BEFORE touching the cache or DB. Avoids both wasted lookups
  // and any chance of garbage input becoming a cache key.
  if (!KEY_FORMAT.test(plaintext)) return false;

  const computedHash = hashApiKey(plaintext);

  // Cache fast-path: a still-valid positive entry skips the DB entirely.
  const expiresAt = keyCache.get(computedHash);
  const now = Date.now();
  if (expiresAt !== undefined) {
    if (expiresAt > now) {
      return true;
    }
    // Expired — drop it so the cache doesn't grow unboundedly with stale
    // entries from rotated keys.
    keyCache.delete(computedHash);
  }

  const row = stmt.get(computedHash) as { key: string } | undefined;
  if (!row) return false;

  // Explicit constant-time compare on the hex-decoded hashes. Both sides are
  // 32 bytes (sha256), so length is guaranteed equal — no length leak.
  const storedHashBuf = Buffer.from(row.key, "hex");
  const computedHashBuf = Buffer.from(computedHash, "hex");
  if (storedHashBuf.length !== computedHashBuf.length) return false;
  const ok = timingSafeEqual(storedHashBuf, computedHashBuf);
  if (ok) {
    keyCache.set(computedHash, now + KEY_CACHE_TTL_MS);
  }
  return ok;
}

/**
 * Clear all entries from the positive key cache.
 *
 * Returns the number of entries cleared, primarily for observability — the
 * `/internal/flush-key-cache` endpoint surfaces this value so operators can
 * confirm the flush had effect.
 *
 * Call this immediately after revoking or rotating a key in the DB to force
 * the next validation back to the source of truth.
 */
export function flushKeyCache(): number {
  const n = keyCache.size;
  keyCache.clear();
  return n;
}

/**
 * Record a successful API key usage by bumping request_count and setting
 * last_used_at. Resolves getDb() on each call so it always writes to the
 * current DB — this keeps the function test-override-safe (tests swap the DB
 * via setDbForTests after module load). Usage recording is off the hot path
 * (runs after next() returns), so the lack of a hoisted statement is fine.
 */
export function recordKeyUsage(keyHash: string): void {
  try {
    getDb().run(
      "UPDATE api_keys SET request_count = request_count + 1, last_used_at = ? WHERE key = ?",
      [Date.now(), keyHash],
    );
  } catch {
    // best-effort — never block the request path on usage telemetry
  }
}

/**
 * Test-only export of the hoisted prepared statement, so test suites can
 * count DB hits via a wrapper spy. NOT part of the public API — do not
 * import outside `tests/`.
 */
export const __apiKeyStmtForTests = stmt;

export const apiKeyMiddleware: MiddlewareHandler = async (c, next) => {
  const auth = c.req.header("Authorization") ?? "";
  const key = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!isValidApiKey(key)) {
    return c.json(
      {
        success: false,
        error: {
          message: "Invalid or missing API key",
          code: "UNAUTHORIZED",
          type: "authentication_error",
        },
      },
      401,
    );
  }
  const keyHash = hashApiKey(key);
  c.set("keyHash", keyHash);
  const org = getOrgForKeyHash(keyHash);
  if (org) c.set("org", org);
  await next();
  // Fire-and-forget — usage telemetry must never delay the request path.
  // Mirrors requestLogMiddleware's queueMicrotask pattern.
  queueMicrotask(() => recordKeyUsage(keyHash));
};
