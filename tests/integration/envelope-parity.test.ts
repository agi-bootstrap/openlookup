process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey } from "../../src/lib/credits";
import { clearResultCache } from "../../src/lib/result-cache";
import { app } from "../../src/server";
import { shapeBuilders } from "../../src/wire-format/index";
import { flattenPaths } from "../helpers/shape-paths";
import { FIXTURES } from "../helpers/fixtures";
import fixture from "../fixtures/envelope-shapes.json";

const LABEL = "paritytest";
const TEST_KEY = `lk_${"ab".repeat(24)}`;

// Endpoints excluded from the data-driven loop (see spec §6, §10):
//   account       — account-specific shape, has its own dedicated test
//   mobile-finder — the upstream plan-gated it; no captured shape
const EXCLUDED = new Set(["account", "mobile-finder"]);

// fetch stub for the website endpoints — keeps the parity run off the network.
// Returns a minimal valid 200 HTML page so the scraper validators produce real
// data for the shape builders to restructure.
const STUB_HTML =
  "<!DOCTYPE html><html><head><title>Test Page</title>" +
  '<meta name="description" content="A test page."></head>' +
  "<body><h1>Hello World</h1><p>Integration test stub content.</p></body></html>";
const originalFetch = globalThis.fetch;

beforeAll(() => {
  globalThis.fetch = async (): Promise<Response> => {
    const encoded = new TextEncoder().encode(STUB_HTML);
    return new Response(encoded, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "content-length": String(encoded.byteLength),
      },
    });
  };

  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label LIKE ?", [`${LABEL}-%`]);
  const keyHash = hashApiKey(TEST_KEY);
  db.run(
    "INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)",
    [keyHash, `${LABEL}-active`, Date.now()],
  );
  linkKey(keyHash, createOrg("growth"));
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

const covered = Object.keys(shapeBuilders).filter((e) => !EXCLUDED.has(e));

describe("envelope parity — OpenLookup returns no less than the envelope spec", () => {
  for (const endpoint of covered) {
    it(`${endpoint}: response is a superset of the envelope's field paths`, async () => {
      const expected = (fixture as Record<string, string[]>)[endpoint];
      expect(expected, `fixture has no entry for ${endpoint}`).toBeDefined();
      const body = FIXTURES[`/api/v1/${endpoint}`];
      expect(body, `no FIXTURES body for ${endpoint}`).toBeDefined();

      clearResultCache();
      const res = await app.request(`/api/v1/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${TEST_KEY}`,
        },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { data: unknown };
      const actual = flattenPaths(json.data);

      const missing = (expected as string[]).filter((p) => !actual.has(p));
      expect(missing, `${endpoint} is missing envelope fields`).toEqual([]);
    });
  }

  // While the registry has no builders the for-loop above generates no cases;
  // this keeps the file meaningful and guards the fixture the loop depends on.
  it("the envelope parity fixture is loaded and non-empty", () => {
    expect(Object.keys(fixture as Record<string, string[]>).length).toBeGreaterThan(0);
  });

  // A wiped registry or a broken import would make the for-loop above silently
  // generate zero parity cases — a false-green. Fail loudly instead.
  it("the shape-builder registry covers at least one endpoint", () => {
    expect(covered.length).toBeGreaterThan(0);
  });
});
