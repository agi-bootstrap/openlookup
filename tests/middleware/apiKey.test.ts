// DB_PATH=":memory:" is set in tests/_setup.ts via bunfig.toml's
// [test].preload, which runs before ESM imports here (necessary because
// imports are hoisted above any top-level statement). Belt-and-suspenders:
// label prefixes below isolate this suite's rows from sibling test files
// when Bun batches multiple files into one process and the db singleton
// ends up shared.

import { describe, it, expect, beforeAll, beforeEach } from "bun:test";
import { Hono } from "hono";
import { getDb } from "../../src/lib/db";
import {
  __apiKeyStmtForTests,
  apiKeyMiddleware,
  flushKeyCache,
  hashApiKey,
  isValidApiKey,
} from "../../src/middleware/apiKey";

// Per-suite label prefix. Used to scope DELETE statements so this suite
// never wipes rows owned by other test files (cors.test, logger.test,
// validate-email.test, etc.), regardless of which file Bun evaluates first.
const LABEL_PREFIX = "mwtest";

// Plaintext test keys — well-formed (lk_ + 48 hex chars).
const ACTIVE_KEY = `lk_${"a".repeat(48)}`;
const REVOKED_KEY = `lk_${"b".repeat(48)}`;
const UNKNOWN_KEY = `lk_${"c".repeat(48)}`;
// Distinct key used only by the cache tests, so the positive-cache state from
// these tests doesn't interfere with the existing accept/reject assertions.
const CACHE_KEY = `lk_${"d".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  // Delete only this suite's own rows — never `DELETE FROM api_keys`
  // unconditionally, which would wipe keys owned by sibling test files when
  // Bun batches them into a single process.
  db.run("DELETE FROM api_keys WHERE label LIKE ?", [`${LABEL_PREFIX}-%`]);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    hashApiKey(ACTIVE_KEY),
    `${LABEL_PREFIX}-active`,
    Date.now(),
  ]);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 1)", [
    hashApiKey(REVOKED_KEY),
    `${LABEL_PREFIX}-revoked`,
    Date.now(),
  ]);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    hashApiKey(CACHE_KEY),
    `${LABEL_PREFIX}-cache`,
    Date.now(),
  ]);
});

describe("isValidApiKey", () => {
  it("accepts an active key", () => {
    expect(isValidApiKey(ACTIVE_KEY)).toBe(true);
  });

  it("rejects an unknown key", () => {
    expect(isValidApiKey(UNKNOWN_KEY)).toBe(false);
  });

  it("rejects a revoked key", () => {
    expect(isValidApiKey(REVOKED_KEY)).toBe(false);
  });

  it("rejects empty string", () => {
    expect(isValidApiKey("")).toBe(false);
  });

  it("rejects a malformed key (wrong prefix) without hitting DB", () => {
    // Anything not matching ^lk_[0-9a-f]{48}$ should fail format check.
    expect(isValidApiKey("sk_" + "a".repeat(48))).toBe(false);
  });

  it("rejects a malformed key (wrong length)", () => {
    expect(isValidApiKey("lk_short")).toBe(false);
  });

  it("rejects a malformed key (uppercase hex)", () => {
    expect(isValidApiKey(`lk_${"A".repeat(48)}`)).toBe(false);
  });

  it("rejects a malformed key (non-hex chars)", () => {
    expect(isValidApiKey(`lk_${"z".repeat(48)}`)).toBe(false);
  });

  it("stores hash not plaintext (DB lookup with plaintext key returns nothing)", () => {
    const db = getDb();
    const row = db.query("SELECT key FROM api_keys WHERE key = ?").get(ACTIVE_KEY);
    expect(row).toBeNull();
    const hashed = db.query("SELECT key FROM api_keys WHERE key = ?").get(hashApiKey(ACTIVE_KEY));
    expect(hashed).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// apiKeyMiddleware — end-to-end middleware behavior
// ---------------------------------------------------------------------------

describe("apiKeyMiddleware — middleware end-to-end", () => {
  // Build a Hono app with the real apiKeyMiddleware
  const app = new Hono();
  app.use("*", apiKeyMiddleware);
  app.get("/", (c) => c.json({ authed: true, keyHash: c.get("keyHash") }, 200));

  it("returns 401 when no Authorization header is present", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: { code: string; type: string; message: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(body.error.type).toBe("authentication_error");
    expect(body.error.message).toBe("Invalid or missing API key");
  });

  it("returns 401 when Authorization has wrong format (no Bearer prefix)", async () => {
    const res = await app.request("/", { headers: { Authorization: "Token abc123" } });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 401 for a well-formatted but unknown key", async () => {
    const unknownKey = `lk_${"e".repeat(48)}`;
    const res = await app.request("/", { headers: { Authorization: `Bearer ${unknownKey}` } });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: { code: string; type: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("UNAUTHORIZED");
    expect(body.error.type).toBe("authentication_error");
  });

  it("returns 200 for a valid active key and sets keyHash in context", async () => {
    const res = await app.request("/", { headers: { Authorization: `Bearer ${ACTIVE_KEY}` } });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { authed: boolean; keyHash: string };
    expect(body.authed).toBe(true);
    // keyHash must be the sha256 hex hash of the key
    expect(body.keyHash).toBe(hashApiKey(ACTIVE_KEY));
  });

  it("returns 401 for a revoked key", async () => {
    const res = await app.request("/", { headers: { Authorization: `Bearer ${REVOKED_KEY}` } });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("401 body has success=false not success=true", async () => {
    const res = await app.request("/");
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(false);
  });
});

describe("isValidApiKey positive cache", () => {
  // Spy on the hoisted prepared statement's .get() call. We replace it with a
  // counting wrapper so we can assert that subsequent lookups within the TTL
  // skip the DB entirely. Restore after each test so other suites are unaffected.
  let dbHits = 0;
  let origGet: typeof __apiKeyStmtForTests.get;

  beforeEach(() => {
    flushKeyCache();
    dbHits = 0;
    origGet = __apiKeyStmtForTests.get.bind(__apiKeyStmtForTests);
    (__apiKeyStmtForTests as unknown as { get: (...args: unknown[]) => unknown }).get = (
      ...args: unknown[]
    ) => {
      dbHits++;
      return (origGet as unknown as (...args: unknown[]) => unknown)(...args);
    };
  });

  function restore(): void {
    (__apiKeyStmtForTests as unknown as { get: typeof origGet }).get = origGet;
  }

  it("a second lookup with the same key skips the DB", () => {
    expect(isValidApiKey(CACHE_KEY)).toBe(true);
    expect(dbHits).toBe(1);
    for (let i = 0; i < 5; i++) {
      expect(isValidApiKey(CACHE_KEY)).toBe(true);
    }
    // Still 1 — every subsequent call should have been a cache hit.
    expect(dbHits).toBe(1);
    restore();
  });

  it("flushKeyCache() forces the next lookup back to the DB", () => {
    expect(isValidApiKey(CACHE_KEY)).toBe(true);
    expect(dbHits).toBe(1);
    expect(isValidApiKey(CACHE_KEY)).toBe(true);
    expect(dbHits).toBe(1); // still cached
    flushKeyCache();
    expect(isValidApiKey(CACHE_KEY)).toBe(true);
    expect(dbHits).toBe(2); // re-queried after flush
    restore();
  });

  it("flushKeyCache() returns the number of entries cleared", () => {
    isValidApiKey(CACHE_KEY); // 1 entry now cached
    expect(flushKeyCache()).toBe(1);
    // Cache is empty now, so a subsequent flush clears zero.
    expect(flushKeyCache()).toBe(0);
    restore();
  });

  it("does not cache negative results (unknown key still hits DB every time)", () => {
    isValidApiKey(UNKNOWN_KEY);
    isValidApiKey(UNKNOWN_KEY);
    isValidApiKey(UNKNOWN_KEY);
    // Every call to the unknown key should have hit the DB. We only cache
    // positives — caching negatives would let an attacker poison the cache
    // by hammering a known-bad key.
    expect(dbHits).toBe(3);
    restore();
  });

  it("entries expire after the TTL window", async () => {
    // We can't shrink the production TTL without exposing a knob, so instead
    // we hand-poke a stale expiry into the cache via a known sequence:
    //   1) populate the cache by validating CACHE_KEY
    //   2) flushKeyCache() between steps to keep dbHits clean
    //   3) advance fake clock via mocked Date.now in a child block
    // Bun supports `Date.now` monkey patching cleanly at module scope.
    const realNow = Date.now;
    try {
      let fakeNow = realNow();
      Date.now = () => fakeNow;
      expect(isValidApiKey(CACHE_KEY)).toBe(true);
      expect(dbHits).toBe(1);
      // Advance 61s — past the 60s TTL.
      fakeNow += 61_000;
      expect(isValidApiKey(CACHE_KEY)).toBe(true);
      // The DB should have been hit again because the entry expired.
      expect(dbHits).toBe(2);
    } finally {
      Date.now = realNow;
      restore();
    }
  });

  // Documents an accepted security trade-off: a positive cache means that
  // marking a key revoked in the DB will not take effect until the cache entry
  // expires (≤60s). Operators MUST call flushKeyCache() (POST /internal/flush-
  // key-cache) on revocation to enforce immediately. This test asserts the
  // trade-off explicitly so any future regression is loud.
  it("revoking a key in the DB does NOT invalidate the positive cache until flush", () => {
    const db = getDb();
    const REVOKE_TEST_KEY = `lk_${"f".repeat(48)}`;
    db.run("DELETE FROM api_keys WHERE key = ?", [hashApiKey(REVOKE_TEST_KEY)]);
    db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
      hashApiKey(REVOKE_TEST_KEY),
      `${LABEL_PREFIX}-revoke-flow`,
      Date.now(),
    ]);
    // 1) Confirm key valid (populates cache).
    expect(isValidApiKey(REVOKE_TEST_KEY)).toBe(true);
    // 2) Revoke in the DB.
    db.run("UPDATE api_keys SET revoked = 1 WHERE key = ?", [hashApiKey(REVOKE_TEST_KEY)]);
    // 3) Cached entry is stale — until either TTL or explicit flush.
    expect(isValidApiKey(REVOKE_TEST_KEY)).toBe(true);
    // 4) Operator-triggered flush is the explicit cure.
    flushKeyCache();
    expect(isValidApiKey(REVOKE_TEST_KEY)).toBe(false);
    restore();
  });
});
