process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey, currentBalance } from "../../src/lib/credits";
import { clearResultCache } from "../../src/lib/result-cache";
import { app } from "../../src/server";

const LABEL_PREFIX = "routetest-apiv1";
const TEST_KEY = `lk_${"7".repeat(48)}`;
let orgId: string;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label LIKE ?", [`${LABEL_PREFIX}-%`]);
  const keyHash = hashApiKey(TEST_KEY);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    keyHash,
    `${LABEL_PREFIX}-active`,
    Date.now(),
  ]);
  orgId = createOrg("growth");
  linkKey(keyHash, orgId);
});

async function call(path: string, body: unknown, method: "POST" | "GET" = "POST") {
  return app.request(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${TEST_KEY}`,
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
}

describe("POST /api/v1/phone", () => {
  it("requires auth", async () => {
    const res = await app.request("/api/v1/phone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone_number: "+14155552671" }),
    });
    expect(res.status).toBe(401);
  });

  it("returns the canonical envelope on a valid US number", async () => {
    clearResultCache();
    const res = await call("/api/v1/phone", { phone_number: "+14155552671" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        request: { type: string; processing_time_ms: number };
        insights: Record<string, unknown>;
        classification: { line_type: string };
        metadata: { api_version: string; cache_hit: boolean; credits_used: number };
        risk_assessment: { risk_level: string };
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.request.type).toBe("phone");
    expect(typeof body.data.request.processing_time_ms).toBe("number");
    expect(body.data.metadata.api_version).toBe("1.0");
    expect(body.data.metadata.cache_hit).toBe(false);
    expect(body.data.metadata.credits_used).toBe(1);
    expect(body.data.classification.line_type).toBeDefined();
  });

  it("returns cache_hit=true on second identical call", async () => {
    const res = await call("/api/v1/phone", { phone_number: "+14155552671" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { metadata: { cache_hit: boolean; credits_used: number } };
    };
    expect(body.data.metadata.cache_hit).toBe(true);
    expect(body.data.metadata.credits_used).toBe(0);
  });

  it("bypass_cache forces a fresh lookup", async () => {
    const res = await call("/api/v1/phone", { phone_number: "+14155552671", bypass_cache: true });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { metadata: { cache_hit: boolean; credits_used: number } };
    };
    expect(body.data.metadata.cache_hit).toBe(false);
    expect(body.data.metadata.credits_used).toBe(1);
  });

  it("returns 400 with structured error on missing field", async () => {
    const res = await call("/api/v1/phone", {});
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: { code: string; type: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("MISSING_FIELD");
    expect(body.error.type).toBe("api_error");
  });
});

describe("POST /api/v1/email", () => {
  it("returns envelope with deliverability signals", async () => {
    clearResultCache();
    const res = await call("/api/v1/email", { email: "test@gmail.com" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: {
        insights: { deliverability: { factors: { mx_records: boolean } }; quality: { syntax_valid: boolean } };
        classification: { provider_type: string };
      };
    };
    expect(body.data.insights.quality.syntax_valid).toBe(true);
    expect(body.data.insights.deliverability.factors.mx_records).toBe(true);
    expect(body.data.classification.provider_type).toBe("FREE");
  });

  // The envelope returns metadata.fallback_used on email responses. The handler
  // must thread the validator's metadata_extra into the envelope — on a fresh
  // call AND on a cache hit (metadata_extra must survive the result cache).
  it("surfaces metadata.fallback_used on email responses (fresh and cached)", async () => {
    clearResultCache();
    const fresh = await call("/api/v1/email", { email: "fallback-probe@gmail.com" });
    expect(fresh.status).toBe(200);
    const freshBody = (await fresh.json()) as {
      data: { metadata: { cache_hit: boolean; fallback_used: boolean } };
    };
    expect(freshBody.data.metadata.cache_hit).toBe(false);
    expect(freshBody.data.metadata.fallback_used).toBe(false);

    const cached = await call("/api/v1/email", { email: "fallback-probe@gmail.com" });
    const cachedBody = (await cached.json()) as {
      data: { metadata: { cache_hit: boolean; fallback_used: boolean } };
    };
    expect(cachedBody.data.metadata.cache_hit).toBe(true);
    expect(cachedBody.data.metadata.fallback_used).toBe(false);
  });
});

describe("POST /api/v1/ip", () => {
  it("flags private IPs", async () => {
    clearResultCache();
    const res = await call("/api/v1/ip", { ip: "192.168.1.1" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { classification: { service_type: string }; insights: { location: { country_code: string } } };
    };
    expect(body.data.classification.service_type).toBe("PRIVATE_NETWORK");
    expect(body.data.insights.location.country_code).toBe("XX");
  });

  it("returns HTTP 400 + VALIDATION_FAILED on garbage input (matches OpenLookup)", async () => {
    const res = await call("/api/v1/ip", { ip: "not-an-ip" });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_FAILED");
  });
});

describe("POST /api/v1/phone-spam", () => {
  it("scores low-entropy numbers as suspicious", async () => {
    clearResultCache();
    const res = await call("/api/v1/phone-spam", { phone_number: "+11111111111" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { insights: { spam_intelligence: { indicators: string[] } }; risk_assessment: { fraud_score: number } };
    };
    expect(body.data.insights.spam_intelligence.indicators.length).toBeGreaterThan(0);
    expect(body.data.risk_assessment.fraud_score).toBeGreaterThanOrEqual(40);
  });
});

describe("POST /api/v1/nt-lookup", () => {
  it("classifies US mobile number", async () => {
    clearResultCache();
    const res = await call("/api/v1/nt-lookup", { phone_number: "+14155552671" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: { classification: { line_type: string } } };
    expect(["MOBILE", "MOBILE_OR_LANDLINE"]).toContain(body.data.classification.line_type);
  });
});

describe("POST /api/v1/hlr-lookup", () => {
  it("returns is_reachable=true for valid mobile + format-only verification", async () => {
    clearResultCache();
    const res = await call("/api/v1/hlr-lookup", { phone_number: "+14155552671" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { insights: { connectivity: { is_reachable: boolean; verification_method: string } } };
    };
    expect(typeof body.data.insights.connectivity.is_reachable).toBe("boolean");
    expect(body.data.insights.connectivity.verification_method).toBe("format-only");
  });
});

describe("POST /api/v1/mobile-finder", () => {
  it("requires at least one identifier", async () => {
    const res = await call("/api/v1/mobile-finder", {});
    expect(res.status).toBe(400);
  });

  it("charges 0 credits on no-match", async () => {
    clearResultCache();
    const before = currentBalance(orgId);
    const res = await call("/api/v1/mobile-finder", { work_email: "ceo@example.com" });
    expect(res.status).toBe(200);
    const after = currentBalance(orgId);
    expect(after).toBe(before);
    const body = (await res.json()) as {
      data: { metadata: { credits_used: number }; insights: { match: { found: boolean } } };
    };
    expect(body.data.metadata.credits_used).toBe(0);
    expect(body.data.insights.match.found).toBe(false);
  });
});

describe("POST /api/v1/email-enrichment", () => {
  it("returns predicted email for known-MX domain", async () => {
    clearResultCache();
    const res = await call("/api/v1/email-enrichment", {
      first_name: "John",
      last_name: "Doe",
      company_domain: "gmail.com",
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { insights: { match: { found: boolean; email: string | null } } };
    };
    expect(body.data.insights.match.found).toBe(true);
    expect(body.data.insights.match.email).toBe("john.doe@gmail.com");
  });
});

describe("POST /api/v1/phone-append (envelope request schema)", () => {
  it("accepts the nested camelCase input body", async () => {
    clearResultCache();
    const res = await call("/api/v1/phone-append", {
      input: { firstName: "Jane", lastName: "Smith", zip: "94102" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { insights: { append_result: { input_data: { first_name: string } } } };
    };
    expect(body.data.insights.append_result.input_data.first_name).toBe("Jane");
  });

  it("rejects a body missing input.firstName", async () => {
    const res = await call("/api/v1/phone-append", { input: { lastName: "Smith" } });
    expect(res.status).toBe(400);
  });
});

describe("POST /api/v1/email-append (envelope request schema)", () => {
  it("accepts the nested camelCase input body", async () => {
    clearResultCache();
    const res = await call("/api/v1/email-append", {
      input: { firstName: "Jane", lastName: "Smith", zip: "94102" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { insights: { append_result: { input_data: { last_name: string } } } };
    };
    expect(body.data.insights.append_result.input_data.last_name).toBe("Smith");
  });
});

describe("POST /api/v1/search-intent-lookup (envelope request schema)", () => {
  it("accepts the `q` field", async () => {
    clearResultCache();
    const res = await call("/api/v1/search-intent-lookup", { q: "best phone validation api" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      data: { classification: { query: string } };
    };
    expect(body.data.classification.query).toBe("best phone validation api");
  });

  it("rejects the legacy `query` field", async () => {
    const res = await call("/api/v1/search-intent-lookup", { query: "x" });
    expect(res.status).toBe(400);
  });
});

describe("GET /api/v1/account", () => {
  it("returns org + credit balance", async () => {
    const res = await call("/api/v1/account", undefined, "GET");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { organization: { plan: string }; subscription: { credits_remaining: number } };
    };
    expect(body.success).toBe(true);
    expect(body.data.organization.plan).toBe("growth");
    expect(body.data.subscription.credits_remaining).toBeGreaterThan(0);
  });
});

describe("/api/v1 emits rate-limit headers", () => {
  it("X-RateLimit-Limit + Remaining present on a normal POST", async () => {
    const res = await call("/api/v1/phone", { phone_number: "+14155552671" });
    expect(res.headers.get("X-RateLimit-Limit")).not.toBeNull();
    expect(res.headers.get("X-RateLimit-Remaining")).not.toBeNull();
    expect(res.headers.get("X-RateLimit-Reset")).not.toBeNull();
  });
});

describe("/api/v1 unknown endpoint", () => {
  it("returns NOT_FOUND envelope", async () => {
    const res = await call("/api/v1/does-not-exist", { foo: "bar" });
    expect(res.status).toBe(404);
    const body = (await res.json()) as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
