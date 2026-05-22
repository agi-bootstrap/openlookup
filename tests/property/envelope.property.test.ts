/**
 * Property-based tests for envelope invariants over the HTTP API.
 *
 * Invariants:
 *   1. Success envelope always satisfies expectEnvelopeShape.
 *   2. request.id is always a unique UUID across N calls.
 *   3. metadata.credits_used is always >= 0.
 *   4. metadata.credits_remaining is always >= 0.
 *
 * We drive these tests through a small representative set of endpoints
 * with valid-looking inputs derived from FIXTURES, so we can make real
 * in-process Hono calls and inspect the envelope structure.
 *
 * Network-dependent endpoints (website-scraper, domain-seo-intelligence,
 * website-contacts-scraper, email-enrichment, reverse-email-append,
 * reverse-ip-append) are excluded from envelope tests since they perform
 * live DNS/HTTP that is non-deterministic and may timeout.
 *
 * RATE-LIMIT STRATEGY: each test group uses its own unique X-Forwarded-For
 * so the per-IP 100 req/60s budget is never exhausted within a single group.
 *
 * Fixed seed 424242 → reruns are identical.
 */
import { describe, it, expect, beforeAll } from "bun:test";
import * as fc from "fast-check";
import { PROP_CONFIG } from "./arbitraries";
import { seedKeyAndOrg, callApi } from "../helpers/app";
import { expectEnvelopeShape } from "../helpers/envelope";

// Offline-safe endpoints: no live DNS/HTTP in the validator logic.
const OFFLINE_ENDPOINTS: Array<{ path: string; body: Record<string, unknown> }> = [
  { path: "/api/v1/phone", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/phone-spam", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/phone-scrub", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/hlr-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/mnp-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/nt-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/reverse-phone-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/phone-append", body: { first_name: "Jane", last_name: "Smith", zip: "94102" } },
  { path: "/api/v1/email-append", body: { first_name: "Jane", last_name: "Smith", zip: "94102" } },
  { path: "/api/v1/mobile-finder", body: { work_email: "jane@example.com" } },
  { path: "/api/v1/search-intent-lookup", body: { query: "best phone validation API" } },
];

let token: string;

// Global IP counter: each describe group uses its own unique bucket
let ipBase = 100;
function nextIp(): Record<string, string> {
  const ip = `198.51.100.${ipBase++}`;
  return { "X-Forwarded-For": ip };
}

beforeAll(() => {
  // Enterprise plan → plentiful credits for all property runs
  const seeded = seedKeyAndOrg("enterprise");
  token = seeded.token;
});

// ---------------------------------------------------------------------------
// 1. Envelope shape invariant
// ---------------------------------------------------------------------------

describe("property: success envelope always has correct shape", () => {
  const ipHdr = nextIp();

  it("holds across all offline-safe endpoints", async () => {
    for (const { path, body } of OFFLINE_ENDPOINTS) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      expect(res.status, `${path} should return 200`).toBe(200);
      const json = await res.json();
      expectEnvelopeShape(json);
    }
  });

  it("request.type matches the endpoint", async () => {
    // Map path suffix to expected type string
    const suffixToType: Record<string, string> = {
      phone: "phone",
      "phone-spam": "phone-spam",
      "phone-scrub": "phone-scrub",
      "hlr-lookup": "hlr-lookup",
      "mnp-lookup": "mnp-lookup",
      "nt-lookup": "nt-lookup",
      "reverse-phone-lookup": "reverse-phone-lookup",
      "phone-append": "phone-append",
      "email-append": "email-append",
      "mobile-finder": "mobile-finder",
      "search-intent-lookup": "search-intent-lookup",
    };
    for (const { path, body } of OFFLINE_ENDPOINTS) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) {
        const suffix = path.split("/api/v1/")[1] ?? "";
        const expectedType = suffixToType[suffix];
        if (expectedType) {
          expect(json.data.request.type, `${path} should echo type="${expectedType}"`).toBe(
            expectedType,
          );
        }
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 2. request.id uniqueness across N calls (property over number of calls)
// ---------------------------------------------------------------------------

describe("property: request.id is unique across repeated calls", () => {
  const ipHdr = nextIp();

  it("no two consecutive calls return the same request.id", async () => {
    const path = "/api/v1/phone";
    const body = { phone_number: "+14155552671", bypass_cache: true };
    // Make 15 calls and collect IDs — all must be distinct
    const ids: string[] = [];
    for (let i = 0; i < 15; i++) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) {
        ids.push(json.data.request.id);
      }
    }
    const uniqueIds = new Set(ids);
    expect(uniqueIds.size).toBe(ids.length);
  });

  it("request.id always matches UUID v4 pattern", async () => {
    // Use fast-check to drive N calls via the seed
    const endpoints = OFFLINE_ENDPOINTS.slice(0, 4); // keep it quick
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...endpoints),
        async ({ path, body }) => {
          const res = await callApi(path, { ...body }, token, "POST", ipHdr);
          const json = (await res.json()) as any;
          if (json.success) {
            expect(json.data.request.id).toMatch(/^[0-9a-f-]{36}$/);
          }
        },
      ),
      { ...PROP_CONFIG, numRuns: 20 }, // reduce runs for async
    );
  });
});

// ---------------------------------------------------------------------------
// 3. credits_used >= 0 and credits_remaining >= 0
// ---------------------------------------------------------------------------

describe("property: credits metadata is always non-negative", () => {
  const ipHdr = nextIp();

  it("holds across all offline-safe endpoints", async () => {
    for (const { path, body } of OFFLINE_ENDPOINTS) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) {
        const meta = json.data.metadata;
        expect(
          meta.credits_used,
          `${path}: credits_used must be >= 0`,
        ).toBeGreaterThanOrEqual(0);
        expect(
          meta.credits_remaining,
          `${path}: credits_remaining must be >= 0`,
        ).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("cached response always has credits_used=0 and cache_hit=true", async () => {
    // The phone endpoint with a fixed number will always be cached after first call.
    const path = "/api/v1/phone";
    const body = { phone_number: "+14155552671" };

    // First call — not cached
    await callApi(path, body, token, "POST", ipHdr);

    // Second call — should be cached
    const res2 = await callApi(path, body, token, "POST", ipHdr);
    const json2 = (await res2.json()) as any;
    if (json2.success) {
      expect(json2.data.metadata.cache_hit).toBe(true);
      expect(json2.data.metadata.credits_used).toBe(0);
      expect(json2.data.metadata.credits_remaining).toBeGreaterThanOrEqual(0);
    }
  });

  it("processing_time_ms is always a non-negative number", async () => {
    for (const { path, body } of OFFLINE_ENDPOINTS) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) {
        expect(typeof json.data.request.processing_time_ms).toBe("number");
        expect(json.data.request.processing_time_ms).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Envelope metadata version fields are always fixed strings
// ---------------------------------------------------------------------------

describe("property: envelope metadata version strings are stable", () => {
  const ipHdr = nextIp();

  it("api_version and schema_version are always '1.0'", async () => {
    for (const { path, body } of OFFLINE_ENDPOINTS) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) {
        expect(json.data.metadata.api_version).toBe("1.0");
        expect(json.data.metadata.schema_version).toBe("1.0");
      }
    }
  });

  it("data_sources is always an array", async () => {
    for (const { path, body } of OFFLINE_ENDPOINTS) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) {
        expect(Array.isArray(json.data.metadata.data_sources)).toBe(true);
      }
    }
  });
});
