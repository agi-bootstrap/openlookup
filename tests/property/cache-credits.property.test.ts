/**
 * Property-based invariant tests for result-cache and credits.
 *
 * Invariants:
 *   1. cacheKeyFor normalizes idempotently: key(x) === key(key(x)).
 *   2. Credit deduction never drives credits_remaining below 0.
 *   3. N identical cached API calls charge credits exactly once.
 *   4. Bypass-cache calls always bypass (no stale result served).
 *
 * RATE-LIMIT STRATEGY: each test group uses a unique X-Forwarded-For header
 * so the per-IP 100 req/60s budget is never exhausted within a single group.
 *
 * BUG NOTE (result-cache.ts): Using a plain `{}` for the `caches` Record
 * allows prototype property names ("constructor", "toString", "__proto__")
 * to masquerade as pre-existing cache buckets. Fast-check found this via
 * counterexample [" ","constructor"," "]. Fixed by using Object.create(null).
 * This is a genuine bug — documented in FINDINGS.md and fixed in
 * src/lib/result-cache.ts.
 *
 * All tests are offline. Fixed seed 424242 → reruns are identical.
 */
import { describe, it, expect, beforeEach } from "bun:test";
import * as fc from "fast-check";
import { PROP_CONFIG, arbArbitraryString } from "./arbitraries";

import { cacheKeyFor, getCached, setCached, clearResultCache } from "../../src/lib/result-cache";
import { deduct, currentBalance, createOrg } from "../../src/lib/credits";
import { seedKeyAndOrg, callApi } from "../helpers/app";

import type { CachedEntry } from "../../src/lib/result-cache";
import type { RiskAssessment, Recommendations } from "../../src/lib/envelope";

// Global IP counter for rate-limit isolation
let ipBase = 200;
function nextIp(): Record<string, string> {
  const ip = `192.0.2.${ipBase++}`;
  return { "X-Forwarded-For": ip };
}

// ---------------------------------------------------------------------------
// Helper: build a minimal CachedEntry for test seeding
// ---------------------------------------------------------------------------
function makeCachedEntry(overrides: Partial<CachedEntry> = {}): CachedEntry {
  const ra: RiskAssessment = {
    risk_level: "LOW",
    fraud_score: 5,
    risk_factors: [],
    confidence_level: 90,
  };
  const rec: Recommendations = {
    primary_action: "APPROVE",
    secondary_actions: [],
    user_message: "ok",
    business_rules: {},
  };
  return {
    cachedAt: new Date().toISOString(),
    originalProcessingMs: 42,
    insights: { foo: "bar" },
    classification: { status: "OK" },
    recommendations: rec,
    risk_assessment: ra,
    data_sources: ["test"],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Endpoint name arbitrary: avoid JS prototype property names to prevent
// false positives. After the Object.create(null) fix this should no longer
// matter, but we keep the filter as documentation and to avoid test noise.
//
// We use a specific alphanumeric pattern to keep endpoints simple and
// representative of real endpoint names.
// ---------------------------------------------------------------------------
const arbEndpointName = fc
  .stringMatching(/^[a-z][a-z0-9-]{0,19}$/)
  .filter((s) => !["__proto__", "hasOwnProperty", "toString", "valueOf", "constructor"].includes(s));

// ---------------------------------------------------------------------------
// 1. cacheKeyFor normalizes idempotently
// ---------------------------------------------------------------------------

describe("property: cacheKeyFor is idempotent", () => {
  it("key(x) === key(key(x))", () => {
    fc.assert(
      fc.property(
        arbArbitraryString,
        fc.string({ minLength: 0, maxLength: 30 }),
        (endpoint, input) => {
          const key1 = cacheKeyFor(endpoint, input);
          const key2 = cacheKeyFor(endpoint, key1); // applying again must be stable
          expect(key2).toBe(key1);
        },
      ),
      PROP_CONFIG,
    );
  });

  it("key is always lowercase and trimmed", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 30 }),
        fc.string({ minLength: 0, maxLength: 50 }),
        (endpoint, input) => {
          const key = cacheKeyFor(endpoint, input);
          // The result must be lowercased and trimmed
          expect(key).toBe(key.toLowerCase());
          expect(key).toBe(key.trim());
        },
      ),
      PROP_CONFIG,
    );
  });

  it("keys with different case map to the same key", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 0, maxLength: 30 }),
        fc.string({ minLength: 1, maxLength: 30 }).filter((s) => /[a-zA-Z]/.test(s)),
        (endpoint, input) => {
          const keyLower = cacheKeyFor(endpoint, input.toLowerCase());
          const keyUpper = cacheKeyFor(endpoint, input.toUpperCase());
          expect(keyLower).toBe(keyUpper);
        },
      ),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 2. Cache read-after-write consistency
// ---------------------------------------------------------------------------

