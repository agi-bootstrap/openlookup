/**
 * Unit tests for src/lib/handler.ts — runHandler().
 *
 * Strategy: build a tiny throwaway Hono app per test (or per describe group)
 * that mounts a single POST route which calls runHandler() with a controllable
 * fake HandlerSpec. No real endpoint code is exercised; only the pipeline logic
 * inside runHandler() is tested.
 */

// Must set DB_PATH before any module that touches the DB is imported.
process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeEach, beforeAll } from "bun:test";
import { Hono } from "hono";
import { z } from "zod";
import { runHandler, type HandlerSpec, type ValidatorOutput } from "../../src/lib/handler";
import { clearResultCache } from "../../src/lib/result-cache";
import { seedKeyAndOrg } from "../helpers/app";
import { getDb } from "../../src/lib/db";
import { currentBalance } from "../../src/lib/credits";
import type { Recommendations, RiskAssessment } from "../../src/lib/envelope";

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const GOOD_RECS: Recommendations = {
  primary_action: "APPROVE",
  secondary_actions: [],
  user_message: "ok",
  business_rules: {},
};

const GOOD_RISK: RiskAssessment = {
  risk_level: "LOW",
  risk_factors: [],
  confidence_level: 0.9,
};

/** A well-formed ValidatorOutput that costs 1 credit by default. */
function goodOutput(overrides: Partial<ValidatorOutput> = {}): ValidatorOutput {
  return {
    insights: { test: true },
    classification: { class: "ok" },
    recommendations: GOOD_RECS,
    risk_assessment: GOOD_RISK,
    data_sources: ["unit-test"],
    ...overrides,
  };
}

/** Minimal Zod schema for one string field `value`. */
const simpleSchema = z.object({ value: z.string() });

/**
 * Build a fresh Hono app with one POST /<routeName> route that calls
 * runHandler with the given spec. No auth middleware — we send the
 * Authorization header manually and let handler's own `getOrgForKey` resolve it.
 */
function buildApp<I, NormI extends string>(
  routeName: string,
  spec: HandlerSpec<I, NormI>,
): Hono {
  const a = new Hono();
  a.post(`/${routeName}`, (c) => runHandler(c, spec));
  return a;
}

/**
 * POST to <app>/<routeName> with JSON body and optional bearer token.
 */
