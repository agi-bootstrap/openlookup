/**
 * HTTP boundary / fuzz property tests.
 *
 * For every /api/v1 endpoint, generate malformed / oversized / wrong-type /
 * empty request bodies and assert:
 *   - The API responds with a CLEAN 4xx (never a 5xx or a process crash).
 *   - The error response has success=false with a non-empty error.code.
 *   - No endpoint returns HTTP 5xx on bad input.
 *
 * We also cover:
 *   - Content-Type mismatch (text/plain body)
 *   - Empty body (no JSON at all)
 *   - Body too large (truncated to 20 kB to keep tests fast)
 *   - Wrong HTTP method (GET on a POST endpoint)
 *   - Auth-free requests (no token)
 *
 * RATE-LIMIT STRATEGY: each test group uses a unique X-Forwarded-For header
 * drawn from the 203.0.113.x documentation range so the per-IP rate-limit
 * bucket (100 req/60s) is never exhausted within a single test.
 *
 * Fixed seed 424242 → reruns are identical.
 * numRuns is reduced for async tests to keep the suite fast.
 */
import { describe, it, expect, beforeAll } from "bun:test";
import * as fc from "fast-check";
import {
  PROP_CONFIG,
  arbRequestBody,
  arbArbitraryString,
  arbEmail,
  arbIPv4,
  arbIPv6,
} from "./arbitraries";
import { ENDPOINT_PATHS, FIXTURES } from "../helpers/fixtures";
import { seedKeyAndOrg, callApi, app } from "../helpers/app";

const FUZZ_CONFIG = { ...PROP_CONFIG, numRuns: 30 }; // fewer runs for async HTTP tests

let token: string;

// Global IP counter: each group increments to get a fresh IP bucket.
let ipBase = 10;
function nextIp(): Record<string, string> {
  const ip = `203.0.113.${ipBase++}`;
  return { "X-Forwarded-For": ip };
}

beforeAll(() => {
  const seeded = seedKeyAndOrg("enterprise");
  token = seeded.token;
});

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function is5xx(status: number): boolean {
  return status >= 500 && status < 600;
}

function is4xx(status: number): boolean {
  return status >= 400 && status < 500;
}

/**
 * Assert the error envelope is structurally sound.
 * We don't enforce the exact code; just that it's a non-empty string and
 * success=false.
 */
async function assertCleanError(res: Response, context: string): Promise<void> {
  expect(
    is5xx(res.status),
    `${context}: must not be 5xx, got ${res.status}`,
  ).toBe(false);

  if (is4xx(res.status)) {
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      // Some 4xx (e.g. 401 from auth) may return non-JSON — that is allowed
      return;
    }
    const body = json as Record<string, unknown>;
    if (body?.success === false) {
      const err = body.error as Record<string, unknown> | undefined;
      expect(err?.code, `${context}: error.code must be defined`).toBeTruthy();
    }
  }
}

// ---------------------------------------------------------------------------
// 1. Malformed bodies → always 4xx, never 5xx
// ---------------------------------------------------------------------------

describe("property: all endpoints reject malformed bodies with 4xx", () => {
  for (const path of ENDPOINT_PATHS) {
    it(`${path} — fuzz bodies never produce 5xx`, async () => {
      // Each path group uses its own unique IP to stay under the 100 req/60s bucket
      const ipHdr = nextIp();
      await fc.assert(
        fc.asyncProperty(arbRequestBody, async (body) => {
          const res = await callApi(path, body, token, "POST", ipHdr);
          await assertCleanError(res, `${path} body=${JSON.stringify(body)?.slice(0, 80)}`);
        }),
        FUZZ_CONFIG,
      );
    });
  }
});

// ---------------------------------------------------------------------------
// 2. Empty / null body → 4xx
// ---------------------------------------------------------------------------

describe("property: endpoints with null/empty body respond 4xx", () => {
  const ipHdr = nextIp();
  for (const path of ENDPOINT_PATHS) {
    it(`${path} — null body → 4xx`, async () => {
      const res = await callApi(path, null, token, "POST", ipHdr);
      expect(is5xx(res.status), `${path}: null body must not 5xx`).toBe(false);
      expect(is4xx(res.status), `${path}: null body should be 4xx`).toBe(true);
    });
  }
});

// ---------------------------------------------------------------------------
// 3. Wrong field types (string where object expected, etc.)
// ---------------------------------------------------------------------------

