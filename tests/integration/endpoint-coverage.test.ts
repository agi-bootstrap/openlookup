// Single test that hits every /api/v1 endpoint and asserts the canonical
// envelope shape — used as the "feature-parity gate" check.

process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey } from "../../src/lib/credits";
import { app } from "../../src/server";

const TEST_KEY = `lk_${"4".repeat(48)}`;
let orgId: string;

beforeAll(() => {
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

const ENDPOINTS: EndpointCase[] = [
  { path: "/api/v1/phone", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/email", body: { email: "test@gmail.com" } },
  { path: "/api/v1/ip", body: { ip: "8.8.8.8" } },
  { path: "/api/v1/phone-spam", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/phone-scrub", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/hlr-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/mnp-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/nt-lookup", body: { phone_number: "+14155552671" } },
  { path: "/api/v1/reverse-ip-append", body: { ip: "8.8.8.8" }, expectedCost: 0 },
  { path: "/api/v1/reverse-phone-lookup", body: { phone_number: "+14155552671" }, expectedCost: 0 },
  { path: "/api/v1/reverse-email-append", body: { email: "john.doe@anthropic.com" } },
  {
    path: "/api/v1/phone-append",
    body: { first_name: "Jane", last_name: "Smith", zip: "94102" },
    expectedCost: 0,
  },
  {
    path: "/api/v1/email-append",
    body: { first_name: "Jane", last_name: "Smith", zip: "94102" },
    expectedCost: 0,
  },
  {
    path: "/api/v1/mobile-finder",
    body: { work_email: "jane@example.com" },
    expectedCost: 0,
  },
  {
    path: "/api/v1/email-enrichment",
    body: { first_name: "Jane", last_name: "Smith", company_domain: "gmail.com" },
  },
  { path: "/api/v1/domain-seo-intelligence", body: { domain: "example.com" } },
  {
    path: "/api/v1/search-intent-lookup",
    body: { query: "best phone validation API" },
    expectedCost: 0,
  },
];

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
      expect(body.success).toBe(true);
      expect(body.data.request.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(body.data.request.type).toBeDefined();
      expect(body.data.metadata.api_version).toBe("1.0");
      expect(body.data.metadata.schema_version).toBe("1.0");
      expect(body.data.recommendations.primary_action).toBeDefined();
      expect(body.data.risk_assessment.risk_level).toBeDefined();
      if (ep.expectedCost !== undefined) {
        expect(body.data.metadata.credits_used).toBe(ep.expectedCost);
      }
    });
  }
});

describe("GET /api/v1/account", () => {
  it("returns org status", async () => {
    const res = await app.request("/api/v1/account", {
      method: "GET",
      headers: { Authorization: `Bearer ${TEST_KEY}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      success: boolean;
      data: { organization: { plan: string } };
    };
    expect(body.data.organization.plan).toBe("enterprise");
  });
});
