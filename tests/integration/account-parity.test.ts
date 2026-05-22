process.env.DB_PATH = ":memory:";

import { describe, it, expect, beforeAll } from "bun:test";
import { getDb } from "../../src/lib/db";
import { hashApiKey } from "../../src/middleware/apiKey";
import { createOrg, linkKey } from "../../src/lib/credits";
import { app } from "../../src/server";
import { flattenPaths } from "../../scripts/build-onelookup-fixture";
import fixture from "../fixtures/onelookup-shapes.json";

const TEST_KEY = `lk_${"c".repeat(48)}`;

beforeAll(() => {
  const db = getDb();
  db.run("DELETE FROM api_keys WHERE label = ?", ["account-parity"]);
  const keyHash = hashApiKey(TEST_KEY);
  db.run("INSERT INTO api_keys (key, label, created_at, revoked) VALUES (?, ?, ?, 0)", [
    keyHash,
    "account-parity",
    Date.now(),
  ]);
  linkKey(keyHash, createOrg("growth"));
});

describe("GET /api/v1/account — 1Lookup parity", () => {
  it("response is a superset of 1Lookup's account field paths", async () => {
    const res = await app.request("/api/v1/account", {
      method: "GET",
      headers: { Authorization: `Bearer ${TEST_KEY}` },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: unknown };
    const actual = flattenPaths(json.data);
    const expected = (fixture as Record<string, string[]>).account;
    expect(expected, "fixture has no account entry").toBeDefined();
    const missing = (expected as string[]).filter((p) => !actual.has(p));
    expect(missing, "account is missing 1Lookup fields").toEqual([]);
  });

  it("keeps OpenLookup's existing fields (D1 superset)", async () => {
    const res = await app.request("/api/v1/account", {
      method: "GET",
      headers: { Authorization: `Bearer ${TEST_KEY}` },
    });
    const body = (await res.json()) as {
      data: { subscription: { credits_remaining: number }; organization: { plan: string } };
    };
    expect(body.data.organization.plan).toBe("growth");
    expect(body.data.subscription.credits_remaining).toBeGreaterThan(0);
  });
});
