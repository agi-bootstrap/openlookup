// Single test that hits every /api/v1 endpoint and asserts the canonical
// envelope shape — used as the "feature-parity gate" check.

process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey } from "../../src/lib/credits";
import { app } from "../../src/server";
import { FIXTURES, ENDPOINT_PATHS } from "../helpers/fixtures";
import { expectEnvelopeShape } from "../helpers/envelope";

// ---------------------------------------------------------------------------
// fetch stub for website endpoints — prevents live network calls in CI/CD.
// Returns a minimal valid HTML 200 response so the scraper validators produce
// a canonical SUCCESS envelope (scrape_status: "OK").
// ---------------------------------------------------------------------------
const STUB_HTML =
  "<!DOCTYPE html><html><head><title>Test Page</title>" +
  '<meta name="description" content="A test page."></head>' +
  "<body><h1>Hello World</h1><p>Integration test stub content.</p></body></html>";

const originalFetch = globalThis.fetch;
const stubFetchResponse = (): Response => {
  const body = STUB_HTML;
  const encoder = new TextEncoder();
  const encoded = encoder.encode(body);
  return new Response(encoded, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-length": String(encoded.byteLength),
    },
  });
};

// ---------------------------------------------------------------------------

const TEST_KEY = `lk_${"4".repeat(48)}`;
let orgId: string;

beforeAll(() => {
  // Install fetch stub before any tests run so website validators never hit
  // real network.
  globalThis.fetch = async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    return stubFetchResponse();
  };

  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label = ?", ["coverage"]);
  const keyHash = hashApiKey(TEST_KEY);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    keyHash,
    "coverage",
    Date.now(),
  ]);
  orgId = createOrg("enterprise"); // 1M credits — enough for the full coverage suite
  linkKey(keyHash, orgId);
});

afterAll(() => {
  // Restore the original fetch so other test files are not affected.
  globalThis.fetch = originalFetch;
});

async function callPost(path: string, body: unknown) {
  return app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${TEST_KEY}` },
    body: JSON.stringify(body),
  });
}

interface EndpointCase {
  path: string;
  body: unknown;
  /** If the validator returns no_match with cost=0, credits_used should be 0. */
  expectedCost?: number;
}

// Endpoints with known expectedCost overrides (0 = no_match / success-based billing).
// website-scraper: stub returns 200 + body → scrape_status OK → cost=1 (default).
// website-contacts-scraper: stub returns 200 + no emails/phones/socials → matched=false → cost=0.
const COST_OVERRIDES: Record<string, number> = {
  "/api/v1/reverse-ip-append": 0,
  "/api/v1/reverse-phone-lookup": 0,
  "/api/v1/phone-append": 0,
  "/api/v1/email-append": 0,
  "/api/v1/mobile-finder": 0,
  "/api/v1/search-intent-lookup": 0,
  "/api/v1/website-contacts-scraper": 0,
};

// Build EndpointCase array from FIXTURES (canonical inputs) + cost overrides.
const ENDPOINTS: EndpointCase[] = ENDPOINT_PATHS.map((path) => ({
  path,
  body: FIXTURES[path],
  ...(path in COST_OVERRIDES ? { expectedCost: COST_OVERRIDES[path] } : {}),
}));

describe("endpoint coverage: every documented /api/v1 endpoint", () => {
  for (const ep of ENDPOINTS) {
    it(`${ep.path} returns canonical envelope`, async () => {
      const res = await callPost(ep.path, ep.body);
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        success: boolean;
        data: {
          request: { id: string; type: string; processing_time_ms: number };
          insights: Record<string, unknown>;
          classification: Record<string, unknown>;
          metadata: { api_version: string; schema_version: string; credits_used: number };
          recommendations: { primary_action: string };
          risk_assessment: { risk_level: string };
        };
      };
      expectEnvelopeShape(body);
      expect(body.data.metadata.api_version).toBe("1.0");
      expect(body.data.metadata.schema_version).toBe("1.0");
      if (ep.expectedCost !== undefined) {
        expect(body.data.metadata.credits_used).toBe(ep.expectedCost);
      }
    });
  }
});

describe("GET /api/v1/account", () => {
  it("returns org status with plan and credits_remaining", async () => {
    const res = await app.request("/api/v1/account", {
      method: "GET",
      headers: { Authorization: `Bearer ${TEST_KEY}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: {
        organization: { id: string; plan: string };
        subscription: { credits_remaining: number; credits_included: number };
      };
    };
    expect(body.success).toBe(true);
    expect(body.data.organization.plan).toBe("enterprise");
    expect(typeof body.data.subscription.credits_remaining).toBe("number");
    expect(body.data.subscription.credits_remaining).toBeGreaterThanOrEqual(0);
  });
});
