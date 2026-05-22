/**
 * Property-based tests for envelope invariants over the HTTP API.
 *
 * Invariants (asserted as real fast-check properties over GENERATED valid
 * request bodies — not fixed fixtures):
 *   1. Success envelope always satisfies expectEnvelopeShape.
 *   2. request.id is always a unique UUID; never repeats across calls.
 *   3. metadata.credits_used and credits_remaining are always >= 0.
 *   4. metadata.api_version / schema_version are always "1.0".
 *   5. request.processing_time_ms is always a non-negative number.
 *
 * The generator `arbValidRequest` produces a {path, body} pair where `body`
 * is a randomly-varied but SCHEMA-VALID payload for an offline-safe endpoint.
 * This is a genuine property: the invariant must hold for the whole input
 * space of valid requests, not just one canonical fixture.
 *
 * Network-dependent endpoints (website-scraper, domain-seo-intelligence,
 * website-contacts-scraper, email-enrichment, reverse-email-append,
 * reverse-ip-append) are excluded since they perform live DNS/HTTP that is
 * non-deterministic and may time out.
 *
 * Tests that genuinely need a deterministic fixed input (cache-hit assertion,
 * id-uniqueness counting) are kept as explicit example-based tests and are
 * NOT labeled "property:" — the label is reserved for real fc properties.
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
  { path: "/api/v1/phone-append", body: { input: { firstName: "Jane", lastName: "Smith", zip: "94102" } } },
  { path: "/api/v1/email-append", body: { input: { firstName: "Jane", lastName: "Smith", zip: "94102" } } },
  { path: "/api/v1/mobile-finder", body: { work_email: "jane@example.com" } },
  { path: "/api/v1/search-intent-lookup", body: { q: "best phone validation API" } },
];

// Path → request "type" string echoed back in data.request.type.
const SUFFIX_TO_TYPE: Record<string, string> = {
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

// ---------------------------------------------------------------------------
// Generators for SCHEMA-VALID request bodies (one per endpoint family).
// Each produces inputs that always pass schema validation, so the response is
// a 200 success envelope whose invariants we then assert.
// ---------------------------------------------------------------------------

// A small pool of known-valid E.164 numbers across countries + types.
const arbValidPhone = fc.constantFrom(
  "+14155552671",
  "+447700000001",
  "+12125551234",
  "+441132960000",
  "+13105550123",
  "+12065550100",
);

const arbValidName = fc.constantFrom(
  "Jane",
  "John",
  "Maria",
  "Liam",
  "Olivia",
  "Noah",
  "Emma",
);

const arbValidZip = fc.constantFrom("94102", "10001", "60601", "98101", "30301");

const arbValidWorkEmail = fc.constantFrom(
  "jane@example.com",
  "john@acme.com",
  "maria@globex.com",
  "liam@initech.com",
);

const arbValidQuery = fc.constantFrom(
  "best phone validation API",
  "how to validate email",
  "buy bulk SMS credits",
  "phone number lookup near me",
);

/**
 * Generates a {path, body} pair with a schema-valid body for a randomly-chosen
 * offline-safe endpoint. `bypassCache` is randomly toggled so cached and
 * fresh code paths are both exercised by the same property.
 */
const arbValidRequest: fc.Arbitrary<{ path: string; body: Record<string, unknown> }> =
  fc.oneof(
    // Phone-family endpoints
    fc
      .tuple(
        fc.constantFrom(
          "/api/v1/phone",
          "/api/v1/phone-spam",
          "/api/v1/phone-scrub",
          "/api/v1/hlr-lookup",
          "/api/v1/mnp-lookup",
          "/api/v1/nt-lookup",
          "/api/v1/reverse-phone-lookup",
        ),
        arbValidPhone,
        fc.boolean(),
      )
      .map(([path, phone, bypass]) => ({
        path,
        body: { phone_number: phone, ...(bypass ? { bypass_cache: true } : {}) },
      })),
    // Name+address skip-trace endpoints
    fc
      .tuple(
        fc.constantFrom("/api/v1/phone-append", "/api/v1/email-append"),
        arbValidName,
        arbValidName,
        arbValidZip,
        fc.boolean(),
      )
      .map(([path, first, last, zip, bypass]) => ({
        path,
        body: {
          input: { firstName: first, lastName: last, zip },
          ...(bypass ? { bypass_cache: true } : {}),
        },
      })),
    // mobile-finder
    fc.tuple(arbValidWorkEmail, fc.boolean()).map(([email, bypass]) => ({
      path: "/api/v1/mobile-finder",
      body: { work_email: email, ...(bypass ? { bypass_cache: true } : {}) },
    })),
    // search-intent-lookup
    fc.tuple(arbValidQuery, fc.boolean()).map(([query, bypass]) => ({
      path: "/api/v1/search-intent-lookup",
      body: { q: query, ...(bypass ? { bypass_cache: true } : {}) },
    })),
  );

let token: string;

// Global IP counter: each describe group uses its own unique bucket.
let ipBase = 100;
function nextIp(): Record<string, string> {
  const ip = `198.51.100.${ipBase++}`;
  return { "X-Forwarded-For": ip };
}

beforeAll(() => {
  // Enterprise plan → plentiful credits for all property runs.
  const seeded = seedKeyAndOrg("enterprise");
  token = seeded.token;
});

// ---------------------------------------------------------------------------
// 1. Envelope shape invariant — REAL fast-check property over valid requests
// ---------------------------------------------------------------------------

