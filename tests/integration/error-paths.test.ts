// Integration tests: error response shapes across /api/v1 endpoints.
//
// Covers:
//   401 — no Authorization header, malformed / garbage token
//   402 — org seeded with insufficient credits → INSUFFICIENT_CREDITS
//   429 — keyRateLimit (1000 req/60s per key) exceeded
//   400 — malformed JSON body, missing required field (MISSING_FIELD),
//          wrong field type (INVALID_INPUT)
//
// Each describe block gets its own unique X-Forwarded-For IP (via ipHeader())
// so the shared ipRateLimit(100/60s per IP) bucket doesn't exhaust across
// describe blocks.  Within a describe block we keep the per-block call count
// well under 100.

import { describe, it, expect } from "bun:test";
import { seedKeyAndOrg, callApi, app } from "../helpers/app";

// ---- IP isolation helpers --------------------------------------------------

let ipCounter = 10;
/** Return an X-Forwarded-For header object with a unique RFC5737 documentation IP. */
function ipHeader(): Record<string, string> {
  const ip = `203.0.113.${ipCounter++}`;
  return { "X-Forwarded-For": ip };
}

// ---- error body type -------------------------------------------------------

interface ErrorBody {
  success: boolean;
  error: { message: string; code: string; type: string };
}

async function expectError(
  path: string,
  body: unknown,
  token: string | undefined,
  expectedStatus: number,
  expectedCode: string,
  headers?: Record<string, string>,
): Promise<void> {
  const res = await callApi(path, body, token, "POST", headers);
  expect(res.status).toBe(expectedStatus);
  const json = (await res.json()) as ErrorBody;
  expect(json.success).toBe(false);
  expect(json.error.code).toBe(expectedCode);
}

// Representative endpoints used across error-path tests.
const PHONE_EP = "/api/v1/phone";
const EMAIL_EP = "/api/v1/email";
const IP_EP    = "/api/v1/ip";

// ============================================================================
// 401 — authentication errors
// Each 401 case fires ≤ 7 requests into the same IP bucket (well under 100).
// ============================================================================

describe("401 Unauthorized", () => {
  // All 401 cases share a single IP to avoid burning too many buckets, but
  // 7 calls << 100 limit so we're safe.
  const h = ipHeader();

  it("phone: no Authorization header → UNAUTHORIZED", async () => {
    await expectError(PHONE_EP, { phone_number: "+14155552671" }, undefined, 401, "UNAUTHORIZED", h);
  });

  it("email: no Authorization header → UNAUTHORIZED", async () => {
    await expectError(EMAIL_EP, { email: "test@example.com" }, undefined, 401, "UNAUTHORIZED", h);
  });

  it("ip: no Authorization header → UNAUTHORIZED", async () => {
    await expectError(IP_EP, { ip: "8.8.8.8" }, undefined, 401, "UNAUTHORIZED", h);
  });

  it("phone: malformed token (wrong format) → UNAUTHORIZED", async () => {
    await expectError(PHONE_EP, { phone_number: "+14155552671" }, "garbage_token", 401, "UNAUTHORIZED", h);
  });

  it("email: fake lk_ prefix but wrong length → UNAUTHORIZED", async () => {
    await expectError(EMAIL_EP, { email: "test@example.com" }, "lk_notlongenough", 401, "UNAUTHORIZED", h);
  });

  it("ip: well-formatted key that was never inserted in DB → UNAUTHORIZED", async () => {
    const fakeKey = `lk_${"b".repeat(48)}`; // valid format, not in DB
    await expectError(IP_EP, { ip: "1.2.3.4" }, fakeKey, 401, "UNAUTHORIZED", h);
  });

  it("phone: empty string bearer → UNAUTHORIZED", async () => {
    const allHeaders = { ...h, "Content-Type": "application/json" };
    // callApi omits Authorization when token is ""; pass empty-string header manually
    const res = await app.request(PHONE_EP, {
      method: "POST",
      headers: allHeaders,
      body: JSON.stringify({ phone_number: "+14155552671" }),
    });
    expect(res.status).toBe(401);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("UNAUTHORIZED");
  });
});

// ============================================================================
// 402 — insufficient credits
// Each test seeds its own org with 0 or limited credits.
// ============================================================================