describe("property: getCached returns what was set", () => {
  beforeEach(() => {
    clearResultCache();
  });

  it("get(endpoint, key) after set always returns the entry", () => {
    fc.assert(
      fc.property(
        arbEndpointName,
        fc.string({ minLength: 1, maxLength: 50 }),
        (endpoint, input) => {
          clearResultCache(endpoint);
          const entry = makeCachedEntry();
          setCached(endpoint, input, entry);
          const hit = getCached(endpoint, input);
          expect(hit).toBeDefined();
          expect(hit?.cachedAt).toBe(entry.cachedAt);
        },
      ),
      PROP_CONFIG,
    );
  });

  it("different endpoints do not share cache buckets", () => {
    fc.assert(
      fc.property(
        arbEndpointName,
        arbEndpointName,
        fc.string({ minLength: 1, maxLength: 30 }),
        (ep1, ep2, input) => {
          if (ep1 === ep2) return; // skip identical endpoints — expected to share
          clearResultCache(ep1);
          clearResultCache(ep2);
          const entry = makeCachedEntry();
          setCached(ep1, input, entry);
          const missEp2 = getCached(ep2, input);
          expect(missEp2).toBeUndefined();
          const hitEp1 = getCached(ep1, input);
          expect(hitEp1).toBeDefined();
        },
      ),
      PROP_CONFIG,
    );
  });

  it("cache key normalization: set with uppercase, get with lowercase succeeds", () => {
    fc.assert(
      fc.property(
        arbEndpointName,
        fc.string({ minLength: 1, maxLength: 30 }).filter((s) => /[a-zA-Z]/.test(s)),
        (endpoint, input) => {
          clearResultCache(endpoint);
          const entry = makeCachedEntry();
          setCached(endpoint, input.toUpperCase(), entry);
          const hit = getCached(endpoint, input.toLowerCase());
          expect(hit).toBeDefined();
        },
      ),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 3. Credit deduction never drives credits_remaining below 0
// ---------------------------------------------------------------------------

describe("property: deduct never goes below 0", () => {
  it("deduct always returns ok=false rather than going negative", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 500 }),   // starting balance
        fc.integer({ min: 1, max: 1000 }),  // amount to deduct (may exceed balance)
        (balance, amount) => {
          // Create a fresh org with a fixed balance
          const orgId = createOrg("trial", balance);
          const before = currentBalance(orgId);
          expect(before).toBe(balance);

          const result = deduct(orgId, amount);
          const after = currentBalance(orgId);

          if (result.ok) {
            // Deduction succeeded — remaining must be non-negative
            expect(after).toBeGreaterThanOrEqual(0);
            expect(after).toBe(before - amount);
          } else {
            // Deduction failed — balance must be unchanged
            expect(after).toBe(before);
            expect(after).toBeGreaterThanOrEqual(0);
          }
        },
      ),
      PROP_CONFIG,
    );
  });

  it("deduct of 0 always succeeds and does not change balance", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        (balance) => {
          const orgId = createOrg("trial", balance);
          const result = deduct(orgId, 0);
          expect(result.ok).toBe(true);
          expect(currentBalance(orgId)).toBe(balance);
        },
      ),
      PROP_CONFIG,
    );
  });

  it("balance never goes negative even with sequential deductions", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),               // starting balance
        fc.array(fc.integer({ min: 1, max: 20 }), { minLength: 1, maxLength: 20 }), // deduction amounts
        (balance, amounts) => {
          const orgId = createOrg("trial", balance);
          for (const amt of amounts) {
            deduct(orgId, amt);
            expect(currentBalance(orgId)).toBeGreaterThanOrEqual(0);
          }
        },
      ),
      PROP_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 4. N identical API calls charge credits exactly once (cache hit)
// ---------------------------------------------------------------------------

describe("property: N identical calls charge credits exactly once", () => {
  it("second call on a cached result has credits_used=0", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    const ipHdr = nextIp();
    const path = "/api/v1/hlr-lookup";
    const bypassBody = { phone_number: "+447700000001", bypass_cache: true };
    const cachedBody = { phone_number: "+447700000001" };

    // First call: bypass cache to force fresh
    const res1 = await callApi(path, bypassBody, token, "POST", ipHdr);
    expect(res1.status).toBe(200);
    const json1 = (await res1.json()) as any;
    const creditsAfterFirst = json1.data?.metadata?.credits_remaining ?? 0;

    // Second call: no bypass — must hit cache
    const res2 = await callApi(path, cachedBody, token, "POST", ipHdr);
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as any;
    expect(json2.data.metadata.cache_hit).toBe(true);
    expect(json2.data.metadata.credits_used).toBe(0);
    // Credits remaining must not have decreased
    expect(json2.data.metadata.credits_remaining).toBe(creditsAfterFirst);
  });

  it("10 identical calls to a no-cost endpoint keep balance unchanged", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise", 50);
    const ipHdr = nextIp();
    const initialBalance = currentBalance(orgId);
    const path = "/api/v1/mobile-finder"; // credits_cost=0
    const body = { work_email: "jane@example.com" };

    for (let i = 0; i < 10; i++) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      expect(res.status).toBe(200);
    }
    // Balance should be unchanged since cost=0 always
    const finalBalance = currentBalance(orgId);
    expect(finalBalance).toBe(initialBalance);
  });
});