function post(
  app: Hono,
  routeName: string,
  body: unknown,
  token?: string,
): Promise<Response> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return app.request(`/${routeName}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// DB bootstrap — api_keys table must exist for seedKeyAndOrg
// ---------------------------------------------------------------------------

beforeAll(() => {
  const db = getDb();
  db.run(`
    CREATE TABLE IF NOT EXISTS api_keys (
      key TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      request_count INTEGER NOT NULL DEFAULT 0,
      last_used_at INTEGER
    )
  `);
});

beforeEach(() => {
  clearResultCache();
});

// ---------------------------------------------------------------------------
// 1. Schema rejection
// ---------------------------------------------------------------------------

describe("runHandler — schema rejection", () => {
  const spec: HandlerSpec<{ value: string }, string> = {
    endpoint: "phone",
    requestSchema: simpleSchema,
    cacheKey: (p) => p.value.toLowerCase(),
    validate: async () => goodOutput(),
  };
  const app = buildApp("schema-reject", spec);

  it("returns 400 INVALID_INPUT when body is not an object (string body)", async () => {
    const res = await app.request("/schema-reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify("just a string"),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: false; error: { code: string; type: string; message: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_INPUT");
    expect(body.error.type).toBe("api_error");
    expect(body.error.message).not.toBe(""); // must have a non-empty message
  });

  it("returns 400 INVALID_INPUT for malformed JSON that fails parsing", async () => {
    // c.req.json() will throw (no valid JSON) → handler maps it to null → safeParse(null) fails
    const res = await app.request("/schema-reject", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{{not json}}",
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: false; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_INPUT");
  });

  it("returns 400 MISSING_FIELD when a required field is absent", async () => {
    // {}, no `value` field
    const res = await post(app, "schema-reject", {});
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: false; error: { code: string; message: string; type: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("MISSING_FIELD");
    expect(body.error.message).toMatch(/^Missing required field: value/);
    expect(body.error.type).toBe("api_error");
    // "body" fallback is only used when path is empty — for a named field,
    // the path should contain the field name:
    expect(body.error.message).not.toContain("Missing required field: body");
  });

  it("MISSING_FIELD message names the missing path correctly", async () => {
    // Use a nested schema to confirm path reporting
    const nestedSpec: HandlerSpec<{ inner: { deep: string } }, string> = {
      endpoint: "email",
      requestSchema: z.object({ inner: z.object({ deep: z.string() }) }),
      cacheKey: (p) => p.inner.deep,
      validate: async () => goodOutput(),
    };
    const nestedApp = buildApp("nested-missing", nestedSpec);
    const res = await post(nestedApp, "nested-missing", { inner: {} });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("MISSING_FIELD");
    expect(body.error.message).toMatch(/inner\.deep/);
  });
});

// ---------------------------------------------------------------------------
// 2. Cache miss — credits deducted, cache populated, metadata correct
// ---------------------------------------------------------------------------

describe("runHandler — cache miss", () => {
  it("runs validator, deducts 1 credit, cache_hit=false, credits_used=1, caches result", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);

    let validateCalled = 0;
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => {
        validateCalled++;
        return goodOutput({ insights: { result: "fresh" } });
      },
    };
    const app = buildApp("cache-miss-test", spec);

    const res = await post(app, "cache-miss-test", { value: "test-phone" }, token);
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      success: boolean;
      data: {
        metadata: {
          cache_hit: boolean;
          credits_used: number;
          credits_remaining: number;
        };
        insights: Record<string, unknown>;
      };
    };

    expect(body.success).toBe(true);
    expect(body.data.metadata.cache_hit).toBe(false);
    expect(body.data.metadata.credits_used).toBe(1);
    expect(body.data.metadata.credits_remaining).toBe(balanceBefore - 1);
    expect(body.data.insights).toEqual({ result: "fresh" });
    expect(validateCalled).toBe(1);

    // Credit ledger was actually decremented
    expect(currentBalance(orgId)).toBe(balanceBefore - 1);
  });
});

// ---------------------------------------------------------------------------
// 3. Cache hit — no credit deduction, cache_hit=true, cached_at present
// ---------------------------------------------------------------------------

describe("runHandler — cache hit", () => {
  it("second identical call returns cache_hit=true, credits_used=0, cached_at present", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);

    let validateCalled = 0;
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => {
        validateCalled++;
        return goodOutput({ insights: { call: validateCalled } });
      },
    };
    const app = buildApp("cache-hit-test", spec);

    // First call — cache miss
    const res1 = await post(app, "cache-hit-test", { value: "cached-phone" }, token);
    expect(res1.status).toBe(200);
    expect(validateCalled).toBe(1);

    const balanceAfterFirst = currentBalance(orgId);
    expect(balanceAfterFirst).toBe(balanceBefore - 1);

    // Second call — cache hit
    const res2 = await post(app, "cache-hit-test", { value: "cached-phone" }, token);
    expect(res2.status).toBe(200);
    const body2 = (await res2.json()) as {
      data: {
        metadata: {
          cache_hit: boolean;
          credits_used: number;
          credits_remaining: number;
          cached_at?: string;
        };
      };
    };

    expect(body2.data.metadata.cache_hit).toBe(true);
    expect(body2.data.metadata.credits_used).toBe(0);
    expect(typeof body2.data.metadata.cached_at).toBe("string");
    expect(body2.data.metadata.cached_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // Validator was NOT called again
    expect(validateCalled).toBe(1);
    // Balance unchanged after cache hit
    expect(currentBalance(orgId)).toBe(balanceAfterFirst);
    // credits_remaining on cache hit reflects the actual org balance
    expect(body2.data.metadata.credits_remaining).toBe(balanceAfterFirst);
  });
});

// ---------------------------------------------------------------------------
// 4. bypass_cache — skips cache even when hit exists; field stripped before validation
// ---------------------------------------------------------------------------

describe("runHandler — bypass_cache", () => {
  it("bypass_cache=true forces a fresh validator call even when cache is warm", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    let validateCalled = 0;
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => {
        validateCalled++;
        return goodOutput({ insights: { call: validateCalled } });
      },
    };
    const app = buildApp("bypass-test", spec);

    // Warm the cache
    await post(app, "bypass-test", { value: "bypass-phone" }, token);
    expect(validateCalled).toBe(1);

    // Bypass hit
    const res = await post(app, "bypass-test", { value: "bypass-phone", bypass_cache: true }, token);
    expect(res.status).toBe(200);
    expect(validateCalled).toBe(2);

    const body = (await res.json()) as { data: { metadata: { cache_hit: boolean } } };
    expect(body.data.metadata.cache_hit).toBe(false);
  });

  it("bypass_cache field is stripped before schema validation (strict schema must not reject it)", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    // Use a strict/passthrough schema that would reject extra keys if not stripped
    const strictSpec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema.strict(), // z.object().strict() rejects unknown keys
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput(),
    };
    const app = buildApp("bypass-strict", strictSpec);

    const res = await post(app, "bypass-strict", { value: "strict-phone", bypass_cache: true }, token);
    expect(res.status).toBe(200); // must not 400
  });
});

// ---------------------------------------------------------------------------
// 5. Insufficient credits → 402 INSUFFICIENT_CREDITS
// ---------------------------------------------------------------------------

describe("runHandler — insufficient credits", () => {
  it("returns 402 INSUFFICIENT_CREDITS when org has 0 credits", async () => {
    // Seed with trial plan, 0 included credits
    const { token } = seedKeyAndOrg("trial", 0);
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput(),
    };
    const app = buildApp("insufficient-test", spec);

    const res = await post(app, "insufficient-test", { value: "broke-phone" }, token);
    expect(res.status).toBe(402);
    const body = (await res.json()) as { success: false; error: { code: string; type: string; message: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSUFFICIENT_CREDITS");
    expect(body.error.type).toBe("billing_error");
    expect(body.error.message).toBe("Insufficient credits");
  });

  it("charges credits when cost > 0 but NOT when cost == 0 (boundary)", async () => {
    // A validator returning credits_cost=1 on a 1-credit org: should succeed
    const { token: token1, orgId: orgId1 } = seedKeyAndOrg("trial", 1);
    const spec1: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput({ credits_cost: 1 }),
    };
    const app1 = buildApp("cost-boundary-1", spec1);
    const res1 = await post(app1, "cost-boundary-1", { value: "cost-1" }, token1);
    expect(res1.status).toBe(200);
    expect(currentBalance(orgId1)).toBe(0);

    // A validator returning credits_cost=0 on a 0-credit org: should also succeed
    const { token: token0, orgId: orgId0 } = seedKeyAndOrg("trial", 0);
    const spec0: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput({ credits_cost: 0 }),
    };
    const app0 = buildApp("cost-boundary-0", spec0);
    const res0 = await post(app0, "cost-boundary-0", { value: "cost-0" }, token0);
    expect(res0.status).toBe(200); // cost=0, no deduction → OK even at 0 balance
    expect(currentBalance(orgId0)).toBe(0); // still 0, nothing deducted
  });
});

// ---------------------------------------------------------------------------
// 6. credits_cost: 0 — charges nothing, balance unchanged
// ---------------------------------------------------------------------------

describe("runHandler — credits_cost: 0 override", () => {
  it("validator returning credits_cost=0 does not deduct any credits", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);

    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput({ credits_cost: 0, insights: { free: true } }),
    };
    const app = buildApp("zero-cost-test", spec);

    const res = await post(app, "zero-cost-test", { value: "free-phone" }, token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { metadata: { credits_used: number; credits_remaining: number } } };
    expect(body.data.metadata.credits_used).toBe(0);
    expect(body.data.metadata.credits_remaining).toBe(balanceBefore);
    expect(currentBalance(orgId)).toBe(balanceBefore);
  });
});

// ---------------------------------------------------------------------------
// 7. invalid result → 400 VALIDATION_FAILED, no credit charge, no cache write
// ---------------------------------------------------------------------------

describe("runHandler — invalid validator result", () => {
  it("returns 400 VALIDATION_FAILED with the invalid_reason, no credit deducted, no cache write", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);
    let validateCalled = 0;

    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => {
        validateCalled++;
        return {
          ...goodOutput(),
          invalid: true,
          invalid_reason: "Phone number is not a real number",
        };
      },
    };
    const app = buildApp("invalid-result-test", spec);

    const res = await post(app, "invalid-result-test", { value: "garbage-phone" }, token);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: false; error: { code: string; message: string; type: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(body.error.message).toBe("Phone number is not a real number");
    expect(body.error.type).toBe("api_error");

    // No credit deducted
    expect(currentBalance(orgId)).toBe(balanceBefore);

    // No cache write: a second call must also run the validator
    await post(app, "invalid-result-test", { value: "garbage-phone" }, token);
    expect(validateCalled).toBe(2);
  });

  it("uses the default invalid_reason message when invalid_reason is absent", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "email",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => ({ ...goodOutput(), invalid: true }), // no invalid_reason
    };
    const app = buildApp("invalid-no-reason", spec);

    const res = await post(app, "invalid-no-reason", { value: "bad" }, token);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string; message: string } };
    expect(body.error.code).toBe("VALIDATION_FAILED");
    // Fallback message references the endpoint name
    expect(body.error.message).toMatch(/email/i);
  });
});

// ---------------------------------------------------------------------------
// 8. validator throws → 500 INTERNAL_ERROR
// ---------------------------------------------------------------------------

describe("runHandler — validator throws", () => {
  it("returns 500 INTERNAL_ERROR when the validator throws", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => {
        throw new Error("unexpected boom");
      },
    };
    const app = buildApp("throws-test", spec);

    const res = await post(app, "throws-test", { value: "boom-phone" }, token);
    expect(res.status).toBe(500);
    const body = (await res.json()) as { success: false; error: { code: string; type: string; message: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.type).toBe("server_error");
    // message must be a non-empty string (kills the "" mutation)
    expect(body.error.message).not.toBe("");
    expect(typeof body.error.message).toBe("string");
  });
});

// ---------------------------------------------------------------------------
// 8b. Authorization header parsing — Bearer prefix required
// ---------------------------------------------------------------------------

describe("runHandler — Authorization header parsing", () => {
  it("correctly extracts the key from Bearer token header (exact prefix match required)", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);

    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput({ insights: { authed: true } }),
    };
    const app = buildApp("bearer-prefix-test", spec);

    // Valid "Bearer <token>" → org resolved → credits deducted
    const res = await post(app, "bearer-prefix-test", { value: "test-bearer" }, token);
    expect(res.status).toBe(200);
    // Credits were deducted → org was resolved correctly from the correct Bearer slice
    expect(currentBalance(orgId)).toBe(balanceBefore - 1);
  });

  it("treats missing Authorization as no-org key (credits_remaining=0, no deduction)", async () => {
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput(),
    };
    const app = buildApp("no-auth-test", spec);

    // No Authorization header → getOrgForKey("") returns null → no deduction
    const res = await app.request("/no-auth-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: "unauthed-test" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { metadata: { credits_remaining: number; credits_used: number } } };
    expect(body.data.metadata.credits_remaining).toBe(0);
    expect(body.data.metadata.credits_used).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 9. No org (key not linked to any org) — succeeds, credits_remaining=0, no deduction
// ---------------------------------------------------------------------------

describe("runHandler — no org for key", () => {
  it("succeeds even without an org: credits_remaining=0, no deduction attempted", async () => {
    // Insert a bare api_key row with NO org linkage
    const db = getDb();
    const { hashApiKey } = await import("../../src/middleware/apiKey");
    const bareKey = `lk_${"d".repeat(48)}`;
    const bareHash = hashApiKey(bareKey);
    db.run(
      "INSERT OR REPLACE INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)",
      [bareHash, "bare-key-test", Date.now()],
    );
    // No row in keys_orgs → getOrgForKey returns null

    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput({ insights: { no_org: true } }),
    };
    const app = buildApp("no-org-test", spec);

    const res = await post(app, "no-org-test", { value: "no-org-phone" }, bareKey);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { metadata: { credits_remaining: number; credits_used: number; cache_hit: boolean } };
    };
    expect(body.data.metadata.credits_remaining).toBe(0);
    // credits_used is past-tense: it must reflect what was ACTUALLY deducted.
    // A no-org key has no ledger and no deduction occurs, so the only correct
    // value is 0 — reporting the nominal cost (1) would make a billing
    // reconciliation consumer overcount.
    expect(body.data.metadata.credits_used).toBe(0);
    expect(body.data.metadata.cache_hit).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 10. Cache-Control header
// ---------------------------------------------------------------------------

describe("runHandler — Cache-Control header", () => {
  it("success responses (cache miss) set Cache-Control: no-store", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput(),
    };
    const app = buildApp("cache-control-miss", spec);

    const res = await post(app, "cache-control-miss", { value: "cc-phone" }, token);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("success responses (cache hit) set Cache-Control: no-store", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput(),
    };
    const app = buildApp("cache-control-hit", spec);

    // Warm cache
    await post(app, "cache-control-hit", { value: "cc-hit-phone" }, token);
    // Cache hit
    const res = await post(app, "cache-control-hit", { value: "cc-hit-phone" }, token);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

// ---------------------------------------------------------------------------
// 11. defaultCost respected when validator does not override credits_cost
// ---------------------------------------------------------------------------

describe("runHandler — defaultCost spec field", () => {
  it("charges defaultCost credits when validator does not set credits_cost", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);

    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput(), // no credits_cost
      defaultCost: 3,
    };
    const app = buildApp("default-cost-test", spec);

    const res = await post(app, "default-cost-test", { value: "cost3-phone" }, token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { metadata: { credits_used: number } } };
    expect(body.data.metadata.credits_used).toBe(3);
    expect(currentBalance(orgId)).toBe(balanceBefore - 3);
  });

  it("validator credits_cost overrides defaultCost", async () => {
    const { token, orgId } = seedKeyAndOrg("enterprise");
    const balanceBefore = currentBalance(orgId);

    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "phone",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () => goodOutput({ credits_cost: 2 }),
      defaultCost: 5,
    };
    const app = buildApp("override-cost-test", spec);

    const res = await post(app, "override-cost-test", { value: "override-phone" }, token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { metadata: { credits_used: number } } };
    expect(body.data.metadata.credits_used).toBe(2);
    expect(currentBalance(orgId)).toBe(balanceBefore - 2);
  });
});

// ---------------------------------------------------------------------------
// 12. Envelope shape
// ---------------------------------------------------------------------------

describe("runHandler — envelope shape", () => {
  it("success response has the canonical envelope structure", async () => {
    const { token } = seedKeyAndOrg("enterprise");
    const spec: HandlerSpec<{ value: string }, string> = {
      endpoint: "email",
      requestSchema: simpleSchema,
      cacheKey: (p) => p.value.toLowerCase(),
      validate: async () =>
        goodOutput({
          insights: { key: "val" },
          classification: { cls: "test" },
        }),
    };
    const app = buildApp("envelope-shape-test", spec);

    const res = await post(app, "envelope-shape-test", { value: "shape-test" }, token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        request: { id: string; type: string; input: unknown; timestamp: string; processing_time_ms: number };
        insights: Record<string, unknown>;
        classification: Record<string, unknown>;
        metadata: {
          cache_hit: boolean;
          api_version: string;
          credits_used: number;
          credits_remaining: number;
          data_sources: string[];
          schema_version: string;
        };
        recommendations: { primary_action: string };
        risk_assessment: { risk_level: string };
      };
    };

    expect(body.success).toBe(true);
    expect(body.data.request.type).toBe("email");
    expect(body.data.request.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(typeof body.data.request.processing_time_ms).toBe("number");
    expect(body.data.metadata.api_version).toBe("1.0");
    expect(body.data.metadata.schema_version).toBe("1.0");
    expect(body.data.insights).toEqual({ key: "val" });
    expect(body.data.classification).toEqual({ cls: "test" });
    expect(body.data.recommendations.primary_action).toBe("APPROVE");
    expect(body.data.risk_assessment.risk_level).toBe("LOW");
  });
});