describe("402 Insufficient Credits", () => {
  const h = ipHeader();

  it("phone: org with 0 credits → INSUFFICIENT_CREDITS", async () => {
    const { token } = seedKeyAndOrg("trial", 0);
    await expectError(PHONE_EP, { phone_number: "+14155552671" }, token, 402, "INSUFFICIENT_CREDITS", h);
  });

  it("email: org with 0 credits → INSUFFICIENT_CREDITS", async () => {
    const { token } = seedKeyAndOrg("trial", 0);
    await expectError(EMAIL_EP, { email: "test@example.com" }, token, 402, "INSUFFICIENT_CREDITS", h);
  });

  it("ip: org with 0 credits → INSUFFICIENT_CREDITS", async () => {
    const { token } = seedKeyAndOrg("trial", 0);
    await expectError(IP_EP, { ip: "8.8.8.8" }, token, 402, "INSUFFICIENT_CREDITS", h);
  });

  it("phone: exactly 0 credits (plan=enterprise, override=0) → INSUFFICIENT_CREDITS", async () => {
    const { token } = seedKeyAndOrg("enterprise", 0);
    await expectError(PHONE_EP, { phone_number: "+12025551234" }, token, 402, "INSUFFICIENT_CREDITS", h);
  });

  it("email: exactly 1 credit — first call succeeds, second call fails", async () => {
    const { token } = seedKeyAndOrg("starter", 1);
    const res1 = await callApi(EMAIL_EP, { email: "cost-test@example.com" }, token, "POST", h);
    expect(res1.status).toBe(200);
    const res2 = await callApi(EMAIL_EP, { email: "cost-test-2@example.com" }, token, "POST", h);
    expect(res2.status).toBe(402);
    const json = (await res2.json()) as ErrorBody;
    expect(json.error.code).toBe("INSUFFICIENT_CREDITS");
  });
});

// ============================================================================
// 429 — rate limit (keyRateLimit: 1000 req/60s per API key)
//
// We dedicate an entire unique IP block to this test (1001 requests from one
// unique IP) so the IP bucket is fully consumed here and nowhere else.
// ============================================================================

describe("429 Rate Limited", () => {
  it("phone: exceed keyRateLimit (1000/60s per key) → RATE_LIMITED with correct shape", async () => {
    // keyRateLimit fires at 1000 req/60s per API key.
    // ipRateLimit fires at 100 req/60s per IP — it runs FIRST in the middleware
    // chain. To hit keyRateLimit we must avoid exhausting any single IP bucket.
    // Strategy: rotate the X-Forwarded-For header every 90 requests so every
    // IP bucket stays under 100, while the key accumulates 1001 total requests.
    const IP_BATCH = 90; // keep each IP well under the 100/60s IP limit
    let ipBatch = 0;
    const makeHeaders = (i: number): Record<string, string> => ({
      "X-Forwarded-For": `192.0.2.${Math.floor(i / IP_BATCH) + 1}`,
    });

    const { token } = seedKeyAndOrg("enterprise", 2000);

    // Same phone every time so subsequent calls are cache hits → credits don't exhaust.
    const PHONE = "+14155559001";
    let hitLimit = false;
    for (let i = 0; i < 1001 && !hitLimit; i++) {
      const res = await callApi(PHONE_EP, { phone_number: PHONE }, token, "POST", makeHeaders(i));
      if (res.status === 429) {
        const json = (await res.json()) as ErrorBody;
        expect(json.success).toBe(false);
        expect(json.error.code).toBe("RATE_LIMITED");
        expect(json.error.type).toBe("rate_limit_error");
        // The triggering limiter is keyRateLimit (limit=1000).
        expect(res.headers.get("x-ratelimit-limit")).toBe("1000");
        expect(res.headers.get("x-ratelimit-remaining")).toBe("0");
        // Retry-After is a positive integer second count (the window has not
        // yet rolled over, so at least 1s of wait remains).
        const retryAfter = Number(res.headers.get("retry-after"));
        expect(Number.isInteger(retryAfter)).toBe(true);
        expect(retryAfter).toBeGreaterThanOrEqual(1);
        expect(retryAfter).toBeLessThanOrEqual(60);
        // X-RateLimit-Reset is a valid ISO timestamp in the future.
        const resetHeader = res.headers.get("x-ratelimit-reset");
        expect(resetHeader).not.toBeNull();
        const resetMs = Date.parse(resetHeader!);
        expect(Number.isNaN(resetMs)).toBe(false);
        expect(resetMs).toBeGreaterThan(Date.now());
        hitLimit = true;
      }
    }
    expect(hitLimit).toBe(true);
  }, 60_000);
});