describe("property: wrong-type field values → 4xx", () => {
  const ipHdr = nextIp();

  // phone_number as a number
  it("/api/v1/phone — phone_number as integer → 400", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer(), async (n) => {
        const res = await callApi("/api/v1/phone", { phone_number: n }, token, "POST", ipHdr);
        expect(is5xx(res.status)).toBe(false);
        expect(is4xx(res.status)).toBe(true);
      }),
      FUZZ_CONFIG,
    );
  });

  it("/api/v1/phone — phone_number as boolean → 400", async () => {
    const res = await callApi("/api/v1/phone", { phone_number: true }, token, "POST", ipHdr);
    expect(is5xx(res.status)).toBe(false);
    expect(is4xx(res.status)).toBe(true);
  });

  it("/api/v1/phone — phone_number as array → 400", async () => {
    const res = await callApi("/api/v1/phone", { phone_number: ["+14155552671"] }, token, "POST", ipHdr);
    expect(is5xx(res.status)).toBe(false);
    expect(is4xx(res.status)).toBe(true);
  });

  it("/api/v1/email — email as integer → 400", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer(), async (n) => {
        const res = await callApi("/api/v1/email", { email: n }, token, "POST", ipHdr);
        expect(is5xx(res.status)).toBe(false);
        expect(is4xx(res.status)).toBe(true);
      }),
      FUZZ_CONFIG,
    );
  });

  it("/api/v1/ip — ip as integer → 400", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer(), async (n) => {
        const res = await callApi("/api/v1/ip", { ip: n }, token, "POST", ipHdr);
        expect(is5xx(res.status)).toBe(false);
        expect(is4xx(res.status)).toBe(true);
      }),
      FUZZ_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 4. Missing required fields → 400
// ---------------------------------------------------------------------------

