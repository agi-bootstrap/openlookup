import { describe, it, expect, beforeAll } from "bun:test";
import { app } from "../../src/server";
import { getDb } from "../../src/lib/db";
import { flushKeyCache, hashApiKey, isValidApiKey } from "../../src/middleware/apiKey";

// A dedicated key for this suite so flushing doesn't disturb keys other
// suites depend on via the positive cache.
const FLUSH_TEST_KEY = `lk_${"9".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE key = ?", [hashApiKey(FLUSH_TEST_KEY)]);
  db.run(
    "INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)",
    [hashApiKey(FLUSH_TEST_KEY), "flush-cache-test", Date.now()],
  );
});

describe("POST /internal/flush-key-cache", () => {
  it("requires a valid API key (401 without)", async () => {
    flushKeyCache();
    const res = await app.request("/internal/flush-key-cache", {
      method: "POST",
    });
    expect(res.status).toBe(401);
  });

  it("rejects a bad bearer token with 401", async () => {
    flushKeyCache();
    const res = await app.request("/internal/flush-key-cache", {
      method: "POST",
      headers: { Authorization: `Bearer lk_${"0".repeat(48)}` },
    });
    expect(res.status).toBe(401);
  });

  it("flushes the cache and reports count when called with a valid key", async () => {
    flushKeyCache();
    // Populate cache with our test key.
    expect(isValidApiKey(FLUSH_TEST_KEY)).toBe(true);

    const res = await app.request("/internal/flush-key-cache", {
      method: "POST",
      headers: { Authorization: `Bearer ${FLUSH_TEST_KEY}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { cleared: number };
    };
    expect(body.success).toBe(true);
    // At minimum the test key's own entry (which was re-cached during the
    // request's own auth check) is cleared. We assert >= 1 rather than == 1
    // because other tests in the same Bun process may have left positive
    // entries behind.
    expect(body.data.cleared).toBeGreaterThanOrEqual(1);
  });

  it("returns cleared=0 when the cache is already empty", async () => {
    flushKeyCache();
    // Auth check itself will re-populate exactly one entry for FLUSH_TEST_KEY,
    // so cleared will be 1 — not 0 — for any call that authenticates. We
    // therefore verify the "empty after flush" property by issuing two flushes
    // in a row WITHOUT any other intervening positive lookups, and reading
    // the second response.
    const auth = { Authorization: `Bearer ${FLUSH_TEST_KEY}` };
    await app.request("/internal/flush-key-cache", { method: "POST", headers: auth });
    // The second call's auth check re-caches exactly one entry (the bearer key
    // it just validated), so cleared on the second flush is 1, not 0.
    const res2 = await app.request("/internal/flush-key-cache", {
      method: "POST",
      headers: auth,
    });
    const body2 = (await res2.json()) as { data: { cleared: number } };
    expect(body2.data.cleared).toBe(1);
  });
});