// ============================================================================
// 400 — validation errors
// Each describe block gets a dedicated IP so it doesn't share any exhausted
// bucket from the 429 test above.
// ============================================================================

describe("400 Bad Request — malformed body", () => {
  const h = ipHeader();
  const { token: tok } = seedKeyAndOrg();

  it("phone: body is a valid-JSON string value (not an object) → INVALID_INPUT", async () => {
    // callApi JSON.stringify's the second arg, so the wire body is the valid
    // JSON document `"this is not json"` — a JSON *string*, which parses fine.
    // The schema then rejects it: a string is not the expected object.
    const { token } = seedKeyAndOrg();
    const res = await callApi(PHONE_EP, "this is not json", token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("email: body is a valid-JSON string value (not an object) → INVALID_INPUT", async () => {
    const res = await callApi(EMAIL_EP, "raw string", tok, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("phone: genuinely unparseable body → 400 INVALID_INPUT (handler's json().catch path)", async () => {
    // Send a raw, non-JSON byte sequence directly — bypassing callApi's
    // JSON.stringify — so c.req.json() in runHandler actually throws. The
    // handler's `.catch(() => null)` then yields json=null, safeParse(null)
    // fails with "expected object, received null" → INVALID_INPUT (not
    // MISSING_FIELD, which is reserved for "received undefined").
    const { token } = seedKeyAndOrg();
    const res = await app.request(PHONE_EP, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...h,
      },
      body: "{not json",
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("email: empty request body → 400 INVALID_INPUT (handler's json().catch path)", async () => {
    // An empty body also makes c.req.json() throw → same null-parse path.
    const { token } = seedKeyAndOrg();
    const res = await app.request(EMAIL_EP, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...h,
      },
      body: "",
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });
});

describe("400 Bad Request — missing required fields", () => {
  const h = ipHeader();
  const { token } = seedKeyAndOrg();

  it("phone: missing phone_number field → MISSING_FIELD mentioning 'phone_number'", async () => {
    const res = await callApi(PHONE_EP, {}, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("MISSING_FIELD");
    expect(json.error.message).toContain("phone_number");
  });

  it("email: missing email field → MISSING_FIELD mentioning 'email'", async () => {
    const res = await callApi(EMAIL_EP, {}, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("MISSING_FIELD");
    expect(json.error.message).toContain("email");
  });

  it("ip: missing ip field → MISSING_FIELD mentioning 'ip'", async () => {
    const res = await callApi(IP_EP, {}, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("MISSING_FIELD");
    expect(json.error.message).toContain("ip");
  });

  it("website-contacts-scraper: missing domain → MISSING_FIELD", async () => {
    const res = await callApi("/api/v1/website-contacts-scraper", {}, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("MISSING_FIELD");
  });
});

describe("400 Bad Request — wrong field type (INVALID_INPUT)", () => {
  const h = ipHeader();
  const { token } = seedKeyAndOrg();

  it("phone: phone_number as number (not string) → INVALID_INPUT", async () => {
    const res = await callApi(PHONE_EP, { phone_number: 14155552671 }, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("email: email as number → INVALID_INPUT", async () => {
    const res = await callApi(EMAIL_EP, { email: 12345 }, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("ip: ip as boolean → INVALID_INPUT", async () => {
    const res = await callApi(IP_EP, { ip: true }, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("phone: unknown extra field (strict schema) → INVALID_INPUT", async () => {
    const res = await callApi(
      PHONE_EP,
      { phone_number: "+14155552671", extra_field: "bad" },
      token,
      "POST",
      h,
    );
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("email: empty string for email field → INVALID_INPUT (min(1) violated)", async () => {
    const res = await callApi(EMAIL_EP, { email: "" }, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });

  it("website-scraper: url is not a valid URL → INVALID_INPUT", async () => {
    const res = await callApi("/api/v1/website-scraper", { url: "not-a-url" }, token, "POST", h);
    expect(res.status).toBe(400);
    const json = (await res.json()) as ErrorBody;
    expect(json.success).toBe(false);
    expect(json.error.code).toBe("INVALID_INPUT");
  });
});