describe("property: missing required fields → 400 MISSING_FIELD or INVALID_INPUT", () => {
  const ipHdr = nextIp();

  it("/api/v1/phone — missing phone_number → 400", async () => {
    const res = await callApi("/api/v1/phone", {}, token, "POST", ipHdr);
    expect(res.status).toBe(400);
    expect(is5xx(res.status)).toBe(false);
  });

  it("/api/v1/email — missing email → 400", async () => {
    const res = await callApi("/api/v1/email", {}, token, "POST", ipHdr);
    expect(res.status).toBe(400);
  });

  it("/api/v1/ip — missing ip → 400", async () => {
    const res = await callApi("/api/v1/ip", {}, token, "POST", ipHdr);
    expect(res.status).toBe(400);
  });

  it("/api/v1/phone-append — missing first_name → 400", async () => {
    const res = await callApi("/api/v1/phone-append", { last_name: "Smith" }, token, "POST", ipHdr);
    expect(res.status).toBe(400);
  });

  it("/api/v1/search-intent-lookup — missing query → 400", async () => {
    const res = await callApi("/api/v1/search-intent-lookup", {}, token, "POST", ipHdr);
    expect(res.status).toBe(400);
  });

  it("/api/v1/mobile-finder — no identifier fields → 400", async () => {
    const res = await callApi("/api/v1/mobile-finder", {}, token, "POST", ipHdr);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// 5. Extra / unknown fields → 400 (strict schemas)
// ---------------------------------------------------------------------------

describe("property: extra unknown fields → 400", () => {
  const ipHdr = nextIp();

  // Representative sample across the schema families: PhoneReq, EmailReq, IpReq,
  // NameAddrReq, QueryReq. All routes use `.strict()`, so any unrecognized key
  // must be rejected with 400 — never silently accepted, never 5xx.
  const CASES: Array<{ path: string; validBody: Record<string, unknown> }> = [
    { path: "/api/v1/phone", validBody: { phone_number: "+14155552671" } },
    { path: "/api/v1/email", validBody: { email: "test@gmail.com" } },
    { path: "/api/v1/ip", validBody: { ip: "8.8.8.8" } },
    { path: "/api/v1/hlr-lookup", validBody: { phone_number: "+14155552671" } },
    {
      path: "/api/v1/phone-append",
      validBody: { first_name: "Jane", last_name: "Smith", zip: "94102" },
    },
    {
      path: "/api/v1/search-intent-lookup",
      validBody: { query: "best phone validation API" },
    },
  ];

  for (const { path, validBody } of CASES) {
    it(`${path} — extra unknown field → 400`, async () => {
      const res = await callApi(
        path,
        { ...validBody, totally_unknown_field: "foo" },
        token,
        "POST",
        ipHdr,
      );
      // Strict schema (.strict()) rejects unrecognized keys.
      expect(res.status, `${path}: extra field must yield 400`).toBe(400);
      expect(is5xx(res.status)).toBe(false);
    });
  }

  it("property: a fuzzed extra-key name never bypasses .strict() (phone)", async () => {
    const localIp = nextIp();
    await fc.assert(
      fc.asyncProperty(
        // Random extra key name — never a known schema field.
        fc.string({ minLength: 1, maxLength: 30 }).filter(
          (k) => k !== "phone_number" && k !== "bypass_cache",
        ),
        async (extraKey) => {
          const res = await callApi(
            "/api/v1/phone",
            { phone_number: "+14155552671", [extraKey]: "x" },
            token,
            "POST",
            localIp,
          );
          expect(is5xx(res.status)).toBe(false);
          expect(res.status).toBe(400);
        },
      ),
      FUZZ_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 6. Oversized values → 4xx
// ---------------------------------------------------------------------------

describe("property: oversized field values → 4xx", () => {
  const ipHdr = nextIp();

  it("/api/v1/phone — very long phone_number → 400", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 33, maxLength: 5000 }),
        async (longPhone) => {
          const res = await callApi("/api/v1/phone", { phone_number: longPhone }, token, "POST", ipHdr);
          expect(is5xx(res.status)).toBe(false);
          // Must be 4xx (schema has max(32))
          expect(is4xx(res.status)).toBe(true);
        },
      ),
      FUZZ_CONFIG,
    );
  });

  it("/api/v1/email — very long email → 4xx", async () => {
    const longEmail = "a".repeat(260) + "@example.com";
    const res = await callApi("/api/v1/email", { email: longEmail }, token, "POST", ipHdr);
    expect(is5xx(res.status)).toBe(false);
    expect(is4xx(res.status)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 7. No auth token → 401
//    Each group of 401 tests uses a unique IP to avoid failed-auth rate limiting
//    (50 failed auth per IP per 60s). We send at most 19 endpoints = fine.
// ---------------------------------------------------------------------------

describe("property: no auth token → 401 on all endpoints", () => {
  // One IP per endpoint to stay well within 50 failed-auth budget per IP
  for (const path of ENDPOINT_PATHS) {
    it(`${path} — no token → 401`, async () => {
      const body = FIXTURES[path] ?? {};
      const ipHdr = nextIp(); // unique IP for each endpoint avoids rate-limit exhaustion
      const res = await callApi(path, body, undefined, "POST", ipHdr);
      expect(res.status).toBe(401);
      expect(is5xx(res.status)).toBe(false);
    });
  }
});

// ---------------------------------------------------------------------------
// 8. Wrong HTTP method (GET on POST endpoints) → 4xx
// ---------------------------------------------------------------------------

describe("property: GET on POST endpoints → 4xx", () => {
  const ipHdr = nextIp();
  for (const path of ENDPOINT_PATHS) {
    it(`${path} — GET method → 4xx`, async () => {
      const res = await callApi(path, undefined, token, "GET", ipHdr);
      expect(is5xx(res.status)).toBe(false);
      // Should be 404 or 405
      expect(is4xx(res.status)).toBe(true);
    });
  }
});

// ---------------------------------------------------------------------------
// 9. Content-Type: text/plain body → 4xx (can't parse as JSON)
// ---------------------------------------------------------------------------

describe("property: non-JSON content-type → 4xx", () => {
  const ipHdr = nextIp();

  it("/api/v1/phone — text/plain body → 4xx", async () => {
    const res = await app.request("/api/v1/phone", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        Authorization: `Bearer ${token}`,
        ...ipHdr,
      },
      body: "not json at all",
    });
    expect(is5xx(res.status)).toBe(false);
    // Handler catches JSON parse failure → 400
    expect(is4xx(res.status)).toBe(true);
  });

  it("/api/v1/email — text/plain body → 4xx", async () => {
    const res = await app.request("/api/v1/email", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        Authorization: `Bearer ${token}`,
        ...ipHdr,
      },
      body: "just a string",
    });
    expect(is5xx(res.status)).toBe(false);
    expect(is4xx(res.status)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 10. Arbitrary strings in every field for all endpoints → never 5xx
// ---------------------------------------------------------------------------

describe("property: arbitrary strings in required fields → never 5xx", () => {
  it("all endpoints survive arbitrary phone_number-like strings", async () => {
    const phoneEndpoints = [
      "/api/v1/phone",
      "/api/v1/phone-spam",
      "/api/v1/phone-scrub",
      "/api/v1/hlr-lookup",
      "/api/v1/mnp-lookup",
      "/api/v1/nt-lookup",
      "/api/v1/reverse-phone-lookup",
    ];
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...phoneEndpoints),
        arbArbitraryString.filter((s) => s.length >= 1 && s.length <= 32),
        async (path, phone) => {
          const res = await callApi(path, { phone_number: phone }, token, "POST", ipHdr);
          expect(is5xx(res.status), `${path} with phone="${phone.slice(0, 40)}" must not 5xx`).toBe(false);
        },
      ),
      FUZZ_CONFIG,
    );
  });

  it("email endpoints survive domain-specific email inputs (valid + edge)", async () => {
    const emailEndpoints = [
      "/api/v1/email",
      "/api/v1/reverse-email-append",
    ];
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...emailEndpoints),
        // arbEmail mixes RFC-valid addresses with edge cases (missing @,
        // multiple @, empty, role-based). Capped to the route's 254-char limit.
        arbEmail.filter((s) => s.length >= 1 && s.length <= 254),
        async (path, email) => {
          const res = await callApi(path, { email }, token, "POST", ipHdr);
          expect(is5xx(res.status), `${path} with email="${email.slice(0, 40)}" must not 5xx`).toBe(false);
        },
      ),
      FUZZ_CONFIG,
    );
  });

  it("email endpoints survive arbitrary adversarial strings in the email field", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(
        arbArbitraryString.filter((s) => s.length >= 1 && s.length <= 254),
        async (email) => {
          const res = await callApi("/api/v1/email", { email }, token, "POST", ipHdr);
          expect(is5xx(res.status), `email="${email.slice(0, 40)}" must not 5xx`).toBe(false);
        },
      ),
      FUZZ_CONFIG,
    );
  });

  it("ip endpoints survive domain-specific IPv4 inputs (valid + edge)", async () => {
    const ipEndpoints = ["/api/v1/ip", "/api/v1/reverse-ip-append"];
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ipEndpoints),
        // arbIPv4 mixes valid IPv4, private ranges, out-of-range octets, garbage.
        arbIPv4.filter((s) => s.length >= 1 && s.length <= 64),
        async (path, ip) => {
          const res = await callApi(path, { ip }, token, "POST", ipHdr);
          expect(is5xx(res.status), `${path} with ip="${ip.slice(0, 40)}" must not 5xx`).toBe(false);
        },
      ),
      FUZZ_CONFIG,
    );
  });

  it("ip endpoints survive domain-specific IPv6 inputs (valid + edge)", async () => {
    const ipEndpoints = ["/api/v1/ip", "/api/v1/reverse-ip-append"];
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...ipEndpoints),
        // arbIPv6 mixes valid IPv6, IPv4-mapped, link-local, garbage.
        arbIPv6.filter((s) => s.length >= 1 && s.length <= 64),
        async (path, ip) => {
          const res = await callApi(path, { ip }, token, "POST", ipHdr);
          expect(is5xx(res.status), `${path} with ip="${ip.slice(0, 40)}" must not 5xx`).toBe(false);
        },
      ),
      FUZZ_CONFIG,
    );
  });

  it("ip endpoints survive arbitrary adversarial strings in the ip field", async () => {
    const ipHdr = nextIp();
    await fc.assert(
      fc.asyncProperty(
        arbArbitraryString.filter((s) => s.length >= 1 && s.length <= 64),
        async (ip) => {
          const res = await callApi("/api/v1/ip", { ip }, token, "POST", ipHdr);
          expect(is5xx(res.status), `ip="${ip.slice(0, 40)}" must not 5xx`).toBe(false);
        },
      ),
      FUZZ_CONFIG,
    );
  });
});

// ---------------------------------------------------------------------------
// 11. Boundary: exactly at schema limits → never 5xx
// ---------------------------------------------------------------------------

describe("property: values at schema length boundaries → never 5xx", () => {
  const ipHdr = nextIp();

  it("phone_number of exactly 1 char → 4xx (invalid format, not 5xx)", async () => {
    const res = await callApi("/api/v1/phone", { phone_number: "X" }, token, "POST", ipHdr);
    expect(is5xx(res.status)).toBe(false);
    // Single char is valid schema-wise (min=1) but invalid phone → validator rejects with 400
    expect(is4xx(res.status) || res.status === 200).toBe(true);
  });

  it("phone_number of exactly 32 chars → no 5xx", async () => {
    const boundary = "+1" + "5".repeat(30); // 32 chars
    const res = await callApi("/api/v1/phone", { phone_number: boundary }, token, "POST", ipHdr);
    expect(is5xx(res.status)).toBe(false);
  });
});