describe("property: success envelope is always well-formed for any valid request", () => {
  it("expectEnvelopeShape holds for every generated valid request", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        expect(res.status, `${path} should return 200`).toBe(200);
        const json = await res.json();
        // The canonical success envelope shape must hold.
        expectEnvelopeShape(json);
      }),
      { ...PROP_CONFIG, numRuns: 60 },
    );
  });

  it("request.type always matches the called endpoint for any valid request", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        const json = (await res.json()) as any;
        if (json.success) {
          const suffix = path.split("/api/v1/")[1] ?? "";
          const expectedType = SUFFIX_TO_TYPE[suffix];
          expect(json.data.request.type, `${path} should echo type="${expectedType}"`).toBe(
            expectedType,
          );
        }
      }),
      { ...PROP_CONFIG, numRuns: 60 },
    );
  });
});

// ---------------------------------------------------------------------------
// 2. request.id invariants — REAL fast-check property
// ---------------------------------------------------------------------------

describe("property: request.id is a fresh unique UUID on every call", () => {
  it("request.id always matches the UUID pattern for any valid request", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        const json = (await res.json()) as any;
        if (json.success) {
          expect(json.data.request.id).toMatch(/^[0-9a-f-]{36}$/);
        }
      }),
      { ...PROP_CONFIG, numRuns: 50 },
    );
  });

  it("no request.id repeats across a sequence of generated requests", async () => {
    // Property: collect every id produced across the run; the final assertion
    // (run once) verifies global uniqueness. fast-check drives the variety.
    const ipHdr = nextIp();
    const seen = new Set<string>();
    let total = 0;
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        const json = (await res.json()) as any;
        if (json.success) {
          const id: string = json.data.request.id;
          // Each id must be one we have never seen before.
          expect(seen.has(id), `duplicate request.id ${id}`).toBe(false);
          seen.add(id);
          total++;
        }
      }),
      { ...PROP_CONFIG, numRuns: 50 },
    );
    expect(seen.size).toBe(total);
  });
});

// ---------------------------------------------------------------------------
// 3. credits / processing-time invariants — REAL fast-check property
// ---------------------------------------------------------------------------

describe("property: credits + processing-time metadata are always non-negative", () => {
  it("credits_used and credits_remaining are >= 0 for any valid request", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        const json = (await res.json()) as any;
        if (json.success) {
          const meta = json.data.metadata;
          expect(meta.credits_used, `${path}: credits_used >= 0`).toBeGreaterThanOrEqual(0);
          expect(
            meta.credits_remaining,
            `${path}: credits_remaining >= 0`,
          ).toBeGreaterThanOrEqual(0);
        }
      }),
      { ...PROP_CONFIG, numRuns: 60 },
    );
  });

  it("processing_time_ms is always a non-negative number for any valid request", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        const json = (await res.json()) as any;
        if (json.success) {
          expect(typeof json.data.request.processing_time_ms).toBe("number");
          expect(json.data.request.processing_time_ms).toBeGreaterThanOrEqual(0);
        }
      }),
      { ...PROP_CONFIG, numRuns: 50 },
    );
  });
});

// ---------------------------------------------------------------------------
// 4. Envelope metadata version strings — REAL fast-check property
// ---------------------------------------------------------------------------

describe("property: envelope metadata version strings are stable", () => {
  it("api_version and schema_version are always '1.0'; data_sources is always an array", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(arbValidRequest, async ({ path, body }) => {
        const res = await callApi(path, body, token, "POST", ipHdr);
        const json = (await res.json()) as any;
        if (json.success) {
          expect(json.data.metadata.api_version).toBe("1.0");
          expect(json.data.metadata.schema_version).toBe("1.0");
          expect(Array.isArray(json.data.metadata.data_sources)).toBe(true);
        }
      }),
      { ...PROP_CONFIG, numRuns: 60 },
    );
  });
});

// ---------------------------------------------------------------------------
// 5. Example-based regression tests (NOT properties — deterministic fixtures).
//    These need an exact, repeated input so they are honestly labeled
//    "example:" rather than "property:".
// ---------------------------------------------------------------------------

describe("example: cache-hit envelope is correctly billed", () => {
  it("a repeated identical call returns cache_hit=true with credits_used=0", async () => {
    const ipHdr = nextIp();
    const path = "/api/v1/phone";
    const body = { phone_number: "+14155552671" };

    // First call — populates the cache (may or may not already be cached
    // from earlier tests; we don't assert on it).
    await callApi(path, body, token, "POST", ipHdr);

    // Second call — must hit the cache.
    const res2 = await callApi(path, body, token, "POST", ipHdr);
    const json2 = (await res2.json()) as any;
    expect(json2.success).toBe(true);
    expect(json2.data.metadata.cache_hit).toBe(true);
    expect(json2.data.metadata.credits_used).toBe(0);
    expect(json2.data.metadata.credits_remaining).toBeGreaterThanOrEqual(0);
  });
});

describe("example: 15 consecutive bypass-cache calls all return distinct ids", () => {
  it("counts 15 distinct request.id values from a fixed endpoint", async () => {
    const ipHdr = nextIp();
    const path = "/api/v1/phone";
    const body = { phone_number: "+14155552671", bypass_cache: true };
    const ids: string[] = [];
    for (let i = 0; i < 15; i++) {
      const res = await callApi(path, body, token, "POST", ipHdr);
      const json = (await res.json()) as any;
      if (json.success) ids.push(json.data.request.id);
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(15);
  });
});
